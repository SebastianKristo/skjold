import test from 'node:test';
import assert from 'node:assert/strict';
import { kobleNy } from '../src/skjold/skyOppsett.ts';

function flyt() {
  const hjem = [{ id: 'st_abc', navn: 'Hytta' }];
  const sendt: unknown[] = [];
  const valg: (string | undefined)[] = [];
  const o = {
    aktiv: () => true,
    status: async () => ({ id: 'ny' }),
    hent: async (sti: string): Promise<unknown> => sti === '/api/sky' ? { koblet: false } : { settings: { setupDone: false } },
    cloud: async (sted?: string) => {
      valg.push(sted);
      return sted ? { kode: 'ABC123' } : { hjem };
    },
    send: async (data: unknown) => { sendt.push(data); return { koblet: true }; },
  };
  return { hjem, sendt, valg, o };
}

test('ett hjem kobles automatisk med enhetens overskrivingsvern', async () => {
  const { o, sendt, valg } = flyt();
  await kobleNy('ny', o);
  assert.deepEqual(valg, [undefined, 'st_abc']);
  assert.deepEqual(sendt, [{ kode: 'ABC123', auto: true }]);
});

test('flere hjem krever valg fra fersk liste', async () => {
  const { o, sendt, valg, hjem } = flyt();
  hjem.push({ id: 'st_bcd', navn: 'Hjemme' });
  assert.deepEqual((await kobleNy('ny', o)).hjem, hjem);
  await kobleNy('ny', o, 'st_fjernet');
  assert.deepEqual(sendt, []);
  await kobleNy('ny', o, 'st_bcd');
  assert.equal(valg.at(-1), 'st_bcd');
  assert.equal(sendt.length, 1);
});

test('ukjent status, demo, tidligere oppsett og eksisterende kobling hopper over Cloud', async () => {
  for (const data of [{}, { setupDone: true }, { setupDone: false, koblet: true }, { setupDone: false, koblet: false, demo: true }]) {
    const { o, valg } = flyt();
    o.hent = async () => data;
    await kobleNy('ny', o);
    assert.deepEqual(valg, []);
  }
});

test('avbrudd, endret enhet eller ny kobling underveis stopper innsending', async () => {
  for (const endre of ['avbrudd', 'bytte', 'koblet']) {
    const { o, sendt } = flyt();
    const cloud = o.cloud;
    o.cloud = async sted => {
      if (sted) {
        if (endre === 'avbrudd') o.aktiv = () => false;
        if (endre === 'bytte') o.status = async () => ({ id: 'annen' });
        if (endre === 'koblet') o.hent = async () => ({ setupDone: false, koblet: true });
      }
      return cloud(sted);
    };
    await kobleNy('ny', o);
    assert.deepEqual(sendt, []);
  }
});
