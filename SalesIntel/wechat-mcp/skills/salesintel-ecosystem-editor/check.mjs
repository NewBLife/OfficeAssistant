import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const headings=['核心结论','核心版本及升级迁移','核心模块修复提案','OCA第三方模块生态',
  '项目实施与交付影响','市场业务机会','本期综合判断','合作伙伴行动清单'];

export function checkBrief(markdown){
  const errors=[];
  const text=markdown.replaceAll('**','').replaceAll('\r','').trim();
  const date=text.match(/^# Odoo ERP生态简报｜(\d{4}\.\d{2}\.\d{2})$/m)?.[1];
  const vol=text.match(/^Vol\.(\d{3,})｜增量监控：.+$/m)?.[1];
  if(!date || !vol || !text.endsWith('Odoo ERP生态简报 · '+date+' · Vol.'+vol)) errors.push('标题、监控期或页尾期号不一致');
  if(/\{[^}]+\}|复制行动清单|s2\/favicons|utm_source=|GitHub context:/.test(text)) errors.push('未替换模板或残留网页控件');
  const [, ...parts]=text.split(/^## /m);
  if(parts.length!==headings.length) errors.push('必须有八节');
  headings.forEach((expected,i)=>{
    const [heading,...body]=(parts[i]||'').split('\n');
    const prefix='一二三四五六七八'[i]+'、';
    const title=heading.slice(prefix.length);
    if(!heading.startsWith(prefix) || !(typeof expected==='string'?title===expected:expected.test(title)) || !body.join('').trim())
      errors.push('检查第'+(i+1)+'节标题和正文');
  });
  if(parts.length!==headings.length) return errors;
  const count=(parts[0].match(/^- /gm)||[]).length;
  if(!count || count>5) errors.push('检查核心结论条数');
  for(const [i,min] of [[1,1],[3,6],[4,1],[6,7]]){
    const rows=parts[i].split('\n').filter(line=>/^\|.*\|$/.test(line) && !/^\|[-: |]+$/.test(line));
    if(rows.length<min+1) errors.push('第'+(i+1)+'节缺少表格或数据行');
  }
  let n=0;
  for(const part of parts.slice(1,3)){
    const cards=part.split(/^### (?=\d+｜)/m);
    if(cards.length-1!==(part.match(/技术标题：/g)||[]).length) errors.push('技术标题须与编号逐项对应');
    for(const [i,card] of cards.slice(1).entries()){
      if(!/[^\n]+ · \d{4}-\d{2}-\d{2} · P[012]$/.test(cards[i].trim())) errors.push('缺少事项状态、日期或优先级');
      const item=card.split(/^### /m)[0];
      if(!item.startsWith(String(++n).padStart(2,'0')+'｜') ||
         !['技术标题','实施影响','建议','原始来源'].every(s=>item.includes(s)) ||
         !/原始来源：\[[^\]]+\]\(https:\/\/[^\s]+\)/.test(item)) errors.push('技术事项 '+n+' 编号、字段或原文链接缺失');
    }
  }
  if(!/\]\(https:\/\//.test(parts.slice(1,4).join(''))) errors.push('缺少来源');
  for(const [i,label] of [[1,'官方版本状态'],[4,'报价建议'],[6,'本期经营建议'],[6,'信息覆盖说明']])
    if(!parts[i].includes(label)) errors.push('缺少'+label);
  const actions=parts[7].match(/^- (?:✓\s*)?P[012]｜.+$/gm)||[];
  const progress=actions.filter(a=>a.includes('✓')).length+'/'+actions.length;
  if(!actions.length || parts[7].match(/行动执行进度：(\d+\/\d+)/)?.[1]!==progress) errors.push('行动级别、条数或完成进度不一致');
  return errors;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const errors=checkBrief(readFileSync(process.argv[2],'utf8'));
  console.log(errors.length?errors.join('\n'):'八节结构检查通过；仍需核验原文与三语内容');
  process.exitCode=errors.length?1:0;
}
