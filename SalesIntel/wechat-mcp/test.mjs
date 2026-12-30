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
    assert.equal((await client.listTools()).tools.length,16);
    const versions={en_US:{title:'Inventory',markdown:'Stock'},zh_CN:{title:'库存',markdown:'盘点'},ja_JP:{title:'在庫',markdown:'棚卸し'}};
    const bundle=JSON.parse((await client.callTool({name:'odoo_multilingual',arguments:versions})).content[0].text);
    assert.equal(bundle.create.values.length,1);
    const ecosystem=JSON.parse((await client.callTool({name:'odoo_multilingual',
      arguments:{...versions,content_type:'ecosystem',blog_id:3}})).content[0].text);
    assert.equal(ecosystem.create.values[0].field_values.find(f=>f.field==='blog_id').value,3);
    const conflict=JSON.parse((await client.callTool({name:'article_export',
      arguments:{...versions.zh_CN,platform:'odoo',content_type:'ecosystem',blog_id:6}})).content[0].text);
    assert.equal(conflict.create,null);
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
  assert.equal((await client.listTools()).tools.length,16);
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
  assert.match(site.body,/href="https:\/\/example.org"[^>]*>来源<\/a>/);
  assert.doesNotMatch(site.body,/参考资料/);
  assert.doesNotMatch(site.body,/<script/i);
  assert.equal(site.create.model_name,'blog.post');
  assert.deepEqual(Object.fromEntries(site.create.values[0].field_values.map(x=>[x.field,x.value])),
    {name:'官网示例',blog_id:6,content:site.body,is_published:false});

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

test('WeChat loose lists use explicit consecutive numbers without empty markers',()=>{
  const markdown='1. **同一句话发了两遍。**\n   只保留一条申请。\n\n2. **老师同意了，课表写入却超时。**\n   先回读课表。\n\n3. **新时段刚被占用。**\n   保留原安排。\n\n最后核对。';
  const {content}=preview({title:'调课',markdown});
  assert.doesNotMatch(content,/<(?:ol|li|ul)\b|>\s+</);
  assert.deepEqual(content.match(/\d+\. (?=<strong)/g),['1. ','2. ','3. ']);
  assert.equal(preview({markdown,platform:'odoo',title:'调课'}).content,content);
  assert.match(preview({markdown:'4. 四\n   - 子项\n5. 五',title:'调课'}).content,/4\. 四.*• 子项.*5\. 五/);
  assert.ok(preview({markdown:'![测试图](https://mmbiz.qpic.cn/a)',title:'调课'}).errors.length);
});

test('Odoo keeps inline links in every language while WeChat keeps numbered references',()=>{
  const markdown='## 案件\n\n> **预算**\n\n- [来源](https://example.org/a)\n- [同源](https://example.org/a)\n\n|项目|金额|\n|---|---|\n|ERP|100|\n\n---';
  for (const theme of ['bamboo','journal','tech']) {
    const web=preview({markdown,theme,platform:'odoo'}).content;
    const wechat=preview({markdown,theme}).content;
    assert.equal(web.match(/href="https:\/\/example.org\/a"/g).length,2);
    assert.match(web,/<a [^>]+>来源<\/a>.*<a [^>]+>同源<\/a>/);
    assert.match(web,/<table style=/);
    assert.match(wechat,/来源\[1\].*同源\[1\].*参考资料/s);
    assert.doesNotMatch(wechat,/href=/);
  }
  for (const lang of ['zh_CN','en_US','ja_JP']) {
    const web=preview({markdown,platform:'odoo',lang}).content;
    assert.match(web,/href="https:\/\/example.org\/a"/);
    assert.doesNotMatch(web,/参考资料|References|参考文献|\[1\]/);
  }
});

const project=(id,title)=>({id,title,status:'active',seo_url:'erp/'+id,time_submitted:1700000000});
test('strict overseas pools filter by topic before limiting',async()=>{
  const rows=[...Array.from({length:20},(_,i)=>project(i+1,'Build AI agent')),
    project(21,'Odoo 導入'),project(22,'Odoo n8n integration'),project(23,'Integrate Odoo LLM')];
  const run=topic=>collect(['odoo'],2,[],async()=>rows,['freelancer'],{topic,strict_topic:true});
  const result=await run('odoo');
  assert.deepEqual(result.projects.map(x=>x.id),[22,21]);
  assert.deepEqual(Object.keys(result.source_status),['freelancer']);
  assert.deepEqual((await run('odoo_ai')).projects.map(x=>x.id),[23]);
  assert.equal((await run('ai')).projects.length,2);
});
test('partial failure, filtered full page and cursor binding',async()=>{
  const search=async(term,offset)=>{
    if(term==='bad') throw Error('HTTP 429');
    return offset?[project(99,'Odoo implementation')]:Array.from({length:20},(_,i)=>project(i+1,'Build AI agent'));
  };
  const run=(queries,cursor)=>collect(queries,5,[],search,['freelancer'],{topic:'odoo',cursor});
  const first=await run(['ok']);
  assert.equal(first.projects.length,0);
  assert.equal(first.source_status.freelancer.complete,false);
  assert.equal((await run(['ok'],first.next_cursor)).projects[0].id,99);
  await assert.rejects(run(['other'],first.next_cursor));
  assert.equal((await run(['ok','bad'])).source_status.freelancer.status,'partial');
});

import {registerRender} from './packages/render/index.mjs';
test('site exports share blog 6 and block leaked Chinese branding',()=>{
  const tools={};
  registerRender((name,schema,fields,fn)=>tools[name]=fn);
  const versions={en_US:{title:'AI projects',markdown:'BambooFlow Tech'},ja_JP:{title:'海外AI案件情報',markdown:'市場観察'},zh_CN:{title:'案件',markdown:'竹流科技'}};
  const bundle=tools.odoo_multilingual(versions);
  const single=tools.article_export({...versions.zh_CN,platform:'odoo'});
  assert.match(bundle.image_guidance,/场景化背景.*淡色系/);
  assert.equal(single.image_guidance,bundle.image_guidance);
  assert.equal(tools.article_export({...versions.zh_CN,platform:'wechat'}).image_guidance,undefined);
  assert.equal(bundle.create.values[0].field_values.find(x=>x.field==='blog_id').value,6);
  for(const lang of ['en_US','ja_JP']){
    const bad=tools.odoo_multilingual({...versions,[lang]:{...versions[lang],markdown:'**竹流科技 BambooFlow Tech · 海外 AI 案件信息分享**'}});
    assert.equal(bad.create,null);
  }
});

test('local ledger retains failed watermark, normalizes aliases and reserves one article',async()=>{
  const {Ledger,canonical}=await import('./packages/collect/ledger.mjs');
  const ledger=new Ledger(':memory:');
  try{
    const r={source:'freelancer',region:'overseas',group:'odoo-en',channel:'api'};
    const now=Date.parse('2026-12-01T00:00:00Z');
    const {until}=ledger.window(r,now);
    const rows=[1,2].map(id=>({id,url:'https://www.freelancer.com/projects/'+id+'/?utm_source=x#section',
      title:'Odoo setup',topic:'odoo',decision:'verified',checked_at:until,published_at:until,evidence:'buyer detail'}));
    const page={projects:rows.map(row=>({...row,source:r.source})),source_status:{freelancer:{status:'success',complete:true}}};
    assert.equal(ledger.save(r,until,[page],rows.slice(0,1)).complete,false);
    assert.equal(ledger.save(r,until,[page],rows).complete,true);
    const later=now+8*86400000;
    assert.equal(ledger.save(r,new Date(later).toISOString(),[{...page,next_cursor:'next'}],rows).complete,false);
    assert.equal(ledger.window(r,later).published_since,'2026-11-30T12:00:00.000Z');
    assert.equal(canonical(rows[0].url),'https://www.freelancer.com/projects/1');
    assert.throws(()=>canonical('https://m.goofish.com./1'));
    assert.throws(()=>ledger.select('2026-12-01',[1,1]));
    ledger.select('2026-12-01',[1,2]);
    ledger.select('2026-12-01',[2,1]);
    assert.throws(()=>ledger.select('2026-12-02',[1,2]));
    ledger.output('2026-12-01','wechat','draft1');
    assert.throws(()=>ledger.output('2026-12-01','wechat','draft2'));
    ledger.output('2026-12-01','odoo','5');
  }finally{ledger.db.close();}
});

test('Lancers public details only, deadline and access restrictions',async()=>{
  const {detail,lancers}=await import('./adapters/sources/lancers.mjs');
  const job={'@type':'JobPosting',title:'Odoo 導入',description:'Odoo 開発',datePosted:'2026-12-01T09:00:00+09:00',
    validThrough:'2026-12-31T12:00:00+09:00',baseSalary:{currency:'JPY',value:{minValue:50000}}};
  const html='募集中<script type="application/ld+json">'+JSON.stringify(job)+'</script>';
  const row=detail('123',html,Date.parse('2026-12-02'));
  assert.equal(row.id,'lancers:123');
  assert.equal(row.budget.min,50000);
  assert.equal(detail('123',html,Date.parse('2027-01-01')).reason,'closed');
  assert.equal(detail('123','summary').reason,'detail_unverified');
  await assert.rejects(lancers('Odoo',0,async()=>new Response('',{status:202})),/202/);
});

test('unknown publication and access failures cannot masquerade as empty',async()=>{
  const result=await collect(['Odoo'],20,[],async()=>[{...project(1,'Odoo integration'),time_submitted:null}],
    ['freelancer'],{published_since:'2026-01-01T00:00:00Z'});

  assert.equal(result.review[0].reason,'unknown_publication_time');
  assert.equal(result.projects.length,0);
  for(const [error,status] of [[Error('HTTP 401'),'auth_failed'],[Error('HTTP 429'),'rate_limited'],[new DOMException('','TimeoutError'),'timeout']]){
    const out=await collect(['Odoo'],5,[],async()=>{throw error});
    assert.equal(out.source_status.freelancer.status,status);
  }
});

test('MCP advertises strict collection and rejects client-only Upwork as a server source',async()=>{
  const client=new Client({name:'collect-smoke',version:'1'});
  try{
    await client.connect(new StdioClientTransport({command:process.execPath,args:['server.mjs']}));
    const search=(await client.listTools()).tools.find(tool=>tool.name==='collect_search');
    for(const name of ['topic','strict_topic','published_since','cursor']) assert.ok(search.inputSchema.properties[name]);
    const result=await client.callTool({name:'collect_search',arguments:{topic:'odoo',strict_topic:true,sources:['upwork'],queries:['Odoo']}});
    assert.equal(result.isError,true);
  }finally{await client.close();}
});

test('strict multilingual delivery evidence and ambiguous mentions',async()=>{
  const rows=['implementación Odoo','implantação Odoo','migration Odoo','Odoo カスタマイズ','Odoo implementation with n8n','Odoo optional','Odoo migration with LLM','Build AI agent'];
  const result=await collect(['Odoo'],20,[],async()=>rows.map((title,i)=>project(i+1,title)),['freelancer'],{strict_topic:true,topic:'odoo'});
  assert.deepEqual(result.projects.map(x=>x.id).sort(),[1,2,3,4,5]);
  assert.equal(result.review[0].id,6);
});

test('official MCP page summaries preserve Upwork IDs and reject broken pagination',async()=>{
  const {officialPages}=await import('./scripts/upwork-pages.mjs');
  const first={jobs:[{id:'2056488576136638272',private:'omit'}],hasMore:true,next_cursor:'second'};
  const last={jobs:[],hasMore:false,cursor:'second'};
  const pages=officialPages([first,last]);
  assert.deepEqual(pages[0].projects,[{source:'upwork',id:'upwork:2056488576136638272'}]);
  assert.equal(pages[0].source_status.upwork.complete,false);
  assert.equal(pages[1].source_status.upwork.complete,true);
  assert.throws(()=>officialPages([first,first]));
  assert.throws(()=>officialPages([{jobs:[],hasMore:true}]));
  assert.throws(()=>officialPages([{jobs:[{id:123}],hasMore:false}]));
});
