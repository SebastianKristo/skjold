import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSession } from '../src/auth.js';
import { NOKKEL_MS } from '../src/folders.js';
import { fakeMl, makeApp, makeImage, setupAdmin, type TestApp } from './helpers.js';

/**
 * Låste mapper håndheves av serveren: innholdet (lista, bildene, filene, personene og stablene) krever en kortlivet
 * opplåsingsnøkkel fra `POST /api/private-folders/:id/unlock`. Å endre PIN-koden eller slå av låsen krever gjeldende
 * PIN-kode (eller passordet), og gjetting sperres.
 */
let t: TestApp;
let ml: Awaited<ReturnType<typeof fakeMl>>;
let src: string;
const ids: string[] = [];
let folderId = '';
let annen = '';

beforeAll(async () => {
  ml = await fakeMl();
  t = await makeApp({ mlUrl: ml.url });
  await setupAdmin(t);
  src = join(t.dir, 'kilde');
  mkdirSync(src, { recursive: true });
  for (let i = 0; i < 3; i++) {
    const p = await makeImage(src, `LAAS_${i}.jpg`, { seed: 40 + i, date: '2025:08:01 12:00:00' });
    ids.push((await t.upload(readFileSync(p), `LAAS_${i}.jpg`)).json.id);
  }
  await t.ctx.jobs.drain();
  folderId = (await t.api('POST', '/api/private-folders', { name: 'Låst', require_unlock: true, pin: '2468', asset_ids: ids })).json.id;
  annen = (await t.api('POST', '/api/private-folders', { name: 'Åpen' })).json.id;
  await t.ctx.jobs.drain();
});
afterAll(async () => {
  await t.stop();
  await ml.close();
});

const nøkkel = async (body: object = { pin: '2468' }) => (await t.api('POST', `/api/private-folders/${folderId}/unlock`, body)).json.key as string;

/** Kall med nøkkelen i hodet X-Mappe-Nokkel. */
async function medHode(method: string, url: string, key: string, body?: unknown) {
  const r = await t.f.inject({
    method: method as any,
    url,
    headers: { authorization: `Bearer ${t.token}`, 'x-mappe-nokkel': key, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    payload: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: r.statusCode, json: (() => { try { return r.json(); } catch { return null; } })() };
}

describe('låst mappe: serveren krever opplåsingsnøkkel', () => {
  it('innholdet og bildene gir 403 uten nøkkel', async () => {
    const r = await t.api('GET', `/api/private-folders/${folderId}`);
    expect(r.status).toBe(403);
    expect(r.json).toMatchObject({ locked: true, folder_id: folderId });
    for (const kind of ['', '/thumb', '/preview', '/original', '/video']) {
      expect((await t.api('GET', `/api/assets/${ids[0]}${kind}`)).status, `assets/:id${kind}`).toBe(403);
    }
    expect((await t.api('PATCH', `/api/assets/${ids[0]}`, { description: 'x' })).status).toBe(403);
    expect((await t.api('DELETE', '/api/assets', { ids: [ids[0]], force: true })).status).toBe(403);
    // Lista over mappene røper ikke omslaget.
    const liste = (await t.api('GET', '/api/private-folders')).json.find((f: any) => f.id === folderId);
    expect(liste).toMatchObject({ require_unlock: true, has_pin: true, cover_asset_id: null, asset_count: 3 });
  });

  it('kan ikke tømmes ved å flytte bildene ut eller slette mappa uten nøkkel', async () => {
    expect((await t.api('PUT', `/api/private-folders/${annen}/assets`, { ids })).status).toBe(403);
    expect((await t.api('DELETE', `/api/private-folders/${folderId}/assets`, { ids })).status).toBe(403);
    expect((await t.api('DELETE', `/api/private-folders/${folderId}`, { assets: 'library' })).status).toBe(403);
    expect((await t.api('DELETE', `/api/private-folders/${folderId}`, { assets: 'trash' })).status).toBe(403);
    expect((await t.ctx.sql.query('SELECT 1 FROM assets WHERE folder_id = $1', [folderId])).length).toBe(3);
  });

  it('personene i mappa krever nøkkel', async () => {
    const p = (await t.ctx.sql.query<{ id: string }>('SELECT id FROM people WHERE folder_id = $1 LIMIT 1', [folderId]))[0];
    if (!p) return; // ingen ansikter i testbildene fra falsk ML
    expect((await t.api('GET', `/api/people/${p.id}`)).status).toBe(403);
    expect((await t.api('GET', `/api/people/${p.id}/assets`)).status).toBe(403);
    expect((await t.api('GET', `/api/people/${p.id}/thumb`)).status).toBe(403);
  });

  it('riktig PIN gir nøkkel som virker i hodet og som ?mk=', async () => {
    const r = await t.api('POST', `/api/private-folders/${folderId}/unlock`, { pin: '2468' });
    expect(r.json).toMatchObject({ ok: true, key: expect.any(String), expires_at: expect.any(String) });
    const key = r.json.key as string;
    const inn = await medHode('GET', `/api/private-folders/${folderId}`, key);
    expect(inn.status).toBe(200);
    expect(inn.json.assets).toHaveLength(3);
    expect((await medHode('GET', `/api/assets/${ids[0]}`, key)).status).toBe(200);
    expect((await t.api('GET', `/api/assets/${ids[0]}/original?mk=${encodeURIComponent(key)}`)).status).toBe(200);
    // Flere nøkler med komma: den riktige blir funnet.
    expect((await medHode('GET', `/api/assets/${ids[1]}`, `${annen}.zz.feil, ${key}`)).status).toBe(200);
  });

  it('nøkkelen gjelder bare den ene mappa, den ene brukeren og en kort stund', async () => {
    const key = await nøkkel();
    const fo = (await t.ctx.sql.query<any>('SELECT * FROM folders WHERE id = $1', [folderId]))[0];
    const me = (await t.api('GET', '/api/me')).json.id;
    expect(t.laas.gyldig([key], me, fo)).toBe(true);
    expect(t.laas.gyldig([key], '00000000-0000-0000-0000-000000000000', fo)).toBe(false);
    expect(t.laas.gyldig([key], me, { ...fo, id: annen })).toBe(false);
    expect(t.laas.gyldig([key], me, fo, Date.now() + NOKKEL_MS + 1000)).toBe(false);
    // Forfalsket utløp langt fram i tid godtas ikke.
    const [id, , sig] = key.split('.');
    expect(t.laas.gyldig([`${id}.${(Date.now() + 365 * 86400_000).toString(36)}.${sig}`], me, fo)).toBe(false);
  });

  it('å endre eller fjerne PIN-koden, eller slå av låsen, krever gjeldende PIN', async () => {
    let r = await t.api('PATCH', `/api/private-folders/${folderId}`, { pin: '1357' });
    expect(r.status).toBe(403);
    expect(r.json).toMatchObject({ needs_current_pin: true });
    expect((await t.api('PATCH', `/api/private-folders/${folderId}`, { pin: null })).status).toBe(403);
    expect((await t.api('PATCH', `/api/private-folders/${folderId}`, { require_unlock: false })).status).toBe(403);
    expect((await t.api('PATCH', `/api/private-folders/${folderId}`, { pin: '1357', current_pin: '0000' })).status).toBe(401);
    // Navnet kan endres uten.
    expect((await t.api('PATCH', `/api/private-folders/${folderId}`, { name: 'Låst mappe' })).status).toBe(200);
    const gammel = await nøkkel();
    r = await t.api('PATCH', `/api/private-folders/${folderId}`, { pin: '1357', current_pin: '2468' });
    expect(r.status).toBe(200);
    // Ny PIN-kode gjør gamle nøkler ugyldige.
    expect((await medHode('GET', `/api/private-folders/${folderId}`, gammel)).status).toBe(403);
    expect((await t.api('POST', `/api/private-folders/${folderId}/unlock`, { pin: '2468' })).status).toBe(401);
    // Passordet til kontoen virker også.
    expect((await t.api('PATCH', `/api/private-folders/${folderId}`, { pin: '2468', password: 'hemmelig-passord' })).status).toBe(200);
    expect((await t.api('GET', `/api/private-folders/${folderId}?mk=${await nøkkel()}`)).status).toBe(200);
  });

  it('sperre mot gjetting av PIN-koden', async () => {
    let siste = 0;
    for (let i = 0; i < 8; i++) siste = (await t.api('POST', `/api/private-folders/${folderId}/unlock`, { pin: String(1000 + i) })).status;
    expect(siste).toBe(429);
    // Også riktig PIN avvises mens sperren varer.
    expect((await t.api('POST', `/api/private-folders/${folderId}/unlock`, { pin: '2468' })).status).toBe(429);
    expect((await t.api('PATCH', `/api/private-folders/${folderId}`, { pin: null, current_pin: '2468' })).status).toBe(429);
  });

  it('en bruker uten passord setter første PIN-kode, og må så bruke den', async () => {
    const uid = (await t.api('POST', '/api/admin/users', { email: 'uten@eksempel.no', name: 'Uten passord' })).json.id;
    const tok = await createSession(t.ctx.sql, uid);
    const fo = (await t.api('POST', '/api/private-folders', { name: 'Hemmelig', require_unlock: true }, tok)).json.id;
    const r = await t.api('POST', `/api/private-folders/${fo}/unlock`, {}, tok);
    expect(r.status).toBe(400);
    expect(r.json).toMatchObject({ needs_pin: true });
    expect((await t.api('GET', `/api/private-folders/${fo}`, undefined, tok)).status).toBe(403);
    expect((await t.api('PATCH', `/api/private-folders/${fo}`, { pin: '9876' }, tok)).status).toBe(200);
    expect((await t.api('PATCH', `/api/private-folders/${fo}`, { pin: '1111' }, tok)).status).toBe(403);
    const key = (await t.api('POST', `/api/private-folders/${fo}/unlock`, { pin: '9876' }, tok)).json.key;
    expect((await t.api('GET', `/api/private-folders/${fo}?mk=${key}`, undefined, tok)).status).toBe(200);
    // Nøkkelen til en annen brukers mappe hjelper ikke (mappa finnes ikke for den andre).
    expect((await t.api('GET', `/api/private-folders/${fo}?mk=${key}`)).status).toBe(404);
  });
});
