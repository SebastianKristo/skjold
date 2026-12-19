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
