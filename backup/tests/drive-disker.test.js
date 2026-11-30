// Eksterne disker i Skjold Drive (Skjold Drive Lager): forslaget i Skjold-tjenester, jobben som leser gjennom Drive
// med tjenestetoken (backup.les), dedup, fortsettelse etter brudd og bryteren i Drive. Kjør:  node --test tests/
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('http');
const { startServer, falskCloud, ventPå, ledigPort } = require('./hjelp');
const { lagSjekker, fraHeader } = require('../skjold-tjenestetoken');

let C, drive, driveBase, s;
// Disken hjemme hos medlemmet, slik Drive ser den gjennom Lager.
const DISK = { id: 'd1b2c3d4-0000', name: 'PC-disk (TrueNAS)', backup: true, online: true };
const filer = new Map([['Bilder/ferie.txt', Buffer.from('sommer på hytta\n')], ['stor.bin', Buffer.alloc(9 * 1024 * 1024, 3)], ['Dokumenter/notat.md', Buffer.from('# Notat\n')]]);
const mtimes = new Map([...filer.keys()].map(k => [k, 1700000000]));
const kall = [];
let brytEtter = 0;   // > 0: kutt forbindelsen etter så mange byte i neste filforespørsel

before(async () => {
  C = await falskCloud();
  const sjekker = lagSjekker({ issuer: C.base, serverId: 'srv_drive', konto: 'eier-1' });
  const port = await ledigPort(); driveBase = 'http://127.0.0.1:' + port;
  drive = http.createServer(async (req, res) => {
    const u = new URL(req.url, driveBase);
    const send = (c, o) => { res.writeHead(c, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)) };
    if (u.pathname === '/api/health') return send(200, { ok: true, version: '0.1.0' });
    if (!u.pathname.startsWith('/api/skjold/lager')) return send(404, {});
    const r = await sjekker.sjekk(fraHeader(req), { scope: ['backup.les'] });
    if (!r.ok) return send(401, { error: r.feil });
    kall.push(u.pathname + u.search);
    if (u.pathname === '/api/skjold/lager') return send(200, { disks: DISK.backup ? [{ id: DISK.id, name: DISK.name, owner: { username: 'ola', name: 'Ola' }, online: DISK.online }] : [] });
    if (!DISK.backup || !u.pathname.startsWith('/api/skjold/lager/' + DISK.id + '/')) return send(404, { error: 'Disken er ikke med i backup' });
    if (!DISK.online) return send(503, { error: 'Disken er ikke tilkoblet', offline: true });
    if (u.pathname.endsWith('/tre')) {
      const alle = [['Bilder', 'd', 0, 1700000000], ['Dokumenter', 'd', 0, 1700000000], ...[...filer].map(([p, b]) => [p, 'f', b.length, mtimes.get(p)])].sort((a, b) => (a[0] < b[0] ? -1 : 1));
      // To sider, så sidene virker.
      const etter = u.searchParams.get('etter') || '';
      const rest = alle.filter(e => e[0] > etter), side = rest.slice(0, 3);
      return send(200, { entries: side, neste: rest.length > 3 ? side.at(-1)[0] : null });
    }
    if (u.pathname.endsWith('/fil')) {
      const p = u.searchParams.get('path').replace(/^\//, ''), b = filer.get(p);
      if (!b) return send(404, { error: 'Finnes ikke' });
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': b.length });
      if (brytEtter) { const n = brytEtter; brytEtter = 0; res.write(b.subarray(0, n)); return setTimeout(() => res.destroy(), 50) }
      return res.end(b);
    }
    send(404, {});
  }).listen(port, '127.0.0.1');
  C.naboer = [{ server_id: 'srv_drive', kind: 'skjold-drive', name: 'Drive', urls: { remote: '', local: [driveBase], tailscale: [] } }];
  s = await startServer({ env: { SKJOLD_CLOUD_URL: C.base, SKJOLD_CLOUD_KEY: 'skk_godnokkel123' } });
  assert.strictEqual((await s.api('/api/login', { body: { password: 'hemmelig-passord' } })).status, 200);
});
after(() => { s && s.stop(); drive && drive.close(); C && C.server.close() });

async function kjør(id) {
  const jobb = async () => (await s.api('/api/state')).body.jobs.find(x => x.id === id);
  const før = ((await jobb()).last || {}).end || 0;
  assert.strictEqual((await s.api('/api/jobs/' + id + '/run', { method: 'POST' })).status, 200);
  return ventPå(async () => { const j = await jobb(); return j && j.last && j.last.end > før && !['running', 'queued'].includes(j.status) && j }, 30000, 'jobben ble ikke ferdig');
}

test('disken er et forslag i Skjold-tjenester, og «Sett opp» lager en nattjobb med fartsgrense', async () => {
  const v = await ventPå(async () => { const r = (await s.api('/api/tjenester?oppdater')).body; return r.forslag.some(f => f.type === 'disk') && r }, 20000, 'fant ikke disken');
  const f = v.forslag.find(x => x.type === 'disk');
  assert.match(f.label, /PC-disk \(TrueNAS\).*Ola/);
  assert.match(f.why, /Mbit\/s/);
  assert.ok(C.tokens.some(t => t.til === 'srv_drive' && t.scope === 'backup.les'));
  const r = await s.api('/api/tjenester/sett-opp', { body: { valgt: [f.id] } });
  assert.strictEqual(r.body.laget.length, 1, JSON.stringify(r.body));
  const j = (await s.api('/api/state')).body.jobs.find(x => x.id === f.id);
  assert.strictEqual(j.schedule.time, '01:30');
  assert.deepStrictEqual({ ...j.kilde }, { type: 'drive-disk', server_id: 'srv_drive', disk_id: DISK.id, navn: DISK.name, eier: 'Ola', mbit: 20 });
  assert.ok((await s.api('/api/tjenester')).body.forslag.find(x => x.id === f.id).finnes);
});

test('jobben leser gjennom Drive, og snapshotet kan blas i', async () => {
  const id = (await s.api('/api/state')).body.jobs.find(x => x.kilde).id;
  // 9 MB ved 20 Mbit/s (fartsgrensen) tar snaut fire sekunder.
  const t0 = Date.now();
  const j = await kjør(id);
  assert.strictEqual(j.last.status, 'ok', j.last.message);
  assert.ok(Date.now() - t0 > 3000, 'fartsgrensen virker');
  const snaps = (await s.api('/api/jobs/' + id + '/snapshots')).body;
  assert.strictEqual(snaps.length, 1); assert.strictEqual(snaps[0].stats.files, 3); assert.strictEqual(snaps[0].stats.full, true);
  const ls = (await s.api(`/api/archive/${id}/${snaps[0].id}/ls?path=Bilder`)).body;
  assert.deepStrictEqual(ls.items.map(x => x.name), ['ferie.txt']);
  const tekst = (await s.api(`/api/archive/${id}/${snaps[0].id}/file?path=Bilder/ferie.txt`)).body;
  assert.strictEqual(tekst, 'sommer på hytta\n');
  assert.ok(kall.some(k => /\/tre\?etter=Dokumenter$/.test(k)), 'treet hentes i sider');
});

test('brudd midt i: neste kjøring fortsetter, og uendrede filer hentes ikke på nytt', async () => {
  const id = (await s.api('/api/state')).body.jobs.find(x => x.kilde).id;
  filer.set('Bilder/ferie.txt', Buffer.from('endret\n')); mtimes.set('Bilder/ferie.txt', 1700000100);
  filer.set('stor.bin', Buffer.alloc(9 * 1024 * 1024, 4)); mtimes.set('stor.bin', 1700000100);
  // Rekkefølgen er Bilder/ferie.txt, så stor.bin. Forbindelsen brytes midt i stor.bin første gang.
  let teller = 0; const opp = drive.listeners('request')[0];
  drive.removeAllListeners('request');
  drive.on('request', (req, res) => { if (req.url.includes('/fil?') && req.url.includes('stor.bin') && teller++ === 0) brytEtter = 1024 * 1024; opp(req, res) });
  const a = await kjør(id);
  assert.strictEqual(a.last.status, 'fail');
  assert.match(a.last.message, /fortsetter|Mistet/);
  const førAndre = kall.length;
  const b = await kjør(id);
  assert.strictEqual(b.last.status, 'ok', b.last.message);
  const filkall = kall.slice(førAndre).filter(k => k.includes('/fil?'));
  assert.deepStrictEqual(filkall.map(k => decodeURIComponent(k.split('path=')[1])), ['/stor.bin'], 'ferie.txt var ferdig fra forrige gang');
  const snaps = (await s.api('/api/jobs/' + id + '/snapshots')).body;
  assert.strictEqual(snaps.length, 2);
  assert.strictEqual((await s.api(`/api/archive/${id}/${snaps[0].id}/file?path=Bilder/ferie.txt`)).body, 'endret\n');
});

test('disken frakoblet eller bryteren av: jobben feiler med en klar melding', async () => {
  const id = (await s.api('/api/state')).body.jobs.find(x => x.kilde).id;
  DISK.online = false;
  let j = await kjør(id);
  assert.strictEqual(j.last.status, 'fail'); assert.match(j.last.message, /ikke tilkoblet/);
  DISK.online = true; DISK.backup = false;
  j = await kjør(id);
  assert.strictEqual(j.last.status, 'fail'); assert.match(j.last.message, /ikke med i backup/);
  // Og forslaget er borte.
  const v = (await s.api('/api/tjenester?oppdater')).body;
  assert.ok(!v.forslag.some(f => f.type === 'disk'));
});
