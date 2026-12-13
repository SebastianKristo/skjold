import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { kodeProblem, kodeType, NOKKEL_MS, nøkkelVarighet } from '../src/folders.js';
import { fakeMl, makeApp, makeImage, setupAdmin, type TestApp } from './helpers.js';

/**
 * Låst mappe (passord eller PIN-kode, «Lås nå», tidsbegrenset opplåsing). Bildene i en låst mappe skal aldri lekke:
 * ikke i tidslinjen, søk, kart, minner, album, delte lenker eller som miniatyrer til andre, og ikke til eieren uten
 * gyldig nøkkel.
 */
let t: TestApp;
let ml: Awaited<ReturnType<typeof fakeMl>>;
const låst: string[] = [];
let fri = '';
let mappe = '';
let albumId = '';

beforeAll(async () => {
  ml = await fakeMl();
  t = await makeApp({ mlUrl: ml.url });
  await setupAdmin(t);
  const src = join(t.dir, 'kilde');
  mkdirSync(src, { recursive: true });
  for (let i = 0; i < 3; i++) {
    const p = await makeImage(src, `HEMMELIG_${i}.jpg`, { seed: 70 + i, date: '2024:05:17 12:00:00' });
    const id = (await t.upload(readFileSync(p), `HEMMELIG_${i}.jpg`)).json.id;
    if (i < 2) låst.push(id); else fri = id;
  }
  await t.ctx.jobs.drain();
  // Albumet har bildene før de flyttes til den låste mappa.
  albumId = (await t.api('POST', '/api/albums', { name: 'Tur', asset_ids: [...låst, fri] })).json.id;
  const r = await t.api('POST', '/api/private-folders', { name: 'Hvelvet', require_unlock: true, pin: 'sterkt passord', lock_type: 'password', asset_ids: låst });
  expect(r.status).toBe(200);
  expect(r.json).toMatchObject({ lock_type: 'password', has_pin: true, require_unlock: true });
  mappe = r.json.id;
  await t.ctx.jobs.drain();
});
afterAll(async () => {
  await t.stop();
  await ml.close();
});

const lås = (body: object) => t.api('POST', `/api/private-folders/${mappe}/unlock`, body);
const ids = (rows: any[]) => rows.map((a: any) => a.id);

describe('koden', () => {
  it('PIN-kode eller passord, med krav', () => {
    expect(kodeType('1234')).toBe('pin');
    expect(kodeType('hemmelig')).toBe('password');
    expect(kodeType('123456789')).toBe('password');
    expect(kodeType('1234', 'password')).toBe('password');
    expect(kodeProblem('12', 'pin')).toMatch(/4 til 8/);
    expect(kodeProblem('abcd', 'password')).toMatch(/minst 6/);
    expect(kodeProblem('abcdef', 'password')).toBeNull();
    expect(nøkkelVarighet(5)).toBe(5 * 60_000);
    expect(nøkkelVarighet(999)).toBe(NOKKEL_MS);
    expect(nøkkelVarighet(undefined)).toBe(NOKKEL_MS);
  });

  it('for kort passord og PIN-kode med bokstaver avvises', async () => {
    expect((await t.api('POST', '/api/private-folders', { name: 'X', pin: 'kort', lock_type: 'password' })).status).toBe(400);
    expect((await t.api('POST', '/api/private-folders', { name: 'X', pin: '12ab', lock_type: 'pin' })).status).toBe(400);
  });

  it('koden lagres som scrypt-hash, aldri i klartekst', async () => {
    const [fo] = await t.ctx.sql.query<{ pin_hash: string }>('SELECT pin_hash FROM folders WHERE id = $1', [mappe]);
    expect(fo.pin_hash).toMatch(/^scrypt\$32768\$/);
    expect(fo.pin_hash).not.toContain('sterkt passord');
  });
});

describe('låst innhold lekker ikke', () => {
  it('ikke i tidslinjen, søk, kart, minner, utforsk eller album', async () => {
    const buckets = (await t.api('GET', '/api/timeline/buckets')).json as { bucket: string }[];
    const alle: string[] = [];
    for (const b of buckets) alle.push(...ids((await t.api('GET', `/api/timeline/bucket?bucket=${b.bucket}`)).json));
    expect(alle).toContain(fri);
    for (const id of låst) expect(alle).not.toContain(id);
    const søk = (await t.api('GET', '/api/search?q=HEMMELIG')).json;
    const funnet = JSON.stringify(søk);
    for (const id of låst) expect(funnet).not.toContain(id);
    for (const url of ['/api/map/markers', '/api/memories', '/api/explore', `/api/albums/${albumId}`, '/api/albums']) {
      const body = JSON.stringify((await t.api('GET', url)).json);
      for (const id of låst) expect(body, url).not.toContain(id);
    }
  });

  it('ikke i delte lenker eller som miniatyrer til andre', async () => {
    expect((await t.api('POST', '/api/shared-links', { asset_ids: [låst[0]] })).status).toBe(400);
    const lenke = (await t.api('POST', '/api/shared-links', { album_id: albumId })).json;
    const delt = (await t.api('GET', `/api/shared/${lenke.key}`, undefined, '')).json;
    expect(ids(delt.assets)).toEqual([fri]);
    for (const kind of ['thumb', 'preview', 'original', 'video']) {
      expect((await t.api('GET', `/api/shared/${lenke.key}/assets/${låst[0]}/${kind}`, undefined, '')).status).toBe(404);
    }
    // En annen bruker som er med i albumet (partnerdeling), får 404 på alt i mappa, også med en gyldig nøkkel.
    const annen = (await t.api('POST', '/api/admin/users', { email: 'partner@eksempel.no', password: 'partner-passord-1' })).json;
    const tok = (await t.api('POST', '/api/auth/login', { email: 'partner@eksempel.no', password: 'partner-passord-1' })).json.token;
    await t.api('PUT', `/api/albums/${albumId}/members`, { members: [{ user_id: annen.id }] });
    const key = (await lås({ pin: 'sterkt passord' })).json.key;
    for (const kind of ['', '/thumb', '/preview', '/original']) {
      expect((await t.api('GET', `/api/assets/${låst[0]}${kind}?mk=${key}`, undefined, tok)).status, kind).toBe(404);
    }
    expect((await t.api('GET', `/api/assets/${fri}/thumb`, undefined, tok)).status).toBe(200);
    expect((await t.api('GET', `/api/private-folders/${mappe}?mk=${key}`, undefined, tok)).status).toBe(404);
    expect((await t.api('POST', `/api/private-folders/${mappe}/lock`, {}, tok)).status).toBe(404);
  });

  it('eieren får 403 på miniatyrer og innhold uten nøkkel', async () => {
    for (const kind of ['/thumb', '/preview', '/original', '/video']) {
      expect((await t.api('GET', `/api/assets/${låst[1]}${kind}`)).status, kind).toBe(403);
    }
    expect((await t.api('GET', `/api/private-folders/${mappe}`)).status).toBe(403);
    const liste = (await t.api('GET', '/api/private-folders')).json.find((f: any) => f.id === mappe);
    expect(liste).toMatchObject({ cover_asset_id: null, lock_type: 'password' });
  });
});

describe('opplåsing', () => {
  it('feil passord gir 401, riktig gir en nøkkel', async () => {
    const feil = await lås({ pin: 'feil passord' });
    expect(feil.status).toBe(401);
    expect(feil.json.error).toMatch(/Feil passord for mappa/);
    const ok = await lås({ pin: 'sterkt passord' });
    expect(ok.status).toBe(200);
    expect((await t.api('GET', `/api/private-folders/${mappe}?mk=${ok.json.key}`)).json.assets).toHaveLength(2);
  });

  it('økta utløper: kort opplåsing og utløpt nøkkel', async () => {
    const r = await lås({ pin: 'sterkt passord', minutes: 1 });
    const varer = Date.parse(r.json.expires_at) - Date.now();
    expect(varer).toBeGreaterThan(30_000);
    expect(varer).toBeLessThanOrEqual(60_000);
    const fo = (await t.ctx.sql.query<any>('SELECT * FROM folders WHERE id = $1', [mappe]))[0];
    const me = (await t.api('GET', '/api/me')).json.id;
    expect(t.laas.gyldig([r.json.key], me, fo)).toBe(true);
    expect(t.laas.gyldig([r.json.key], me, fo, Date.now() + 61_000)).toBe(false);
    // En nøkkel utstedt for lenge siden virker ikke.
    const gammel = t.laas.utsted(me, fo, Date.now() - NOKKEL_MS - 1000).key;
    expect((await t.api('GET', `/api/private-folders/${mappe}?mk=${gammel}`)).status).toBe(403);
  });

  it('«Lås nå» gjør alle nøklene ugyldige med en gang', async () => {
    const key = (await lås({ pin: 'sterkt passord' })).json.key;
    expect((await t.api('GET', `/api/assets/${låst[0]}/thumb?mk=${key}`)).status).toBe(200);
    expect((await t.api('POST', `/api/private-folders/${mappe}/lock`, {})).status).toBe(200);
    expect((await t.api('GET', `/api/assets/${låst[0]}/thumb?mk=${key}`)).status).toBe(403);
    const ny = (await lås({ pin: 'sterkt passord' })).json.key;
    expect((await t.api('GET', `/api/private-folders/${mappe}?mk=${ny}`)).status).toBe(200);
    expect((await t.api('POST', '/api/private-folders/lock', {})).json).toMatchObject({ ok: true });
    expect((await t.api('GET', `/api/private-folders/${mappe}?mk=${ny}`)).status).toBe(403);
  });

  it('bytt fra passord til PIN-kode krever det gamle passordet', async () => {
    expect((await t.api('PATCH', `/api/private-folders/${mappe}`, { pin: '4321' })).status).toBe(403);
    const r = await t.api('PATCH', `/api/private-folders/${mappe}`, { pin: '4321', current_pin: 'sterkt passord' });
    expect(r.status).toBe(200);
    expect(r.json.lock_type).toBe('pin');
    expect((await lås({ pin: 'sterkt passord' })).status).toBe(401);
    expect((await lås({ pin: '4321' })).status).toBe(200);
  });

  it('gjetting sperres (429 med retry_after)', async () => {
    let siste: { status: number; json: any } = { status: 0, json: null };
    for (let i = 0; i < 8; i++) siste = await lås({ pin: String(5000 + i) });
    expect(siste.status).toBe(429);
    expect(siste.json.retry_after).toBeGreaterThan(0);
    expect((await lås({ pin: '4321' })).status).toBe(429);
  });
});
