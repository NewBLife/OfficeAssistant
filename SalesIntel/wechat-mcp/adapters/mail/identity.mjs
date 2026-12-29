import {createHash} from 'node:crypto';

export function namespace(config) {
  return config.mode + ':' + createHash('sha256').update(JSON.stringify([
    config.id, config.host, config.port, config.user, config.mode === 'imap' ? config.folder : null
  ])).digest('hex').slice(0,32) + ':';
}
