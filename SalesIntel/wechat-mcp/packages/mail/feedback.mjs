export function classifyFeedback(message, account, ledger) {
  const find = ids => ids.length && ledger ? ledger.findByMessageIds(account,ids) : [];
  if (message.delivery && !message.delivery.kind) return {kind:'other_dsn'};
  const explicit = find(message.delivery ? message.delivery.ids : message.replyIds);
  const hits = !message.delivery && explicit.length === 0 ? find(message.references) : explicit;
  if (hits.length !== 1)
    return message.delivery ? {kind:'unmatched_bounce', id:message.id, date:message.date} : null;
  const {article_id,batch_id,recipient} = hits[0];
  return {
    id:message.id, kind:message.delivery?.kind || 'reply',
    article_id,batch_id,recipient,date:message.date
  };
}
