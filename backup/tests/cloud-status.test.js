// Skjold Backup og statussiden i Skjold Cloud: hjerteslaget med diskene, siste backup, oppdatering og oidc,
// «Oppdater» fra Cloud (meldes én gang, og i Docker som feil), felles utlogging og «Åpne» med prompt=none.
// Kjør:  node --test tests/
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { startServer, falskCloud, ventPå, vent } = require('./hjelp');

let C, s;
const kilde = fs.mkdtempSync(path.join(os.tmpdir(), 'backup-status-kilde-'));
before(async () => {
  C = await falskCloud();
  s = await startServer({ kilde, env: { SKJOLD_CLOUD_URL: C.base, SKJOLD_CLOUD_KEY: 'skk_statusnokkel1', SKJOLD_CLOUD_HJERTESLAG_MS: '200', SKJOLD_CLOUD_VARSEL_MS: '50' } });
  await ventPå(async () => (await s.api('/api/whoami')).body.skjold, 10000, 'ble ikke koblet');
});
after(() => { s && s.stop(); C.server.close(); fs.rmSync(kilde, { recursive: true, force: true }) });

test('hjerteslaget kommer jevnlig, med diskene, siste backup, oppdatering og oidc', async () => {
  const før = C.puts.length;
  await ventPå(async () => C.puts.length >= før + 2, 5000, 'hjerteslaget kom ikke jevnlig');
  const p = C.puts.at(-1);
  assert.strictEqual(p.name, 'Skjold Backup');
  assert.ok(Array.isArray(p.helse.disk) && p.helse.disk.some(d => d.navn === 'arkiv' && d.total > 0 && d.brukt >= 0));
  assert.strictEqual(p.helse.backup_sist, null);
  // I Docker oppdateres imaget utenfor Backup: ingen knapp i Skjold Cloud.
  assert.deepStrictEqual(p.oppdatering, { kan_oppdatere: false, kan_rulle_tilbake: false });
  assert.strictEqual(p.oidc.backchannel_logout_uri, 'https://backup.eksempel.no/api/auth/skjold/backchannel-logout');
  assert.strictEqual(p.oidc.initiate_login_uri, 'https://backup.eksempel.no/api/auth/skjold/start');
});

test('«Oppdater» fra Skjold Cloud: startet og feil (Docker) meldes én gang, selv om kommandoen kommer igjen', async () => {
  C.kommandoer = [{ id: 'kmd_docker', type: 'oppdater', versjon: '9.9.9' }];
  try {
    await ventPå(async () => C.kommandoSvar.some(k => k.id === 'kmd_docker' && k.status === 'feil'), 5000, 'fikk ikke svar på kommandoen');
    const før = C.puts.length;
    await ventPå(async () => C.puts.length >= før + 3, 5000, 'hjerteslaget stoppet');
  } finally { C.kommandoer = [] }
  const svar = C.kommandoSvar.filter(k => k.id === 'kmd_docker');
  assert.deepStrictEqual(svar.map(k => k.status), ['startet', 'feil']);
  assert.match(svar[1].melding, /Docker/);
});

test('felles utlogging: logout_token fra Skjold Cloud avslutter Skjold-økten; ugyldig token avvises', async () => {
  const r = await s.skjoldLogin();
  assert.strictEqual(r.status, 200, 'innloggingen virket ikke');
  assert.strictEqual((await s.api('/api/whoami')).body.authed, true);
  const post = tok => s.req('/api/auth/skjold/backchannel-logout', { form: { logout_token: tok } });
  let x = await post(C.logoutToken({ aud: 'en-annen-app' }));
  assert.strictEqual(x.status, 400);
  x = await post(C.logoutToken({ nonce: 'abc' }));
  assert.strictEqual(x.status, 400);
  x = await post(C.logoutToken({ sid: 'en-annen-sid' }));
  assert.strictEqual(x.status, 200);
  assert.strictEqual((await s.api('/api/whoami')).body.authed, true, 'en annen sid skal ikke logge ut denne økten');
  const tok = C.logoutToken();
  x = await post(tok);
  assert.strictEqual(x.status, 200);
  assert.strictEqual((await s.api('/api/whoami')).body.authed, false);
  assert.strictEqual((await post(tok)).status, 400, 'samme token to ganger');
});

test('«Åpne» fra Mine tjenester: prompt=none, og vanlig innlogging når Cloud svarer login_required', async () => {
  const a = await s.req('/api/auth/skjold/start?iss=' + encodeURIComponent(C.base) + '&target_link_uri=' + encodeURIComponent(s.base + '/innstillinger'));
  assert.strictEqual(a.status, 302);
  const q = new URL(a.headers.get('location')).searchParams;
  assert.strictEqual(q.get('prompt'), 'none');
  const b = await s.req('/api/auth/skjold/callback?error=login_required&state=' + q.get('state'));
  assert.strictEqual(b.status, 302);
  assert.strictEqual(b.headers.get('location'), '/api/auth/skjold/start?passkey=1&til=%2Finnstillinger');
  const c = await s.req('/api/auth/skjold/start?til=/');
  assert.strictEqual(new URL(c.headers.get('location')).searchParams.get('prompt'), null);
  await vent(10);
});

test('siste backup i hjerteslaget, og «Backup feilet» som varsel i Skjold Cloud (én gang)', async () => {
  assert.strictEqual((await s.skjoldLogin()).status, 200);
  const d = path.join(kilde, 'dok');
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'a.txt'), 'hei '.repeat(500));
  const j = await s.api('/api/jobs', { body: { node: 'Denne serveren', path: d, id: 'dok', runNow: true } });
  assert.strictEqual(j.status, 200, JSON.stringify(j.body));
  const status = async () => ((await s.api('/api/state')).body.jobs || []).find(x => x.id === 'dok') || {};
  await ventPå(async () => (await status()).status === 'ok', 30000, 'jobben ble ikke ferdig');
  await ventPå(async () => C.puts.at(-1).helse && C.puts.at(-1).helse.backup_sist, 5000, 'backup_sist kom ikke');
  assert.ok(Date.parse(C.puts.at(-1).helse.backup_sist) > Date.now() - 60e3);
  // Kilden forsvinner: jobben feiler to ganger, men varselet sendes én gang.
  fs.rmSync(d, { recursive: true, force: true });
  for (let i = 0; i < 2; i++) {
    const før = (await s.api('/api/state')).body.jobs.find(x => x.id === 'dok').last;
    assert.strictEqual((await s.api('/api/jobs/dok/run', { method: 'POST' })).status, 200);
    await ventPå(async () => { const x = await status(); return x.status === 'fail' && JSON.stringify(x.last) !== JSON.stringify(før) }, 30000, 'jobben feilet ikke');
  }
  await ventPå(async () => C.varsler.some(v => v.tittel === 'Backup feilet: dok'), 5000, 'varselet kom ikke');
  await vent(300);
  const v = C.varsler.filter(x => /Backup feilet: dok/.test(x.tittel));
  assert.strictEqual(v.length, 1);
  assert.strictEqual(v[0].nivå, 'advarsel');
  assert.strictEqual(v[0].lenke, 'https://backup.eksempel.no/');
});
