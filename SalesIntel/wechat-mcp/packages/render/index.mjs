import {z} from 'zod';
import {article} from '../core/schema.mjs';
import {preview} from './article.mjs';
import {socialTargets,socialExport} from './social.mjs';

const destination={
  content_type:z.enum(['overseas_cases','ecosystem']).default('overseas_cases'),
  blog_id:z.union([z.literal(3),z.literal(6)]).optional()
};
function resolveSite({content_type,blog_id},errors){
  const site=content_type==='ecosystem'
    ? {blog_id:3,target:'bambooflow.tech / Odoo生态周报'}
    : {blog_id:6,target:'bambooflow.tech / Odoo和AI案件信息'};
  if(blog_id!==undefined && blog_id!==site.blog_id) errors.push('栏目与内容类型不符，不生成写入参数');
  return site;
}
const imageGuidance='官网封面和正文插图采用与本期内容相关的场景化背景，以淡色系为主。封面独立无字，人工核对主体对比、标题可读性和手机裁切。';

export function registerRender(tool) {
  const version=z.object({title:z.string().trim().min(1).max(200),markdown:article.markdown});
  tool('odoo_multilingual','将 Agent 提供的英中日稿件排版为同一篇官网草稿的语言包，不写库。',{
    ...destination,en_US:version,zh_CN:version,ja_JP:version,theme:article.theme
  },args=>{
    const versions={},errors=[],warnings=[];
    const site=resolveSite(args,errors);
    for (const code of ['en_US','zh_CN','ja_JP']) {
      const result=preview({...args[code],theme:args.theme,platform:'odoo',lang:code});
      const alt=Array.from(result.content.matchAll(/alt="([^"]*)"/g),m=>m[1]);
      const copy=[result.title,result.content.replace(/<[^>]*>/g,''),...alt].join(' ');
      if((code==='en_US' && /\p{Script=Han}/u.test(copy)) ||
         (code==='ja_JP' && /竹流科技|案件信息分享|市场观察|收集日期|未公开|技术方案|生态简报|本期重点结论|合作伙伴行动清单/.test(copy)))
        errors.push(code+': 检测到中文残留，请核对品牌、正文和图片说明');
      if(result.content.includes('<img')) warnings.push(code+': 请人工核对图内文字、授权和匿名访问');
      versions[code]={name:result.title,content:result.content};
      errors.push(...result.errors.map(msg=>code+': '+msg));
      warnings.push(...result.warnings.map(msg=>code+': '+msg));
    }
    const fields={blog_id:site.blog_id,...versions.en_US,is_published:false};
    return {...site,image_guidance:imageGuidance,versions,errors,warnings,create:errors.length?null:{model_name:'blog.post',
      values:[{field_values:Object.entries(fields).map(([field,value])=>({field,value}))}]}};
  });
  tool('article_export','导出微信、Odoo 官网草稿参数、头条、知乎、CSDN、YouTube 简介、Instagram 配文、Facebook 主页帖或 X 串文；不发布。',{
    ...article,...destination,platform:z.enum(['wechat','odoo','toutiao','zhihu','csdn',...socialTargets])
  },args=>{
    const {content,warnings,errors}=preview(args);
    if (socialTargets.includes(args.platform)) return socialExport(args,warnings,errors);
    if (args.platform==='odoo') {
      const site=resolveSite(args,errors);
      const fields={blog_id:site.blog_id,name:args.title,content,is_published:false};
      return {platform:'odoo',format:'html',mode:'draft_payload',title:args.title,body:content,
        ...site,image_guidance:imageGuidance,warnings,errors,
        create:errors.length ? null : {model_name:'blog.post',values:[{
          field_values:Object.entries(fields).map(([field,value])=>({field,value}))
        }]}};
    }
    const markdown=args.platform==='csdn';
    return {title:args.title,platform:args.platform,format:markdown?'markdown':'html',
      body:markdown?args.markdown:content,warnings,errors};
  });
  tool('article_preview','离线排版并提示风险，不能代替平台审核',article,preview);
}
