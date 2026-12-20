import { test } from 'node:test';
import assert from 'node:assert/strict';
import { romstrom, sammeKort, statusmelding } from '../src/skjold/romstatus.ts';
import { tolkStatus, type EnhetStatus } from '../src/skjold/logikk.ts';

const status = (volume: number, playing: boolean) => ({ id: 's1', name: 'S1', power: true, volume, playing });
const les = (data: unknown) => tolkStatus(statusmelding(data), 's1:8765');

test('Romkort viser volum fra hjulet og bytter ikon med transport og høyttaler', () => {
  const forrige = les(status(16, false));
  const spill = les(status(16, true));
  const hjul = les({ type: 'state', status: { ...status(16, true), eff_volume: 31 } });
  const pause = les({ type: 'state', status: status(31, false) });
  assert.equal(sammeKort(forrige, spill), false);
  assert.equal(spill.spiller, true);
  assert.equal(sammeKort(spill, hjul), false);
  assert.equal(hjul.volum, 31);
  assert.equal(pause.spiller, false);
  assert.ok(sammeKort(pause, { ...pause, posisjon: 12 }));
  assert.equal(statusmelding({ ok: true }), undefined);
  assert.equal(statusmelding({ type: 'error' }), undefined);
});

test('Et tregt statussvar overstyrer ikke en nyere endring, og lukkede rom oppdateres ikke', async () => {
  let avslutt!: (st: EnhetStatus) => void;
  const sett: number[] = [];
  const s = romstrom(() => new Promise(resolve => { avslutt = resolve; }), st => sett.push(st.volum));
  const svar = s.les();
  s.motta(les(status(33, true)));
  avslutt(les(status(16, false)));
  await svar;
  s.stopp();
  s.motta(les(status(55, false)));
  assert.deepEqual(sett, [33]);
});

test('Reservekallet følger volum og avspilling uten WebSocket', async () => {
  const sett: boolean[] = [];
  const s = romstrom(async () => les(status(12, !sett.length)), st => sett.push(st.spiller));
  await s.les();
  await s.les();
  assert.deepEqual(sett, [true, false]);
});
