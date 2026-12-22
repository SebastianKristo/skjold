import test from 'node:test';
import assert from 'node:assert/strict';
import { finnMapper, neste, synk } from '../server/cloud/finanspost.js';

test('Finanspost leser bare valgt mappe og kvitterer først etter import', async () => {
  const folders = finnMapper([{path:'INBOX'}, {path:'Folders/Skjold-Kvitteringer'}, {path:'Skjold-Ordre'}], ['receipt']);
  assert.deepEqual(folders, {receipt:'Folders/Skjold-Kvitteringer'});
  assert.throws(() => finnMapper([{path:'INBOX'}], ['receipt']));
  const source = Buffer.from('Message-ID: <1@example.org>\r\n\r\nBilag');
  const client = {
    mailboxOpen: (path, options) => {
      assert.equal(path, folders.receipt);
      assert.equal(options.readOnly, true);
      return { exists:1, uidValidity:42 };
    },
    search: () => [8],
    fetchOne: (id, query) => query.size ? {size:source.length,envelope:{messageId:'1'}} : {source},
  };
  const c = { folders, positions:{} };
  let cursor = 'start', busy = false, antall = 0;
  const send = async (_, msg) => {
    if (!msg) return {cursor,busy};
    assert.equal(msg.eml,source.toString('base64'));
    busy = true;
    return {next:'n'+(++antall)};
  };
  const run = () => synk(c,send,(_,f)=>f(client),async()=>{});
  await run(); await run();
  assert.equal(antall,1);
  assert.deepEqual(c.positions,{});
  busy = false;
  await run();
  assert.equal(antall,2);
  busy = false; cursor='n2';
  await run();
  assert.equal(c.positions['receipt:42'],8);
  assert.equal(antall,2);
  client.search = () => [9];
  client.fetchOne = () => ({size:1e8,envelope:{messageId:'x'}});
  await assert.rejects(neste(client,c), /6 MiB/);
});
