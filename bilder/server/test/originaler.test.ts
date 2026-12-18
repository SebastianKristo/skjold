import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { Storage } from '../src/storage.js';

it('samtidige opplastinger med samme navn beholder hver sin original', async () => {
  const rot = await mkdtemp(join(tmpdir(), 'bilder-original-'));
  try {
    const lager = new Storage(rot);
    const dato = new Date('2026-01-02T00:00:00Z');
    const filer = await Promise.all(Array.from({ length: 32 }, async (_, i) => {
      const fra = join(rot, String(i));
      await writeFile(fra, String(i));
      return lager.lagreOriginal(fra, 'bruker', dato, 'samme.jpg');
    }));
    expect(new Set(filer).size).toBe(filer.length);
    for (const [i, fil] of filer.entries()) expect(await readFile(fil, 'utf8')).toBe(String(i));
  } finally {
    await rm(rot, { recursive: true, force: true });
  }
});
