import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeApp, setupAdmin, type TestApp } from './helpers.js';

/** Filtre og sortering i tidslinjen og søket (bibliotekFilter.ts). */
let t: TestApp;
let owner: string;

type Rad = {
  name: string; type?: 'image' | 'video'; mime?: string; make?: string; model?: string; lens?: string;
  w?: number; h?: number; size?: number; date: string; added: string; fav?: boolean; lat?: number;
};

beforeAll(async () => {
  t = await makeApp();
  owner = (await setupAdmin(t)).user.id;
  const rows: Rad[] = [
    { name: 'IMG_0001.HEIC', mime: 'image/heic', make: 'Apple', model: 'iPhone 16', lens: 'iPhone 16 back camera 6.86mm f/1.78', w: 4032, h: 3024, size: 3_000_000, date: '2025-06-01', added: '2026-01-05', lat: 59.9 },
    { name: 'IMG_0002.PNG', mime: 'image/png', w: 1179, h: 2556, size: 900_000, date: '2025-06-02', added: '2026-01-04' },
    { name: 'Screenshot_20250603-101500.png', mime: 'image/png', w: 1080, h: 2400, size: 500_000, date: '2025-06-03', added: '2026-01-03' },
    { name: 'Skjermbilde 2025-07-01 kl. 10.00.00.png', mime: 'image/png', w: 2880, h: 1800, size: 1_200_000, date: '2025-07-01', added: '2026-01-02' },
    { name: 'Simulator Screen Shot - iPhone 16 - 2025-07-02.jpg', mime: 'image/jpeg', w: 1179, h: 2556, size: 400_000, date: '2025-07-02', added: '2026-01-01' },
    { name: 'IMG_0003.HEIC', mime: 'image/heic', make: 'Apple', model: 'iPhone 16', lens: 'iPhone 16 front camera 2.69mm f/1.9', w: 3024, h: 4032, size: 2_000_000, date: '2025-07-03', added: '2025-12-31', fav: true },
    { name: 'DSC_0100.NEF', mime: 'image/x-nikon-nef', make: 'Nikon', model: 'Z6', w: 6048, h: 4024, size: 25_000_000, date: '2024-03-01', added: '2025-12-30', lat: 60.1 },
    { name: 'PANO_20240401.jpg', mime: 'image/jpeg', make: 'Google', model: 'Pixel 8', w: 9000, h: 3000, size: 8_000_000, date: '2024-04-01', added: '2025-12-29', lat: 61 },
    { name: 'VID_0001.mp4', type: 'video', mime: 'video/mp4', make: 'Apple', model: 'iPhone 16', w: 1920, h: 1080, size: 40_000_000, date: '2024-05-01', added: '2025-12-28', lat: 59 },
    { name: 'tegning.png', mime: 'image/png', make: 'Apple', model: 'iPad', w: 2048, h: 1536, size: 100_000, date: '2024-06-01', added: '2025-12-27', lat: 58 },
  ];
  for (const [i, r] of rows.entries()) {
    await t.ctx.sql.query(
      `INSERT INTO assets (owner_id, type, original_path, original_name, mime_type, checksum, camera_make, camera_model, lens, width, height,
         file_size, taken_at, local_taken_at, created_at, is_favorite, lat)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::timestamptz, $13::timestamp, $14::timestamptz, $15, $16)`,
      [owner, r.type ?? 'image', `/bilder/${r.name}`, r.name, r.mime ?? null, `filter-${i}`, r.make ?? null, r.model ?? null, r.lens ?? null,
        r.w ?? null, r.h ?? null, r.size ?? 0, r.date, r.added, r.fav ?? false, r.lat ?? null],
    );
  }
});
afterAll(async () => t.stop());

/** Alle bildene i tidslinjen, i rekkefølgen den viser dem. */
async function tidslinje(query: string): Promise<string[]> {
  const b = await t.api('GET', `/api/timeline/buckets?${query}`);
  expect(b.status).toBe(200);
  const ut: string[] = [];
  for (const x of b.json as { bucket: string; count: number }[]) {
    const r = await t.api('GET', `/api/timeline/bucket?bucket=${encodeURIComponent(x.bucket)}&${query}`);
    expect(r.status).toBe(200);
    expect(r.json.length).toBe(x.count);
    ut.push(...(r.json as { original_name: string }[]).map((a) => a.original_name));
  }
  return ut;
}

describe('filtre', () => {
  it('skjermbilder: filnavn, og PNG uten kamera', async () => {
    expect((await tidslinje('filter=screenshot')).sort()).toEqual([
      'IMG_0002.PNG',
      'Screenshot_20250603-101500.png',
      'Simulator Screen Shot - iPhone 16 - 2025-07-02.jpg',
      'Skjermbilde 2025-07-01 kl. 10.00.00.png',
    ]);
  });

  it('bilder, videoer, selfier, favoritter, RAW, panorama og uten sted', async () => {
    expect(await tidslinje('filter=video')).toEqual(['VID_0001.mp4']);
    expect((await tidslinje('filter=image')).length).toBe(9);
    expect(await tidslinje('filter=selfie')).toEqual(['IMG_0003.HEIC']);
    expect(await tidslinje('filter=favorite')).toEqual(['IMG_0003.HEIC']);
    expect(await tidslinje('filter=raw')).toEqual(['DSC_0100.NEF']);
    expect(await tidslinje('filter=panorama')).toEqual(['PANO_20240401.jpg']);
    expect((await tidslinje('filter=no_location')).sort()).toEqual([
      'IMG_0002.PNG', 'IMG_0003.HEIC', 'Screenshot_20250603-101500.png',
      'Simulator Screen Shot - iPhone 16 - 2025-07-02.jpg', 'Skjermbilde 2025-07-01 kl. 10.00.00.png',
    ]);
    expect((await tidslinje('filter=all')).length).toBe(10);
  });

  it('ukjent filter eller sortering gir 400', async () => {
    expect((await t.api('GET', '/api/timeline/buckets?filter=tull')).status).toBe(400);
    expect((await t.api('GET', '/api/timeline/buckets?sort=tull')).status).toBe(400);
  });

  it('søket kan filtrere på skjermbilder', async () => {
    const r = await t.api('GET', '/api/search?filter=screenshot');
    expect(r.status).toBe(200);
    expect(r.json.length).toBe(4);
    const r2 = await t.api('GET', '/api/search?type=screenshot');
    expect(r2.json.length).toBe(4);
  });
});

describe('sortering', () => {
  it('nyeste og eldste først', async () => {
    const ny = await tidslinje('sort=newest');
    expect(ny[0]).toBe('IMG_0003.HEIC');
    expect(ny.at(-1)).toBe('DSC_0100.NEF');
    expect(await tidslinje('sort=oldest')).toEqual([...ny].reverse());
  });

  it('sist lagt til', async () => {
    const r = await tidslinje('sort=added');
    expect(r[0]).toBe('IMG_0001.HEIC');
    expect(r.at(-1)).toBe('tegning.png');
  });

  it('størrelse og navn deles i sider', async () => {
    const b = await t.api('GET', '/api/timeline/buckets?sort=size');
    expect(b.json).toEqual([{ bucket: 'side-1', count: 10 }]);
    const s = await tidslinje('sort=size');
    expect(s[0]).toBe('VID_0001.mp4');
    expect(s.at(-1)).toBe('tegning.png');
    const n = await tidslinje('sort=name&filter=screenshot');
    expect(n).toEqual([
      'IMG_0002.PNG',
      'Screenshot_20250603-101500.png',
      'Simulator Screen Shot - iPhone 16 - 2025-07-02.jpg',
      'Skjermbilde 2025-07-01 kl. 10.00.00.png',
    ]);
    // Sider bare med størrelse eller navn.
    expect((await t.api('GET', '/api/timeline/bucket?bucket=side-1')).status).toBe(400);
  });
});

it('viser bare forhåndsbilder som hører til den filtrerte måneden, i samme rekkefølge', async () => {
  const query = 'filter=screenshot&sort=oldest';
  const svar = await t.api('GET', '/api/timeline/buckets?previews=true&' + query);
  expect(svar.status).toBe(200);
  expect(svar.json.length).toBeGreaterThan(0);
  for (const b of svar.json) {
    const r = await t.api('GET', '/api/timeline/bucket?bucket=' + b.bucket + '&' + query);
    expect(b.count).toBe(r.json.length);
    expect(b.previews.map((a: { id: string }) => a.id)).toEqual(r.json.map((a: { id: string }) => a.id));
  }
});

it('begrenser en lang måned til 36 ulike forhåndsbilder fra første til siste bilde', async () => {
  await t.ctx.sql.query(
    `INSERT INTO assets (owner_id, type, original_path, original_name, checksum, file_size, local_taken_at)
     SELECT $1, 'image', '/spor/' || i, 'spor' || i, 'spor-' || i, 10, timestamp '2010-01-01' + i * interval '1 minute'
     FROM generate_series(1, 200) i`, [owner]);
  try {
    const svar = await t.api('GET', '/api/timeline/buckets?previews=true');
    const b = svar.json.find((x: { bucket: string }) => x.bucket === '2010-01');
    const r = await t.api('GET', '/api/timeline/bucket?bucket=2010-01');
    expect(b.count).toBe(200);
    const ids = b.previews.map((a: { id: string }) => a.id);
    expect(ids.length).toBe(36);
    expect(new Set(ids).size).toBe(36);
    expect(ids[0]).toBe(r.json[0].id);
    expect(ids.at(-1)).toBe(r.json.at(-1).id);
  } finally {
    await t.ctx.sql.query("DELETE FROM assets WHERE owner_id = $1 AND original_path LIKE '/spor/%'", [owner]);
  }
});
