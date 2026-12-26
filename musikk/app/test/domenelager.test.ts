import assert from 'node:assert/strict';
import test from 'node:test';
import { FRIST_MS, lagDomenelager, type Lager } from '../src/innlogging/domenelager.ts';

/** Et lager i minnet. `svar` styrer skriving: true, false (kan ikke deles) eller feil. */
function minne(verdi: string | null = null, svar: 'ja' | 'nei' | 'feil' = 'ja') {
  const l = {
    verdi, skrevet: [] as string[],
    les: async () => l.verdi,
    skriv: async (d: string) => {
      if (svar === 'feil') throw new Error('lager');
      if (svar === 'nei') return false;
      l.skrevet.push(d); l.verdi = d; return true;
    },
  };
  return l;
}
const taust: Lager = { les: () => new Promise(() => {}), skriv: () => new Promise(() => {}) };

test('et domene fra en annen Skjold-app brukes uten å spørre, og appen husker det selv', async () => {
  const egen = minne(), delt = minne('sky.eksempel.no');
  assert.equal(await lagDomenelager(egen, delt).les(), 'sky.eksempel.no');
  assert.equal(egen.verdi, 'sky.eksempel.no');
  assert.deepEqual(delt.skrevet, []);
});

test('ingen kjenner domenet: ukjent til brukeren skriver det, så ligger det begge steder', async () => {
  const egen = minne(), delt = minne('');
  const lager = lagDomenelager(egen, delt);
  assert.equal(await lager.les(), null);
  assert.equal(await lager.skriv('sky.eksempel.no'), true);
  assert.equal(egen.verdi, 'sky.eksempel.no');
  assert.equal(delt.verdi, 'sky.eksempel.no');
  assert.equal(await lager.les(), 'sky.eksempel.no');
});

test('et domene appen hadde fra før, legges i et tomt delt lager', async () => {
  const delt = minne('');
  assert.equal(await lagDomenelager(minne('sky.eksempel.no'), delt).les(), 'sky.eksempel.no');
  assert.deepEqual(delt.skrevet, ['sky.eksempel.no']);
});

test('et domene fra før legges inn som eldst og overstyrer aldri et nyere fra en treg app', async () => {
  // Som på Android: hver verdi har et tidspunkt, og den nyeste gjelder. Den andre appen rekker ikke å svare først.
  let her = { domene: '', tid: 0 }, treg = true;
  const annen = { domene: 'ny.eksempel.no', tid: 500 };
  const kall: string[] = [];
  const delt: Lager = {
    les: async () => (!treg && annen.tid > her.tid ? annen : her).domene,
    skriv: async (d) => { kall.push('skriv'); her = { domene: d, tid: 1000 }; return true; },
    leggInn: async (d) => { kall.push('leggInn'); if (!her.domene) her = { domene: d, tid: 1 }; return true; },
  };
  const lager = lagDomenelager(minne('gammel.eksempel.no'), delt);
  assert.equal(await lager.les(), 'gammel.eksempel.no');
  assert.deepEqual(kall, ['leggInn']);
  treg = false;
  assert.equal(await lager.les(), 'ny.eksempel.no');
  // Det brukeren skriver selv, er alltid nyest.
  await lager.skriv('valgt.eksempel.no');
  assert.deepEqual(kall, ['leggInn', 'skriv']);
  assert.equal(await lager.les(), 'valgt.eksempel.no');
});

test('bytte i en annen app gjelder her neste gang domenet leses', async () => {
  const egen = minne('gammel.eksempel.no'), delt = minne('gammel.eksempel.no');
  const lager = lagDomenelager(egen, delt);
  assert.equal(await lager.les(), 'gammel.eksempel.no');
  delt.verdi = 'ny.eksempel.no';
  assert.equal(await lager.les(), 'ny.eksempel.no');
  assert.equal(egen.verdi, 'ny.eksempel.no');
});

test('ugyldige verdier, port og IP-adresse i det delte lageret brukes aldri', async () => {
  for (const ugyldig of ['sky.eksempel.no:8443', '192.168.1.20', 'ikke et domene', 'http://sky.eksempel.no', '{}']) {
    assert.equal(await lagDomenelager(minne(), minne(ugyldig)).les(), null, ugyldig);
    assert.equal(await lagDomenelager(minne('sky.eksempel.no'), minne(ugyldig)).les(), 'sky.eksempel.no', ugyldig);
  }
});

test('et lager som feiler eller ikke svarer, stopper ikke appen og overskrives ikke', async () => {
  assert.equal(FRIST_MS, 2000);
  const start = Date.now();
  assert.equal(await lagDomenelager(minne(), taust, 20).les(), null);
  assert.equal(await lagDomenelager(minne('sky.eksempel.no'), taust, 20).les(), 'sky.eksempel.no');
  assert.ok(Date.now() - start < 1000);
  const nede = minne('ny.eksempel.no');
  nede.les = async () => { throw new Error('lager'); };
  assert.equal(await lagDomenelager(minne('sky.eksempel.no'), nede).les(), 'sky.eksempel.no');
  assert.deepEqual(nede.skrevet, []);
});

test('kan verdien ikke deles, beholder appen brukerens valg foran en eldre delt verdi', async () => {
  for (const svar of ['nei', 'feil'] as const) {
    const egen = minne(), delt = minne('gammel.eksempel.no', svar);
    const lager = lagDomenelager(egen, delt);
    assert.equal(await lager.skriv('sky.eksempel.no'), true, svar);
    assert.equal(await lager.les(), 'sky.eksempel.no', svar);
    assert.equal(delt.verdi, 'gammel.eksempel.no', svar);
  }
  assert.equal(await lagDomenelager(minne(null, 'feil'), minne(null, 'feil')).skriv('sky.eksempel.no'), false);
  // Svikter appens eget lager, holder det at det delte tok imot.
  assert.equal(await lagDomenelager(minne(null, 'feil'), minne()).skriv('sky.eksempel.no'), true);
});
