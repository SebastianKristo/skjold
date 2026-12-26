import { it, expect, beforeAll, afterAll } from 'vitest';
import { makeApp, setupAdmin, type TestApp } from './helpers.js';
let t: TestApp, admin: string, token: string;
const get = (q: string, mode = true, bruker?: string, ops = '') =>
  t.api('GET', '/api/skjold/search?q=' + encodeURIComponent(q) + (mode ? '&mode=innhold' : '') + ops, undefined, bruker);
beforeAll(async () => {
  t = await makeApp({ mlUrl: 'http://127.0.0.1:3003' });
  admin = (await setupAdmin(t)).user.id;
  await t.api('POST', '/api/admin/users', { name: 'Test', email: 'test@eksempel.no', password: 'test-passord' });
  token = (await t.api('POST', '/api/auth/login', { email: 'test@eksempel.no', password: 'test-passord' }, '')).json.token;
});
afterAll(() => t.stop());
const sql = (s: string, p: unknown[] = []) => t.ctx.sql.query(s, p);
const steder = ['Bergen', 'Tromsø', 'Oslo', 'Bodø', 'Molde', 'Stavanger'];
const motiv = ['hund', 'bil', 'sykkel', 'båt', 'strand'];
it('30 norske fasitsøk på oppdiktede bildekort, samme fasit før og etter', async () => {
  let foer = 0,
    etter = 0;
  const fasit = new Map<string, string>();
  for (const by of steder)
    for (const ord of motiv) {
      const [a] = await sql(
        `INSERT INTO assets(owner_id,type,original_path,original_name,city,checksum,taken_at,local_taken_at)
      VALUES($1,'image','/test','bilde.jpg',$2,$3,'2024-06-01','2024-06-01') RETURNING id`,
        [admin, by, by + ord],
      );
      await sql('INSERT INTO objects(asset_id,label,label_en,score,x1,y1,x2,y2) VALUES($1,$2,$2,1,0,0,1,1)', [a!.id, ord]);
      fasit.set(ord + ' i ' + by, a!.id);
    }
  for (const [q, id] of fasit) {
    if ((await get(q, false)).json.items[0]?.url === '/bilde/' + id) foer++;
    const r = await get(q);
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    if (r.json.items[0]?.id === id) etter++;
  }
  console.log({ foer, etter });
  expect(etter).toBe(30);
  expect((await get('hund', true, token)).json.items).toEqual([]);
  expect((await get('hund', true, undefined, '&limit=2')).json.items).toHaveLength(2);
  expect((await get('hund', true, undefined, '&from=2025-01-01')).json.items).toEqual([]);
}, 60000);
it('sjekker eier, skjult person, arkiv, papirkurv, mappe og sletting ved hvert søk', async () => {
  const [a] = await sql(
    `INSERT INTO assets(owner_id,type,original_path,original_name,city,country,checksum,taken_at,local_taken_at)
    VALUES($1,'video','/test','IMG_2041.MOV','Bergen','Norge','testvideo','2024-12-24T17:02:00Z','2024-12-24 18:02') RETURNING id`,
    [admin],
  );
  const [p] = await sql("INSERT INTO people(owner_id,name) VALUES($1,'Kari') RETURNING id", [admin]);
  await sql('INSERT INTO faces(owner_id,asset_id,person_id,x1,y1,x2,y2,video_ms) VALUES($1,$2,$3,0,0,1,1,73000)', [
    admin,
    a!.id,
    p!.id,
  ]);
  await sql("INSERT INTO video_tekst VALUES($1,'tale',73000,'Vi tar pakkene etter middagen')", [a!.id]);
  await sql("INSERT INTO asset_ocr VALUES($1,'testtekst','[]')", [a!.id]);
  const gammel = process.env.BILDER_TALE_URL;
  try {
    process.env.BILDER_TALE_URL = 'http://127.0.0.1:3003/tale';
    await t.api('POST', '/api/analyse', { tale: true, tekst: false });
    await sql("UPDATE assets SET description='Fjelltur' WHERE id=$1", [a!.id]);
    await sql("INSERT INTO video_tekst VALUES($1,'tekst',42000,'Fjelltur privat')", [a!.id]);
    const beskrivelse = (await get('Fjelltur')).json.items[0];
    expect(beskrivelse.excerpt).toBe('Fjelltur');
    expect(beskrivelse.at).toBeUndefined();
    await t.api('POST', '/api/analyse', { tekst: true });
    await sql("INSERT INTO clip_motiv VALUES($1,23000,'juletre')", [a!.id]);
    await sql("INSERT INTO clip_embeddings(asset_id,embedding) VALUES($1,'[1,0,0]')", [a!.id]);
    expect((await get('juletre')).json.items[0]).toMatchObject({ at: 23, why: 'motiv' });
    expect((await get('Kari')).json.items[0]).toMatchObject({ at: 73, why: 'person' });
    expect((await t.api('GET', '/api/search?q=pakkene')).json[0]).toMatchObject({ treff_ms: 73000 });
    const svar = await get('Kari pakkene', true, undefined, '&type=video');
    expect(svar.json.items[0]).toMatchObject({ at: 73, why: 'tale', url: '/bilde/' + a!.id + '?t=73' });

    for (const q of ['juletre', 'Kari', 'pakkene', 'testtekst', 'IMG_2041'])
      expect((await get(q, true, token, '&user_id=' + admin)).json.items).toEqual([]);
    expect((await t.api('GET', '/api/assets/' + a!.id + '/analyse', undefined, token)).json).toEqual([]);
    for (const felt of ['is_trashed', 'is_archived']) {
      await sql('UPDATE assets SET ' + felt + '=true WHERE id=$1', [a!.id]);
      expect((await get('pakkene')).json.items).toEqual([]);
      await sql('UPDATE assets SET ' + felt + '=false WHERE id=$1', [a!.id]);
    }
    await sql('UPDATE people SET is_hidden=true WHERE id=$1', [p!.id]);
    expect((await get('IMG_2041')).json.items).toEqual([]);
    await sql('UPDATE people SET is_hidden=false WHERE id=$1', [p!.id]);
    await t.api('POST', '/api/private-folders', { name: 'Privat', asset_ids: [a!.id] });
    expect((await get('pakkene')).json.items).toEqual([]);
    await sql('DELETE FROM assets WHERE id=$1', [a!.id]);
    for (const tab of ['video_tekst', 'asset_ocr', 'faces', 'clip_embeddings', 'clip_motiv'])
      expect(await sql('SELECT * FROM ' + tab + ' WHERE asset_id=$1', [a!.id])).toHaveLength(0);
  } finally {
    if (gammel === undefined) delete process.env.BILDER_TALE_URL;
    else process.env.BILDER_TALE_URL = gammel;
  }
});
it('kontrollerer administrator og vanlig søk ved avslått analyse', async () => {
  expect((await t.api('POST', '/api/admin/analyse', { aktiv: false }, token)).status).toBe(403);
  await t.api('POST', '/api/admin/analyse', { aktiv: false });
  const r = await get('Bergen');
  expect(r.json.status.enabled).toBe(false);
  expect(r.json.items.length).toBeGreaterThan(0);
  expect((await get('hund')).json.items).toEqual([]);
});
it('kombinerer navnet med bøyd motiv og relativ sommer', async () => {
  await t.api('POST', '/api/admin/analyse', { aktiv: true });
  const year = new Date().getFullYear() - 1;
  const [a] = await sql(
    `INSERT INTO assets(owner_id,type,original_path,original_name,checksum,taken_at,local_taken_at)
    VALUES($1,'image','/test','test.jpg','sommer',$2::date,$2::date) RETURNING id`,
    [admin, year + '-07-01'],
  );
  const [p] = await sql("INSERT INTO people(owner_id,name) VALUES($1,'Kari') RETURNING id", [admin]);
  await sql('INSERT INTO faces(owner_id,asset_id,person_id,x1,y1,x2,y2) VALUES($1,$2,$3,0,0,1,1)', [admin, a!.id, p!.id]);
  await sql("INSERT INTO objects(asset_id,label,label_en,score,x1,y1,x2,y2) VALUES($1,'strand','beach',1,0,0,1,1)", [a!.id]);
  expect((await get('Kari på stranda i fjor sommer')).json.items.map((r: any) => r.id)).toEqual([a!.id]);
  expect((await t.api('GET', '/api/assets/' + a!.id + '/thumb', undefined, '')).status).toBe(401);
});
