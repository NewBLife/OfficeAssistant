import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import {Parser} from 'htmlparser2';
import {z} from 'zod';

const run=promisify(execFile);
const feeds={
  core:'odoo/odoo',docs:'odoo/documentation',upgrade:'odoo/upgrade-util',
  oca:'OCA/OpenUpgrade',oca_helpdesk:'OCA/helpdesk',oca_invoicing:'OCA/account-invoicing',
  issues:'odoo/odoo',security:'odoo/odoo'
};
export const feed=z.enum(Object.keys(feeds));
const listings={odoo_blog:'https://www.odoo.com/blog',odoo_apps:'https://apps.odoo.com/apps/modules/browse'};
export const sourceName=z.enum([...feed.options,...Object.keys(listings)]);
export const stamp=z.string().datetime({offset:true});
export const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const iso=value=>new Date(stamp.parse(value)).toISOString();
const websites=new Set(['www.odoo.com','odoo.com','apps.odoo.com','www.odoo.sh',
  'upgrade.odoo.com','odoo-community.org','shopify.dev','docs.stripe.com','developer.paypal.com',
  'www.nta.go.jp','www.tax.gov.cn','developers.line.biz','developer.woocommerce.com']);

export async function read(url){
  const {stdout}=await run('curl',['-q','-g','-sS','--proto','=https','--max-time','15',
    '--max-filesize','4194304','-A','SalesIntel-Ecosystem/0.5','-w','%{http_code}',url],
    {maxBuffer:5*1024*1024}).catch(e=>{throw Error(e.code===28?'timeout':'network_error');});
  const code=stdout.slice(-3);
  if(code!=='200') throw Error('HTTP '+code);
  return stdout.slice(0,-3);
}

export function publicUrl(raw){
  const u=new URL(raw);
  if(u.protocol!=='https:' || !websites.has(u.hostname) || u.port || u.username || u.password || u.search)
    throw Error('仅支持白名单 HTTPS 原页，不允许凭据、端口、查询参数或跳转');
  u.hash='';
  u.pathname=u.pathname.replace(/\/+$/,'');
  return u.href;
}

// A listing is a discovery aid, not a dated event or evidence of complete coverage.
export async function discover(source,request=read){
  const base=new URL(listings[source]);
  const links=new Set();
  const pattern=source==='odoo_blog'
    ? /^\/(?:[a-z]{2}(?:_[A-Z]{2})?\/)?blog\/[^/]+\/[^/]+-\d+$/
    : /^\/apps\/modules\/\d+\.\d+\/[\w-]+$/;
  new Parser({onopentag(name,a){
    if(name!=='a'||!a.href) return;
    try{
      const url=new URL(a.href,base);
      if(url.origin!==base.origin || url.search) return;
      const link=publicUrl(url.href);
      if(pattern.test(new URL(link).pathname)) links.add(link);
    }catch{} // Do not follow malformed links.
  }}).end(await request(base.href));
  return {source,status:links.size?'discovery_only':'unverified_layout',
    complete:false,links:[...links].slice(0,20),listing:base.href};
}

// Official publication metadata only. A sitemap/HTTP last-modified is not a publication date.
export async function verifyPage(raw,request=read){
  const url=publicUrl(raw);
  const html=await request(url);
  let title='',inTitle=false,script=null;
  const dates=new Set(),modified=new Set();
  function date(value,set){
    if(stamp.safeParse(value).success) set.add(iso(value));
    else if(z.string().date().safeParse(value).success) set.add(value);
  }
  function json(data){
    if(Array.isArray(data)) return data.forEach(json);
    if(!data || typeof data!=='object') return;
    if(data['@graph']) json(data['@graph']);
    if(!['Article','NewsArticle','BlogPosting','TechArticle','SoftwareApplication'].includes(data['@type'])) return;
    date(data.datePublished,dates);
    date(data.dateModified,modified);
  }
  new Parser({
    onopentag(name,a){
      if(name==='title') inTitle=true;
      if(name==='script' && a.type==='application/ld+json') script='';
      if(name==='meta'){
        const field=a.property||a.name||a.itemprop;
        if(['article:published_time','datePublished'].includes(field)) date(a.content,dates);
        if(['article:modified_time','dateModified'].includes(field)) date(a.content,modified);
      }
    },
    ontext(s){if(inTitle) title+=s;if(script!==null) script+=s;},
    onclosetag(name){
      if(name==='title') inTitle=false;
      if(name==='script' && script!==null){
        try{json(JSON.parse(script));}catch{} // malformed markup is not evidence
        script=null;
      }
    }
  }).end(html);
  title=title.trim().slice(0,400);
  const [published_at]=dates;
  if(!title || dates.size!==1 || Date.parse(published_at)>Date.now())
    return {verified:false,url,reason:'missing_or_conflicting_publication_evidence'};
  return {verified:true,event:{source:'web',event_id:url,title,url,published_at,
    modified_candidates:[...modified],status:'publication_metadata'}};
}

export async function fetchPage({source,since,until,page},request=read){
  const repo=feeds[feed.parse(source)];
  const security=source==='security';
  const issues=source==='issues';
  const path=issues?'/issues':security?'/security-advisories':'/commits';
  const url=new URL('https://api.github.com/repos/'+repo+path);
  const params={per_page:'20',page:String(page)};
  if(issues) Object.assign(params,{since,state:'all',sort:'updated',direction:'asc'});
  else if(!security) Object.assign(params,{since,until});
  url.search=new URLSearchParams(params);
  const rows=JSON.parse(await request(url.href));
  if(!Array.isArray(rows) || rows.length>20) throw Error('unexpected_response');
  const events=[];
  for(const r of rows){
    if(issues){
      // GitHub's issues endpoint includes PRs and has no upper time bound.
      const updated_at=iso(r.updated_at), published_at=iso(r.created_at);
      if(updated_at<since || updated_at>until || published_at>until) continue;
      const number=z.number().int().positive().parse(r.number);
      const state=z.enum(['open','closed']).parse(r.state);
      const pr=r.pull_request;
      const merged_at=pr?.merged_at?iso(pr.merged_at):null;
      if(merged_at && merged_at>until) continue;
      events.push({source,event_id:repo+'#'+number,title:z.string().trim().min(1).parse(r.title),
        published_at,updated_at,url:'https://github.com/'+repo+(pr?'/pull/':'/issues/')+number,
        status:!pr?'issue_'+state:merged_at?'pr_merged':state==='open'?'pr_open':'pr_closed_unverified',
        ...(merged_at?{merged_at}:{})});
      continue;
    }
    const id=security?r.ghsa_id:r.sha;
    if(!(security?/^GHSA-[\w-]+$/:/^[a-f0-9]{40}$/).test(id)) throw Error('invalid_identity');
    const published_at=iso(security?r.published_at:r.commit.committer.date);
    const title=z.string().trim().min(1).parse(security?r.summary:r.commit.message).split('\n')[0].slice(0,400);
    const event={source,event_id:repo+':'+id,title,published_at,
      url:'https://github.com/'+repo+(security?'/security/advisories/':'/commit/')+id,
      status:security?'advisory':'development'};
    const updated=security && r.updated_at?iso(r.updated_at):published_at;
    if(updated>published_at && updated<=until) event.updated_at=updated;
    if((event.updated_at??published_at)>=since && published_at<=until) events.push(event);
  }
  const next_page=rows.length===20?page+1:null;
  return {source,since,until,page,events,next_page,
    fingerprint:hash([source,since,until,page,events,next_page])};
}
