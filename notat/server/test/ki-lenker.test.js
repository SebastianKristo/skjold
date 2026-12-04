// KI og lenker: KI-en ser [[Tittel]], og [[Tittel]] den skriver blir [[#id]] (server/lenker.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

process.env.FILES_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'notat-filer-'));
const { createAI } = await import('../ai.js');
const { createFeatures } = await import('../features.js');

const pages = () => ({
  a: { title: 'Karnaugh', blocks: [{ text: 'Se [[#m]] og [[#m|mintermene]]' }] },
  m: { title: 'Minterm', blocks: [{ text: 'Tilbake til [[#a]], [[#borte]]', body: 'og [[#d1]]' }] },
  d1: { title: 'Dobbel', blocks: [] }, d2: { title: 'Dobbel', blocks: [] },
});

test('/api/ai sender titler, ikke id-er, til KI-en', async () => {
  const settings = { ollama_enabled: 'true', ollama_url: 'http://192.168.1.20:11434', default_model: 'ollama:liten', private_local: 'false', fallback: 'none' };
  const ai = createAI({ db: { query: async () => ({ rows: [] }) }, settings });
  let sent = null; const orig = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    if (String(url).endsWith('/api/tags')) return new Response(JSON.stringify({ models: [{ name: 'liten' }] }));
    sent = JSON.parse(opts.body);
    return new Response(JSON.stringify({ response: 'Les [[Karnaugh]].' }) + '\n');
  };
  try {
    let out = '';
    await ai.run({ model: 'ollama:liten', prompt: 'Hva sier [[#a]]?', context: { text: pages().m.blocks[0].text } }, t => { out += t; }, { pages: pages() });
    assert.equal(out, 'Les [[Karnaugh]].');
  } finally { globalThis.fetch = orig; }
  assert.equal(sent.prompt, 'Hva sier [[Karnaugh]]?');
  assert.match(sent.system, /Tilbake til \[\[Karnaugh\]\], Lenke \(slettet side\)/);
  assert.doesNotMatch(sent.system + sent.prompt, /\[\[#/);
});

// Arbeidsområde i minnet i stedet for Postgres
function fakeDb(ws) {
  const query = async sql => /FROM workspaces/.test(sql) ? { rows: [{ version: 1, data: ws.data }] } : { rows: [] };
  return {
    query,
    connect: async () => ({ release() {}, query: async (sql, args) => { if (/^INSERT INTO workspaces/.test(sql)) ws.data = args[2]; return query(sql); } })
  };
}
test('MCP: søk, lesing og skriving bruker titler', async () => {
  const ws = { data: { pages: pages(), priv: [] } };
  let last;
  const f = createFeatures({ db: fakeDb(ws), send: (res, code, body) => { last = body; }, readJson: async req => req.body, audit: () => {}, isAdmin: async () => true, hash: x => x, verify: () => true, settings: {}, saveSetting: async () => {}, cors: {} });
  const call = async (name, args) => { await f.routes['POST /api/mcp']({ body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } } }, {}, 1); return last.result.content[0].text; };

  assert.equal(await call('read_page', { id: 'a' }), 'Karnaugh\nSe [[Minterm]] og [[Minterm|mintermene]]');
  // Søk treffer navnet på en lenket side, og svaret viser titler
  assert.equal(await call('search_pages', { query: 'minterm' }), 'a: Karnaugh\nm: Minterm');

  await call('append_to_page', { id: 'a', text: 'Mer om [[Minterm]] og [[Dobbel]].\n\n[[Ukjent]]' });
  const b = ws.data.pages.a.blocks;
  assert.equal(b.at(-2).text, 'Mer om [[#m]] og [[Dobbel]].');
  assert.equal(b.at(-1).text, '[[Ukjent]]');

  await call('create_page', { title: 'Ny', text: 'Se [[karnaugh|kartet]]' });
  const ny = Object.values(ws.data.pages).find(p => p.title === 'Ny');
  assert.equal(ny.blocks[0].text, 'Se [[#a|kartet]]');
});
