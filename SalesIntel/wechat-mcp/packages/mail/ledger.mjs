import {createHash, randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

export async function openMailLedger(state) {
  let DatabaseSync;
  try { ({DatabaseSync} = await import('node:sqlite')); }
  catch { throw new Error('邮件台账需要 Node.js 22.13 或更新版本'); }
  await mkdir(state, {recursive:true, mode:0o700});
  const db = new DatabaseSync(fileURLToPath(new URL('mail.sqlite', state)));
  try {
    db.exec(`PRAGMA busy_timeout=5000;
      PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS batches (
        account TEXT, batch TEXT, article TEXT NOT NULL, fingerprint TEXT NOT NULL,
        PRIMARY KEY(account,batch)
      );
      CREATE TABLE IF NOT EXISTS deliveries (
        account TEXT, batch TEXT, recipient TEXT, message_id TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY(account,batch,recipient)
      );`);
  } catch {
    db.close();
    throw new Error('无法初始化邮件台账');
  }
  return {
    ensureBatch(account, batch, article, outgoing) {
      const fingerprint = createHash('sha256').update(JSON.stringify([
        outgoing.subject, outgoing.text, outgoing.html, [...outgoing.recipients].sort(), outgoing.from
      ])).digest('hex');
      db.prepare('INSERT OR IGNORE INTO batches VALUES (?,?,?,?)').run(account,batch,article,fingerprint);
      const row = db.prepare('SELECT article,fingerprint FROM batches WHERE account=? AND batch=?').get(account,batch);
      if (row.article !== article || row.fingerprint !== fingerprint)
        throw new Error('批次已绑定其他文章、内容或收件人，请使用新批次');
    },
    claim(account, batch, recipient, domain) {
      const messageId = '<' + randomUUID() + '@' + domain + '>';
      const row = db.prepare(`INSERT INTO deliveries (account,batch,recipient,message_id,status)
        VALUES (?,?,?,?,'pending') ON CONFLICT(account,batch,recipient)
        DO UPDATE SET status='pending', updated_at=CURRENT_TIMESTAMP WHERE status='retryable'
        RETURNING message_id`).get(account,batch,recipient,messageId);
      return row?.message_id;
    },
    finish(account, batch, recipient, status) {
      db.prepare(`UPDATE deliveries SET status=?, updated_at=CURRENT_TIMESTAMP
        WHERE account=? AND batch=? AND recipient=? AND status='pending'`).run(status,account,batch,recipient);
    },
    deliveries(account, batch) {
      return db.prepare(`SELECT recipient,message_id,CASE status WHEN 'pending' THEN 'unknown' ELSE status END AS status
        FROM deliveries WHERE account=? AND batch=? ORDER BY recipient`).all(account,batch);
    },
    findByMessageIds(account, ids) {
      const lookup = db.prepare(`SELECT d.message_id, d.recipient, d.batch AS batch_id, b.article AS article_id
        FROM deliveries AS d JOIN batches AS b USING(account,batch)
        WHERE d.account=? AND d.message_id=? AND d.status NOT IN ('permanent_failure','retryable')`);
      return [...new Set(ids)].map(id => lookup.get(account,id)).filter(Boolean);
    },
    close() { db.close(); }
  };
}
