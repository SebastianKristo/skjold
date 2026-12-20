// Skjold-fanen: adresser, status, huskede enheter, QR, EQ, Wi-Fi, oppdatering og grupper.
// Kjør: node --experimental-strip-types --test test/*.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EQ_FORVALG, OPPSETT_STEG, eqKropp, eqProfil, erOppsettNett, erSattOpp, fordelRom, forlatGruppe, glem, husk, nesteSteg, normVert,
  oppdateringTekst, rensNavn, settBand, slaSammen, spillerNa, synkKommandoer, tolkHusket, tolkOppdatering, tolkQr,
  sjekkOppsett, skannetEnhet, tolkStatus, tolkSynkGrupper, tolkWifi, velgForvalg, wifiFeil,
} from '../src/skjold/logikk.ts';

test('adresser blir vert:port', () => {
  assert.equal(normVert('192.168.1.20'), '192.168.1.20:8765');
  assert.equal(normVert(' http://192.168.1.20:8765/api/status '), '192.168.1.20:8765');
  assert.equal(normVert('skjold-stue.local'), 'skjold-stue.local:8765');
  assert.equal(normVert('192.168.1.20:9000'), '192.168.1.20:9000');
  assert.equal(normVert('fe80::1'), '[fe80::1]:8765');
  assert.equal(normVert('[fe80::1]:8765'), '[fe80::1]:8765');
  assert.equal(normVert(''), null);
  assert.equal(normVert('ftp://192.168.1.20'), null);
  assert.equal(normVert('ikke en adresse!'), null);
});

test('status: omslag og Lyrion får enhetens adresse', () => {
  const s = tolkStatus({
    id: 'skjold-stue', name: 'Stue', product: 's1', power: true, playing: true, volume: 30, eff_volume: 25, input: 'airplay',
    inputs: ['radio', 'airplay', 'bt'], title: 'Sang', artist: 'Artist', cover_url: '/api/cover?v=abc',
    lyrion_server: '127.0.0.1:9000', lyrion_player: 'AA:BB:CC:00:00:01',
  }, '192.168.1.20:8765');
  assert.equal(s.navn, 'Stue');
  assert.equal(s.volum, 25);
  assert.equal(s.omslag, 'http://192.168.1.20:8765/api/cover?v=abc');
  assert.equal(s.lyrionServer, '192.168.1.20:9000');
  assert.equal(s.lyrionSpiller, 'aa:bb:cc:00:00:01');
  assert.deepEqual(s.kilder, ['radio', 'airplay', 'bt']);
  assert.equal(spillerNa(s), 'Sang – Artist · AirPlay');
  assert.equal(spillerNa({ ...s, pa: false }), 'Standby');
  assert.equal(spillerNa({ ...s, tittel: '', artist: '', spiller: false }), 'AirPlay · stille');
});

test('status tåler tomt og rart svar', () => {
  const s = tolkStatus(null, '192.168.1.20:8765');
  assert.equal(s.navn, 'Skjold');
  assert.equal(s.volum, 0);
  assert.equal(s.omslag, '');
  assert.equal(tolkStatus({ cover_url: 'https://eksempel.no/a.jpg', volume: 250 }, 'x:1').omslag, 'https://eksempel.no/a.jpg');
  assert.equal(tolkStatus({ volume: 250 }, 'x:1').volum, 100);
});

test('huskede enheter: lagres, slås sammen og glemmes', () => {
  assert.deepEqual(tolkHusket('{'), []);
  assert.deepEqual(tolkHusket('[{"vert":"ugyldig!"}]'), []);
  let h = husk([], { vert: '192.168.1.20:8765', navn: 'Stue', id: 'a', sist: 1 });
  h = husk(h, { vert: '192.168.1.21:8765', navn: 'Kjøkken', id: 'b', sist: 2 });
  // Samme id på ny adresse erstatter den gamle.
  h = husk(h, { vert: '192.168.1.30:8765', navn: 'Stue', id: 'a', sist: 3 });
  assert.deepEqual(h.map((x) => x.vert), ['192.168.1.30:8765', '192.168.1.21:8765']);
  assert.deepEqual(tolkHusket(JSON.stringify(h)).map((x) => x.navn), ['Stue', 'Kjøkken']);
  assert.deepEqual(glem(h, '192.168.1.21:8765').map((x) => x.id), ['a']);

  const rader = slaSammen([{ vert: '192.168.1.30:8765', navn: 'Stue', id: 'a' }, { vert: '192.168.1.40:8765', navn: 'Bad' }], h);
  assert.deepEqual(rader.map((r) => [r.navn, r.funnet, r.husket]), [['Bad', true, false], ['Stue', true, true], ['Kjøkken', false, true]]);
});

test('QR: adresse eller Wi-Fi-koden til oppsett-nettet', () => {
  assert.deepEqual(tolkQr('http://192.168.1.20:8765'), { type: 'adresse', vert: '192.168.1.20:8765' });
  assert.deepEqual(tolkQr('WIFI:T:WPA;S:Skjold-oppsett-AB12;P:skjoldoppsett;;'), { type: 'wifi', ssid: 'Skjold-oppsett-AB12', passord: 'skjoldoppsett' });
  assert.deepEqual(tolkQr('WIFI:T:WPA;S:Hytta\\;nett;P:a\\:b;;'), { type: 'wifi', ssid: 'Hytta;nett', passord: 'a:b' });
  assert.equal(tolkQr('WIFI:T:WPA;;'), null);
  assert.equal(tolkQr('hei på deg'), null);
  assert.ok(erOppsettNett('Skjold-oppsett-AB12'));
  assert.ok(!erOppsettNett('Hjemme'));
});

test('EQ: profil per kilde, forvalg og egne bånd', () => {
  const std = eqProfil({}, 'bt');
  assert.deepEqual(std, { preset: 1, eq: EQ_FORVALG[1][1], loud: true });
  assert.equal(eqProfil({}, 'hp').loud, false);
  const fraEnhet = eqProfil({ settings: { eq: { air: { preset: -1, eq: [1, 2, 3, 40, -40], loud: false } } } }, 'air');
  assert.deepEqual(fraEnhet, { preset: -1, eq: [1, 2, 3, 12, -12], loud: false });
  const ny = settBand(velgForvalg(std, 0), 2, 5);
  assert.deepEqual(ny, { preset: -1, eq: [0, 0, 5, 0, 0], loud: true });
  assert.deepEqual(settBand(ny, 9, 3), ny);
  assert.deepEqual(eqKropp('air', ny), { eq: { air: { preset: -1, eq: [0, 0, 5, 0, 0], loud: true } } });
});

test('navn renses som på enheten', () => {
  assert.equal(rensNavn('  Stue;"\\/ '), 'Stue');
  assert.equal(rensNavn('x'.repeat(40)).length, 32);
});

test('Wi-Fi: lista fra enheten og passordregler', () => {
  const n = tolkWifi({ networks: [
    { ssid: 'Hjemme', signal: 80, security: 'wpa2', active: true },
    { ssid: 'Hjemme', signal: 40, security: 'wpa2' },
    { ssid: 'Skjold-oppsett-AB12', signal: 99, security: 'wpa2' },
    { ssid: 'Kafé', signal: 30, security: 'open' },
  ] });
  assert.deepEqual(n.map((x) => x.ssid), ['Hjemme', 'Kafé']);
  assert.equal(n[1].sikkerhet, 'open');
  assert.deepEqual(tolkWifi({}), []);
  assert.equal(wifiFeil('', '', false), 'Velg et nett eller skriv navnet.');
  assert.equal(wifiFeil('Hjemme', 'kort', false), 'Passordet må ha 8–63 tegn.');
  assert.equal(wifiFeil('Kafé', '', true), null);
  assert.equal(wifiFeil('Hjemme', 'langtpassord', false), null);
});

test('programvare: tekst ut fra GET /api/update', () => {
  const u = tolkOppdatering({ current: '2.4.0', latest: '2.5.0', available: true, running: false, log: ['a'], can_update: true });
  assert.equal(oppdateringTekst(u), '2.4.0 → 2.5.0 er klar');
  assert.equal(oppdateringTekst(tolkOppdatering({ current: '2.5.0', latest: '2.5.0' })), '2.5.0 · nyeste versjon');
  assert.equal(oppdateringTekst(tolkOppdatering({ current: '2.5.0' })), '2.5.0 · ikke sjekket');
  assert.equal(tolkOppdatering({channel:'beta'}).kanal, 'Beta');
  assert.equal(tolkOppdatering({version:'1.0'}).na, '1.0');
  assert.equal(oppdateringTekst(tolkOppdatering({ running: true })), 'Oppdaterer …');
});

test('grupper: syncgroups fra Lyrion og kommandoene for å spille sammen', () => {
  const g = tolkSynkGrupper({ syncgroups_loop: [{ sync_members: 'AA:01,aa:02', sync_member_names: 'Stue,Kjøkken' }, { sync_members: 'aa:09' }] });
  assert.deepEqual(g, [{ medlemmer: ['aa:01', 'aa:02'] }]);
  assert.deepEqual(tolkSynkGrupper(null), []);

  // Ny gruppe fra ingenting.
  assert.deepEqual(synkKommandoer([], ['aa:01', 'aa:03']), [['aa:01', ['sync', 'aa:03']]]);
  // Utvid en gruppe lederen allerede leder: bare den nye legges til.
  assert.deepEqual(synkKommandoer(g, ['aa:01', 'aa:02', 'aa:03']), [['aa:01', ['sync', 'aa:03']]]);
  // En spiller fra en annen gruppe går ut først.
  assert.deepEqual(synkKommandoer(g, ['aa:03', 'aa:02']), [['aa:02', ['sync', '-']], ['aa:03', ['sync', 'aa:02']]]);
  // Lederen er i en gruppe med en som ikke skal være med: lederen går ut og bygger på nytt.
  assert.deepEqual(synkKommandoer(g, ['aa:01', 'aa:03']), [['aa:01', ['sync', '-']], ['aa:01', ['sync', 'aa:03']]]);
  assert.deepEqual(synkKommandoer(g, []), []);
  assert.deepEqual(forlatGruppe('AA:02'), ['aa:02', ['sync', '-']]);
});

test('oppsett: stegene og «satt opp»', () => {
  assert.deepEqual(OPPSETT_STEG, ['finn','wifi','navn','sky','test','programvare','klar']);
  assert.equal(nesteSteg('finn'), 'wifi');
  assert.equal(nesteSteg('programvare'), 'klar');
  assert.equal(nesteSteg('klar'), null);
  assert.ok(erSattOpp({ settings: { setupDone: true } }));
  assert.ok(erSattOpp({ setupDone: true }));
  assert.ok(!erSattOpp({}));
});

import { gyldigKode, kabelStatus, OPPSETT_VERT, riktigEnhet, skyStatus, forrigeSteg } from '../src/skjold/logikk.ts';

test('nettbytte knyttes til riktig enhet uten å bli stående på oppsett-nettet', () => {
  assert.equal(riktigEnhet('a', 'b', 'b.example.org'), false);
  assert.equal(riktigEnhet('a', 'a', OPPSETT_VERT), false);
  assert.equal(riktigEnhet('a', 'a', 'a.example.org'), true);
  assert.equal(riktigEnhet(undefined, 'b', 'b.example.org'), true);
  assert.equal(kabelStatus({active:true, ethernet:null}), 'utenPort');
  assert.equal(kabelStatus({active:false}), 'ukjent');
  assert.equal(kabelStatus({active:true, ethernet:{state:'disconnected'}}), 'venter');
  assert.equal(kabelStatus({ethernet:{state:'connected'}}), 'koblet');
});

test('valgfritt skysteg skiller medlemskap fra nettstatus og avviser manglende svar', () => {
  assert.equal(forrigeSteg('sky'), 'navn');
  assert.equal(nesteSteg('sky'), 'test');
  assert.equal(skyStatus({}), null);
  assert.equal(skyStatus({koblet:'false'}), null);
  assert.deepEqual(skyStatus({koblet:true,stedNavn:'Hjem'}), {koblet:true,sted:'Hjem',tilkoblet:false});
  assert.equal(gyldigKode('ABC123'), true);
  assert.equal(gyldigKode('AB12'), false);
  assert.equal(gyldigKode('ABC1234'), false);
});

test('Skanneren godtar enhetsadresse og oppsettnett, men avviser innlogging og andre nett', () => {
  assert.deepEqual(skannetEnhet('http://spiller.example.org:8765/api/status'), { type: 'adresse', vert: 'spiller.example.org:8765' });
  assert.deepEqual(skannetEnhet('192.0.2.20'), { type: 'adresse', vert: '192.0.2.20:8765' });
  assert.equal(skannetEnhet('WIFI:T:WPA;S:Skjold-oppsett-AB12;;')?.type, 'wifi');
  for (const data of ['WIFI:T:WPA;S:Hjem;;', 'https://example.org/login?code=demo', 'skjold://konto', 'example.org:99999', 'tekst', '']) {
    assert.equal(skannetEnhet(data), null);
  }
});

test('Oppsettnettet skal stemme med ID-en før valg av hjemmenett', () => {
  assert.ok(sjekkOppsett('skjold-s1-a1b2', 'Skjold-oppsett-A1B2'));
  assert.ok(!sjekkOppsett('skjold-s1-a1b2', 'Skjold-oppsett-1111'));
  assert.ok(!sjekkOppsett('', 'Skjold-oppsett-'));
});

test('ett kort per enhets-ID under søk og ved overgang til Skjold Cloud', () => {
  const sky = { kind: 'skjold', id: 'sky:1', connected: true, name: 'Stue' };
  const rom = { id: '1', navn: 'Stue' };
  for (const r of [{ ...rom, kobler: true }, { ...rom, status: { pa: false } }]) {
    assert.deepEqual(fordelRom([r], [sky]), { lokale: [r], viaSky: [] });
  }
  assert.deepEqual(fordelRom([rom], [sky]), { lokale: [], viaSky: [sky] });
  for (const o of [{ ...sky, connected: false }, { ...sky, tilgjengelig: false }]) {
    assert.deepEqual(fordelRom([rom], [o]), { lokale: [rom], viaSky: [] });
  }
});

test('viser også frakoblede skyrom og skiller like navn fra andre avspillere', () => {
  const rom = { id: '2', navn: 'Stue' };
  const sky = { kind: 'skjold', id: 'sky:1', connected: false, name: 'Stue' };
  assert.deepEqual(fordelRom([rom], [sky, { ...sky, id: 'lms:1' }, { ...sky, kind: 'dlna' }]),
    { lokale: [rom], viaSky: [sky] });
});
