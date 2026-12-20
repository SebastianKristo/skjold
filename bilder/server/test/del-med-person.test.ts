import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeApp, makeImage, setupAdmin, type TestApp } from './helpers.js';
import { falskSmtp } from './smtp-falsk.js';

/** «Del med en person»: en bruker får et delt album, andre får en delt lenke på e-post. */

let t: TestApp;
let uten: TestApp;
let smtp: Awaited<ReturnType<typeof falskSmtp>>;
const ids: string[] = [];
let album = '';
let kari = '';

async function lagBilder(app: TestApp, antall: number, frø: number) {
  const src = join(app.dir, 'kilde');
  mkdirSync(src, { recursive: true });
  const ut: string[] = [];
  for (let i = 0; i < antall; i++) {
    const f = await makeImage(src, `b${frø + i}.jpg`, { date: `2024:0${i + 1}:10 12:00:00`, seed: frø + i });
    ut.push((await app.upload(readFileSync(f), `b${frø + i}.jpg`)).json.id);
  }
  await app.ctx.jobs.drain();
  return ut;
}

beforeAll(async () => {
  smtp = await falskSmtp();
  t = await makeApp({ env: { PUBLIC_URL: 'https://bilder.eksempel.no', SKJOLD_EPOST_SMTP_URL: smtp.url, SKJOLD_EPOST_FRA: 'Skjold <ikke-svar@eksempel.no>' } });
  await setupAdmin(t);
  ids.push(...(await lagBilder(t, 4, 300)));
  album = (await t.api('POST', '/api/albums', { name: 'Hytta', asset_ids: [ids[0]] })).json.id;
  await t.api('POST', '/api/admin/users', { email: 'kari@eksempel.no', name: 'Kari', password: 'kari-passord' });
  kari = (await t.api('POST', '/api/auth/login', { email: 'kari@eksempel.no', password: 'kari-passord' }, '')).json.token;
  uten = await makeApp({ env: { PUBLIC_URL: 'https://bilder.eksempel.no' } });
  await setupAdmin(uten);
});
afterAll(async () => {
  await t.stop();
  await uten.stop();
  await smtp.lukk();
});

describe('del med en person', () => {
  it('validerer e-posten', async () => {
    expect((await t.api('POST', '/api/deling/person', { email: 'ikke-en-epost', asset_ids: [ids[1]] })).status).toBe(400);
    expect((await t.api('POST', '/api/deling/person', { email: 'admin@eksempel.no', asset_ids: [ids[1]] })).json.error).toMatch(/din egen/);
    expect((await t.api('POST', '/api/deling/person', { email: 'kari@eksempel.no' })).status).toBe(400);
  });

  it('en bruker får albumet «Delt med <navn>», og samme album neste gang', async () => {
    const r = await t.api('POST', '/api/deling/person', { email: 'Kari@Eksempel.no', asset_ids: [ids[1], ids[2]], rolle: 'editor', melding: 'Fra turen' });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ type: 'bruker', bruker: { name: 'Kari', email: 'kari@eksempel.no' }, album: { name: 'Delt med Kari' }, nytt_album: true, lagt_til: 2, rolle: 'editor' });
    expect(r.json.email).toEqual({ sent: true, via: 'smtp' });
    const b = smtp.brev.at(-1)!;
    expect(b.til).toEqual(['<kari@eksempel.no>']);
    expect(b.tekst).toContain(`https://bilder.eksempel.no/album/${r.json.album.id}`);
    expect(b.tekst).toContain('Du kan se og legge til bilder.');
    expect(b.tekst).not.toContain('Skriv inn navnet ditt');

    const r2 = await t.api('POST', '/api/deling/person', { email: 'kari@eksempel.no', asset_ids: [ids[3]], rolle: 'viewer' });
    expect(r2.json).toMatchObject({ album: { id: r.json.album.id }, nytt_album: false, lagt_til: 1, rolle: 'viewer' });

    // Kari ser albumet med alle tre bildene, og kan bare se.
    const liste = await t.api('GET', '/api/albums', undefined, kari);
    const delt = liste.json.find((a: any) => a.id === r.json.album.id);
    expect(delt).toMatchObject({ role: 'viewer', asset_count: 3, owner_name: 'Admin' });
  });

  it('et valgt album deles med brukeren', async () => {
    const r = await t.api('POST', '/api/deling/person', { email: 'kari@eksempel.no', album_id: album, rolle: 'viewer' });
    expect(r.json).toMatchObject({ type: 'bruker', album: { id: album, name: 'Hytta' }, nytt_album: false, lagt_til: 0 });
    expect((await t.api('GET', `/api/albums/${album}`, undefined, kari)).json.role).toBe('viewer');
    // Albumet til en annen: nei.
    expect((await t.api('POST', '/api/deling/person', { email: 'admin@eksempel.no', album_id: album }, kari)).status).toBe(404);
    expect((await t.api('POST', '/api/deling/person', { email: 'ola@eksempel.no', album_id: album }, kari)).status).toBe(404);
  });

  it('andre får en delt lenke på e-post, med passord og utløp', async () => {
    const utloper = new Date(Date.now() + 7 * 86_400_000).toISOString();
    const r = await t.api('POST', '/api/deling/person', { email: 'nina@eksempel.no', asset_ids: [ids[1], ids[2]], password: 'hemmelig', expires_at: utloper, melding: 'Se her' });
    expect(r.status).toBe(200);
    expect(r.json.type).toBe('lenke');
    expect(r.json.email).toEqual({ sent: true, via: 'smtp' });
    expect(r.json.url).toMatch(/^https:\/\/bilder\.eksempel\.no\/s\/[\w-]+$/);
    expect(r.json.lenke).toMatchObject({ has_password: true, allow_download: true });
    const b = smtp.brev.at(-1)!;
    expect(b.til).toEqual(['<nina@eksempel.no>']);
    expect(b.emne).toBe('Admin har delt «2 bilder» med deg');
    expect(b.tekst).toContain('Lenken har passord. Du får det av Admin.');
    expect(b.tekst).toContain(r.json.url);
    expect(b.tekst).not.toContain('hemmelig');
    // Lenken krever passordet.
    const key = r.json.lenke.key;
    expect((await t.api('GET', `/api/shared/${key}`, undefined, '')).status).toBe(401);
    expect((await t.api('GET', `/api/shared/${key}?password=hemmelig`, undefined, '')).json.assets).toHaveLength(2);
    // For kort passord og utløp bakover i tid avvises.
    expect((await t.api('POST', '/api/deling/person', { email: 'nina@eksempel.no', asset_ids: [ids[1]], password: 'ab' })).status).toBe(400);
    expect((await t.api('POST', '/api/deling/person', { email: 'nina@eksempel.no', asset_ids: [ids[1]], expires_at: '2020-01-01T00:00:00Z' })).status).toBe(400);
  });

  it('forslag: brukerne og tidligere mottakere, uten deg selv', async () => {
    const r = await t.api('GET', '/api/deling/forslag');
    expect(r.json.epost).toBe('smtp');
    expect(r.json.brukere.map((b: any) => b.email)).toEqual(['kari@eksempel.no']);
    const tidligere = r.json.tidligere.map((x: any) => x.email);
    expect(tidligere).toContain('nina@eksempel.no');
    expect(tidligere).toContain('kari@eksempel.no');
    expect(tidligere).not.toContain('admin@eksempel.no');
  });

  it('uten e-postoppsett: lenken kommer tilbake, og appen viser den', async () => {
    const [id] = await lagBilder(uten, 1, 900);
    expect((await uten.api('GET', '/api/deling/forslag')).json.epost).toBeNull();
    const r = await uten.api('POST', '/api/deling/person', { email: 'nina@eksempel.no', asset_ids: [id] });
    expect(r.json).toMatchObject({ type: 'lenke', email: { sent: false, reason: 'ikke_satt_opp' } });
    expect(r.json.url).toMatch(/\/s\/[\w-]+$/);
  });
});

it('samtaler viser bare egne delinger, lagrer uten kopi og respekterer tilbaketrekking', async () => {
  const meg = (await t.api('GET','/api/me')).json.id;
  const hun = (await t.api('GET','/api/me',undefined,kari)).json.id;
  const hent = async () => (await t.api('GET','/api/samtaler/'+meg,undefined,kari)).json.meldinger;
  await t.api('POST','/api/deling/person',{email:'kari@eksempel.no',album_id:album,melding:'Bilder fra hytta'});
  const inn = (await t.api('GET','/api/samtaler',undefined,kari)).json;
  expect(inn[0]).toMatchObject({id:meg,ulest:true});
  expect((await hent()).some((m:any)=>m.tekst==='Bilder fra hytta')).toBe(true);
  const [id] = await lagBilder(t,1,999);
  const delt = (await hent()).find((m:any)=>m.album_id===album);
  expect(delt.bilder).toEqual([ids[0]]);
  await t.api('POST','/api/meldinger/'+delt.id+'/lagre',{},kari);
  expect((await t.api('GET','/api/timeline/buckets',undefined,kari)).json).toHaveLength(1);
  await t.api('PUT','/api/albums/'+album+'/members',{members:[]});
  expect((await hent()).find((m:any)=>m.id===delt.id).bilder).toEqual([]);
  expect((await t.api('POST','/api/samtaler/'+hun,{bilder:[id],tekst:'Hei!'})).status).toBe(200);
  const [m] = await hent();
  expect(m).toMatchObject({egen:false,bilder:[id],tekst:'Hei!'});
  expect((await t.api('POST','/api/samtaler/'+meg,{bilder:[id]},kari)).status).toBe(403);
  expect((await t.api('GET','/api/assets/'+id,undefined,kari)).status).toBe(200);
  const lagre = '/api/meldinger/'+m.id+'/lagre';
  expect((await t.api('POST',lagre,{})).json.antall).toBe(0);
  expect((await t.api('POST',lagre,{},kari)).json.antall).toBe(1);
  expect((await t.api('POST',lagre,{},kari)).json.antall).toBe(0);
  const tidslinje = async () => (await t.api('GET','/api/timeline/buckets',undefined,kari)).json;
  expect(await tidslinje()).toHaveLength(1);
  expect((await t.api('GET','/api/timeline/bucket?bucket=2024-01',undefined,kari)).json.map((a:any)=>a.id)).toEqual([id]);
  expect((await t.api('POST','/api/samtaler/'+meg+'/lest',{nr:m.id},kari)).status).toBe(200);
  expect((await t.api('GET','/api/samtaler',undefined,kari)).json[0].ulest).toBe(false);
  expect((await t.api('POST','/api/samtaler/'+meg,{tekst:'Takk!'},kari)).status).toBe(200);
  await t.api('DELETE','/api/meldinger/'+m.id);
  expect(await tidslinje()).toHaveLength(0);
  expect((await t.api('GET','/api/assets/'+id,undefined,kari)).status).toBe(404);
});
