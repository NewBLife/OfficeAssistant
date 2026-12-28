import {z} from 'zod';
import {article,id,paging} from '../core/schema.mjs';
import {preview} from '../render/article.mjs';

export function registerPublish(tool,wechat) {
  tool('image_upload','上传 PNG/JPEG，cover 用作永久封面，body 返回正文图片 URL',{
    purpose:z.enum(['cover','body']),base64:z.string().max(14000000).base64()
  },async ({purpose,base64})=>{
    const bytes=Buffer.from(base64,'base64');
    const png=bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'));
    const jpg=bytes.subarray(0,3).equals(Buffer.from('ffd8ff','hex'));
    if ((!png && !jpg) || bytes.length>(purpose==='body'?1:10)*1024*1024)
      throw new Error('图片格式或大小不符：正文上限 1MB，封面 10MB');
    const form=new FormData();
    const ext=png?'png':'jpeg';
    form.append('media',new Blob([bytes],{type:'image/'+ext}),'image.'+ext);
    return wechat(purpose==='cover'?'/cgi-bin/material/add_material?type=image':'/cgi-bin/media/uploadimg',form);
  },true);
  tool('draft_create','创建单篇草稿，不公开发布。先核对本篇封面和正文配图，确认非测试图后传 images_reviewed=true。',{
    ...article,cover_media_id:id.refine(v=>!/^(test|demo|placeholder|sample|mock|测试|占位)([-_ ]?(cover|image|图|封面|\d+))*$/i.test(v),'不能使用测试封面'),
    images_reviewed:z.literal(true),reviewed:z.literal(true),allow_comments:z.boolean().default(false)
  },async args=>{
    const {warnings,errors,...item}=preview(args);
    if (errors.length) throw new Error(errors.join('；'));
    const result=await wechat('/cgi-bin/draft/add',{articles:[{...item,thumb_media_id:args.cover_media_id,
      need_open_comment:Number(args.allow_comments)}]});
    if (!result.media_id) throw new Error('没有收到草稿 ID，请先检查草稿箱');
    return {media_id:result.media_id,warnings};
  },true);
  tool('draft_list','查看草稿，写入结果不明时先核对',paging,({offset,limit})=>
    wechat('/cgi-bin/draft/batchget',{offset,count:limit,no_content:1}));
}
