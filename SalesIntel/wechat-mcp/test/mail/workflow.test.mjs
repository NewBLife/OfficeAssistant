import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {createMcp} from '../../gateway.mjs';
import {mailConfig} from '../../packages/mail/config.mjs';
import {openMailLedger} from '../../packages/mail/ledger.mjs';
import {sendBatch} from '../../packages/mail/send.mjs';

const from = 'editor@example.com';
const account = {id:'editor',from};
const env = {
  MAIL_ACCOUNTS:'editor,research,broken',
  MAIL_EDITOR_SMTP_HOST:'smtp.example.com',MAIL_EDITOR_SMTP_USER:'editor',
  MAIL_EDITOR_SMTP_PASSWORD:'mock-secret',MAIL_EDITOR_SMTP_FROM:from,
  MAIL_EDITOR_INBOUND_PROTOCOL:'imap',MAIL_EDITOR_INBOUND_HOST:'imap.example.com',
  MAIL_EDITOR_INBOUND_USER:'editor',MAIL_EDITOR_INBOUND_PASSWORD:'mock-secret',
  MAIL_RESEARCH_INBOUND_PROTOCOL:'pop3',MAIL_RESEARCH_INBOUND_HOST:'pop.example.com',
  MAIL_RESEARCH_INBOUND_USER:'research',MAIL_RESEARCH_INBOUND_PASSWORD:'mock-secret',
  MAIL_BROKEN_SMTP_HOST:'bad.example.com'
};
const draft = {subject:'News',markdown:'**Article**\n\n![pixel](https://example.com/p.gif)',recipients:['reader@example.org']};
const batch = {...draft,article_id:'story',batch_id:'release'};
const date = 'Tue, 29 Dec 2026 12:00:00 +0000';

async function tempState(t) {
  const directory = await mkdtemp(join(tmpdir(),'salesintel-mail-'));
  t.after(() => rm(directory,{recursive:true,force:true}));
  return pathToFileURL(directory + sep);
}
function mail(id, extra = '', body = 'sample body') {
  return {id,raw:Buffer.from('From: reader@example.org\r\nDate: ' + date +
    '\r\nSubject: News\r\n' + extra + '\r\n' + body)};
}
function bounce(id, messageId) {
  return mail(id,'MIME-Version: 1.0\r\nContent-Type: multipart/report; report-type=delivery-status; boundary=part\r\n',
    ['--part','Content-Type: text/plain','','Rejected','--part','Content-Type: message/delivery-status','',
      'Reporting-MTA: dns; example.org','','Final-Recipient: rfc822; reader@example.org','Action: failed',
      'Status: 5.1.1','','--part','Content-Type: message/rfc822','','Message-ID: '+messageId,
      'Subject: News','','Original message','--part--',''].join('\r\n'));
}

test('MCP separates accounts, previews without images, and attributes mail by outbound ID', async t => {
  const state = await tempState(t);
  const sent = [];
  let messages = [];
  const inbox = config => ({
    scan:async () => ({messages,scanned:messages.length,truncated:false,skipped:0}),
    read:async ({id}) => config.id === 'editor' ? messages.find(message => message.id === id) : null
  });
  const server = createMcp({state,mailAccounts:mailConfig(env),mailAdapters:{
    imap:inbox,pop3:inbox,smtp:config => ({send:async message => {
      assert.equal(config.id,'editor');
      sent.push(message);
      return 'accepted';
    }})
  }});
  const [clientTransport,serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({name:'test',version:'1'});
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  t.after(() => client.close());
  const call = (name,args) => client.callTool({name,arguments:args});
  const ok = async (name,args) => {
    const response = await call(name,args);
    assert.ok(!response.isError,response.content[0].text);
    return JSON.parse(response.content[0].text);
  };
  assert.equal((await client.listTools()).tools.length,17);
  assert.ok((await call('mail_collect',{})).isError);
  const invalid = await call('mail_send',{...batch,account_id:'broken'});
  assert.match(invalid.content[0].text,/MAIL_BROKEN_SMTP_PASSWORD/);
  assert.doesNotMatch(invalid.content[0].text,/mock-secret/);
  const preview = await ok('mail_preview',{...draft,account_id:'editor'});
  assert.equal(preview.from,from);
  assert.match(preview.html,/<strong>Article<\/strong>/);
  assert.doesNotMatch(preview.html,/pixel|<img/i);
  assert.equal(sent.length,0);
  const published = await ok('mail_send',batch);
  assert.equal(published.deliveries[0].status,'accepted');
  assert.equal(sent.length,1);
  const id = sent[0].messageId;
  messages = [mail('lead'),mail('reply','In-Reply-To: '+id+'\r\n'),bounce('bounce',id),
    bounce('unmatched','<different@example.com>')];
  const filter = {since:'2026-12-01',account_id:'editor'};
  const collected = await ok('mail_collect',filter);
  assert.deepEqual(collected.items.map(item => item.id),['lead']);
  assert.equal((await ok('mail_read',{account_id:'editor',id:'lead'})).text,'sample body');
  assert.ok((await call('mail_read',{account_id:'research',id:'lead'})).isError);
  const feedback = await ok('mail_feedback',filter);
  assert.deepEqual(feedback.events.map(event => event.kind),['reply','bounce']);
  assert.equal(feedback.unmatched_bounces.length,1);
  assert.equal((await ok('mail_feedback',{...filter,account_id:'research'})).events.length,0);
});

test('SMTP claims survive restarts, isolate accounts and only retry known temporary failures', async t => {
  const state = await tempState(t);
  const first = await openMailLedger(state);
  const second = await openMailLedger(state);
  t.after(() => {first.close();second.close();});
  let called = 0;
  let started;
  const ready = new Promise(resolve => {started = resolve;});
  let complete;
  const gate = new Promise(resolve => {complete = resolve;});
  const smtp = {send:async () => {called++;started();return gate;}};
  const running = sendBatch(batch,{smtp,ledger:first,config:account});
  await ready;
  const concurrent = await sendBatch(batch,{smtp,ledger:second,config:account});
  assert.equal(concurrent.deliveries[0].status,'unknown');
  complete('unknown');
  await running;
  assert.equal(called,1);
  await assert.rejects(sendBatch({...batch,subject:'different'},{smtp,ledger:second,config:account}),/批次/);
  const reopened = await openMailLedger(state);
  try {
    await sendBatch(batch,{smtp,ledger:reopened,config:account});
    assert.equal(called,1);
    const config = {...account,id:'other'};
    const result = await sendBatch(batch,{smtp:{send:async () => 'retryable'},ledger:reopened,config});
    assert.equal(result.deliveries[0].status,'retryable');
    const retry = await sendBatch(batch,{smtp:{send:async () => 'accepted'},ledger:reopened,config});
    assert.equal(retry.deliveries[0].status,'accepted');
    assert.equal(retry.deliveries[0].message_id,result.deliveries[0].message_id);
  } finally { reopened.close(); }
});

test('only complete inbound and outbound configurations register their respective tools', async () => {
  const receive = Object.fromEntries(Object.entries(env).filter(([key]) => key.includes('_INBOUND_')));
  const send = Object.fromEntries(Object.entries(env).filter(([key]) => key.startsWith('MAIL_EDITOR_SMTP_')));
  const scenarios = [
    [{MAIL_EDITOR_INBOUND_PROTOCOL:'imap',MAIL_EDITOR_SMTP_HOST:'smtp.example.com'},[]],
    [{...receive,MAIL_EDITOR_SMTP_HOST:'smtp.example.com'},['mail_collect','mail_feedback','mail_preview','mail_read']],
    [{...send,MAIL_EDITOR_INBOUND_PROTOCOL:'imap'},['mail_preview','mail_send']]
  ];
  for (const [configuration,expected] of scenarios) {
    const server = createMcp({mailAccounts:mailConfig({MAIL_ACCOUNTS:'editor',...configuration})});
    const [clientTransport,serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({name:'test',version:'1'});
    try {
      await server.connect(serverTransport);
      await client.connect(clientTransport);
      const {tools} = await client.listTools();
      assert.deepEqual(tools.map(tool => tool.name).filter(name => name.startsWith('mail_')).sort(),expected);
    } finally { await client.close(); }
  }
});
