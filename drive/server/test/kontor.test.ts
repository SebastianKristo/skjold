import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { internDriveAdresse, privatAdresse, standardAvhengigheter } from '../src/kontor/intern.js';
import { Nøkler } from '../src/kontor/nokkel.js';
import { lesZip } from '../src/kontor/odf.js';
import { handlingsUrl, lesOppdagelse } from '../src/kontor/oppdagelse.js';
import { fraWopiNavn, tilWopiNavn } from '../src/kontor/wopi.js';
import { addUser, enc, makeApp, setupAdmin, type TestApp } from './helpers.js';

// En liten falsk motor: bare /hosting/discovery, slik Collabora Online svarer.
const XML = (base: string) => `<?xml version="1.0" encoding="utf-8"?>
<wopi-discovery><net-zone name="external-http">
 <app favIconUrl="${base}/x.svg" name="writer">
  <action default="true" ext="docx" name="edit" urlsrc="${base}/browser/abc/cool.html?"/>
  <action ext="docx" name="view" urlsrc="${base}/browser/abc/cool.html?"/>
  <action ext="doc" name="view" urlsrc="${base}/browser/abc/cool.html?"/>
 </app>
 <app name="calc"><action ext="xlsx" name="edit" urlsrc="${base}/browser/abc/cool.html?"/></app>
 <app name="impress"><action ext="pptx" name="edit" urlsrc="${base}/browser/abc/cool.html?&lt;ui=UI_LLCC&amp;&gt;"/></app>
</net-zone></wopi-discovery>`;

let motor: Server;
let motorUrl = '';
beforeAll(async () => {
  motor = createServer((req, res) => {
    if (req.url === '/hosting/discovery') {
      res.writeHead(200, { 'content-type': 'text/xml' });
      res.end(XML('http://skjold-kontor:9980'));
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise<void>((r) => motor.listen(0, '127.0.0.1', r));
  motorUrl = `http://127.0.0.1:${(motor.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => motor.close(() => r())));

const KONTOR = 'https://kontor.eksempel.no';

async function medKontor(t: TestApp) {
  const r = await t.api('PUT', '/api/admin/kontor', { url: KONTOR, intern_url: motorUrl, wopi_url: 'http://skjold-drive:8484' });
  expect(r.status).toBe(200);
  expect(r.json.ok).toBe(true);
}

/** Rå WOPI-kall (som motoren gjør dem). */
async function wopi(t: TestApp, method: 'GET' | 'POST', url: string, headers: Record<string, string> = {}, body?: string | Buffer) {
  const r = await t.app.f.inject({ method, url, headers: { 'content-type': 'application/octet-stream', ...headers }, ...(body !== undefined ? { payload: body } : {}) });
  let json: any;
  try {
    json = r.json();
  } catch {
    json = undefined;
  }
  return { status: r.statusCode, json, headers: r.headers, body: r.body, raw: r.rawPayload };
}

async function åpne(t: TestApp, id: string, token?: string, extra: Record<string, unknown> = {}) {
  const r = await t.api('POST', '/api/kontor/apne', { id, ...extra }, token, { origin: 'https://drive.eksempel.no' });
  return r;
}

const fil = (r: { json: any }) => `/wopi/files/${r.json.id}`;
const tok = (r: { json: any }) => `access_token=${enc(r.json.form.access_token)}`;

describe('hjelpere', () => {
  it('leser oppdagelsen og lager adressen iframen poster til', () => {
    const d = lesOppdagelse(XML('http://skjold-kontor:9980'));
    expect(d.get('docx')).toEqual({ edit: 'http://skjold-kontor:9980/browser/abc/cool.html?', view: 'http://skjold-kontor:9980/browser/abc/cool.html?' });
    expect(d.get('doc')?.edit).toBeUndefined();
    expect(d.get('pptx')?.edit).toContain('<ui=UI_LLCC&>');
    const u = handlingsUrl(d.get('pptx')!.edit!, KONTOR, 'http://skjold-drive:8484/wopi/files/abc');
    expect(u).toBe(`${KONTOR}/browser/abc/cool.html?WOPISrc=${enc('http://skjold-drive:8484/wopi/files/abc')}&lang=nb-NO`);
  });

  it('koder og leser filnavn i WOPI-hoder (UTF-7)', () => {
    expect(fraWopiNavn('Rapport +AOU-rsplan.docx')).toBe('Rapport årsplan.docx');
    expect(fraWopiNavn('a+-b.docx')).toBe('a+b.docx');
    expect(fraWopiNavn(Buffer.from('Møte.docx').toString('latin1'))).toBe('Møte.docx');
    expect(fraWopiNavn(tilWopiNavn('Søknad + vedlegg (2).docx'))).toBe('Søknad + vedlegg (2).docx');
  });

  it('nøkler: signert, bundet til fil og med utløp', () => {
    const n = new Nøkler('hemmelig');
    const a = n.lag({ f: 'fil1', u: 'u1', s: null, w: 1, o: 'https://drive.eksempel.no' }, 60_000);
    expect(n.les(a.token)?.f).toBe('fil1');
    expect(new Nøkler('annen').les(a.token)).toBeNull();
    const [body, sig] = a.token.split('.');
    const endret = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body!, 'base64url').toString()), w: 1, f: 'fil2' })).toString('base64url');
    expect(n.les(`${endret}.${sig}`)).toBeNull();
    expect(n.les(n.lag({ f: 'fil1', u: 'u1', s: null, w: 1, o: '' }, -1).token)).toBeNull();
    expect(n.les('tull')).toBeNull();
  });
});

describe('Skjold Kontor i Drive', () => {
  let t: TestApp;
  let ola: { token: string; user: any };
  let per: { token: string; user: any };
  beforeAll(async () => {
    t = await makeApp();
    await setupAdmin(t);
    ola = await addUser(t, 'ola');
    per = await addUser(t, 'per');
  });
  afterAll(() => t.stop());

  it('er av til adressen er satt, og bare admin kan sette den', async () => {
    expect((await t.api('GET', '/api/kontor')).json).toEqual({ aktiv: false, typer: [], ny: [] });
    expect((await t.api('PUT', '/api/admin/kontor', { url: KONTOR }, ola.token)).status).toBe(403);
    expect((await t.api('PUT', '/api/admin/kontor', { url: 'ftp://x' })).status).toBe(400);
    expect((await t.api('POST', '/api/kontor/ny', { slag: 'dokument' })).status).toBe(200);
    const id = (await t.api('GET', '/api/files?path=/')).json.entries[0].id;
    expect((await åpne(t, id)).status).toBe(404);
    await medKontor(t);
    const k = await t.api('GET', '/api/kontor');
    expect(k.json.aktiv).toBe(true);
    expect(k.json.typer).toEqual(['docx', 'xlsx', 'pptx', 'doc']);
    expect(k.json.ny).toEqual(['dokument', 'regneark', 'presentasjon']);
    const a = await t.api('GET', '/api/admin/kontor');
    expect(a.json).toMatchObject({ url: KONTOR, intern_url: motorUrl, wopi_url: 'http://skjold-drive:8484', kilde: 'innstilling', miljo: false, ok: true });
  });

  it('Ny → Dokument / Regneark / Presentasjon lager filer fra malene med ledige navn', async () => {
    const d = await t.api('POST', '/api/kontor/ny', { slag: 'dokument' });
    expect(d.json.name).toBe('Dokument uten navn (2).docx');
    const r = await t.api('POST', '/api/kontor/ny', { slag: 'regneark', navn: 'Budsjett 2027' });
    expect(r.json.name).toBe('Budsjett 2027.xlsx');
    expect(r.json.size).toBeGreaterThan(1000);
    const p = await t.api('POST', '/api/kontor/ny', { slag: 'presentasjon', navn: 'Foredrag.pptx' });
    expect(p.json.name).toBe('Foredrag.pptx');
    expect((await t.api('POST', '/api/kontor/ny', { slag: 'tegning' })).status).toBe(400);
    // Med sti i eget tre (appene).
    await t.api('POST', '/api/files/folder', { path: '/Jobb' });
    const m = await t.api('POST', '/api/kontor/ny', { slag: 'dokument', mappe: '/Jobb', navn: 'Notat' });
    expect(m.json.path).toBe('/Jobb/Notat.docx');
    expect((await t.api('POST', '/api/kontor/ny', { slag: 'dokument', mappe: '/Finnes ikke' })).status).toBe(404);
    // I en mappe som er delt med meg som leser: ikke lov.
    const mappe = await t.api('POST', '/api/files/folder', { path: '/Delt' });
    await t.api('POST', '/api/shares', { id: mappe.json.id, kind: 'user', user_id: ola.user.id, role: 'viewer' });
    expect((await t.api('POST', '/api/kontor/ny', { slag: 'dokument', parent_id: mappe.json.id }, ola.token)).status).toBe(403);
  });

  it('åpner med riktig modus etter delingen, og CheckFileInfo følger med', async () => {
    const d = await t.api('POST', '/api/kontor/ny', { slag: 'dokument', navn: 'Plan' });
    const id = d.json.id;
    const eier = await åpne(t, id, undefined, { tema: 'lys' });
    expect(eier.status).toBe(200);
    expect(eier.json.modus).toBe('rediger');
    expect(eier.json.action).toBe(`${KONTOR}/browser/abc/cool.html?WOPISrc=${enc(`http://skjold-drive:8484/wopi/files/${id}`)}&lang=nb-NO`);
    expect(eier.json.form.ui_defaults).toContain('UITheme=light');
    expect(eier.json.form.theme).toBe('skjold');
    expect(Number(eier.json.form.access_token_ttl)).toBeGreaterThan(Date.now());
    const info = await wopi(t, 'GET', `${fil(eier)}?${tok(eier)}`);
    expect(info.status).toBe(200);
    expect(info.json).toMatchObject({ BaseFileName: 'Plan.docx', UserCanWrite: true, ReadOnly: false, IsOwner: true, EnableShare: true, SupportsLocks: true, PostMessageOrigin: 'https://drive.eksempel.no', UserFriendlyName: 'Kari Nordmann' });
    expect(info.headers['cache-control']).toBe('no-store');

    // Uten tilgang: finnes ikke.
    expect((await åpne(t, id, ola.token)).status).toBe(404);
    // Leser: bare se.
    const s = await t.api('POST', '/api/shares', { id, kind: 'user', user_id: ola.user.id, role: 'viewer' });
    const leser = await åpne(t, id, ola.token);
    expect(leser.json.modus).toBe('se');
    const li = await wopi(t, 'GET', `${fil(leser)}?${tok(leser)}`);
    expect(li.json).toMatchObject({ UserCanWrite: false, ReadOnly: true, IsOwner: false, EnableShare: false, UserCanNotWriteRelative: true });
    expect((await wopi(t, 'POST', `${fil(leser)}/contents?${tok(leser)}`, { 'x-wopi-override': 'PUT' }, 'hei')).status).toBe(403);
    expect((await wopi(t, 'POST', `${fil(leser)}?${tok(leser)}`, { 'x-wopi-override': 'LOCK', 'x-wopi-lock': 'l' })).status).toBe(403);
    // Kommentator: kan kommentere.
    await t.api('PATCH', `/api/shares/${s.json.id}`, { role: 'commenter' });
    const kom = await åpne(t, id, ola.token);
    expect(kom.json.modus).toBe('kommentar');
    expect((await wopi(t, 'GET', `${fil(kom)}?${tok(kom)}`)).json).toMatchObject({ UserCanWrite: true, UserCanOnlyComment: true });
    // Redaktør: redigerer. Nedgradert underveis: samme nøkkel kan ikke lenger skrive.
    await t.api('PATCH', `/api/shares/${s.json.id}`, { role: 'editor' });
    const red = await åpne(t, id, ola.token);
    expect(red.json.modus).toBe('rediger');
    expect((await wopi(t, 'GET', `${fil(red)}?${tok(red)}`)).json.UserCanWrite).toBe(true);
    await t.api('PATCH', `/api/shares/${s.json.id}`, { role: 'viewer' });
    expect((await wopi(t, 'GET', `${fil(red)}?${tok(red)}`)).json.UserCanWrite).toBe(false);
    // Delingen stoppes: nøkkelen virker ikke lenger.
    await t.api('DELETE', `/api/shares/${s.json.id}`);
    expect((await wopi(t, 'GET', `${fil(red)}?${tok(red)}`)).status).toBe(401);
    // Ber eieren bare om å se, får den bare se.
    expect((await åpne(t, id, undefined, { modus: 'se' })).json.modus).toBe('se');
  });

  it('avviser ugyldige, endrede, utløpte og feil-fil-nøkler', async () => {
    const a = (await t.api('POST', '/api/kontor/ny', { slag: 'dokument', navn: 'A' })).json.id;
    const b = (await t.api('POST', '/api/kontor/ny', { slag: 'dokument', navn: 'B' })).json.id;
    const ra = await åpne(t, a);
    expect((await wopi(t, 'GET', `/wopi/files/${a}`)).status).toBe(401);
    expect((await wopi(t, 'GET', `/wopi/files/${a}?access_token=tull`)).status).toBe(401);
    expect((await wopi(t, 'GET', `/wopi/files/${b}?${tok(ra)}`)).status).toBe(401);
    expect((await wopi(t, 'GET', `/wopi/files/${b}/contents?${tok(ra)}`)).status).toBe(401);
    const n = new Nøkler(t.app.ctx.secret);
    const utløpt = n.lag({ f: a, u: ola.user.id, s: null, w: 1, o: '' }, -1000);
    expect((await wopi(t, 'GET', `/wopi/files/${a}?access_token=${enc(utløpt.token)}`)).status).toBe(401);
    // Riktig signatur, men en bruker uten tilgang.
    const fremmed = n.lag({ f: a, u: per.user.id, s: null, w: 1, o: '' }, 60_000);
    expect((await wopi(t, 'GET', `/wopi/files/${a}?access_token=${enc(fremmed.token)}`)).status).toBe(401);
    // I papirkurven: finnes ikke.
    await t.api('DELETE', `/api/files?id=${a}`);
    expect((await wopi(t, 'GET', `/wopi/files/${a}?${tok(ra)}`)).status).toBe(404);
  });

  it('miniatyren: nytt dokument får første side, og lagring fra Kontor (PutFile) gir ny miniatyr', async () => {
    const thumbs = t.app.ctx.thumbs;
    const farger = ['#c0392b', '#2e86de'];
    const kall: string[] = [];
    // Motoren (convert-to) byttes ut: første kall gir rød side, neste blå. Filene fra testene før er ferdige først.
    await thumbs.tom();
    thumbs.motor = async (_abs, navn) => {
      kall.push(navn);
      return sharp({ create: { width: 210, height: 297, channels: 3, background: farger[Math.min(kall.length - 1, 1)] } }).png().toBuffer();
    };
    const miniatyr = (id: string) => t.app.f.inject({ method: 'GET', url: `/api/thumb?id=${id}&size=256`, headers: { authorization: `Bearer ${t.token}` } });
    try {
      const d = (await t.api('POST', '/api/kontor/ny', { slag: 'dokument', navn: 'Miniatyr' })).json;
      expect(d.has_thumb).toBe(true);
      await thumbs.tom();
      const r1 = await miniatyr(d.id);
      expect(r1.statusCode).toBe(200);
      expect((await sharp(r1.rawPayload).stats()).dominant.r).toBeGreaterThan(150);
      expect(kall).toEqual(['Miniatyr.docx']);

      const r = await åpne(t, d.id);
      const lagret = await wopi(t, 'POST', `${fil(r)}/contents?${tok(r)}`, { 'x-wopi-override': 'PUT' }, Buffer.from('PK ny versjon'));
      expect(lagret.status).toBe(200);
      await thumbs.tom();
      expect(kall).toHaveLength(2);
      const r2 = await miniatyr(d.id);
      expect(r2.statusCode).toBe(200);
      expect(r2.headers.etag).not.toBe(r1.headers.etag);
      const { dominant } = await sharp(r2.rawPayload).stats();
      expect(dominant.b).toBeGreaterThan(150);
      expect(dominant.r).toBeLessThan(100);
    } finally {
      thumbs.motor = null;
    }
  });

  it('GetFile, låser og PutFile med konflikter og versjoner', async () => {
    const d = (await t.api('POST', '/api/kontor/ny', { slag: 'dokument', navn: 'Lås' })).json;
    const r = await åpne(t, d.id);
    const url = `${fil(r)}?${tok(r)}`;
    const innhold = await wopi(t, 'GET', `${fil(r)}/contents?${tok(r)}`);
    expect(innhold.status).toBe(200);
    expect(innhold.raw.subarray(0, 2).toString()).toBe('PK');
    expect(innhold.headers['x-wopi-itemversion']).toBe(d.etag);

    const L = (lock: string, override: string, extra: Record<string, string> = {}) => wopi(t, 'POST', url, { 'x-wopi-override': override, 'x-wopi-lock': lock, ...extra });
    expect((await L('', 'GET_LOCK')).headers['x-wopi-lock']).toBe('');
    expect((await L('A', 'LOCK')).status).toBe(200);
    expect((await L('A', 'LOCK')).status).toBe(200); // samme lås igjen = forny
    const k = await L('B', 'LOCK');
    expect(k.status).toBe(409);
    expect(k.headers['x-wopi-lock']).toBe('A');
    expect((await L('', 'GET_LOCK')).headers['x-wopi-lock']).toBe('A');
    expect((await L('B', 'REFRESH_LOCK')).status).toBe(409);
    expect((await L('A', 'REFRESH_LOCK')).status).toBe(200);
    expect((await L('B', 'UNLOCK')).status).toBe(409);
    // UnlockAndRelock
    expect((await L('C', 'LOCK', { 'x-wopi-oldlock': 'feil' })).status).toBe(409);
    expect((await L('C', 'LOCK', { 'x-wopi-oldlock': 'A' })).status).toBe(200);
    expect((await L('', 'GET_LOCK')).headers['x-wopi-lock']).toBe('C');

    const put = (lock: string | null, data: string, extra: Record<string, string> = {}) =>
      wopi(t, 'POST', `${fil(r)}/contents?${tok(r)}`, { 'x-wopi-override': 'PUT', ...(lock !== null ? { 'x-wopi-lock': lock } : {}), ...extra }, data);
    // Låst av en annen økt.
    const p1 = await put('A', 'feil lås');
    expect(p1.status).toBe(409);
    expect(p1.headers['x-wopi-lock']).toBe('C');
    // Riktig lås: lagres, og den gamle blir en versjon.
    const p2 = await put('C', 'versjon 2');
    expect(p2.status).toBe(200);
    expect(Date.parse(p2.json.LastModifiedTime)).toBeGreaterThan(0);
    const info = await t.api('GET', `/api/files/info?id=${d.id}`);
    expect(info.json.size).toBe('versjon 2'.length);
    expect(info.json.versions).toBe(1);
    expect(p2.headers['x-wopi-itemversion']).toBe(info.json.etag);
    // Endret et annet sted siden motoren åpnet filen (Collabora: X-COOL-WOPI-Timestamp): 1010.
    const p3 = await put('C', 'gammel', { 'x-cool-wopi-timestamp': new Date(info.json.mtime - 5000).toISOString() });
    expect(p3.status).toBe(409);
    expect(p3.json.COOLStatusCode).toBe(1010);
    const p4 = await put('C', 'versjon 3', { 'x-cool-wopi-timestamp': p2.json.LastModifiedTime });
    expect(p4.status).toBe(200);
    // Låsen er borte, men klienten tror den har den: konflikt. Uten lås-hode: lagres.
    expect((await L('C', 'UNLOCK')).status).toBe(200);
    expect((await put('C', 'tapt lås')).status).toBe(409);
    expect((await put(null, 'versjon 4')).status).toBe(200);
    expect((await t.api('GET', `/api/files/versions?id=${d.id}`)).json.versions.length).toBe(3);
    // CheckFileInfo viser ny versjon.
    const ci = await wopi(t, 'GET', url);
    expect(ci.json.Size).toBe('versjon 4'.length);
  });

  it('PutRelativeFile (Lagre som) og RenameFile', async () => {
    const d = (await t.api('POST', '/api/kontor/ny', { slag: 'dokument', navn: 'Søknad' })).json;
    const r = await åpne(t, d.id);
    const url = `${fil(r)}?${tok(r)}`;
    const rel = await wopi(t, 'POST', url, { 'x-wopi-override': 'PUT_RELATIVE', 'x-wopi-suggestedtarget': '.pdf', 'x-wopi-size': '3' }, 'pdf');
    expect(rel.status).toBe(200);
    expect(rel.json.Name).toBe('Søknad.pdf');
    expect(rel.json.Url).toMatch(/^http:\/\/skjold-drive:8484\/wopi\/files\/[^?]+\?access_token=/);
    const nyUrl = new URL(rel.json.Url);
    expect((await wopi(t, 'GET', `${nyUrl.pathname}${nyUrl.search}`)).json.BaseFileName).toBe('Søknad.pdf');
    // Samme forslag igjen: ledig navn.
    const rel2 = await wopi(t, 'POST', url, { 'x-wopi-override': 'PUT_RELATIVE', 'x-wopi-suggestedtarget': '.pdf' }, 'pdf');
    expect(rel2.json.Name).toBe('Søknad (2).pdf');
    // Fast navn som finnes: 409 med et ledig forslag. Med overskriving: lagres.
    const fast = await wopi(t, 'POST', url, { 'x-wopi-override': 'PUT_RELATIVE', 'x-wopi-relativetarget': tilWopiNavn('Søknad.pdf') }, 'x');
    expect(fast.status).toBe(409);
    expect(fraWopiNavn(fast.headers['x-wopi-validrelativetarget'] as string)).toBe('Søknad (3).pdf');
    const over = await wopi(t, 'POST', url, { 'x-wopi-override': 'PUT_RELATIVE', 'x-wopi-relativetarget': tilWopiNavn('Søknad.pdf'), 'x-wopi-overwriterelativetarget': 'true' }, 'ny pdf');
    expect(over.status).toBe(200);
    expect(over.json.Name).toBe('Søknad.pdf');
    // Nytt navn (uten filtype).
    const nn = await wopi(t, 'POST', url, { 'x-wopi-override': 'RENAME_FILE', 'x-wopi-requestedname': tilWopiNavn('Søknad til kommunen') });
    expect(nn.status).toBe(200);
    expect(nn.json.Name).toBe('Søknad til kommunen');
    expect((await t.api('GET', `/api/files/info?id=${d.id}`)).json.name).toBe('Søknad til kommunen.docx');
    const opptatt = await wopi(t, 'POST', url, { 'x-wopi-override': 'RENAME_FILE', 'x-wopi-requestedname': 'Søknad' });
    expect(opptatt.status).toBe(200); // «Søknad.docx» er ledig nå
    const ugyldig = await wopi(t, 'POST', url, { 'x-wopi-override': 'RENAME_FILE', 'x-wopi-requestedname': 'a/b' });
    expect(ugyldig.status).toBe(400);
    expect((await wopi(t, 'POST', url, { 'x-wopi-override': 'NOE_ANNET' })).status).toBe(501);
  });

  it('delelenker: gjester uten konto ser, kommenterer eller redigerer', async () => {
    const d = (await t.api('POST', '/api/kontor/ny', { slag: 'regneark', navn: 'Dugnad' })).json;
    const se = await t.api('POST', '/api/shares', { id: d.id, kind: 'link', role: 'viewer' });
    const r1 = await t.api('POST', `/api/public/${se.json.token}/kontor`, { navn: 'Nabo' }, '');
    expect(r1.status).toBe(200);
    expect(r1.json.modus).toBe('se');
    const i1 = await wopi(t, 'GET', `${fil(r1)}?${tok(r1)}`);
    expect(i1.json).toMatchObject({ UserCanWrite: false, IsAnonymousUser: true, UserFriendlyName: 'Nabo (gjest)', UserCanNotWriteRelative: true });
    expect(i1.json.UserId).toMatch(/^gjest-/);

    const red = await t.api('POST', '/api/shares', { id: d.id, kind: 'link', role: 'editor', password: 'hemmelig1' });
    expect((await t.api('POST', `/api/public/${red.json.token}/kontor`, {}, '')).status).toBe(401);
    const access = (await t.api('POST', `/api/public/${red.json.token}/access`, { password: 'hemmelig1' }, '')).json.access;
    const r2 = await t.api('POST', `/api/public/${red.json.token}/kontor`, { access }, '');
    expect(r2.json.modus).toBe('rediger');
    expect((await wopi(t, 'GET', `${fil(r2)}?${tok(r2)}`)).json).toMatchObject({ UserCanWrite: true, UserFriendlyName: 'Gjest (gjest)', UserCanRename: false });
    expect((await wopi(t, 'POST', `${fil(r2)}/contents?${tok(r2)}`, { 'x-wopi-override': 'PUT' }, 'fra gjesten')).status).toBe(200);
    // Gjester kan ikke lage nye filer.
    expect((await wopi(t, 'POST', `${fil(r2)}?${tok(r2)}`, { 'x-wopi-override': 'PUT_RELATIVE', 'x-wopi-suggestedtarget': '.pdf' }, 'x')).status).toBe(501);

    const kom = await t.api('POST', '/api/shares', { id: d.id, kind: 'link', role: 'commenter' });
    expect(kom.json.role).toBe('commenter');
    const r3 = await t.api('POST', `/api/public/${kom.json.token}/kontor`, {}, '');
    expect(r3.json.modus).toBe('kommentar');

    // Nytt passord på lenken: gjestene som allerede har filen åpen, må skrive det nye (nøkkelen slutter å virke).
    expect((await wopi(t, 'GET', `${fil(r2)}?${tok(r2)}`)).status).toBe(200);
    expect((await wopi(t, 'GET', `${fil(r1)}?${tok(r1)}`)).status).toBe(200);
    await t.api('PATCH', `/api/shares/${red.json.id}`, { password: 'hemmelig2' });
    expect((await wopi(t, 'GET', `${fil(r2)}?${tok(r2)}`)).status).toBe(401);
    await t.api('PATCH', `/api/shares/${se.json.id}`, { password: 'nytt-passord' });
    expect((await wopi(t, 'GET', `${fil(r1)}?${tok(r1)}`)).status).toBe(401);

    // Lenken stoppes: nøkkelen slutter å virke.
    await t.api('DELETE', `/api/shares/${red.json.id}`);
    expect((await wopi(t, 'GET', `${fil(r2)}?${tok(r2)}`)).status).toBe(401);
    // Mappe-lenke: filer inne i mappa.
    const mappe = await t.api('POST', '/api/files/folder', { path: '/Felles' });
    await t.api('POST', '/api/kontor/ny', { slag: 'dokument', navn: 'Referat', parent_id: mappe.json.id });
    const ml = await t.api('POST', '/api/shares', { id: mappe.json.id, kind: 'link', role: 'editor' });
    const r4 = await t.api('POST', `/api/public/${ml.json.token}/kontor`, { path: '/Referat.docx' }, '');
    expect(r4.json.navn).toBe('Referat.docx');
    expect((await wopi(t, 'GET', `${fil(r4)}?${tok(r4)}`)).json.UserCanWrite).toBe(true);
    // En annen fil enn den som er delt: nei.
    const nøkler = new Nøkler(t.app.ctx.secret);
    const n = nøkler.lag({ f: d.id, u: null, s: ml.json.id, w: 1, o: '' }, 60_000);
    expect((await wopi(t, 'GET', `/wopi/files/${d.id}?access_token=${enc(n.token)}`)).status).toBe(401);
  });

  it('delelenker fra en deaktivert bruker: ingen ny åpning, og nøkler som er gitt ut, slutter å virke', async () => {
    const lise = await addUser(t, 'lise');
    const d = (await t.api('POST', '/api/kontor/ny', { slag: 'dokument', navn: 'Lises brev' }, lise.token)).json;
    const lenke = (await t.api('POST', '/api/shares', { id: d.id, kind: 'link', role: 'editor' }, lise.token)).json;
    const r = await t.api('POST', `/api/public/${lenke.token}/kontor`, {}, '');
    expect(r.status).toBe(200);
    expect((await wopi(t, 'GET', `${fil(r)}?${tok(r)}`)).status).toBe(200);
    expect((await t.api('PATCH', `/api/admin/users/${lise.user.id}`, { disabled: true })).status).toBe(200);
    expect((await wopi(t, 'GET', `${fil(r)}?${tok(r)}`)).status).toBe(401);
    expect((await wopi(t, 'POST', `${fil(r)}/contents?${tok(r)}`, { 'x-wopi-override': 'PUT' }, 'endret')).status).toBe(401);
    expect((await t.api('GET', `/api/public/${lenke.token}/kontor`, undefined, '')).status).toBe(404);
    expect((await t.api('POST', `/api/public/${lenke.token}/kontor`, {}, '')).status).toBe(404);
  });

  it('engangslenke for appen virker én gang uten Drive-økt', async () => {
    const d = (await t.api('POST', '/api/kontor/ny', { slag: 'presentasjon', navn: 'Lysbilder' })).json;
    const l = await t.api('POST', '/api/kontor/lenke', { id: d.id });
    expect(l.status).toBe(200);
    const u = new URL(l.json.url);
    expect(u.pathname).toBe(`/kontor/${d.id}`);
    const start = u.searchParams.get('start')!;
    expect((await t.api('POST', '/api/kontor/apne', { id: 'annen', start }, '')).status).toBe(401);
    const r = await t.api('POST', '/api/kontor/apne', { id: d.id, start }, '');
    expect(r.status).toBe(200);
    expect(r.json.modus).toBe('rediger');
    expect((await t.api('POST', '/api/kontor/apne', { id: d.id, start }, '')).status).toBe(401);
    expect((await t.api('POST', '/api/kontor/lenke', { id: d.id }, per.token)).status).toBe(404);
  });

  it('«Lagre i Skjold Drive» av: motorens egne lagringer fra appen legges ikke i Drive, «Lagre» gjør det', async () => {
    const d = (await t.api('POST', '/api/kontor/ny', { slag: 'dokument', navn: 'Autolagring' })).json;
    expect((await t.api('GET', '/api/kontor')).json.lagring).toBe(true);
    expect((await t.api('GET', `/api/kontor/lagring/${d.id}`)).json).toEqual({ autolagre: true, midlertidig: false });
    expect((await t.api('GET', `/api/kontor/lagring/${d.id}`, undefined, per.token)).status).toBe(404);
    expect((await t.api('PUT', `/api/kontor/lagring/${d.id}`, { autolagre: 'nei' })).status).toBe(400);
    expect((await t.api('PUT', `/api/kontor/lagring/${d.id}`, { autolagre: false })).json.autolagre).toBe(false);
    // Økt fra appen (engangslenken).
    const l = await t.api('POST', '/api/kontor/lenke', { id: d.id });
    const app = await t.api('POST', '/api/kontor/apne', { id: d.id, start: new URL(l.json.url).searchParams.get('start') }, '');
    const put = (r: { json: any }, data: string, hoder: Record<string, string> = {}) =>
      wopi(t, 'POST', `${fil(r)}/contents?${tok(r)}`, { 'x-wopi-override': 'PUT', ...hoder }, data);
    const innhold = async () => (await wopi(t, 'GET', `${fil(app)}/contents?${tok(app)}`)).body;
    const før = await innhold();
    expect((await put(app, 'autolagret', { 'x-cool-wopi-isautosave': 'true' })).status).toBe(200);
    expect((await put(app, 'ved lukking', { 'x-cool-wopi-isexitsave': 'true', 'x-cool-wopi-isautosave': 'false' })).status).toBe(200);
    expect(await innhold()).toBe(før);
    expect((await put(app, 'lagret av brukeren', { 'x-cool-wopi-isautosave': 'false' })).status).toBe(200);
    expect(await innhold()).toBe('lagret av brukeren');
    // Nettleseren i Drive har ikke bryteren: der lagres alt som før.
    const nett = await åpne(t, d.id);
    expect((await put(nett, 'fra nettleseren', { 'x-cool-wopi-isautosave': 'true' })).status).toBe(200);
    expect(await innhold()).toBe('fra nettleseren');
    // På igjen: appens egne lagringer går til Drive.
    await t.api('PUT', `/api/kontor/lagring/${d.id}`, { autolagre: true });
    expect((await put(app, 'autolagret igjen', { 'x-cool-wopi-isautosave': 'true' })).status).toBe(200);
    expect(await innhold()).toBe('autolagret igjen');
  });

  it('«Bare på denne enheten»: midlertidige filer, behold i Drive, slett for godt og rydding', async () => {
    const m = await t.api('POST', '/api/kontor/ny', { slag: 'regneark', navn: 'Kladd', midlertidig: true }, ola.token);
    expect(m.json.path).toBe('/Skjold Kontor/Midlertidig/Kladd.xlsx');
    expect((await t.api('GET', `/api/kontor/lagring/${m.json.id}`, undefined, ola.token)).json.midlertidig).toBe(true);
    // Bare dine egne midlertidige filer kan slettes her.
    expect((await t.api('DELETE', `/api/kontor/midlertidig/${m.json.id}`, undefined, per.token)).status).toBe(404);
    const vanlig = await t.api('POST', '/api/kontor/ny', { slag: 'regneark', navn: 'Vanlig' }, ola.token);
    expect((await t.api('DELETE', `/api/kontor/midlertidig/${vanlig.json.id}`, undefined, ola.token)).status).toBe(404);
    expect((await t.api('DELETE', `/api/kontor/midlertidig/${m.json.id}`, undefined, ola.token)).json.ok).toBe(true);
    expect((await t.api('GET', `/api/files?path=${enc('/Skjold Kontor/Midlertidig')}`, undefined, ola.token)).json.entries).toEqual([]);
    expect((await t.api('GET', '/api/trash', undefined, ola.token)).json.entries.some((e: any) => e.name === 'Kladd.xlsx')).toBe(false);
    // Fra enheten (last opp), og så behold i Drive: flyttes til «Skjold Kontor».
    const o = await t.put(`/api/kontor/last-opp?navn=${enc('Fra telefonen.docx')}&midlertidig=1`, 'PK innhold', {}, ola.token);
    expect(o.json.path).toBe('/Skjold Kontor/Midlertidig/Fra telefonen.docx');
    const b = await t.api('PUT', `/api/kontor/lagring/${o.json.id}`, { midlertidig: false }, ola.token);
    expect(b.json).toMatchObject({ midlertidig: false, entry: { path: '/Skjold Kontor/Fra telefonen.docx' } });
    // Glemte filer ryddes etter sju dager.
    const g = await t.api('POST', '/api/kontor/ny', { slag: 'dokument', navn: 'Glemt', midlertidig: true }, ola.token);
    t.app.ctx.db.run('UPDATE kontor_midlertidig SET created_at = ? WHERE file_id = ?', Date.now() - 8 * 86_400_000, g.json.id);
    const { Lagring } = await import('../src/kontor/lagring.js');
    expect(await new Lagring(t.app as any).rydd()).toBe(1);
    expect(t.app.ctx.store.byId(g.json.id)).toBeUndefined();
  });

  it('startvinduet: malgalleriet, ny fil fra en mal, og bildet av første side', async () => {
    const m = await t.api('GET', '/api/kontor/maler?slag=dokument');
    expect(m.status).toBe(200);
    const ider = m.json.maler.map((x: any) => x.id);
    expect(ider.slice(0, 1)).toEqual(['dokument-tom']);
    expect(ider).toEqual(expect.arrayContaining(['dokument-velkommen', 'dokument-notater', 'dokument-kalender', 'dokument-cv', 'dokument-soknad']));
    expect(m.json.maler.every((x: any) => x.slag === 'dokument' && (x.ext === 'docx' || x.ext === 'odt'))).toBe(true);
    expect((await t.api('GET', '/api/kontor/maler')).json.maler.some((x: any) => x.slag === 'regneark')).toBe(true);
    // Bildet er åpent (brukes i <img>), og er WebP.
    const b = await t.app.f.inject({ method: 'GET', url: '/api/kontor/maler/dokument-cv/bilde' });
    expect(b.statusCode).toBe(200);
    expect(b.headers['content-type']).toBe('image/webp');
    expect(b.rawPayload.subarray(8, 12).toString()).toBe('WEBP');
    expect((await t.app.f.inject({ method: 'GET', url: '/api/kontor/maler/finnes-ikke/bilde' })).statusCode).toBe(404);
    // Ny fra en mal: navnet er malens, innholdet en ekte .docx (zip).
    const cv = await t.api('POST', '/api/kontor/ny', { slag: 'dokument', mal: 'dokument-cv', mappe: '/Jobb' });
    expect(cv.json.path).toBe('/Jobb/CV.docx');
    const fil = await t.app.f.inject({ method: 'GET', url: `/api/files/download?id=${cv.json.id}`, headers: { authorization: `Bearer ${t.token}` } });
    expect(fil.rawPayload.subarray(0, 2).toString()).toBe('PK');
    expect(fil.rawPayload.length).toBeGreaterThan(3000);
    const tom = await t.api('POST', '/api/kontor/ny', { slag: 'regneark', mal: 'regneark-tom', mappe: '/Jobb' });
    expect(tom.json.name).toBe('Regneark uten navn.xlsx');
    expect((await t.api('POST', '/api/kontor/ny', { slag: 'regneark', mal: 'dokument-cv' })).status).toBe(400);
    expect((await t.api('POST', '/api/kontor/ny', { slag: 'dokument', mal: 'tull' })).status).toBe(400);
  });

  it('startvinduet: norske maler (ODF) for faktura, budsjett, møtereferat og husleiekontrakt', async () => {
    const alle = (await t.api('GET', '/api/kontor/maler')).json.maler;
    const norske = alle.filter((x: any) => x.gruppe === 'Hjem og økonomi');
    expect(norske.map((x: any) => `${x.id}.${x.ext}`)).toEqual([
      'regneark-faktura.ods', 'regneark-husholdningsbudsjett.ods', 'dokument-motereferat.odt', 'dokument-husleiekontrakt.odt',
    ]);
    expect(norske.find((x: any) => x.id === 'dokument-husleiekontrakt').beskrivelse).toMatch(/ikke juridisk rådgivning/i);
    const b = await t.app.f.inject({ method: 'GET', url: '/api/kontor/maler/regneark-faktura/bilde' });
    expect(b.headers['content-type']).toBe('image/webp');
    expect(b.rawPayload.subarray(8, 12).toString()).toBe('WEBP');
    const hent = async (id: string) => (await t.app.f.inject({ method: 'GET', url: `/api/files/download?id=${id}`, headers: { authorization: `Bearer ${t.token}` } })).rawPayload;
    await t.api('POST', '/api/files/folder', { path: '/Maler' });
    // Fakturaen: ekte .ods med mimetype først, MVA-formler og KID-felt.
    const f = await t.api('POST', '/api/kontor/ny', { slag: 'regneark', mal: 'regneark-faktura', mappe: '/Maler' });
    expect(f.json.path).toBe('/Maler/Faktura.ods');
    const ods = await hent(f.json.id);
    expect(ods.subarray(30, 38).toString()).toBe('mimetype');
    expect(ods.subarray(38, 84).toString()).toBe('application/vnd.oasis.opendocument.spreadsheet');
    const innhold = lesZip(ods, 'content.xml')!.toString();
    expect(innhold).toContain('KID');
    expect(innhold).toContain('of:=SUMIF([.D14:.D21];0.25;[.F14:.F21])');
    expect(innhold).toContain('Forfallsdato');
    // Budsjettet: alle tolv måneder og sum per kategori.
    const bud = lesZip(await hent((await t.api('POST', '/api/kontor/ny', { slag: 'regneark', mal: 'regneark-husholdningsbudsjett', mappe: '/Maler' })).json.id), 'content.xml')!.toString();
    for (const m of ['Jan', 'Jun', 'Des', 'Sum år', 'Til overs', 'Faste utgifter']) expect(bud).toContain(m);
    expect(bud).toContain('table:name="Oversikt"');
    // Husleiekontrakten er tydelig merket, også i bunnteksten på hver side.
    const leie = await hent((await t.api('POST', '/api/kontor/ny', { slag: 'dokument', mal: 'dokument-husleiekontrakt', mappe: '/Maler' })).json.id);
    expect(lesZip(leie, 'mimetype')!.toString()).toBe('application/vnd.oasis.opendocument.text');
    expect(lesZip(leie, 'content.xml')!.toString()).toContain('MAL – IKKE JURIDISK RÅDGIVNING');
    expect(lesZip(leie, 'styles.xml')!.toString()).toContain('MAL – IKKE JURIDISK RÅDGIVNING');
    const møte = await t.api('POST', '/api/kontor/ny', { slag: 'dokument', mal: 'dokument-motereferat', mappe: '/Maler', navn: 'Styremøte.odt' });
    expect(møte.json.name).toBe('Styremøte.odt');
    expect(lesZip(await hent(møte.json.id), 'content.xml')!.toString()).toContain('Oppfølging');
    // Feil slag for malen: 400.
    expect((await t.api('POST', '/api/kontor/ny', { slag: 'dokument', mal: 'regneark-faktura' })).status).toBe(400);
  });

  it('startvinduet: Nylig viser sist åpnet av deg først, også filer som er delt med deg', async () => {
    const egen = (await t.api('POST', '/api/kontor/ny', { slag: 'dokument', navn: 'Nylig egen' }, ola.token)).json;
    await t.api('POST', '/api/kontor/ny', { slag: 'regneark', navn: 'Endret' }, ola.token);
    const delt = (await t.api('POST', '/api/kontor/ny', { slag: 'presentasjon', navn: 'Fra Per' }, per.token)).json;
    await t.api('POST', '/api/shares', { id: delt.id, kind: 'user', user_id: ola.user.id, role: 'editor' }, per.token);
    await t.put('/api/files/upload?path=/bilde.png', 'ikke kontor', {}, ola.token);
    expect((await åpne(t, egen.id, ola.token)).status).toBe(200);
    expect((await åpne(t, delt.id, ola.token)).status).toBe(200);
    const n = await t.api('GET', '/api/kontor/nylige', undefined, ola.token);
    expect(n.status).toBe(200);
    const navn = n.json.entries.map((e: any) => e.name);
    expect(navn.slice(0, 2)).toEqual(['Fra Per.pptx', 'Nylig egen.docx']);
    expect(navn).toContain('Endret.xlsx');
    expect(navn).not.toContain('bilde.png');
    expect(n.json.entries[0].apnet_at).toBeGreaterThan(0);
    expect(n.json.entries[0].owner.username).toBe('per');
    expect(n.json.entries.find((e: any) => e.name === 'Endret.xlsx').apnet_at).toBeNull();
    // Når delingen stoppes, forsvinner filen fra lista.
    const s = (await t.api('GET', `/api/shares?path=${enc(delt.path)}`, undefined, per.token)).json;
    for (const x of Array.isArray(s) ? s : s.shares) await t.api('DELETE', `/api/shares/${x.id}`, undefined, per.token);
    expect((await t.api('GET', '/api/kontor/nylige', undefined, ola.token)).json.entries.map((e: any) => e.name)).not.toContain('Fra Per.pptx');
    expect((await t.api('GET', '/api/kontor/nylige', undefined, '')).status).toBe(401);
  });

  it('startvinduet: last opp en fil fra maskinen eller en annen app til «Skjold Kontor»', async () => {
    const a = await t.put(`/api/kontor/last-opp?navn=${enc('Rapport.docx')}`, 'PK innhold', {}, ola.token);
    expect(a.status).toBe(200);
    expect(a.json.path).toBe('/Skjold Kontor/Rapport.docx');
    const b = await t.put(`/api/kontor/last-opp?navn=${enc('Rapport.docx')}`, 'PK annet', {}, ola.token);
    expect(b.json.path).toBe('/Skjold Kontor/Rapport (2).docx');
    await t.api('POST', '/api/files/folder', { path: '/Skole' }, ola.token);
    const c = await t.put(`/api/kontor/last-opp?navn=${enc('Tall.csv')}&mappe=${enc('/Skole')}`, 'a;b\n1;2\n', {}, ola.token);
    expect(c.json.path).toBe('/Skole/Tall.csv');
    expect((await t.put(`/api/kontor/last-opp?navn=${enc('virus.exe')}`, 'x', {}, ola.token)).status).toBe(415);
    expect((await t.put('/api/kontor/last-opp', 'x', {}, ola.token)).status).toBe(400);
    expect((await t.put(`/api/kontor/last-opp?navn=${enc('../../ut.docx')}`, 'x', {}, ola.token)).json.path).toBe('/Skjold Kontor/ut.docx');
    expect((await t.put(`/api/kontor/last-opp?navn=a.docx`, 'x', {}, '')).status).toBe(401);
    // Opplastet fil står øverst i Nylig.
    expect((await t.api('GET', '/api/kontor/nylige', undefined, ola.token)).json.entries[0].name).toBe('ut.docx');
  });

  it('filtyper motoren ikke kan åpne, gir 415', async () => {
    await t.put('/api/files/upload?path=/notat.txt', 'hei');
    const id = (await t.api('GET', `/api/files/info?path=/notat.txt`)).json.id;
    expect((await åpne(t, id)).status).toBe(415);
    await t.put('/api/files/upload?path=/arkiv.zip', 'PK');
    const zip = (await t.api('GET', `/api/files/info?path=/arkiv.zip`)).json.id;
    expect((await åpne(t, zip)).status).toBe(415);
  });
});

describe('miljøvariabler', () => {
  it('KONTOR_URL vinner over innstillingen', async () => {
    const t = await makeApp({ env: { KONTOR_URL: KONTOR, KONTOR_INTERN_URL: motorUrl } });
    try {
      await setupAdmin(t);
      const a = await t.api('GET', '/api/admin/kontor');
      expect(a.json).toMatchObject({ url: KONTOR, miljo: true, kilde: 'miljø', ok: true });
      const d = (await t.api('POST', '/api/kontor/ny', { slag: 'dokument' })).json;
      const r = await åpne(t, d.id);
      // Uten KONTOR_WOPI_URL: Drive-adressen fra forespørselen.
      expect(r.json.action).toContain(`WOPISrc=${enc('http://localhost:80/wopi/files/')}`);
    } finally {
      await t.stop();
    }
  });
});

describe('standardadresse og Skjold Post', () => {
  it('Drive på https://drive.<resten> gir Kontor på https://kontor.<resten>', async () => {
    const { standardKontorAdresse } = await import('../src/kontor/oppsett.js');
    expect(standardKontorAdresse('https://drive.eksempel.no')).toBe('https://kontor.eksempel.no');
    expect(standardKontorAdresse('https://drive-hjem.eksempel.no')).toBe('https://kontor-hjem.eksempel.no');
    expect(standardKontorAdresse('http://drive.eksempel.no')).toBeNull();
    expect(standardKontorAdresse('https://filer.eksempel.no')).toBeNull();
    expect(standardKontorAdresse(undefined)).toBeNull();

    const t = await makeApp({ env: { PUBLIC_URL: 'https://drive.eksempel.no', KONTOR_INTERN_URL: motorUrl } });
    try {
      await setupAdmin(t);
      const a = await t.api('GET', '/api/admin/kontor');
      expect(a.json).toMatchObject({ url: 'https://kontor.eksempel.no', kilde: 'standard', ok: true });
      expect((await t.api('GET', '/api/kontor')).json.aktiv).toBe(true);
      // Innstillingen går foran standarden.
      await t.api('PUT', '/api/admin/kontor', { url: KONTOR, intern_url: motorUrl });
      expect((await t.api('GET', '/api/admin/kontor')).json.kilde).toBe('innstilling');
    } finally {
      await t.stop();
    }
  });

  it('standardadressen som ikke svarer, gir ikke Kontor-valg', async () => {
    const t = await makeApp({ env: { PUBLIC_URL: 'https://drive.eksempel.no' } });
    try {
      (t.app.ctx as { fetch: typeof fetch }).fetch = (async () => { throw new Error('finnes ikke'); }) as typeof fetch;
      await setupAdmin(t);
      expect((await t.api('GET', '/api/kontor')).json).toEqual({ aktiv: false, typer: [], ny: [] });
      const a = await t.api('GET', '/api/admin/kontor');
      expect(a.json).toMatchObject({ kilde: 'standard', ok: false });
    } finally {
      await t.stop();
    }
  });

  it('e-post (POST /api/shares/email): Office-filer får lenken til redigeringen', async () => {
    const t = await makeApp({ env: { PUBLIC_URL: 'https://drive.eksempel.no', KONTOR_URL: KONTOR, KONTOR_INTERN_URL: motorUrl } });
    const sendt: any[] = [];
    const ekte = globalThis.fetch;
    (t.app.ctx as { fetch: typeof fetch }).fetch = (async (url: string, init?: RequestInit) => {
      if (String(url).endsWith('/api/cloud/epost/del')) {
        sendt.push(JSON.parse(String(init!.body)));
        return Response.json({ sendt: true });
      }
      return ekte(url, init);
    }) as typeof fetch;
    try {
      await setupAdmin(t);
      const ola = await addUser(t, 'ola');
      t.app.ctx.db.setSetting('cloud', { url: 'https://hjem.eksempel.no', server_id: 'srv_abc', server_secret: 'sks_hemmelig', oidc: null, paired_at: '', auto: false });
      const d = (await t.api('POST', '/api/kontor/ny', { slag: 'dokument', navn: 'Søknad' })).json;
      // Gjest uten konto: invitasjonen (/g/<nøkkel>). Etter navnet går gjesten rett til Kontor, med rollen «Kan kommentere».
      const g = await t.api('POST', '/api/shares/email', { id: d.id, email: 'nabo@eksempel.no', role: 'commenter' });
      expect(g.status).toBe(200);
      expect(g.json.share.role).toBe('commenter');
      expect(g.json.url).toMatch(/^https:\/\/drive\.eksempel\.no\/g\//);
      expect(sendt.at(-1).lenke).toBe(g.json.url);
      expect((await t.api('POST', `/api/public/${g.json.share.token}/kontor`, {}, '')).status).toBe(401);
      const nokkel = g.json.url.split('/g/')[1];
      const a = await t.api('POST', '/api/gjest/apne', { nokkel, navn: 'Nina Nabo' }, '');
      expect(a.json.til).toBe(`/s/${g.json.share.token}/kontor`);
      const cookie = String(a.headers['set-cookie']).split(';')[0];
      const r = await t.api('POST', `/api/public/${g.json.share.token}/kontor`, { navn: 'Noen andre' }, '', { cookie });
      expect(r.json.modus).toBe('kommentar');
      // Navnet i samredigeringen er navnet gjesten skrev inn (ikke det klienten sender).
      const info = await t.api('GET', `/wopi/files/${d.id}?access_token=${encodeURIComponent(r.json.form.access_token)}`, undefined, '');
      expect(info.json.UserFriendlyName).toBe('Nina Nabo (gjest)');
      // Mottaker med konto: rett til /kontor/<id>.
      const b = await t.api('POST', '/api/shares/email', { id: d.id, email: 'ola@eksempel.no', role: 'editor' });
      expect(b.json.url).toBe(`https://drive.eksempel.no/kontor/${d.id}`);
      expect((await åpne(t, d.id, ola.token)).json.modus).toBe('rediger');
      // Andre filer og mapper: vanlig lenke.
      await t.put('/api/files/upload?path=/notat.txt', 'hei');
      const tekst = await t.api('POST', '/api/shares/email', { path: '/notat.txt', email: 'nabo@eksempel.no' });
      expect(tekst.json.url).toMatch(/^https:\/\/drive\.eksempel\.no\/g\//);
    } finally {
      await t.stop();
    }
  });
});

it('kontorDeleLenke: ?path= for en fil i en delt mappe', async () => {
  const { kontorDeleLenke } = await import('../src/kontor/index.js');
  expect(kontorDeleLenke('https://drive.eksempel.no/s/abc')).toBe('https://drive.eksempel.no/s/abc/kontor');
  expect(kontorDeleLenke('https://drive.eksempel.no/s/abc', '/Referat 1.docx')).toBe('https://drive.eksempel.no/s/abc/kontor?path=%2FReferat%201.docx');
});

describe('intern WOPI-adresse (uten KONTOR_WOPI_URL)', () => {
  const av = (navn: Record<string, string[]>, egne: string[]) => ({ slåOpp: async (n: string) => navn[n] ?? [], egne: () => egne });

  it('skjold-drive brukes bare når navnet peker på Drive selv og Kontor er på samme nett', async () => {
    expect(privatAdresse('172.20.0.5')).toBe(true);
    expect(privatAdresse('8.8.8.8')).toBe(false);
    const egne = ['127.0.0.1', '172.20.0.5'];
    // Unraid/Compose: begge på nettet «skjold».
    expect(await internDriveAdresse(8484, 'http://skjold-kontor:9980', av({ 'skjold-drive': ['172.20.0.5'] }, egne))).toBe('http://skjold-drive:8484');
    // Kontor nås bare utenfra, men containeren skjold-kontor finnes på nettet.
    expect(await internDriveAdresse(8484, KONTOR, av({ 'skjold-drive': ['172.20.0.5'], 'skjold-kontor': ['172.20.0.6'] }, egne))).toBe('http://skjold-drive:8484');
    // skjold-drive er en annen maskin: ikke vår.
    expect(await internDriveAdresse(8484, 'http://skjold-kontor:9980', av({ 'skjold-drive': ['172.20.0.9'] }, egne))).toBeNull();
    // Navnet finnes ikke (Drive uten Docker-nett).
    expect(await internDriveAdresse(8484, 'http://skjold-kontor:9980', av({}, egne))).toBeNull();
    // Kontor på en annen maskin, bare med offentlig adresse.
    expect(await internDriveAdresse(8484, KONTOR, av({ 'skjold-drive': ['172.20.0.5'] }, egne))).toBeNull();
    // Drive heter noe annet, men er koblet til Skjold Cloud og Kontor er på Docker-nettet: Drive sin egen adresse
    // (Kontor godtar Drive-adressene på samme konto fra Skjold Cloud).
    expect(await internDriveAdresse(8484, 'http://skjold-kontor:9980', av({}, egne), true)).toBe('http://172.20.0.5:8484');
    expect(await internDriveAdresse(8484, 'http://skjold-kontor:9980', av({}, egne), false)).toBeNull();
  });

  it('WOPISrc blir http://skjold-drive:<port> når Drive og Kontor er på samme Docker-nett, ellers Drive-adressen', async () => {
    const t = await makeApp({ env: { PUBLIC_URL: 'https://drive.eksempel.no' } });
    const slåOpp = vi.spyOn(standardAvhengigheter, 'slåOpp');
    const egne = vi.spyOn(standardAvhengigheter, 'egne');
    try {
      await setupAdmin(t);
      await t.api('PUT', '/api/admin/kontor', { url: KONTOR, intern_url: motorUrl });
      const d = (await t.api('POST', '/api/kontor/ny', { slag: 'dokument' })).json;
      slåOpp.mockImplementation(async (n) => (n === 'skjold-drive' ? ['172.20.0.5'] : []));
      egne.mockReturnValue(['127.0.0.1', '172.20.0.5']);
      const r = await åpne(t, d.id);
      expect(r.json.action).toContain(`WOPISrc=${enc(`http://skjold-drive:${t.app.ctx.config.port}/wopi/files/`)}`);
      // Ny innstilling tømmer svaret; nå peker skjold-drive et annet sted.
      slåOpp.mockImplementation(async (n) => (n === 'skjold-drive' ? ['172.20.0.9'] : []));
      await t.api('PUT', '/api/admin/kontor', { url: KONTOR, intern_url: motorUrl });
      expect((await åpne(t, d.id)).json.action).toContain(`WOPISrc=${enc('https://drive.eksempel.no/wopi/files/')}`);
      // Innstillingen vinner alltid.
      await t.api('PUT', '/api/admin/kontor', { url: KONTOR, intern_url: motorUrl, wopi_url: 'http://drive.lan:8484' });
      expect((await åpne(t, d.id)).json.action).toContain(`WOPISrc=${enc('http://drive.lan:8484/wopi/files/')}`);
    } finally {
      slåOpp.mockRestore();
      egne.mockRestore();
      await t.stop();
    }
  });
});

describe('Skjold Cloud', () => {
  it('Drive finner Kontor-adressen hos Skjold Cloud (naboer på samme konto)', async () => {
    const t = await makeApp({ env: { KONTOR_INTERN_URL: motorUrl } });
    const kall: string[] = [];
    const ekte = globalThis.fetch;
    (t.app.ctx as { fetch: typeof fetch }).fetch = (async (url: string, init?: RequestInit) => {
      if (String(url).includes('/naboer')) {
        kall.push(String(url));
        return Response.json({ servers: [{ kind: 'skjold-kontor', urls: { remote: 'https://kontor-hjemme.eksempel.no', local: [] } }] });
      }
      return ekte(url, init);
    }) as typeof fetch;
    try {
      await setupAdmin(t);
      t.app.ctx.db.setSetting('cloud', { url: 'https://hjem.eksempel.no', server_id: 'srv_abc', server_secret: 'sks_hemmelig', oidc: null, paired_at: '', auto: true });
      await t.api('PUT', '/api/admin/kontor', {});   // tømmer hurtigbufferen
      const a = await t.api('GET', '/api/admin/kontor');
      expect(a.json).toMatchObject({ url: 'https://kontor-hjemme.eksempel.no', kilde: 'skjold-cloud' });
      expect(kall[0]).toBe('https://hjem.eksempel.no/api/cloud/servers/srv_abc/naboer?kind=skjold-kontor');
    } finally {
      await t.stop();
    }
  });
});

describe('null oppsett: Drive finner Kontor selv', () => {
  it('adressen fra Skjold Cloud, den interne som svarer, og Drive sin interne adresse for motoren', async () => {
    const t = await makeApp({});
    const ekte = globalThis.fetch;
    const prøvd: string[] = [];
    (t.app.ctx as { fetch: typeof fetch }).fetch = (async (url: string, init?: RequestInit) => {
      const u = String(url);
      if (u.includes('/naboer')) {
        return Response.json({ servers: [{ kind: 'skjold-kontor', urls: { remote: KONTOR, local: ['http://172.20.0.6:9980', 'http://skjold-kontor:9980'] } }] });
      }
      if (u.endsWith('/hosting/discovery')) {
        prøvd.push(u);
        if (u.startsWith('http://skjold-kontor:9980')) return new Response(XML('http://skjold-kontor:9980'), { headers: { 'content-type': 'text/xml' } });
        throw new Error('svarer ikke');
      }
      return ekte(url, init);
    }) as typeof fetch;
    const slåOpp = vi.spyOn(standardAvhengigheter, 'slåOpp').mockImplementation(async (n) => (n === 'skjold-drive' ? ['172.20.0.5'] : n === 'skjold-kontor' ? ['172.20.0.6'] : []));
    const egne = vi.spyOn(standardAvhengigheter, 'egne').mockReturnValue(['127.0.0.1', '172.20.0.5']);
    try {
      await setupAdmin(t);
      t.app.ctx.db.setSetting('cloud', { url: 'https://hjem.eksempel.no', server_id: 'srv_abc', server_secret: 'sks_hemmelig', oidc: null, paired_at: '', auto: true });
      await t.api('PUT', '/api/admin/kontor', {});   // ingen felt satt; tømmer hurtigbufferen
      const port = t.app.ctx.config.port;
      const a = (await t.api('GET', '/api/admin/kontor')).json;
      expect(a).toMatchObject({ url: KONTOR, kilde: 'skjold-cloud', ok: true, intern_url: null, wopi_url: null,
        auto: { url: KONTOR, intern_url: 'http://skjold-kontor:9980', wopi_url: `http://skjold-drive:${port}` } });
      expect(prøvd[0]).toBe('http://skjold-kontor:9980/hosting/discovery');
      const d = (await t.api('POST', '/api/kontor/ny', { slag: 'dokument' })).json;
      expect((await åpne(t, d.id)).json.action).toContain(`WOPISrc=${enc(`http://skjold-drive:${port}/wopi/files/`)}`);

      // Drive-containeren heter noe annet: Drive sin egen adresse på nettet (meldt til Skjold Cloud).
      slåOpp.mockImplementation(async (n) => (n === 'skjold-kontor' ? ['172.20.0.6'] : []));
      await t.api('PUT', '/api/admin/kontor', {});
      expect((await t.api('GET', '/api/admin/kontor')).json.auto.wopi_url).toBe(`http://172.20.0.5:${port}`);

      // Feltene er overstyringer: satt for hånd vinner, og da vises ikke noe som «funnet automatisk».
      await t.api('PUT', '/api/admin/kontor', { wopi_url: 'http://drive.lan:8484' });
      const b = (await t.api('GET', '/api/admin/kontor')).json;
      expect(b.wopi_url).toBe('http://drive.lan:8484');
      expect(b.auto.wopi_url).toBeNull();
      expect((await åpne(t, d.id)).json.action).toContain(`WOPISrc=${enc('http://drive.lan:8484/wopi/files/')}`);
    } finally {
      slåOpp.mockRestore();
      egne.mockRestore();
      await t.stop();
    }
  });

  it('Kontor svarer ikke internt: motoren henter filene på Drive-adressen som før', async () => {
    const t = await makeApp({ env: { PUBLIC_URL: 'https://drive.eksempel.no' } });
    const ekte = globalThis.fetch;
    (t.app.ctx as { fetch: typeof fetch }).fetch = (async (url: string, init?: RequestInit) => {
      const u = String(url);
      if (u === 'https://kontor.eksempel.no/hosting/discovery') return new Response(XML(KONTOR), { headers: { 'content-type': 'text/xml' } });
      if (u.endsWith('/hosting/discovery')) throw new Error('svarer ikke');
      return ekte(url, init);
    }) as typeof fetch;
    try {
      await setupAdmin(t);
      const a = (await t.api('GET', '/api/admin/kontor')).json;
      expect(a).toMatchObject({ kilde: 'standard', ok: true, auto: { url: KONTOR, intern_url: null, wopi_url: null } });
      const d = (await t.api('POST', '/api/kontor/ny', { slag: 'dokument' })).json;
      expect((await åpne(t, d.id)).json.action).toContain(`WOPISrc=${enc('https://drive.eksempel.no/wopi/files/')}`);
    } finally {
      await t.stop();
    }
  });
});
