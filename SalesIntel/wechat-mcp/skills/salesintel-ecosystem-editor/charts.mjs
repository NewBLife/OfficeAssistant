import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const labels={
  zh_CN:['技术事项分布','版本与迁移','模块修复提案','行动优先级','立即验证','重点评估','持续观察'],
  en_US:['Technical items','Versions & migration','Proposed fixes','Action priorities','Verify now','Evaluate','Monitor'],
  ja_JP:['技術項目の内訳','バージョン・移行','修正提案','対応の優先度','即時検証','重点評価','継続観察']
};

// Keep numeric labels and a text bar even in clients without inline styles.
function chart(title,names,counts){
  const total=counts.reduce((a,b)=>a+b,0);
  if(total<2) return '';
  const rows=counts.map((count,i)=>{
    const size=Math.round(count/total*10);
    return '> '+names[i]+'　'+'▰'.repeat(size)+'▱'.repeat(10-size)+'　**'+count+'**';
  });
  return ['> **'+title+' · '+total+'**',...rows].join('\n');
}

export function withCharts(markdown,lang='zh_CN'){
  const [tech,migration,fixes,priority,...levels]=labels[lang];
  const parts=markdown.replaceAll('\r','').split(/(?=^## )/m);
  if(parts.length!==9) throw Error('图表需要完整八节正文');
  const counts=parts.slice(2,4).map(section=>(section.match(/^### \d+[｜|]/gm)||[]).length);
  const actions=[0,1,2].map(i=>(parts[8].match(new RegExp('^- (?:✓\\s*)?P'+i+'[｜|]','gm'))||[]).length);
  function place(index,title,body){
    const lines=parts[index].split('\n');
    const start=lines.findIndex(line=>line.startsWith('> **'+title+' · '));
    if(start>=0){
      let end=start+1;
      while(lines[end]?.startsWith('> ')) end++;
      lines.splice(start,end-start);
    }
    const heading=lines.shift();
    parts[index]=[heading,body,lines.join('\n').trimStart()].filter(Boolean).join('\n\n');
  }
  place(1,tech,chart(tech,[migration,fixes],counts));
  place(8,priority,chart(priority,levels.map((label,i)=>'P'+i+' '+label),actions));
  return parts.join('');
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  process.stdout.write(withCharts(readFileSync(process.argv[2],'utf8'),process.argv[3]));
}
