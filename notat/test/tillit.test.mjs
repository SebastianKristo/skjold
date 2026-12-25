// Sertifikatlåsing (SKJOLD-SERTIFIKAT-13): kjennemerket til installasjonens sertifikatutsteder.
// Testene kjører utregningen og paringen direkte, uten skjermer og uten nett.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { kjennemerke, kort, pinFra, erPin, sammeUtsteder, derFraSertifikat } from '../src/tillit.mjs';
import { erLokalAdresse, OS } from '../src/innloggingPlassholder.mjs';
import { lagParing } from '../src/paring.mjs';
import { FEIL } from '../src/innlogging.mjs';
import { feiltekst } from '../src/innloggingTekst.mjs';

const les = fil => readFileSync(new URL('../src/' + fil, import.meta.url), 'utf8');
// Et sertifikat til testene: bare formen teller (DER starter med 0x30). Innholdet er tilfeldig, ikke en ekte nøkkel.
const DER = Uint8Array.from([0x30, 0x82, 0x01, 0x0a, ...Array.from({ length: 266 }, (_, i) => (i * 37 + 11) % 256)]);
const ANNEN = Uint8Array.from([0x30, 0x82, 0x01, 0x0a, ...Array.from({ length: 266 }, (_, i) => (i * 53 + 7) % 256)]);
const sha = b => 'sha256:' + createHash('sha256').update(b).digest('hex');
const PIN = sha(DER), ANNEN_PIN = sha(ANNEN);
const b64 = b => Buffer.from(b).toString('base64');
const PEM = new TextEncoder().encode('-----BEGIN CERTIFICATE-----\n' + b64(DER).match(/.{1,64}/g).join('\n') + '\n-----END CERTIFICATE-----\n');

test('kjennemerket er SHA-256 over utstedersertifikatet i DER-form', async () => {
  assert.equal(await kjennemerke(DER), PIN);
  assert.match(PIN, /^sha256:[0-9a-f]{64}$/);
  // Samme sertifikat som PEM gir samme kjennemerke.
  assert.deepEqual([...derFraSertifikat(PEM)], [...DER]);
  assert.equal(await kjennemerke(PEM), PIN);
  assert.notEqual(await kjennemerke(ANNEN), PIN);
  await assert.rejects(kjennemerke(new TextEncoder().encode('<html>ikke et sertifikat</html>' + ' '.repeat(80))));
  await assert.rejects(kjennemerke(new Uint8Array(0)));
});

test('de første 20 tegnene vises i grupper på fire', () => {
  const k = kort(PIN);
  assert.match(k, /^[0-9A-F]{4}( [0-9A-F]{4}){4}$/);
  assert.equal(k.replace(/ /g, ''), PIN.slice(7, 27).toUpperCase());
  assert.equal(kort('sha256:' + 'ab12'.repeat(16)), 'AB12 AB12 AB12 AB12 AB12');
  // Uten gyldig kjennemerke vises ingenting.
  for (const tom of ['', null, undefined, 'sha256:abc', 'md5:' + 'a'.repeat(64)]) assert.equal(kort(tom), '');
});

test('lik og ulik utsteder, og null fra serveren', () => {
  assert.equal(pinFra({ pin: PIN, short: 'x', issuer: '/skjold-ca.crt' }), PIN);
  assert.equal(pinFra({ pin: PIN.toUpperCase().replace('SHA256', 'sha256') }), PIN);
  for (const tom of [null, undefined, {}, { pin: 'sha256:kort' }, { pin: 42 }]) assert.equal(pinFra(tom), '');
  assert.equal(sammeUtsteder(PIN, PIN), true);
  assert.equal(sammeUtsteder(PIN, ANNEN_PIN), false);
  assert.equal(sammeUtsteder('', ''), false);
  assert.equal(sammeUtsteder(PIN, ''), false);
  assert.ok(erPin(PIN) && !erPin('sha256:'));
});

test('bare lokale adresser låses – et eget domene får vanlig sertifikatkontroll', () => {
  for (const lokal of ['https://192.168.1.20', 'https://192.168.1.20:8443', 'https://10.0.0.5', 'https://172.16.4.2', 'https://skjold.local', 'https://skjold.local:8443'])
    assert.equal(erLokalAdresse(lokal), true, lokal);
  for (const ute of ['https://sky.eksempel.no', 'https://eksempel.no:8443', 'https://172.32.0.1', 'https://192.169.1.1', 'https://skjold.local.eksempel.no', 'https://annen.local', 'ikke en adresse'])
    assert.equal(erLokalAdresse(ute), false, ute);
  assert.equal(OS.tillit, '/api/trust'); assert.equal(OS.utsteder, '/skjold-ca.crt');
});

// Paringen med etterlignet Skjold OS. utsteder: sertifikatet serveren leverer. trust: feltet i svarene.
const TOKEN = 'skm_' + 'c'.repeat(64);
function oppsett({ sky = 'https://192.168.1.20', trust = { pin: PIN, short: kort(PIN), issuer: '/skjold-ca.crt' }, kravTrust = trust, utsteder = DER, tillit = { status: 200, data: trust }, lagret } = {}) {
  const sendt = [], hemmelig = new Map(lagret ? [['v', JSON.stringify(lagret)]] : []);
  const plattform = { nativePromise: async (t, m, v) => {
    if (t === 'Browser') return {};
    sendt.push({ metode: v.method, url: v.url, hode: v.headers || {} });
    if (v.url.endsWith('/api/pair-start')) return { status: 200, data: { ref: 'a'.repeat(32), proof: 'b'.repeat(64), code: '123456', trust } };
    if (v.url.endsWith('/api/pair-claim')) return { status: 200, data: { app: 'notat', token: TOKEN, trust: kravTrust } };
    if (v.url.endsWith('/skjold-ca.crt')) return utsteder ? { status: 200, data: b64(utsteder) } : { status: 404, data: '' };
    if (v.url.endsWith('/api/trust')) return tillit;
    return { status: 200, data: {} };
  } };
  const hent = async url => ({ ok: true, status: 200, json: async () => url.endsWith('/api/me') ? { id: 1, email: 'e' } : { version: 1, data: null } });
  const lager = { getItem: () => null, setItem() {}, removeItem() {} };
  const sikker = { les: async () => hemmelig.get('v') || '', skriv: async v => { hemmelig.set('v', v); }, slett: async () => { hemmelig.delete('v'); } };
  const vist = [];
  const paring = lagParing({ plattform, hent, lager, sikker, vent: async () => {} });
  const par = () => paring.par(sky + '/mobil/Notater#connect', async k => { vist.push(k); return true; }, {});
  return { paring, par, sendt, vist, hemmelig, sky };
}
const feilkode = k => e => e.kode === k;

test('lokal adresse: appen regner ut kjennemerket selv, viser det med koden og lagrer det med tilgangen', async () => {
  const o = oppsett();
  assert.equal(await o.par(), true);
  assert.deepEqual(o.vist, [{ kode: '123456', vert: '192.168.1.20', kjennemerke: kort(PIN) }]);
  assert.ok(o.sendt.some(k => k.url === 'https://192.168.1.20/skjold-ca.crt'));
  assert.deepEqual(JSON.parse(o.hemmelig.get('v')), { sky: 'https://192.168.1.20', server: 'https://192.168.1.20:18181', token: TOKEN, pin: PIN });
  // Samme som PEM.
  const pem = oppsett({ utsteder: PEM });
  await pem.par();
  assert.equal(pem.vist[0].kjennemerke, kort(PIN));
});

test('sier serveren ett kjennemerke og sertifikatet et annet, stopper paringen før koden vises', async () => {
  const o = oppsett({ utsteder: ANNEN });
  await assert.rejects(o.par(), feilkode('utsteder-stemmer-ikke'));
  assert.deepEqual(o.vist, []);
  assert.ok(!o.sendt.some(k => k.url.endsWith('/api/pair-claim')));
  assert.equal(o.hemmelig.size, 0);
});

test('bytter utstederen mellom koden og godkjenningen, brukes ikke tilgangen', async () => {
  const o = oppsett({ kravTrust: { pin: ANNEN_PIN, short: kort(ANNEN_PIN) } });
  await assert.rejects(o.par(), feilkode('utsteder-stemmer-ikke'));
  assert.equal(o.hemmelig.size, 0);
  assert.equal(o.paring.enhet.server, undefined);
  const uten = oppsett({ kravTrust: null });
  await assert.rejects(uten.par(), feilkode('utsteder-stemmer-ikke'));
});

test('trust lik null: ingen låsing, ikke noe tomt kjennemerke, og appen virker som før', async () => {
  const o = oppsett({ trust: null });
  assert.equal(await o.par(), true);
  assert.equal(o.vist[0].kjennemerke, '');
  assert.ok(!o.sendt.some(k => k.url.endsWith('/skjold-ca.crt')));
  assert.deepEqual(JSON.parse(o.hemmelig.get('v')), { sky: 'https://192.168.1.20', server: 'https://192.168.1.20:18181', token: TOKEN });
  assert.match(les('Velkomst.jsx'), /\{kode\.kjennemerke && <p className="onb__hint onb-kjennemerke">Serverens kjennemerke: <span>\{kode\.kjennemerke\}<\/span><\/p>\}/);
});

test('offentlig adresse låses ikke, selv om serveren oppgir et kjennemerke', async () => {
  const o = oppsett({ sky: 'https://sky.eksempel.no' });
  assert.equal(await o.par(), true);
  assert.equal(o.vist[0].kjennemerke, '');
  assert.ok(!o.sendt.some(k => k.url.endsWith('/skjold-ca.crt')));
  assert.equal(JSON.parse(o.hemmelig.get('v')).pin, undefined);
});

test('senere: stemmer ikke utstederen, stopper appen og sender ingenting', async () => {
  const lagret = { sky: 'https://192.168.1.20', server: 'https://192.168.1.20:18181', token: TOKEN, pin: PIN };
  // Lik utsteder: «Velkommen tilbake».
  const lik = oppsett({ lagret });
  assert.equal(await lik.paring.gjenoppta(), true);
  assert.equal(lik.paring.stoppet(), '');
  // Ulik utsteder, eller serveren har ikke lenger egen utsteder: stopp.
  for (const tillit of [{ status: 200, data: { pin: ANNEN_PIN } }, { status: 404, data: {} }, { status: 200, data: null }]) {
    const o = oppsett({ lagret, tillit });
    assert.equal(await o.paring.gjenoppta(), false);
    assert.equal(o.paring.stoppet(), 'utsteder-stemmer-ikke');
    assert.ok(o.sendt.every(k => !k.hode.Authorization), 'tilgangen skal ikke sendes');
    assert.deepEqual(o.sendt.map(k => k.url), ['https://192.168.1.20/api/trust']);
    assert.equal(o.paring.enhet.server, undefined);
    assert.equal(o.hemmelig.size, 1, 'tilgangen slettes ikke i stillhet');
  }
  // Et lagret kjennemerke på en adresse som ikke er lokal, er ikke til å stole på.
  const flyttet = oppsett({ lagret: { ...lagret, sky: 'https://sky.eksempel.no', server: 'https://sky.eksempel.no:18181' } });
  assert.equal(await flyttet.paring.gjenoppta(), false);
  assert.equal(flyttet.paring.stoppet(), 'utsteder-stemmer-ikke');
  // Uten lagret kjennemerke (offentlig adresse eller ingen egen utsteder): som før, ingen spørring om tillit.
  const uten = oppsett({ lagret: { sky: 'https://sky.eksempel.no', server: 'https://sky.eksempel.no:18181', token: TOKEN } });
  assert.equal(await uten.paring.gjenoppta(), true);
  assert.ok(!uten.sendt.some(k => k.url.endsWith('/api/trust')));
});

test('feilen har egen, tydelig melding, og ingen «fortsett likevel»', () => {
  assert.equal(FEIL.UTSTEDER, 'utsteder-stemmer-ikke');
  const tekst = feiltekst({ kode: FEIL.UTSTEDER });
  assert.match(tekst, /kjennemerke stemmer ikke/);
  assert.match(tekst, /godkjenn på nytt med kode/);
  const alt = les('Velkomst.jsx') + les('Auth.jsx') + les('paring.mjs') + les('tillit.mjs');
  assert.ok(!/fortsett likevel|rejectUnauthorized|allowInsecure|trustAll|usesCleartextTraffic|NSAllowsArbitraryLoads/i.test(alt));
  // Kjennemerket og tilgangen logges aldri.
  assert.ok(!/console\./.test(les('tillit.mjs') + les('paring.mjs')));
});
