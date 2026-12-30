import {officialPages} from './upwork-pages.mjs';
// Local only. Never expose ledger writes on the public search endpoint.
import {mkdirSync,readFileSync} from 'node:fs';
import {Ledger} from '../packages/collect/ledger.mjs';

process.umask(0o077);
const input=JSON.parse(readFileSync(0,'utf8'));
const state=new URL('../state/',import.meta.url);
mkdirSync(state,{recursive:true});
const ledger=new Ledger(new URL('cases.sqlite',state));
try{
  const official=input.route?.source==='upwork';
  if(official && input.route.channel!=='official_mcp') throw Error('Upwork 仅支持官方 MCP 渠道');
  const actions={
    window:()=>ledger.window(input.route),
    save:()=>ledger.save(input.route,input.until,official ? officialPages(input.pages) : input.pages,input.records),
    candidates:()=>ledger.candidates(input.topic,input.since,input.until),
    select:()=>ledger.select(input.date,input.ids),
    output:()=>ledger.output(input.date,input.channel,input.ref),
    status:()=>ledger.db.prepare('SELECT channel,ref FROM outputs WHERE day=?').all(input.date)
  };
  const action=process.argv[2];
  if(!Object.hasOwn(actions,action)) throw Error('未知操作');
  console.log(JSON.stringify(actions[action]()??{ok:true}));
}finally{ledger.db.close();}
