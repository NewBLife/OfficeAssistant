import {DatabaseSync} from 'node:sqlite';
import {z} from 'zod';

const day=86400000;
const iso=ms=>new Date(ms).toISOString();
const route=z.object({source:z.string().min(1).refine(s=>!/goofish|xianyu|xiaohongshu|xhslink|闲鱼|小红书/i.test(s)),region:z.enum(['domestic','overseas']),
  group:z.string().min(1),channel:z.string().min(1)});
const key=r=>JSON.stringify(route.parse(r));
const blocked=['goofish.com','xianyu.com','2.taobao.com','xiaohongshu.com','xhslink.com'];
export function canonical(raw){
  const url=new URL(raw);
  const host=url.hostname.toLowerCase().replace(/\.+$/,'');
  if(!['https:','http:'].includes(url.protocol) || url.username || url.password ||
     blocked.some(d=>host===d || host.endsWith('.'+d))) throw Error('禁止的来源');
  url.hostname=host;
  url.hash='';
  url.pathname=url.pathname.replace(/\/+$/,'');
  for(const name of [...url.searchParams.keys()]){
    if(/token|signature|password|^auth$|^key$/i.test(name)) throw Error('禁止带凭据的链接');
    if(/^(utm_|gclid$|fbclid$)/i.test(name)) url.searchParams.delete(name);
  }
  url.searchParams.sort();
  return url.href;
}

const record=z.object({
  id:z.union([z.number().int().positive().safe(),z.string().min(1)]),
  url:z.string(),title:z.string().min(1),topic:z.enum(['odoo','odoo_ai','ai']),
  published_at:z.string().datetime({offset:true}).nullable(),
  decision:z.enum(['verified','review','rejected']),evidence:z.string().trim().min(1),
  checked_at:z.string().datetime({offset:true}),budget:z.string().optional(),
  customer:z.string().optional(),scope:z.string().optional(),deadline:z.string().datetime({offset:true}).optional()
});
export class Ledger {
  constructor(path){
    this.db=new DatabaseSync(path);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS routes(route TEXT PRIMARY KEY, watermark INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS cases(id INTEGER PRIMARY KEY, data TEXT NOT NULL, selected TEXT);
      CREATE TABLE IF NOT EXISTS aliases(alias TEXT PRIMARY KEY, case_id INTEGER REFERENCES cases(id));
      CREATE TABLE IF NOT EXISTS articles(day TEXT PRIMARY KEY, ids TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS outputs(day TEXT REFERENCES articles(day), channel TEXT, ref TEXT,
        PRIMARY KEY(day,channel));`);
  }
  transaction(fn){
    this.db.exec('BEGIN IMMEDIATE');
    try{
      const result=fn();
      this.db.exec('COMMIT');
      return result;
    }catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  window(r,now=Date.now()){
    const last=this.db.prepare('SELECT watermark FROM routes WHERE route=?').get(key(r));
    return {published_since:iso(last?last.watermark-day/2:now-7*day),until:iso(now)};
  }
  // Supply all reviewed records for one fixed window, never an isolated final page.
  save(r,until,pages,records){
    const routeKey=key(r);
    const end=Date.parse(z.string().datetime({offset:true}).parse(until));
    return this.transaction(()=>{
      const handled=new Set();
      for(const input of records){
        const row=record.parse(input);
        row.url=canonical(row.url);
        if(r.region==='domestic' && row.topic==='ai') throw Error('国内不收独立 AI');
        if(row.published_at && Date.parse(row.published_at)>end) continue;
        if(!row.published_at && row.decision==='verified') row.decision='review';
        const aliases=['id:'+r.source+':'+row.id,'url:'+row.url];
        const lookup=this.db.prepare('SELECT case_id FROM aliases WHERE alias=?');
        const ids=new Set(aliases.map(a=>lookup.get(a)?.case_id).filter(Boolean));
        if(ids.size>1) throw Error('案件身份冲突，需复核');
        const data=JSON.stringify({...row,source:r.source,region:r.region});
        let [id]=ids;
        if(!id) id=this.db.prepare('INSERT INTO cases(data) VALUES (?)').run(data).lastInsertRowid;
        else this.db.prepare('UPDATE cases SET data=? WHERE id=? AND selected IS NULL AND julianday(json_extract(data,\'$.checked_at\'))<=julianday(?)').run(data,id,row.checked_at);
        for(const alias of aliases) this.db.prepare('INSERT OR IGNORE INTO aliases VALUES (?,?)').run(alias,id);
        handled.add(row.id);
      }
      const complete=pages.length>0 && pages.every((p,i)=>{
        const status=p.source_status?.[r.source];
        return status && ['empty','success'].includes(status.status) &&
          (i===0?!p.cursor:p.cursor===pages[i-1].next_cursor) &&
          (i===pages.length-1?status.complete && !p.next_cursor:!!p.next_cursor) &&
          [...p.projects,...(p.review??[])].every(x=>x.source===r.source &&
            (handled.has(x.id) || Date.parse(x.published_at)>end));
      });
      if(complete) this.db.prepare('INSERT INTO routes VALUES (?,?) ON CONFLICT(route) DO UPDATE SET watermark=max(watermark,excluded.watermark)').run(routeKey,end);
      return {complete,handled:handled.size};
    });
  }
  candidates(topic,since,until){
    const timestamp=z.string().datetime({offset:true});
    const start=Date.parse(timestamp.parse(since)),end=Date.parse(timestamp.parse(until));
    return this.db.prepare('SELECT id,data FROM cases WHERE selected IS NULL').all()
      .map(({id,data})=>({...JSON.parse(data),case_id:id}))
      .filter(row=>row.topic===topic && row.decision==='verified' &&
        Date.parse(row.published_at)>=start && Date.parse(row.published_at)<=end &&
        (!row.deadline || Date.parse(row.deadline)>Date.now()))
      .sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at));
  }
  select(date,ids){
    z.string().date().parse(date);
    z.array(z.number().int().positive()).min(2).max(5).parse(ids);
    return this.transaction(()=>{
      const old=this.db.prepare('SELECT ids FROM articles WHERE day=?').get(date);
      const sorted=JSON.stringify([...ids].sort((a,b)=>a-b));
      if(old){
        if(old.ids!==sorted) throw Error('当日已有选稿');
        return date;
      }
      const topics=new Set();
      for(const id of ids){
        const item=this.db.prepare('SELECT data FROM cases WHERE id=? AND selected IS NULL').get(id);
        const row=item && JSON.parse(item.data);
        if(row?.decision!=='verified' || (row.deadline && Date.parse(row.deadline)<=Date.now())) throw Error('重复或无效案件');
        topics.add(row.topic);
        this.db.prepare('UPDATE cases SET selected=? WHERE id=?').run(date,id);
      }
      if(topics.size!==1) throw Error('请选择同主题案件');
      this.db.prepare('INSERT INTO articles VALUES (?,?)').run(date,sorted);
      return date;
    });
  }
  output(date,channel,ref){
    z.enum(['wechat','odoo']).parse(channel);
    z.string().trim().min(1).parse(ref);
    const result=this.db.prepare('INSERT INTO outputs VALUES (?,?,?) ON CONFLICT(day,channel) DO UPDATE SET ref=excluded.ref WHERE ref=excluded.ref').run(date,channel,ref);
    if(!result.changes) throw Error('该端已有不同记录，先回查');
  }
}
