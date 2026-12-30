// Only public, structured job details qualify. Search cards are discovery links.
import sanitize from 'sanitize-html';
import {setTimeout as delay} from 'node:timers/promises';

const origin='https://www.lancers.jp';
const text=html=>sanitize(String(html??''),{allowedTags:[],allowedAttributes:{}}).trim();
let available=0;
async function read(url,request){
  if(request===fetch){
    const start=Math.max(available,Date.now());
    available=start+1100;
    await delay(start-Date.now());
  }
  const response=await request(url,{redirect:'error',signal:AbortSignal.timeout(12000)});
  if(response.status!==200) throw Error('HTTP '+response.status);
  const html=await response.text();
  if(!html.trim()) throw Error('empty document');
  return html;
}
export function detail(id,html,now=Date.now()){
  const url=origin+'/work/detail/'+id;
  const base={id:'lancers:'+id,url};
  const scripts=html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  const jobs=[];
  for(const [,raw] of scripts){
    const data=JSON.parse(raw);
    for(const node of [data].flat()) jobs.push(...(node?.['@graph']??[node]));
  }
  const job=jobs.find(j=>j?.['@type']==='JobPosting');
  if(!job?.title || !job.description) return {...base,reason:'detail_unverified'};
  const deadline=job.validThrough;
  const zoned=value=>typeof value==='string' && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value));
  if(/募集終了|受付終了|募集停止|キャンセル済/.test(text(html)) ||
      (zoned(deadline) && Date.parse(deadline)<=now)) return {...base,reason:'closed'};
  if(!zoned(deadline) || !/募集中|提案をする|提案する/.test(text(html))) return {...base,reason:'status_unverified'};
  const pay=job.baseSalary;
  return {...base,title:text(job.title),description:text(job.description),
    published_at:zoned(job.datePosted)?job.datePosted:null,deadline,status:'active',
    budget:{currency:pay?.currency,type:pay?.value?.unitText,min:pay?.value?.minValue??pay?.value?.value,max:pay?.value?.maxValue}};
}
export async function lancers(term,offset=0,request=fetch){
  const url=new URL('/work/search',origin);
  url.search=new URLSearchParams({keyword:term,page:String(1+offset/20)});
  const html=await read(url,request);
  const ids=[...new Set(Array.from(html.matchAll(/href=["'](?:https:\/\/www\.lancers\.jp)?\/work\/detail\/(\d+)(?=[?#"'])/g),m=>m[1]))];
  if(!ids.length && !/該当する仕事がありません|検索結果はありません/.test(text(html))) throw Error('unknown layout');
  const rows=[];
  for(const id of ids.slice(0,20)){
    try{rows.push(detail(id,await read(origin+'/work/detail/'+id,request)));}
    catch{rows.push({id:'lancers:'+id,url:origin+'/work/detail/'+id,reason:'detail_error'});}
  }
  rows.more=/rel=["']next["']/.test(html);
  rows.truncated=ids.length>20;
  return rows;
}
