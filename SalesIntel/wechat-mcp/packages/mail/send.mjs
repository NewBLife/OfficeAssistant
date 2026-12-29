import {previewMail} from './preview.mjs';

export async function sendBatch(args, {smtp, ledger, config}) {
  const outgoing = {...previewMail(args), from:config.from};
  const {id, from} = config;
  const {batch_id:batch, article_id:article} = args;
  ledger.ensureBatch(id,batch,article,outgoing);
  for (const recipient of outgoing.recipients) {
    const messageId = ledger.claim(id,batch,recipient,from.split('@').at(-1));
    if (!messageId) continue;
    let status = 'unknown';
    try {
      const result = await smtp.send({...outgoing, recipient, messageId});
      if (['accepted','retryable','permanent_failure'].includes(result)) status = result;
    } finally {
      ledger.finish(id,batch,recipient,status);
    }
  }
  return {account_id:id,batch_id:batch,deliveries:ledger.deliveries(id,batch)};
}
