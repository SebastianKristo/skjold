// Lydbøker og e-bøker: skanning, metadata, API, Range, fremdrift per bruker, stirensing og Audiobookshelf.
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { Db } from '../src/db.js';
import { safeJoin } from '../src/books/library.js';
import { parseOpf, parseSeries, titleFromName } from '../src/books/scan.js';
import { ZipFile } from '../src/books/zip.js';

const FIX = join(import.meta.dirname, 'fixtures');

/** Lager en liten ZIP (EPUB/CBZ) i minnet. mimetype lagres ukomprimert først, som EPUB krever. */
function zip(files: [string, Buffer | string, boolean?][]): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, content, store] of files) {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content);
    const packed = store ? data : deflateRawSync(data);
    const n = Buffer.from(name);
    const crc = crc32(data);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(store ? 0 : 8, 8);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(packed.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x800, 8); c.writeUInt16LE(store ? 0 : 8, 10);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(packed.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    locals.push(h, n, packed);
    central.push(c, n);
    offset += 30 + n.length + packed.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

// 1×1 PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

const OPF = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="id">urn:uuid:skjold-test</dc:identifier>
    <dc:title>Fjordboka</dc:title>
    <dc:creator>Ingrid Testesen</dc:creator>
    <dc:language>nb</dc:language>
    <meta name="calibre:series" content="Kystserien"/>
    <meta name="calibre:series_index" content="2"/>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="k1" href="kapittel1.xhtml" media-type="application/xhtml+xml"/>
    <item id="omslag" href="bilder/omslag.png" media-type="image/png" properties="cover-image"/>
  </manifest>
  <spine><itemref idref="k1"/></spine>
</package>`;
const EPUB = zip([
  ['mimetype', 'application/epub+zip', true],
  ['META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'],
  ['OEBPS/content.opf', OPF],
  ['OEBPS/nav.xhtml', '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol><li><a href="kapittel1.xhtml">Første kapittel</a></li></ol></nav></body></html>'],
  ['OEBPS/kapittel1.xhtml', '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Kapittel 1</title></head><body><h1>Første kapittel</h1><p>Det var en gang en fjord.</p></body></html>'],
  ['OEBPS/bilder/omslag.png', PNG],
]);
const CBZ = zip([
  ['ComicInfo.xml', '<ComicInfo><Title>Stripa</Title><Series>Testserie</Series><Number>3</Number><Writer>Tegne Tegnesen</Writer></ComicInfo>'],
  ['side10.png', PNG],
  ['side2.png', PNG],
  ['side1.png', PNG],
]);

let app: FastifyInstance;
let dir = '';
let token = '';
let anne = '';
const absCalls: string[] = [];
const auth = (t = token) => ({ authorization: `Bearer ${t}` });

/** Falsk Audiobookshelf. */
const absFetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const u = new URL(String(input));
  absCalls.push(`${u.pathname}${u.search}`);
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
  if ((init?.headers as Record<string, string>)?.Authorization !== 'Bearer abs-token') return json({}, 401);
  if (u.pathname === '/api/libraries') return json({ libraries: [{ id: 'lib1', name: 'Bøker', mediaType: 'book' }, { id: 'pod', mediaType: 'podcast' }] });
  if (u.pathname === '/api/libraries/lib1/items') {
    return json({ total: 1, results: [{ id: 'li_1', addedAt: 1764000000000, media: { coverPath: '/x.jpg', duration: 7200, numTracks: 2, ebookFormat: 'epub', metadata: { title: 'Havet', authorName: 'Sjur Sjø', narratorName: 'Live Leser', seriesName: 'Bølger #4' } } }] });
  }
  if (u.pathname === '/api/items/li_1') {
    return json({ id: 'li_1', media: { coverPath: '/x.jpg', duration: 7200, metadata: { title: 'Havet', authorName: 'Sjur Sjø' },
      tracks: [
        { index: 1, startOffset: 0, duration: 3600, title: 'Del 1', contentUrl: '/api/items/li_1/file/111', mimeType: 'audio/mpeg', metadata: { ext: '.mp3' } },
        { index: 2, startOffset: 3600, duration: 3600, title: 'Del 2', contentUrl: '/api/items/li_1/file/222', mimeType: 'audio/mpeg', metadata: { ext: '.mp3' } },
      ],
      chapters: [{ start: 0, end: 1800, title: 'Én' }, { start: 1800, end: 7200, title: 'To' }] } });
  }
  if (u.pathname === '/api/items/li_1/file/222') {
    const range = (init?.headers as Record<string, string>)?.Range;
    return new Response('lyd', { status: range ? 206 : 200, headers: { 'content-type': 'audio/mpeg', ...(range ? { 'content-range': 'bytes 0-2/3' } : {}) } });
  }
  return json({}, 404);
}) as typeof fetch;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'klang-boker-'));
  const lyd = join(dir, 'lydboker');
  const ebok = join(dir, 'eboker');
  // Én .m4b med kapitler og omslag («Forfatter/Tittel»), og en bok med én mp3 per kapittel fordelt på to CD-er.
  mkdirSync(join(lyd, 'Ola Forfatter', 'Testboka'), { recursive: true });
  copyFileSync(join(FIX, 'testboka.m4b'), join(lyd, 'Ola Forfatter', 'Testboka', 'testboka.m4b'));
  mkdirSync(join(lyd, 'Kortboka', 'CD 1'), { recursive: true });
  mkdirSync(join(lyd, 'Kortboka', 'CD 2'), { recursive: true });
  copyFileSync(join(FIX, 'kap1.mp3'), join(lyd, 'Kortboka', 'CD 1', '01.mp3'));
  copyFileSync(join(FIX, 'kap2.mp3'), join(lyd, 'Kortboka', 'CD 2', '02.mp3'));
  writeFileSync(join(lyd, 'Kortboka', 'reader.txt'), 'Nils Oppleser\n');
  writeFileSync(join(lyd, 'Kortboka', 'cover.png'), PNG);
  mkdirSync(ebok);
  writeFileSync(join(ebok, 'fjordboka.epub'), EPUB);
  writeFileSync(join(ebok, 'stripa.cbz'), CBZ);
  writeFileSync(join(ebok, 'Kari Nordmann - Notater.pdf'), '%PDF-1.4\n% Skjold-test\n%%EOF\n');
  writeFileSync(join(dir, 'hemmelig.txt'), 'ikke for deg');
  // En symbolsk lenke som peker ut av mappa skal aldri kunne leses.
  try { symlinkSync(join(dir, 'hemmelig.txt'), join(ebok, 'lekk.pdf')); } catch { /* ikke støttet */ }

  ({ app } = await buildApp({
    config: { port: 0, host: '127.0.0.1', dataDir: dir, password: 'klang-passord', ytmusicSearch: false, audiobookDir: lyd, ebookDir: ebok },
    db: new Db(':memory:'),
    booksFetch: absFetch,
  }));
  token = (await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'admin', password: 'klang-passord' } })).json().token;
  await app.inject({ method: 'POST', url: '/api/users', headers: auth(), payload: { username: 'anne', password: 'anne-passord' } });
  anne = (await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'anne', password: 'anne-passord' } })).json().token;
});
afterAll(async () => { await app.close(); rmSync(dir, { recursive: true, force: true }); });

let books: { audiobooks: any[]; ebooks: any[]; progress: Record<string, any> };
const audio = (title: string) => books.audiobooks.find((b) => b.title === title);
const ebook = (title: string) => books.ebooks.find((b) => b.title === title);

describe('hjelpere', () => {
  it('navn, serie og stirensing', () => {
    expect(titleFromName('Jo Nesbø - Snømannen.epub')).toEqual({ author: 'Jo Nesbø', title: 'Snømannen' });
    expect(parseSeries('Harry Hole #7')).toEqual({ series: 'Harry Hole', index: 7 });
    expect(parseSeries('Bølger, bok 2')).toEqual({ series: 'Bølger', index: 2 });
    const root = join(dir, 'eboker');
    expect(safeJoin(root, '../hemmelig.txt')).toBeNull();
    expect(safeJoin(root, 'a/../../hemmelig.txt')).toBeNull();
    expect(safeJoin(root, '/etc/passwd')).toBeNull();
    expect(safeJoin(root, 'lekk.pdf')).toBeNull(); // symbolsk lenke ut av mappa
    expect(safeJoin(root, 'fjordboka.epub')).toMatch(/fjordboka\.epub$/);
  });

  it('OPF: tittel, forfatter, språk, serie og omslag', () => {
    expect(parseOpf(OPF, 'OEBPS/content.opf')).toMatchObject({ title: 'Fjordboka', author: 'Ingrid Testesen', language: 'nb', series: 'Kystserien', seriesIndex: 2, coverHref: 'OEBPS/bilder/omslag.png' });
  });

  it('ZIP-leseren pakker ut lagrede og komprimerte filer', async () => {
    const p = join(dir, 'eboker', 'fjordboka.epub');
    const z = await ZipFile.open(p);
    expect(await z.readText('mimetype')).toBe('application/epub+zip');
    expect(await z.readText('OEBPS/kapittel1.xhtml')).toContain('fjord');
    await z.close();
  });
});

describe('/api/books', () => {
  it('krever innlogging', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/books' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/books/ebook/x/file' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/stream/bok:x:0' })).statusCode).toBe(401);
  });

  it('bare admin kan skanne og endre innstillinger', async () => {
    expect((await app.inject({ method: 'POST', url: '/api/books/scan', headers: auth(anne) })).statusCode).toBe(403);
    expect((await app.inject({ method: 'PUT', url: '/api/books/settings', headers: auth(anne), payload: { absUrl: 'http://abs' } })).statusCode).toBe(403);
  });

  it('skanner mappene og leser taggene', async () => {
    const r = await app.inject({ method: 'POST', url: '/api/books/scan', headers: auth() });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ audiobooks: 2, ebooks: 3 });
    books = (await app.inject({ method: 'GET', url: '/api/books', headers: auth() })).json();
    const m4b = audio('Testboka');
    expect(m4b).toMatchObject({ author: 'Ola Forfatter', narrator: 'Kari Oppleser', series: 'Testserien', source: 'lokal', hasCover: true, partCount: 1, chapterCount: 2 });
    expect(m4b.durationSec).toBeGreaterThan(5.5);
    expect(m4b).not.toHaveProperty('sig');
    expect(JSON.stringify(books)).not.toContain(dir); // ingen stier ut
    const kort = audio('Kortboka');
    expect(kort).toMatchObject({ author: 'Per Skribent', narrator: 'Nils Oppleser', partCount: 2, chapterCount: 2, hasCover: true });
    expect(ebook('Fjordboka')).toMatchObject({ format: 'epub', author: 'Ingrid Testesen', language: 'nb', series: 'Kystserien', seriesIndex: 2, hasCover: true });
    expect(ebook('Stripa')).toMatchObject({ format: 'cbz', pageCount: 3, author: 'Tegne Tegnesen', series: 'Testserie', seriesIndex: 3 });
    expect(ebook('Notater')).toMatchObject({ format: 'pdf', author: 'Kari Nordmann', hasCover: false });
    expect(books.ebooks.some((b) => b.title === 'lekk')).toBe(false);
  });

  it('lydbok med kapitler, og del per kapittel', async () => {
    const b = (await app.inject({ method: 'GET', url: `/api/books/audio/${audio('Testboka').id}`, headers: auth() })).json();
    expect(b.chapters.map((c: { title: string }) => c.title)).toEqual(['Første kapittel', 'Andre kapittel']);
    expect(b.chapters[1].startSec).toBeCloseTo(3, 1);
    expect(b.parts[0]).toMatchObject({ index: 0, mime: 'audio/mp4', ext: 'm4a' });
    expect(b.parts[0]).not.toHaveProperty('file');
    const k = (await app.inject({ method: 'GET', url: `/api/books/audio/${audio('Kortboka').id}`, headers: auth() })).json();
    expect(k.parts.map((p: { title: string }) => p.title)).toEqual(['Del 1', 'Del 2']);
    expect(k.chapters[1].startSec).toBeCloseTo(k.parts[0].durationSec, 3);
  });

  it('strømmer med Range, også via /api/stream/bok:… (Lyrion)', async () => {
    const id = audio('Testboka').id;
    const full = await app.inject({ method: 'GET', url: `/api/books/audio/${id}/part/0?t=${token}` });
    expect(full.statusCode).toBe(200);
    expect(full.headers['content-type']).toBe('audio/mp4');
    expect(full.headers['accept-ranges']).toBe('bytes');
    const size = Number(full.headers['content-length']);
    const part = await app.inject({ method: 'GET', url: `/api/books/audio/${id}/part/0`, headers: { ...auth(), range: 'bytes=10-19' } });
    expect(part.statusCode).toBe(206);
    expect(part.headers['content-range']).toBe(`bytes 10-19/${size}`);
    expect(part.rawPayload.length).toBe(10);
    expect(part.rawPayload).toEqual(full.rawPayload.subarray(10, 20));
    const tail = await app.inject({ method: 'GET', url: `/api/books/audio/${id}/part/0`, headers: { ...auth(), range: 'bytes=-5' } });
    expect(tail.rawPayload).toEqual(full.rawPayload.subarray(size - 5));
    expect((await app.inject({ method: 'GET', url: `/api/books/audio/${id}/part/0`, headers: { ...auth(), range: `bytes=${size + 10}-` } })).statusCode).toBe(416);
    const viaStream = await app.inject({ method: 'GET', url: `/api/stream/bok:${id}:0?t=${token}`, headers: { range: 'bytes=0-3' } });
    expect(viaStream.statusCode).toBe(206);
    const dl = await app.inject({ method: 'GET', url: `/api/books/audio/${id}/part/0?dl=1`, headers: auth() });
    expect(dl.headers['content-disposition']).toContain('attachment');
    expect(dl.headers['content-disposition']).toContain('.m4a');
    expect((await app.inject({ method: 'GET', url: `/api/books/audio/${id}/part/5`, headers: auth() })).statusCode).toBe(404);
  });

  it('ingen stier utenfor mappene', async () => {
    for (const url of ['/api/books/audio/..%2F..%2Fhemmelig.txt', '/api/books/ebook/..%2Fhemmelig.txt/file', '/api/stream/bok:..%2Fx:0', '/api/books/..%2F..%2Fetc%2Fpasswd/cover']) {
      const r = await app.inject({ method: 'GET', url, headers: auth() });
      expect(r.statusCode, url).toBeGreaterThanOrEqual(400);
      expect(r.body).not.toContain('ikke for deg');
    }
  });

  it('e-bøker: fil, omslag, CBZ-sider og leseren', async () => {
    const e = ebook('Fjordboka');
    const f = await app.inject({ method: 'GET', url: `/api/books/ebook/${e.id}/file`, headers: { ...auth(), range: 'bytes=0-3' } });
    expect(f.statusCode).toBe(206);
    expect(f.rawPayload.toString('latin1')).toBe('PK\u0003\u0004');
    expect(f.headers['content-type']).toBe('application/epub+zip');
    const dl = await app.inject({ method: 'GET', url: `/api/books/ebook/${e.id}/file?dl=1`, headers: auth() });
    expect(dl.headers['content-disposition']).toContain('Fjordboka.epub');
    const cover = await app.inject({ method: 'GET', url: `/api/books/${e.id}/cover?t=${token}` });
    expect(cover.statusCode).toBe(200);
    expect(cover.headers['content-type']).toBe('image/png');
    const s = ebook('Stripa');
    const page = await app.inject({ method: 'GET', url: `/api/books/ebook/${s.id}/page/2`, headers: auth() });
    expect(page.statusCode).toBe(200);
    expect(page.headers['content-type']).toBe('image/png');
    expect((await app.inject({ method: 'GET', url: `/api/books/ebook/${s.id}/page/3`, headers: auth() })).statusCode).toBe(404);
    const reader = await app.inject({ method: 'GET', url: `/api/books/ebook/${e.id}/read?t=${token}` });
    expect(reader.statusCode).toBe(200);
    expect(reader.headers['content-type']).toContain('text/html');
    expect(reader.body).toContain('Fjordboka');
    expect(reader.body).toContain('/api/books/reader/epub.js');
    // epub.js og JSZip kan hentes uten token (åpen kildekode, ingen data).
    const lib = await app.inject({ method: 'GET', url: '/api/books/reader/epub.js' });
    expect(lib.statusCode).toBe(200);
    expect(lib.headers['content-type']).toContain('javascript');
    expect((await app.inject({ method: 'GET', url: '/api/books/reader/..%2F..%2Fpackage.json' })).statusCode).toBe(404);
  });

  it('fremdrift per bruker, og «Fortsett» følger brukeren', async () => {
    const id = audio('Testboka').id;
    const bad = await app.inject({ method: 'PUT', url: `/api/books/${id}/progress`, headers: auth(), payload: {} });
    expect(bad.statusCode).toBe(400);
    expect((await app.inject({ method: 'PUT', url: '/api/books/finnes-ikke/progress', headers: auth(), payload: { positionSec: 1 } })).statusCode).toBe(404);
    const r = await app.inject({ method: 'PUT', url: `/api/books/${id}/progress`, headers: auth(), payload: { positionSec: 3, durationSec: 6 } });
    expect(r.json()).toMatchObject({ positionSec: 3, percent: 0.5, completed: false });
    const e = ebook('Fjordboka').id;
    await app.inject({ method: 'PUT', url: `/api/books/${e}/progress`, headers: auth(), payload: { cfi: 'epubcfi(/6/2!/4/2/1:0)', percent: 0.25 } });
    const mine = (await app.inject({ method: 'GET', url: '/api/books', headers: auth() })).json().progress;
    expect(mine[id]).toMatchObject({ positionSec: 3, percent: 0.5 });
    expect(mine[e]).toMatchObject({ cfi: 'epubcfi(/6/2!/4/2/1:0)', percent: 0.25 });
    // Anne har sin egen fremdrift.
    expect((await app.inject({ method: 'GET', url: '/api/books', headers: auth(anne) })).json().progress).toEqual({});
    const detail = (await app.inject({ method: 'GET', url: `/api/books/ebook/${e}`, headers: auth() })).json();
    expect(detail.progress.cfi).toBe('epubcfi(/6/2!/4/2/1:0)');
    const done = await app.inject({ method: 'PUT', url: `/api/books/${id}/progress`, headers: auth(), payload: { positionSec: 5.99, durationSec: 6 } });
    expect(done.json().completed).toBe(true);
    await app.inject({ method: 'DELETE', url: `/api/books/${id}/progress`, headers: auth() });
    expect((await app.inject({ method: 'GET', url: '/api/books', headers: auth() })).json().progress[id]).toBeUndefined();
  });

  it('Audiobookshelf: bøker, kapitler, lyd og token som aldri sendes ut', async () => {
    const bad = await app.inject({ method: 'PUT', url: '/api/books/settings', headers: auth(), payload: { absUrl: 'ftp://abs' } });
    expect(bad.statusCode).toBe(400);
    const r = await app.inject({ method: 'PUT', url: '/api/books/settings', headers: auth(), payload: { absUrl: 'http://abs.eksempel.no/', absToken: 'abs-token' } });
    expect(r.json().audiobookshelf).toEqual({ ok: true, libraries: 2 });
    const s = (await app.inject({ method: 'GET', url: '/api/books/settings', headers: auth() })).json();
    expect(s).toMatchObject({ absUrl: 'http://abs.eksempel.no', absToken: true });
    await app.inject({ method: 'POST', url: '/api/books/scan', headers: auth() });
    books = (await app.inject({ method: 'GET', url: '/api/books', headers: auth() })).json();
    expect(JSON.stringify(books)).not.toContain('abs-token');
    const havet = audio('Havet');
    expect(havet).toMatchObject({ id: 'abs_li_1', source: 'audiobookshelf', author: 'Sjur Sjø', narrator: 'Live Leser', series: 'Bølger', seriesIndex: 4, durationSec: 7200 });
    expect(ebook('Havet')).toMatchObject({ format: 'epub', source: 'audiobookshelf' });
    const d = (await app.inject({ method: 'GET', url: '/api/books/audio/abs_li_1', headers: auth() })).json();
    expect(d.parts.map((p: { startSec: number }) => p.startSec)).toEqual([0, 3600]);
    expect(d.chapters.map((c: { title: string }) => c.title)).toEqual(['Én', 'To']);
    expect(JSON.stringify(d)).not.toContain('222'); // filnummeret i Audiobookshelf er internt
    const lyd = await app.inject({ method: 'GET', url: '/api/stream/bok:abs_li_1:1', headers: { ...auth(), range: 'bytes=0-2' } });
    expect(lyd.statusCode).toBe(206);
    expect(lyd.body).toBe('lyd');
    expect(absCalls).toContain('/api/items/li_1/file/222');
  });
});

describe('i Skjold OS', () => {
  it('sier fra til appen, så den viser til oppsettet der', async () => {
    const lag = async () => {
      const { app: a } = await buildApp({ config: { port: 0, host: '127.0.0.1', dataDir: dir, password: 'klang-passord', ytmusicSearch: false }, db: new Db(':memory:') });
      const t = (await a.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'admin', password: 'klang-passord' } })).json().token;
      const r = (await a.inject({ url: '/api/books', headers: { authorization: `Bearer ${t}` } })).json();
      await a.close();
      return r;
    };
    expect(await lag()).toMatchObject({ skjoldOs: false, configured: { audio: false, ebook: false } });
    process.env.STUDIO_PRIVATE = '1';
    try { expect((await lag()).skjoldOs).toBe(true); } finally { delete process.env.STUDIO_PRIVATE; }
  });
});
