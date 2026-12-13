// Skjold-tjenestene: funnet via Skjold Cloud (naboer), Skjold Musikk med tjenestetoken (uten klyngenøkkel) og
// forslagene i veiviseren. Kjør:  node --test tests/
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const { startServer, falskCloud, falskTailscale, ventPå, ledigPort } = require('./hjelp');
const { lagSjekker, fraHeader } = require('../skjold-tjenestetoken');
const lagTjenester = require('../tjenester');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'tjenester-test-'));
const KILDE = path.join(TMP, 'kilde');
const STATUS = { BackendState: 'Running', Version: '1.80.0', MagicDNSSuffix: 'eksempel.ts.net', CurrentTailnet: { Name: 'eksempel.ts.net' },
  Self: { DNSName: 'hjemme.eksempel.ts.net.', HostName: 'hjemme', TailscaleIPs: ['100.64.0.10'], OS: 'linux' },
  Peer: { a: { DNSName: 'hytta.eksempel.ts.net.', HostName: 'hytta', TailscaleIPs: ['100.64.0.20'], OS: 'linux', Online: true } } };
let C, musikk, musikkBase, s, uten;
const musikkKall = [];

before(async () => {
  C = await falskCloud();
  // En falsk Skjold Musikk som sjekker tjenestetokenet med den ekte modulen
  const sjekker = lagSjekker({ issuer: C.base, serverId: 'srv_musikk', konto: 'eier-1' });
  const port = await ledigPort(); musikkBase = 'http://127.0.0.1:' + port;
  musikk = http.createServer(async (req, res) => {
    const send = (c, o) => { res.writeHead(c, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)) };
    if (req.url === '/api/health') return send(200, { ok: true, version: '0.2.0' });
    if (req.url === '/api/skjold/klynge') {
      const r = await sjekker.sjekk(fraHeader(req), { scope: ['backup.les', 'musikk.klynge'] });
      musikkKall.push(r.ok ? r.scope : r.feil);
      if (!r.ok) return send(401, { error: r.feil });
      return send(200, { enabled: true, server: 'skjold-musikk', me: 'hjem', leader: 'hjem', preferred: 'hjem', nodes: [{ name: 'hjem', role: 'leader', reachable: true }] });
    }
    send(404, {});
  }).listen(port, '127.0.0.1');
  C.naboer = [
    { server_id: 'srv_musikk', kind: 'skjold-musikk', name: 'Musikk', urls: { remote: '', local: [musikkBase], tailscale: [] } },
    { server_id: 'srv_drive', kind: 'skjold-drive', name: 'Drive', urls: { remote: '', local: ['http://127.0.0.1:1'], tailscale: [] } },
    { server_id: 'srv_notat', kind: 'skjold-notat', name: 'Notat', urls: { remote: '', local: [], tailscale: ['http://100.64.0.20:8081'] } },
    { server_id: 'srv_backup2', kind: 'skjold-backup', name: 'Backup hytta', urls: { remote: '', local: [], tailscale: [] } },
  ];
  for (const d of ['appdata/skjold/musikk', 'appdata/skjold-drive']) fs.mkdirSync(path.join(KILDE, d), { recursive: true });
  const bin = falskTailscale(path.join(TMP, 'bin'), STATUS);
  s = await startServer({ kilde: KILDE, env: { PATH: bin + path.delimiter + process.env.PATH, SKJOLD_CLOUD_URL: C.base, SKJOLD_CLOUD_KEY: 'skk_godnokkel123' } });
  assert.strictEqual((await s.api('/api/login', { body: { password: 'hemmelig-passord' } })).status, 200);
  uten = await startServer({ env: { SKJOLD_CLOUD_URL: C.base } });
  assert.strictEqual((await uten.api('/api/login', { body: { password: 'hemmelig-passord' } })).status, 200);
});
after(() => { s && s.stop(); uten && uten.stop(); musikk && musikk.close(); C && C.server.close(); fs.rmSync(TMP, { recursive: true, force: true }) });

test('uten Skjold Cloud: ingen tjenester, og veiviseren sier det', async () => {
  const v = (await uten.api('/api/tjenester')).body;
  assert.strictEqual(v.cloud, false); assert.deepStrictEqual(v.tjenester, []); assert.deepStrictEqual(v.forslag, []);
  assert.strictEqual((await uten.api('/api/oppsett')).body.tjenester.cloud, false);
});

test('med Skjold Cloud: tjenestene på kontoen finnes, med status og maskin', async () => {
  const v = await ventPå(async () => { const r = (await s.api('/api/tjenester?oppdater')).body; return r.tjenester.length === 3 && r }, 20000, 'fant ikke tjenestene');
  assert.strictEqual(v.cloud, true);
  const finn = k => v.tjenester.find(t => t.kind === k);
  assert.strictEqual(finn('skjold-backup'), undefined);
  assert.strictEqual(finn('skjold-musikk').svarer, true); assert.strictEqual(finn('skjold-musikk').adresse, musikkBase);
  assert.strictEqual(finn('skjold-musikk').maskin, 'Denne serveren');
  assert.strictEqual(finn('skjold-drive').svarer, false);
  assert.strictEqual(finn('skjold-notat').maskin, 'hytta'); assert.strictEqual(finn('skjold-notat').produkt, 'Skjold Notat');
  assert.doesNotMatch(JSON.stringify(v), /srv-hemmelighet|tunnel-hemmelighet/);
});

test('Skjold Musikk: klyngen vises med tjenestetoken, uten adresse og klyngenøkkel', async () => {
  const sk = await ventPå(async () => { const st = (await s.api('/api/state')).body.skjold; return st.status && st }, 40000, 'fikk ikke status fra Musikk');
  assert.strictEqual(sk.auto, true); assert.strictEqual(sk.url, ''); assert.strictEqual(sk.hasKey, false);
  assert.strictEqual(sk.status.leader, 'hjem'); assert.strictEqual(sk.autoUrl, musikkBase);
  assert.ok(C.tokens.some(t => t.til === 'srv_musikk' && t.scope === 'backup.les'));
  assert.ok(musikkKall.includes('backup.les'));
  // Tokenet gjenbrukes (ett per fem minutter, ikke ett per spørsmål)
  await s.api('/api/tjenester?oppdater');
  assert.strictEqual(C.tokens.filter(t => t.til === 'srv_musikk').length, 1);
});

test('forslagene: Nattkopi-mappene og reserven, alle merket, og «Sett opp» lager dem', async () => {
  const v = (await s.api('/api/tjenester')).body, ids = v.forslag.map(f => f.id);
  for (const id of ['nattkopi-skjold', 'nattkopi-drive', 'nattkopi-dokumenter-hytta', 'reserve-notat']) assert.ok(ids.includes(id), id + ' mangler i ' + ids);
  assert.ok(!v.forslag.some(f => f.type === 'speil'), 'Musikk kjører her: ikke speil');
  const lokal = v.forslag.find(f => f.id === 'nattkopi-skjold');
  assert.strictEqual(lokal.node, 'Denne serveren'); assert.strictEqual(lokal.path, path.join(KILDE, 'appdata/skjold/hytte'));
  assert.match(lokal.label, /Skjold Musikk/);
  assert.strictEqual(v.forslag.find(f => f.id === 'nattkopi-dokumenter-hytta').path, '/mnt/user/appdata/skjold-dokumenter/hytte');
  const r = await s.api('/api/tjenester/sett-opp', { body: { valgt: ['nattkopi-skjold', 'nattkopi-drive', 'nattkopi-dokumenter-hytta'], time: '03:45', retentionDays: 90 } });
  assert.strictEqual(r.status, 200); assert.strictEqual(r.body.laget.length, 3, JSON.stringify(r.body));
  const jobs = (await s.api('/api/state')).body.jobs;
  const j = jobs.find(x => x.id === 'nattkopi-drive');
  assert.strictEqual(j.node, 'Denne serveren'); assert.strictEqual(j.schedule.time, '03:45'); assert.strictEqual(j.retentionDays, 90);
  assert.ok(jobs.some(x => x.id === 'nattkopi-dokumenter-hytta' && x.node === 'hytta'));
  // Nå er de satt opp, og en ny runde lager ingenting dobbelt
  const etter = (await s.api('/api/tjenester')).body.forslag;
  assert.ok(etter.find(f => f.id === 'nattkopi-drive').finnes);
  assert.strictEqual((await s.api('/api/tjenester/sett-opp', { body: { valgt: ['nattkopi-drive'] } })).body.laget.length, 0);
});

// ── Modulen alene: maskiner, speil, deling av mapper og reserven ──
function modul({ peers = [], nodes = {}, reserve = { tjenester: {} }, naboer }) {
  const cfg = { nodes, jobs: [], mirrors: [], settings: {}, reserve }, startet = [];
  const t = lagTjenester({ cfg, saveCfg: () => {}, log: () => {}, slug: x => String(x).toLowerCase().replace(/[^\w-]+/g, '-'), DEST_ROOT: '/arkiv',
    tailnet: () => ({ peers }), cloud: () => ({ connected: () => true, naboer: async () => naboer }), fetch: async () => { throw new Error('nede') },
    upsertJob: b => { cfg.jobs.push(b); return { job: b } }, reserveTjenester: { drive: {}, notat: {}, skriv: {} }, startReserve: () => startet.push(1) });
  return { t, cfg, startet };
}
const nabo = (kind, urls) => ({ server_id: 'srv_' + kind, kind, name: kind, urls: { remote: '', local: [], tailscale: [], ...urls } });

test('modul: Musikk på en annen maskin gir musikkspeil, og felles Nattkopi-mappe blir én jobb', async () => {
  const { t, cfg } = modul({ peers: [{ name: 'unraid', ip: '100.64.0.5', dns: 'unraid.eksempel.ts.net' }], naboer: [
    nabo('skjold-musikk', { tailscale: ['http://unraid.eksempel.ts.net:4747'] }), nabo('skjold-media', { tailscale: ['http://100.64.0.5:7979'] }),
    nabo('skjold-skriv', { tailscale: ['http://100.64.0.5:8080'] }), nabo('skjold-notat', { tailscale: ['http://100.64.0.5:8081'] })] });
  await t.oppdater();
  const f = t.forslag();
  assert.deepStrictEqual(f.filter(x => x.type === 'jobb').map(x => x.id), ['nattkopi-skjold-unraid', 'nattkopi-dokumenter-unraid']);
  assert.match(f[0].label, /Skjold Musikk, Skjold Media/);
  const sp = f.find(x => x.type === 'speil');
  assert.strictEqual(sp.node, 'unraid'); assert.strictEqual(sp.path, '/mnt/user/media/musikk'); assert.strictEqual(sp.dest, '/arkiv/reserve/musikk/musikk');
  assert.deepStrictEqual(f.filter(x => x.type === 'reserve').map(x => x.id), ['reserve-skriv', 'reserve-notat']);
  const r = t.settOpp(f.map(x => x.id));
  assert.strictEqual(r.laget.length, f.length);
  assert.strictEqual(cfg.mirrors[0].skjold, true); assert.strictEqual(cfg.mirrors[0].every, 15);
  assert.strictEqual(cfg.reserve.på, true); assert.strictEqual(cfg.reserve.hjemNode, 'unraid'); assert.strictEqual(cfg.reserve.tjenester.notat.på, true);
  assert.ok(t.forslag().every(x => x.finnes));
});

test('modul: Skjoldlab gir én jobb for data-mappa, med nattkopien og filene, uten de levende databasene', async () => {
  const { t, cfg } = modul({ peers: [{ name: 'unraid', ip: '100.64.0.5', dns: 'unraid.eksempel.ts.net' }], naboer: [
    nabo('skjold-lab', { tailscale: ['http://100.64.0.5:3000'] }), nabo('skjold-kalender', { tailscale: ['http://100.64.0.5:3000'] })] });
  await t.oppdater();
  assert.deepStrictEqual(t.visning().tjenester.map(x => x.produkt), ['Skjoldlab'], 'Skjold Kalender er samme server, ikke en egen jobb');
  const f = t.forslag();
  assert.strictEqual(f.length, 1);
  assert.strictEqual(f[0].id, 'nattkopi-lab-unraid'); assert.strictEqual(f[0].node, 'unraid');
  assert.strictEqual(f[0].path, '/mnt/user/appdata/homelab-os');
  assert.match(f[0].label, /Databasene og filene: Skjoldlab/);
  for (const u of ['/*.db', '/*.db-wal', '/system-backups/', '/update/']) assert.ok(f[0].excludes.includes(u), u);
  assert.ok(!f[0].excludes.some(u => /^\/?hytte\/?$|^\*\.db$/.test(u)), 'nattkopien i hytte/ skal være med');
  t.settOpp([f[0].id]);
  assert.strictEqual(cfg.jobs[0].path, '/mnt/user/appdata/homelab-os');
  assert.deepStrictEqual(cfg.jobs[0].excludes, f[0].excludes);
  assert.ok(t.forslag()[0].finnes);
});

test('modul: ukjent maskin hoppes over, og en maskin lagt til for hånd eller reservens hjem brukes', async () => {
  let m = modul({ naboer: [nabo('skjold-drive', { local: ['http://192.168.1.77:8484'] })] });
  await m.t.oppdater(); assert.deepStrictEqual(m.t.forslag(), []);
  assert.strictEqual(m.t.visning().tjenester[0].hvorfor, 'ukjent');
  m = modul({ nodes: { nas: { host: '192.168.1.77' } }, naboer: [nabo('skjold-drive', { local: ['http://192.168.1.77:8484'] })] });
  await m.t.oppdater(); assert.strictEqual(m.t.forslag()[0].node, 'nas');
  m = modul({ reserve: { hjemNode: 'hjem', tjenester: {} }, naboer: [nabo('skjold-bilder', { remote: 'https://bilder.eksempel.no' })] });
  await m.t.oppdater(); assert.strictEqual(m.t.forslag()[0].node, 'hjem');
});

test('appvelgeren: lenker rett til naboene, «her» er Backup, og uten Skjold Cloud er lenkene tomme', async () => {
  const l = await ventPå(async () => { const r = (await s.api('/api/apps')).body; return r.cloud_url && r }, 20000, 'fikk ikke appvelgeren');
  const a = id => l.apps.find(x => x.id === id);
  assert.strictEqual(l.cloud_url, C.base);
  assert.strictEqual(a('musikk').url, musikkBase);
  assert.strictEqual(a('kontor').url, 'http://127.0.0.1:1/kontor/ny');
  assert.strictEqual(a('notat').url, null); // bare Tailscale-adresse
  assert.strictEqual(a('cloud').url, C.base + '/konto/?side=cloud');
  assert.deepStrictEqual(l.apps.filter(x => x.her).map(x => x.id), ['backup']);
  const u = (await uten.api('/api/apps')).body;
  assert.strictEqual(u.cloud_url, null);
  assert.strictEqual(u.apps.find(x => x.id === 'musikk').url, null);
  assert.strictEqual(u.apps.find(x => x.id === 'backup').her, true);
  // Krever innlogging
  const { lagKlient } = require('./hjelp');
  assert.strictEqual((await lagKlient(s.base).api('/api/apps')).status, 401);
});

test('appvelgeren: remote går foran lokal, og naboene huskes', async () => {
  const { lagAppvelger } = require('../appvelger');
  let kall = 0;
  const v = lagAppvelger({ her: 'stack', cloudUrl: () => 'https://hjem.eksempel.no', naboer: async () => { kall++; return [
    { kind: 'skjold-bilder', urls: { remote: '', local: ['http://192.168.1.20:2283'] } },
    { kind: 'skjold-bilder', urls: { remote: 'https://bilder.eksempel.no', local: [] } }] } });
  const l = await v.liste(); await v.liste();
  assert.strictEqual(kall, 1);
  assert.strictEqual(l.apps.find(x => x.id === 'bilder').url, 'https://bilder.eksempel.no');
  assert.strictEqual(l.apps.find(x => x.id === 'konto').url, 'https://hjem.eksempel.no/konto/');
});

test('appvelgeren: Glimt, Lab og Kalender står i lista; Kalender faller tilbake til {lab}/kalender/', () => {
  const { byggListe } = require('../appvelger');
  const app = (l, id) => l.apps.find(a => a.id === id);
  const lab = { server_id: 'srv_l', kind: 'skjold-lab', urls: { remote: 'https://lab.eksempel.no', local: [] } };
  const kal = { server_id: 'srv_k', kind: 'skjold-kalender', urls: { remote: 'https://kalender.eksempel.no/kalender/', local: [] } };
  const glimt = { server_id: 'srv_g', kind: 'skjold-glimt', urls: { remote: '', local: ['http://192.168.1.20:8686'] } };
  const ider = byggListe('backup', null, []).apps.map(a => a.id);
  for (const id of ['glimt', 'lab', 'kalender']) assert.ok(ider.includes(id), id);
  const l = byggListe('backup', 'https://hjem.eksempel.no', [lab, kal, glimt]);
  assert.equal(app(l, 'kalender').url, 'https://kalender.eksempel.no/kalender');
  assert.equal(app(l, 'lab').url, 'https://lab.eksempel.no');
  assert.equal(app(l, 'glimt').url, 'http://192.168.1.20:8686');
  // Kalender er slått av som egen tjeneste i Skjoldlab: den ligger fortsatt på Lab-serveren.
  assert.equal(app(byggListe('backup', 'https://hjem.eksempel.no', [lab]), 'kalender').url, 'https://lab.eksempel.no/kalender/');
  assert.equal(app(byggListe('backup', 'https://hjem.eksempel.no', []), 'kalender').url, null);
});
