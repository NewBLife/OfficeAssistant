import {z} from 'zod';
import {article} from '../core/schema.mjs';
import {preview} from './article.mjs';
import {socialTargets,socialExport} from './social.mjs';

export function registerRender(tool) {
  const version=z.object({title:z.string().trim().min(1).max(200),markdown:article.markdown});
  tool('odoo_multilingual','将 Agent 提供的英中日稿件排版为同一篇官网草稿的语言包，不写库。',{
    en_US:version,zh_CN:version,ja_JP:version,theme:article.theme
  },args=>{
    const versions={},errors=[],warnings=[];
    for (const code of ['en_US','zh_CN','ja_JP']) {
      const result=preview({...args[code],theme:args.theme,platform:'odoo',lang:code});
      versions[code]={name:result.title,content:result.content};
      errors.push(...result.errors.map(msg=>code+': '+msg));
      warnings.push(...result.warnings.map(msg=>code+': '+msg));
    }
    const fields={blog_id:2,...versions.en_US,is_published:false};
    return {versions,errors,warnings,create:errors.length?null:{model_name:'blog.post',
      values:[{field_values:Object.entries(fields).map(([field,value])=>({field,value}))}]}};
  });
  tool('article_export','导出微信、Odoo 官网草稿参数、头条、知乎、CSDN、YouTube 简介、Instagram 配文、Facebook 主页帖或 X 串文；不发布。',{
    ...article,platform:z.enum(['wechat','odoo','toutiao','zhihu','csdn',...socialTargets])
  },args=>{
    const {content,warnings,errors}=preview(args);
    if (socialTargets.includes(args.platform)) return socialExport(args,warnings,errors);
    if (args.platform==='odoo') {
      const fields={blog_id:2,name:args.title,content,is_published:false};
      return {platform:'odoo',format:'html',mode:'draft_payload',title:args.title,body:content,
        target:'bambooflow.tech / Technology',warnings,errors,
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
