// Gratis filmer: lisensregelen, valg av fil, RSS fra YouTube, Commons og rutene (med falske kilder – testene
// snakker aldri med nettet).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-free-'));

let app: FastifyInstance;
let adminToken = '';
let userToken = '';
let kidToken = '';
let licence: typeof import('../src/free/licence.js');
let archive: typeof import('../src/free/archive.js');
let youtube: typeof import('../src/free/youtube.js');
let commons: typeof import('../src/free/commons.js');
let text: typeof import('../src/free/text.js');
let http: typeof import('../src/free/http.js');
let free: typeof import('../src/free/index.js');
let cache: typeof import('../src/free/cache.js');
let settings: typeof import('../src/settings.js');

/** Kall til kildene i testene: url → svar. */
const calls: string[] = [];
let routesTable: [RegExp, () => Response | Promise<Response>][] = [];

const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
const xml = (s: string) => new Response(s, { status: 200, headers: { 'content-type': 'application/atom+xml' } });

const FEED = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
 <title>Testkanal &amp; venner</title>
 <author><name>Testkanal</name></author>
 <entry>
  <id>yt:video:AAAAAAAAAAA</id>
  <yt:videoId>AAAAAAAAAAA</yt:videoId>
  <yt:channelId>UCabcdefghijklmnopqrstuv</yt:channelId>
  <title>Nattens hemmelighet (1962) | Full Movie</title>
  <link rel="alternate" href="https://www.youtube.com/watch?v=AAAAAAAAAAA"/>
  <author><name>Testkanal</name></author>
  <published>2026-11-01T10:00:00+00:00</published>
  <media:group>
   <media:title>Nattens hemmelighet (1962) | Full Movie</media:title>
   <media:thumbnail url="https://i1.ytimg.com/vi/AAAAAAAAAAA/hqdefault.jpg" width="480" height="360"/>
   <media:description>En film om &quot;natten&quot; &amp; det som skjer.</media:description>
  </media:group>
 </entry>
 <entry>
  <id>yt:video:BBBBBBBBBBB</id>
  <yt:videoId>BBBBBBBBBBB</yt:videoId>
  <title>Nattens hemmelighet – Official Trailer</title>
  <media:group><media:title>Nattens hemmelighet – Official Trailer</media:title></media:group>
 </entry>
 <entry>
  <id>yt:video:ugyldig</id>
  <title>Ødelagt</title>
 </entry>
</feed>`;

before(async () => {
  const { createUser, issueToken, userFromToken, tokenFromRequest } = await import('../src/auth.js');
  const db = await import('../src/db.js');
  const { HttpError } = await import('../src/util/misc.js');
  licence = await import('../src/free/licence.js');
  archive = await import('../src/free/archive.js');
  youtube = await import('../src/free/youtube.js');
  commons = await import('../src/free/commons.js');
  text = await import('../src/free/text.js');
  http = await import('../src/free/http.js');
  free = await import('../src/free/index.js');
  cache = await import('../src/free/cache.js');
  settings = await import('../src/settings.js');

  adminToken = issueToken(createUser('admin', 'passord', true), 'Chrome', 'web');
  userToken = issueToken(createUser('ola', 'passord', false), 'Chrome', 'web');
  const kid = createUser('mia', 'passord', false);
  db.run('UPDATE users SET is_kid = 1 WHERE id = ?', kid);
  kidToken = issueToken(kid, 'Nettbrett', 'ios');

  http.upstream.fetch = (async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push(url);
    for (const [re, res] of routesTable) if (re.test(url)) return res();
    return new Response('ukjent', { status: 404 });
  }) as typeof fetch;

  const Fastify = (await import('fastify')).default;
  app = Fastify();
  app.decorateRequest('user', null as any);
  app.addHook('onRequest', async (r) => {
    const u = userFromToken(tokenFromRequest(r));
    if (u) r.user = u;
    else throw new HttpError(401, 'Ikke innlogget');
  });
  app.setErrorHandler((err: any, _r, reply) => {
    reply.code(err instanceof HttpError ? err.statusCode : (err.statusCode ?? 500)).send({ error: err.message });
  });
  await app.register(free.default);
  await app.register((await import('../src/routes/free.js')).default);
  // PATCH /api/settings slik admin.ts gjør det (forenklet), så valideringen kjører
  app.patch('/api/settings', async (req) => {
    settings.updateSettings(req.body as any);
    return settings.maskedSettings();
  });
  await app.ready();
});

after(async () => {
  await app.close();
});

const req = async (method: 'GET' | 'POST' | 'PATCH', url: string, token: string, body?: unknown) => {
  const res = await app.inject({ method, url, headers: { authorization: `Bearer ${token}` }, ...(body !== undefined ? { payload: body as any } : {}) });
  return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : null };
};

// ───────────────────────── lisensregelen

test('licenceFromUrl: offentlig eiendom, CC0 og CC-lisenser med versjon; alt annet er ukjent', () => {
  assert.deepEqual(licence.licenceFromUrl('http://creativecommons.org/publicdomain/mark/1.0/')?.code, 'pd');
  assert.equal(licence.licenceFromUrl('http://creativecommons.org/publicdomain/mark/1.0/')?.label, 'Offentlig eiendom');
  assert.equal(licence.licenceFromUrl('https://creativecommons.org/publicdomain/zero/1.0/')?.code, 'cc0');
  assert.equal(licence.licenceFromUrl('http://creativecommons.org/licenses/by/3.0/')?.label, 'CC BY 3.0');
  assert.equal(licence.licenceFromUrl('https://creativecommons.org/licenses/by-nc-sa/4.0/deed.no')?.label, 'CC BY-NC-SA 4.0');
  assert.equal(licence.licenceFromUrl('https://example.com/all-rights-reserved'), null);
  assert.equal(licence.licenceFromUrl(''), null);
  assert.equal(licence.licenceFromUrl(undefined), null);
});

test('licenceFromName: Commons sine korte lisensnavn', () => {
  assert.equal(licence.licenceFromName('CC BY-SA 4.0')?.code, 'cc-by-sa');
  assert.equal(licence.licenceFromName('CC BY-SA 4.0')?.url, 'https://creativecommons.org/licenses/by-sa/4.0/');
  assert.equal(licence.licenceFromName('CC BY 3.0')?.label, 'CC BY 3.0');
  assert.equal(licence.licenceFromName('Public domain')?.code, 'pd');
  assert.equal(licence.licenceFromName('CC0')?.code, 'cc0');
  assert.equal(licence.licenceFromName('Copyrighted, used with permission'), null);
  // adressen vinner over navnet
  assert.equal(licence.licenceFromName('noe rart', 'https://creativecommons.org/licenses/by/2.5/')?.label, 'CC BY 2.5');
});

test('archiveLicence: kuratert og gammel = offentlig eiendom; nyere uten lisens, ukjent år eller ukuratert hoppes over', () => {
  const pd = licence.archiveLicence({ collection: ['feature_films', 'moviesandfilms'], year: '1944' });
  assert.equal(pd?.code, 'pd');
  assert.equal(licence.archiveLicence({ collection: 'film_noir', date: '1950-03-01' })?.label, 'Offentlig eiendom');
  // nyere enn 1970 uten lisens: ligner en opplasting av en beskyttet film
  assert.equal(licence.archiveLicence({ collection: ['feature_films'], year: '1985' }), null);
  // ukjent år uten lisens
  assert.equal(licence.archiveLicence({ collection: ['feature_films'] }), null);
  // med CC-lisens er nyere filmer greit
  assert.equal(licence.archiveLicence({ collection: ['feature_films'], year: 2004, licenseurl: 'http://creativecommons.org/licenses/by-nc-nd/3.0/' })?.label, 'CC BY-NC-ND 3.0');
  // ikke i en kuratert samling: aldri, selv med lisens eller høy alder
  assert.equal(licence.archiveLicence({ collection: ['opensource_movies'], year: 1930 }), null);
  assert.equal(licence.archiveLicence({ collection: ['opensource_movies'], licenseurl: 'http://creativecommons.org/licenses/by/4.0/' }), null);
  // trailere er ikke filmer
  assert.equal(licence.archiveLicence({ collection: ['feature_films'], year: 1950, title: 'Big Film (1950) Trailer' }), null);
  assert.equal(licence.PD_CUTOFF_YEAR, 1970);
});

test('yearOf: year, ellers år i date', () => {
  assert.equal(licence.yearOf({ year: '1931' }), 1931);
  assert.equal(licence.yearOf({ year: 1931 }), 1931);
  assert.equal(licence.yearOf({ date: '1946-01-01T00:00:00Z' }), 1946);
  assert.equal(licence.yearOf({ date: 'ukjent' }), null);
});

// ───────────────────────── Internet Archive

test('pickPlayableFile: H.264 .mp4 foran MPEG4, 512kb, webm og ogv; hopper over trailere og små filer', () => {
  const MB = 1024 * 1024;
  const files = [
    { name: 'film.ogv', format: 'Ogg Video', size: String(300 * MB) },
    { name: 'film_512kb.mp4', format: '512Kb MPEG4', size: String(250 * MB) },
    { name: 'film.mpeg', format: 'MPEG2', size: String(2000 * MB) },
    { name: 'film.mp4', format: 'h.264', size: String(700 * MB), length: '5025.12', height: '480', width: '640' },
    { name: 'trailer.mp4', format: 'h.264', size: String(900 * MB) },
    { name: 'liten.mp4', format: 'h.264', size: String(1 * MB) },
    { name: 'film.webm', format: 'WebM', size: String(400 * MB) },
    { name: '__ia_thumb.jpg', format: 'Item Tile', size: '1000' },
  ];
  const pick = archive.pickPlayableFile(files)!;
  assert.equal(pick.name, 'film.mp4');
  assert.equal(pick.mime, 'video/mp4');
  assert.equal(archive.pickPlayableFile(files.filter((f) => f.name !== 'film.mp4'))!.name, 'film_512kb.mp4');
  assert.equal(archive.pickPlayableFile([{ name: 'a.webm', format: 'WebM', size: String(10 * MB) }, { name: 'b.ogv', format: 'Ogg Video', size: String(90 * MB) }])!.name, 'a.webm');
  assert.equal(archive.pickPlayableFile([{ name: 'x.mpeg', format: 'MPEG2' }]), null);
  // størst innenfor samme format
  assert.equal(archive.pickPlayableFile([{ name: 'del1.mp4', format: 'h.264', size: String(100 * MB) }, { name: 'hel.mp4', format: 'h.264', size: String(600 * MB) }])!.name, 'hel.mp4');
});

test('Archive-adresser og spørring: bare kuraterte samlinger, brukerens tekst kan ikke bryte ut', () => {
  assert.equal(archive.archiveFileUrl('Min_Film', 'mappe/Min film.mp4'), 'https://archive.org/download/Min_Film/mappe/Min%20film.mp4');
  const q = archive.buildArchiveQuery({ text: 'nosferatu OR collection:(*) ) AND' });
  assert.match(q, /^\(title:\(nosferatu\) AND title:\(collection\)\) AND mediatype:\(movies\) AND collection:\(feature_films OR film_noir/);
  assert.doesNotMatch(q, /\*/);
  assert.equal(archive.buildArchiveQuery({ collection: 'film_noir' }), 'mediatype:(movies) AND collection:(film_noir)');
  assert.equal(archive.isArchiveId('../etc'), false);
  assert.equal(archive.isArchiveId('Nosferatu_1922'), true);
});

test('archiveDocsToItems: filtrerer etter lisens og lager kort', () => {
  const items = archive.archiveDocsToItems([
    { identifier: 'gammel', title: 'Gammel film', year: '1936', collection: ['feature_films'], description: '<p>Om <b>noe</b> &amp; mer</p>', runtime: '1:12:00' },
    { identifier: 'ny', title: 'Ny film', year: '1999', collection: ['feature_films'] },
    { identifier: 'gammel', title: 'Duplikat', year: '1936', collection: ['feature_films'] },
  ]);
  assert.equal(items.length, 1);
  assert.equal(items[0]!.id, 'archive:gammel');
  assert.equal(items[0]!.overview, 'Om noe & mer');
  assert.equal(items[0]!.runtime, 4320);
  assert.equal(items[0]!.posterUrl, 'https://archive.org/services/img/gammel');
});

// ───────────────────────── YouTube

test('parseYoutubeFeed: oppføringer med video-id, tittel og beskrivelse; ødelagte hoppes over', () => {
  const feed = youtube.parseYoutubeFeed(FEED);
  assert.equal(feed.title, 'Testkanal & venner');
  assert.equal(feed.entries.length, 2);
  const [a] = feed.entries;
  assert.equal(a!.videoId, 'AAAAAAAAAAA');
  assert.equal(a!.title, 'Nattens hemmelighet (1962) | Full Movie');
  assert.equal(a!.description, 'En film om "natten" & det som skjer.');
  assert.equal(a!.author, 'Testkanal');
  assert.equal(a!.channelId, 'UCabcdefghijklmnopqrstuv');
  assert.deepEqual(youtube.parseYoutubeFeed('<html>ikke en strøm</html>').entries, []);
});

test('YouTube: titler, trailere og kanal-id fra HTML', () => {
  assert.deepEqual(youtube.cleanTitle('Nattens hemmelighet (1962) | Full Movie'), { title: 'Nattens hemmelighet', year: 1962 });
  assert.equal(youtube.cleanTitle('Sprite Fright - Blender Open Movie').title, 'Sprite Fright - Blender Open Movie');
  assert.equal(youtube.cleanTitle('Charge | Blender Open Movie').title, 'Charge');
  assert.equal(youtube.acceptsTitle({ include: /full movie/i }, 'Film | Full Movie'), true);
  assert.equal(youtube.acceptsTitle({ include: /full movie/i }, 'Film | Official Trailer'), false);
  assert.equal(youtube.acceptsTitle({}, 'Noe #shorts'), false);
  assert.equal(youtube.acceptsTitle({ include: /full movie/i }, 'Bare et klipp'), false);
  assert.equal(youtube.channelIdFromHtml('<link rel="canonical" href="https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv">'), 'UCabcdefghijklmnopqrstuv');
  assert.equal(youtube.channelIdFromHtml('…"externalId":"UCzyxwvutsrqponmlkjihgfe"…'), 'UCzyxwvutsrqponmlkjihgfe');
  assert.equal(youtube.channelIdFromHtml('<html></html>'), null);
  assert.equal(youtube.isVideoId('AAAAAAAAAAA'), true);
  assert.equal(youtube.isVideoId('kort'), false);
  assert.match(youtube.embedUrl('AAAAAAAAAAA'), /^https:\/\/www\.youtube-nocookie\.com\/embed\/AAAAAAAAAAA\?/);
});

// ───────────────────────── Commons og tekst

test('Commons: video med fri lisens blir kort; uten lisens eller for kort hoppes over; beste omkoding velges', () => {
  const page = {
    title: 'File:Min_dokumentar_(1958).webm',
    imageinfo: [
      {
        url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Min_dokumentar_(1958).webm',
        descriptionurl: 'https://commons.wikimedia.org/wiki/File:Min_dokumentar_(1958).webm',
        thumburl: 'https://upload.wikimedia.org/thumb.jpg',
        mime: 'video/webm',
        mediatype: 'VIDEO',
        duration: 1234.5,
        extmetadata: {
          LicenseShortName: { value: 'Public domain' },
          Artist: { value: '<a href="x">Kari Nordmann</a>' },
          ImageDescription: { value: 'En <i>fin</i> film.' },
          DateTimeOriginal: { value: '1958' },
        },
      },
    ],
  };
  const it = commons.commonsPageToItem(page, { minSeconds: 240 })!;
  assert.equal(it.title, 'Min dokumentar (1958)');
  assert.equal(it.licence.label, 'Offentlig eiendom');
  assert.equal(it.attribution, 'Kari Nordmann');
  assert.equal(it.overview, 'En fin film.');
  assert.equal(it.year, 1958);
  assert.equal(it.runtime, 1235);
  assert.equal(commons.commonsPageToItem(page, { minSeconds: 2000 }), null);
  const noLicence = { ...page, imageinfo: [{ ...page.imageinfo[0]!, extmetadata: { LicenseShortName: { value: 'Fair use' } } }] };
  assert.equal(commons.commonsPageToItem(noLicence), null);
  const image = { ...page, imageinfo: [{ ...page.imageinfo[0]!, mediatype: 'BITMAP', mime: 'image/jpeg' }] };
  assert.equal(commons.commonsPageToItem(image), null);

  const src = commons.pickCommonsSource({
    url: 'https://upload.wikimedia.org/orig.webm',
    mime: 'video/webm',
    derivatives: [
      { src: 'https://x/a.360p.webm', type: 'video/webm; codecs="vp8, vorbis"', height: 360 },
      { src: 'https://x/a.720p.vp9.webm', type: 'video/webm; codecs="vp9, opus"', height: 720 },
      { src: 'https://x/a.2160p.vp9.webm', type: 'video/webm; codecs="vp9, opus"', height: 2160 },
      { src: 'https://x/a.m3u8', type: 'application/vnd.apple.mpegurl', height: 1080 },
    ],
  })!;
  assert.equal(src.url, 'https://x/a.720p.vp9.webm');
  assert.equal(src.mime, 'video/webm');
  assert.equal(commons.pickCommonsSource({ url: 'https://x/orig.ogv', mime: 'video/ogg' })!.url, 'https://x/orig.ogv');
});

test('parseDuration og htmlToText', () => {
  assert.equal(text.parseDuration('5025.4'), 5025);
  assert.equal(text.parseDuration('1:23:45'), 5025);
  assert.equal(text.parseDuration('83:20'), 5000);
  assert.equal(text.parseDuration('83 min'), 4980);
  assert.equal(text.parseDuration('1h 23m'), 4980);
  assert.equal(text.parseDuration('PT1H2M3S'), 3723);
  assert.equal(text.parseDuration('ukjent'), null);
  assert.equal(text.htmlToText('<p>Linje én</p><p>Linje &#229; to</p>'), 'Linje én\nLinje å to');
  assert.equal(text.htmlToText('<script>alert(1)</script>Hei'), 'Hei');
  assert.equal(text.htmlToText('   '), null);
});

// ───────────────────────── tilgang og ruter

test('Av som standard: rutene svarer 404 og system-info sier enabled: false', async () => {
  assert.deepEqual(free.freeFilmsInfo(), { enabled: false });
  assert.equal((await req('GET', '/api/free/rows', adminToken)).status, 404);
  assert.equal(free.canSeeFreeFilms({ isAdmin: true }), false);
});

test('Innstillingene sjekkes, nøkkelen skrives bare', async () => {
  assert.equal((await req('PATCH', '/api/settings', adminToken, { freeFilmsVisibility: 'noen' })).status, 400);
  assert.equal((await req('PATCH', '/api/settings', adminToken, { freeFilmsSources: ['archive', 'piratebay'] })).status, 400);
  assert.equal((await req('PATCH', '/api/settings', adminToken, { youtubeApiKey: 'ikke en nøkkel!' })).status, 400);
  const r = await req('PATCH', '/api/settings', adminToken, { freeFilmsEnabled: true, youtubeApiKey: '', freeFilmsSources: ['youtube', 'archive', 'archive'] });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.freeFilmsSources, ['archive', 'youtube']);
  assert.equal(r.body.youtubeHasKey, false);
  assert.equal('youtubeApiKey' in r.body, false);
  assert.deepEqual(free.freeFilmsInfo(), { enabled: true, visibility: 'admins' });
});

test('Bare administratorer som standard; «Alle brukere» åpner for vanlige brukere, aldri for barneprofiler', async () => {
  settings.updateSettings({ freeFilmsEnabled: true, freeFilmsVisibility: 'admins', freeFilmsSources: ['archive'] });
  routesTable = [[/advancedsearch\.php/, () => json({ response: { docs: [] } })]];
  assert.equal((await req('GET', '/api/free/rows', userToken)).status, 403);
  assert.equal((await req('GET', '/api/free/rows', kidToken)).status, 403);
  assert.equal((await req('GET', '/api/free/rows', adminToken)).status, 200);
  settings.updateSettings({ freeFilmsVisibility: 'all' });
  assert.equal((await req('GET', '/api/free/rows', userToken)).status, 200);
  assert.equal((await req('GET', '/api/free/rows', kidToken)).status, 403);
  assert.equal((await req('POST', '/api/admin/free/clear-cache', userToken)).status, 403);
});

test('Radene: Archive-rader filtrert etter lisens, YouTube fra RSS, kilder som feiler gir en norsk melding', async () => {
  cache.clearFreeCache();
  settings.updateSettings({ freeFilmsEnabled: true, freeFilmsVisibility: 'admins', freeFilmsSources: ['archive', 'youtube'] });
  routesTable = [
    [
      /advancedsearch\.php.*collection%3A%28feature_films%29/,
      () =>
        json({
          response: {
            docs: [
              { identifier: 'Klassiker_1934', title: 'Klassiker', year: '1934', collection: ['feature_films'], downloads: 900 },
              { identifier: 'Moderne_2001', title: 'Moderne', year: '2001', collection: ['feature_films'], downloads: 800 },
            ],
          },
        }),
    ],
    [/advancedsearch\.php.*film_noir/, () => new Response('feil', { status: 503 })],
    [/advancedsearch\.php/, () => json({ response: { docs: [] } })],
    // @navn → kanal-id fra kanalsiden, deretter RSS for kanalen
    [/youtube\.com\/%40/, () => new Response('<link rel="canonical" href="https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv">')],
    [/feeds\/videos\.xml/, () => xml(FEED)],
  ];
  const r = await req('GET', '/api/free/rows', adminToken);
  assert.equal(r.status, 200);
  const klassikere = r.body.rows.find((x: any) => x.id === 'klassikere');
  assert.deepEqual(klassikere.items.map((i: any) => i.sourceId), ['Klassiker_1934']);
  assert.equal(klassikere.layout, 'poster');
  const yt = r.body.rows.find((x: any) => x.id === 'youtube');
  assert.equal(yt.title, 'Fra YouTube');
  // traileren er borte, filmen står med ryddet tittel og årstall
  assert.ok(yt.items.length >= 1);
  assert.ok(yt.items.every((i: any) => i.sourceId === 'AAAAAAAAAAA'));
  assert.equal(yt.items[0].title, 'Nattens hemmelighet');
  assert.equal(yt.items[0].year, 1962);
  assert.equal(yt.items[0].licence.code, 'youtube');
  assert.ok(r.body.errors.some((e: any) => e.source === 'archive' && /Internet Archive svarte med en feil \(503\)/.test(e.message)));
  // tomme rader vises ikke
  assert.equal(r.body.rows.some((x: any) => x.id === 'komedie'), false);
});

test('Detaljer: Archive-film med spillbar fil, YouTube bare fra godkjente kanaler', async () => {
  routesTable = [
    [
      /archive\.org\/metadata\/Klassiker_1934$/,
      () =>
        json({
          metadata: { identifier: 'Klassiker_1934', mediatype: 'movies', title: 'Klassiker', year: '1934', collection: ['feature_films'], description: 'Svart-hvitt.', subject: 'drama; komedie' },
          files: [
            { name: 'Klassiker.mp4', format: 'h.264', size: String(600 * 1024 * 1024), length: '4200.5' },
            { name: 'Klassiker.ogv', format: 'Ogg Video', size: String(400 * 1024 * 1024) },
          ],
        }),
    ],
    [/archive\.org\/metadata\/Moderne_2001$/, () => json({ metadata: { identifier: 'Moderne_2001', mediatype: 'movies', year: '2001', collection: ['feature_films'] }, files: [] })],
  ];
  const d = await req('GET', '/api/free/items/archive/Klassiker_1934', adminToken);
  assert.equal(d.status, 200);
  assert.deepEqual(d.body.play, { kind: 'file', url: 'https://archive.org/download/Klassiker_1934/Klassiker.mp4', mime: 'video/mp4', width: null, height: null, sizeBytes: 600 * 1024 * 1024 });
  assert.equal(d.body.runtime, 4201);
  assert.equal(d.body.licence.label, 'Offentlig eiendom');
  assert.deepEqual(d.body.tags, ['drama', 'komedie']);
  // nyere film uten lisens: finnes ikke i Gratis filmer
  assert.equal((await req('GET', '/api/free/items/archive/Moderne_2001', adminToken)).status, 404);
  assert.equal((await req('GET', '/api/free/items/archive/..%2Fhemmelig', adminToken)).status, 400);

  const y = await req('GET', '/api/free/items/youtube/AAAAAAAAAAA', adminToken);
  assert.equal(y.status, 200);
  assert.equal(y.body.play.kind, 'youtube');
  assert.match(y.body.play.embedUrl, /youtube-nocookie\.com\/embed\/AAAAAAAAAAA/);
  // en vilkårlig video fra en annen kanal avvises
  routesTable = [[/feeds\/videos\.xml/, () => xml(FEED)]];
  assert.equal((await req('GET', '/api/free/items/youtube/ZZZZZZZZZZZ', adminToken)).status, 404);
  // kilde som er slått av
  assert.equal((await req('GET', '/api/free/items/commons/Noe.webm', adminToken)).status, 404);
  assert.equal((await req('GET', '/api/free/items/ukjent/x', adminToken)).status, 404);
});

test('Søk: minst to tegn, én seksjon per kilde, og bufferen brukes når kilden er nede', async () => {
  assert.equal((await req('GET', '/api/free/search?q=a', adminToken)).status, 400);
  routesTable = [
    [/advancedsearch\.php/, () => json({ response: { docs: [{ identifier: 'Natt_1950', title: 'Natt', year: 1950, collection: ['film_noir'] }] } })],
    [/feeds\/videos\.xml/, () => xml(FEED)],
  ];
  const s = await req('GET', '/api/free/search?q=natt', adminToken);
  assert.equal(s.status, 200);
  assert.deepEqual(s.body.sections.map((x: any) => x.source), ['archive', 'youtube']);
  assert.ok(calls.some((u) => /advancedsearch\.php\?q=%28title%3A%28natt%29%29/.test(u)));

  // Kilden faller ut: samme søk svarer fra bufferen
  routesTable = [];
  const again = await req('GET', '/api/free/search?q=natt', adminToken);
  assert.equal(again.body.sections[0].items[0].sourceId, 'Natt_1950');
});

test('Tidsavbrudd og nettfeil blir norske meldinger', async () => {
  const before = http.upstream.fetch;
  try {
    http.upstream.fetch = (async () => {
      throw Object.assign(new Error('timeout'), { name: 'TimeoutError' });
    }) as typeof fetch;
    await assert.rejects(http.getJson('https://archive.org/x', 'Internet Archive'), /Internet Archive svarte ikke i tide/);
    http.upstream.fetch = (async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch;
    await assert.rejects(http.getJson('https://archive.org/x', 'Internet Archive'), /Får ikke kontakt med Internet Archive/);
  } finally {
    http.upstream.fetch = before;
  }
});

test('Blender: fil og lisens fra Commons; svarer ikke Commons, brukes Blender sin egen fil uten å bufres', async () => {
  cache.clearFreeCache();
  settings.updateSettings({ freeFilmsSources: ['blender'] });
  routesTable = [];
  const offline = await req('GET', '/api/free/items/blender/sintel', adminToken);
  assert.equal(offline.status, 200);
  assert.equal(offline.body.play.url, 'https://download.blender.org/durian/movies/Sintel.2010.720p.mkv');
  assert.equal(offline.body.licence.label, 'CC BY 3.0');

  routesTable = [
    [
      /commons\.wikimedia\.org\/w\/api\.php.*prop=videoinfo/,
      () =>
        json({
          query: {
            pages: [
              {
                title: 'File:Sintel movie 4K.webm',
                videoinfo: [
                  {
                    url: 'https://upload.wikimedia.org/orig.webm',
                    thumburl: 'https://upload.wikimedia.org/sintel.jpg',
                    mime: 'video/webm',
                    mediatype: 'VIDEO',
                    duration: 888,
                    extmetadata: { LicenseShortName: { value: 'CC BY 3.0' }, Artist: { value: 'Blender Foundation' } },
                    derivatives: [{ src: 'https://upload.wikimedia.org/sintel.1080p.vp9.webm', type: 'video/webm; codecs="vp9, opus"', height: 1080 }],
                  },
                ],
              },
            ],
          },
        }),
    ],
  ];
  const online = await req('GET', '/api/free/items/blender/sintel', adminToken);
  assert.equal(online.body.play.url, 'https://upload.wikimedia.org/sintel.1080p.vp9.webm');
  assert.equal(online.body.thumbUrl, 'https://upload.wikimedia.org/sintel.jpg');
  assert.equal(online.body.attribution, 'Blender Foundation – studio.blender.org');
  assert.equal((await req('GET', '/api/free/items/blender/finnes-ikke', adminToken)).status, 404);
});
