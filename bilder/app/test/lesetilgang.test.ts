import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { sha1FraFil } from '../src/sha1.ts';

const modus = { ReadOnly: 'r' } as const;

test('Android kan kontrollere en skrivebeskyttet original i flere biter', async () => {
  const data = Buffer.alloc(1024 * 1024 + 17, 42);
  let lest = 0;
  let lukket = false;
  const fil = {
    open(valg = 'rw') {
      if (valg !== 'r') throw new Error("Missing 'WRITE' permission");
      return {
        async readBytes(n: number) {
          const bit = data.subarray(lest, lest + n);
          lest += bit.length;
          return bit;
        },
        close() { lukket = true; },
      };
    },
  };
  assert.equal(await sha1FraFil(fil, modus), createHash('sha1').update(data).digest('hex'));
  assert.equal(lest, data.length);
  assert.ok(lukket);
});

test('en lesefeil lukker filen uten å kvittere for en ufullstendig original', async () => {
  let lukket = false;
  const fil = { open: () => ({
    async readBytes() { throw new Error('Lesefeil'); },
    close() { lukket = true; },
  }) };
  await assert.rejects(sha1FraFil(fil, modus), /Lesefeil/);
  assert.ok(lukket);
});
