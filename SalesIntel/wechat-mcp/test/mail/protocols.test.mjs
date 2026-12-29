import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createImap} from '../../adapters/mail/imap.mjs';
import {createSmtp} from '../../adapters/mail/smtp.mjs';

test('IMAP opens read-only, restricts search scope and rejects a changed UIDVALIDITY', async () => {
  let validity = 7n;
  let fetched = 0;
  const adapter = createImap({id:'one',mode:'imap',host:'example.com',port:993,folder:'INBOX'}, options => {
    assert.equal(options.secure,true);
    assert.equal(options.tls.rejectUnauthorized,true);
    return {
      mailbox:{uidValidity:validity,exists:200},
      on() {}, connect() {}, close() {},
      getMailboxLock(folder, lock) {
        assert.equal(folder,'INBOX');
        assert.equal(lock.readOnly,true);
        return {release() {}};
      },
      search(criteria,searchOptions) {
        assert.equal(criteria.seq,'101:*');
        assert.equal(criteria.from,'reader');
        assert.equal(searchOptions.uid,true);
        return [123];
      },
      fetchOne(uid,fields,options) {
        fetched++;
        assert.equal(uid,'123');
        assert.deepEqual(fields.source,{start:0,maxLength:1025});
        assert.ok(options.uid);
        return {uid:123,source:Buffer.from('Subject: Message\r\n\r\nData')};
      }
    };
  });
  const result = await adapter.scan({since:'2026-12-01',from:'reader',maxScan:100,maxBytes:1024});
  assert.ok(result.truncated);
  assert.equal(fetched,1);
  validity++;
  assert.equal(await adapter.read({id:result.messages[0].id,maxBytes:1024}),null);
  assert.equal(fetched,1);
});

test('SMTP forces STARTTLS, isolates envelope recipients and distinguishes rejection from uncertainty', async () => {
  let failure;
  let closed = 0;
  const adapter = createSmtp({
    from:'editor@example.com', host:'smtp.example.com', port:587, mode:'starttls', user:'u',password:'p'
  }, options => {
    assert.equal(options.secure,false);
    assert.equal(options.requireTLS,true);
    assert.equal(options.tls.rejectUnauthorized,true);
    assert.equal(options.disableUrlAccess,true);
    return {
      async sendMail(mail) {
        assert.deepEqual(mail.envelope,{from:'editor@example.com',to:['one@example.org']});
        assert.equal(mail.to,'one@example.org');
        assert.equal(mail.messageId,'<id@example.com>');
        if (failure) throw failure;
        return {accepted:[mail.to]};
      },
      close() {closed++;}
    };
  });
  const send = () => adapter.send({recipient:'one@example.org',messageId:'<id@example.com>',subject:'News',text:'Data'});
  assert.equal(await send(),'accepted');
  failure = {responseCode:450};
  assert.equal(await send(),'retryable');
  failure = {responseCode:550};
  assert.equal(await send(),'permanent_failure');
  failure = {code:'ECONNRESET'};
  assert.equal(await send(),'unknown');
  assert.equal(closed,4);
});
