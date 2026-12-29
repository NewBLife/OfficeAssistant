import sanitize from 'sanitize-html';
import {render} from '../render/format.mjs';

export function plainText(html) {
  return sanitize(html.replace(/<\/(p|div|li|h[1-6]|tr|blockquote)>|<br\s*\/?>/gi, '\n'), {
    allowedTags:[], allowedAttributes:{}
  }).replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, name) =>
    ({amp:'&',lt:'<',gt:'>',quot:'"','#39':"'",apos:"'",nbsp:' '})[name]).trim();
}

export function previewMail({subject, markdown, recipients}) {
  const html = sanitize(render(markdown, 'email').content, {
    allowedTags:sanitize.defaults.allowedTags,
    allowedAttributes:{a:['href']},
    allowedSchemes:['http','https'],
    allowProtocolRelative:false
  });
  const text = plainText(html);
  if (!text) throw new Error('邮件正文为空');
  return {subject, text, html, recipients:[...new Set(recipients)]};
}
