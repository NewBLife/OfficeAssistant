import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Duplex} from 'node:stream';
import {createPop3} from '../../adapters/mail/pop3.mjs';

test('POP3 reads by UIDL within each session, not a stale sequence, and never deletes', async () => {
  const commands = [];
  let number = 1;
  const adapter = createPop3({id:'research',mode:'pop3',host:'example.com',port:995,user:'u',password:'p'}, options => {
    assert.equal(options.rejectUnauthorized,true);
    const replies = {
      'USER u':'+OK\r\n','PASS p':'+OK\r\n',QUIT:'+OK\r\n',
      UIDL:'+OK\r\n'+number+' permanent-id\r\n.\r\n',
      LIST:'+OK\r\n'+number+' 20\r\n.\r\n',
      ['RETR '+number]:'+OK\r\n..literal dot\r\n.\r\n'
    };
    const socket = new Duplex({
      read() {},
      write(chunk,encoding,callback) {
        const command=chunk.toString().trim();
        commands.push(command);
        this.push(replies[command] || '-ERR\r\n');
        callback();
      }
    });
    socket.push('+OK POP3\r\n');
    return socket;
  });
  const result = await adapter.scan({maxScan:1,maxBytes:1024});
  assert.equal(result.messages[0].raw.toString(),'.literal dot\r\n');
  number = 2;
  const message = await adapter.read({id:result.messages[0].id,maxBytes:1024});
  assert.equal(message.id,result.messages[0].id);
  assert.ok(commands.includes('RETR 2'));
  assert.ok(!commands.some(command => command.startsWith('DELE')));
});
