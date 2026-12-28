export const keywords = {
  odoo:['odoo','odooerp'],
  rag:['RAG','langchain'],
  n8n:['n8n','make.com'],
  agent:['chatbot','voicebot']
};

export function strategy(rows,goal) {
  const scores = [];
  for (const topic of Object.keys(keywords)) {
    const samples = rows.filter(r=>r.topic.toLowerCase()===topic && r[goal]!=null);
    if (!samples.length) continue;
    const average = samples.reduce((total,row)=>total+row[goal],0)/samples.length;
    scores.push({topic,articles:samples.length,average});
  }
  const ranked = scores.filter(s=>s.articles>=2).sort((a,b)=>b.average-a.average);
  const winner = ranked.length>=2 && ranked[0].average>ranked[1].average ? ranked[0].topic : null;
  const queries = Object.values(keywords).map(pair=>pair[0]);
  if (winner) queries.push(keywords[winner][1]);
  return {goal,scores,winner,queries,reason:winner ?
    '同周期单篇均值领先，追加一个相关搜索词，其余主题继续探索' :
    '至少两个主题各需两篇可比文章且均值不并列；维持基础词'};
}
