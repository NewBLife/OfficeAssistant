import {render} from './format.mjs';

export function preview({title, markdown, digest='', author='', theme='bamboo', platform='wechat',lang}) {
  const {content,errors,warnings} = render(markdown,platform,theme,lang);
  const words = ['稳赚','保证收益','百分百成功','转发领取','关注后领取','加微信','TODO',
    ...(process.env.REVIEW_TERMS || '').split('|')];
  const text = [title,author,digest,content.replace(/<[^>]*>/g,'')].join(' ').normalize('NFKC').replace(/\s/g,'');
  for (const word of new Set(words.map(w=>w.trim()).filter(Boolean))) {
    if (text.includes(word)) warnings.push('需人工复核：'+word);
  }
  return {title,author,digest,content,errors,warnings};
}
