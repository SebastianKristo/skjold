import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assignFace, clusterPending, reclusterAll } from '../src/faces.js';
import { toVector } from '../src/ml.js';
import { fakeMl, makeApp, makeImage, setupAdmin, type TestApp } from './helpers.js';

let t: TestApp;
let ml: Awaited<ReturnType<typeof fakeMl>>;
let src: string;
const red = { r: 210, g: 30, b: 30 };
const blue = { r: 20, g: 40, b: 220 };

beforeAll(async () => {
  ml = await fakeMl();
  t = await makeApp({ mlUrl: ml.url });
  await setupAdmin(t);
  src = join(t.dir, 'kilde');
  mkdirSync(src, { recursive: true });
});
afterAll(async () => {
  await t.stop();
  await ml.close();
});

/** Ansikter med falske innebygginger rett i databasen. */
async function fakeFaces(ownerId: string, vectors: number[][]): Promise<string[]> {
  const ids: string[] = [];
  for (const [i, v] of vectors.entries()) {
    const [a] = await t.ctx.sql.query(
      `INSERT INTO assets (owner_id, type, original_path, original_name, checksum) VALUES ($1, 'image', $2, $3, $4) RETURNING id`,
      [ownerId, `/ingen/${i}.jpg`, `${i}.jpg`, `falsk-${Math.random()}`],
    );
    const [f] = await t.ctx.sql.query(
      `INSERT INTO faces (asset_id, owner_id, x1, y1, x2, y2, embedding, score) VALUES ($1, $2, 0.1, 0.1, 0.5, 0.5, $3::vector, 0.9) RETURNING id`,
      [a.id, ownerId, toVector(v)],
    );
    ids.push(f.id);
  }
  return ids;
}

const vec = (i: number, wobble = 0) => {
  const v = Array.from({ length: 512 }, (_, k) => (k === i ? 1 : 0) + Math.cos(k * 3.1 + wobble) * 0.03);
  const n = Math.hypot(...v);
  return v.map((x) => x / n);
};

describe('klyngedanning av ansikter (falske innebygginger)', () => {
  it('lager en person først når det er minst tre like ansikter, og legger nye til', async () => {
    const owner = (await t.api('POST', '/api/admin/users', { email: 'klynge@eksempel.no' })).json.id;
    const [a1, a2] = await fakeFaces(owner, [vec(5, 1), vec(5, 2)]);
    expect(await assignFace(t.ctx.sql, a1)).toBeNull();
    expect(await assignFace(t.ctx.sql, a2)).toBeNull(); // bare to like
    const [a3, b1] = await fakeFaces(owner, [vec(5, 3), vec(9, 1)]);
    const p = await assignFace(t.ctx.sql, a3);
    expect(p).toBeTruthy();
    const members = await t.ctx.sql.query('SELECT id FROM faces WHERE person_id = $1 ORDER BY id', [p]);
    expect(members.map((m) => m.id).sort()).toEqual([a1, a2, a3].sort());
    expect(await assignFace(t.ctx.sql, b1)).toBeNull(); // en annen person
    const [a4] = await fakeFaces(owner, [vec(5, 4)]);
    expect(await assignFace(t.ctx.sql, a4)).toBe(p); // inkrementelt: et nytt ansikt havner hos samme person
    const person = await t.ctx.sql.query('SELECT cover_face_id FROM people WHERE id = $1', [p]);
    expect(person[0].cover_face_id).toBeTruthy();
  });

  it('klynger det som venter, og kan starte på nytt uten å miste navngitte personer', async () => {
    const owner = (await t.api('POST', '/api/admin/users', { email: 'klynge2@eksempel.no' })).json.id;
    await fakeFaces(owner, [vec(20, 1), vec(20, 2), vec(20, 3), vec(30, 1), vec(30, 2), vec(30, 3), vec(40, 1)]);
    expect(await clusterPending(t.ctx.sql, owner)).toBe(6);
    const people = await t.ctx.sql.query('SELECT id FROM people WHERE owner_id = $1', [owner]);
    expect(people.length).toBe(2);
    await t.ctx.sql.query(`UPDATE people SET name = 'Ola' WHERE id = $1`, [people[0].id]);
    await reclusterAll(t.ctx.sql);
    const after = await t.ctx.sql.query('SELECT name FROM people WHERE owner_id = $1 ORDER BY name NULLS LAST', [owner]);
    expect(after.map((r) => r.name)).toEqual(['Ola', null]);
  });
});

describe('ML-flyten, personer, utforsk og søk', () => {
  const ids: Record<string, string> = {};

  it('kjører ansikter, objekter og CLIP for nye bilder', async () => {
    const files: [string, typeof red, string][] = [
      ['rod1.jpg', red, '2021:11:29 10:00:00'],
      ['rod2.jpg', red, '2022:11:28 10:00:00'],
      ['rod3.jpg', red, '2023:06:01 10:00:00'],
      ['bla1.jpg', blue, '2023:06:02 10:00:00'],
      ['bla2.jpg', blue, '2023:06:03 10:00:00'],
      ['bla3.jpg', blue, '2023:06:04 10:00:00'],
    ];
    for (const [i, [name, color, date]] of files.entries()) {
      const gps = color === red ? { lat: 63.4305, lon: 10.3951 } : { lat: 58.97, lon: 5.7331 };
      const f = await makeImage(src, name, { color, date, gps, seed: 1000 + i });
      ids[name] = (await t.upload(readFileSync(f), name)).json.id;
    }
    await t.ctx.jobs.drain();
    expect(ml.calls.filter((c) => c === 'faces').length).toBe(6);
    expect(ml.calls.filter((c) => c === 'clip/image').length).toBe(6);
    const d = (await t.api('GET', `/api/assets/${ids['rod1.jpg']}`)).json;
    expect(d.faces).toHaveLength(1);
    expect(d.faces[0].person).toBeTruthy();
    expect(d.objects[0]).toMatchObject({ label: 'hund', label_en: 'dog' });
    expect(d.city).toBe('Trondheim');
  });

  it('etterfyller farger fra eksisterende bokser uten ny modellkjøring', async () => {
    const id = ids['rod1.jpg'];
    const calls = ml.calls.length;
    await t.ctx.sql.query('UPDATE objects SET color=NULL WHERE asset_id=$1', [id]);
    await t.ctx.jobs.enqueue('objects', id, { colorsOnly: true }, -2);
    await t.ctx.jobs.drain();
    expect(ml.calls).toHaveLength(calls);
    expect(await t.ctx.sql.query('SELECT color FROM objects WHERE asset_id=$1', [id])).toEqual([{ color: 'rød' }]);
  });

  it('grupperer ansiktene i to personer og lar oss gi navn, slå sammen og flytte', async () => {
    const people = (await t.api('GET', '/api/people')).json;
    expect(people).toHaveLength(2);
    expect(people.map((p: any) => p.face_count)).toEqual([3, 3]);
    const redPerson = (await t.api('GET', `/api/assets/${ids['rod1.jpg']}`)).json.faces[0].person.id;
    const bluePerson = people.find((p: any) => p.id !== redPerson).id;
    expect((await t.api('PATCH', `/api/people/${redPerson}`, { name: 'Kari', birth_date: '1990-05-17' })).json).toMatchObject({ name: 'Kari', birth_date: '1990-05-17' });
    expect((await t.api('GET', '/api/people')).json[0].name).toBe('Kari');
    const assets = (await t.api('GET', `/api/people/${redPerson}/assets`)).json;
    expect(assets.map((a: any) => a.original_name).sort()).toEqual(['rod1.jpg', 'rod2.jpg', 'rod3.jpg']);
    const thumb = await t.f.inject({ method: 'GET', url: `/api/people/${redPerson}/thumb`, headers: { authorization: `Bearer ${t.token}` } });
    expect(thumb.statusCode).toBe(200);
    expect(thumb.headers['content-type']).toBe('image/webp');

    const combined = (await t.api('GET', '/api/search?q=Kari med rød hund')).json;
    expect(combined.map((a: any) => a.original_name).sort()).toEqual(['rod1.jpg', 'rod2.jpg', 'rod3.jpg']);
    expect((await t.api('GET', '/api/search?q=Kari med blå båt')).json).toEqual([]);
    expect((await t.api('GET', '/api/search?q=Kari')).json).toHaveLength(3);
    // Flytt ett ansikt fra blå til Kari.
    const blueFace = (await t.api('GET', `/api/assets/${ids['bla1.jpg']}`)).json.faces[0].id;
    expect((await t.api('PATCH', `/api/faces/${blueFace}`, { person_id: redPerson })).json.person_id).toBe(redPerson);
    expect((await t.api('GET', `/api/people/${redPerson}`)).json.face_count).toBe(4);
    // Slå sammen: blå inn i Kari.
    const merged = await t.api('POST', `/api/people/${redPerson}/merge`, { ids: [bluePerson] });
    expect(merged.json.face_count).toBe(6);
    expect((await t.api('GET', `/api/people/${bluePerson}`)).status).toBe(404);
    // Skjul og vis.
    await t.api('PATCH', `/api/people/${redPerson}`, { is_hidden: true });
    expect((await t.api('GET', '/api/people')).json).toHaveLength(0);
    expect((await t.api('GET', '/api/people?with_hidden=true')).json).toHaveLength(1);
    await t.api('PATCH', `/api/people/${redPerson}`, { is_hidden: false });
  });

  it('smart søk med CLIP, tekst og filtre', async () => {
    const reds = (await t.api('GET', '/api/search?q=rød bil')).json;
    expect(reds.slice(0, 3).map((a: any) => a.original_name).sort()).toEqual(['rod1.jpg', 'rod2.jpg', 'rod3.jpg']);
    expect(reds[0].distance).toBeLessThan(0.1);
    const blues = (await t.api('GET', '/api/search?q=blått hav')).json;
    expect(blues[0].original_name).toMatch(/^bla/);
    // Tekst: sted og ting kommer først.
    const place = (await t.api('GET', '/api/search?q=Stavanger')).json;
    expect(place.slice(0, 3).every((a: any) => a.text_match)).toBe(true);
    expect(place.slice(0, 3).map((a: any) => a.city)).toEqual(['Stavanger', 'Stavanger', 'Stavanger']);
    const dog = (await t.api('GET', '/api/search?q=hund')).json;
    expect(dog.filter((a: any) => a.text_match)).toHaveLength(3);
    // Filtre.
    const kari = (await t.api('GET', '/api/people')).json[0].id;
    const f = (await t.api('GET', `/api/search?q=blå&person=${kari}&from=2023-06-03&to=2023-06-03`)).json;
    expect(f.map((a: any) => a.original_name)).toEqual(['bla2.jpg']);
    expect((await t.api('GET', '/api/search?place=Trondheim&type=image')).json).toHaveLength(3);
    expect((await t.api('GET', '/api/search?type=video')).json).toHaveLength(0);
  });

  it('søk uten ML blir tekstsøk', async () => {
    const off = t.ctx.ml;
    t.ctx.ml = new (off.constructor as any)('');
    try {
      expect((await t.api('GET', '/api/search?q=rød hund')).json).toHaveLength(3);
      expect((await t.api('GET', '/api/search?q=blå hund')).json).toHaveLength(0);
      const r = (await t.api('GET', '/api/search?q=rod2')).json;
      expect(r.map((a: any) => a.original_name)).toEqual(['rod2.jpg']);
    } finally {
      t.ctx.ml = off;
    }
  });

  it('utforsk, kart, steder og minner', async () => {
    const e = (await t.api('GET', '/api/explore')).json;
    expect(e.people[0].name).toBe('Kari');
    expect(e.places.map((p: any) => [p.city, p.count]).sort()).toEqual([['Stavanger', 3], ['Trondheim', 3]]);
    expect(e.places.every((p: any) => p.cover)).toBe(true);
    expect(e.motifs.map((x: any) => x.label).sort()).toEqual(['blå båt', 'rød hund']);
    expect(e.motifs.every((x: any) => x.count === 3)).toBe(true);
    expect(e.things.map((x: any) => x.label).sort()).toEqual(['båt', 'hund']);

    const all = (await t.api('GET', '/api/map/markers')).json;
    expect(all).toHaveLength(6);
    expect(all[0].taken_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(all[0]).toHaveProperty('duration_ms');
    expect(all[0]).toHaveProperty('type');
    // Bare Vestlandet (Stavanger).
    const west = (await t.api('GET', '/api/map/markers?bbox=4,58,7,60')).json;
    expect(west).toHaveLength(3);
    expect((await t.api('GET', '/api/map/markers?bbox=tull')).status).toBe(400);
    expect((await t.api('GET', '/api/places/Trondheim/assets')).json).toHaveLength(3);
    expect((await t.api('GET', `/api/things/${encodeURIComponent('båt')}/assets`)).json).toHaveLength(3);

    const mem = (await t.api('GET', '/api/memories?date=2024-11-29')).json;
    expect(mem.map((m: any) => m.title)).toEqual(['For 2 år siden', 'For 3 år siden']);
    expect(mem[0].assets[0].original_name).toBe('rod2.jpg');
  });
});
