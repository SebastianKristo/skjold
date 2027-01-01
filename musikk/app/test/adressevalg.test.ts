// Kjør: node --experimental-strip-types --test test/*.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { GAMMEL_STANDARD_SHA256, erGammelStandard, rangerAdresser, slag, velgAdresse } from '../src/adressevalg.ts';

const LOKAL = 'http://192.168.1.20:4747';
const TS = 'http://100.101.102.103:4747';
const TSNET = 'https://musikk.tailnet-x.ts.net';
const EKSTERN = 'https://musikk.eksempel.no';

test('adressevalg: slag', () => {
  assert.equal(slag(LOKAL), 'lokal');
  assert.equal(slag('http://skjold-musikk.local:4747'), 'lokal');
  assert.equal(slag('http://10.0.0.5:4747'), 'lokal');
  assert.equal(slag(TS), 'tailscale');
  assert.equal(slag(TSNET), 'tailscale');
  assert.equal(slag('http://100.128.0.1:4747'), 'ekstern');
  assert.equal(slag(EKSTERN), 'ekstern');
  assert.equal(slag('ikke en adresse'), 'ekstern');
});

test('adressevalg: rangerer lokal, Tailscale, ekstern og fjerner doble og tomme', () => {
  assert.deepEqual(rangerAdresser([EKSTERN, '', null, TS, LOKAL + '/', LOKAL, undefined]), [LOKAL, TS, EKSTERN]);
  assert.deepEqual(rangerAdresser(['ftp://x', 'javascript:alert(1)']), []);
});

test('adressevalg: velger den beste som svarer', async () => {
  const svarer = (ok: string[]) => async (u: string) => ok.includes(u);
  assert.equal(await velgAdresse([EKSTERN, TS, LOKAL], svarer([LOKAL, TS, EKSTERN])), LOKAL);
  assert.equal(await velgAdresse([EKSTERN, TS, LOKAL], svarer([TS, EKSTERN])), TS);
  assert.equal(await velgAdresse([EKSTERN, TS, LOKAL], svarer([EKSTERN])), EKSTERN);
  // En død ekstern adresse velges aldri, selv om den er den eneste.
  assert.equal(await velgAdresse([EKSTERN], svarer([])), null);
  // En probe som kaster teller som «svarer ikke».
  assert.equal(await velgAdresse([LOKAL, EKSTERN], async (u) => { if (u === LOKAL) throw new Error('nett'); return true; }), EKSTERN);
});

test('adressevalg: prøver alle samtidig (en treg adresse holder ikke igjen de andre)', async () => {
  const svar = new Map<string, (v: boolean) => void>();
  const valg = velgAdresse([LOKAL, TS, EKSTERN], u => new Promise<boolean>(resolve => svar.set(u, resolve)));
  // Alle må være startet før vi lar den første svare.
  assert.deepEqual([...svar.keys()], [LOKAL, TS, EKSTERN]);
  svar.get(EKSTERN)!(true);
  svar.get(TS)!(false);
  svar.get(LOKAL)!(false);
  assert.equal(await valg, EKSTERN);
});

test('adressevalg: venter ikke ut fristen til en død lokal adresse, men gir den litt tid', async () => {
  const aldri = new Promise<boolean>(() => {});
  assert.equal(await velgAdresse([LOKAL, EKSTERN], u => u === EKSTERN ? Promise.resolve(true) : aldri, 10), EKSTERN);
  const lokal = new Promise<boolean>(resolve => setTimeout(() => resolve(true), 10));
  assert.equal(await velgAdresse([LOKAL, EKSTERN], u => u === EKSTERN ? Promise.resolve(true) : lokal, 200), LOKAL);
  assert.equal(await velgAdresse([], async () => true), null);
});

test('adressevalg: kjenner igjen den gamle innebygde adressen uten å ha navnet i koden', async () => {
  const sha = async (t: string) => createHash('sha256').update(t).digest('hex');
  assert.match(GAMMEL_STANDARD_SHA256, /^[0-9a-f]{64}$/);
  assert.equal(await erGammelStandard(EKSTERN, sha), false);
  assert.equal(await erGammelStandard('', sha), false);
  // Summen sammenlignes med vertsnavnet (små bokstaver, uten sti og port).
  const falsk = async () => GAMMEL_STANDARD_SHA256;
  assert.equal(await erGammelStandard('https://hva-som-helst.eksempel.no/sti', falsk), true);
});

import { innloggingsAdresse } from '../src/adressevalg.ts';

test('Skjold bruker HTTPS til godkjenning også når avspilling foretrekker LAN', async () => {
  const lan = 'http://192.168.1.10:4747', sky = 'https://musikk.example';
  assert.equal(await innloggingsAdresse(lan, sky, async u => u === sky), sky);
  assert.equal(await innloggingsAdresse(lan, sky, async () => false), lan);
  assert.equal(await innloggingsAdresse(lan, '', async () => true), lan);
  assert.equal(await innloggingsAdresse(lan, 'http://musikk.example', async () => true), lan);
  assert.equal(await innloggingsAdresse(sky, 'https://annen.example', async () => true), sky);
});
