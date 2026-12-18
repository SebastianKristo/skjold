import test from 'node:test';
import assert from 'node:assert/strict';
import { kildevalg } from '../src/skjold/utstyr.ts';

test('nivå følger tilgjengelige innganger og beholder null', () => {
  const v = kildevalg({ inputs: ['aux', 'usb', 'bt', 'radio'], levels: { aux: 0, usb: 100, bt: 101, radio: '60', aux2: 30 } });
  assert.deepEqual(v.nivaer, [{ id: 'aux', verdi: 0 }, { id: 'usb', verdi: 100 }]);
});
test('Bluetooth og hodetelefoner krever støtte på enheten', () => {
  const s = { bt_pairing: false, hp_switch: true, headphones: false, hp_automute: true };
  const node = kildevalg({ ...s, product: 'node' });
  assert.deepEqual([node.paring, node.utgang, node.demp], [undefined, undefined, undefined]);
  const s1 = kildevalg({ ...s, inputs: ['bt'], product: 's1' });
  assert.deepEqual([s1.paring, s1.utgang, s1.demp], [false, false, true]);
  assert.equal(kildevalg({ ...s, product: 's1', hp_switch: false }).utgang, undefined);
});
test('profilnavn kommer fra enheten og manglende brytere forblir skjult', () => {
  const v = kildevalg({ voice: false, voice_profiles: { no: 'Norsk', feil: 1 }, auto_input: 'true' });
  assert.deepEqual(v.profiler, [{ id: 'no', navn: 'Norsk' }]);
  assert.equal(v.tale, false);
  assert.equal(v.automatisk, undefined);
  assert.deepEqual(kildevalg(null).nivaer, []);
});
