import { ExifDateTime } from 'exiftool-vendored';
import { describe, expect, it } from 'vitest';
import { Geocoder } from '../src/geocode.js';
import { cronMatches, excluded } from '../src/library.js';
import { parseTags } from '../src/media/exif.js';
import { splitSql } from '../src/db.js';
import { parsePathMap } from '../src/config.js';
import { iou } from '../src/faces.js';
import { Storage } from '../src/storage.js';

describe('omvendt geokoding (innebygd GeoNames-utdrag)', () => {
  const g = Geocoder.load();
  it('har mange steder', () => expect(g.size).toBeGreaterThan(40_000));
  it('finner norske og utenlandske byer', () => {
    expect(g.lookup(59.9139, 10.7522)).toEqual({ city: 'Oslo', country: 'Norge' });
    expect(g.lookup(69.6496, 18.956)).toEqual({ city: 'Tromsø', country: 'Norge' });
    expect(g.lookup(48.8566, 2.3522)).toEqual({ city: 'Paris', country: 'Frankrike' });
    expect(g.lookup(-33.8688, 151.2093).country).toBe('Australia');
  });
  it('gir bare land langt fra byer, og ingenting midt på havet', () => {
    expect(g.lookup(0, -30)).toEqual({ city: null, country: null });
    expect(g.lookup(NaN, 0)).toEqual({ city: null, country: null });
  });
  it('kan lese GeoNames-formatet', () => {
    const line = ['1', 'Testby', 'Testby', '', '61.5', '9.5', 'P', 'PPL', 'NO', '', '', '', '', '', '1200'].join('\t');
    expect(Geocoder.fromText(line).lookup(61.51, 9.49)).toEqual({ city: 'Testby', country: 'Norge' });
  });
});

describe('EXIF', () => {
  it('tolker dato med tidssone, GPS med referanse og høykant', () => {
    const m = parseTags({
      DateTimeOriginal: new ExifDateTime(2024, 7, 14, 12, 30, 0, 0, 120, '2024:07:14 12:30:00+02:00'),
      GPSLatitude: 33.86,
      GPSLatitudeRef: 'S',
      GPSLongitude: 151.2,
      GPSLongitudeRef: 'E',
      ImageWidth: 4000,
      ImageHeight: 3000,
      Orientation: 6,
      Make: 'Apple',
      Model: 'iPhone 15',
      ExposureTime: '1/125',
      FNumber: 1.8,
      ISO: 50,
    } as any);
    expect(m.taken_at?.toISOString()).toBe('2024-07-14T10:30:00.000Z');
    expect(m.local_taken_at).toBe('2024-07-14 12:30:00');
    expect([m.lat, m.lon]).toEqual([-33.86, 151.2]);
    expect([m.width, m.height]).toEqual([3000, 4000]);
    expect(m).toMatchObject({ camera_make: 'Apple', shutter: '1/125', aperture: 1.8, iso: 50 });
  });
  it('uten dato brukes filens endringstid, og 0,0 er ingen posisjon', () => {
    const mtime = new Date('2020-01-02T03:04:05Z');
    const m = parseTags({ GPSLatitude: 0, GPSLongitude: 0 } as any, mtime);
    expect(m.taken_at).toEqual(mtime);
    expect(m.lat).toBeNull();
  });
});

describe('biblioteker', () => {
  it('utelater mønstre', () => {
    expect(excluded('ferie/@eaDir/a.jpg', ['@eaDir'])).toBe(true);
    expect(excluded('ferie/a.jpg', ['@eaDir'])).toBe(false);
    expect(excluded('tmp/x/a.jpg', ['tmp/**'])).toBe(true);
    expect(excluded('a/Thumbs.db', ['*.db'])).toBe(true);
  });
  it('enkel cron', () => {
    const d = new Date(2026, 10, 29, 3, 0); // søndag 29. november kl. 03:00
    expect(cronMatches('0 3 * * *', d)).toBe(true);
    expect(cronMatches('*/15 * * * *', d)).toBe(true);
    expect(cronMatches('0 4 * * *', d)).toBe(false);
    expect(cronMatches('0 3 * * 0', d)).toBe(true);
    expect(cronMatches('0 3 * * 7', d)).toBe(true);
    expect(cronMatches('0 3 * * 1-5', d)).toBe(false);
    expect(cronMatches('tull', d)).toBe(false);
  });
});

describe('småting', () => {
  it('deler SQL-migrasjoner', () => expect(splitSql('CREATE A;\n-- kommentar\nCREATE B;\n')).toEqual(['CREATE A', 'CREATE B']));
  it('leser stioversettelse fra miljøvariabel', () =>
    expect(parsePathMap('/usr/src/app/upload=/immich, /a=/b')).toEqual([{ from: '/usr/src/app/upload', to: '/immich' }, { from: '/a', to: '/b' }]));
  it('overlapp mellom bokser', () => {
    expect(iou([0, 0, 1, 1], [0, 0, 1, 1])).toBe(1);
    expect(iou([0, 0, 0.5, 0.5], [0.5, 0.5, 1, 1])).toBe(0);
  });
  it('sletter bare filer under UPLOAD_DIR', () => {
    const s = new Storage('/data/upload');
    expect(s.owns('/data/upload/u/2024/01/a.jpg')).toBe(true);
    expect(s.owns('/data/upload/../bilder/a.jpg')).toBe(false);
    expect(s.owns('/immich/library/a.jpg')).toBe(false);
  });
});

describe('findLocal (Immich-stier)', async () => {
  const { findLocal } = await import('../src/immich.js');
  const filer = new Set(['/immich/library/admin/2023/07/a.jpg', '/bib/admin/2023/b.jpg']);
  const finnes = (f: string) => filer.has(f);

  it('finner filen når hele Immich-mappen (/data) er montert som /immich', () => {
    const r = findLocal('/data/library/admin/2023/07/a.jpg', [], '/immich', finnes);
    expect(r.path).toBe('/immich/library/admin/2023/07/a.jpg');
    expect(r.learned).toEqual({ from: '/data', to: '/immich' });
  });

  it('finner filen når bare library-mappen er montert', () => {
    const r = findLocal('/data/library/admin/2023/b.jpg', [], '/bib', finnes);
    expect(r.path).toBe('/bib/admin/2023/b.jpg');
    expect(r.learned).toEqual({ from: '/data/library', to: '/bib' });
  });

  it('eldre Immich (/usr/src/app/upload) og en oversettelse som allerede virker', () => {
    expect(findLocal('/usr/src/app/upload/library/admin/2023/07/a.jpg', [], '/immich', finnes).path).toBe('/immich/library/admin/2023/07/a.jpg');
    const r = findLocal('/x/admin/2023/b.jpg', [{ from: '/x', to: '/bib' }], '/immich', finnes);
    expect(r).toEqual({ path: '/bib/admin/2023/b.jpg' });
  });

  it('gir den oversatte stien tilbake når ingenting finnes', () => {
    expect(findLocal('/data/library/admin/c.jpg', [], '/immich', finnes)).toEqual({ path: '/data/library/admin/c.jpg' });
  });
});
