export const groups={
  odoo:['Odoo','Odoo implementation','Odoo 導入','implementación Odoo','implantação Odoo','migration Odoo'],
  odoo_ai:['Odoo AI agent','Odoo MCP','Odoo AI OCR','Odoo LLM','Odoo 智能客服'],
  ai:['AI automation','AI agent','RAG','intelligent document processing']
};
const odoo=/\bodoo(?:erp)?(?:\s*\d+)?\b/i;
const ai=/\b(?:AI (?:agent[s]?|automation|assistant|OCR|chatbot)|LLMs?|GPT\w*|OpenAI|RAG|LangChain|machine learning|intelligent document processing|generative AI)\b|智能客服|生成AI/i;
const delivery=/\b(?:build|creat\w*|implement\w*|setup|set up|deploy\w*|integr\w*|develop\w*|customi[sz]\w*|migr\w*|upgrad\w*|support|configur\w*|fix|automat\w*|implanta\w*|installa\w*|développ\w*)|導入|開発|連携|保守|カスタマイズ|实施|开发|部署|升级|迁移|运维|集成|定制|对接|二开/i;
export function classify(title,body,strict){
  const parts=[title,...body.split(/[.!?。！？;；\n]+/)].map(s=>s.normalize('NFKC'));
  const mentions=re=>parts.some(s=>re.test(s));
  const requested=re=>parts.some((s,i)=>re.test(s) && (!strict ||
    (delivery.test(s) || (i===0 && delivery.test(parts[1]||''))) &&
    !/\b(?:optional|nice to have|not required|no AI|no Odoo)\b|非必需|不需要/i.test(s)));
  const hasOdoo=requested(odoo),hasAI=requested(ai);
  if(strict && (mentions(odoo)!==hasOdoo || mentions(ai)!==hasAI)) return;
  const topic=hasOdoo?(hasAI?'odoo_ai':'odoo'):hasAI?'ai':null;
  if(!topic) return;
  const evidence={};
  for(const [key,re] of [['odoo',odoo],['ai',ai]]) if(mentions(re))
    evidence[key]=re.test(title)?'title':'description';
  return {topic,evidence};
}
