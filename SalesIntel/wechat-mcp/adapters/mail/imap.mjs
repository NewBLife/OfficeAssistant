import {namespace} from './identity.mjs';

export function createImap(config, createClient = async options => {
  const {ImapFlow} = await import('imapflow');
  return new ImapFlow(options);
}) {
  const prefix = namespace(config);
  async function withMailbox(work) {
    const client = await createClient({
      host:config.host, port:config.port, secure:true, tls:{rejectUnauthorized:true},
      auth:{user:config.user, pass:config.password}, logger:false, disableAutoIdle:true,
      connectionTimeout:8000, greetingTimeout:8000, socketTimeout:12000
    });
    client.on('error', () => {});
    const deadline = setTimeout(() => client.close(), 25000);
    let lock;
    try {
      await client.connect();
      lock = await client.getMailboxLock(config.folder, {readOnly:true});
      return await work(client);
    } finally {
      clearTimeout(deadline);
      lock?.release();
      client.close();
    }
  }
  const mailboxId = client => prefix + client.mailbox.uidValidity + ':';
  async function fetchRaw(client, uid, maxBytes) {
    const row = await client.fetchOne(String(uid), {
      source:{start:0,maxLength:maxBytes + 1}, internalDate:true
    }, {uid:true});
    if (!row?.source || row.source.length > maxBytes) return null;
    return {id:mailboxId(client) + row.uid, raw:row.source, receivedAt:row.internalDate};
  }
  return {
    scan({since, from, subject, maxScan, maxBytes}) {
      return withMailbox(async client => {
        const count = client.mailbox.exists;
        if (!count) return {messages:[],scanned:0,skipped:0,truncated:false};
        const range = Math.max(1,count - maxScan + 1) + ':*';
        const criteria = {seq:range,since:new Date(since)};
        if (from) criteria.from = from;
        if (subject) criteria.subject = subject;
        const uids = await client.search(criteria, {uid:true}) || [];
        let skipped = 0;
        let bytes = 0;
        let scanned = 0;
        const messages = [];
        for (const uid of uids.sort((a,b) => b-a).slice(0,maxScan)) {
          if (bytes >= maxBytes * 4) break;
          scanned++;
          const row = await fetchRaw(client,uid,maxBytes);
          if (row) {
            bytes += row.raw.length;
            messages.push(row);
          } else skipped++;
        }
        return {messages,scanned,skipped,truncated:count > maxScan || scanned < uids.length};
      });
    },
    read({id,maxBytes}) {
      if (!id.startsWith(prefix)) return null;
      return withMailbox(async client => {
        const current = mailboxId(client);
        const uid = id.slice(current.length);
        if (!id.startsWith(current) || !/^[1-9]\d{0,9}$/.test(uid)) return null;
        return fetchRaw(client,uid,maxBytes);
      });
    }
  };
}
