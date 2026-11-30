import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeApp, setupAdmin, type TestApp } from './helpers.js';

/** Søketypene i /api/search: smart (standard), filnavn, beskrivelse og sti. Uten ML. */
let t: TestApp;
let owner: string;

beforeAll(async () => {
  t = await makeApp();
  owner = (await setupAdmin(t)).user.id;
  const rows = [
    { path: '/bilder/2024/Hytta/IMG_0001.jpg', name: 'IMG_0001.jpg', desc: 'Middag på hytta', date: '2024-07-01' },
    { path: '/bilder/2024/Hytta/IMG_0002.jpg', name: 'IMG_0002.jpg', desc: null, date: '2024-07-02' },
    { path: '/bilder/2025/Bryllup/hytta-kake.jpg', name: 'hytta-kake.jpg', desc: 'Kaken', date: '2025-05-10' },
    { path: '/bilder/2025/Bryllup/DSC_100.jpg', name: 'DSC_100.jpg', desc: 'Første dans', date: '2025-05-10' },
  ];
  for (const [i, r] of rows.entries()) {
    await t.ctx.sql.query(
      `INSERT INTO assets (owner_id, type, original_path, original_name, description, checksum, taken_at, local_taken_at)
       VALUES ($1, 'image', $2, $3, $4, $5, $6::timestamptz, $6::timestamp)`,
      [owner, r.path, r.name, r.desc, `sjekk-${i}`, r.date],
    );
  }
});
afterAll(async () => t.stop());

const names = (r: { json: { original_name: string }[] }) => r.json.map((a) => a.original_name).sort();

describe('søketype', () => {
  it('filnavn treffer bare filnavnet', async () => {
    const r = await t.api('GET', '/api/search?q=hytta&search_type=filename');
    expect(r.status).toBe(200);
    expect(names(r)).toEqual(['hytta-kake.jpg']);
    expect(names(await t.api('GET', '/api/search?q=img_&search_type=filnavn'))).toEqual(['IMG_0001.jpg', 'IMG_0002.jpg']);
  });

  it('beskrivelse treffer bare beskrivelsen', async () => {
    expect(names(await t.api('GET', '/api/search?q=hytta&search_type=description'))).toEqual(['IMG_0001.jpg']);
  });

  it('sti treffer mappen', async () => {
    expect(names(await t.api('GET', '/api/search?q=Bryllup&search_type=path'))).toEqual(['DSC_100.jpg', 'hytta-kake.jpg']);
    // Filtrene virker også her.
    expect(names(await t.api('GET', '/api/search?q=bilder&search_type=path&from=2025-01-01'))).toEqual(['DSC_100.jpg', 'hytta-kake.jpg']);
  });

  it('smart (standard) treffer filnavn og beskrivelse', async () => {
    expect(names(await t.api('GET', '/api/search?q=hytta'))).toEqual(['IMG_0001.jpg', 'hytta-kake.jpg']);
    expect(names(await t.api('GET', '/api/search?q=hytta&search_type=smart'))).toEqual(['IMG_0001.jpg', 'hytta-kake.jpg']);
  });

  it('ukjent søketype gir 400', async () => {
    const r = await t.api('GET', '/api/search?q=hytta&search_type=lyd');
    expect(r.status).toBe(400);
    expect(r.json.error).toContain('søketype');
  });
});
