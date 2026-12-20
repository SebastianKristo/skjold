import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pushStatus } from '../src/pushStatus.ts';

test('Registrering og ny prøving gjelder bare åpen økt', () => {
  let antall = 0;
  const meldinger: string[] = [];
  const stopp = pushStatus.abonnér(() => meldinger.push(pushStatus.les()));
  pushStatus.koble(() => { antall++; });
  pushStatus.oppdater();
  pushStatus.vis('Registrert');
  pushStatus.koble();
  pushStatus.oppdater();
  stopp();
  assert.equal(antall, 1);
  assert.deepEqual(meldinger, ['Registrert', 'Venter på registrering …']);
});
