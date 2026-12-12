// Tester for tjeneste-API-et (src/v1.js): valg til Ollama, grense for feil nøkler og samtidige forespørsler.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { lagV1, rensValg } = require('../src/v1');

test('rensValg slipper bare kjente valg videre, innenfor grensene', () => {
  const v = rensValg({ temperature: 9, num_ctx: 1e9, num_gpu: 99, num_thread: 64, use_mmap: false, stop: ['a', 'b'], seed: 'x', top_p: 0.5 });
  assert.deepEqual(v, { temperature: 2, top_p: 0.5, num_ctx: 1048576, stop: ['a', 'b'] });
  assert.deepEqual(rensValg(undefined), {});
});

function server({ godkjenn, chat }) {
  const sett = [];
  const ollama = { modeller: async () => ({ modeller: [] }), async *chat(a) { sett.push(a.valg); await chat(); yield { innhold: 'hei', tenking: '' }; yield { ferdig: true, info: { grunn: 'stop' } }; } };
  const v1 = lagV1({ ollama, velgModell: async m => m || 'm', godkjenn });
  const s = http.createServer(async (req, res) => { if (!(await v1.håndter(req, res, new URL(req.url, 'http://x')))) { res.writeHead(404); res.end(); } });
  return new Promise(ok => s.listen(0, '127.0.0.1', () => ok({ s, sett, base: `http://127.0.0.1:${s.address().port}` })));
}

test('options fra klienten renses før Ollama', async () => {
  const o = await server({ godkjenn: async () => ({ navn: 'test', id: 'k1' }), chat: async () => {} });
  try {
    const r = await fetch(o.base + '/api/v1/chat', { method: 'POST', body: JSON.stringify({ messages: [{ role: 'user', content: 'x' }], options: { num_gpu: 99, num_ctx: 4096 } }) });
    assert.equal(r.status, 200);
    assert.deepEqual(o.sett[0], { num_ctx: 4096 });
  } finally { o.s.close(); }
});

test('mange feil nøkler fra samme adresse gir 429', async () => {
  const o = await server({ godkjenn: async () => null, chat: async () => {} });
  try {
    for (let i = 0; i < 20; i++) assert.equal((await fetch(o.base + '/v1/models')).status, 401);
    assert.equal((await fetch(o.base + '/v1/models')).status, 429);
  } finally { o.s.close(); }
});

test('høyst fire samtidige forespørsler per nøkkel', async () => {
  let slipp; const vent = new Promise(r => { slipp = r });
  const o = await server({ godkjenn: async () => ({ navn: 'test', id: 'k1' }), chat: () => vent });
  try {
    const kall = () => fetch(o.base + '/v1/chat/completions', { method: 'POST', body: JSON.stringify({ messages: [{ role: 'user', content: 'x' }] }) });
    const fire = [kall(), kall(), kall(), kall()];
    await new Promise(r => setTimeout(r, 100));
    assert.equal((await kall()).status, 429);
    slipp();
    for (const r of await Promise.all(fire)) assert.equal(r.status, 200);
    assert.equal((await kall()).status, 200);
  } finally { o.s.close(); }
});
