// Paringsveien mot Skjold OS: src/paring.mjs (appens egen kode) og startØkt i src/App.jsx.
// Testene kjører paringen direkte med etterlignet Capacitor, lagring og server. Bare fiktive data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AUTH, kontoId, lesOmråde, tomtOmråde } from '../src/kontolager.mjs';
import { lagParing, godkjenningsmål, trygtMål, skalVises, merkSett, NØKKEL, FRIST_MS } from '../src/paring.mjs';

const les = fil => readFileSync(new URL('../src/' + fil, import.meta.url), 'utf8');
const OS = 'https://os.eksempel.no:8443';
const TJENESTE = 'https://os.eksempel.no:18181';
const MÅL = OS + '/mobil/Notater#connect';
const REF = 'a'.repeat(32), PROOF = 'b'.repeat(64), TOKEN = 'skm_' + 'c'.repeat(64);
const bruker = { id: 7, email: 'bruker@example.org' };

function lager(start = {}) {
  const m = new Map(Object.entries(start));
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), alt: () => Object.fromEntries(m) };
}

// Lager en paring. svar: { start, claim: [...], me, workspace, hentOk, omdirigert } styrer den etterlignede serveren.
// bekreft: svaret fra kodeskjermen (true = «Åpne», false = «Avbryt»).
function start({ lagret = {}, bekreft = true, svar = {}, skjult = () => false, klokke } = {}) {
  const kall = [], hentet = [], koder = [];
  const krav = [...(svar.claim || [{ status: 200, data: { app: 'notat', token: TOKEN } }])];
  const butikk = lager(lagret);
  const plattform = {
    isNativePlatform: () => true,
    nativePromise: async (tillegg, metode, valg) => {
      kall.push({ tillegg, metode, valg });
      if (tillegg !== 'CapacitorHttp') return {};
      if (valg.url.endsWith('/api/pair-start')) return svar.start || { status: 200, data: { ref: REF, proof: PROOF, code: '012345' } };
      return krav.length > 1 ? krav.shift() : krav[0];
    }
  };
  const hent = async (url, valg = {}) => {
    hentet.push({ url, valg });
    if (url.endsWith('/studio/logout')) return { ok: true };
    const data = url.endsWith('/api/me') ? ('me' in svar ? svar.me : bruker) : ('workspace' in svar ? svar.workspace : { version: 3, data: null });
    return { ok: svar.hentOk !== false, redirected: !!svar.omdirigert, json: async () => data };
  };
  const visKode = async k => { koder.push(k); return typeof bekreft === 'function' ? bekreft(k) : bekreft; };
  const paring = lagParing({ plattform, hent, lager: butikk, vent: async () => {}, erSkjult: skjult, ...(klokke ? { nå: klokke } : {}) });
  const avbryt = {};
  return { kall, hentet, koder, butikk, avbryt, enhet: paring.enhet, par: (mål = MÅL) => paring.par(mål, visKode, avbryt) };
}
const http = app => app.kall.filter(k => k.tillegg === 'CapacitorHttp').map(k => k.valg);
const nettleser = app => app.kall.filter(k => k.tillegg === 'Browser');

test('velkomsten vises i appen til enheten er paret, og på smal nettskjerm bare første gang', () => {
  assert.equal(skalVises({ native: false, smal: false, lager: lager() }), false);
  assert.equal(skalVises({ native: false, smal: true, lager: lager() }), true);
  assert.equal(skalVises({ native: true, smal: false, lager: lager() }), true);
  assert.equal(skalVises({ native: false, smal: true, lager: lager({ [NØKKEL]: '{}' }) }), false);
  assert.equal(skalVises({ native: true, smal: true, lager: lager({ [NØKKEL]: '{"app":"Notater"}' }) }), false);
  // Tilgangen ligger bare i minnet. En paret enhet må derfor godkjennes på nytt etter omstart.
  assert.equal(skalVises({ native: true, smal: true, lager: lager({ [NØKKEL]: '{"device":true}' }) }), true);
  assert.equal(skalVises({ native: false, smal: true, lager: lager({ [NØKKEL]: '{"device":true}' }) }), false);
  assert.equal(skalVises({ native: true, smal: true, lager: lager(), demo: true }), false);
  assert.equal(skalVises({ native: true, smal: true, lager: lager({ [NØKKEL]: 'ikke json' }) }), true);
});

test('appen viser ingen nettside i ramme: den genererte inngangen er ikke lenger i bruk', () => {
  const brukt = les('main.jsx') + readFileSync(new URL('../index.html', import.meta.url), 'utf8') + les('Velkomst.jsx') + les('paring.mjs');
  assert.ok(!/studio-entry|StudioIntro|iframe|srcdoc/i.test(brukt));
  assert.match(les('main.jsx'), /<Inngang><App \/><\/Inngang>/);
});

test('godkjent paring gir tilgang som bare gjelder Notater sin tjeneste', async () => {
  const app = start({ svar: { claim: [{ status: 202 }, { status: 202 }, { status: 200, data: { app: 'notat', token: TOKEN } }] } });
  assert.equal(await app.par(), true);
  const sendt = http(app);
  assert.deepEqual(sendt.map(v => v.url), [OS + '/api/pair-start', ...Array(3).fill(OS + '/api/pair-claim')]);
  assert.deepEqual(sendt[0].data, { app: 'notat' });
  assert.deepEqual(sendt[1].data, { ref: REF, proof: PROOF });
  assert.ok(sendt.every(v => v.disableRedirects === true && v.method === 'POST'));
  // 202 betyr at godkjenningen venter. Da skal det ikke startes en ny paring.
  assert.equal(sendt.filter(v => v.url.endsWith('pair-start')).length, 1);
  assert.equal(app.enhet.server, TJENESTE);
  assert.deepEqual(app.enhet.user, bruker);
  assert.equal(app.enhet.workspace.version, 3);
  assert.deepEqual(app.enhet.headers(TJENESTE), { Authorization: 'Bearer ' + TOKEN });
  assert.deepEqual(nettleser(app).map(k => k.metode), ['open', 'close']);
});

test('koden beholder innledende null, og bare referansen står i lenken som åpnes', async () => {
  const app = start();
  await app.par();
  assert.deepEqual(app.koder, [{ kode: '012345', vert: 'os.eksempel.no:8443', kjennemerke: '' }]);
  const åpnet = nettleser(app).filter(k => k.metode === 'open').map(k => k.valg.url);
  assert.deepEqual(åpnet, [OS + '/mobil/Notater#pair-' + REF]);
  assert.ok(!åpnet[0].includes(PROOF) && !åpnet[0].includes('012345') && !åpnet[0].includes(TOKEN));
});

test('profil og arbeidsområde hentes med tilgangen, uten informasjonskapsler og uten omdirigering', async () => {
  const app = start();
  await app.par();
  assert.deepEqual(app.hentet.map(h => h.url), [TJENESTE + '/api/me', TJENESTE + '/api/workspace']);
  for (const h of app.hentet) {
    assert.equal(h.valg.headers.Authorization, 'Bearer ' + TOKEN);
    assert.equal(h.valg.credentials, 'omit');
    assert.equal(h.valg.redirect, 'error');
  }
});

test('tilgangen lagres aldri på enheten, bare at den er paret', async () => {
  const app = start();
  await app.par();
  const alt = app.butikk.alt();
  assert.deepEqual(JSON.parse(alt[NØKKEL]), { device: true });
  const tekst = JSON.stringify(alt);
  assert.ok(!tekst.includes(TOKEN) && !tekst.includes(PROOF) && !tekst.includes(REF));
  // Selve nøkkelen kan heller ikke leses ut av enhetsobjektet.
  assert.ok(!JSON.stringify(app.enhet).includes(TOKEN));
  assert.deepEqual(Object.keys(app.enhet).sort(), ['headers', 'logout', 'server', 'user', 'workspace']);
});

test('tilgangen sendes ikke til en annen server', async () => {
  const app = start();
  await app.par();
  assert.throws(() => app.enhet.headers('https://annen.eksempel.no:18181'), /Serveren stemmer ikke/);
  assert.throws(() => app.enhet.headers(OS), /Serveren stemmer ikke/);
});

const avvist = async (svar, navn) => {
  const app = start({ svar });
  await assert.rejects(app.par(), Error, navn);
  assert.equal(app.enhet.server, undefined, navn);
  assert.throws(() => app.enhet.headers(TJENESTE), /Serveren stemmer ikke/, navn);
  assert.equal(app.butikk.getItem(NØKKEL), null, navn);
  return app;
};

test('tilgang til feil app eller med ugyldig nøkkel avvises', async () => {
  await avvist({ claim: [{ status: 200, data: { app: 'skriv', token: TOKEN } }] }, 'feil app');
  await avvist({ claim: [{ status: 200, data: { app: 'notat', token: 'skm_kort' } }] }, 'kort nøkkel');
  await avvist({ claim: [{ status: 200, data: { app: 'notat', token: TOKEN.toUpperCase() } }] }, 'feil tegn');
  await avvist({ claim: [{ status: 403 }] }, 'avslått');
});

test('ugyldig svar på paringsstart avvises før noe vises eller åpnes', async () => {
  for (const data of [
    { ref: REF, proof: PROOF, code: '12345' },
    { ref: REF, proof: PROOF, code: 12345 },
    { ref: 'kort', proof: PROOF, code: '123456' },
    { ref: REF, proof: 'kort', code: '123456' },
    null
  ]) {
    const app = await avvist({ start: { status: 200, data } }, JSON.stringify(data));
    assert.equal(nettleser(app).length, 0);
    assert.equal(app.koder.length, 0);
  }
  await avvist({ start: { status: 500 } }, 'serverfeil');
  await avvist({ start: { status: 202 } }, 'venter uten kode');
});

test('ugyldig profil, feil fra tjenesten eller omdirigering gir ingen tilgang', async () => {
  await avvist({ me: { id: 'sju', email: bruker.email } }, 'id er ikke et tall');
  await avvist({ me: { id: 7 } }, 'mangler e-post');
  await avvist({ me: null }, 'tom profil');
  await avvist({ workspace: { data: null } }, 'mangler versjon');
  await avvist({ workspace: null }, 'tomt arbeidsområde');
  await avvist({ hentOk: false }, 'tjenesten svarer med feil');
  await avvist({ omdirigert: true }, 'omdirigert');
});

test('bare trygge mål for godkjenning blir brukt', async () => {
  for (const mål of [
    'http://os.eksempel.no:8443/mobil/Notater#connect',
    OS + '/mobil/Skriv#connect',
    OS + '/mobil/Notater?neste=x#connect',
    OS + '/mobil/Notater#annet',
    'https://bruker:passord@os.eksempel.no:8443/mobil/Notater#connect',
    'ikke en adresse'
  ]) {
    assert.equal(trygtMål(mål), null, mål);
    const app = start();
    assert.equal(await app.par(mål), false, mål);
    assert.equal(app.kall.length, 0, mål);
    assert.equal(app.butikk.getItem(NØKKEL), null, mål);
  }
});

test('adressen brukeren skriver blir til et trygt mål, og alt annet avvises', () => {
  assert.equal(godkjenningsmål('os.eksempel.no:8443'), MÅL);
  assert.equal(godkjenningsmål(' https://os.eksempel.no:8443/ '), MÅL);
  assert.equal(godkjenningsmål('sky.eksempel.no'), 'https://sky.eksempel.no/mobil/Notater#connect');
  assert.equal(godkjenningsmål('192.168.1.20:8443'), 'https://192.168.1.20:8443/mobil/Notater#connect');
  for (const feil of ['', 'http://os.eksempel.no', 'os.eksempel.no/annet', 'bruker:passord@os.eksempel.no', 'os.eksempel.no?x=1', 'os.eksempel.no#x', 'os eksempel no', 'os.eksempel.no:0', 'os.eksempel.no:99999', 'javascript:alert(1)'])
    assert.throws(() => godkjenningsmål(feil), Error, feil);
  // Alt adressefeltet slipper gjennom, består også kontrollen før paring.
  for (const ok of ['os.eksempel.no:8443', 'sky.eksempel.no', '192.168.1.20:8443']) assert.ok(trygtMål(godkjenningsmål(ok)), ok);
});

test('avbryter brukeren kodevisningen, åpnes ingenting og ingenting lagres', async () => {
  const app = start({ bekreft: false });
  assert.equal(await app.par(), false);
  assert.equal(http(app).length, 1);
  assert.equal(nettleser(app).length, 0);
  assert.equal(app.enhet.server, undefined);
  assert.equal(app.butikk.getItem(NØKKEL), null);
});

test('avbryter brukeren ventingen, stopper spørringene og nettleseren lukkes uten tilgang', async () => {
  const app = start({ svar: { claim: [{ status: 202 }] } });
  let runder = 0;
  const paring = lagParing({ plattform: { nativePromise: async (t, m, v) => { app.kall.push({ tillegg: t, metode: m, valg: v });
    if (t !== 'CapacitorHttp') return {};
    return v.url.endsWith('pair-start') ? { status: 200, data: { ref: REF, proof: PROOF, code: '012345' } } : { status: 202 }; } },
    hent: async () => ({ ok: true, json: async () => ({}) }), lager: app.butikk, vent: async () => { if (++runder === 3) app.avbryt.stopp = true; } });
  assert.equal(await paring.par(MÅL, async () => true, app.avbryt), false);
  assert.equal(http(app).filter(v => v.url.endsWith('pair-claim')).length, 2);
  assert.deepEqual(nettleser(app).map(k => k.metode), ['open', 'close']);
  assert.equal(paring.enhet.server, undefined);
  assert.equal(app.butikk.getItem(NØKKEL), null);
});

test('paringen gir seg etter tre minutter', async () => {
  let tid = 0;
  const app = start({ svar: { claim: [{ status: 202 }] }, klokke: () => (tid += 30000) });
  await assert.rejects(app.par(), /Tiden er ute/);
  assert.equal(FRIST_MS, 180000);
  assert.ok(http(app).filter(v => v.url.endsWith('pair-claim')).length <= 6);
  assert.equal(app.enhet.server, undefined);
});

test('mens appen ligger i bakgrunnen spørres det ikke etter tilgangen', async () => {
  let runde = 0;
  const app = start({ skjult: () => ++runde <= 4 });
  assert.equal(await app.par(), true);
  assert.equal(http(app).filter(v => v.url.endsWith('pair-claim')).length, 1);
  assert.equal(runde, 5);
});

test('en ny paring mens en pågår starter ikke en paring til', async () => {
  const app = start({ svar: { claim: [{ status: 202 }, { status: 202 }, { status: 200, data: { app: 'notat', token: TOKEN } }] } });
  const første = app.par();
  assert.equal(await app.par(), false);
  assert.equal(await første, true);
  assert.equal(http(app).filter(v => v.url.endsWith('pair-start')).length, 1);
  assert.equal(app.enhet.server, TJENESTE);
  // Etter en avvist paring kan brukeren prøve igjen.
  const ny = start({ svar: { claim: [{ status: 403 }] } });
  await assert.rejects(ny.par());
  await assert.rejects(ny.par());
  assert.equal(http(ny).filter(v => v.url.endsWith('pair-start')).length, 2);
});

test('utlogging trekker tilgangen tilbake på serveren og fjerner den fra minnet', async () => {
  const app = start();
  await app.par();
  app.hentet.length = 0;
  app.enhet.logout();
  assert.deepEqual(app.hentet.map(h => [h.url, h.valg.method, h.valg.headers.Authorization, h.valg.credentials]),
    [[TJENESTE + '/studio/logout', 'POST', 'Bearer ' + TOKEN, 'omit']]);
  assert.equal(app.enhet.server, undefined);
  assert.throws(() => app.enhet.headers(TJENESTE), /Serveren stemmer ikke/);
  app.enhet.logout();
  assert.equal(app.hentet.length, 1);
});

test('«Andre måter» lagres uten paring, og neste oppstart går rett inn uten tilgang', () => {
  const butikk = lager();
  merkSett(butikk);
  assert.deepEqual(JSON.parse(butikk.getItem(NØKKEL)), { app: 'Notater' });
  assert.equal(skalVises({ native: true, smal: true, lager: butikk }), false);
  assert.equal(skalVises({ native: false, smal: true, lager: butikk }), false);
});

test('på nett sendes brukeren til godkjenningen uten at appen parer selv', () => {
  const kilde = les('Velkomst.jsx');
  assert.match(kilde, /if \(!iAppen\) \{ window\.location\.assign\(mål\); return; \}/);
  assert.ok(kilde.indexOf('window.location.assign(mål)') < kilde.indexOf('innlogging.par(mål'));
});

// startØkt ligger i App.jsx sammen med visningen. Funksjonen hentes ut som tekst og kjøres med de ekte
// lagringsfunksjonene, så testen følger koden appen faktisk bruker.
const kilde = les('App.jsx').match(/\nfunction startØkt\(\) \{\n[\s\S]*?\n\}\n/);
function startØkt({ enhet, butikk, søk = '' }) {
  const f = new Function('location', 'window', 'localStorage', 'crypto', 'kontoId', 'lesOmråde', 'tomtOmråde', 'AUTH', 'startServer',
    kilde[0] + 'return startØkt();');
  return f({ search: søk }, { studioDevice: enhet }, butikk, { randomUUID: () => '0000-fiktiv' }, kontoId, lesOmråde, tomtOmråde, AUTH, s => s || '');
}
const paret = (workspace, person = bruker) => ({ server: TJENESTE, user: person, workspace });
const konto = kontoId(TJENESTE, bruker);

test('startØkt finnes i App.jsx i den formen testene leser', () => {
  assert.ok(kilde, 'fant ikke startØkt');
  assert.match(kilde[0], /studioDevice/);
});

test('ny paret konto uten notater starter med tomt arbeidsområde og serverens versjon', () => {
  const butikk = lager();
  const økt = startØkt({ enhet: paret({ version: 0, data: null }), butikk });
  assert.equal(økt.feil, undefined);
  assert.deepEqual(økt.data, tomtOmråde());
  assert.ok(Array.isArray(økt.data.rows));
  assert.equal(økt.server, TJENESTE);
  assert.equal(økt.auth.konto, konto);
  assert.equal(økt.auth.email, bruker.email);
  assert.equal(økt.auth.version, 0);
  assert.equal(økt.nøkkel('marg:v1'), 'marg:v1:' + konto);
});

test('paret konto med notater på serveren åpner dem med riktig versjon', () => {
  const data = { pages: { a: { title: 'Fra serveren' } }, rows: [] };
  const økt = startØkt({ enhet: paret({ version: 12, data }), butikk: lager() });
  assert.deepEqual(økt.data, data);
  assert.equal(økt.auth.version, 12);
});

test('lokal kopi for samme konto går foran, og versjon 0 tvinger sammenslåing med serveren', () => {
  const lokal = { pages: { a: { title: 'Kladd på enheten', t: 9 } } };
  const butikk = lager({ ['marg:v1:' + konto]: JSON.stringify(lokal) });
  const økt = startØkt({ enhet: paret({ version: 12, data: { pages: { a: { title: 'Eldre', t: 1 } } } }), butikk });
  assert.deepEqual(økt.data, lokal);
  assert.equal(økt.auth.version, 0);
});

test('en annen konto på samme enhet får ikke den første kontoens notater', () => {
  const butikk = lager({ ['marg:v1:' + konto]: JSON.stringify({ pages: { a: { title: 'Privat for første konto' } } }) });
  const annen = { id: 8, email: 'annen@example.org' };
  const økt = startØkt({ enhet: paret({ version: 0, data: null }, annen), butikk });
  assert.deepEqual(økt.data, tomtOmråde());
  assert.equal(økt.auth.konto, kontoId(TJENESTE, annen));
  assert.notEqual(økt.nøkkel('marg:v1'), 'marg:v1:' + konto);
});

test('den lagrede økten inneholder ikke tilgangen fra serveren', () => {
  const butikk = lager();
  const økt = startØkt({ enhet: { ...paret({ version: 4, data: null }), token: TOKEN }, butikk });
  const lagret = JSON.parse(butikk.getItem(AUTH));
  assert.match(lagret.token, /^studio:/);
  assert.equal(lagret.token, økt.auth.token);
  assert.equal(lagret.version, 0);
  assert.ok(!JSON.stringify(butikk.alt()).includes(TOKEN));
});

test('en lagret paret økt kan ikke brukes igjen uten ny paring', () => {
  const butikk = lager();
  startØkt({ enhet: paret({ version: 4, data: null }), butikk });
  const økt = startØkt({ enhet: {}, butikk });
  assert.deepEqual(økt, { auth: {}, server: '' });
});

test('skadet lokal kopi gir feilskjerm i stedet for et tomt arbeidsområde', () => {
  const butikk = lager({ ['marg:v1:' + konto]: JSON.stringify({ pages: [] }) });
  assert.deepEqual(startØkt({ enhet: paret({ version: 4, data: null }), butikk }), { feil: true });
});

test('demo starter uten konto, selv om enheten er paret', () => {
  const butikk = lager();
  const økt = startØkt({ enhet: paret({ version: 4, data: null }), butikk, søk: '?demo=1' });
  assert.deepEqual(økt, { demo: true, auth: {}, server: '' });
  assert.equal(butikk.getItem(AUTH), null);
});
