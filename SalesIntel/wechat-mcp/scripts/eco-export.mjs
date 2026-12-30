// Local, read-only fallback for MCP installations without ecosystem routing.
import {readFileSync} from 'node:fs';
import {z} from 'zod';
import {registerRender} from '../packages/render/index.mjs';
import {withCharts} from '../skills/salesintel-ecosystem-editor/charts.mjs';
import {checkBrief} from '../skills/salesintel-ecosystem-editor/check.mjs';

const input=JSON.parse(readFileSync(process.argv[2],'utf8'));
registerRender((name,description,schema,run)=>{
  if(name!=='odoo_multilingual') return;
  const args=z.object(schema).parse({...input,theme:'bamboo',content_type:'ecosystem',blog_id:3});
  const errors=checkBrief('# '+args.zh_CN.title+'\n\n'+args.zh_CN.markdown);
  for(const code of ['zh_CN','en_US','ja_JP']){
    args[code].markdown=withCharts(args[code].markdown,code);
  }
  const result=run(args);
  const signature=html=>JSON.stringify({
    bars:html.match(/;width:[\d.]+%"><\/span>/g),
    sections:html.match(/<h2 /g)?.length,
    tables:[...html.matchAll(/<table .*?<\/table>/gs)].map(m=>m[0].match(/<tr>/g)?.length),
    sources:[...html.matchAll(/href="([^"]+)"/g)].map(m=>m[1]).sort(),
    volume:html.match(/Vol\.\d+/g),
    priorities:html.match(/\bP[012]\b/g)
  });
  const master=signature(result.versions.zh_CN.content);
  for(const code of ['en_US','ja_JP']){
    if(signature(result.versions[code].content)!==master) errors.push(code+': 八节、表格、来源、期号或优先级与中文主稿不一致');
  }
  if(errors.length || result.errors.length) throw Error([...errors,...result.errors].join('\n'));
  console.log(JSON.stringify(result));
});
