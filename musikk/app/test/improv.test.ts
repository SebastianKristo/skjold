import test from 'node:test';
import assert from 'node:assert/strict';
import { lokalAdresse, settWifi, wifiPakke } from '../src/skjold/improv.ts';

// Fra skjold_improv.build_result(1, ["http://192.168.1.23:8765/"]).
const svar = Uint8Array.of(1, 26, 25, 104, 116, 116, 112, 58, 47, 47, 49, 57, 50, 46, 49, 54, 56, 46, 49, 46, 50, 51, 58, 56, 55, 54, 53, 47, 42);

test('Improv bruker UTF-8 og bytegrenser, også for åpne nett', () => {
  assert.deepEqual([...wifiPakke('Ø', '')], [1, 4, 2, 195, 152, 0, 98]);
  assert.throws(() => wifiPakke('å'.repeat(17), ''));
  assert.throws(() => wifiPakke('Hjem', 'ø'.repeat(32)));
  assert.equal(wifiPakke('x'.repeat(32), 'a'.repeat(63)).length, 100);
});

test('Avviser ugyldig sjekksum og offentlige adresser', () => {
  const b = svar.slice();
  b[9]++;
  assert.equal(lokalAdresse(b), null);
  b[b.length - 1]++;
  assert.equal(lokalAdresse(b), null);
});

test('Sender ingenting uten godkjent paring', async () => {
  for (const s of [0, 1, 3, 4]) {
    await assert.rejects(settWifi(svar, async () => Uint8Array.of(s), async () => assert.fail()), /paring|klar/);
  }
});

test('Sender én gang og venter på bekreftet nett', async () => {
  const status = [2, 3, 4];
  let sendt = 0;
  const pakke = wifiPakke('Hjem', 'testtest');
  const vert = await settWifi(pakke, async nr => nr === 4 ? svar : Uint8Array.of(status.shift()!),
    async b => { sendt++; assert.deepEqual(b, pakke); });
  assert.equal(vert, '192.168.1.23:8765');
  assert.equal(sendt, 1);
});

test('Feil Wi-Fi-passord gir ny mulighet', async () => {
  const status = [2, 3, 2];
  await assert.rejects(settWifi(wifiPakke('Hjem', 'testtest'),
    async nr => Uint8Array.of(nr === 2 ? 3 : status.shift()!), async () => {}), /passord/);
});
