// Felles for testene: en falsk Ollama, Glimt på en tilfeldig port og en liten klient med informasjonskapsel.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { lagApp } = require('../src/app');
const falsk = require('./falsk-ollama');

async function oppstart({ env = {}, ollama = true } = {}) {
  const f = ollama ? await falsk.start({ delayMs: 1 }) : null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'glimt-test-'));
  const app = lagApp({ dataDir: dir, env: { OLLAMA_URL: f ? f.url : '', ...env }, log: () => {} });
  const server = app.server();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  return {
    app, base, falsk: f, dir,
    klient: () => klient(base),
    async lukk() {
      server.closeAllConnections && server.closeAllConnections();
      await new Promise(r => server.close(r));
      app.stopp();
      if (f) await f.lukk();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

function klient(base) {
  let cookie = '';
  async function kall(metode, sti, kropp, hoder = {}) {
    const r = await fetch(base + sti, { method: metode, headers: { ...(kropp !== undefined ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...hoder },
      body: kropp !== undefined ? JSON.stringify(kropp) : undefined });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    const tekst = await r.text();
    let data = null; try { data = JSON.parse(tekst) } catch (e) { data = tekst }
    return { status: r.status, data, hoder: r.headers };
  }
  return {
    get: s => kall('GET', s), post: (s, k = {}, h) => kall('POST', s, k, h), patch: (s, k = {}) => kall('PATCH', s, k), put: (s, k = {}) => kall('PUT', s, k), del: s => kall('DELETE', s, {}),
    /** Strømmen fra /svar som en liste med hendelser. */
    async strøm(sti, kropp, { signal, påHendelse } = {}) {
      const r = await fetch(base + sti, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(kropp), signal });
      if (!r.ok) return { status: r.status, data: await r.json(), hendelser: [] };
      const hendelser = [];
      const dek = new TextDecoder(); let buf = '';
      try {
        for await (const b of r.body) {
          buf += dek.decode(b, { stream: true });
          let i;
          while ((i = buf.indexOf('\n')) >= 0) { const h = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); hendelser.push(h); påHendelse && påHendelse(h) }
        }
      } catch (e) { if (!(signal && signal.aborted)) throw e }
      return { status: r.status, hendelser };
    },
    kall,
  };
}

/** Lager administratoren og logger inn. */
async function medAdmin(o) {
  const k = o.klient();
  const r = await k.post('/api/oppsett', { brukernavn: 'admin', passord: 'hemmelig-passord', navn: 'Admin' });
  if (r.status !== 200) throw new Error('oppsett: ' + JSON.stringify(r.data));
  return k;
}

module.exports = { oppstart, klient, medAdmin };
