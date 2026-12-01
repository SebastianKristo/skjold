import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { lesExif } from '../src/bildeinfo.js';
import { makeApp, setupAdmin, type TestApp } from './helpers.js';

describe('bildeinfo til visningen', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await makeApp();
    await setupAdmin(t);
  });
  afterAll(async () => t.stop());

  const info = async (id: string) => t.app.f.inject({ method: 'GET', url: `/api/files/bildeinfo?id=${id}`, headers: { authorization: `Bearer ${t.token}` } });

  it('leser størrelse, kamera, eksponering og dato fra et JPEG', async () => {
    const jpg = await sharp({ create: { width: 64, height: 48, channels: 3, background: '#d9a441' } })
      .withExif({
        IFD0: { Make: 'Kamerafabrikken', Model: 'Kamerafabrikken K1' },
        IFD2: { DateTimeOriginal: '2026:07:14 18:32:05', OffsetTimeOriginal: '+02:00', ExposureTime: '1/250', FNumber: '18/10', ISOSpeedRatings: '100', FocalLength: '26/1' },
      })
      .jpeg()
      .toBuffer();
    const up = await t.put('/api/files/upload?path=/ferie.jpg', jpg);
    const r = await info(up.json.id);
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({
      width: 64, height: 48, taken: '2026-07-14T18:32:05', offset: '+02:00', make: 'Kamerafabrikken', model: 'K1',
      aperture: 1.8, shutter: '1/250', focalLength: 26, iso: 100,
    });
  });

  it('gir tomme felt for andre filer', async () => {
    const up = await t.put('/api/files/upload?path=/notat.txt', 'hei');
    expect((await info(up.json.id)).json()).toMatchObject({ width: null, taken: null, make: null });
  });

  it('tåler ødelagte EXIF-data', () => {
    expect(lesExif(Buffer.from('Exif\0\0MM\0*\0\0\xff\xff\xff\xff', 'latin1'))).toMatchObject({ make: null, taken: null });
    expect(lesExif(Buffer.alloc(3))).toEqual({});
  });
});
