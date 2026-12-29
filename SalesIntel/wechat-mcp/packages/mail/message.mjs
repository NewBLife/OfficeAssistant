import {simpleParser} from 'mailparser';
import {plainText} from './preview.mjs';

const ids = value => (Array.isArray(value) ? value.join(' ') : String(value || '')).match(/<[^<>\s]+>/g) || [];
function header(bytes, name) {
  const section = bytes.toString('latin1').split(/\r?\n\r?\n/,1)[0].replace(/\r?\n[ \t]+/g,' ');
  return section.split(/\r?\n/).find(line => line.toLowerCase().startsWith(name + ':'))
    ?.slice(name.length + 1).trim();
}

export async function parseMessage(message) {
  const mail = await simpleParser(message.raw, {
    keepDeliveryStatus:true, ignoreEmbedded:true, skipImageLinks:true, skipHtmlToText:true,
    skipTextToHtml:true, checksumAlgo:false
  });
  const report = mail.headers.get('content-type');
  const isDsn = report?.value === 'multipart/report' && report.params?.['report-type'] === 'delivery-status';
  const date = new Date(message.receivedAt || mail.date || NaN);
  let delivery = null;
  if (isDsn) {
    const status = mail.attachments.find(part => part.contentType === 'message/delivery-status')?.content;
    const original = mail.attachments.find(part => ['message/rfc822','text/rfc822-headers'].includes(part.contentType));
    const actions = (status?.toString('latin1').match(/^action:\s*(failed|delayed)\s*$/gim) || [])
      .map(line => line.split(':')[1].trim().toLowerCase());
    delivery = {
      ids:original ? ids(header(original.content,'message-id')) : [],
      kind:actions.includes('failed') ? 'bounce' : actions.includes('delayed') ? 'delayed' : null
    };
  }
  return {
    id:message.id, date:Number.isNaN(date.getTime()) ? null : date.toISOString(),
    from:mail.from?.value.map(entry => entry.address || '').filter(Boolean) || [],
    subject:(mail.subject || '').slice(0,500), text:mail.text || plainText(mail.html || ''),
    replyIds:ids(mail.inReplyTo), references:ids(mail.references), delivery
  };
}
