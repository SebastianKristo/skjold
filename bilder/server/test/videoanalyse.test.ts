import { lokal } from '../src/analyseLokal.js';
import { it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { tider, scener, tale, harTale, transkriber, Vent } from '../src/videoanalyse.js';

it('setter tak og dekker hele tidslinjen', () => {
  expect(tider(60000)).toHaveLength(12);
  expect(tider(3600000).at(-1)).toBeGreaterThan(3300000);
  expect(() => tider(0)).toThrow();
});
it('blokkerer eksterne adresser og oppdager stillhet lokalt', async () => {
  for (const u of ['https://example.org', 'http://172.32.1.1', 'http://127.0.0.1@example.org'])
    expect(() => lokal(u)).toThrow();
  expect(lokal('http://192.168.1.20/tale').pathname).toBe('/tale');
  expect(await harTale(Buffer.alloc(960000))).toBe(false);
  await expect(transkriber(Buffer.alloc(9600), 'http://127.0.0.1:1')).rejects.toBeInstanceOf(Vent);
});
it.runIf(process.env.BILDER_TEST_FFMPEG === '1')(
  'leser ett minutt uten tale, avviser ødelagt video og rydder opp',
  async () => {
    const dir = await mkdtemp(join(tmpdir(), 'bilder-test-'));
    const path = join(dir, 'test.mp4');
    try {
      execFileSync('ffmpeg', [
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'testsrc2=s=640x360:r=5:d=60',
        '-f',
        'lavfi',
        '-i',
        'anullsrc=r=16000:cl=mono',
        '-shortest',
        '-t',
        '60',
        '-c:v',
        'mpeg4',
        path,
      ]);
      const start = performance.now();
      const tiderMs: number[] = [];
      let bilde = '';
      await scener(path, async (file, ms) => {
        bilde = file;
        tiderMs.push(ms);
        expect((await stat(file)).size).toBeGreaterThan(0);
      });
      expect(tiderMs).toHaveLength(12);
      await expect(stat(bilde)).rejects.toThrow();
      expect(await tale(path, 'http://127.0.0.1:1', async () => {})).toEqual([]);
      console.log('Video ms og byte', performance.now() - start, (await stat(path)).size);
      await writeFile(path, 'ikke en film');
      await expect(scener(path, async () => {})).rejects.toThrow();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
  60000,
);
