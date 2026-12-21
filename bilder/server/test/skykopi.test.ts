import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { makeApp, setupAdmin, type TestApp } from './helpers.js';
import { skyLager } from '../src/skykopi.js';

let t: TestApp;
let eier: string, annen: string, token: string, album: string, bilde: string, video: string;
const url = '/api/admin/skykopi';
const lagre = (v = {}) => t.api('POST', url, { handling: 'lagre', tjeneste: 'protondrive', brukere: [eier], album: [album], kunBilder: true, ...v });
const test = vi.spyOn(skyLager, 'test').mockResolvedValue(undefined);
const kopi = vi.spyOn(skyLager, 'kopier').mockResolvedValue(undefined);
async function ferdig() {
  await vi.waitFor(async () => {
    const r = await t.api('GET', url);
    expect(r.json.kjorer).toBe(false);
    expect(r.json.sist?.tid).toBeTruthy();
  });
}

beforeAll(async () => {
  t = await makeApp();
  await setupAdmin(t);
  const q = t.ctx.sql;
  eier = (await q.query('SELECT id FROM users'))[0].id;
  const bruker = { email: 'test@eksempel.no', password: 'hemmelig-passord' };
  annen = (await t.api('POST', '/api/admin/users', { ...bruker, name: 'Kari' })).json.id;
  token = (await t.api('POST', '/api/auth/login', bruker, '')).json.token;
  album = (await q.query("INSERT INTO albums(owner_id,name) VALUES ($1,'Tur') RETURNING id", [eier]))[0].id;
  const mappe = (await q.query("INSERT INTO folders(owner_id,name,require_unlock) VALUES ($1,'Privat',true) RETURNING id", [eier]))[0].id;
  for (const navn of ['bilde','video','annen','slettet','mangler','privat','utenfor']) {
    const id = (await q.query(`INSERT INTO assets(owner_id,type,original_path,original_name,checksum,is_trashed,is_offline,folder_id)
      VALUES ($1,$2,'/tmp/test',$3,$3,$4,$5,$6) RETURNING id`, [navn === 'annen' ? annen : eier, navn === 'video' ? 'video' : 'image', navn, navn === 'slettet', navn === 'mangler', navn === 'privat' ? mappe : null]))[0].id;
    if (navn !== 'utenfor') await q.query('INSERT INTO album_assets(album_id,asset_id) VALUES ($1,$2)', [album,id]);
    if (navn === 'bilde') bilde = id;
    if (navn === 'video') video = id;
  }
});
afterAll(async () => { vi.restoreAllMocks(); await t.stop(); });

it('krever administrator, kjent tjeneste og eksplisitt utvalg', async () => {
  expect((await t.api('GET', url, undefined, token)).status).toBe(403);
  expect((await t.api('POST', url, { handling: 'test', tjeneste: 'drive' }, token)).status).toBe(403);
  for (const v of [{ brukere: [] }, { brukere: [annen] }, { album: [] }, { tjeneste: '/tmp' }, { kunBilder: 'false' }]) {
    expect((await lagre(v)).status).toBe(400);
  }
  expect(test).not.toHaveBeenCalled();
});

it('kopierer bare egne tillatte bilder i albumet, uten duplikater ved neste kjøring', async () => {
  expect((await lagre({ brukere: [eier, annen] })).status).toBe(200);
  await ferdig();
  expect(kopi.mock.calls.map(c => c[1].id)).toEqual([bilde]);
  await t.api('POST', url, { handling: 'start' });
  await ferdig();
  expect(kopi).toHaveBeenCalledTimes(1);
});

it('støtter video og begge brukere, filtrerer mapper, papirkurv og frakoblede filer', async () => {
  kopi.mockClear();
  await lagre({ tjeneste: 'drive', kunBilder: false });
  await ferdig();
  expect(kopi.mock.calls.map(c => c[1].id).sort()).toEqual([bilde,video].sort());
  kopi.mockClear();
  await lagre({ tjeneste: 'onedrive', brukere: [eier, annen], album: null });
  await ferdig();
  expect(kopi.mock.calls.map(c => c[1].original_name).sort()).toEqual(['annen','bilde','utenfor']);
});

it('skjuler tilkoblingsfeil, forsøker mislykkede filer igjen og kan slås av', async () => {
  test.mockRejectedValueOnce(new Error('hemmelig'));
  const svar = await lagre();
  expect(svar.status).toBe(400);
  expect(svar.body).not.toContain('hemmelig');
  kopi.mockClear().mockRejectedValueOnce(new Error('fil'));
  await lagre();
  await ferdig();
  expect((await t.api('GET', url)).json.sist.feil).toBe(1);
  await t.api('POST', url, { handling: 'start' });
  await ferdig();
  expect(kopi).toHaveBeenCalledTimes(2);
  await t.api('POST', url, { handling: 'stopp' });
  expect((await t.api('POST', url, { handling: 'start' })).status).toBe(400);
});

it('tar nye bilder ved neste runde og stanser arbeid når administrator slår av', async () => {
  kopi.mockClear();
  await lagre();
  await ferdig();
  expect(kopi).toHaveBeenCalledTimes(1);
  await t.ctx.sql.query(`INSERT INTO album_assets(album_id,asset_id)
    SELECT $1,id FROM assets WHERE original_name='utenfor'`, [album]);
  kopi.mockImplementationOnce(async (_tjeneste, _fil, signal) => {
    await new Promise<void>((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('stoppet'))));
  });
  await t.api('POST', url, { handling: 'start' });
  await vi.waitFor(() => expect(kopi).toHaveBeenCalledTimes(2));
  expect(kopi.mock.calls[1][1].original_name).toBe('utenfor');
  expect((await t.api('POST', url, { handling: 'start' })).status).toBe(409);
  await t.api('POST', url, { handling: 'stopp' });
  expect(kopi.mock.calls[1][2].aborted).toBe(true);
  expect((await t.api('GET', url)).json.plan.aktiv).toBe(false);
});
