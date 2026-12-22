import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modeller, skjoldModell, spillerModell } from '../src/skjold/modell.ts';

test('Skjold-modeller og visningsnavn velger samme bilde uten å gjette på annen maskinvare', () => {
  for (const m of modeller) assert.equal(skjoldModell('Skjold ' + m.toUpperCase()), m);
  assert.equal(skjoldModell('Røst'), 'rost');
  assert.equal(skjoldModell('generic'), 'generisk');
  for (const m of ['Core', 'Skjold Core', 'Skjold Generisk']) assert.equal(skjoldModell(m), 'generisk');
  for (const m of ['Hub', '', 'Squeezebox Touch', undefined]) assert.equal(skjoldModell(m), undefined);
});
test('Lyrion bruker modellnavn og modellkode, ikke bare spillerens protokoll', () => {
  for (const m of ['Logitech Squeezebox Touch', 'fab4']) assert.equal(spillerModell('squeezebox', m), 'sbTouch');
  for (const m of ['Squeezebox Radio', 'baby']) assert.equal(spillerModell('squeezebox', m), 'sbRadio');
  assert.equal(spillerModell('squeezebox', 'Boom'), 'sbBoom');
  assert.equal(spillerModell('dlna', 'Touch'), 'hoyttaler');
  assert.equal(spillerModell('dlna', 'AV Receiver'), 'receiver');
  assert.equal(spillerModell('squeezebox', 'squeezelite'), 'hoyttaler');
});

import { tolkStatus } from '../src/skjold/logikk.ts';

test('Avspillingslinjen viser tid, men tilbyr bare spoling for kilder med støtte', () => {
  const status = (input: string, duration?: number, source?: string) =>
    tolkStatus({ input, source, duration, position: 74 }, 'example.org');
  assert.equal(status('airplay', 243).posisjon, 74);
  assert.equal(status('airplay', 243).kanSpole, false);
  assert.equal(status('radio').kanSpole, false);
  assert.equal(status('radio', 243).kanSpole, true);
  assert.equal(status('airplay', 243, 'plex').kanSpole, true);
});

test('RN-navn og Yamaha R-N602 får bildet av forsterkeren', () => {
  for (const navn of ['Rn602-stue', ' RN-kjøkken', 'rn803', 'R-N602']) {
    assert.equal(spillerModell('dlna', undefined, navn), 'rn602');
  }
  assert.equal(spillerModell('dlna', 'Yamaha Corporation R-N602', 'Stue'), 'rn602');
  assert.equal(spillerModell('dlna', 'Sonos', 'Stue RN'), 'hoyttaler');
});

test('SYMFONISK-bordlampen gjenkjennes på modell og spillernavn', () => {
  assert.equal(spillerModell('dlna', 'Sonos, Inc. SYMFONISK Table lamp'), 'symfoniskLampe');
  assert.equal(spillerModell('dlna', undefined, 'Sonos - SYMFONISK Table lamp Media Renderer - RINCON_123'), 'symfoniskLampe');
  assert.equal(spillerModell('dlna', 'Sonos SYMFONISK Bookshelf'), 'hoyttaler');
});

test('Argon gjenkjennes på produsent eller navn', () => {
  assert.equal(spillerModell('dlna', 'Argon Audio iNet', 'Kjøkken'), 'argon');
  assert.equal(spillerModell('dlna', undefined, 'ARGON-stue'), 'argon');
  assert.equal(spillerModell('dlna', undefined, 'Argonaut'), 'hoyttaler');
});

import { grupper, merke } from '../src/skjold/modell.ts';

test('broer viser produktbildet for enheten og beholder riktig styringsvei', () => {
  const liste = [
    { kind: 'squeezebox', model: 'squeezelite', name: 'AirPort Express – loft' },
    { kind: 'chromecast', model: 'Google Nest Hub', name: 'Kjøkken' },
    { kind: 'dlna', model: 'Chromecast with Google TV', name: 'Stue' },
    { kind: 'squeezebox', model: 'baby', name: 'Bad' },
    { kind: 'dlna', model: 'Argon Audio', name: 'Rom' },
    { kind: 'dlna', model: 'Sonos SYMFONISK Table lamp', name: 'Rom' },
    { kind: 'dlna', model: 'R-N602', name: 'Rom' },
  ];
  assert.deepEqual(liste.map(o => spillerModell(o.kind, o.model, o.name)), ['airport','nestHub','castTV','sbRadio','argon','symfoniskLampe','rn602']);
  assert.deepEqual(grupper(liste, true).map(([n, a]) => [n, a.length]), [['Squeezebox',1],['Argon',1],['Google',2],['Apple',1],['Sonos',1],['Yamaha',1]]);
  assert.deepEqual(grupper(liste, false).map(([n, a]) => [n, a.length]), [['Lyrion',2],['UPnP / DLNA',4],['Google Cast',1]]);
  assert.equal(merke({ kind: 'dlna', name: 'Kjøkken' }), 'Andre');
  assert.equal(spillerModell('dlna', 'AirPort10,115'), 'airport');
  assert.equal(spillerModell('chromecast', 'Chromecast Audio'), 'castAudio');
  assert.equal(spillerModell('chromecast', 'Chromecast'), 'cast');
});
