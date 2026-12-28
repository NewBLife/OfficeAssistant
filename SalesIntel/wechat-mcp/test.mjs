import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {preview} from './packages/render/article.mjs';
import {wechat} from './adapters/platforms/wechat.mjs';

test('stdio tools, preview and offline failure',async ()=>{
  const client=new Client({name:'smoke',version:'1'});
  try {
    await client.connect(new StdioClientTransport({command:process.execPath,args:['server.mjs'],env:{WECHAT_APP_ID:'',WECHAT_APP_SECRET:''}}));
    assert.equal((await client.listTools()).tools.length,12);
    const versions={en_US:{title:'Inventory',markdown:'Stock'},zh_CN:{title:'库存',markdown:'盘点'},ja_JP:{title:'在庫',markdown:'棚卸し'}};
    const bundle=JSON.parse((await client.callTool({name:'odoo_multilingual',arguments:versions})).content[0].text);
    assert.equal(bundle.create.values.length,1);
    assert.match(bundle.versions.ja_JP.content,/棚卸し/);
    assert.match(bundle.versions.zh_CN.content,/盘点/);
    assert.ok((await client.callTool({name:'odoo_multilingual',arguments:{en_US:versions.en_US}})).isError);
    const out=await client.callTool({name:'article_preview',arguments:{title:'示例',markdown:'## 需求\n\n**稳赚**'}});
    const result=JSON.parse(out.content[0].text);
    assert.match(result.content,/<h2 style=/);
    assert.equal(result.warnings.length,1);
    assert.ok((await client.callTool({name:'draft_list',arguments:{}})).isError);
  } finally { await client.close(); }
});
test('external images blocked, raw markup escaped',()=>{
  const data=preview({title:'demo',markdown:'![x](https://example.org/x.jpg)\n\n<script>alert(1)</script>'});
  assert.ok(data.errors.length);
  assert.doesNotMatch(data.content,/<script|<img/);
});
test('stable token reused and error response redacted',async t=>{
  process.env.WECHAT_APP_ID='dummy';
  process.env.WECHAT_APP_SECRET='dummy';
  let calls=0;
  t.mock.method(globalThis,'fetch',async url=>{
    calls++;
    if (url.pathname.endsWith('stable_token')) return Response.json({access_token:'mock',expires_in:7200});
    assert.equal(url.searchParams.get('access_token'),'mock');
    return Response.json({errcode:40164,errmsg:'not-for-user'});
  });
  for (let i=0;i<2;i++) await assert.rejects(wechat('/test',{}),/^Error: 微信错误 40164：检查服务器出口 IP 白名单$/);
  assert.equal(calls,3);
});

import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {httpServer} from './http.mjs';
import {createMcp} from './gateway.mjs';

test('HTTP authentication, handshake and platform exports', async t=>{
  const token=randomBytes(32).toString('hex');
  assert.throws(()=>httpServer(createMcp,''));
  const service=httpServer(createMcp,token);
  service.listen(0,'127.0.0.1');
  await once(service,'listening');
  t.after(()=>service.close());
  const url=new URL('http://127.0.0.1:'+service.address().port+'/mcp');
  const headers={Authorization:'Bearer '+token};
  for (const auth of ['', 'Bearer '+'0'.repeat(64)]) {
    const response=await fetch(url,{method:'POST',headers:{Authorization:auth}});
    assert.equal(response.status,401);
  }
  assert.equal((await fetch(url,{headers:{...headers,Origin:'https://example.com'}})).status,403);
  const client=new Client({name:'demo',version:'1'});
  await client.connect(new StreamableHTTPClientTransport(url,{requestInit:{headers}}));
  t.after(()=>client.close());
  assert.equal((await client.listTools()).tools.length,12);
  const markdown='## 示例\n\n[来源](https://example.org)\n\n|甲|乙|\n|---|---|\n|1|2|';
  for (const platform of ['wechat','toutiao','zhihu','csdn']) {
    const response=await client.callTool({name:'article_export',arguments:{platform,markdown,title:'示例',theme:'tech'}});
    const result=JSON.parse(response.content[0].text);
    if(platform==='csdn') assert.equal(result.body,markdown);
    else {
      assert.match(result.body,/<table style=/);
      assert.match(result.body,/#2351a1/);
      if(platform==='zhihu') assert.match(result.body,/href=/);
      else assert.match(result.body,/参考资料/);
    }
  }

  const exported=await client.callTool({name:'article_export',arguments:{
    platform:'odoo',title:'官网示例',markdown:markdown+'\n\n<script>alert(1)</script>'}});
  const site=JSON.parse(exported.content[0].text);
  assert.match(site.body,/href="https:\/\/example.org/);
  assert.doesNotMatch(site.body,/<script/i);
  assert.equal(site.create.model_name,'blog.post');
  assert.deepEqual(Object.fromEntries(site.create.values[0].field_values.map(x=>[x.field,x.value])),
    {name:'官网示例',blog_id:2,content:site.body,is_published:false});

  for (const [platform,format] of Object.entries({youtube:'video_metadata',instagram:'caption',facebook:'page_post',x:'thread'})) {
    const response=await client.callTool({name:'article_export',arguments:{
      platform,title:'Demo',markdown:'## Demo\n\n[Source](https://example.org)\n\n![Cover](https://example.org/a.jpg)\n\n'+'测试'.repeat(200)
    }});
    const result=JSON.parse(response.content[0].text);
    assert.equal(result.format,format);
    assert.equal(result.mode,'export_only');
    assert.equal(result.images.length,1);
    assert.ok(result.body.toString().includes('https://example.org'));
    if (platform==='x') assert.ok(result.body.length>1 && result.body.every(post=>Buffer.byteLength(post)<=260));
  }
});

import {mkdtemp,rm} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {collect} from './packages/collect/index.mjs';

test('WeChat draft, publication feedback and next search via authenticated MCP', async t=>{
  const dir=await mkdtemp(join(tmpdir(),'salesintel-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const requests=[];
  async function request(path,data) {
    requests.push({path,data});
    if(path==='/cgi-bin/draft/add') return {media_id:'demo'};
    if(path==='/cgi-bin/comment/list') return {total:1,comment:[{content:'如何评估？',openid:'private'}]};
    throw new Error('unexpected route');
  }
  const token=randomBytes(32).toString('hex');
  const factory=()=>createMcp({state:pathToFileURL(dir+'/'),request});
  const service=httpServer(factory,token);
  service.listen(0,'127.0.0.1');
  await once(service,'listening');
  t.after(()=>service.close());
  const client=new Client({name:'mvp',version:'1'});
  const url=new URL('http://127.0.0.1:'+service.address().port+'/mcp');
  await client.connect(new StreamableHTTPClientTransport(url,{requestInit:{headers:{Authorization:'Bearer '+token}}}));
  t.after(()=>client.close());
  async function call(name,args={}) {
    const versions={en_US:{title:'Inventory',markdown:'Stock'},zh_CN:{title:'库存',markdown:'盘点'},ja_JP:{title:'在庫',markdown:'棚卸し'}};
    const bundle=JSON.parse((await client.callTool({name:'odoo_multilingual',arguments:versions})).content[0].text);
    assert.equal(bundle.create.values.length,1);
    assert.match(bundle.versions.ja_JP.content,/棚卸し/);
    assert.match(bundle.versions.zh_CN.content,/盘点/);
    assert.ok((await client.callTool({name:'odoo_multilingual',arguments:{en_US:versions.en_US}})).isError);
    const out=await client.callTool({name,arguments:args});
    assert.ok(!out.isError,out.content[0].text);
    return JSON.parse(out.content[0].text);
  }
  const input={title:'测试',markdown:'## 案件分析',theme:'journal'};
  const draft={...input,cover_media_id:'cover',images_reviewed:true};
  for (const patch of [{images_reviewed:undefined},{cover_media_id:'test-cover'}])
    assert.ok((await client.callTool({name:'draft_create',arguments:{...draft,reviewed:true,...patch}})).isError);
  assert.ok((await client.callTool({name:'draft_create',arguments:draft})).isError);
  assert.equal(requests.length,0);
  const preview=await call('article_preview',input);
  assert.equal((await call('draft_create',{...draft,reviewed:true})).media_id,'demo');
  assert.equal(requests[0].data.articles[0].content,preview.content);
  assert.equal((await call('comment_list',{msg_data_id:123})).comments[0].openid,undefined);
  for(const [article_id,topic,comments] of [['1','rag',1],['2','rag',2],['3','odoo',3],['4','odoo',1],['4','odoo',8]]) {
    await call('feedback_record',{article_id,topic,comments,published_on:'2026-01-01',as_of:'2026-01-08'});
  }
  assert.equal((await call('feedback_recent')).length,4);
  assert.equal((await call('analytics_recommend',{days:1})).winner,null);
  const plan=await call('analytics_recommend');
  assert.equal(plan.winner,'odoo');
  assert.ok(plan.queries.includes('odooerp'));
  const sample={id:42,status:'active',title:'Odoo setup',seo_url:'odoo/setup'};
  const result=await collect(plan.queries,5,[],async q=>{
    if(q==='RAG') throw new Error('test');
    return [sample,{...sample,id:43,nonpublic:true}];
  });
  assert.deepEqual(result.failed,['RAG']);
  assert.deepEqual(result.projects.map(p=>p.id),[42]);
});

import {upwork} from './adapters/sources/upwork.mjs';
test('Upwork search, mixed IDs, deduplication and partial errors',async()=>{
  const search=term=>upwork(term,async (url,init)=>{
    assert.equal(JSON.parse(init.body).variables.filter.searchExpression_eq,term);
    assert.equal(init.headers.Authorization,'Bearer test');
    const node={id:'2056488576136638272',ciphertext:'~0123',title:'Odoo setup'};
    return Response.json({data:{marketplaceJobPostingsSearch:{edges:[{node},{node}]}}});
  },{UPWORK_ACCESS_TOKEN:'test'});
  const result=await collect(['odoo'],5,[],async()=>{throw Error()},['freelancer','upwork'],search);
  assert.deepEqual(result.failed,['odoo']);
  assert.deepEqual(result.projects.map(p=>p.id),['upwork:2056488576136638272']);
  assert.equal(result.projects[0].url,'https://www.upwork.com/jobs/~0123');
  assert.equal((await collect(['odoo'],5,[result.projects[0].id],undefined,['upwork'],search)).projects.length,0);
  await assert.rejects(upwork('odoo',async()=>Response.json({errors:[{}]}),{UPWORK_ACCESS_TOKEN:'test'}));
});
test('WeChat loose lists use explicit consecutive numbers without empty markers',()=>{
  const markdown='1. **同一句话发了两遍。**\n   只保留一条申请。\n\n2. **老师同意了，课表写入却超时。**\n   先回读课表。\n\n3. **新时段刚被占用。**\n   保留原安排。\n\n最后核对。';
  const {content}=preview({title:'调课',markdown});
  assert.doesNotMatch(content,/<(?:ol|li|ul)\b|>\s+</);
  assert.deepEqual(content.match(/\d+\. (?=<strong)/g),['1. ','2. ','3. ']);
  assert.equal(preview({markdown,platform:'odoo',title:'调课'}).content,content);
  assert.match(preview({markdown:'4. 四\n   - 子项\n5. 五',title:'调课'}).content,/4\. 四.*• 子项.*5\. 五/);
  assert.ok(preview({markdown:'![测试图](https://mmbiz.qpic.cn/a)',title:'调课'}).errors.length);
});

test('Odoo and WeChat share article layout with clickable website references',()=>{
  const markdown='## 案件\n\n> **预算**\n\n- [来源](https://example.org/a)\n- [同源](https://example.org/a)\n\n|项目|金额|\n|---|---|\n|ERP|100|\n\n---';
  for (const theme of ['bamboo','journal','tech']) {
    const web=preview({markdown,theme,platform:'odoo'}).content;
    assert.equal(web.replace(/<a [^>]+>|<\/a>/g,''),preview({markdown,theme}).content);
    assert.equal(web.match(/href=/g).length,1);
    assert.match(web,/来源\[1\].*同源\[1\]/);
  }
  for (const [lang,label] of [['en_US','References'],['ja_JP','参考文献']])
    assert.ok(preview({markdown,platform:'odoo',lang}).content.includes(label));
});
