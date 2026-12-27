import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { erSkjoldOs, finnOs, lesAdresser } from '../src/innlogging/finnOs.ts';
import { PLASSHOLDER } from '../src/innlogging/plassholder.ts';

const tillit = { pin: 'sha256:' + 'a'.repeat(64), short: 'AAAA', issuer: '/skjold-ca.crt' };
/** Etterlignet nett: verten gir svaret, og en ukjent vert (eller ugyldig sertifikat) kaster. */
const nett = (svar: Record<string, { status?: number; json?: unknown; url?: string }>, spurt: string[] = []) => async (url: string) => {
  spurt.push(url);
  const s = svar[new URL(url).hostname];
  if (!s) throw new TypeError('Network request failed');
  return { ok: (s.status ?? 200) < 300, status: s.status ?? 200, url: s.url ?? url, json: async () => { if (s.json === undefined) throw new SyntaxError('html'); return s.json; } };
};

test('finnOs: bare null eller et helt kjennemerke er Skjold OS', () => {
  assert.equal(erSkjoldOs(null), true);
  assert.equal(erSkjoldOs(tillit), true);
  for (const feil of [undefined, {}, [], 'null', true, { pin: tillit.pin }, { ...tillit, pin: 'sha256:kort' }, { ...tillit, issuer: 1 }]) assert.equal(erSkjoldOs(feil), false, JSON.stringify(feil));
});

test('finnOs: adressen slik den er skrevet vinner, så sky.<domenet>', async () => {
  const spurt: string[] = [];
  assert.equal(await finnOs('eksempel.no', nett({ 'eksempel.no': { json: null }, 'sky.eksempel.no': { json: tillit } }, spurt)), 'https://eksempel.no');
  assert.deepEqual(spurt, ['https://eksempel.no/api/trust', 'https://sky.eksempel.no/api/trust']);
  assert.equal(await finnOs('eksempel.no', nett({ 'sky.eksempel.no': { json: tillit } })), 'https://sky.eksempel.no');
  // En vanlig nettside på hoveddomenet er ikke Skjold OS.
  assert.equal(await finnOs('eksempel.no', nett({ 'eksempel.no': {}, 'sky.eksempel.no': { json: null } })), 'https://sky.eksempel.no');
  assert.deepEqual(PLASSHOLDER.osVerter('sky.eksempel.no'), ['sky.eksempel.no']);
});

test('finnOs: videresending, 404 og ukjente svar godtas ikke, og brukeren får rett feil', async () => {
  const feil = (kode: string) => (e: { kode?: string }) => e.kode === kode;
  await assert.rejects(finnOs('eksempel.no', nett({ 'eksempel.no': { json: null, url: 'https://www.eksempel.no/api/trust' } })), feil('ugyldig-svar'));
  await assert.rejects(finnOs('eksempel.no', nett({ 'sky.eksempel.no': { status: 404, json: {} } })), feil('ugyldig-svar'));
  await assert.rejects(finnOs('eksempel.no', nett({})), feil('ingen-kontakt'));
});

test('finnOs: avbrudd er ikke en feil, og en adresse som henger får en frist', async () => {
  const henger = (_: string, v: { signal: AbortSignal }) => new Promise<never>((_ok, nei) => v.signal.addEventListener('abort', () => nei(new Error('stopp'))));
  const c = new AbortController();
  setTimeout(() => c.abort(), 5);
  await assert.rejects(finnOs('eksempel.no', henger, c.signal), { name: 'Avbrutt' });
  await assert.rejects(finnOs('eksempel.no', henger, undefined, 10), (e: { kode?: string }) => e.kode === 'ingen-kontakt');
});

test('finnOs: adressene til Musikk kommer fra paringen, bare rene HTTPS-adresser', () => {
  assert.deepEqual(lesAdresser({ addresses: { local: 'https://192.168.1.20:14747/', external: 'https://musikk.eksempel.no/' } }), { lokal: 'https://192.168.1.20:14747', ekstern: 'https://musikk.eksempel.no' });
  assert.deepEqual(lesAdresser({ addresses: { local: '', external: '' } }), { lokal: '', ekstern: '' });
  assert.deepEqual(lesAdresser({ addresses: { local: 'http://192.168.1.20', external: 'https://a@musikk.eksempel.no/sti' } }), { lokal: '', ekstern: '' });
  assert.equal(lesAdresser({ token: 'x' }), null);
});

test('finnOs: utløpt tilgang viser tilkoblingen, og tilgangen går bare til adressene fra Skjold OS', () => {
  const les = (f: string) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  const api = les('src/api.ts'), side = les('app/login.tsx');
  assert.match(api, /this\.utlopt = true; await this\.logout\(\)/);
  assert.match(side, /kobleOs \? 'valg' : 'velkomst'/);
  assert.match(side, /utlopt=\{kobleOs && lagret\.utlopt\}/);
  assert.match(api, /url\.startsWith\('https:\/\/'\) && \[this\.localUrl, this\.externalUrl\]\.includes\(url\) \? this\.token : ''/);
  // Utlogging sletter tilgangen, men ikke adressen til Skjold OS. «Glem server» sletter begge.
  assert.doesNotMatch(api.slice(api.indexOf('  async logout()'), api.indexOf('Sjekken som pågår')), /settOs|KEY_OS/);
  assert.match(api.slice(api.indexOf('async forgetServer'), api.indexOf('async setAddresses')), /settOs\(''\)/);
});
