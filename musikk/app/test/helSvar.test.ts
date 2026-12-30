import assert from 'node:assert/strict';
import test from 'node:test';
import { HalvtSvar, lesJson } from '../src/helSvar.ts';

const svar = (tekst: string | Error) => ({ text: async () => { if (tekst instanceof Error) throw tekst; return tekst; } });

test('helt og tomt svar godtas', async () => {
  assert.deepEqual(await lesJson(svar('{"a":1}'), true), { a: 1 });
  assert.deepEqual(await lesJson(svar(''), true), {});
});

test('avkuttet svar, brutt forbindelse og nettside i stedet for svar er en feil ved henting', async () => {
  for (const s of ['{"playlists":[{"id":', '<html></html>', new TypeError('nett')]) {
    await assert.rejects(lesJson(svar(s), true), HalvtSvar);
    // Endringer kan være utført, så der er svaret bare til opplysning.
    assert.deepEqual(await lesJson(svar(s), false), {});
  }
});
