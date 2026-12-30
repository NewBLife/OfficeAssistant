import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerRender} from '../packages/render/index.mjs';

test('both Odoo payloads default to cases and reject conflicting targets',()=>{
  const tools={};
  registerRender((name,desc,schema,run)=>tools[name]=run);
  const en_US={title:'Update',markdown:'Release'}, zh_CN={title:'更新',markdown:'发布'},ja_JP={title:'更新',markdown:'リリース'};
  for(const run of [args=>tools.article_export({...zh_CN,platform:'odoo',...args}),
    args=>tools.odoo_multilingual({en_US,zh_CN,ja_JP,...args})]){
    const blog=x=>x.create.values[0].field_values.find(f=>f.field==='blog_id').value;
    assert.equal(blog(run({})),6);
    assert.equal(blog(run({content_type:'ecosystem'})),3);
    assert.equal(run({content_type:'ecosystem',blog_id:6}).create,null);
    assert.equal(run({content_type:'overseas_cases',blog_id:3}).create,null);
  }
});

import {registerEcosystem} from '../packages/ecosystem/index.mjs';
import {verifyPage} from '../packages/ecosystem/sources.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {z} from 'zod';

const until='2026-01-08T00:00:00.000Z';
const commit=i=>({sha:String(i).padStart(40,'a'),commit:{message:'[IMP] inventory '+i,committer:{date:until}}});
function setup(t,request){
  const dir=mkdtempSync(join(tmpdir(),'eco-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const tools={};
  registerEcosystem((name,description,schema,run)=>{
    tools[name]=async args=>run(z.object(schema).parse(args));
  },pathToFileURL(dir+'/'),request);
  return {search:(sources=['core'],end=until)=>tools.ecosystem_search({sources,until:end}),
    history:(args={})=>tools.ecosystem_history(args),record:entry=>tools.ecosystem_record({entry})};
}
const review=({event_id})=>({event_id,evidence:'verified in source',decision:'include'});
const pageEntry=p=>({action:'page',source:p.source,until:p.until,fingerprint:p.fingerprint,reviews:p.events.map(review)});

test('independent failures, partial review rollback, resume and overlap',async t=>{
  let down=false;
  const {search,record,history}=setup(t,url=>{
    if(url.includes('documentation')||down) throw Error('HTTP 403');
    return JSON.stringify(new URL(url).searchParams.get('page')==='1'?Array.from({length:20},(_,i)=>commit(i)):[]);
  });
  const [p,bad]=(await search(['core','docs'])).results;
  assert.equal(p.since,'2026-01-01T00:00:00.000Z');
  assert.equal(p.events[0].status,'development');
  assert.equal(bad.status,'HTTP 403');
  await assert.rejects(record({...pageEntry(p),reviews:[]}));
  assert.equal((await history()).routes.length,0);
  const saved=await record(pageEntry(p));
  assert.equal(saved.complete,false);
  down=true;
  assert.equal((await search()).results[0].complete,false);
  assert.equal((await history()).routes[0].watermark,null);
  down=false;
  const next=(await search()).results[0];
  assert.equal(next.page,2);
  await assert.rejects(record(pageEntry(p)));
  assert.equal((await record(pageEntry(next))).complete,true);
  const again=(await search(['core'],'2026-01-20T00:00:00Z')).results[0];
  assert.equal(again.since,'2026-01-07T12:00:00.000Z');
  assert.deepEqual((await record(pageEntry(again))).revisions,saved.revisions);
  assert.equal((await history({limit:20})).more,false);
});

test('web allowlist, metadata dates, revision tracking and independent receipts',async t=>{
  const url='https://www.odoo.com/blog/news-1/example-123';
  for(const bad of ['https://www.odoo.com.evil.test','http://www.odoo.com','https://www.odoo.com/?token=abc']){
    await assert.rejects(verifyPage(bad,()=>assert.fail('unexpected fetch')),/白名单/);
  }
  const html='<title>News</title><meta property="article:modified_time" content="2026-01-07T00:00:00Z">';
  assert.equal((await verifyPage(url,()=>html)).verified,false);
  const {record,history}=setup(t,()=>html+'<script type="application/ld+json">{"@type":"NewsArticle","datePublished":"2026-01-05T00:00:00Z"}</script>');
  const web={action:'web',url,review:review({event_id:url})};
  const {revision}=await record(web);
  assert.equal((await record(web)).revision,revision);
  const update={...web,updated_at:'2026-01-07T00:00:00Z'};
  await assert.rejects(record(update));
  const newer=await record({...update,review:{...web.review,change:'public release'}});
  assert.notEqual(newer.revision,revision);
  assert.equal((await history({event_id:url})).events.length,2);
  const day='2026-01-08',reserve={action:'reserve',day,revisions:[newer.revision]};
  await record(reserve);
  await record(reserve);
  await assert.rejects(record({...reserve,revisions:[revision]}));
  await assert.rejects(record({...reserve,day:'2026-01-10'}));
  const receipt={action:'receipt',day,channel:'wechat',ref:'draft'};
  await record(receipt);
  await record(receipt);
  await assert.rejects(record({...receipt,ref:'different'}));
  await record({...receipt,channel:'odoo',ref:'28'});
  assert.equal((await history({day})).receipts.length,2);
});

test('listing links are same-origin discovery only; never treat blocked pages as zero updates',async t=>{
  const {search,history}=setup(t,url=>{
    if(url.includes('apps.odoo.com')) throw Error('HTTP 403');
    return '<a href="/blog/news-1/example-123#intro">x</a><a href="https://other.example/blog/news-1/test-42">bad</a>';
  });
  const [blog,apps]= (await search(['odoo_blog','odoo_apps'])).results;
  assert.deepEqual(blog.links,['https://www.odoo.com/blog/news-1/example-123']);
  assert.equal(blog.complete,false);
  assert.equal(apps.status,'HTTP 403');
  assert.deepEqual((await history()).routes,[]);
});

test('security revisions retain original disclosure and ignore changes after cutoff',async t=>{
  const {search}=setup(t,()=>JSON.stringify([{ghsa_id:'GHSA-abcd-1234-5678',summary:'Official patch',
    published_at:'2026-01-02T00:00:00Z',updated_at:'2026-01-11T00:00:00Z'}]));
  const [event]=(await search(['security'])).results[0].events;
  assert.equal(event.status,'advisory');
  assert.equal(event.updated_at,undefined);
  assert.equal(event.published_at,'2026-01-02T00:00:00.000Z');
});

test('issue discovery separates reports and PRs, does not infer delivery',async t=>{
  const row={number:1,title:'XML',state:'open',created_at:until,updated_at:until};
  const {search,record}=setup(t,url=>{
    assert.match(url,/odoo\/odoo\/issues\?/);
    assert.equal(new URL(url).searchParams.get('state'),'all');
    return JSON.stringify([row,{...row,number:2,pull_request:{}},
      {...row,number:3,state:'closed',pull_request:{}},
      {...row,number:4,state:'closed',pull_request:{merged_at:until}},
      {...row,number:5,updated_at:'2026-01-09T00:00:00Z'}]);
  });
  const [p]=(await search(['issues'])).results;
  assert.deepEqual(p.events.map(e=>e.status),['issue_open','pr_open','pr_closed_unverified','pr_merged']);
  assert.match(p.events[0].url,/issues\/1$/);
  assert.match(p.events[1].url,/pull\/2$/);
  assert.equal((await record(pageEntry(p))).revisions.length,4);
});

import {readFileSync,writeFileSync} from 'node:fs';
import {checkBrief} from '../skills/salesintel-ecosystem-editor/check.mjs';
import {preview} from '../packages/render/article.mjs';
test('eight-section example fits WeChat and Odoo and rejects incomplete editions',()=>{
  const md=readFileSync(new URL('./fixtures/eco-brief.md',import.meta.url),'utf8');
  assert.deepEqual(checkBrief(md),[]);
  for(const invalid of [md.replace('0/8','0/7'),md.replace('## 七','## 六'),md.replace('Vol.006','Vol.007'),md.replace('02｜','04｜'),md.replace('原始来源','链接'),md.replace('## 五、','## 五、官方合作伙伴政策及集成生态\n\n## 六、'),md.replace('报价建议','报价')])
    assert.ok(checkBrief(invalid).length);
  for(const platform of ['wechat','odoo']){
    const result=preview({title:md.split('\n')[0].slice(2),markdown:md.slice(md.indexOf('\n')),platform});
    assert.deepEqual(result.errors,[]);
    assert.equal(result.content.match(/<h2 /g).length,8);
    assert.equal(result.content.match(/<table /g).length,4);
  }
});

import {spawnSync} from 'node:child_process';
test('local ecosystem export binds blog 3 and blocks shortened translations',t=>{
  const dir=mkdtempSync(join(tmpdir(),'eco-export-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,'versions.json');
  const [title,...body]=readFileSync(new URL('./fixtures/eco-brief.md',import.meta.url),'utf8').split('\n');
  const zh_CN={title:title.slice(2),markdown:body.join('\n')};
  const mock={title:'Brief',markdown:zh_CN.markdown.replace(/\p{Script=Han}+/gu,'text')};
  function run(ja_JP){
    writeFileSync(file,JSON.stringify({zh_CN,en_US:mock,ja_JP}));
    return spawnSync(process.execPath,['scripts/eco-export.mjs',file],{encoding:'utf8'});
  }
  const result=run(mock);
  assert.equal(result.status,0,result.stderr);
  assert.equal(JSON.parse(result.stdout).blog_id,3);
  assert.notEqual(run({...mock,markdown:'Short summary'}).status,0);
});

import {withCharts} from '../skills/salesintel-ecosystem-editor/charts.mjs';
test('charts derive from numbered items and action rows, not impact tables',()=>{
  const md=readFileSync(new URL('./fixtures/eco-brief.md',import.meta.url),'utf8');
  const charted=withCharts(md);
  assert.equal(withCharts(charted),charted);
  assert.deepEqual(checkBrief(charted),[]);
  assert.match(charted,/技术事项分布 · 5/);
  assert.match(charted,/行动优先级 · 8/);
  assert.match(charted,/P0 立即验证.*\*\*3\*\*/);
  assert.match(withCharts(md,'ja_JP'),/対応の優先度 · 8/);
  assert.match(withCharts(md,'en_US'),/Proposed fixes.*\*\*4\*\*/);
  assert.doesNotMatch(withCharts(md.replace(/^### \d+｜.*$/gm,'')),/技术事项分布/);
  for(const platform of ['wechat','odoo']){
    const result=preview({title:'Brief',markdown:charted,platform});
    assert.deepEqual(result.errors,[]);
    assert.equal(result.content.match(/<blockquote /g).length,2);
    assert.equal(result.content.match(/vertical-align:middle/g).length,5);
    assert.equal(result.content.match(/width:37.5%/g).length,2);
  }
});
