import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeApp, makeImage, setupAdmin, type TestApp } from './helpers.js';
import { falskSmtp } from './smtp-falsk.js';
import { lagNokkel } from '../src/epost/index.js';

/** Album delt på e-post med gjester uten konto (docs/epost.md): nøkkel, tilgang, utløp, tilbaketrekking og rettigheter. */

let t: TestApp;
let smtp: Awaited<ReturnType<typeof falskSmtp>>;
const ids: string[] = [];
let album = '';
let annetAlbum = '';
let kari = '';
let bildeFil = '';

const cookieFra = (h: unknown) => String(Array.isArray(h) ? h[0] : h).split(';')[0];

/** Kall uten innlogging, med gjestens informasjonskapsel. */
async function gjest(method: string, url: string, body?: unknown, cookie = '') {
  const r = await t.f.inject({
    method: method as any,
    url,
    headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    payload: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let json: any = null;
  try {
    json = r.json();
  } catch {
    /* ikke JSON */
  }
  return { status: r.statusCode, json, headers: r.headers, body: r.body };
}

async function lastOppSomGjest(inv: string, cookie: string, fil: Buffer, navn: string) {
  const boundary = '----skjoldgjest' + Math.random().toString(16).slice(2);
  const payload = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${navn}"\r\nContent-Type: image/jpeg\r\n\r\n`),
    fil,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const r = await t.f.inject({ method: 'POST', url: `/api/gjest/album/${inv}/upload`, headers: { cookie, 'content-type': `multipart/form-data; boundary=${boundary}` }, payload });
  return { status: r.statusCode, json: r.json() };
}

const nokkelFra = (url: string) => url.split('/g/')[1]!;
async function apne(nokkel: string, navn = 'Gjest Gjestesen') {
  const r = await gjest('POST', '/api/gjest/apne', { nokkel, navn });
  return { ...r, cookie: r.status === 200 ? cookieFra(r.headers['set-cookie']) : '' };
}

beforeAll(async () => {
  smtp = await falskSmtp();
  t = await makeApp({ env: { PUBLIC_URL: 'https://bilder.eksempel.no', SKJOLD_EPOST_SMTP_URL: smtp.url, SKJOLD_EPOST_FRA: 'Skjold <ikke-svar@eksempel.no>' } });
  await setupAdmin(t);
  const src = join(t.dir, 'kilde');
  mkdirSync(src, { recursive: true });
  for (let i = 0; i < 4; i++) {
    const f = await makeImage(src, `bilde${i}.jpg`, { date: `2024:0${i + 1}:10 12:00:00`, seed: 700 + i });
    ids.push((await t.upload(readFileSync(f), `bilde${i}.jpg`)).json.id);
  }
  bildeFil = await makeImage(src, 'fra-gjest.jpg', { date: '2024:06:01 12:00:00', seed: 999 });
  await t.ctx.jobs.drain();
  album = (await t.api('POST', '/api/albums', { name: 'Hytta', description: 'Påske', asset_ids: [ids[0], ids[1], ids[2]] })).json.id;
  annetAlbum = (await t.api('POST', '/api/albums', { name: 'Privat', asset_ids: [ids[3]] })).json.id;
  await t.api('POST', '/api/admin/users', { email: 'kari@eksempel.no', name: 'Kari', password: 'kari-passord' });
  kari = (await t.api('POST', '/api/auth/login', { email: 'kari@eksempel.no', password: 'kari-passord' }, '')).json.token;
});
afterAll(async () => {
  await t.stop();
  await smtp.lukk();
});

describe('gjester i Bilder', () => {
  it('invitasjonen sendes med SMTP og norsk mal, med offentlig HTTPS-lenke', async () => {
    expect((await t.api('GET', '/api/epost')).json).toEqual({ oppsett: 'smtp', fra: 'Skjold <ikke-svar@eksempel.no>' });
    const r = await t.api('POST', `/api/albums/${album}/invitasjoner`, { email: 'Nina@Eksempel.no', message: 'Bilder fra påsken' });
    expect(r.status).toBe(200);
    expect(r.json.email).toEqual({ sent: true, via: 'smtp' });
    expect(r.json.url).toMatch(/^https:\/\/bilder\.eksempel\.no\/g\/[\w-]+\.[\w-]+$/);
    expect(r.json.invitasjon).toMatchObject({ email: 'nina@eksempel.no', rolle: 'viewer', status: 'invitert', allow_download: true, sendt_antall: 1 });
    expect(Math.round((new Date(r.json.invitasjon.utloper).getTime() - Date.now()) / 86_400_000)).toBe(30);
    const b = smtp.brev.at(-1)!;
    expect(b.til).toEqual(['<nina@eksempel.no>']);
    expect(b.emne).toBe('Admin har delt «Hytta» med deg');
    expect(b.tekst).toContain('et album med deg i Skjold Bilder');
    expect(b.tekst).toContain('Bilder fra påsken');
    expect(b.tekst).toContain(r.json.url);
  });

  it('gjesten skriver navnet og ser albumet: rutenett, visning og nedlasting', async () => {
    const r = await t.api('POST', `/api/albums/${album}/invitasjoner`, { email: 'ola@eksempel.no' });
    const nokkel = nokkelFra(r.json.url);
    const inv = r.json.invitasjon.id;
    // Uten økt: ingenting.
    expect((await gjest('GET', `/api/gjest/album/${inv}`)).json.needs_guest).toBe(true);
    const info = await gjest('POST', '/api/gjest/info', { nokkel });
    expect(info.json).toMatchObject({ tjeneste: 'Skjold Bilder', tittel: 'Hytta', type: 'album', eier: { name: 'Admin' }, rolle: 'viewer', antall: 3, navn: null, invitasjon: null });
    expect((await gjest('POST', '/api/gjest/apne', { nokkel, navn: '' })).status).toBe(400);
    const a = await apne(nokkel, 'Ola Nordmann');
    expect(a.status).toBe(200);
    expect(a.json).toEqual({ invitasjon: inv, navn: 'Ola Nordmann' });
    expect(String(a.headers['set-cookie'])).toMatch(/skjold_gjest=[\w-]{43}; Path=\/; HttpOnly; SameSite=Strict; Max-Age=\d+; Secure/);
    const al = await gjest('GET', `/api/gjest/album/${inv}`, undefined, a.cookie);
    expect(al.status).toBe(200);
    expect(al.json).toMatchObject({ album: { name: 'Hytta' }, navn: 'Ola Nordmann', rolle: 'viewer', allow_download: true });
    expect(al.json.assets.map((x: any) => x.id).sort()).toEqual([ids[0], ids[1], ids[2]].sort());
    expect(al.json.assets[0].owner_id).toBeUndefined();
    expect((await gjest('GET', `/api/gjest/album/${inv}/assets/${ids[0]}/thumb`, undefined, a.cookie)).status).toBe(200);
    expect((await gjest('GET', `/api/gjest/album/${inv}/assets/${ids[0]}/original`, undefined, a.cookie)).status).toBe(200);
    // Bare albumet: ikke bilder fra andre album, og ingen tilgang til resten av API-et.
    expect((await gjest('GET', `/api/gjest/album/${inv}/assets/${ids[3]}/thumb`, undefined, a.cookie)).status).toBe(404);
    expect((await gjest('GET', `/api/assets/${ids[0]}`, undefined, a.cookie)).status).toBe(401);
    // Kan ikke legge til med «se».
    expect((await lastOppSomGjest(inv, a.cookie, readFileSync(bildeFil), 'x.jpg')).status).toBe(403);
    // Når siden lastes på nytt, husker den gjesten.
    expect((await gjest('POST', '/api/gjest/info', { nokkel }, a.cookie)).json).toMatchObject({ navn: 'Ola Nordmann', invitasjon: inv });
    // «Delt med» hos eieren.
    const liste = (await t.api('GET', `/api/albums/${album}/invitasjoner`)).json.invitasjoner;
    expect(liste.find((i: any) => i.id === inv)).toMatchObject({ navn: 'Ola Nordmann', status: 'apnet' });
    const logg = await t.ctx.sql.query<{ hva: string; ip: string }>('SELECT hva, ip FROM invitasjon_logg WHERE invitasjon_id = $1 ORDER BY id', [inv]);
    expect(logg.map((l) => l.hva)).toEqual(['sendt', 'apnet', 'lastet_ned']);
  });

  it('økten gjelder bare sin invitasjon', async () => {
    const a = await t.api('POST', `/api/albums/${album}/invitasjoner`, { email: 'en@eksempel.no' });
    const b = await t.api('POST', `/api/albums/${annetAlbum}/invitasjoner`, { email: 'to@eksempel.no' });
    const økt = await apne(nokkelFra(a.json.url));
    expect((await gjest('GET', `/api/gjest/album/${b.json.invitasjon.id}`, undefined, økt.cookie)).status).toBe(401);
    expect((await gjest('GET', `/api/gjest/album/${a.json.invitasjon.id}`, undefined, `skjold_gjest=${'A'.repeat(43)}`)).status).toBe(401);
  });

  it('nedlasting kan slås av', async () => {
    const r = await t.api('POST', `/api/albums/${album}/invitasjoner`, { email: 'uten@eksempel.no', allow_download: false });
    const a = await apne(nokkelFra(r.json.url));
    expect((await gjest('GET', `/api/gjest/album/${r.json.invitasjon.id}/assets/${ids[0]}/original`, undefined, a.cookie)).status).toBe(403);
    expect((await gjest('GET', `/api/gjest/album/${r.json.invitasjon.id}/assets/${ids[0]}/preview`, undefined, a.cookie)).status).toBe(200);
    expect(smtp.brev.at(-1)!.tekst).toContain('Du kan se.');
  });

  it('«legge til»: gjesten laster opp, bildet havner hos eieren i albumet med gjestens navn', async () => {
    const r = await t.api('POST', `/api/albums/${album}/invitasjoner`, { email: 'bidrag@eksempel.no', role: 'contributor' });
    expect(smtp.brev.at(-1)!.tekst).toContain('legge til bilder');
    const a = await apne(nokkelFra(r.json.url), 'Bidragsyter');
    const inv = r.json.invitasjon.id;
    const opp = await lastOppSomGjest(inv, a.cookie, readFileSync(bildeFil), 'fra-gjest.jpg');
    expect(opp.status).toBe(200);
    await t.ctx.jobs.drain();
    const al = (await gjest('GET', `/api/gjest/album/${inv}`, undefined, a.cookie)).json;
    expect(al.assets.find((x: any) => x.id === opp.json.id)).toMatchObject({ lagt_til_av: 'Bidragsyter' });
    // Eieren eier bildet.
    expect((await t.api('GET', `/api/assets/${opp.json.id}`)).status).toBe(200);
    expect((await t.api('GET', `/api/albums/${album}`)).json.assets.some((x: any) => x.id === opp.json.id)).toBe(true);
  });

  it('«legge til»: et bilde eieren har fra før havner ikke i albumet, og gjesten får ikke id-en', async () => {
    const r = await t.api('POST', `/api/albums/${album}/invitasjoner`, { email: 'dobbel@eksempel.no', role: 'contributor' });
    const a = await apne(nokkelFra(r.json.url));
    const inv = r.json.invitasjon.id;
    const opp = await lastOppSomGjest(inv, a.cookie, readFileSync(join(t.dir, 'kilde', 'bilde3.jpg')), 'kopi.jpg');
    expect(opp.status).toBe(200);
    expect(opp.json).toEqual({ ok: true });
    const al = (await gjest('GET', `/api/gjest/album/${inv}`, undefined, a.cookie)).json;
    expect(al.assets.map((x: any) => x.id)).not.toContain(ids[3]);
  });

  it('låste mapper deles aldri: bilder flyttet til en avlukket mappe forsvinner for gjesten', async () => {
    const r = await t.api('POST', `/api/albums/${album}/invitasjoner`, { email: 'laas@eksempel.no' });
    const inv = r.json.invitasjon.id;
    const a = await apne(nokkelFra(r.json.url));
    const fo = await t.api('POST', '/api/private-folders', { name: 'Låst', asset_ids: [ids[2]], require_unlock: true, pin: '1234' });
    expect(fo.status).toBe(200);
    const al = (await gjest('GET', `/api/gjest/album/${inv}`, undefined, a.cookie)).json;
    expect(al.assets.map((x: any) => x.id)).not.toContain(ids[2]);
    expect((await gjest('GET', `/api/gjest/album/${inv}/assets/${ids[2]}/thumb`, undefined, a.cookie)).status).toBe(404);
    expect((await gjest('GET', `/api/gjest/album/${inv}/assets/${ids[2]}/original`, undefined, a.cookie)).status).toBe(404);
  });

  it('feil, endret og utløpt nøkkel virker ikke', async () => {
    const r = await t.api('POST', `/api/albums/${album}/invitasjoner`, { email: 'kort@eksempel.no', dager: 1 });
    const nokkel = nokkelFra(r.json.url);
    expect((await gjest('POST', '/api/gjest/info', { nokkel: nokkel.slice(0, -2) + 'xx' })).status).toBe(404);
    const falsk = lagNokkel('feil', { tjeneste: 'bilder', id: r.json.invitasjon.id, ressurs: album, epost: 'kort@eksempel.no', utloper: Date.now() + 86_400_000 });
    expect((await gjest('POST', '/api/gjest/apne', { nokkel: falsk, navn: 'X' })).status).toBe(404);
    // En nøkkel fra Drive virker ikke i Bilder.
    const drive = lagNokkel(t.ctx.secret, { tjeneste: 'drive', id: r.json.invitasjon.id, ressurs: album, epost: 'kort@eksempel.no', utloper: Date.now() + 86_400_000 });
    expect((await gjest('POST', '/api/gjest/info', { nokkel: drive })).status).toBe(404);
    const a = await apne(nokkel);
    await t.ctx.sql.query(`UPDATE album_invitasjoner SET expires_at = now() - interval '1 minute' WHERE id = $1`, [r.json.invitasjon.id]);
    expect((await gjest('POST', '/api/gjest/info', { nokkel })).status).toBe(404);
    expect((await gjest('GET', `/api/gjest/album/${r.json.invitasjon.id}`, undefined, a.cookie)).status).toBe(401);
    const liste = (await t.api('GET', `/api/albums/${album}/invitasjoner`)).json.invitasjoner;
    expect(liste.find((i: any) => i.id === r.json.invitasjon.id).status).toBe('utlopt');
  });

  it('send på nytt, «Fjern tilgang» og bare eieren', async () => {
    const r = await t.api('POST', `/api/albums/${album}/invitasjoner`, { email: 'igjen@eksempel.no' });
    const id = r.json.invitasjon.id;
    const nytt = await t.api('POST', `/api/invitasjoner/${id}/send`, { message: 'Husk denne' });
    expect(nytt.json.invitasjon).toMatchObject({ melding: 'Husk denne', sendt_antall: 2 });
    expect(smtp.brev.at(-1)!.tekst).toContain('Husk denne');
    expect((await t.api('POST', `/api/albums/${album}/invitasjoner`, { email: 'x@eksempel.no' }, kari)).status).toBe(404);
    expect((await t.api('GET', `/api/albums/${album}/invitasjoner`, undefined, kari)).status).toBe(404);
    expect((await t.api('DELETE', `/api/invitasjoner/${id}`, undefined, kari)).status).toBe(404);
    const a = await apne(nokkelFra(r.json.url));
    expect((await gjest('GET', `/api/gjest/album/${id}`, undefined, a.cookie)).status).toBe(200);
    expect((await t.api('DELETE', `/api/invitasjoner/${id}`)).status).toBe(200);
    expect((await gjest('GET', `/api/gjest/album/${id}`, undefined, a.cookie)).status).toBe(401);
    expect((await gjest('POST', '/api/gjest/info', { nokkel: nokkelFra(r.json.url) })).status).toBe(404);
  });

  it('«Glem meg» og grenser', async () => {
    const r = await t.api('POST', `/api/albums/${album}/invitasjoner`, { email: 'glem@eksempel.no' });
    const nokkel = nokkelFra(r.json.url);
    const a = await apne(nokkel);
    const g = await gjest('POST', '/api/gjest/glem', {}, a.cookie);
    expect(String(g.headers['set-cookie'])).toContain('Max-Age=0');
    expect((await gjest('GET', `/api/gjest/album/${r.json.invitasjon.id}`, undefined, a.cookie)).status).toBe(401);
    const svar: number[] = [];
    for (let i = 0; i < 10; i++) svar.push((await gjest('POST', '/api/gjest/apne', { nokkel, navn: `N${i}` })).status);
    expect(svar).toContain(429);
  });

  it('gjestesiden /g/<nøkkel> serveres uten web-appen, uten referer', async () => {
    const r = await gjest('GET', '/g/abc.def');
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toContain('text/html');
    expect(r.headers['referrer-policy']).toBe('no-referrer');
    expect(r.body).toContain('Hva heter du?');
  });
});
