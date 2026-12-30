import {flattenLists} from './wechat-list.mjs';
import MarkdownIt from 'markdown-it';
import sanitize from 'sanitize-html';

export const themes = {
  bamboo: {accent:'#11634f', tint:'#edf7f2', heading:'sans-serif'},
  journal: {accent:'#914322', tint:'#fff5eb', heading:'serif'},
  tech: {accent:'#2351a1', tint:'#eff5ff', heading:'sans-serif'}
};
const parser = new MarkdownIt({html:false, breaks:true, linkify:false});
const tags = ['p','h1','h2','h3','h4','h5','h6','strong','em','blockquote','ul','ol','li',
  'table','thead','tbody','tr','th','td','img','code','pre','br','hr','s','a'];
function styles({accent,tint,heading}) {
  const border = 'border:1px solid #d3dadf;padding:6px';
  return {
    ...Object.fromEntries([1,2,3,4,5,6].map(level => ['h'+level,
      'font-family:'+heading+';font-size:'+Math.max(16,24-level*2)+'px;color:'+accent+';margin:24px 0 12px'])),
    p:'margin:16px 0;color:#273b36;font-size:16px;line-height:1.85',
    strong:'color:'+accent, a:'color:'+accent,
    blockquote:'padding:4px 16px;background:'+tint+';border-left:4px solid '+accent+';margin:20px 0',
    pre:'white-space:pre-wrap;background:#f3f4f5;padding:12px;overflow-wrap:anywhere',
    code:'font-family:monospace;font-size:14px;background:#f3f4f5',
    table:'width:100%;border-collapse:collapse;font-size:14px;word-break:break-word',
    th:border+';background:'+tint, td:border, img:'max-width:100%;height:auto',
    li:'margin:6px 0;line-height:1.8',hr:'border:0;border-top:1px solid '+accent
  };
}

export function render(markdown, platform='wechat', theme='bamboo', lang='zh_CN') {
  const warnings = [];
  const errors = [];
  const refs = [];
  const tokens = parser.parse(markdown, {});
  const sharedLayout = platform === 'wechat' || platform === 'odoo';
  const footnotes = sharedLayout || platform === 'toutiao';
  for (const block of tokens) {
    let ref = 0;
    for (const token of block.children || []) {
      if (token.type === 'image') {
        const url = token.attrGet('src') || '';
        if (platform==='wechat' && /测试图|占位图|示例图|^(test|demo|placeholder)( image)?$/i.test(token.content.trim()))
          errors.push('请替换测试或占位正文图片');
        if (platform === 'wechat' && !/^https?:\/\/mmbiz\.qpic\.cn\//i.test(url)) {
          errors.push('正文图片请先上传微信并替换为微信图片地址');
          token.attrSet('src','');
        } else if (!/^https?:\/\//i.test(url)) warnings.push('请核对相对图片路径');
      }
      if (!footnotes) continue;
      if (token.type === 'link_open') {
        const url = token.attrGet('href');
        if (/^https?:\/\//i.test(url)) {
          if (!refs.includes(url)) refs.push(url);
          ref = refs.indexOf(url)+1;
        } else warnings.push('非网页链接仅保留文字');
        token.type='text';
        token.content='';
      } else if (token.type === 'link_close') {
        token.type='text';
        token.content=ref ? '['+ref+']' : '';
        ref=0;
      }
    }
  }
  const wechat = platform==='wechat';
  let html = parser.renderer.render(sharedLayout ? flattenLists(tokens) : tokens, parser.options, {});
  if (sharedLayout) html=html.replace(/>\n+</g,'><');
  if (refs.length) {
    const heading = lang === 'en_US' ? 'References' : lang === 'ja_JP' ? '参考文献' : '参考资料';
    html += '<hr><h3>'+heading+'</h3>'+refs.map((url,i)=>{
      const escaped = parser.utils.escapeHtml(url);
      const link = platform === 'odoo' ? '<a href="'+escaped+'">'+escaped+'</a>' : escaped;
      return '<p>['+(i+1)+'] '+link+'</p>';
    }).join('');
  }
  const css = styles(themes[theme]);
  let content = sanitize(html, {
    allowedTags:tags, allowedAttributes:{img:['src','alt'],a:['href'],ol:['start']},
    allowedSchemes:['https','http'], allowProtocolRelative:false,
    exclusiveFilter:frame=>frame.tag==='img' && !frame.attribs.src
  }).replace(/<([a-z0-9]+)(?=[ >])/g, (tag,name) =>
    css[name] ? tag + ' style="' + css[name] + '"' : tag);
  // Generated chart rows only. Never accept arbitrary styles from Markdown.
  if(sharedLayout) content=content.replace(/<blockquote [^>]+>.*?<\/blockquote>/gs,block=>{
    const total=Number(block.match(/ · (\d+)<\/strong>/)?.[1]);
    if(!Number.isSafeInteger(total) || total<2) return block;
    return block.replace(/　[▰▱]{10}　(?=<strong [^>]+>(\d+)<\/strong>)/g,(row,value)=>{
      if(Number(value)>total) return row;
      const percent=Math.round(10000*Number(value)/total)/100;
      const track='display:inline-block;vertical-align:middle;width:38%;height:9px;border-radius:5px;background:#d6e6e1';
      const bar='display:block;height:100%;border-radius:5px;background:'+themes[theme].accent;
      return '　<span style="'+track+'"><span style="'+bar+';width:'+percent+'%"></span></span>　';
    });
  });
  if (!content.trim()) errors.push('正文为空');
  if (platform==='wechat' && (content.length>20000 || Buffer.byteLength(content)>1048576))
    errors.push('正文超出微信工具长度上限，请拆分');
  if (platform==='csdn') warnings.push('Markdown 导出保留原始文本，不含主题样式；请核对链接及图片');
  return {content,errors,warnings};
}
