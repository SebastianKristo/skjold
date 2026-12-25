// Innloggingslaget (src/innlogging.mjs) mot kontrakten Skjold-OS/Studio/INNLOGGING.md, versjon 0.4.
// Testene låser funksjonene uavhengig av utseendet: de kjører laget direkte, uten skjermer, farger eller tekster.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KONTRAKT, TILSTAND, FEIL, AVBRUTT, KONTRAKTFEIL, FUNKSJONER, METODER, DOMENE, InnloggingsFeil, fraStatus, tolk, tilstand, kandidater, skjoldRetur, rensDomene, demoInngang, lagInnlogging } from '../src/innlogging.mjs';
import { FEILTEKST, feiltekst } from '../src/innloggingTekst.mjs';
import * as PLASS from '../src/innloggingPlassholder.mjs';
import { readdirSync } from 'node:fs';

const les = fil => readFileSync(new URL('../src/' + fil, import.meta.url), 'utf8');
const lagKilde = les('innlogging.mjs');
const svar = (status, data = {}) => ({ ok: status >= 200 && status < 300, status, json: async () => data });
const lagLager = (start = {}) => { const m = new Map(Object.entries(start)); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }; };
const lagØkt = () => { const kall = []; return { kall, login: async (...a) => { kall.push(['login', ...a]); }, useToken: async (...a) => { kall.push(['useToken', ...a]); }, logout: () => kall.push(['logout']) }; };
// Laget med etterlignet nettverk og app. ruter: { 'METODE sti': (data) => svar }.
function lag({ ruter = {}, lager = lagLager({ [DOMENE]: 'sky.eksempel.no' }), iAppen = true, ios = false, vindu = {}, finnSvar, delt = null, sikker = null, plattform } = {}) {
  const kall = [], lagret = [];
  const hent = async (url, valg = {}) => {
    const u = new URL(url), nøkkel = (valg.method || 'GET') + ' ' + u.pathname;
    kall.push({ url, nøkkel, data: valg.body ? JSON.parse(valg.body) : null });
    const r = ruter[u.origin + ' ' + nøkkel] || ruter[nøkkel];
    if (!r) throw new TypeError('Failed to fetch');
    return r(valg.body ? JSON.parse(valg.body) : null);
  };
  const innlogging = lagInnlogging({
    plattform, iAppen, ios, hent, lager, delt, sikker, erSkjult: () => false,
    vindu: { nyInnlogging: () => ({ state: 's'.repeat(36), verifier: 'v', challenge: 'c' }), loggInn: async (base, o) => { kall.push({ vindu: base + o.start }); return { token: 't', email: 'e' }; },
      finn: async url => { kall.push({ finn: url }); return 'svar'; }, åpne: async url => { kall.push({ åpne: url }); }, ...vindu },
    finn: { url: o => 'finn:' + JSON.stringify(o), redirect: s => s + '://finn', tolk: () => finnSvar, skjema: 'skjoldnotat' },
    server: { lagreAdresser: (l, e) => lagret.push([l, e]), velg: () => {}, erLokal: u => /192\.168\./.test(u), søk: async () => {} }
  });
  return { innlogging, kall, lagret, lager };
}
const kode = k => e => e instanceof InnloggingsFeil && e.kode === k;

test('laget følger kontrakt 0.4 og har tilstandene og feilene i punkt 7', () => {
  assert.equal(KONTRAKT, '0.4');
  assert.deepEqual(Object.values(TILSTAND), ['ingen-server', 'klar', 'venter', 'krever-engangskode', 'innlogget', 'utlogget']);
  assert.deepEqual(KONTRAKTFEIL, ['avslått', 'utløpt', 'feil-kode', 'ingen-kontakt', 'ingen-tilgang', 'for-mange-forsøk', 'ugyldig-adresse', 'ugyldig-svar', 'lagring-feilet']);
  // «Avbrutt» er ikke en feil.
  assert.ok(!Object.values(FEIL).includes(AVBRUTT));
  assert.equal(feiltekst(new InnloggingsFeil(AVBRUTT)), '');
  assert.match(les('Auth.jsx'), /if \(e\?\.kode === AVBRUTT\) return;/);
  assert.equal(tilstand({}), 'ingen-server');
  assert.equal(tilstand({ domene: 'sky.eksempel.no' }), 'klar');
  assert.equal(tilstand({ server: 'https://notat.eksempel.no', venter: true }), 'venter');
  assert.equal(tilstand({ server: 'https://notat.eksempel.no', kreverKode: true }), 'krever-engangskode');
  assert.equal(tilstand({ server: 'https://notat.eksempel.no', innlogget: true }), 'innlogget');
  assert.equal(tilstand({ server: 'https://notat.eksempel.no', harVærtInne: true }), 'utlogget');
});

test('F1–F9 og V1–V3 er kartlagt med sted og rute', () => {
  assert.deepEqual(Object.keys(FUNKSJONER), ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'V1', 'V2', 'V3']);
  for (const [id, f] of Object.entries(FUNKSJONER)) {
    assert.ok(['appen', 'systemvindu', 'mangler', 'gjelder-ikke'].includes(f.sted), id);
    assert.ok(f.navn && f.rute, id);
  }
  // Slik det er i dag. Endres stedet (del B: F1–F4 i appen), skal denne testen endres sammen med laget.
  const sted = Object.fromEntries(Object.entries(FUNKSJONER).map(([id, f]) => [id, f.sted]));
  assert.deepEqual(sted, { F1: 'systemvindu', F2: 'systemvindu', F3: 'systemvindu', F4: 'systemvindu', F5: 'appen', F6: 'systemvindu', F7: 'systemvindu',
    F8: 'appen', F9: 'appen', V1: 'appen', V2: 'gjelder-ikke', V3: 'appen' });
  assert.deepEqual(METODER, { F1: '', F2: 'passkey', F3: 'qr', F4: 'passord', F7: 'reset' });
});

test('laget har ingen farger, tekster til brukeren eller oppsett, og ingen fast Skjold-adresse', () => {
  const kode = lagKilde.replace(/\/\/.*$/gm, '').replace(/navn: '[^']*'|rute: '[^']*'|medRute\('[^']*'/g, '').replace(/`[^`]*`/g, '');
  assert.ok(!/#[0-9a-f]{3,8}\b|rgba?\(|className|<[A-Za-z]|\.css|from 'react'/i.test(kode));
  assert.ok(!/import [^;]*from '\.\/(?!paring\.mjs|innloggingPlassholder\.mjs)/.test(kode), 'laget skal bare bygge på paringen og plassholderfila');
  // Ingen setninger: strengene i laget er koder, ruter og nøkler.
  for (const [, s] of kode.matchAll(/'([^'\n]*)'/g)) assert.ok(!/[a-zæøå] [a-zæøå]+ [a-zæøå]/i.test(s), 'tekst i laget: ' + s);
  for (const fil of ['innlogging.mjs', 'innloggingApp.js', 'paring.mjs', 'Velkomst.jsx', 'Auth.jsx']) {
    const adresser = [...les(fil).replace(/\/\/.*$/gm, '').matchAll(/https?:\/\/[a-z0-9.-]+\.[a-z]{2,}/gi)].map(m => m[0]).filter(a => !/eksempel\.no$/.test(a));
    assert.deepEqual(adresser, [], fil);
  }
});

test('skjermene gjør ingen nettverkskall selv', () => {
  for (const fil of ['Auth.jsx', 'Velkomst.jsx']) {
    const k = les(fil).replace(/\/\/.*$/gm, '');
    assert.ok(!/\bfetch\(|XMLHttpRequest|CapacitorHttp|nativePromise|localStorage|loggInnINettleser|finnViaSkjold|sync\.(login|useToken)\(|\/api\//.test(k), fil);
    assert.match(k, /from '\.\/innloggingApp\.js'/);
  }
  assert.match(les('Velkomst.jsx'), /if \(!iAppen\) \{ window\.location\.assign\(mål\); return; \}/);
});

test('hver feil har sin egen melding', () => {
  for (const k of Object.values(FEIL)) assert.ok(k in FEILTEKST, 'mangler melding: ' + k);
  const tekster = KONTRAKTFEIL.map(k => feiltekst(new InnloggingsFeil(k)));
  assert.equal(new Set(tekster).size, 9);
  for (const t of tekster) assert.ok(t.length > 10);
  const alle = Object.values(FEIL).map(k => feiltekst(new InnloggingsFeil(k, { adresse: 'a', server: 's' })));
  assert.equal(new Set(alle).size, alle.length);
  assert.equal(feiltekst(new InnloggingsFeil(FEIL.SERVER, { melding: 'Feil e-post eller passord' })), 'Feil e-post eller passord');
});

test('svar fra serveren blir til kontraktens feil', () => {
  assert.equal(fraStatus(401), 'utløpt'); assert.equal(fraStatus(403), 'ingen-tilgang'); assert.equal(fraStatus(404), 'avslått');
  assert.equal(fraStatus(429), 'for-mange-forsøk'); assert.equal(fraStatus(502), 'ingen-kontakt');
  assert.equal(tolk(new TypeError('Failed to fetch')).kode, 'ingen-kontakt');
  assert.equal(tolk(Object.assign(Error('x'), { avbrutt: true })).kode, AVBRUTT);
  assert.equal(tolk(Object.assign(Error('Kunne ikke lagre'), { kode: 'lagring-feilet' })).kode, 'lagring-feilet');
  assert.equal(tolk(Object.assign(Error('Skriv koden'), { needTotp: true })).kode, 'krever-kode');
  assert.equal(tolk(Object.assign(Error('Tiden er ute'), { kode: 'utløpt' })).kode, 'utløpt');
  const e = tolk(Error('Feil e-post eller passord'));
  assert.equal(e.kode, 'server'); assert.equal(e.detalj.melding, 'Feil e-post eller passord');
});

test('F5: ett Skjold-domene, lagret slik brukeren skrev det, atskilt fra egen server', () => {
  const { innlogging, lager, lagret } = lag({ lager: lagLager() });
  assert.equal(innlogging.skjoldDomene(), '');
  assert.equal(innlogging.settSkjoldDomene('https://Eksempel.no/'), 'https://eksempel.no/mobil/Notater#connect');
  assert.equal(innlogging.skjoldDomene(), 'eksempel.no');
  assert.equal(innlogging.godkjenningsmål(), 'https://eksempel.no/mobil/Notater#connect');
  assert.deepEqual([...lager.m.entries()], [['skjold.installasjon.v1', 'eksempel.no']]);
  assert.deepEqual(lagret, [], 'Skjold-domenet skal ikke lagres som appens egen server');
  assert.throws(() => innlogging.settSkjoldDomene('ikke en adresse'), kode('ugyldig-adresse'));
  assert.throws(() => innlogging.settSkjoldDomene('http://eksempel.no'), kode('ugyldig-adresse'));
  assert.equal(rensDomene('192.168.1.20:8443'), '192.168.1.20:8443');
  assert.equal(rensDomene('a b'), '');
});

test('F5: eldre verdier fra Notater flyttes til den ene nøkkelen', () => {
  // Den felles nøkkelen går foran.
  const begge = lag({ lager: lagLager({ 'skjold.velkomst.domene': 'sky.eksempel.no', 'skjold.installasjon.v1': 'eksempel.no' }) });
  assert.equal(begge.innlogging.skjoldDomene(), 'eksempel.no');
  assert.deepEqual([...begge.lager.m.entries()], [['skjold.installasjon.v1', 'eksempel.no']]);
  const bare = lag({ lager: lagLager({ 'skjold.velkomst.domene': 'sky.eksempel.no' }) });
  assert.equal(bare.innlogging.skjoldDomene(), 'sky.eksempel.no');
  assert.deepEqual([...bare.lager.m.entries()], [['skjold.installasjon.v1', 'sky.eksempel.no']]);
  assert.equal(lag({ lager: lagLager({ 'skjold.installasjon.v2': 'x.eksempel.no' }) }).innlogging.skjoldDomene(), 'x.eksempel.no');
});

test('F5: domenet skrives én gang – det delte lageret leses først, og F5 skriver dit', async () => {
  const skrevet = [];
  const ny = lag({ lager: lagLager(), delt: { les: async () => 'eksempel.no', skriv: async () => {} } });
  assert.equal(await ny.innlogging.hentDeltDomene(), 'eksempel.no');
  assert.equal(ny.innlogging.skjoldDomene(), 'eksempel.no');
  // Uten delt lager, eller når det feiler: ingen domene, og appen viser feltet.
  assert.equal(await lag({ lager: lagLager() }).innlogging.hentDeltDomene(), '');
  assert.equal(await lag({ lager: lagLager(), delt: { les: async () => { throw Error('mangler'); }, skriv: async () => {} } }).innlogging.hentDeltDomene(), '');
  // Eget lager går foran det delte, og F5 skriver begge steder.
  const egen = lag({ delt: { les: async () => 'annen.eksempel.no', skriv: async d => { skrevet.push(d); } } });
  assert.equal(await egen.innlogging.hentDeltDomene(), 'sky.eksempel.no');
  egen.innlogging.settSkjoldDomene('ny.eksempel.no');
  assert.deepEqual(skrevet, ['ny.eksempel.no']);
  // Bare domenet deles: det delte lageret får aldri noe annet.
  assert.ok(!/delt\??\.skriv\((?!d\))/.test(lagKilde));
});

test('PLASSHOLDER: adresser, port og Skjold-ruter står i én fil, og ingen andre steder', () => {
  const plass = les('innloggingPlassholder.mjs');
  assert.match(plass, /^\/\/ PLASSHOLDER/);
  assert.ok(plass.match(/PLASSHOLDER/g).length >= 6);
  // Slik appen gjør i dag.
  assert.equal(PLASS.osAdresse('eksempel.no'), 'https://eksempel.no');
  assert.equal(PLASS.cloudAdresse('eksempel.no'), 'https://hjem.eksempel.no');
  assert.equal(PLASS.cloudAdresse('hjem.eksempel.no'), 'https://hjem.eksempel.no');
  assert.equal(PLASS.tjenesteAdresse('https://eksempel.no'), 'https://eksempel.no:18181');
  assert.equal(PLASS.TJENESTENAVN, 'notat');
  assert.deepEqual({ ...PLASS.OS }, { parStart: '/api/pair-start', parKrav: '/api/pair-claim', godkjenning: '/mobil/Notater', økt: '/session/notat', tillit: '/api/trust', utsteder: '/skjold-ca.crt' });
  assert.equal(PLASS.SKJOLD.F9, '/session/notat');
  for (const id of ['F2', 'F3', 'F4', 'F7']) assert.equal(PLASS.SKJOLD[id], '/api/auth/skjold/start', id);
  assert.equal(PLASS.CLOUD.F6, '/inn?soknad=1');
  // Ingen annen fil i appen har adresseregler, porter eller Skjold-ruter. De genererte filene brukes ikke av appen.
  const utenom = new Set(['innloggingPlassholder.mjs', 'studio-entry.js', 'skjold-appvelger.js']);
  const forbudt = /18181|hjem\.|pair-(start|claim)|\/session\/|\/mobil\/|auth\/skjold\/|soknad=1|\/finn-tjeneste|studio\/logout|api\/trust|skjold-ca/;
  for (const fil of readdirSync(new URL('../src/', import.meta.url)).filter(f => /\.(mjs|js|jsx)$/.test(f) && !utenom.has(f))) {
    const treff = les(fil).split('\n').map(l => l.replace(/\/\/.*$/, '')).filter(l => forbudt.test(l));
    assert.deepEqual(treff, [], fil);
  }
  // En tom rute gir «mangler» i tabellen.
  assert.match(lagKilde, /sted: rute \? sted : 'mangler'/);
});

test('alle Skjold-adressene regnes ut fra det ene domenet', async () => {
  const { innlogging, kall } = lag({ lager: lagLager({ [DOMENE]: 'eksempel.no' }), finnSvar: { type: 'avbrutt' } });
  await innlogging.beOmKonto();
  assert.deepEqual(kall.pop(), { åpne: 'https://hjem.eksempel.no/inn?soknad=1' });
  await innlogging.finnMedSkjold('qr', lagØkt()).catch(() => {});
  assert.match(kall.pop().finn, /"cloud":"https:\/\/hjem\.eksempel\.no"/);
  assert.equal(innlogging.godkjenningsmål(), 'https://eksempel.no/mobil/Notater#connect');
});

test('innstillingene: «Koble til Skjold-konto» går gjennom laget', async () => {
  const sendt = [];
  const { innlogging, kall } = lag({ vindu: { loggInn: async (base, o) => { kall.push({ base, ...o }); return { linked: true }; } } });
  const api = async (sti, valg) => { sendt.push([sti, JSON.parse(valg.body)]); return { state: 'st', start: '/start' }; };
  assert.equal(await innlogging.kobleTilSkjold('https://notat.eksempel.no', api), true);
  assert.deepEqual(sendt, [['/api/auth/skjold/link', { challenge: 'c' }]]);
  assert.deepEqual(kall[0], { base: 'https://notat.eksempel.no', start: '/start', state: 'st', verifier: 'v' });
  assert.ok(!/loggInnINettleser|nyInnlogging/.test(les('SettingsMore.jsx')));
});

test('rekkefølgen: domenefeltet først, så innloggingsvalgene, og feltet vises ikke på nytt', () => {
  const v = les('Velkomst.jsx'), a = les('Auth.jsx');
  assert.match(v, /await innlogging\.hentDeltDomene\(\)[\s\S]*await innlogging\.gjenoppta\(\)/);
  assert.match(v, /const andre = \(\) => \{ if \(!innlogging\.skjoldDomene\(\)\) \{ settFeil\(''\); settSteg\('sky'\); return; \}/);
  assert.match(v, /if \(iAppen && innlogging\.skjoldDomene\(\)\) koble\(innlogging\.skjoldDomene\(\), 'velkomst'\); else settSteg\('sky'\)/);
  assert.match(a, /const utenDomene = native && !base && skjerm === 'valg' && !innlogging\.skjoldDomene\(\);/);
  assert.match(a, /if \(e\?\.kode === FEIL\.MANGLER_DOMENE\) \{ inngang\.åpneSky\?\.\(\); return; \}/);
  // F5 er eneste sted å bytte domene: ingen meny og ingen systemdialog.
  for (const fil of ['DemoMeny.jsx', 'Auth.jsx', 'Velkomst.jsx', 'Onboarding.jsx', 'innloggingApp.js'])
    assert.ok(!/Endre Skjold-domene|window\.prompt|hentCloud|'velg'/.test(les(fil).replace(/\/\/.*$/gm, '')), fil);
});

const NATIV = svarPå => ({ isNativePlatform: () => true, nativePromise: async (tillegg, metode, valg) => svarPå(tillegg, metode, valg) });
const MÅL = 'https://sky.eksempel.no/mobil/Notater#connect';

test('F1 i appen: statuskodene fra Skjold OS blir til kontraktens feil', async () => {
  const start = status => lag({ plattform: NATIV(() => ({ status, data: {} })) }).innlogging.par(MÅL, async () => true, {});
  for (const [status, ventet] of [[400, 'ingen-tilgang'], [403, 'ingen-tilgang'], [429, 'for-mange-forsøk'], [500, 'ingen-kontakt']])
    await assert.rejects(start(status), kode(ventet), 'pair-start ' + status);
  const gyldig = { ref: 'a'.repeat(32), proof: 'b'.repeat(64), code: '123456' };
  const claim = status => lag({ plattform: NATIV((t, m, v) => t === 'Browser' ? {} : /pair-start$/.test(v.url) ? { status: 200, data: gyldig } : { status, data: {} }) })
    .innlogging.par(MÅL, async () => true, {});
  for (const [status, ventet] of [[404, 'avslått'], [401, 'utløpt']]) await assert.rejects(claim(status), kode(ventet), 'pair-claim ' + status);
  await assert.rejects(lag({ plattform: NATIV(() => ({ status: 200, data: { ref: 'x' } })) }).innlogging.par(MÅL, async () => true, {}), kode('ugyldig-svar'));
  await assert.rejects(lag({ plattform: NATIV(() => { throw Error('offline'); }) }).innlogging.par(MÅL, async () => true, {}), kode('ingen-kontakt'));
  // pair-start sender tjenestenavnet, ikke en nøkkel.
  const sendt = [];
  await lag({ plattform: NATIV((t, m, v) => { sendt.push(v); return { status: 429, data: {} }; }) }).innlogging.par(MÅL, async () => true, {}).catch(() => {});
  assert.deepEqual(sendt[0].data, { app: 'notat' });
  assert.equal(sendt[0].url, 'https://sky.eksempel.no/api/pair-start');
});

// En hel paring med sikkert lager, så utlogging (F9) og «Velkommen tilbake» (F8).
const TOKEN = 'skm_' + 'c'.repeat(64), TJENESTE = 'https://sky.eksempel.no:18181';
function paret() {
  const sky = [], hemmelig = new Map();
  const sikker = { les: async () => hemmelig.get('v') || '', skriv: async v => { hemmelig.set('v', v); }, slett: async () => { hemmelig.delete('v'); } };
  const gyldig = { ref: 'a'.repeat(32), proof: 'b'.repeat(64), code: '123456' };
  const plattform = NATIV((t, m, v) => {
    if (t === 'Browser') return {};
    sky.push(v);
    if (/pair-start$/.test(v.url)) return { status: 200, data: gyldig };
    if (/pair-claim$/.test(v.url)) return { status: 200, data: { app: 'notat', token: TOKEN } };
    return { status: 200, data: {} };
  });
  const ruter = { 'GET /api/me': () => svar(200, { id: 1, email: 'e' }), 'GET /api/workspace': () => svar(200, { version: 3, data: null }), 'POST /studio/logout': () => svar(200) };
  return { sky, hemmelig, sikker, plattform, ruter };
}

test('tilgangen fra paringen ligger i det sikre lageret, ikke i vanlige innstillinger', async () => {
  const p = paret(), l = lag({ plattform: p.plattform, ruter: p.ruter, sikker: p.sikker, lager: lagLager({ [DOMENE]: 'sky.eksempel.no' }) });
  // Uten ventetid i testen: paringen venter 1,7 sekund mellom hvert forsøk.
  assert.equal(await l.innlogging.par(MÅL, async () => true, {}), true);
  assert.deepEqual(JSON.parse(p.hemmelig.get('v')), { sky: 'https://sky.eksempel.no', server: TJENESTE, token: TOKEN });
  for (const [, v] of l.lager.m) assert.ok(!v.includes('skm_'), 'tilgangen skal ikke ligge i vanlige innstillinger');
  assert.equal(l.innlogging.enhet.server, TJENESTE);

  // F9: DELETE /session/notat på Skjold-domenet med tilgangen, pluss tjenesten. Slettes lokalt uansett svar.
  p.sky.length = 0;
  l.innlogging.enhet.logout();
  await new Promise(f => setTimeout(f, 5));
  assert.deepEqual(p.sky.map(v => [v.method, v.url, v.headers.Authorization]), [['DELETE', 'https://sky.eksempel.no/session/notat', 'Bearer ' + TOKEN]]);
  assert.ok(l.kall.some(k => k.url === TJENESTE + '/studio/logout'));
  assert.equal(p.hemmelig.size, 0);
  assert.equal(l.innlogging.enhet.server, undefined);
});

test('F9 sletter lokalt også når serverne ikke svarer', async () => {
  const p = paret(), l = lag({ plattform: p.plattform, ruter: p.ruter, sikker: p.sikker });
  await l.innlogging.par(MÅL, async () => true, {});
  p.plattform.nativePromise = async () => { throw Error('offline'); };
  delete p.ruter['POST /studio/logout'];
  l.innlogging.enhet.logout();
  await new Promise(f => setTimeout(f, 5));
  assert.equal(p.hemmelig.size, 0);
  assert.equal(l.innlogging.enhet.server, undefined);
});

test('F8: paret enhet kommer rett inn når Skjold OS sier at tilgangen gjelder', async () => {
  const p = paret();
  p.hemmelig.set('v', JSON.stringify({ sky: 'https://sky.eksempel.no', server: TJENESTE, token: TOKEN }));
  const l = lag({ plattform: p.plattform, ruter: p.ruter, sikker: p.sikker });
  assert.equal(await l.innlogging.gjenoppta(), true);
  assert.deepEqual(p.sky.map(v => [v.method, v.url]), [['GET', 'https://sky.eksempel.no/session/notat']]);
  assert.equal(l.innlogging.enhet.user.email, 'e');
  // Trukket tilbake (401): tilgangen slettes, og brukeren må logge inn.
  const q = paret();
  q.hemmelig.set('v', JSON.stringify({ sky: 'https://sky.eksempel.no', server: TJENESTE, token: TOKEN }));
  q.plattform.nativePromise = async () => ({ status: 401, data: {} });
  assert.equal(await lag({ plattform: q.plattform, ruter: q.ruter, sikker: q.sikker }).innlogging.gjenoppta(), false);
  assert.equal(q.hemmelig.size, 0);
  // Uten nett beholdes tilgangen. Uten sikkert lager skjer ingenting.
  const r = paret();
  r.hemmelig.set('v', JSON.stringify({ sky: 'https://sky.eksempel.no', server: TJENESTE, token: TOKEN }));
  r.plattform.nativePromise = async () => { throw Error('offline'); };
  assert.equal(await lag({ plattform: r.plattform, sikker: r.sikker }).innlogging.gjenoppta(), false);
  assert.equal(r.hemmelig.size, 1);
  assert.equal(await lag().innlogging.gjenoppta(), false);
  // Ugyldig innhold i lageret brukes ikke.
  const s = paret(); s.hemmelig.set('v', JSON.stringify({ sky: 'http://sky.eksempel.no', server: TJENESTE, token: TOKEN }));
  assert.equal(await lag({ plattform: s.plattform, sikker: s.sikker }).innlogging.gjenoppta(), false);
});

test('V3: demo bare på første skjerm på iPhone og iPad, ikke på Android', () => {
  assert.equal(demoInngang('ios'), 'første-skjerm'); assert.equal(demoInngang('android'), 'ingen');
  assert.equal(demoInngang('web'), 'som-før'); assert.equal(demoInngang('mac'), 'som-før');
  const v = les('Velkomst.jsx');
  assert.match(v, /demoSted\(\) === 'første-skjerm' && <button type="button" className="vel__demolenke" onClick=\{åpneDemo\}>Prøv demo</);
  assert.equal(v.match(/Prøv demo</g).length, 2);   // lenken på iPhone og iPad, og knappen som står igjen på nett
  assert.ok(v.indexOf('vel__demolenke') > v.indexOf('vel__dra'), 'lenken skal stå nederst');
  assert.match(les('Onboarding.jsx'), /<DemoMeny demo=\{!harVelkomst && demoSted\(\) === 'som-før'\} \/>/);
  assert.ok(!/Prøv demo/.test(les('Auth.jsx')));
  // Demoen er isolert og har en tydelig vei ut.
  const app = les('App.jsx');
  assert.match(app, /get\('demo'\) === '1'\) return \{ demo:true, auth:\{\}, server:'' \}/);
  assert.match(app, />Avslutt demo</);
});

test('F1–F4 og F7 går mot Skjold-ruten på serveren, med riktig metode', async () => {
  for (const [id, metode] of Object.entries(METODER)) {
    const { innlogging, kall } = lag(), økt = lagØkt();
    await innlogging.loggInnMedSkjold('https://notat.eksempel.no', metode, økt);
    assert.match(kall[0].vindu, new RegExp('^https://notat\\.eksempel\\.no/api/auth/skjold/start\\?state=s+&challenge=c&metode=' + metode + '$'), id);
    assert.deepEqual(økt.kall, [['useToken', 't', 'e', 'https://notat.eksempel.no']]);
  }
  // iPhone og iPad: passnøkkel når ingen metode er valgt.
  const { innlogging, kall } = lag({ ios: true });
  await innlogging.loggInnMedSkjold('https://notat.eksempel.no', '', lagØkt());
  assert.match(kall[0].vindu, /metode=passkey$/);
  const avbrutt = lag({ vindu: { loggInn: async () => { throw Object.assign(Error('Avbrutt'), { avbrutt: true }); } } });
  await assert.rejects(avbrutt.innlogging.loggInnMedSkjold('https://notat.eksempel.no', 'qr', lagØkt()), kode('avbrutt'));
});

test('Skjold uten serveradresse: finner serveren på kontoen, og melder hver feil for seg', async () => {
  const ruter = { 'GET /api/health': () => svar(200) };
  const ok = lag({ ruter, finnSvar: { type: 'server', server: 'https://notat.eksempel.no', navn: 'Notat' } }), økt = lagØkt();
  const funnet = await ok.innlogging.finnMedSkjold('qr', økt);
  assert.equal(funnet.server, 'https://notat.eksempel.no');
  assert.deepEqual(ok.lagret, [['', 'https://notat.eksempel.no']]);
  assert.match(ok.kall[0].finn, /"cloud":"https:\/\/hjem\.sky\.eksempel\.no".*"metode":"qr"/);
  await funnet.loggInn();
  assert.equal(økt.kall[0][0], 'useToken');
  await assert.rejects(lag({ finnSvar: { type: 'ingen' } }).innlogging.finnMedSkjold('', lagØkt()), kode('ingen-på-kontoen'));
  await assert.rejects(lag({ finnSvar: { type: 'avbrutt' } }).innlogging.finnMedSkjold('', lagØkt()), kode('avbrutt'));
  await assert.rejects(lag({ finnSvar: { type: 'feil', melding: 'x' } }).innlogging.finnMedSkjold('', lagØkt()), kode('server'));
  await assert.rejects(lag({ finnSvar: { type: 'server', server: 'https://notat.eksempel.no' } }).innlogging.finnMedSkjold('', lagØkt()), kode('serveren-svarer-ikke'));
});

test('retur fra Skjold Cloud på nett: engangskoden byttes mot økten', async () => {
  assert.equal(skjoldRetur('?a=1'), null);
  assert.deepEqual(skjoldRetur('?skjold_innlogging=' + 'a'.repeat(20) + '&skjold_kode=k&x=1'), { state: 'a'.repeat(20), kode: 'k', rest: 'x=1' });
  assert.equal(skjoldRetur('?skjold_innlogging=kort&skjold_kode=k').state, '');
  assert.equal(skjoldRetur('?skjold_innlogging_feil=1').state, '');
  const { innlogging, kall } = lag({ ruter: { 'POST /api/sso/token': () => svar(200, { token: 't', email: 'e' }) } }), økt = lagØkt();
  await innlogging.byttSkjoldKode('https://notat.eksempel.no', 'st', 'k', økt);
  assert.deepEqual(kall[0].data, { state: 'st', kode: 'k' });
  assert.deepEqual(økt.kall, [['useToken', 't', 'e', 'https://notat.eksempel.no']]);
  await assert.rejects(lag({ ruter: { 'POST /api/sso/token': () => svar(400, {}) } }).innlogging.byttSkjoldKode('https://notat.eksempel.no', 'st', 'k', lagØkt()), kode('utløpt'));
});

test('F6: søknad om konto åpnes hos Skjold Cloud for domenet', async () => {
  const { innlogging, kall } = lag();
  await innlogging.beOmKonto();
  assert.deepEqual(kall, [{ åpne: 'https://hjem.sky.eksempel.no/inn?soknad=1' }]);
  // Uten domene: laget ber om domenet, og skjermen åpner domenefeltet.
  await assert.rejects(lag({ lager: lagLager() }).innlogging.beOmKonto(), kode('mangler-domene'));
  await assert.rejects(lag({ lager: lagLager() }).innlogging.finnMedSkjold('', lagØkt()), kode('mangler-domene'));
});

test('V1: egen server finnes på lokal og ekstern adresse, med egne feil', async () => {
  assert.deepEqual(kandidater('notat.eksempel.no', 'auto', ''), ['https://notat.eksempel.no', 'http://notat.eksempel.no', 'http://notat.eksempel.no:8081']);
  assert.deepEqual(kandidater('192.168.1.20:8081', 'http', ''), ['http://192.168.1.20:8081']);
  assert.deepEqual(kandidater('', 'auto', ''), []);
  const { innlogging, lagret, kall } = lag({ ruter: { 'http://192.168.1.20:8081 GET /api/health': () => svar(200) } });
  const v = await innlogging.kobleTilEgenServer({ lokal: '192.168.1.20', ekstern: 'notat.eksempel.no', protokoll: 'auto', port: '' });
  assert.deepEqual(v, { server: 'http://192.168.1.20:8081', lokalUrl: 'http://192.168.1.20:8081', eksternUrl: 'https://notat.eksempel.no' });
  assert.deepEqual(lagret, [['http://192.168.1.20:8081', 'https://notat.eksempel.no']]);
  assert.ok(kall.every(k => k.nøkkel === 'GET /api/health'));
  const tom = lag().innlogging;
  await assert.rejects(tom.kobleTilEgenServer({ lokal: '', ekstern: ' ', protokoll: 'auto', port: '' }), kode('mangler-adresse'));
  await assert.rejects(tom.kobleTilEgenServer({ lokal: 'a', ekstern: '', protokoll: 'auto', port: '80a' }), kode('ugyldig-port'));
  await assert.rejects(tom.kobleTilEgenServer({ lokal: '192.168.1.20', ekstern: '', protokoll: 'auto', port: '' }), e => kode('fant-ikke-server')(e) && e.detalj.adresse === 'https://192.168.1.20');
  // HTTP bare på lokalnettet: en ekstern adresse prøves aldri uten HTTPS.
  const ute = lag({ ruter: { 'http://notat.eksempel.no GET /api/health': () => svar(200) } });
  await assert.rejects(ute.innlogging.kobleTilEgenServer({ lokal: '', ekstern: 'notat.eksempel.no', protokoll: 'auto', port: '' }), kode('fant-ikke-server'));
  assert.ok(ute.kall.every(k => k.url.startsWith('https://')));
  await assert.rejects(ute.innlogging.kobleTilEgenServer({ lokal: '', ekstern: 'notat.eksempel.no', protokoll: 'http', port: '' }), kode('http-bare-lokalt'));
});

test('V1: oppsett, e-post og passord, engangskode, administrator og annen SSO', async () => {
  const ruter = { 'GET /api/setup': () => svar(200, { signup: true }), 'GET /api/sso/config': () => svar(200, { enabled: true, name: 'X' }) };
  assert.deepEqual(await lag({ ruter }).innlogging.hentOppsett('https://notat.eksempel.no'), { info: { signup: true }, sso: { enabled: true, name: 'X' } });
  assert.deepEqual((await lag({ ruter: { 'GET /api/setup': () => svar(404) } }).innlogging.hentOppsett('https://notat.eksempel.no')).info, { old: true });
  await assert.rejects(lag({ ruter: { 'GET /api/setup': () => svar(503) } }).innlogging.hentOppsett('https://notat.eksempel.no'), kode('ingen-kontakt'));
  await assert.rejects(lag().innlogging.hentOppsett('https://notat.eksempel.no'), kode('ingen-kontakt'));

  const { innlogging } = lag(), økt = lagØkt();
  await assert.rejects(innlogging.loggInn(økt, { email: ' ', password: 'p' }), kode('mangler-epost'));
  await assert.rejects(innlogging.loggInn(økt, { email: 'a', password: '' }), kode('mangler-passord'));
  await innlogging.loggInn(økt, { email: ' a ', password: 'p', code: '123456' }, true);
  assert.deepEqual(økt.kall, [['login', 'a', 'p', true, '123456']]);
  const totp = { ...lagØkt(), login: async () => { throw Object.assign(Error('Skriv inn koden'), { needTotp: true }); } };
  await assert.rejects(innlogging.loggInn(totp, { email: 'a', password: 'p' }), kode('krever-kode'));
  const avvist = { ...lagØkt(), login: async () => { throw Error('Feil e-post eller passord'); } };
  await assert.rejects(innlogging.loggInn(avvist, { email: 'a', password: 'p' }), e => kode('server')(e) && e.detalj.melding === 'Feil e-post eller passord');

  const admin = lag({ ruter: { 'POST /api/setup/admin': d => svar(200, { token: 't', email: d.email }) } }), aØkt = lagØkt();
  await admin.innlogging.lagAdministrator('https://notat.eksempel.no', { name: 'N', email: 'a', password: 'p', code: 'skal ikke sendes' }, aØkt);
  assert.deepEqual(admin.kall[0].data, { name: 'N', email: 'a', password: 'p' });
  assert.deepEqual(aØkt.kall, [['useToken', 't', 'a', 'https://notat.eksempel.no']]);
  await assert.rejects(admin.innlogging.lagAdministrator('https://notat.eksempel.no', { email: '', password: '' }, aØkt), kode('mangler-felt'));
  await assert.rejects(lag({ ruter: { 'POST /api/setup/admin': () => svar(403, {}) } }).innlogging.lagAdministrator('https://notat.eksempel.no', { email: 'a', password: 'p' }, lagØkt()), kode('ingen-tilgang'));

  const sso = lag();
  await sso.innlogging.loggInnMedSso('https://notat.eksempel.no', lagØkt());
  assert.match(sso.kall[0].vindu, /^https:\/\/notat\.eksempel\.no\/api\/sso\/start\?/);
});

test('passord sendes bare til serveren brukeren er koblet til, og F9 går gjennom økten', async () => {
  const { innlogging, kall } = lag({ ruter: { 'POST /api/setup/admin': () => svar(200, { token: 't' }) } });
  await innlogging.lagAdministrator('https://notat.eksempel.no', { email: 'a', password: 'p' }, lagØkt());
  assert.ok(kall.every(k => k.url.startsWith('https://notat.eksempel.no/')));
  const økt = lagØkt(); innlogging.loggUt(økt);
  assert.deepEqual(økt.kall, [['logout']]);
  assert.ok(!/console\./.test(lagKilde + les('paring.mjs') + les('innloggingApp.js')), 'laget skal ikke logge noe');
});
