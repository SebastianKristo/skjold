import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeApp, setupAdmin, type TestApp } from './helpers.js';

/** «days» i /api/timeline/buckets: antall bilder per dag, slik appen deler dem, i samme rekkefølge som /bucket. */
let t: TestApp;
let owner: string;

/** Slik appen deler bildene i en måned i dager: fortløpende bilder med samme dag i enhetens tidssone. */
function lop(tider: string[], tz: string): number[] {
  const dag = (iso: string) => new Intl.DateTimeFormat('sv-SE', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
  const ut: number[] = [];
  let forrige = '';
  for (const iso of tider) { const d = dag(iso); if (d === forrige) ut[ut.length - 1]!++; else ut.push(1); forrige = d; }
  return ut;
}

beforeAll(async () => {
  t = await makeApp();
  owner = (await setupAdmin(t)).user.id;
  // [tatt (UTC), lokal tid på bildet]
  const bilder: [string, string][] = [
    ['2024-12-24T17:00:00Z', '2024-12-24 18:00:00'], ['2024-12-24T16:00:00Z', '2024-12-24 17:00:00'], ['2024-12-24T10:00:00Z', '2024-12-24 11:00:00'],
    ['2024-12-23T23:30:00Z', '2024-12-24 00:30:00'], // Etter midnatt i Oslo, før midnatt i UTC.
    ['2024-12-20T12:00:00Z', '2024-12-20 13:00:00'],
    ['2024-12-01T09:00:00Z', '2024-12-01 10:00:00'], ['2024-12-01T08:00:00Z', '2024-12-01 09:00:00'],
    ['2024-07-10T03:00:00Z', '2024-07-09 20:00:00'], // Tatt i Los Angeles kvelden før.
    ['2024-07-09T10:00:00Z', '2024-07-09 12:00:00'],
  ];
  for (const [i, [tatt, lokal]] of bilder.entries()) {
    await t.ctx.sql.query(
      `INSERT INTO assets (owner_id, type, original_path, original_name, checksum, taken_at, local_taken_at)
       VALUES ($1, 'image', $2, $2, $3, $4::timestamptz, $5::timestamp)`, [owner, `b${i}.jpg`, `s${i}`, tatt, lokal]);
  }
});
afterAll(async () => t.stop());

const hent = (ekstra = '') => t.api('GET', '/api/timeline/buckets?size=month&previews=true' + ekstra);

describe('days i /api/timeline/buckets', () => {
  it('uten tz er svaret som før', async () => {
    const r = await hent();
    expect(r.status).toBe(200);
    expect(r.json.map((b: any) => [b.bucket, b.count])).toEqual([['2024-12', 7], ['2024-07', 2]]);
    expect(r.json.every((b: any) => !('days' in b))).toBe(true);
  });

  it('gir antall per dag i enhetens tidssone, og summen er antallet i måneden', async () => {
    for (const tz of ['Europe/Oslo', 'UTC', 'America/Los_Angeles']) {
      for (const sort of ['', '&sort=oldest']) {
        const r = await hent(`&tz=${encodeURIComponent(tz)}${sort}`);
        expect(r.status, tz).toBe(200);
        for (const b of r.json) {
          const rekke = (await t.api('GET', `/api/timeline/bucket?bucket=${b.bucket}${sort}`)).json as { taken_at: string }[];
          expect(b.days, `${tz} ${b.bucket}${sort}`).toEqual(lop(rekke.map((a) => a.taken_at), tz));
          expect(b.days.reduce((n: number, d: number) => n + d, 0)).toBe(b.count);
          expect(b.previews.length).toBe(b.count);
        }
      }
    }
    expect((await hent('&tz=Europe/Oslo')).json[0].days).toEqual([4, 1, 2]);
    expect((await hent('&tz=UTC')).json[0].days).toEqual([3, 1, 1, 2]);
  });

  it('ukjent eller ugyldig tz gir svaret uten days', async () => {
    for (const tz of ['Mars/Olympus', "Europe/Oslo'; DROP TABLE assets;--", '', '../etc']) {
      const r = await hent('&tz=' + encodeURIComponent(tz));
      expect(r.status, tz).toBe(200);
      expect(r.json.map((b: any) => b.count)).toEqual([7, 2]);
      expect(r.json.every((b: any) => !('days' in b))).toBe(true);
    }
  });

  it('tar ikke med en annen brukers bilder', async () => {
    const id = (await t.api('POST', '/api/admin/users', { email: 'kari@eksempel.no', name: 'Kari', password: 'kari-passord' })).json.id;
    await t.ctx.sql.query(`INSERT INTO assets (owner_id, type, original_path, original_name, checksum, taken_at, local_taken_at)
      VALUES ($1, 'image', 'k.jpg', 'k.jpg', 'k', '2024-12-24T12:00:00Z', '2024-12-24 13:00:00')`, [id]);
    expect((await hent('&tz=Europe/Oslo')).json[0]).toMatchObject({ count: 7, days: [4, 1, 2] });
  });
});
