import {dvdRoutes} from './services/dvd.js';
import { installDistributed } from './services/distributed.js';
import { installServices } from './services/routes.js';
import fs from 'node:fs';
import path from 'node:path';
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import fastifyCompress from '@fastify/compress';
import { config } from './config.js';
import { all, get, run } from './db.js';
import { userFromToken, tokenFromRequest } from './auth.js';
import { HttpError, newId, now } from './util/misc.js';
import { normalizeUrl } from './util/url.js';
import authRoutes from './routes/auth.js';
import libraryRoutes from './routes/library.js';
import playbackRoutes from './routes/playback.js';
import subtitleRoutes from './routes/subtitles.js';
import downloadRoutes from './routes/downloads.js';
import adminRoutes from './routes/admin.js';
import calendarRoutes from './routes/calendar.js';
import passwordlessRoutes, { PASSWORDLESS_PUBLIC } from './routes/passwordless.js';
import cloudRoutes, { CLOUD_PUBLIC } from './routes/cloud.js';
import avatarRoutes, { AVATARS_PUBLIC } from './routes/avatars.js';
import { startCloudSync, cancelAllPairings } from './cloud/pairing.js';
import { startCloudStatus } from './cloud/hendelser.js';
import { stopTunnel } from './cloud/tunnel.js';
import { startReaper } from './playback/hls.js';
import { resumeDownloads } from './downloads.js';
import { scanLibraryTask } from './library/scanner.js';
import { installEngine, engineActive } from './engine/index.js';
import { getSettings, onSettingsChange, updateSettings } from './settings.js';
import { observeRequest } from './localAddress.js';
import adminHooks from './admin/hooks.js';
import adminExtraRoutes from './routes/adminExtra.js';
import { logStream } from './admin/logbuf.js';
import { startAdmin } from './admin/index.js';
import { startLibraryAutomation } from './admin/libraryAuto.js';
import arrRoutes, { ARR_PUBLIC } from './routes/arr.js';
import { ARR_WEBHOOK_PUBLIC } from './arr/webhook.js';
import arrHooks from './arr/index.js';
import profileRoutes from './routes/profiles.js';
import profileHooks from './profiles/hooks.js';
import partyRoutes from './routes/party.js';
import collectionRoutes from './routes/collections.js';
import livetvRoutes, { LIVETV_PUBLIC } from './routes/livetv.js';
import { relays as liveTvRelays } from './livetv/net.js';
import { setWgLogger, stopAllWgTunnels, syncWgTunnels } from './livetv/wgproc.js';
import recordingRoutes from './routes/recordings.js';
import extrasRoutes from './routes/extras.js';
import themeRoutes from './routes/theme.js';
import freeRoutes from './routes/free.js';
import freeHooks from './free/index.js';
import plexRoutes, { PLEX_PUBLIC } from './routes/plex.js';
import { markHomeStale } from './homeCache.js';

const PUBLIC = [/^\/api\/media-plus\/claim$/, /^\/api\/media-plus\/health$/, /^\/api\/media-model-source$/, /^\/api\/media-style$/, /^\/api\/health$/, /^\/api\/system\/info$/, /^\/api\/setup$/, /^\/api\/auth\/login$/, /^\/api\/hls\//, /^\/api\/images\//, /^\/api\/trickplay\//, /^\/api\/engine\/s\//, PASSWORDLESS_PUBLIC, CLOUD_PUBLIC, AVATARS_PUBLIC, ARR_PUBLIC, ARR_WEBHOOK_PUBLIC, LIVETV_PUBLIC, PLEX_PUBLIC];

const app = Fastify({
  logger: { level: process.env.LOG_LEVEL ?? 'info', transport: undefined, stream: logStream }, // logStream: tee into Logger › Serverlogg
  trustProxy: true, // behind Cloudflare Tunnel / reverse proxies
  bodyLimit: 2 * 1024 * 1024,
  disableRequestLogging: true,
  // /%61pi/… skal ikke slippe forbi innloggingen og adminvaktene (de ser på req.url, ruteren dekoder).
  rewriteUrl: (r) => normalizeUrl(r.url ?? '/'),
});

// Komprimering (gzip/brotli) av JSON og webfilene: Hjem, bibliotekene og detaljsidene er store JSON-svar, og over
// mobilnett eller Skjold Cloud gikk de ukomprimert. Bilder og video er allerede komprimert og sendes som de er;
// delvise svar (Range, 206) og «Se sammen»-strømmen (hijack) røres ikke. Brotli med lav kvalitet (rask nok for svar
// som lages på direkten).
await app.register(fastifyCompress, { encodings: ['br', 'gzip'], threshold: 1024 });

// CORS – bearer tokens (no cookies), so a permissive policy is safe and lets clients on other origins work.
app.addHook('onRequest', async (req, reply) => {
  reply.header('Access-Control-Allow-Origin', '*');
  reply.header('Access-Control-Allow-Headers', 'Authorization, Content-Type, Range, X-Skjold-Token');
  reply.header('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  reply.header('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges');
  if (req.method === 'OPTIONS') return reply.code(204).send();
});

// Lokal adresse (casting og Skjold Cloud): lær Unraid-IP-en med port fra Host-headeren (localAddress.ts). Billig –
// lagres bare når adressen endres eller én gang i timen.
app.addHook('onRequest', async (req) => {
  observeRequest((req as unknown as { host?: string }).host ?? req.hostname, req.protocol, req.ip);
});

// API responses are per-user: never let Cloudflare or other proxies cache them unless a route says otherwise.
// Sikkerhetsheadere på alle svar: ingen gjetting av innholdstype, og adresser (med ?token=) lekker ikke til andre nettsteder.
app.addHook('onSend', async (req, reply, payload) => {
  if (req.url.startsWith('/api/') && !reply.hasHeader('Cache-Control')) reply.header('Cache-Control', 'private, no-store');
  if (!reply.hasHeader('X-Content-Type-Options')) reply.header('X-Content-Type-Options', 'nosniff');
  if (!reply.hasHeader('Referrer-Policy')) reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  return payload;
});

// Hjem bufres per bruker (homeCache.ts). Alt som endrer noe gjør den gammel: brukerens egne endringer bare for
// brukeren, en administrators endringer (metadata, bilder, biblioteker) for alle – unntatt fremdrift under avspilling.
app.addHook('onResponse', async (req) => {
  if (req.url.startsWith('/api/dvd/') || req.url.startsWith('/api/media-plus/') || req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS' || !req.user) return;
  const url = req.url.split('?')[0]!;
  if (!url.startsWith('/api/')) return;
  markHomeStale(req.user.isAdmin && !url.startsWith('/api/playback/') ? null : req.user.id);
});

app.decorateRequest('user', null as any);
app.addHook('onRequest', async (req) => {
  const url = req.url.split('?')[0]!;
  if (!url.startsWith('/api/')) return;
  if (PUBLIC.some((r) => r.test(url))) {
    const u = userFromToken(tokenFromRequest(req));
    if (u) req.user = u;
    return;
  }
  const user = userFromToken(tokenFromRequest(req));
  if (!user) throw new HttpError(401, 'Ikke innlogget');
  req.user = user;
});

app.setErrorHandler((err: any, req, reply) => {
  const status = err instanceof HttpError ? err.statusCode : err.statusCode ?? 500;
  if (status >= 500) req.log.error(err);
  reply.code(status).send({ error: err.message ?? 'Serverfeil' });
});

// Medie-motor (Jellyfin) – must come before the routes so its interception hook applies to them
// 0.5: Jellyfin is the default engine (matching, artwork and metadata without any keys). Servers that ran the
// builtin engine without a TMDB key got no matches, so they move to Jellyfin once – libraries and watch state
// are migrated by the engine. An explicit SKJOLD_ENGINE=builtin or a TMDB key keeps the builtin engine.
{
  const marker = 'engineDefault05';
  const decided = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', marker);
  if (!decided) {
    const s = getSettings();
    if (s.engineMode === 'builtin' && !s.tmdbApiKey && process.env.SKJOLD_ENGINE !== 'builtin') {
      updateSettings({ engineMode: 'jellyfin' }, { internal: true });
      app.log.info('Medie-motor: bytter til Jellyfin (ingen TMDB-nøkkel) – bibliotek og visningsstatus flyttes automatisk');
    }
    run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', marker, JSON.stringify(new Date().toISOString()));
  }
}
installServices(app);
installDistributed(app);
await installEngine(app);
// Admin hooks (traffic, sessions/history, settings validation, home rules) – root level, before the route plugins
await app.register(adminHooks);
// Sonarr/Radarr settings validation + queue watcher; kids filter for household profiles (both engine modes)
await app.register(arrHooks);
await app.register(profileHooks);
dvdRoutes(app);
const { installPlus } = await import('./services/plus.js');
installPlus(app);
// Gratis filmer: sjekk av innstillingene (free/index.ts)
await app.register(freeHooks);

await app.register(authRoutes);
await app.register(libraryRoutes);
await app.register(playbackRoutes);
await app.register(subtitleRoutes);
await app.register(downloadRoutes);
await app.register(adminRoutes);
await app.register(calendarRoutes);
await app.register(passwordlessRoutes);
await app.register(cloudRoutes);
await app.register(avatarRoutes);
await app.register(adminExtraRoutes);
await app.register(arrRoutes);
await app.register(profileRoutes);
await app.register(partyRoutes);
await app.register(collectionRoutes);
await app.register(livetvRoutes);
await app.register(recordingRoutes);
await app.register(extrasRoutes);
await app.register(themeRoutes);
await app.register(freeRoutes);
await app.register(plexRoutes);

// Public association for the signed Mac client. No links or redirects to a particular installation.
app.get('/.well-known/apple-app-site-association', async () => ({
  webcredentials: { apps: ['23A28PYU2U.no.kristo.skjold.media.app'] },
}));
app.get('/api/health', async () => ({ ok: true }));

// Web client
if (fs.existsSync(path.join(config.webDir, 'index.html'))) {
  await app.register(fastifyStatic, {
    root: config.webDir,
    wildcard: false,
    index: ['index.html'],
    maxAge: '1h',
    // index.html bufres aldri (ellers peker den på gamle filer etter en oppdatering og gir en grå side);
    // filene i /assets har innholdet i navnet og kan bufres lenge.
    setHeaders: (res, file) => {
      if (file.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache');
      else if (/[\\/]assets[\\/]/.test(file)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    },
  });
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/')) return reply.code(404).send({ error: 'Ikke funnet' });
    // assets with hashes are long-cacheable; everything else is the SPA entry
    let rel: string;
    try {
      rel = decodeURIComponent(req.url.split('?')[0]!);
    } catch {
      rel = '/';
    }
    const file = path.join(config.webDir, rel);
    // Hele mappenavnet må stemme («/app/web» skal ikke slippe gjennom «/app/web-annet» med ../).
    if (file.startsWith(config.webDir.replace(/[\\/]+$/, '') + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) return reply.sendFile(path.relative(config.webDir, file));
    // En fil fra en eldre versjon (fanen var åpen under oppdateringen): 404, ikke webappen – da ser nettleseren
    // feilen og laster inn på nytt, i stedet for å prøve å kjøre HTML som JavaScript (grå side).
    if (/^\/assets\//.test(rel)) return reply.code(404).header('Cache-Control', 'no-store').type('text/plain; charset=utf-8').send('Ikke funnet');
    reply.header('Cache-Control', 'no-cache');
    return reply.sendFile('index.html');
  });
} else {
  app.log.warn(`Webklient ikke funnet i ${config.webDir} – kjør "npm run build" i web/`);
  app.get('/', async (_req, reply) => reply.type('text/html').send('<h1>Skjold</h1><p>Webklienten er ikke bygget. Kjør <code>npm run build</code> i <code>web/</code>.</p>'));
}

// Initial libraries from env, e.g. SKJOLD_LIBRARIES="movies:Filmer:/media/movies;shows:Serier:/media/tv"
if (config.initialLibraries && !get('SELECT id FROM libraries LIMIT 1')) {
  for (const spec of config.initialLibraries.split(';').filter(Boolean)) {
    const [type, name, ...rest] = spec.split(':');
    const p = rest.join(':');
    if ((type === 'movies' || type === 'shows') && name && p && fs.existsSync(p)) {
      run('INSERT INTO libraries (id, name, type, paths, created_at) VALUES (?, ?, ?, ?, ?)', newId(), name, type, JSON.stringify([path.resolve(p)]), now());
      app.log.info(`Opprettet bibliotek ${name} (${p})`);
    }
  }
}

startReaper();
resumeDownloads();
// Builtin scanning only runs with the builtin engine (Jellyfin scans and watches its own libraries).
// Monitoring + periodic scans follow Biblioteker › Innstillinger (admin/libraryAuto.ts; env vars give the defaults).
const libs = () => (engineActive() ? [] : all<{ id: string }>('SELECT id FROM libraries'));
setTimeout(() => libs().forEach((l) => scanLibraryTask(l.id)), 5_000).unref();
startLibraryAutomation((id) => scanLibraryTask(id));
// TMDB key added/changed → match all unmatched films and shows right away (builtin engine)
onSettingsChange((changed) => {
  if (changed.includes('tmdbApiKey') && getSettings().tmdbApiKey && !engineActive()) {
    import('./metadata/matcher.js').then((m) => m.queueMetadataRetry()).catch(() => {});
  }
});

await app.listen({ port: config.port, host: config.host });
// Skjold Cloud: heartbeat (A4) and cloudflared for the Skjold domain
startCloudSync(app.log);
// Skjold Cloud: hjerteslag hvert 2. minutt (statussiden) og varsler (cloud/hendelser.ts).
startCloudStatus();
startAdmin();
// Direkte-TV: innebygde VPN-utganger (WireGuard-filen fra Proton i web) kjører wireproxy
setWgLogger(app.log);
syncWgTunnels(liveTvRelays());
app.log.info(`Skjold ${config.version} kjører på http://${config.host}:${config.port} (data: ${config.dataDir})`);

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, async () => {
    cancelAllPairings();
    stopTunnel();
    stopAllWgTunnels();
    await app.close();
    process.exit(0);
  });
}
