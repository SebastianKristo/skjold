// Skjold Cloud: statussiden, «Oppdater»/«Rull tilbake» og varslingssenteret (server/cloud/drift.js) mot en falsk Skjold Cloud.
// Hjerteslaget har helse (disk og siste backup) og oppdateringsfeltene, en kommando kjøres bare én gang og meldes startet → ok/feil,
// varslene sendes, grupperes og har aldri e-postadresser, og ingenting sendes når serveren ikke er koblet.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'hl-cloud-drift-'));
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-drift';
process.env.NODE_ENV = 'test';
process.env.PUBLIC_URL = 'https://lab.eksempel.no';
process.env.LOCAL_URL = 'http://192.168.1.20:3000';
process.env.SKJOLD_CLOUD_URL = 'https://cloud.eksempel.no';
process.env.MIN_DISK_MB = '0';
process.env.MIN_RAM_MB = '0';
delete process.env.MOCK_DATA;
delete process.env.SKJOLD_CLOUD_KEY;
delete process.env.SKJOLD_ADRESSE;

const cloud = await import('../server/cloud/kobling.js');
const drift = await import('../server/cloud/drift.js');
const update = await import('../server/system/update.js');
const { db, kv, OWNER } = await import('../server/db.js');

const UPD = join(process.env.DATA_DIR, 'update');
const NOKKEL = 'skk_testnokkel1234567890DRIFT';
const hemmelighet = (id) => `sks_hemmelig_${id}_drift`;

/* ---------------- Den falske Skjold Cloud ---------------- */
const F = { kall: [], n: 0, servere: new Map(), kommandoer: [], kommandoSvar: 200 };
function falskCloud(url, init = {}) {
  const u = new URL(url), body = init.body ? JSON.parse(init.body) : null, auth = init.headers?.authorization ?? '';
  F.kall.push({ metode: init.method, sti: u.pathname, body, auth });
  const svar = (data, status = 200) => Promise.resolve(new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } }));
  if (u.pathname === '/api/cloud/pair/auto') {
    const liste = body.servers ?? [body];
    return svar({ servers: liste.map((x) => { const id = `srv_${++F.n}drift`; F.servere.set(id, x.kind); return { kind: x.kind, instance_id: x.instance_id, server_id: id, server_secret: hemmelighet(id), account: { email: 'eier@eksempel.no', name: 'Eier' }, remote: { enabled: false } }; }) });
  }
  const m = /^\/api\/cloud\/servers\/(srv_\w+?)(\/remote|\/varsel|\/kommando\/[\w-]+)?$/.exec(u.pathname);
  if (m) {
    if (auth !== `Basic ${Buffer.from(`${m[1]}:${hemmelighet(m[1])}`).toString('base64')}`) return svar({ error: 'invalid_client' }, 401);
    if (m[2] === '/remote') return svar({ enabled: false });
    if (m[2] === '/varsel') return svar({ ok: true, levert: { mottakere: 1 } }, 202);
    if (m[2]?.startsWith('/kommando/')) return svar({ ok: true }, F.kommandoSvar);
    if (init.method === 'PUT') return svar({ ok: true, server_id: m[1], kommandoer: F.servere.get(m[1]) === 'skjold-lab' ? F.kommandoer : [] });
  }
  return svar({ error: 'finnes ikke' }, 404);
}
cloud._setCloudFetch(falskCloud);
test.after(() => { cloud._setCloudFetch(null); update._setFetch((...a) => fetch(...a)); });

/* ---------------- Falsk GitHub (ny versjon) og falsk updater ---------------- */
const NY = '99.0.0';
update._setFetch((url) => {
  if (/\/commits[/?]/.test(url)) return Promise.resolve(new Response(JSON.stringify({ sha: 'a'.repeat(40), commit: { message: 'Ny versjon', committer: { date: '2026-12-10T10:00:00Z' } } }), { status: 200 }));
  if (/CHANGELOG\.md$/.test(url)) return Promise.resolve(new Response(`# Endringslogg\n\n## [${NY}] – 10.12.2026 · Test\n- **Test:** ny.\n`, { status: 200 }));
  return Promise.resolve(new Response('{}', { status: 404 }));
});
const updaterLever = () => { mkdirSync(UPD, { recursive: true }); writeFileSync(join(UPD, 'heartbeat'), String(Math.floor(Date.now() / 1000))); };
const settStatus = (s) => writeFileSync(join(UPD, 'status.json'), JSON.stringify(s));
const foresporsel = () => { try { return JSON.parse(readFileSync(join(UPD, 'request.json'), 'utf8')); } catch { return null; } };

const puts = () => F.kall.filter((k) => k.metode === 'PUT' && /^\/api\/cloud\/servers\/srv_\w+$/.test(k.sti));
const kindAv = (k) => F.servere.get(k.sti.split('/').pop());
const kommandoKall = (id) => F.kall.filter((k) => k.sti.endsWith(`/kommando/${id}`)).map((k) => k.body);
const varsler = () => F.kall.filter((k) => k.sti.endsWith('/varsel'));
const puls = async () => { await cloud.meldAlle({ tving: true }); await drift.kommandoerFerdig(); };

async function koble() {
  await cloud.settNokkel(NOKKEL);
  await drift.kommandoerFerdig();
  assert.equal((await cloud.status()).koblet, true);
}

beforeEach(() => {
  cloud._nullstillCloud();
  drift._nullstillDrift();
  kv.del(OWNER, 'skjold_cloud');
  kv.del(OWNER, 'update_settings');
  kv.del(OWNER, 'update_pause');
  rmSync(UPD, { recursive: true, force: true });
  Object.assign(F, { kall: [], kommandoer: [], kommandoSvar: 200 });
  F.servere.clear();
});

test('hjerteslaget hvert 2. minutt, med helse for begge og oppdatering bare for Skjoldlab', async () => {
  assert.equal(cloud.PULS_MS, 120_000);
  assert.ok(cloud.MELD_MINST_MS < cloud.PULS_MS, 'planleggeren skal sende hver gang den går');
  db.exec("CREATE TABLE IF NOT EXISTS backup_jobs (id TEXT PRIMARY KEY, kind TEXT, state TEXT, pct INTEGER, started INTEGER, finished INTEGER, scope TEXT, modules TEXT, by_user TEXT)");
  const t = Date.parse('2026-12-10T03:05:00Z');
  db.prepare("INSERT OR REPLACE INTO backup_jobs(id, kind, state, started, finished) VALUES('drift1','auto','done',?,?)").run(t - 60_000, t);
  db.prepare("INSERT OR REPLACE INTO backup_jobs(id, kind, state, started, finished) VALUES('drift2','safety','done',?,?)").run(t, t + 3_600_000);
  await koble();
  F.kall.length = 0;
  await puls();
  const [lab, kal] = [puts().find((k) => kindAv(k) === 'skjold-lab'), puts().find((k) => kindAv(k) === 'skjold-kalender')];
  for (const k of [lab, kal]) {
    const d = k.body.helse.disk[0];
    assert.equal(d.navn, 'data');
    assert.ok(d.total > 0 && d.brukt >= 0 && d.brukt <= d.total, 'disk i byte');
    assert.equal(k.body.helse.backup_sist, new Date(t).toISOString(), 'sikkerhetskopien før gjenoppretting teller ikke');
    assert.ok(k.body.version, 'versjonen er med');
  }
  assert.deepEqual(lab.body.oppdatering, { kan_oppdatere: false, kan_rulle_tilbake: false }, 'uten updater: ingen knapp, og ingen versjon før sjekken har gått');
  assert.equal(kal.body.oppdatering, undefined, 'Kalender oppdateres sammen med Skjoldlab');
  assert.equal(drift.helse().disk.length, 1, 'backupmappen på samme disk tas ikke med to ganger');
});

test('«Oppdater» fra Skjold Cloud: kjøres én gang, meldes startet, og ok med versjonen når updateren er ferdig', async () => {
  updaterLever();
  await koble();
  assert.equal(puts().find((k) => kindAv(k) === 'skjold-lab').body.oppdatering.kan_oppdatere, true);
  F.kommandoer = [{ id: 'kmd_oppdater1', type: 'oppdater', versjon: NY }];
  await puls();
  assert.deepEqual(kommandoKall('kmd_oppdater1'), [{ status: 'startet' }]);
  const req = foresporsel();
  assert.ok(req?.id, 'forespørselen er skrevet til updateren');
  assert.equal(req.requestedBy, 'skjold-cloud');
  assert.deepEqual(Object.keys(req).sort(), ['at', 'id', 'requestedBy'], 'aldri repo, branch, sha eller kommando til updateren');

  // Samme kommando kommer igjen til den er besvart: ingenting startes på nytt.
  updaterLever();
  settStatus({ id: req.id, state: 'building', step: 'Bygger' });
  await puls();
  await puls();
  assert.deepEqual(kommandoKall('kmd_oppdater1'), [{ status: 'startet' }]);
  assert.equal(foresporsel().id, req.id);

  // Etter omstarten: minnet er tømt, men id-en er husket i databasen.
  cloud._nullstillCloud();
  settStatus({ id: req.id, state: 'done', version: NY });
  F.kommandoer = [];
  await puls();
  assert.deepEqual(kommandoKall('kmd_oppdater1').at(-1), { status: 'ok', versjon: NY, melding: 'Oppdatert' });
  await puls();
  assert.equal(kommandoKall('kmd_oppdater1').length, 2, '«ok» meldes én gang');
  assert.equal(puts().filter((k) => kindAv(k) === 'skjold-lab').at(-1).body.oppdatering.siste_versjon, NY, 'versjonen sjekken fant');
});

test('kommandoer som ikke kan kjøres, meldes som feil: ingen tidligere versjon, passordkrav, ukjent type', async () => {
  updaterLever();
  await koble();
  F.kommandoer = [{ id: 'kmd_tilbake1', type: 'rull-tilbake', versjon: '5.0.0' }, { id: 'kmd_rart1', type: 'slett-alt' }];
  await puls();
  assert.equal(kommandoKall('kmd_tilbake1').at(-1).status, 'feil');
  assert.match(kommandoKall('kmd_tilbake1').at(-1).melding, /tidligere versjon/);
  assert.equal(kommandoKall('kmd_rart1').at(-1).status, 'feil');
  assert.equal(foresporsel(), null, 'ingenting skrevet til updateren');

  kv.set(OWNER, 'update_settings', { require_password: true });
  F.kommandoer = [{ id: 'kmd_oppdater2', type: 'oppdater', versjon: NY }];
  await puls();
  assert.match(kommandoKall('kmd_oppdater2').at(-1).melding, /Krev passord/);
  assert.equal(puts().filter((k) => kindAv(k) === 'skjold-lab').at(-1).body.oppdatering.kan_oppdatere, false, 'ingen knapp når passord kreves');
  assert.equal(foresporsel(), null);
});

test('«Rull tilbake» går til forrige versjon og setter automatiske oppdateringer på pause', async () => {
  updaterLever();
  writeFileSync(join(UPD, 'history.json'), JSON.stringify({ entries: [{ sha: 'b'.repeat(40), version: '5.10.6', at: 2 }, { sha: 'c'.repeat(40), version: '5.10.5', at: 1 }] }));
  await koble();
  const o = puts().find((k) => kindAv(k) === 'skjold-lab').body.oppdatering;
  assert.equal(o.kan_rulle_tilbake, true);
  assert.equal(o.forrige_versjon, '5.10.5');
  F.kommandoer = [{ id: 'kmd_tilbake2', type: 'rull-tilbake', versjon: '5.10.5' }];
  await puls();
  assert.deepEqual(kommandoKall('kmd_tilbake2'), [{ status: 'startet' }]);
  assert.equal(foresporsel().action, 'rollback');
  assert.ok(update.updatePause44(), 'pause etter tilbakerulling');
  settStatus({ id: foresporsel().id, state: 'failed', error: 'Fant ikke bildet' });
  await puls();
  assert.deepEqual(kommandoKall('kmd_tilbake2').at(-1), { status: 'feil', melding: 'Fant ikke bildet' });
});

test('varsler: sendes med Basic og lenke, grupperes, og har aldri e-postadresser', async () => {
  assert.deepEqual(await drift.varsle({ nokkel: 'x', tittel: 'Hei' }), { sendt: false, grunn: 'ikke-koblet' });
  assert.equal(F.kall.length, 0, 'ingenting sendes uten kobling');
  await koble();
  F.kall.length = 0;
  const t0 = Date.now();
  await drift.varsleKalenderEpost('invitasjon', '550 <kari@eksempel.no> finnes ikke');
  await drift.varsleKalenderEpost('endring', 'Skjold Cloud svarte 503');
  assert.equal(varsler().length, 1, 'høyst ett i timen per slag');
  const v = varsler()[0];
  assert.match(v.sti, /^\/api\/cloud\/servers\/srv_\w+\/varsel$/);
  assert.equal(kindAv({ sti: v.sti.replace('/varsel', '') }), 'skjold-kalender', 'kalendervarsler kommer fra Skjold Kalender');
  assert.match(v.auth, /^Basic /);
  assert.equal(v.body.nivå, 'advarsel');
  assert.equal(v.body.tittel, 'En kalenderinvitasjon kunne ikke sendes');
  assert.ok(!v.body.tekst.includes('@'), 'ingen e-postadresse i varselet');
  assert.equal(v.body.lenke, 'https://lab.eksempel.no/kalender/');
  // Etter vinduet: neste varsel nevner det som ble holdt tilbake.
  const r = await drift.varsle({ nokkel: 'kalender:invitasjon', hvem: 'kalender', nivå: 'advarsel', tittel: 'En kalenderinvitasjon kunne ikke sendes', tekst: 'Igjen.', vindu: 3_600_000 }, { now: t0 + 3_700_000 });
  assert.equal(r.sendt, true);
  assert.match(varsler().at(-1).body.tekst, /Igjen\. Det har skjedd én gang til siden forrige varsel\./);
  await drift.varsleKalenderEpost('paminnelse', 'tidsavbrudd');
  assert.equal(varsler().at(-1).body.tittel, 'Påminnelser kunne ikke sendes');
  await drift.varsleBackup('system', 'Nettverksdisken svarte ikke');
  assert.equal(varsler().at(-1).body.nivå, 'kritisk');
  assert.equal(varsler().at(-1).body.lenke, 'https://lab.eksempel.no/#/innstillinger/backup');
});

test('driftsvarsler: disk nesten full, og Ollama først etter to runder på rad (bare når den er i bruk)', async () => {
  await koble();
  F.kall.length = 0;
  await drift.varsleDrift([{ key: 'disk:data', level: 'warn', title: 'Data-mappen: 92 % brukt', text: 'Data-mappen: 40 GB ledig av 500 GB' }, { key: 'ct:x:down', level: 'warn', title: 'x kjører ikke' }]);
  assert.equal(varsler().length, 1, 'bare disk, ikke containerne');
  assert.equal(varsler()[0].body.tittel, 'Disken er nesten full');
  const ollama = [{ key: 'ollama', level: 'warn', title: 'Ollama svarer ikke' }];
  await drift.varsleDrift(ollama, { ollamaBrukes: false });
  await drift.varsleDrift(ollama, { ollamaBrukes: false });
  assert.equal(varsler().length, 1, 'uten Ollama-adresse varsles det aldri');
  await drift.varsleDrift(ollama, { ollamaBrukes: true });
  assert.equal(varsler().length, 1, 'ett utfall varsles ikke');
  await drift.varsleDrift(ollama, { ollamaBrukes: true });
  assert.equal(varsler().length, 2);
  assert.equal(varsler().at(-1).body.tittel, 'AI-maskinen svarer ikke');
  await drift.varsleDrift(ollama, { ollamaBrukes: true });
  assert.equal(varsler().length, 2, 'høyst én gang per 12 timer');
});

test('grensen: høyst 20 varsler i timen til sammen', async () => {
  await koble();
  F.kall.length = 0;
  for (let i = 0; i < 25; i++) await drift.varsle({ nokkel: `n${i}`, tittel: `Varsel ${i}` });
  assert.equal(varsler().length, drift.MAKS_PER_TIME);
});
