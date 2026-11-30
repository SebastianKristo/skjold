import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeApp, setupAdmin, type TestApp } from './helpers.js';

const has = (cmd: string) => {
  try {
    execFileSync(cmd, ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    try {
      execFileSync(cmd, ['-v'], { stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  }
};

/** En liten, gyldig PDF med én side (pdftoppm tåler at xref-tabellen mangler). */
const PDF = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Contents 4 0 R >> endobj
4 0 obj << /Length 44 >> stream
1 0.8 0.4 rg 10 10 180 80 re f
endstream endobj
trailer << /Root 1 0 R >>
%%EOF`;

describe('miniatyrer av video og PDF', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await makeApp();
    await setupAdmin(t);
  });
  afterAll(async () => t.stop());

  const thumb = async (id: string) => t.app.f.inject({ method: 'GET', url: `/api/thumb?id=${id}&size=256`, headers: { authorization: `Bearer ${t.token}` } });

  it.skipIf(!has('ffmpeg'))('video (ffmpeg)', async () => {
    const out = join(t.dir, 'klipp.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=5', '-t', '2', '-pix_fmt', 'yuv420p', out]);
    const up = await t.put('/api/files/upload?path=/klipp.mp4', readFileSync(out));
    expect(up.json).toMatchObject({ mime: 'video/mp4', has_thumb: true });
    const r = await thumb(up.json.id);
    expect(r.statusCode).toBe(200);
    expect((await sharp(r.rawPayload).metadata()).format).toBe('webp');
  });

  it.skipIf(!has('pdftoppm'))('PDF (pdftoppm)', async () => {
    const up = await t.put('/api/files/upload?path=/side.pdf', PDF);
    expect(up.json).toMatchObject({ mime: 'application/pdf', has_thumb: true });
    const r = await thumb(up.json.id);
    expect(r.statusCode).toBe(200);
    const m = await sharp(r.rawPayload).metadata();
    expect(m.format).toBe('webp');
    expect(m.width).toBe(256);
  });

  it('ødelagt bilde gir 404, ikke feil', async () => {
    const up = await t.put('/api/files/upload?path=/feil.jpg', 'ikke et bilde');
    expect((await thumb(up.json.id)).statusCode).toBe(404);
  });
});
