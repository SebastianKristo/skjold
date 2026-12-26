import { it, expect } from 'vitest';
import { makeApp, setupAdmin } from './helpers.js';
import { randomUUID } from 'node:crypto';
import { glimtAdresse } from '../src/analyseLokal.js';
import { oppsettVarsler } from '../src/config.js';

it('Glimt tolker bare innsendt tekst. Bilder filtrerer på innlogget eier og type.', async () => {
  const kall: Request[] = [];
  let modeller = 0, liste: { name: string }[] = [{ name: 'lokal:3b' }];
  const t = await makeApp({ mlUrl: 'http://127.0.0.1:3003',
    env: { BILDER_GLIMT_URL: 'http://127.0.0.1:8686', BILDER_GLIMT_NOKKEL: randomUUID() },
    fetch: async (url, init) => {
      if (String(url).endsWith('/api/v1/modeller')) { modeller++; return Response.json({ models: liste }); }
      kall.push(new Request(url, init));
      return Response.json({ message: { content: kall.length === 1 ? '{"ord":"Bergen"}' : 'ugyldig' } });
    } });
  try {
    const id = (await setupAdmin(t)).user.id;
    const sti = '/api/glimt/sok';
    const q = 'Hvor var vi på Bryggen?';
    await t.ctx.sql.query(`INSERT INTO assets(owner_id,type,original_path,original_name,city,checksum,taken_at)
      VALUES($1,'image','/test','privat.jpg','Bergen','glimt',now())`, [id]);
    expect((await t.api('POST', sti, { q, tolk: true }, '')).status).toBe(401);
    expect((await t.api('POST', sti, { q, type: 'feil', tolk: true })).status).toBe(400);
    expect((await t.api('POST', sti, { q: 'Bergen', type: 'video' })).json.items).toEqual([]);
    expect(kall).toHaveLength(0);
    const r = await t.api('POST', sti, { q, type: 'image', tolk: true, owner: 'annen' });
    expect(r.json.tolket).toBe('Bergen');
    expect(r.json.items[0].title).toBe('privat.jpg');
    expect(r.headers['cache-control']).toContain('no-store');
    expect(kall[0]!.url).toBe('http://127.0.0.1:8686/api/v1/chat');
    const tekst = await kall[0]!.text();
    expect(JSON.parse(tekst).messages.at(-1)).toEqual({ role: 'user', content: q });
    expect(tekst).not.toContain('privat.jpg');
    expect(tekst).not.toContain(id);
    const lokalt = await t.api('POST', sti, { q: 'Bergen', tolk: true });
    expect(modeller).toBe(1);
    expect(r.json.glimt).toBe('tolket');
    expect(lokalt.json.glimt).toBe('svarte-ikke');
    expect(lokalt.json.tolket).toBeNull();
    expect(lokalt.json.items).toHaveLength(1);
    t.ctx.config.glimt = undefined;
    expect((await t.api('POST', sti, { q: 'Bergen', tolk: true })).json.items).toHaveLength(1);
    expect(kall).toHaveLength(2);
  } finally { await t.stop(); }
});

const oppsett = async (svar: string, liste: string[], env: Record<string, string> = {}, mlUrl = '') => {
  const sendt: { sti: string; modell?: string }[] = [];
  const t = await makeApp({ mlUrl, env: { BILDER_GLIMT_URL: 'http://glimt:8686', BILDER_GLIMT_NOKKEL: randomUUID(), ...env },
    fetch: async (url, init) => {
      const sti = new URL(String(url)).pathname;
      if (sti === '/api/v1/modeller') return Response.json({ models: liste.map((name) => ({ name })) });
      sendt.push({ sti, modell: JSON.parse(String(init?.body)).model });
      return Response.json({ message: { content: svar } });
    } });
  const id = (await setupAdmin(t)).user.id;
  await t.ctx.sql.query(`INSERT INTO assets(owner_id,type,original_path,original_name,city,checksum,taken_at,local_taken_at)
    VALUES($1,'image','/test','a.jpg','Bergen','a','2024-07-01','2024-07-01'),($1,'image','/test','b.jpg','Bergen','b','2020-01-01','2020-01-01')`, [id]);
  await t.api('POST', '/api/admin/analyse', { aktiv: true });
  return { t, sendt, sok: (q: string) => t.api('POST', '/api/glimt/sok', { q, tolk: true }).then((r) => r.json) };
};

it('sender aldri søket til en skymodell', async () => {
  const bare = await oppsett('{"ord":"Bergen"}', ['gpt-oss:120b-cloud']);
  try {
    expect(await bare.sok('Bergen')).toMatchObject({ glimt: 'ikke-koblet', tolket: null });
    expect(bare.sendt).toEqual([]);
  } finally { await bare.t.stop(); }
  const begge = await oppsett('{"ord":"Bergen"}', ['gpt-oss:120b-cloud', 'lokal:3b']);
  try {
    expect((await begge.sok('Bergen')).glimt).toBe('tolket');
    expect(begge.sendt).toEqual([{ sti: '/api/v1/chat', modell: 'lokal:3b' }]);
  } finally { await begge.t.stop(); }
}, 60000);

it('tåler svar fra små modeller, og beholder tiden brukeren skrev', async () => {
  const a = await oppsett('<think>hm</think>Her:\n```json\n{"ord": "Bergen"}\n```', ['lokal:3b']);
  try {
    const r = await a.sok('Bilder fra Bergen sommeren 2024');
    expect(r.tolket).toBe('Bergen');
    expect(r.items.map((x: { title: string }) => x.title)).toEqual(['a.jpg']);
  } finally { await a.t.stop(); }
  // Finner modellens ord ingenting, gjelder det brukeren selv skrev.
  const b = await oppsett('{"ord":"Trondheim"}', ['lokal:3b']);
  try { expect((await b.sok('Bergen')).items).toHaveLength(2); } finally { await b.t.stop(); }
}, 60000);

it('lar aldri språkmodellen ødelegge søket', async () => {
  // Svarene er hentet fra en ekte, liten modell (1,5 milliarder parametere): den mistet fargen og kopierte et eksempel.
  const sok = async (svar: string, q: string) => {
    const a = await oppsett(JSON.stringify({ ord: svar }), ['lokal:1.5b'], {}, 'http://127.0.0.1:1');
    try {
      const eier = (await a.t.ctx.sql.query('SELECT DISTINCT owner_id id FROM assets'))[0]!.id;
      const [jonas] = await a.t.ctx.sql.query("INSERT INTO people(owner_id,name) VALUES($1,'Jonas') RETURNING id", [eier]);
      await a.t.ctx.sql.query("INSERT INTO people(owner_id,name) VALUES($1,'Kari')", [eier]);
      for (const [navn, farge] of [['svart.jpg', 'svart'], ['hvit.jpg', 'hvit']]) {
        const [b] = await a.t.ctx.sql.query(`INSERT INTO assets(owner_id,type,original_path,original_name,checksum,taken_at,local_taken_at)
          VALUES($1,'image','/test',$2,$2,'2023-07-01','2023-07-01') RETURNING id`, [eier, navn]);
        await a.t.ctx.sql.query("INSERT INTO objects(asset_id,label,label_en,score,x1,y1,x2,y2,color) VALUES($1,'hund','dog',0.9,0,0,1,1,$2)", [b!.id, farge]);
        if (farge === 'svart') await a.t.ctx.sql.query("INSERT INTO faces(owner_id,asset_id,person_id,x1,y1,x2,y2,source) VALUES($1,$2,$3,0,0,1,1,'ml')", [eier, b!.id, jonas!.id]);
      }
      const r = await a.sok(q);
      return { navn: r.items.map((x: { title: string }) => x.title).sort(), glimt: r.glimt, tolket: r.tolket };
    } finally { await a.t.stop(); }
  };
  expect(await sok('hund', 'sort hund')).toEqual({ navn: ['svart.jpg'], glimt: 'egne-ord', tolket: null });
  expect(await sok('Kari rød sykkel strand 2025', 'hund')).toEqual({ navn: ['hvit.jpg', 'svart.jpg'], glimt: 'egne-ord', tolket: null });
  expect(await sok('hund', 'hund og Jonas')).toEqual({ navn: ['svart.jpg'], glimt: 'egne-ord', tolket: null });
  // Fremmede navn, farger og år brukes ikke selv om brukerens egne ord ikke gir treff.
  expect(await sok('Jonas hund 2023', 'romskip')).toEqual({ navn: [], glimt: 'egne-ord', tolket: null });
  // En god tolkning brukes og vises.
  expect(await sok('hund', 'hunden')).toEqual({ navn: ['hvit.jpg', 'svart.jpg'], glimt: 'tolket', tolket: 'hund' });
  expect(await sok('hund', 'firbeint')).toEqual({ navn: ['hvit.jpg', 'svart.jpg'], glimt: 'tolket', tolket: 'hund' });
}, 120000);

it('krever https til Glimt på hjemmenettet, men godtar tjenestenavnet i Docker', () => {
  for (const u of ['http://glimt:8686', 'http://127.0.0.1:8686', 'https://192.168.1.20:8686']) expect(glimtAdresse(u).href).toContain(u);
  for (const u of ['http://192.168.1.20:8686', 'https://glimt.example.org', 'http://glimt.example.org:8686', 'http://a:b@glimt:8686']) expect(() => glimtAdresse(u)).toThrow();
  expect(oppsettVarsler({ ML_URL: 'http://min-ml:3003', BILDER_GLIMT_URL: 'http://192.168.1.20:8686', BILDER_GLIMT_NOKKEL: 'x' })).toHaveLength(2);
  expect(oppsettVarsler({ ML_URL: 'http://bilder-ml:3003' })).toEqual([]);
});
