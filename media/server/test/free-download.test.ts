// Gratis filmer: serier og episoder, kuraterte lister, forslag, filnavn og nedlasting til biblioteket.
// Kildene er falske (testene snakker aldri med nettet). Biblioteket er en tmp-mappe (innebygd motor).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-free-dl-'));
const LIB_MOVIES = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-filmer-'));
const LIB_SHOWS = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-serier-'));

let app: FastifyInstance;
let adminToken = '';
let userToken = '';
let curated: typeof import('../src/free/curated.js');
let archive: typeof import('../src/free/archive.js');
let naming: typeof import('../src/free/naming.js');
let library: typeof import('../src/free/library.js');
let download: typeof import('../src/free/download.js');
let http: typeof import('../src/free/http.js');
let free: typeof import('../src/free/index.js');
let cache: typeof import('../src/free/cache.js');
let settings: typeof import('../src/settings.js');
let db: typeof import('../src/db.js');

let routesTable: [RegExp, (init?: RequestInit) => Response | Promise<Response>][] = [];
const scans: { engineRoot: string; top: string; libraryId: string | null }[][] = [];
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
const MB = 1024 * 1024;

before(async () => {
  const { createUser, issueToken, userFromToken, tokenFromRequest } = await import('../src/auth.js');
  db = await import('../src/db.js');
  const { HttpError } = await import('../src/util/misc.js');
  curated = await import('../src/free/curated.js');
  archive = await import('../src/free/archive.js');
  naming = await import('../src/free/naming.js');
  library = await import('../src/free/library.js');
  download = await import('../src/free/download.js');
  http = await import('../src/free/http.js');
  free = await import('../src/free/index.js');
  cache = await import('../src/free/cache.js');
  settings = await import('../src/settings.js');

  adminToken = issueToken(createUser('admin', 'passord', true), 'Chrome', 'web');
  userToken = issueToken(createUser('ola', 'passord', false), 'Chrome', 'web');
  db.run('INSERT INTO libraries (id, name, type, paths, created_at) VALUES (?, ?, ?, ?, ?)', 'lib-filmer', 'Filmer', 'movies', JSON.stringify([LIB_MOVIES]), '2026-01-01');
  db.run('INSERT INTO libraries (id, name, type, paths, created_at) VALUES (?, ?, ?, ?, ?)', 'lib-serier', 'Serier', 'shows', JSON.stringify(['/finnes/ikke', LIB_SHOWS]), '2026-01-02');

  http.upstream.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    for (const [re, res] of routesTable) if (re.test(url)) return res(init);
    return new Response('ukjent', { status: 404 });
  }) as typeof fetch;
  download.downloadDeps.reserveBytes = 0;
  download.downloadDeps.scanDelayMs = 5;
  download.downloadDeps.scan = async (list) => {
    scans.push(list);
  };
  free.freeLibraryDeps.titles = async () => new Set(['nosferatu|1922']);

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
  app.patch('/api/settings', async (req) => {
    settings.updateSettings(req.body as any);
    return settings.maskedSettings();
  });
  await app.ready();
  settings.updateSettings({ freeFilmsEnabled: true, freeFilmsVisibility: 'all', freeFilmsSources: ['archive', 'youtube', 'blender', 'commons'] });
});

after(async () => {
  await app.close();
});

const req = async (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, token: string, body?: unknown) => {
  const res = await app.inject({ method, url, headers: { authorization: `Bearer ${token}` }, ...(body !== undefined ? { payload: body as any } : {}) });
  return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : null };
};

async function until(fn: () => boolean, ms = 3000) {
  const t = Date.now();
  while (!fn()) {
    if (Date.now() - t > ms) throw new Error('Tidsavbrudd i testen');
    await new Promise((r) => setTimeout(r, 10));
  }
}

const rowOf = (id: string) => db.get<any>('SELECT * FROM free_downloads WHERE id = ?', id);

// ───────────────────────── episoder og klassifisering

test('parseEpisode: S01E02, 1x02, Episode, Chapter (også romertall); deler av en film er ikke episoder', () => {
  assert.deepEqual(curated.parseEpisode('The Cisco Kid S02E05 The Bandit'), { series: 'The Cisco Kid', season: 2, episode: 5, title: 'The Bandit' });
  assert.deepEqual(curated.parseEpisode('Dragnet 1x03 - The Big Cast'), { series: 'Dragnet', season: 1, episode: 3, title: 'The Big Cast' });
  assert.deepEqual(curated.parseEpisode('One Step Beyond - Episode 12: The Dream'), { series: 'One Step Beyond', season: null, episode: 12, title: 'The Dream' });
  assert.deepEqual(curated.parseEpisode('Flash Gordon (1936) Chapter 4 - The Destroying Ray'), { series: 'Flash Gordon', season: null, episode: 4, title: 'The Destroying Ray' });
  assert.equal(curated.parseEpisode('Flash Gordon Chapter IV')?.episode, 4);
  assert.equal(curated.parseEpisode('flash_gordon_chapter_02_512kb.mp4')?.episode, 2);
  assert.equal(curated.parseEpisode('Nosferatu (1922)'), null);
  assert.equal(curated.parseEpisode('Metropolis Part 2'), null);
  assert.equal(curated.parseEpisode('Episode 3'), null); // uten serienavn
});

test('Kuraterte serier: tittel, år og samling må passe; Mikke Mus etter 1928 er ikke med', () => {
  const sup = { title: 'Superman - The Mechanical Monsters (1941)', year: '1941', collection: ['classic_cartoons'] };
  assert.equal(curated.curatedSeriesFor(sup)?.slug, 'superman-fleischer');
  assert.equal(curated.freeArchiveLicence(sup)?.code, 'pd');
  // Superman fra 1950-tallet (TV) er ikke med
  assert.equal(curated.curatedSeriesFor({ ...sup, title: 'Adventures of Superman', year: '1953' }), null);
  assert.equal(curated.freeArchiveLicence({ ...sup, title: 'Adventures of Superman', year: '1953' }), null);
  // samlingen må være en av dem serien leter i
  assert.equal(curated.freeArchiveLicence({ ...sup, collection: ['opensource_movies'] }), null);
  // lange poster (samlinger av hele serien) er ikke episoder
  assert.equal(curated.curatedSeriesFor({ ...sup, runtime: '02:15:00' }), null);
  // Popeye: bare fargespesialene
  assert.equal(curated.freeArchiveLicence({ title: 'Popeye the Sailor Meets Sindbad the Sailor', year: 1936, collection: 'classic_cartoons' })?.code, 'pd');
  assert.equal(curated.freeArchiveLicence({ title: 'Popeye - Goonland', year: 1938, collection: 'classic_cartoons' }), null);
  // Felix: bare stumfilmene, og bare titler som begynner med Felix
  assert.equal(curated.curatedSeriesFor({ title: 'Felix Saves the Day', year: 1922, collection: ['classic_cartoons'] })?.slug, 'felix-the-cat');
  assert.equal(curated.curatedSeriesFor({ title: 'Felix the Cat and the Goose', year: 1936, collection: ['classic_cartoons'] }), null);
  assert.equal(curated.curatedSeriesFor({ title: 'Doctor Felix', year: 1925, collection: ['silent_films'] }), null);
  // Disney: Steamboat Willie (1928) ja, senere Mikke Mus nei
  assert.equal(curated.freeArchiveLicence({ title: 'Steamboat Willie', year: 1928, collection: ['classic_cartoons'] })?.code, 'pd');
  assert.equal(curated.freeArchiveLicence({ title: 'Mickey Mouse - The Band Concert', year: 1935, collection: ['classic_cartoons'] }), null);
  assert.equal(curated.freeArchiveLicence({ title: 'Steamboat Willie', year: 1940, collection: ['classic_cartoons'] }), null);
  // TV med regelen «lisens»: bare med fri lisens hos Archive utenfor de kuraterte samlingene
  const lr = { title: 'The Lone Ranger - Enter the Lone Ranger', year: 1949, collection: ['classic_tv'] };
  assert.equal(curated.freeArchiveLicence(lr), null);
  assert.equal(curated.freeArchiveLicence({ ...lr, licenseurl: 'http://creativecommons.org/publicdomain/mark/1.0/' })?.code, 'pd');
  // de vanlige reglene gjelder fortsatt
  assert.equal(curated.freeArchiveLicence({ title: 'Klassiker', year: 1950, collection: ['feature_films'] })?.code, 'pd');
  assert.equal(curated.freeArchiveLicence({ title: 'Ny', year: 1999, collection: ['feature_films'] }), null);
});

test('classifyArchiveDoc og numberEpisodes', () => {
  assert.deepEqual(curated.classifyArchiveDoc({ title: 'Detour', year: 1945, collection: 'film_noir' }), { kind: 'film' });
  const c = curated.classifyArchiveDoc({ title: 'Flash Gordon Chapter 3 - Captured', year: 1936, collection: 'SciFi_Horror' });
  assert.equal(c.kind, 'episode');
  assert.equal(c.kind === 'episode' && c.seriesKey, 'flash-gordon');
  const auto = curated.classifyArchiveDoc({ title: 'The Cisco Kid S01E02', year: 1950, collection: 'feature_films' });
  assert.equal(auto.kind === 'episode' && auto.seriesKey, 'auto-the-cisco-kid');
  // alle har nummer og ingen er like: numrene brukes
  const p = (n: number) => ({ series: 'X', season: null, episode: n, title: null });
  assert.deepEqual(
    curated.numberEpisodes([{ value: 'b', parsed: p(2), year: 1936, title: 'b' }, { value: 'a', parsed: p(1), year: 1936, title: 'a' }]).map((x) => [x.value, x.season, x.episode]),
    [['a', 1, 1], ['b', 1, 2]],
  );
  // mangler nummer: sortert etter år og tittel, nummerert 1, 2, 3
  assert.deepEqual(
    curated.numberEpisodes([{ value: 'sen', parsed: null, year: 1943, title: 'Secret Agent' }, { value: 'tidlig', parsed: null, year: 1941, title: 'Superman' }, { value: 'midt', parsed: null, year: 1942, title: 'Billion Dollar Limited' }]).map((x) => [x.value, x.episode]),
    [['tidlig', 1], ['midt', 2], ['sen', 3]],
  );
  assert.ok(curated.rankScore(10000, 4.5, 10) > curated.rankScore(10000, null, null));
  assert.ok(curated.rankScore(100000, 2, 10) > curated.rankScore(1000, 5, 10));
});

test('Archive: episoder blir ett seriekort; filer med episoder blir en serie; klassikere velges etter tittel og år', () => {
  const items = archive.archiveDocsToItems([
    { identifier: 'fg1', title: 'Flash Gordon Chapter 1 - The Planet of Peril', year: '1936', collection: ['SciFi_Horror'], downloads: 900 },
    { identifier: 'fg2', title: 'Flash Gordon Chapter 2', year: '1936', collection: ['SciFi_Horror'], downloads: 800 },
    { identifier: 'Detour1945', title: 'Detour', year: '1945', collection: ['film_noir'], downloads: 700 },
  ]);
  assert.deepEqual(items.map((i) => [i.id, i.kind]), [['archive:serie:flash-gordon', 'series'], ['archive:Detour1945', 'film']]);
  assert.equal(items[0]!.title, 'Flash Gordon (filmseriene)');

  const eps = archive.seriesEpisodesFromDocs(
    'superman-fleischer',
    [
      { identifier: 'sup_mm', title: 'Superman - The Mechanical Monsters (1941)', year: '1941', collection: ['classic_cartoons'] },
      { identifier: 'sup_mm_kopi', title: 'Superman: The Mechanical Monsters', year: '1941', collection: ['animationandcartoons'] },
      { identifier: 'sup_first', title: 'Superman (1941)', date: '1941-09-26', collection: ['classic_cartoons'] },
      { identifier: 'sup_tv', title: 'Adventures of Superman', year: '1953', collection: ['classic_tv'] },
      { identifier: 'sup_ukjent', title: 'Superman - Uten år', collection: ['classic_cartoons'] },
    ],
    ['superman'],
  );
  assert.deepEqual(eps.map((e) => [e.itemId, e.episode, e.title]), [['sup_first', 1, 'Superman'], ['sup_mm', 2, 'The Mechanical Monsters']]);
  assert.equal(eps[0]!.play, null);
  assert.equal(eps.length, 2); // kopien av samme episode og TV-serien fra 1953 er borte

  const files = [
    { name: 'Ep01 The Start.mp4', format: 'h.264', size: String(80 * MB) },
    { name: 'Ep01 The Start.ogv', format: 'Ogg Video', size: String(60 * MB) },
    { name: 'Ep02 The Middle.mp4', format: 'h.264', size: String(80 * MB) },
    { name: 'Ep03 The End_512kb.mp4', format: '512Kb MPEG4', size: String(40 * MB) },
    { name: '__ia_thumb.jpg', format: 'Item Tile' },
  ];
  assert.equal(archive.episodesFromFiles(files), null); // «Ep01» er ikke et episodemønster uten hint
  const named = files.map((f) => ({ ...f, name: f.name.replace(/^Ep(\d+)/, 'Serie Episode $1 -') }));
  const multi = archive.episodesFromFiles(named)!;
  assert.equal(multi.length, 3);
  assert.deepEqual(multi.map((m) => m.parsed?.episode).sort(), [1, 2, 3]);
  assert.equal(multi.find((m) => m.parsed?.episode === 1)!.file.name, 'Serie Episode 01 - The Start.mp4');
  // en film i to deler er fortsatt en film
  assert.equal(archive.episodesFromFiles([{ name: 'film_part1.mp4', format: 'h.264', size: String(300 * MB) }, { name: 'film_part2.mp4', format: 'h.264', size: String(300 * MB) }]), null);

  const classics = archive.pickClassics([
    { identifier: 'nosf_lite', title: 'Nosferatu', year: '1922', collection: ['silent_films'], downloads: 100 },
    { identifier: 'nosf_best', title: 'Nosferatu (1922)', year: '1922', collection: ['silent_films'], downloads: 90000, avg_rating: 4.6, num_reviews: 20 },
    { identifier: 'nosf_remake', title: 'Nosferatu the Vampyre', year: '1979', collection: ['feature_films'], downloads: 99999 },
    { identifier: 'metropolis_ukuratert', title: 'Metropolis', year: '1927', collection: ['opensource_movies'], downloads: 50000 },
    { identifier: 'willie', title: 'Steamboat Willie', year: '1928', collection: ['classic_cartoons'], downloads: 5000 },
  ]);
  assert.deepEqual(classics.map((c) => c.sourceId), ['nosf_best', 'willie']);
  assert.match(archive.classicsQuery(), /title:\("Night of the Living Dead"\)/);
  assert.match(archive.classicsQuery(), /collection:\(feature_films OR .*classic_cartoons/);
});

// ───────────────────────── filnavn og kreditering

test('Filnavn: Jellyfin-navn, trygge tegn, aldri utenfor mappen', () => {
  assert.equal(naming.sanitizeName('AC/DC: Live? <1991>*'), 'AC DC - Live 1991');
  assert.equal(naming.sanitizeName('  ..  '), 'Uten tittel');
  assert.equal(naming.sanitizeName('CON'), 'CON_');
  assert.equal(naming.sanitizeName('Slutt med punktum...'), 'Slutt med punktum');
  assert.equal(naming.sanitizeName('a'.repeat(300)).length, 120);
  assert.equal(naming.filmPath('Night of the Living Dead', 1968, 'mp4'), 'Night of the Living Dead (1968)/Night of the Living Dead (1968).mp4');
  assert.equal(naming.filmPath('Nosferatu (1922)', 1922, 'mp4'), 'Nosferatu (1922)/Nosferatu (1922).mp4');
  assert.equal(naming.filmPath('Uten år', null, 'webm'), 'Uten år/Uten år.webm');
  assert.equal(naming.episodePath('Superman (1941)', 1, 2, 'The Mechanical Monsters', 'mp4'), 'Superman (1941)/Season 01/Superman (1941) - S01E02 - The Mechanical Monsters.mp4');
  assert.equal(naming.episodePath('Dragnet', 2, 10, null, 'mp4'), 'Dragnet/Season 02/Dragnet - S02E10.mp4');
  assert.equal(naming.episodePath('../../etc', 1, 1, '../passwd', 'mp4'), 'etc/Season 01/etc - S01E01 - passwd.mp4');
  assert.equal(naming.isSafeRelPath('a/b.mp4'), true);
  assert.equal(naming.isSafeRelPath('../a.mp4'), false);
  assert.equal(naming.isSafeRelPath('/etc/a.mp4'), false);
  assert.equal(naming.videoExt('https://archive.org/download/x/Film.MP4?x=1'), 'mp4');
  assert.equal(naming.videoExt('https://upload.wikimedia.org/x/Fil.webm.720p.vp9.webm'), 'webm');
  assert.equal(naming.videoExt('https://archive.org/download/x/film', 'video/ogg'), 'ogv');
  assert.equal(naming.videoExt('noe.exe'), 'mp4');
});

test('Kreditering: .nfo med «Lisens: … · Kilde: …» i <plot> og kilde.txt', () => {
  const credit = {
    title: 'Sintel & venner',
    year: 2010,
    overview: 'En ung kvinne leter etter dragen.',
    licence: { code: 'cc-by', label: 'CC BY 3.0', url: 'https://creativecommons.org/licenses/by/3.0/' },
    attribution: 'Blender Foundation – studio.blender.org',
    sourceLabel: 'Blender Studio',
    sourceUrl: 'https://studio.blender.org/films/sintel/',
  };
  const nfo = naming.movieNfo(credit);
  assert.match(nfo, /<title>Sintel &amp; venner<\/title>/);
  assert.match(nfo, /<plot>En ung kvinne leter etter dragen\.\n\nLisens: CC BY 3\.0 \(https:\/\/creativecommons\.org\/licenses\/by\/3\.0\/\) · Opphav: Blender Foundation – studio\.blender\.org · Kilde: Blender Studio \(https:\/\/studio\.blender\.org\/films\/sintel\/\)<\/plot>/);
  const ep = naming.episodeNfo({ ...credit, series: 'Serie', season: 1, episode: 3 });
  assert.match(ep, /<episodedetails>[\s\S]*<season>1<\/season>[\s\S]*<episode>3<\/episode>[\s\S]*Lisens: CC BY 3\.0/);
  const txt = naming.sourceText(credit);
  assert.match(txt, /^Sintel & venner \(2010\)\n\nLisens: CC BY 3\.0 – https:\/\/creativecommons\.org\/licenses\/by\/3\.0\/\nOpphav: Blender Foundation/);
});

// ───────────────────────── mappene

test('Mappene: bibliotekene fra Skjold, skrivetilgang sjekkes, administratoren kan velge', async () => {
  const f = await library.listLibraryFolders();
  assert.deepEqual(f.movies.map((x) => [x.path, x.writable]), [[LIB_MOVIES, true]]);
  assert.deepEqual(f.shows.map((x) => [x.path, x.writable]), [['/finnes/ikke', false], [LIB_SHOWS, true]]);
  assert.match(f.shows[0]!.error!, /finnes ikke/);
  // standard: den første Skjold kan skrive til
  assert.equal(library.pickFolder(f.shows, '')!.path, LIB_SHOWS);
  // valgt mappe vinner (også om den ikke kan skrives til – da får administratoren feilen)
  assert.equal(library.pickFolder(f.shows, '/finnes/ikke')!.path, '/finnes/ikke');
  assert.equal(library.pickFolder(f.shows, '/ukjent')!.path, LIB_SHOWS);
  assert.equal(library.pickFolder([], null), null);
  settings.updateSettings({ freeShowsFolder: '/finnes/ikke' });
  await assert.rejects(library.destinationFor('shows'), /finnes ikke/);
  settings.updateSettings({ freeShowsFolder: '' });
  assert.equal((await library.destinationFor('shows')).path, LIB_SHOWS);
  // Jellyfin-mappe Skjold ikke ser
  assert.equal(library.pickFolder([{ path: null, enginePath: '/media/x', library: 'X', libraryId: null, type: 'movies', writable: false, error: 'e', freeBytes: null }], null)!.enginePath, '/media/x');

  const r = await req('GET', '/api/admin/free/folders', adminToken);
  assert.equal(r.status, 200);
  assert.equal(r.body.movies[0].enginePath, LIB_MOVIES);
  assert.equal((await req('GET', '/api/admin/free/folders', userToken)).status, 403);
});

test('Innstillingene for nedlasting sjekkes', async () => {
  assert.equal((await req('PATCH', '/api/settings', adminToken, { freeDownloadConcurrency: 3 })).status, 400);
  assert.equal((await req('PATCH', '/api/settings', adminToken, { freeDownloadMaxGb: 0 })).status, 400);
  const ok = await req('PATCH', '/api/settings', adminToken, { freeDownloadConcurrency: 2, freeDownloadMaxGb: 8.4, freeMoviesFolder: ` ${LIB_MOVIES} ` });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.freeDownloadMaxGb, 8);
  assert.equal(ok.body.freeMoviesFolder, LIB_MOVIES);
  settings.updateSettings({ freeDownloadConcurrency: 1, freeDownloadMaxGb: 20 });
});

// ───────────────────────── køen

test('Tilstand og adresser: stateOf, decorateItems, isAllowedDownloadUrl, Content-Range', () => {
  assert.equal(download.isAllowedDownloadUrl('https://archive.org/download/x/a.mp4'), true);
  assert.equal(download.isAllowedDownloadUrl('https://ia800300.us.archive.org/1/items/x/a.mp4'), true);
  assert.equal(download.isAllowedDownloadUrl('https://upload.wikimedia.org/wikipedia/commons/a.webm'), true);
  assert.equal(download.isAllowedDownloadUrl('https://download.blender.org/durian/movies/Sintel.mkv'), true);
  assert.equal(download.isAllowedDownloadUrl('http://archive.org/download/x/a.mp4'), false);
  assert.equal(download.isAllowedDownloadUrl('https://www.youtube.com/watch?v=AAAAAAAAAAA'), false);
  assert.equal(download.isAllowedDownloadUrl('https://archive.org.evil.example/a.mp4'), false);
  assert.equal(download.isAllowedDownloadUrl('https://user:pw@archive.org/a.mp4'), false);
  assert.equal(download.totalFromContentRange('bytes 100-999/1000'), 1000);
  assert.equal(download.totalFromContentRange(null), null);

  assert.deepEqual(download.stateOf([{ status: 'running', bytes_done: 42, bytes_total: 100 }]), { status: 'running', progress: 0.42 });
  assert.deepEqual(download.stateOf([{ status: 'done', bytes_done: 1, bytes_total: 1 }, { status: 'queued', bytes_done: 0, bytes_total: null }]), { status: 'queued', progress: 0.5, done: 1, total: 2 });
  assert.deepEqual(download.stateOf([{ status: 'done', bytes_done: 1, bytes_total: 1 }, { status: 'done', bytes_done: 1, bytes_total: 1 }]), { status: 'done', progress: 1, done: 2, total: 2 });
  assert.equal(download.stateOf([]), null);
  const it = { id: 'archive:serie:x', title: 'X' } as any;
  const [d] = download.decorateItems([it, { id: 'archive:y' } as any], [
    { item_id: 'archive:serie:x#e1', alias_id: 'archive:e1', series_id: 'archive:serie:x', status: 'done', bytes_done: 1, bytes_total: 1 },
  ]);
  assert.equal(d!.download!.status, 'done');
  assert.equal(download.decorateItems([{ id: 'archive:e1' } as any], [{ item_id: 'archive:serie:x#e1', alias_id: 'archive:e1', series_id: 'archive:serie:x', status: 'running', bytes_done: 5, bytes_total: 10 }])[0]!.download!.progress, 0.5);
});

test('YouTube kan bare strømmes; filer andre steder fra avvises', async () => {
  const yt = await req('POST', '/api/admin/free/downloads', adminToken, { source: 'youtube', id: 'AAAAAAAAAAA' });
  assert.equal(yt.status, 400);
  assert.match(yt.body.error, /Kan bare strømmes/);
  const base = { id: 'x', source: 'archive', sourceId: 'x', title: 'X', year: 1950, overview: null, runtime: null, posterUrl: null, thumbUrl: null, licence: { code: 'pd', label: 'Offentlig eiendom', url: null }, attribution: null, sourceUrl: 'https://archive.org/details/x', sourceLabel: 'Internet Archive', tags: [] } as any;
  assert.throws(() => download.filmTarget({ ...base, play: { kind: 'youtube', videoId: 'a', embedUrl: '', watchUrl: '' } }), /Kan bare strømmes/);
  assert.throws(() => download.filmTarget({ ...base, play: { kind: 'file', url: 'https://example.com/a.mp4', mime: null, width: null, height: null, sizeBytes: null } }), /kilde Skjold laster ned fra/);
  assert.throws(() => download.filmTarget({ ...base, play: null }), /Fant ingen fil/);
  // ikke admin
  assert.equal((await req('POST', '/api/admin/free/downloads', userToken, { source: 'archive', id: 'x' })).status, 403);
});

const FILM_BYTES = Buffer.alloc(6 * MB, 7);

function archiveFilm(id: string, title: string, year: string, opts: { body?: () => Response } = {}) {
  return [
    [
      new RegExp(`archive\\.org/metadata/${id}$`),
      () =>
        json({
          metadata: { identifier: id, mediatype: 'movies', title, year, collection: ['feature_films'], description: 'Om filmen.' },
          files: [{ name: `${id}.mp4`, format: 'h.264', size: String(FILM_BYTES.length) }],
        }),
    ],
    [new RegExp(`archive\\.org/download/${id}/`), opts.body ?? (() => new Response(FILM_BYTES, { status: 200, headers: { 'content-length': String(FILM_BYTES.length) } }))],
  ] as [RegExp, () => Response][];
}

test('Nedlasting av en film: Jellyfin-navn, .nfo og kilde.txt, tilstand på kortet, skanning, ingen dobbel', async () => {
  cache.clearFreeCache();
  routesTable = archiveFilm('Detour_1945', 'Detour', '1945');
  const r = await req('POST', '/api/admin/free/downloads', adminToken, { source: 'archive', id: 'Detour_1945' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const [dl] = r.body.downloads;
  assert.equal(dl.path, 'Detour (1945)/Detour (1945).mp4');
  await until(() => rowOf(dl.id)?.status === 'done' || rowOf(dl.id)?.status === 'failed');
  assert.equal(rowOf(dl.id).status, 'done', rowOf(dl.id).error);
  const file = path.join(LIB_MOVIES, 'Detour (1945)', 'Detour (1945).mp4');
  assert.equal(fs.statSync(file).size, FILM_BYTES.length);
  assert.match(fs.readFileSync(path.join(LIB_MOVIES, 'Detour (1945)', 'Detour (1945).nfo'), 'utf8'), /<plot>Om filmen\.\n\nLisens: Offentlig eiendom \(https:\/\/creativecommons\.org\/publicdomain\/mark\/1\.0\/\) · Kilde: Internet Archive \(https:\/\/archive\.org\/details\/Detour_1945\)<\/plot>/);
  assert.match(fs.readFileSync(path.join(LIB_MOVIES, 'Detour (1945)', 'kilde.txt'), 'utf8'), /Lisens: Offentlig eiendom/);
  // ingen .part igjen
  assert.deepEqual(fs.readdirSync(path.join(LIB_MOVIES, '.skjold-nedlasting')), []);
  await until(() => scans.length > 0);
  assert.deepEqual(scans.at(-1), [{ engineRoot: LIB_MOVIES, top: 'Detour (1945)', libraryId: 'lib-filmer' }]);

  const d = await req('GET', '/api/free/items/archive/Detour_1945', adminToken);
  assert.equal(d.body.downloadable, true);
  assert.equal(d.body.download.status, 'done');
  // en gang til: samme nedlasting, ikke en ny
  const again = await req('POST', '/api/admin/free/downloads', adminToken, { source: 'archive', id: 'Detour_1945' });
  assert.equal(again.body.downloads[0].id, dl.id);
  const list = await req('GET', '/api/admin/free/downloads', adminToken);
  assert.equal(list.body.downloads.filter((x: any) => x.itemId === 'archive:Detour_1945').length, 1);
  assert.equal(list.body.downloads[0].missing, false);
});

test('Fortsetter der den slapp (Range), og for store filer stoppes', async () => {
  // Første forsøk: kilden sender bare halve filen
  const half = FILM_BYTES.length / 2;
  let ranges: (string | null)[] = [];
  routesTable = archiveFilm('Carnival_1962', 'Carnival of Souls', '1962', {
    body: () => new Response(FILM_BYTES.subarray(0, half), { status: 200, headers: { 'content-length': String(FILM_BYTES.length) } }),
  });
  const r = await req('POST', '/api/admin/free/downloads', adminToken, { source: 'archive', id: 'Carnival_1962' });
  const id = r.body.downloads[0].id;
  await until(() => rowOf(id)?.status === 'failed');
  assert.match(rowOf(id).error, /avbrutt/);
  assert.equal(fs.statSync(path.join(LIB_MOVIES, '.skjold-nedlasting', `${id}.part`)).size, half);
  // Prøv igjen: Range fra der den slapp, kilden svarer 206
  routesTable = archiveFilm('Carnival_1962', 'Carnival of Souls', '1962');
  routesTable.unshift([
    /archive\.org\/download\/Carnival_1962\//,
    (init?: RequestInit) => {
      const range = (init?.headers as Record<string, string>)?.Range ?? null;
      ranges.push(range);
      const from = Number(/bytes=(\d+)-/.exec(range ?? '')?.[1] ?? 0);
      return new Response(FILM_BYTES.subarray(from), { status: 206, headers: { 'content-range': `bytes ${from}-${FILM_BYTES.length - 1}/${FILM_BYTES.length}`, 'content-length': String(FILM_BYTES.length - from) } });
    },
  ]);
  assert.equal((await req('POST', `/api/admin/free/downloads/${id}/retry`, adminToken)).status, 200);
  await until(() => rowOf(id)?.status === 'done' || rowOf(id)?.status === 'failed');
  assert.equal(rowOf(id).status, 'done', rowOf(id).error);
  assert.deepEqual(ranges, [`bytes=${half}-`]);
  assert.ok(fs.readFileSync(path.join(LIB_MOVIES, 'Carnival of Souls (1962)', 'Carnival of Souls (1962).mp4')).equals(FILM_BYTES));

  // Størrelsesgrensen: 1 GB, kilden sier 2 GB
  settings.updateSettings({ freeDownloadMaxGb: 1 });
  routesTable = archiveFilm('Charade_1963', 'Charade', '1963', { body: () => new Response('x', { status: 200, headers: { 'content-length': String(2e9) } }) });
  const big = await req('POST', '/api/admin/free/downloads', adminToken, { source: 'archive', id: 'Charade_1963' });
  await until(() => rowOf(big.body.downloads[0].id)?.status === 'failed');
  assert.match(rowOf(big.body.downloads[0].id).error, /for stor/);
  settings.updateSettings({ freeDownloadMaxGb: 20 });
  assert.equal((await req('DELETE', `/api/admin/free/downloads/${big.body.downloads[0].id}`, adminToken)).status, 200);
  assert.equal(rowOf(big.body.downloads[0].id), undefined);
});

test('Avbryt: nedlastingen stopper, .part slettes, tilstanden blir «cancelled»', async () => {
  let push: ((b: Uint8Array) => void) | null = null;
  routesTable = archiveFilm('Plan9_1957', 'Plan 9 from Outer Space', '1957', {
    body: () =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(c) {
            push = (b) => c.enqueue(b);
            c.enqueue(new Uint8Array(1024));
          },
        }),
        { status: 200, headers: { 'content-length': String(FILM_BYTES.length) } },
      ),
  });
  const r = await req('POST', '/api/admin/free/downloads', adminToken, { source: 'archive', id: 'Plan9_1957' });
  const id = r.body.downloads[0].id;
  await until(() => rowOf(id)?.status === "running" && !!push);
  const c = await req('POST', `/api/admin/free/downloads/${id}/cancel`, adminToken);
  assert.equal(c.body.status, 'cancelled');
  await until(() => !fs.existsSync(path.join(LIB_MOVIES, '.skjold-nedlasting', `${id}.part`)));
  assert.equal(rowOf(id).status, 'cancelled');
  assert.equal(fs.existsSync(path.join(LIB_MOVIES, 'Plan 9 from Outer Space (1957)')), false);
});

test('Serie: «Last ned alle» legger episodene i seriemappen med Jellyfin-navn og tvshow.nfo', async () => {
  cache.clearFreeCache();
  const ep = (id: string, title: string, year: string) => ({ identifier: id, title, year, collection: ['classic_cartoons'], downloads: 100 });
  routesTable = [
    [
      /advancedsearch\.php.*superman/,
      () => json({ response: { docs: [ep('sup1', 'Superman (1941)', '1941'), ep('sup2', 'Superman - The Mechanical Monsters (1941)', '1941'), ep('sup_tv', 'Adventures of Superman', '1953')] } }),
    ],
    ...(['sup1', 'sup2'].flatMap((id) => [
      [new RegExp(`archive\\.org/metadata/${id}$`), () => json({ metadata: { ...ep(id, id === 'sup1' ? 'Superman (1941)' : 'Superman - The Mechanical Monsters (1941)', '1941'), mediatype: 'movies' }, files: [{ name: `${id}.mp4`, format: 'h.264', size: String(FILM_BYTES.length) }] })],
      [new RegExp(`archive\\.org/download/${id}/`), () => new Response(FILM_BYTES, { status: 200 })],
    ]) as [RegExp, () => Response][]),
  ];
  const d = await req('GET', '/api/free/items/archive/serie%3Asuperman-fleischer', adminToken);
  assert.equal(d.status, 200, JSON.stringify(d.body));
  assert.equal(d.body.kind, 'series');
  assert.deepEqual(d.body.episodes.map((e: any) => [e.episode, e.title]), [[1, 'Superman'], [2, 'The Mechanical Monsters']]);
  assert.equal(d.body.downloadable, true);

  const r = await req('POST', '/api/admin/free/downloads', adminToken, { source: 'archive', id: 'serie:superman-fleischer' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.downloads.map((x: any) => x.path), ['Superman (1941)/Season 01/Superman (1941) - S01E01 - Superman.mp4', 'Superman (1941)/Season 01/Superman (1941) - S01E02 - The Mechanical Monsters.mp4']);
  await until(() => r.body.downloads.every((x: any) => ['done', 'failed'].includes(rowOf(x.id)?.status)));
  for (const x of r.body.downloads) assert.equal(rowOf(x.id).status, 'done', rowOf(x.id).error);
  const dir = path.join(LIB_SHOWS, 'Superman (1941)');
  assert.match(fs.readFileSync(path.join(dir, 'tvshow.nfo'), 'utf8'), /<tvshow>[\s\S]*Lisens: Offentlig eiendom/);
  assert.match(fs.readFileSync(path.join(dir, 'Season 01', 'Superman (1941) - S01E02 - The Mechanical Monsters.nfo'), 'utf8'), /<episode>2<\/episode>/);
  const kilde = fs.readFileSync(path.join(dir, 'kilde.txt'), 'utf8');
  assert.match(kilde, /S01E01 Superman – Lisens/);
  assert.match(kilde, /S01E02 The Mechanical Monsters – Lisens/);

  const after = await req('GET', '/api/free/items/archive/serie%3Asuperman-fleischer', adminToken);
  assert.deepEqual(after.body.download, { status: 'done', progress: 1, done: 2, total: 2 });
  assert.equal(after.body.episodes[0].download.status, 'done');
  // episoden på sin egen side viser også tilstanden, og hører til serien
  const own = await req('GET', '/api/free/items/archive/sup2', adminToken);
  assert.equal(own.body.seriesId, 'archive:serie:superman-fleischer');
  assert.equal(own.body.download.status, 'done');
});

test('Forslag: «Populært», «Kjente klassikere», «Serier» og «Ikke i biblioteket ennå» (bare admin)', async () => {
  cache.clearFreeCache();
  settings.updateSettings({ freeFilmsSources: ['archive'] });
  routesTable = [
    [
      /advancedsearch\.php.*Night\+of\+the\+Living\+Dead/,
      () =>
        json({
          response: {
            docs: [
              { identifier: 'notld', title: 'Night of the Living Dead', year: '1968', collection: ['feature_films'], downloads: 500000, avg_rating: 4.5, num_reviews: 50 },
              { identifier: 'nosferatu', title: 'Nosferatu', year: '1922', collection: ['silent_films'], downloads: 300000 },
              { identifier: 'Detour_1945', title: 'Detour', year: '1945', collection: ['film_noir'], downloads: 10000 },
            ],
          },
        }),
    ],
    [
      /advancedsearch\.php.*collection%3A%28feature_films\+OR/,
      () =>
        json({
          response: {
            docs: [
              { identifier: 'lite', title: 'Lite sett', year: '1950', collection: ['feature_films'], downloads: 50 },
              { identifier: 'mye', title: 'Mye sett', year: '1951', collection: ['feature_films'], downloads: 90000, avg_rating: 4, num_reviews: 5 },
              { identifier: 'ny', title: 'For ny', year: '2001', collection: ['feature_films'], downloads: 999999 },
            ],
          },
        }),
    ],
    [/advancedsearch\.php/, () => json({ response: { docs: [] } })],
  ];
  const r = await req('GET', '/api/free/rows', adminToken);
  assert.equal(r.status, 200);
  const row = (id: string) => r.body.rows.find((x: any) => x.id === id);
  assert.equal(row('populaert').title, 'Populært å laste ned');
  assert.deepEqual(row('populaert').items.map((i: any) => i.sourceId), ['mye', 'lite']);
  assert.deepEqual(row('kjente-klassikere').items.map((i: any) => i.sourceId), ['notld', 'nosferatu', 'Detour_1945']);
  // Detour er lastet ned, Nosferatu (1922) finnes i biblioteket fra før
  const ikke = row('ikke-i-biblioteket').items.map((i: any) => i.sourceId);
  assert.deepEqual(ikke, ['notld', 'mye', 'lite']);
  assert.equal(row('kjente-klassikere').items.find((i: any) => i.sourceId === 'Detour_1945').download.status, 'done');
  assert.ok(row('kjente-klassikere').items.every((i: any) => i.kind === 'film'));
  // vanlige brukere: ingen «Ikke i biblioteket ennå», og raden heter bare «Populært»
  const u = await req('GET', '/api/free/rows', userToken);
  assert.equal(u.body.rows.some((x: any) => x.id === 'ikke-i-biblioteket'), false);
  assert.equal(u.body.rows.find((x: any) => x.id === 'populaert').title, 'Populært');
  settings.updateSettings({ freeFilmsSources: ['archive', 'youtube', 'blender', 'commons'] });
});

test('Oppstart: nedlastinger som var i gang, startes igjen', async () => {
  routesTable = archiveFilm('Kid_1921', 'The Kid', '1921');
  const r = await req('POST', '/api/admin/free/downloads', adminToken, { source: 'archive', id: 'Kid_1921' });
  const id = r.body.downloads[0].id;
  await until(() => rowOf(id)?.status === 'done');
  // Late som serveren stoppet midt i: tilbake til «running», filen borte
  fs.rmSync(path.join(LIB_MOVIES, 'The Kid (1921)'), { recursive: true });
  db.run("UPDATE free_downloads SET status = 'running' WHERE id = ?", id);
  download.resumeFreeDownloads();
  await until(() => rowOf(id)?.status === 'done' && fs.existsSync(path.join(LIB_MOVIES, 'The Kid (1921)', 'The Kid (1921).mp4')));
});
