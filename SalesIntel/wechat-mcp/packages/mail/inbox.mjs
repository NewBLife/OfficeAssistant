import {parseMessage} from './message.mjs';
import {classifyFeedback} from './feedback.mjs';

const maxBytes = 2 * 1024 * 1024;
const defaultSince = () => new Date(Date.now() - 30 * 86400000).toISOString().slice(0,10);

async function scan(adapter, options) {
  const since = options.since || defaultSince();
  const result = await adapter.scan({...options,since,maxScan:100,maxBytes});
  const parsed = [];
  const seen = new Set();
  let skipped = result.skipped;
  for (const raw of result.messages) {
    if (seen.has(raw.id)) continue;
    seen.add(raw.id);
    try {
      const message = await parseMessage(raw);
      if (!message.date) skipped++;
      else if (message.date.slice(0,10) >= since) parsed.push(message);
    } catch { skipped++; }
  }
  return {
    messages:parsed.sort((a,b) => b.date.localeCompare(a.date)),
    scanned:result.scanned, skipped, truncated:result.truncated
  };
}

const redact = text => text.replace(/\S+@\S+/g,'[email]').replace(/\+?\d[\d ()-]{8,}\d/g,'[number]');

export async function collectMail(adapter, options, account, ledger) {
  const {messages,...stats} = await scan(adapter,options);
  const from = options.from?.toLowerCase();
  const subject = options.subject?.toLowerCase();
  const matches = messages.filter(message =>
    (!from || message.from.some(value => value.toLowerCase().includes(from))) &&
    (!subject || message.subject.toLowerCase().includes(subject)) &&
    !classifyFeedback(message,account,ledger));
  return {
    ...stats, truncated:stats.truncated || matches.length > options.limit,
    items:matches.slice(0,options.limit).map(message => ({
      id:message.id, subject:redact(message.subject), date:message.date, excerpt:redact(message.text).slice(0,1800)
    }))
  };
}

export async function readMail(adapter, id) {
  const raw = await adapter.read({id,maxBytes});
  if (!raw) throw new Error('邮件不存在、标识已失效或超出读取上限');
  const {subject,from,date,text} = await parseMessage(raw);
  return {id,subject,from,date,text:text.slice(0,20000),truncated:text.length > 20000};
}

export async function mailFeedback(adapter, options, account, ledger) {
  const {messages,...stats} = await scan(adapter,options);
  const entries = messages.map(message => classifyFeedback(message,account,ledger))
    .filter(entry => entry && entry.kind !== 'other_dsn');
  const selected = entries.slice(0,options.limit);
  return {
    ...stats, truncated:stats.truncated || entries.length > options.limit,
    events:selected.filter(entry => entry.kind !== 'unmatched_bounce'),
    unmatched_bounces:selected.filter(entry => entry.kind === 'unmatched_bounce')
  };
}
