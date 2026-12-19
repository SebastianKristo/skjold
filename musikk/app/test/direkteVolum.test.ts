import test from 'node:test';
import assert from 'node:assert/strict';
import { direkteVolum } from '../src/skjold/direkteVolum.ts';

test('Første drag sendes straks, siste verdi vinner på treg enhet', async () => {
  const sendt: number[] = [];
  let svar!: () => void;
  let ferdig = 0;
  const volum = direkteVolum(v => {
    sendt.push(v);
    return new Promise<void>(ok => { svar = ok; });
  }, () => ferdig++);
  volum.endre(8);
  assert.deepEqual(sendt, [8]);
  volum.endre(17);
  volum.endre(25);
  volum.endre(14, true);
  assert.deepEqual(sendt, [8]);
  svar();
  await Promise.resolve();
  assert.deepEqual(sendt, [8, 14]);
  svar();
  await Promise.resolve();
  assert.equal(ferdig, 1);
});

test('Slipp gjentar ikke en allerede bekreftet verdi', async () => {
  const sendt: number[] = [];
  const volum = direkteVolum(async v => sendt.push(v), () => {});
  volum.endre(13);
  await Promise.resolve();
  volum.endre(13, true);
  assert.deepEqual(sendt, [13]);
});

test('Avbryt sender ingen ventende verdier', async () => {
  const sendt: number[] = [];
  const volum = direkteVolum(async v => sendt.push(v), () => assert.fail());
  volum.endre(0);
  volum.endre(42);
  volum.stopp();
  await Promise.resolve();
  assert.deepEqual(sendt, [0]);
});

test('Mislykket mellomverdi kan sendes igjen ved slipp', async () => {
  let antall = 0;
  let ferdig = false;
  const volum = direkteVolum(async () => { if (!antall++) throw Error(); }, feil => {
    assert.equal(feil, undefined);
    ferdig = true;
  });
  volum.endre(2);
  volum.endre(2, true);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(antall, 2);
  assert.ok(ferdig);
});
