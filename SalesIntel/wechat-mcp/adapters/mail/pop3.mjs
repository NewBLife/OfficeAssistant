import {connect} from 'node:tls';
import {isIP} from 'node:net';
import {namespace} from './identity.mjs';

const CRLF = Buffer.from('\r\n');
async function* lines(socket) {
  let partial = Buffer.alloc(0);
  for await (const chunk of socket) {
    const data = partial.length ? Buffer.concat([partial,chunk]) : chunk;
    let start = 0;
    for (let end; (end = data.indexOf(CRLF,start)) !== -1; start = end + 2) {
      if (end - start > 2 * 1024 * 1024) throw new Error('POP3 响应超限');
      yield data.subarray(start,end);
    }
    partial = data.subarray(start);
    if (partial.length > 2 * 1024 * 1024) throw new Error('POP3 响应超限');
  }
}

export function createPop3(config, connectTls = connect) {
  const prefix = namespace(config);
  const stableId = uidl => prefix + Buffer.from(uidl,'ascii').toString('base64url');

  async function session(work) {
    if ([config.user,config.password].some(value => /[\r\n\0]/.test(value)))
      throw new Error('POP3 登录配置无效');
    const socket = connectTls({
      host:config.host, port:config.port, servername:isIP(config.host) ? undefined : config.host,
      rejectUnauthorized:true
    });
    const deadline = setTimeout(() => socket.destroy(new Error('POP3 操作超时')), 25000);
    const input = lines(socket);
    async function next() {
      const {value,done} = await input.next();
      if (done) throw new Error('POP3 连接提前关闭');
      return value;
    }
    async function response() {
      if (!/^\+OK(?: |$)/.test((await next()).toString('ascii'))) throw new Error('POP3 服务拒绝命令');
    }
    async function command(instruction) {
      socket.write(instruction + '\r\n');
      await response();
    }
    async function* multi(instruction, maxBytes) {
      await command(instruction);
      let bytes = 0;
      for (;;) {
        let line = await next();
        if (line.length === 1 && line[0] === 46) break;
        if (line[0] === 46) line = line.subarray(1);
        bytes += line.length + 2;
        if (bytes > maxBytes) throw new Error('POP3 响应超限');
        yield line;
      }
    }
    async function listing() {
      const ids = new Map();
      try {
        for await (const line of multi('UIDL',4 * 1024 * 1024)) {
          const match = /^([1-9]\d{0,9}) ([!-~]{1,70})$/.exec(line.toString('latin1'));
          if (!match) throw new Error('invalid UIDL');
          ids.set(Number(match[1]),stableId(match[2]));
        }
      } catch { throw new Error('POP3 UIDL 不可用或响应无效'); }
      return ids;
    }
    async function sizes() {
      const rows = new Map();
      for await (const line of multi('LIST',4 * 1024 * 1024)) {
        const match = /^([1-9]\d{0,9}) (\d{1,15})$/.exec(line.toString('ascii'));
        if (match) rows.set(Number(match[1]),Number(match[2]));
      }
      return rows;
    }
    async function raw(number,maxBytes) {
      const chunks = [];
      for await (const line of multi('RETR ' + number,maxBytes)) chunks.push(line,CRLF);
      return Buffer.concat(chunks);
    }
    try {
      await response();
      await command('USER ' + config.user);
      await command('PASS ' + config.password);
      const result = await work({listing,sizes,raw});
      await command('QUIT');
      return result;
    } finally {
      clearTimeout(deadline);
      socket.destroy();
    }
  }
  return {
    scan({maxScan,maxBytes}) {
      return session(async ({listing,sizes,raw}) => {
        const ids = await listing();
        const lengths = await sizes();
        const numbers = [...ids.keys()].sort((a,b) => b-a);
        const messages = [];
        let skipped = 0;
        let scanned = 0;
        let bytes = 0;
        for (const number of numbers.slice(0,maxScan)) {
          if (bytes >= maxBytes * 4) break;
          scanned++;
          if (lengths.get(number) === undefined || lengths.get(number) > maxBytes) {
            skipped++;
            continue;
          }
          const body = await raw(number,maxBytes);
          bytes += body.length;
          messages.push({id:ids.get(number),raw:body});
        }
        return {messages,scanned,skipped,truncated:numbers.length > scanned};
      });
    },
    read({id,maxBytes}) {
      if (!id.startsWith(prefix)) return null;
      return session(async ({listing,sizes,raw}) => {
        const ids = await listing();
        const row = [...ids].find(([, value]) => id === value);
        if (!row) return null;
        const [number] = row;
        const size = (await sizes()).get(number);
        if (size === undefined || size > maxBytes) return null;
        return {id,raw:await raw(number,maxBytes)};
      });
    }
  };
}
