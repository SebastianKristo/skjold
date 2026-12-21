// Lokalt nett og vilkår for automatisk backup: adressevalg, Wi-Fi/lokalt nett, store filer og statustekster.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  aktivTransport, ventetekst, adresseTekst, bufferNokkel, debounce, erLokalUrl, FJERN_MAKS_BYTE, hindring, kandidater, nettvakt, opplastingsAdresse, skalTilbyBackup, statusTekst,
  tilServerAdresse, velgLokal, ventPaLokal, type Vilkar,
} from '../src/backup/nett.ts';

const REMOTE = 'https://bilder-hytta.example.org';
const LOKAL = 'http://192.168.1.20:2283';

test('kjenner igjen adresser på hjemmenettet', () => {
  assert.equal(erLokalUrl(LOKAL), true);
  assert.equal(erLokalUrl('http://10.0.0.2'), true);
  assert.equal(erLokalUrl('http://172.20.0.2:2283'), true);
  assert.equal(erLokalUrl('http://tower.local:2283'), true);
  assert.equal(erLokalUrl(REMOTE), false);
  assert.equal(erLokalUrl('https://bilder.eksempel.no'), false);
  assert.equal(erLokalUrl('http://172.32.0.1'), false);
});

test('kandidatene: det serveren melder, og serveradressen hvis den er lokal', () => {
  assert.deepEqual(kandidater(REMOTE, [`${LOKAL}/`, LOKAL, 'ikke en adresse']), [LOKAL]);
  assert.deepEqual(kandidater('http://tower.local:2283', [LOKAL]), [LOKAL, 'http://tower.local:2283']);
  assert.deepEqual(kandidater(REMOTE, []), []);
});

test('bruker bare en lokal adresse som er samme server, og den første som svarer', () => {
  const kand = ['http://192.168.1.5:2283', LOKAL, 'http://10.0.0.9:2283'];
  // Første svarte ikke, andre er riktig server, tredje er en annen server.
  assert.equal(velgLokal(kand, [null, 'abc', 'xyz'], 'abc', REMOTE), LOKAL);
  // En annen enhet på samme IP (feil ID) brukes ikke.
  assert.equal(velgLokal([LOKAL], ['annen'], 'abc', REMOTE), null);
  // Ingen svar: Skjold Cloud.
  assert.equal(velgLokal(kand, [null, null, null], 'abc', REMOTE), null);
  // Eldre server uten ID: bare adressen du logget inn med godtas.
  assert.equal(velgLokal([LOKAL], [''], null, REMOTE), null);
  assert.equal(velgLokal([LOKAL], [''], null, LOKAL), LOKAL);
});

test('viser hvilken adresse som brukes', () => {
  assert.equal(adresseTekst(LOKAL, REMOTE), 'Lokalt: 192.168.1.20');
  assert.equal(adresseTekst(null, REMOTE), 'Via bilder-hytta.example.org');
  assert.equal(adresseTekst(null, 'https://bilder.eksempel.no'), 'Via bilder.eksempel.no');
  assert.equal(adresseTekst(null, LOKAL), 'Lokalt: 192.168.1.20');
});

const v = (p: Partial<Vilkar>): Vilkar => ({ wifiOnly: true, localOnly: false, chargingOnly: false, useLocal: true, nett: 'wifi', lokal: null, lader: null, ...p });

test('vilkårene: Wi-Fi, lokalt nett og lading', () => {
  assert.equal(hindring(v({})), null);
  assert.equal(hindring(v({ nett: 'cellular' })), 'Venter på Wi-Fi');
  assert.equal(hindring(v({ nett: 'other' })), 'Venter på Wi-Fi');
  assert.equal(hindring(v({ nett: 'cellular', wifiOnly: false })), null);
  assert.equal(hindring(v({ nett: 'none', wifiOnly: false })), 'Venter på nett');
  assert.equal(hindring(v({ nett: 'ethernet' })), null);
  // Ukjent nett (kunne ikke lese det): prøv likevel.
  assert.equal(hindring(v({ nett: 'unknown' })), 'Venter på Wi-Fi');
  assert.equal(hindring(v({ localOnly: true })), 'Venter på lokalt nett');
  assert.equal(hindring(v({ localOnly: true, lokal: LOKAL })), null);
  // Wi-Fi først: på mobildata er det Wi-Fi som mangler.
  assert.equal(hindring(v({ localOnly: true, nett: 'cellular' })), 'Venter på Wi-Fi');
  assert.equal(hindring(v({ chargingOnly: true, lader: false })), 'Venter på lading');
  assert.equal(hindring(v({ chargingOnly: true, lader: null })), null);
});

test('opplastingen går lokalt når det er mulig og slått på', () => {
  assert.equal(opplastingsAdresse(REMOTE, LOKAL, true), LOKAL);
  assert.equal(opplastingsAdresse(REMOTE, LOKAL, false), REMOTE);
  assert.equal(opplastingsAdresse(REMOTE, null, true), REMOTE);
});

test('store filer venter på lokalt nett (Cloudflare tar høyst 100 MB)', () => {
  const stor = FJERN_MAKS_BYTE + 1;
  assert.equal(ventPaLokal(stor, false, true), true);
  assert.equal(ventPaLokal(stor, true, true), false);
  // Ingen lokal adresse å vente på: prøv likevel.
  assert.equal(ventPaLokal(stor, false, false), false);
  assert.equal(ventPaLokal(5_000_000, false, true), false);
  assert.equal(ventPaLokal(null, false, true), false);
});

test('statustekstene', () => {
  const b = { enabled: true, state: 'idle' as const, message: null, total: 120, backedUp: 2, remaining: 118, deferred: 0 };
  assert.equal(statusTekst({ ...b, state: 'running' }), 'Tar vare på 3 av 120');
  assert.equal(statusTekst({ ...b, state: 'running', backedUp: 120, remaining: 0 }), 'Tar vare på 120 av 120');
  assert.equal(statusTekst({ ...b, state: 'done', backedUp: 120, remaining: 0 }), 'Alt er tatt vare på');
  assert.equal(statusTekst({ ...b, state: 'waiting', message: 'Venter på Wi-Fi' }), 'Venter på Wi-Fi');
  assert.equal(statusTekst({ ...b, state: 'waiting', message: 'Venter på lokalt nett' }), 'Venter på lokalt nett');
  assert.equal(statusTekst({ ...b, remaining: 2, deferred: 2 }), 'Venter på lokalt nett');
  assert.equal(statusTekst({ ...b, remaining: 5, deferred: 2 }), '5 venter');
  assert.equal(statusTekst({ ...b, enabled: false, state: 'off' }), 'Backup er av');
  assert.equal(statusTekst({ ...b, state: 'checking', backedUp: 0 }), 'Ser etter nye bilder …');
  assert.equal(statusTekst({ ...b, state: 'checking', remaining: 118 }), 'Sjekker biblioteket · 2 av 120 bekreftet');
});

test('«Ta vare på bildene automatisk?» vises bare én gang, og bare på telefon', () => {
  assert.equal(skalTilbyBackup({ platform: 'ios', loggedIn: true, tilbudt: false, enabled: false }), true);
  assert.equal(skalTilbyBackup({ platform: 'android', loggedIn: true, tilbudt: true, enabled: false }), false);
  assert.equal(skalTilbyBackup({ platform: 'ios', loggedIn: true, tilbudt: false, enabled: true }), false);
  assert.equal(skalTilbyBackup({ platform: 'web', loggedIn: true, tilbudt: false, enabled: false }), false);
  assert.equal(skalTilbyBackup({ platform: 'ios', loggedIn: false, tilbudt: false, enabled: false }), false);
});

test('debounce: mange endringer i biblioteket blir én runde', async () => {
  let n = 0;
  const f = debounce(() => { n += 1; }, 20);
  f(); f(); f();
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(n, 1);
  f(); f.cancel();
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(n, 1);
});

test('bildeadresser: reserve via serveren og felles buffernøkkel', () => {
  const lokal = 'http://192.168.1.20:2283';
  const server = 'https://bilder.eksempel.no';
  const sti = '/api/assets/a1/thumb';
  assert.equal(tilServerAdresse(lokal + sti, lokal, server), server + sti);
  assert.equal(tilServerAdresse(server + sti, lokal, server), null, 'gikk ikke hjem');
  assert.equal(tilServerAdresse(lokal + sti, null, server), null);
  assert.equal(tilServerAdresse('http://192.168.1.200:2283' + sti, lokal, server), null, 'annen vert med samme start');
  assert.equal(bufferNokkel(lokal + sti, lokal, server), server + sti);
  assert.equal(bufferNokkel(server + sti, lokal, server), server + sti);
  assert.equal(bufferNokkel(server + sti, null, server), server + sti);
  assert.equal(bufferNokkel('https://annen.eksempel.no' + sti, null, server), undefined);
});

test('nettbytte avbryter aktiv fil og en gammel runde forblir avbrutt når Wi-Fi kommer tilbake', () => {
  let stoppet = 0;
  const vakt = nettvakt(() => { stoppet++; });
  const avbrutt = vakt.start();
  assert.equal(avbrutt(), false);
  vakt.bytt();
  assert.equal(avbrutt(), true);
  assert.equal(stoppet, 1);
  assert.equal(hindring(v({ nett: 'cellular' })), 'Venter på Wi-Fi');
  vakt.bytt();
  assert.equal(avbrutt(), true);
  assert.equal(vakt.start()(), false);
  assert.equal(hindring(v({ nett: 'wifi' })), null);
  assert.equal(hindring(v({ nett: 'unknown', wifiOnly: false })), null);
});

test('Wi-Fi-venting forklarer hvilken tilkobling som er aktiv', () => {
  assert.match(ventetekst('Venter på Wi-Fi', 'cellular'), /Mobilnett/);
  assert.match(ventetekst('Venter på Wi-Fi', 'unknown'), /Kan ikke bekrefte/);
  assert.doesNotMatch(ventetekst('Venter på Wi-Fi', 'wifi'), /Venter/);
  assert.equal(ventetekst('Venter på lading', 'wifi'), 'Venter på lading');
});

test('Aktiv Wi-Fi-rute vinner over mobilnett, men frakobling og rent mobilnett respekteres', async () => {
  assert.equal(await aktivTransport('cellular', async () => 'wifi'), 'wifi');
  assert.equal(await aktivTransport('other', async () => 'wifi'), 'wifi');
  assert.equal(await aktivTransport('none', async () => 'wifi'), 'none');
  assert.equal(await aktivTransport('cellular', async () => 'cellular'), 'cellular');
  assert.equal(await aktivTransport('cellular', async () => { throw new Error(); }), 'cellular');
});
