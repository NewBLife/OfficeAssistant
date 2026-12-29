import {z} from 'zod';

export const aliasPattern = /^[a-z][a-z0-9_]{0,31}$/;
export const address = z.string().trim().email().max(254).transform(value => {
  const at = value.lastIndexOf('@');
  return value.slice(0, at + 1) + value.slice(at + 1).toLowerCase();
});

export function mailConfig(env) {
  const accounts = new Map();
  for (const id of (env.MAIL_ACCOUNTS || '').split(',').map(value => value.trim()).filter(Boolean)) {
    if (!aliasPattern.test(id) || accounts.has(id)) continue;
    const prefix = 'MAIL_' + id.toUpperCase() + '_';
    const get = key => env[prefix + key];
    function capability(section, mode, modes, defaultPort) {
      const key = suffix => section + '_' + suffix;
      const host = get(key('HOST'));
      const user = get(key('USER'));
      const password = get(key('PASSWORD'));
      if (!mode && !host && !user && !password) return null;
      const port = Number(get(key('PORT')) || defaultPort);
      const invalid = [
        !modes.includes(mode) && prefix + (section === 'SMTP' ? 'SMTP_TLS' : 'INBOUND_PROTOCOL'),
        (!host || /[\s\x00-\x1f]/u.test(host)) && prefix + key('HOST'),
        !user && prefix + key('USER'),
        !password && prefix + key('PASSWORD'),
        (!Number.isInteger(port) || port < 1 || port > 65535) && prefix + key('PORT')
      ].filter(Boolean);
      const from = section === 'SMTP' ? address.safeParse(get('SMTP_FROM')) : null;
      if (from && !from.success) invalid.push(prefix + 'SMTP_FROM');
      return invalid.length ? {error:'检查服务器配置：' + invalid.join(', ')} :
        {id, host, port, user, password, mode, from:from?.data, folder:get('IMAP_FOLDER') || 'INBOX'};
    }
    const protocol = get('INBOUND_PROTOCOL');
    const smtpMode = get('SMTP_TLS');
    const smtpEnabled = smtpMode || get('SMTP_HOST') || get('SMTP_USER') ||
      get('SMTP_PASSWORD') || get('SMTP_FROM') || get('SMTP_PORT');
    accounts.set(id, {
      inbound:capability('INBOUND', protocol, ['imap','pop3'], protocol === 'pop3' ? 995 : 993),
      outbound:smtpEnabled ? capability('SMTP', smtpMode || 'implicit', ['implicit','starttls'],
        smtpMode === 'starttls' ? 587 : 465) : null
    });
  }
  return accounts;
}

export function selectAccount(accounts, id, kind) {
  const supports = entry => kind ? entry[kind] : entry.inbound || entry.outbound;
  if (id === undefined) {
    const candidates = [...accounts].filter(([, entry]) => supports(entry));
    const ready = candidates.filter(([, entry]) => kind ? !entry[kind].error :
      [entry.inbound, entry.outbound].some(config => config && !config.error));
    if (ready.length === 1) [[id]] = ready;
    else if (!ready.length && candidates.length === 1) [[id]] = candidates;
    else throw new Error('请指定 account_id：' + candidates.map(([alias]) => alias).join(', '));
  }
  const entry = accounts.get(id);
  if (!entry || !supports(entry)) throw new Error('未知账号或未配置所需邮件能力');
  const config = kind && entry[kind];
  if (config?.error) throw new Error(config.error);
  return {id, entry, config};
}
