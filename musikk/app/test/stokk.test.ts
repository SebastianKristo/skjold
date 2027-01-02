import assert from 'node:assert/strict';
import test from 'node:test';
import { spredtStokk } from '../src/stokk.ts';

test('tilfeldig rekkefølge sprer samme artist og mister ingen sanger', () => {
  const liste = [...Array.from({ length: 10 }, (_, i) => ({ id: `a${i}`, artist: 'A' })), ...Array.from({ length: 10 }, (_, i) => ({ id: `b${i}`, artist: 'B feat. C' })), ...Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, artist: 'D' }))];
  for (let runde = 0; runde < 50; runde++) {
    const ut = spredtStokk(liste);
    assert.equal(ut.length, 30);
    assert.equal(new Set(ut.map((t) => t.id)).size, 30);
    let rad = 1, lengst = 1;
    for (let i = 1; i < ut.length; i++) { rad = ut[i]!.artist === ut[i - 1]!.artist ? rad + 1 : 1; lengst = Math.max(lengst, rad); }
    assert.ok(lengst <= 2, `samme artist ${lengst} ganger på rad`);
  }
  assert.deepEqual(spredtStokk([]), []);
  assert.equal(spredtStokk([{ id: 'x' }, { id: 'y' }] as { id: string; artist?: string }[]).length, 2);
});
