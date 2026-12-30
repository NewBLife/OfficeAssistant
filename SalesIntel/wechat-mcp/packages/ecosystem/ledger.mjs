import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {hash} from './sources.mjs';

const hour=3600000;
const iso=ms=>new Date(ms).toISOString();
export function withLedger(state,fn,write=false){
  const path=fileURLToPath(new URL('ecosystem.sqlite',state));
  if(write) mkdirSync(state,{recursive:true,mode:0o700});
  const readOnly=!write && existsSync(path);
  const db=new DatabaseSync(write||readOnly?path:':memory:',{readOnly});
  try{
    db.exec('PRAGMA busy_timeout=3000');
    if(!readOnly) db.exec(`
      CREATE TABLE IF NOT EXISTS routes(source TEXT PRIMARY KEY, watermark TEXT, pending TEXT);
      CREATE TABLE IF NOT EXISTS revisions(
        revision TEXT PRIMARY KEY, event_id TEXT NOT NULL, effective TEXT NOT NULL,
        data TEXT NOT NULL, issue TEXT, UNIQUE(event_id,effective));
      CREATE TABLE IF NOT EXISTS issues(day TEXT PRIMARY KEY, revisions TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS receipts(day TEXT REFERENCES issues(day),channel TEXT,
        ref TEXT NOT NULL, PRIMARY KEY(day,channel), UNIQUE(channel,ref));`);
    return fn(new Ledger(db));
  }finally{db.close();}
}
class Ledger {
  constructor(db){this.db=db;}
  atomic(fn){
    this.db.exec('BEGIN IMMEDIATE');
    try{
      const result=fn();
      this.db.exec('COMMIT');
      return result;
    }catch(e){this.db.exec('ROLLBACK');throw e;}
  }
  window(source,until){
    const row=this.db.prepare('SELECT * FROM routes WHERE source=?').get(source);
    if(row?.pending) return JSON.parse(row.pending);
    if(row?.watermark && until<=row.watermark) throw Error('该窗口已完成，请更新截止时间');
    const start=row?.watermark?Date.parse(row.watermark)-12*hour:Date.parse(until)-168*hour;
    return {source,since:iso(start),until,page:1};
  }
  insert(event,review){
    if(review.decision==='skip') return null;
    const effective=event.updated_at??event.published_at;
    const revision=hash([event.event_id,effective]);
    const old=this.db.prepare('SELECT revision FROM revisions WHERE revision=?').get(revision);
    if(old) return revision;
    const prior=this.db.prepare('SELECT effective FROM revisions WHERE event_id=? ORDER BY effective DESC LIMIT 1').get(event.event_id);
    if(prior && (!review.change || effective<=prior.effective)) throw Error('同事件须有更新日期和实质变化说明');
    this.db.prepare('INSERT INTO revisions(revision,event_id,effective,data) VALUES(?,?,?,?)')
      .run(revision,event.event_id,effective,JSON.stringify({...event,review}));
    return revision;
  }
  savePage(result,reviews){
    return this.atomic(()=>{
      const {source,since,until,page,events,next_page}=result;
      const expected=this.window(source,until);
      if(expected.since!==since || expected.until!==until || expected.page!==page) throw Error('页面已过期，请重新检索');
      const decisions=new Map(reviews.map(r=>[r.event_id,r]));
      if(reviews.length!==events.length || events.some(e=>!decisions.has(e.event_id))) throw Error('请逐条完成审核');
      const revisions=events.map(e=>this.insert(e,decisions.get(e.event_id))).filter(Boolean);
      const pending=next_page?JSON.stringify({source,since,until,page:next_page}):null;
      this.db.prepare(`INSERT INTO routes VALUES (?,?,?) ON CONFLICT(source) DO UPDATE SET
        watermark=coalesce(excluded.watermark,routes.watermark),pending=excluded.pending`)
        .run(source,next_page?null:until,pending);
      return {revisions,next_page,complete:!pending};
    });
  }
  history({event_id,day,offset,limit}){
    const where=event_id?'WHERE event_id=?':day?'WHERE issue=?':'';
    const args=event_id?[event_id]:day?[day]:[];
    const rows=this.db.prepare('SELECT * FROM revisions '+where+' ORDER BY effective DESC,revision LIMIT ? OFFSET ?')
      .all(...args,limit+1,offset);
    const events=rows.slice(0,limit).map(({revision,data,issue})=>({revision,issue,...JSON.parse(data)}));
    const receipts=day?this.db.prepare('SELECT * FROM receipts WHERE day=?').all(day):[];
    return {events,receipts,more:rows.length>limit,routes:this.db.prepare('SELECT * FROM routes').all()};
  }
  reserve(day,ids){
    return this.atomic(()=>{
      const sorted=JSON.stringify([...new Set(ids)].sort());
      const old=this.db.prepare('SELECT revisions FROM issues WHERE day=?').get(day);
      if(old && old.revisions!==sorted) throw Error('本期已选稿，禁止覆盖');
      if(!old){
        const identities=new Set();
        for(const id of ids){
          const row=this.db.prepare(`SELECT event_id FROM revisions r WHERE revision=? AND issue IS NULL
            AND NOT EXISTS (SELECT 1 FROM revisions n WHERE n.event_id=r.event_id AND n.effective>r.effective)`).get(id);
          if(!row || identities.has(row.event_id)) throw Error('事件不存在、重复或已被占用');
          identities.add(row.event_id);
          this.db.prepare('UPDATE revisions SET issue=? WHERE revision=?').run(day,id);
        }
        this.db.prepare('INSERT INTO issues VALUES(?,?)').run(day,sorted);
      }
      return {day,reserved:true};
    });
  }
  receipt(day,channel,ref){
    const saved=this.db.prepare(`INSERT INTO receipts VALUES(?,?,?) ON CONFLICT(day,channel)
      DO UPDATE SET ref=excluded.ref WHERE receipts.ref=excluded.ref`).run(day,channel,ref);
    if(!saved.changes) throw Error('回执冲突，先回查平台');
    return {day,channel,ref};
  }
}
