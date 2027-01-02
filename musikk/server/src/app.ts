import { parseList, readList, reconcile } from './listeimport.js';
import { musicPaths } from './musicPaths.js';
import { setupRoutes } from './musikkOppsett.js';
import { SkjoldGodkjenn, GodkjennFeil, GODKJENN_SCOPE, type SkjoldTokens } from './godkjenn.js';
import type { ClusterStatus } from './cluster/agent.js';
import { statusside, vilHaHtml } from './statusside.js';
import { spawn } from 'node:child_process';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { GenreIndex } from './genres.js';
import { defaultRunner, videoIdOf, YouTubeAudio, type ResolvedAudio, type Runner } from './youtube.js';
import { YtArbeider, type YtOppslag } from './ytArbeider.js';
import { PodcastVideo } from './podvideo.js';
import { isNrk, nrkAudio, searchNrk } from './nrk.js';
import { Shares, sharePage, type ShareItem } from './share.js';
import { Predictor } from './predict.js';
import { Anbefaler, artistNokkel, mainArtist, radioNiva, radioNivaFra, sangNokkel, sjangerNokkel, type Forslag, type Kandidat } from './anbefal/index.js';
import { spreArtister } from './spreArtister.js';
import { egenTekst, LyricsScanner, LyricsService, type LyricsQuery } from './lyrics.js';
import { Bildeko, Bildelager, delOppslag } from './bildelager.js';
import type { Artist, ArtistWithAlbums, Lyrics } from './types.js';
import { podcastRecap } from './podcastRecap.js';
import { getFeed, searchPodcasts, topPodcasts, type PodcastFeed } from './podcasts.js';
import { AdFinder, decode, decodeViaFil } from './adskip.js';
import { PlaylistSync } from './playlistSync.js';
import { Lyrion, discoverSkjold, listOutputs, samleSkjold, skjoldFraSpillere, type Avspiller, type LyrionPlayer, type Output, type SkjoldInfo, type SkjoldKilde } from './outputs.js';
import { DLNA_PREFIKS, DlnaUtganger, dlnaFlagg, velgFormat, type DlnaKilde, type DlnaSpiller, type KoElement } from './dlna.js';
import { FinnerKlient, fraEnheter, nettFra, nettsok, type Funn } from './spillerSok.js';
import type { SsdpSocket } from './ssdp.js';
import { SkyEnheter, SKY_PREFIKS, type Vei } from './skyEnheter.js';
import { bekreftLyrion, finnAlleLyrion, IKKE_FUNNET, samleLyrion, type FinnLyrionDeps, type FunnetLyrion } from './lyrionFinn.js';
import { oppdatererKlient, OppdatererFeil, tilAppStatus } from './oppdaterer.js';
import { PodmeClient, PodmeError, isPodme, podmeEpisodeId, podmeShowId } from './podme.js';
import { Books } from './books/library.js';
import { registerBooks } from './books/routes.js';
import { registerRadio } from './radio.js';
import { RadioOpptak, registerRadioOpptak } from './radioopptak.js';
import { PodkastLagring, registerPodkastLagring } from './podkastlagring.js';
import { lagTryggFetch, sjekkOffentligAdresse, tillatLokaleFraMiljø } from './nettvern.js';
import type { Remux } from './podmeHls.js';
import type { StromApner } from './mediefiler.js';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import { INSTANS, INSTANS_STI, adresseFra, rettInn, sjekkSelv, svarerSelv } from './egenAdresse.js';
import { alleKandidater, erLokalAdresse, kildeTekst, prøvdTekst, testLyd, velgLydBase, type Kandidater, type LydBase, type LydKilde, type Prøvd, type Svarer } from './lydadresse.js';
import { hostname, networkInterfaces } from 'node:os';
import { HoppVakt, lydFeilmelding, type LydFeil, type LydHendelse } from './hoppVakt.js';
import { stereoSek, vokalfilter } from './karaoke.js';
import { ffmpegMotor, LYRION_UA, lyrionKanSpole, MAKS_SEK, pcmSvar, type PcmMotor } from './lyrionSpoling.js';
import { lanUrls } from './skjoldCloud.js';
import { Readable } from 'node:stream';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, createReadStream, statSync } from 'node:fs';
import { access, readFile, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { AppConfig } from './config.js';
import { initAliases } from './aliases.js';
import { podmeFil } from './podmeHls.js';
import { importPodmeProgress, pushPendingPodme, pushPodmeProgress } from './podmeSync.js';
import { Db, gyldigAar } from './db.js';
import { Innloggingssperre, LoginLimiter, hashPassword, safeEqual, sperretMelding, utenTokens, normaliserAdresse, hashRecovery, newRecoveryCodes, newTotpSecret, passwordProblem, readToken, signToken, signLydToken, LYD_STIER, tokenGrunn, totpUri, validUsername, verifyPassword, verifyTotp } from './auth.js';
import QRCode from 'qrcode';
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse, type AuthenticationResponseJSON, type RegistrationResponseJSON } from '@simplewebauthn/server';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import type { Role, UserRow } from './db.js';
import { Library, normalize } from './library.js';
import { lagAppvelger } from './appvelger.js';
import { APP_REDIRECT, SkjoldCloud, type Schedule, type SpawnLike } from './skjoldCloud.js';
import { LogoutFeil, diskHelse, sidHash, type Oppdaterer } from './cloudTjeneste.js';
import { fraHeader, lagSjekker } from './tjenestetoken.js';
import { downloadAndroid, latestAndroid } from './androidApp.js';
import { defaultRecognizer, type Recognizer } from './recognize.js';
import { fyllInnAar } from './musikkalder.js';
import {
  byggLyttekart, endreSted, lagreStedForAvspilling, lagSted, lyttekartPa, settLyttekart, slettSted, slettStedshistorikk, steder as mineSteder,
  type StedSignal,
} from './lyttekart.js';
import { tidspunkt, vaerTekst, velgForStemning, velgStemninger, type Stemning } from './stemning.js';
import { tolkPosisjon, VaerKilde } from './vaer.js';
import { buildRecap, mostPlayedAlbums, mostPlayedTracks, recentlyPlayedAlbums, topArtists } from './recap.js';
import { CHARTS, getChart, type Chart } from './charts.js';
import { YubalClient, spillelisteUrl, type YubalJob } from './yubal.js';
import { finnIBiblioteket, YubalOppslag, type YubalBibliotek } from './yubalBibliotek.js';
import { mappeAdvarsel, YubalSkanning } from './yubalSkann.js';
import { artistDiscography, artistRelated, searchYouTubeMusic, searchYouTubePlaylists, youTubePlaylist, type Discography, type RemoteItem, type RemotePlaylist, ytMusicLink } from './ytmusic.js';
import { HttpError, splitId, type SourceConfig, type SearchResult, type SourceKind, type Track, type Album, type UpstreamRequest } from './types.js';

type DiscItem = RemoteItem & { have: boolean; localId?: string; track?: Track; requested?: boolean };
type ArtistView = Discography['artist'] & { localId?: string; albums: DiscItem[]; singles: DiscItem[]; songs: DiscItem[] };
import { NavidromeSource } from './sources/navidrome.js';

/** Vent på p, men gi opp etter ms og bruk reserven (en treg del skal ikke stoppe hele siden). */
function soft<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([p.catch(() => fallback), new Promise<T>((res) => setTimeout(() => res(fallback), ms))]);
}

export const VERSION = '0.2.0';

declare module 'fastify' {
  interface FastifyRequest {
    user?: UserRow;
    /** Økten ble startet med «Logg inn med Skjold», og brukeren er fortsatt koblet til Skjold. */
    skjoldSession?: boolean;
    /** Hash av sid fra Skjold Cloud i Skjold-økter (felles utlogging). */
    skjoldSid?: string;
  }
}

export interface AppDeps {
  config: AppConfig;
  db?: Db;
  /** Dekoding av podkastlyd for reklamesøket (byttes ut i tester). */
  adDecode?: (url: string) => Promise<Float32Array>;
  /** Byttes ut i tester så vi ikke snakker med ekte YouTube. */
  ytSearch?: typeof searchYouTubeMusic;
  /** Gjenkjenning av sang fra opptak (byttes ut i tester). */
  recognize?: Recognizer;
  ytPlaylists?: typeof searchYouTubePlaylists;
  ytPlaylist?: typeof youTubePlaylist;
  ytArtist?: typeof artistDiscography;
  getChart?: typeof getChart;
  /** Byttes ut i tester så vi ikke snakker med LRCLIB. */
  fetchLyrics?: (q: LyricsQuery) => Promise<Lyrics | null>;
  /** Byttes ut i tester så vi ikke snakker med Apple og ekte RSS-feeder. */
  podcastFetch?: typeof fetch;
  /** Byttes ut i tester (Lyrion og Skjold-enhetene). */
  outputsFetch?: typeof fetch;
  /** Skjold-enhetene fra Skjold Cloud (skyEnheter.ts). intervallMs 0: ingen henting i bakgrunnen. */
  skyEnheter?: { fetch?: typeof fetch; intervallMs?: number; lokalMs?: number };
  /**
   * Lyrion-lyd (byttes ut i tester): `svarer` sjekker om serveren svarer på en adresse (standard: spør seg selv),
   * `vaktMs` hvor ofte hoppvakten leser spillerens status, `testMs` hvor lenge «Test avspilling» venter.
   */
  lyd?: {
    svarer?: Svarer; vaktMs?: number; testMs?: number;
    /** Hvor lenge Lyrion får prøve alle adressene (standard 8 s + 5 s per adresse, maks 40 s). */
    provMs?: number;
    /** Docker: containernavnene og containerens IP-er (standard: lest fra maskinen). null = ikke Docker. */
    docker?: { navn: string[]; ip: string[] } | null;
    /** Serverens LAN-adresser (standard: lanUrls). */
    lan?: string[];
  };
  /** Flere kilder til Skjold-enheter (f.eks. Skjold Cloud). Slås sammen med skjoldHosts og Lyrion-spillerne. */
  skjoldKilder?: SkjoldKilde[];
  /** Finn Lyrion selv når lmsUrl er tom (byttes ut i tester: falsk UDP og gateway). false = aldri. */
  lyrionFinn?: FinnLyrionDeps | false;
  /**
   * DLNA-spillerne (dlna.ts). Uten: bare de som er lagt til for hånd, ingen SSDP og ingen søk i bakgrunnen (tester).
   * index.ts slår på SSDP.
   */
  dlna?: { ssdp?: false | { grensesnitt?: string; ms?: number; lagSocket?: () => SsdpSocket; lytt?: boolean }; pollMs?: number; intervallMs?: number; fetch?: typeof fetch };
  /**
   * «Søk etter spillere» (spillerSok.ts): Skjold-finner, Skjold-enhetene og nettsøket. Uten: av (tester).
   * `apen` og `nett` byttes ut i tester; `vedStart` (standard på) søker 20 s etter oppstart.
   */
  spillerSok?: { nettsok?: boolean; fetch?: typeof fetch; finnerUrl?: string; gateway?: () => string | null; apen?: (host: string, port: number) => Promise<boolean>; nett?: string[]; vedStart?: boolean };
  /** Byttes ut i tester (Podme-innlogging og API). */
  podmeFetch?: typeof fetch;
  /** Byttes ut i tester: artistinfo fra YouTube Music. */
  artistRelated?: typeof artistRelated;
  /** Byttes ut i tester: kjører yt-dlp. */
  ytdlp?: Runner;
  /** Byttes ut i tester: yt-dlp som ligger klar i minnet. */
  ytOppslag?: YtOppslag;
  /** Hent sangtekster til nye sanger automatisk hver natt (av i tester). */
  lyricsSchedule?: boolean;
  /** Reserve-servere: denne serveren er leder i en klynge. */
  cluster?: { status(): Promise<ClusterStatus>; setPreferred(node: string): void };
  /** Byttes ut i tester: Skjold Cloud, cloudflared og tidtakeren for nye forsøk. */
  cloud?: { fetch?: typeof fetch; spawn?: SpawnLike; schedule?: Schedule; localUrls?: string[]; env?: NodeJS.ProcessEnv };
  /** Byttes ut i tester: Skjold Oppdaterer. */
  oppdatererFetch?: typeof fetch;
  /** Byttes ut i tester: GitHub (Android-appens oppdateringer). */
  githubFetch?: typeof fetch;
  /** Byttes ut i tester: Audiobookshelf. */
  booksFetch?: typeof fetch;
  /** Kjører vi i Docker? (Standard: finnes /.dockerenv.) */
  iDocker?: boolean;
  /** Byttes ut i tester: Radio Browser og spillelister. */
  radioFetch?: typeof fetch;
  /** Byttes ut i tester: radiostrømmene (ICY). */
  radioApne?: StromApner;
  /** Byttes ut i tester: ffmpeg som setter sammen HLS til én fil. */
  remux?: Remux;
  /** Byttes ut i tester: ffmpeg/ffprobe som lager WAV Lyrion kan spole i (lyrionSpoling.ts). */
  lyrionPcm?: PcmMotor;
  /** Byttes ut i tester: værvarselet fra MET (api.met.no). */
  vaerFetch?: typeof fetch;
}

const KINDS: SourceKind[] = ['navidrome', 'jellyfin', 'plex'];

export async function buildApp(deps: AppDeps): Promise<{ app: FastifyInstance; db: Db; library: Library; cloud: SkjoldCloud }> {
  const config: AppConfig = { ...deps.config, adminUser: deps.config.adminUser || 'admin' };
  initAliases(config.dataDir);
  const db = deps.db ?? new Db(config.dataDir);
  const library = new Library(db);
  const paths = musicPaths(db.sql);
  const secret = db.secret();
  const limiter = new LoginLimiter();
  let dummyHash: string | null = null;
  ensureAdmin(db, config);
  const ytSearch = deps.ytSearch ?? searchYouTubeMusic;
  const ytPlaylists = deps.ytPlaylists ?? searchYouTubePlaylists;
  const ytPlaylistGet = deps.ytPlaylist ?? youTubePlaylist;
  const ytArtist = deps.ytArtist ?? artistDiscography;
  const chartOf = deps.getChart ?? getChart;
  const lyricsService = new LyricsService(db, library, deps.fetchLyrics);
  const genres = new GenreIndex(library);
  const lyricsScanner = new LyricsScanner(db, library, lyricsService, deps.fetchLyrics ? 0 : 350);
  const lyricsAuto = () => db.getSetting('lyricsAutoScan') !== 'false';
  if (deps.lyricsSchedule) {
    // Første runde 10 minutter etter oppstart, så hver 24. time. Bare nye sanger slås opp (resten er lagret).
    const tick = () => { if (lyricsAuto() && library.enabled().length) lyricsScanner.start(); };
    setTimeout(tick, 10 * 60_000).unref();
    setInterval(tick, 24 * 3600_000).unref();
  }

  // Lyd og bilder har tokenet i adressen (?t=). Forespørselsloggen skal aldri inneholde det.
  const app = Fastify({
    logger: {
      level: process.env.KLANG_LOG_LEVEL ?? 'info',
      serializers: { req: (r) => ({ method: r.method, url: utenTokens(r.url), hostname: r.hostname, remoteAddress: r.ip }) },
    },
    trustProxy: true,
    // /%61pi/… skal ikke slippe forbi innloggingen (isPublic ser på req.url, ruteren dekoder).
    rewriteUrl: (r) => normaliserAdresse(r.url ?? '/'),
  });
  const sperre = new Innloggingssperre({ hva: 'Musikk', logg: (m) => app.log.warn(m) });
  await app.register(cors, { origin: true });

  // Skjold Cloud: automatisk kobling, tunnel og «Logg inn med Skjold». Startes av index.ts etter listen().
  // Oppdatereren settes lenger ned (under «oppdatering av serveren»).
  let cloudOppdaterer: () => Oppdaterer | null = () => null;
  const cloud: SkjoldCloud = new SkjoldCloud({
    // Hjerteslaget: diskplass for mappene våre. Over 90 % gir et varsel til eieren (høyst ett i døgnet per disk).
    helse: () => {
      const disk = diskHelse([{ navn: 'data', sti: config.dataDir }, { navn: 'lydbøker', sti: config.audiobookDir }, { navn: 'e-bøker', sti: config.ebookDir }]);
      for (const d of disk) {
        const andel = d.brukt / d.total;
        if (andel > 0.9) void cloud.varsle({ nøkkel: `disk:${d.navn}`, nivå: andel > 0.97 ? 'kritisk' : 'advarsel', pause: 24 * 3600_000, tittel: 'Disken er nesten full', tekst: `Skjold Musikk: ${d.navn} er ${Math.round(andel * 100)} % full.` });
      }
      return { disk };
    },
    oppdaterer: () => cloudOppdaterer(),
    db, version: VERSION, port: config.port || 4747, envKey: config.cloudKey, cloudUrl: config.cloudUrl, remote: config.cloudRemote,
    publicUrl: config.publicUrl, fetch: deps.cloud?.fetch, spawn: deps.cloud?.spawn, schedule: deps.cloud?.schedule,
    localUrls: deps.cloud?.localUrls ?? (config.localUrls?.length ? config.localUrls : undefined), env: deps.cloud?.env, idFile: join(config.dataDir, 'skjold-cloud-id.json'),
    log: { info: (m) => app.log.info(m), warn: (m) => app.log.warn(m), error: (m) => app.log.error(m) },
  });
  app.addHook('onClose', async () => cloud.stop());
  // Varsel til eieren når en musikkilde (Navidrome, Jellyfin, Plex) ikke har svart på to sjekker på rad (10 min),
  // og når den svarer igjen. Bare når serveren er koblet til Skjold Cloud.
  const kildeFeil = new Map<string, number>();
  const sjekkKilder = async () => {
    if (!cloud.paired()) return;
    for (const src of library.enabled()) {
      const { id, name, kind } = src.config;
      const ok = await Promise.race([src.ping().then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), 10_000).unref())]).catch(() => false);
      const før = kildeFeil.get(id) ?? 0;
      if (ok) {
        kildeFeil.delete(id);
        if (før >= 2) {
          cloud.varsler.glem(`kilde:${id}`);
          void cloud.varsle({ nøkkel: `kilde-ok:${id}`, nivå: 'info', pause: 3600_000, tittel: 'Musikkilden svarer igjen', tekst: `${name} (${kind}) svarer igjen i Skjold Musikk.` });
        }
        continue;
      }
      kildeFeil.set(id, før + 1);
      if (før + 1 === 2) void cloud.varsle({ nøkkel: `kilde:${id}`, nivå: 'advarsel', tittel: 'Musikkilden svarer ikke', tekst: `${name} (${kind}) har ikke svart på 10 minutter. Musikken derfra kan ikke spilles.` });
    }
  };
  if (deps.lyricsSchedule) setInterval(() => void sjekkKilder().catch(() => undefined), 5 * 60_000).unref();
  /** Adressen serveren nås på utenfra: KLANG_PUBLIC_URL, ellers Skjold-adressen fra Skjold Cloud. */
  const publicUrl = () => cloud.publicUrl();

  app.setErrorHandler((err: Error & { statusCode?: number; validation?: unknown }, req, reply) => {
    const status = err instanceof HttpError ? err.statusCode : err.statusCode ?? 500;
    if (lydForespørsler.has(req) && !lydGrunner.has(req)) lydGrunner.set(req, err.message);
    if (status >= 500) req.log.error(err);
    // En nettleser som åpner en side (f.eks. en delt lenke under /s/) mens kilden er nede, får statussiden i stedet for rå JSON.
    if ((status === 502 || status === 503 || status === 504) && vilHaHtml(req.raw)) {
      return reply.status(status).header('retry-after', '15').header('cache-control', 'no-store').type('text/html; charset=utf-8').send(statusside({ tjeneste: 'musikk', variant: 'nede', tekst: 'Skjold Musikk får ikke kontakt med musikkilden akkurat nå. Vi prøver igjen automatisk.' }));
    }
    reply.status(status).send({ error: err.message || 'Noe gikk galt' });
  });

  // Sikkerhetsheadere på alle svar: ingen gjetting av innholdstype, og adresser (med ?t=) lekker ikke til andre nettsteder.
  app.addHook('onSend', async (_req, reply, payload) => {
    if (!reply.hasHeader('x-content-type-options')) reply.header('x-content-type-options', 'nosniff');
    if (!reply.hasHeader('referrer-policy')) reply.header('referrer-policy', 'strict-origin-when-cross-origin');
    return payload;
  });

  // ---------- innlogging ----------
  const isPublic = (url: string) => url.startsWith('/api/skjold/') || url.startsWith('/s/') || url.startsWith('/api/video/p/') || url.startsWith('/api/health') || url.startsWith('/api/auth/login') || url.startsWith('/api/auth/public/') || url.startsWith('/api/auth/skjold/') || url.startsWith('/api/books/reader/') || !url.startsWith('/api/');
  app.addHook('onRequest', async (req) => {
    if (isPublic(req.url)) return;
    const header = req.headers.authorization;
    // ?t= er for <audio>/<img> og Lyrion, som ikke kan sette headere: bare for GET og HEAD.
    const lese = req.method === 'GET' || req.method === 'HEAD';
    const token = header?.startsWith('Bearer ') ? header.slice(7) : lese ? (req.query as Record<string, string>)?.t : undefined;
    const payload = readToken(secret, token);
    const user = payload ? db.getUser(payload.uid) : undefined;
    // Lyd (Lyrion henter sangene): husk hvorfor en forespørsel ble avvist, så loggen og appen kan si det.
    if (lese && LYD_STIER.test(req.url)) {
      lydForespørsler.add(req);
      if (!payload) lydGrunner.set(req, tokenGrunn(secret, token) ?? 'ugyldig token');
      else if (!user) lydGrunner.set(req, 'brukeren finnes ikke på denne serveren');
      else if (user.token_version !== payload.tv) lydGrunner.set(req, 'passordet eller rollen er endret siden adressen ble laget');
    }
    if (!payload || !user || user.token_version !== payload.tv) throw new HttpError(401, 'Ikke logget inn');
    // Lydtokenet (adressene Lyrion får) gir bare lyd, aldri resten av kontoen.
    // DLNA-spillerne henter også omslaget (albumArtURI) med lydtokenet.
    if (payload.sc === 'lyd' && !(lese && (LYD_STIER.test(req.url) || /^\/api\/cover\/[^/?]+(\?|$)/.test(req.url)))) throw new HttpError(401, 'Ikke logget inn');
    if (payload.sc !== undefined && payload.sc !== 'lyd') throw new HttpError(401, 'Ikke logget inn');
    // Felles utlogging fra Skjold Cloud: Skjold-økten (sid) eller alle Skjold-øktene til kontoen er avsluttet.
    if (payload.sk === 1 && user.skjold_sub && !cloud.utlogginger.gyldig(payload, user.skjold_sub)) throw new HttpError(401, 'Du er logget ut fra Skjold. Logg inn på nytt.');
    req.user = user;
    req.skjoldSession = payload.sk === 1 && Boolean(user.skjold_sub);
    req.skjoldSid = req.skjoldSession ? payload.ss : undefined;
  });

  const me = (req: FastifyRequest): UserRow => req.user!;

  // ---------- lydforespørsler fra Lyrion: logg og husk de siste (uten tokenet) ----------
  const lydForespørsler = new WeakSet<FastifyRequest>();
  const lydGrunner = new WeakMap<FastifyRequest, string>();
  const lydLogg: LydHendelse[] = [];
  app.addHook('onResponse', async (req, reply) => {
    if (!lydForespørsler.has(req)) return;
    const status = reply.statusCode;
    const h: LydHendelse = {
      at: Date.now(), uid: req.user?.id, sti: utenTokens(req.url), status, grunn: lydGrunner.get(req),
      ip: req.ip, ua: String(req.headers['user-agent'] ?? '').slice(0, 120),
    };
    lydLogg.push(h);
    if (lydLogg.length > 200) lydLogg.splice(0, lydLogg.length - 200);
    const via = req.headers['x-skjold-via'] ? ` via reserven ${String(req.headers['x-skjold-via'])}` : '';
    if (status >= 400) {
      req.log.warn(`lyd avvist (${status}): ${h.sti} fra ${h.ip}${via} (${h.ua || 'ukjent program'})${h.grunn ? `: ${h.grunn}` : ''}`);
    } else {
      req.log.debug(`lyd hentet (${status}): ${h.sti} fra ${h.ip}${via} (${h.ua || 'ukjent program'})`);
    }
  });
  /** Biblioteket slik brukeren som spør ser det (bare kildene brukeren har tilgang til). */
  const lib = (req: FastifyRequest): Library => library.forUser(me(req).id);
  const requireAdmin = (req: FastifyRequest) => {
    if (me(req).role !== 'admin') throw new HttpError(403, 'Bare admin kan gjøre dette');
  };
  /** Tidspunktet (ms) et eget profilbilde ble lastet opp. Står i versjonen: `<ext>.<tid i base36>`. */
  const localAvatarAt = (u: UserRow) => (u.avatar ? parseInt(u.avatar.split('.')[1] ?? '', 36) || 0 : 0);
  /** Bildet fra Skjold vises, med mindre brukeren har lastet opp et eget bilde etter at Skjold-bildet sist ble endret. */
  const skjoldPictureWins = (u: UserRow) => Boolean(u.skjold_sub && u.skjold_picture && (!u.avatar || localAvatarAt(u) < u.skjold_picture_at));
  /**
   * Brukeren slik appen ser den. `session` er med bare for brukeren selv (innlogging og /api/me):
   * da er `ring` true bare når økten er startet med «Logg inn med Skjold». I lister er `ring` lik `skjold`.
   */
  const publicUser = (u: UserRow, session?: boolean) => {
    const skjold = Boolean(u.skjold_sub);
    const fromSkjold = skjoldPictureWins(u);
    return {
      id: u.id, username: u.username, displayName: u.display_name, role: u.role, createdAt: u.created_at,
      email: u.email ?? null,
      twoFactor: Boolean(u.totp_secret),
      // Versjonen av profilbildet. /api/users/<id>/avatar gir bildet (eller sender videre til Skjold-bildet).
      avatar: fromSkjold ? `s${createHash('sha1').update(u.skjold_picture!).digest('hex').slice(0, 12)}` : u.avatar ? u.avatar.split('.')[1] ?? '1' : null,
      /** Profilbildet fra Skjold (offentlig adresse), når det er det som vises. */
      picture: fromSkjold ? u.skjold_picture : null,
      skjold,
      ...(session === undefined ? { ring: skjold } : { skjold_session: skjold && session, ring: skjold && session }),
    };
  };
  const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim()) && e.length <= 200;
  const self = (req: FastifyRequest, u?: UserRow) => publicUser(u ?? db.getUser(me(req).id)!, Boolean(req.skjoldSession));
  /** Nytt token for brukeren selv. En Skjold-økt forblir en Skjold-økt. */
  const resign = (req: FastifyRequest, u: UserRow) => signToken(secret, u.id, u.token_version, undefined, Date.now(), Boolean(req.skjoldSession), req.skjoldSid);

  /** Sjekker en tofaktorkode (6 siffer fra appen) eller en engangs reservekode. */
  const secondFactorOk = (u: UserRow, code: string): boolean => {
    if (!u.totp_secret) return true;
    const step = verifyTotp(u.totp_secret, code, u.totp_last);
    if (step !== null) { db.setTotp(u.id, { last: step }); return true; }
    const hashes = JSON.parse(u.totp_recovery ?? '[]') as string[];
    const h = hashRecovery(code);
    if (code.replace(/\W/g, '').length >= 8 && hashes.includes(h)) {
      db.setTotp(u.id, { recovery: hashes.filter((x) => x !== h) });
      return true;
    }
    return false;
  };

  app.get('/api/health', async () => ({ ok: true, name: 'Skjold Klang Server', version: VERSION, build: config.build ?? null }));

  // Varsler til eieren i Skjold Cloud om innlogging (ingenting skjer uten kobling).
  /** Innloggingssperren slo inn: noen gjetter passord. Høyst ett varsel per brukernavn hver 6. time. */
  const varsleSperre = (login: string, ip: string) => void cloud.varsle({
    nøkkel: `sperre:${login.toLowerCase()}`, nivå: 'advarsel', tittel: 'Mange feil passord i Skjold Musikk',
    tekst: `Noen prøver å logge inn som «${login.slice(0, 60)}» (fra ${ip}). Innloggingen er sperret en stund.`,
  });
  /**
   * En administrator logget inn fra en enhet vi ikke har sett før (enhetsnavn + IP). Første innlogging for en bruker
   * gir ikke varsel. Høyst ett varsel per bruker i timen.
   */
  const nyEnhet = (u: UserRow, device: string | undefined, ip: string) => {
    if (u.role !== 'admin' || !cloud.paired()) return;
    let kjente: string[] = [];
    try { kjente = JSON.parse(db.getSetting('skjoldCloud.kjenteEnheter') || '[]'); } catch { /* tom */ }
    const h = createHash('sha256').update(`${u.id}|${device ?? ''}|${ip}`).digest('base64url').slice(0, 16);
    const forBruker = `${u.id}:`;
    if (kjente.includes(forBruker + h)) return;
    const først = !kjente.some((k) => k.startsWith(forBruker));
    db.setSetting('skjoldCloud.kjenteEnheter', JSON.stringify([...kjente, forBruker + h].slice(-300)));
    if (først) return;
    void cloud.varsle({
      nøkkel: `enhet:${u.id}`, nivå: 'info', pause: 3600_000, tittel: 'Ny innlogging som administrator',
      tekst: `${u.display_name || u.username} logget inn i Skjold Musikk fra en ny enhet (${(device || 'ukjent enhet').slice(0, 40)}, ${ip}).`,
    });
  };

  app.post('/api/auth/login', async (req) => {
    const body = (req.body ?? {}) as { username?: string; password?: string; device?: string; code?: string };
    // Uten brukernavn logges man inn som admin (slik det var før det fantes flere brukere).
    const login = String(body.username ?? '').trim() || config.adminUser;
    const vent = sperre.vent(req.ip, login);
    if (vent > 0) throw new HttpError(429, sperretMelding(vent));
    const user = db.getUserByName(login);
    // Sjekk mot en hash også når brukeren ikke finnes, så svartiden ikke røper hvilke brukernavn som finnes.
    const ok = verifyPassword(user?.password_hash ?? (dummyHash ??= hashPassword(randomBytes(12).toString('hex'))), String(body.password ?? ''));
    if (!user || !ok) {
      if (sperre.feilet(req.ip, login) > 0) varsleSperre(login, req.ip);
      throw new HttpError(401, 'Feil brukernavn eller passord');
    }
    if (user.totp_secret) {
      const code = String(body.code ?? '').trim();
      // Riktig passord, men koden mangler: appen spør etter den og sender alt på nytt.
      if (!code) return { twoFactor: true };
      if (!secondFactorOk(user, code)) {
        if (sperre.feilet(req.ip, login) > 0) varsleSperre(login, req.ip);
        throw new HttpError(401, 'Feil kode. Prøv den som står i appen nå.');
      }
    }
    sperre.lyktes(req.ip, login);
    nyEnhet(user, body.device, req.ip);
    return { token: signToken(secret, user.id, user.token_version, body.device), user: publicUser(user, false), version: VERSION };
  });

  // Enheten beholder nøkkelen. Nettleseren åpner vanlig Musikk-innlogging med bare forespørselens ID.
  const enhetsgrense = new LoginLimiter();
  const enheter = new Map<string, { key: string; kode: string; ut: number; feil: number; token?: string }>();
  app.post('/api/auth/public/enhet', async (req, reply) => {
    reply.header('Cache-Control', 'no-store');
    for (const [id, x] of enheter) if (x.ut <= Date.now()) enheter.delete(id);
    const b = (req.body ?? {}) as { id?: string; key?: string };
    if (b.id !== undefined) {
      const x = enheter.get(b.id);
      if (!x || !safeEqual(x.key, b.key ?? '')) throw new HttpError(410, 'Start innloggingen på nytt.');
      if (!x.token) return { status: 'pending' };
      enheter.delete(b.id);
      return { status: 'approved', token: x.token };
    }
    if (enheter.size >= 200 || !enhetsgrense.allow(req.ip)) throw new HttpError(429, 'Prøv igjen om litt.');
    const id = randomBytes(18).toString('base64url'), key = randomBytes(32).toString('base64url');
    const kode = String(randomInt(100000, 1000000));
    enheter.set(id, { key, kode, ut: Date.now() + 300_000, feil: 0 });
    return { id, key, kode };
  });
  app.post('/api/auth/enhet/godkjenn', async (req) => {
    const b = (req.body ?? {}) as { id?: string; kode?: string };
    const id = b.id ?? '', x = enheter.get(id);
    if (!x || x.token || x.ut <= Date.now()) throw new HttpError(410, 'Start innloggingen på nytt fra enheten.');
    if (typeof b.kode !== 'string' || !safeEqual(x.kode, b.kode)) {
      if (++x.feil >= 5) enheter.delete(id);
      throw new HttpError(400, 'Feil kode. Se koden på enheten.');
    }
    const u = me(req);
    nyEnhet(u, 'Skjold-enhet', req.ip);
    x.token = signToken(secret, u.id, u.token_version, 'Skjold-enhet', Date.now(), req.skjoldSession, req.skjoldSid);
    return { ok: true };
  });

  // ---------- innlogging med QR-kode (nettleseren viser koden, mobilappen godkjenner) ----------
  const qrLogins = new Map<string, { k: string; at: number; status: 'pending' | 'approved'; token?: string; user?: ReturnType<typeof publicUser> }>();
  const sweepQr = () => { for (const [id, x] of qrLogins) if (Date.now() - x.at > 5 * 60_000) qrLogins.delete(id); };
  app.post('/api/auth/public/qr', async (req) => {
    sweepQr();
    if (qrLogins.size > 200) throw new HttpError(429, 'For mange innloggingsforsøk. Prøv igjen om litt.');
    const id = randomBytes(9).toString('base64url');
    const k = randomBytes(18).toString('base64url');
    qrLogins.set(id, { k, at: Date.now(), status: 'pending' });
    const origin = String(req.headers.origin ?? `${req.protocol}://${req.headers.host}`);
    const link = `skjoldklang://qr-login?${new URLSearchParams({ server: origin, id, k })}`;
    const svg = await QRCode.toString(link, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } });
    return { id, k, svg, expiresInSec: 300 };
  });
  app.get('/api/auth/public/qr/:id', async (req) => {
    const x = qrLogins.get((req.params as { id: string }).id);
    if (!x || !safeEqual(x.k, String((req.query as Record<string, string>).k ?? '')) || Date.now() - x.at > 5 * 60_000) return { status: 'expired' };
    if (x.status !== 'approved') return { status: 'pending' };
    qrLogins.delete((req.params as { id: string }).id);
    return { status: 'approved', token: x.token, user: x.user, version: VERSION };
  });
  app.post('/api/auth/qr/:id/approve', async (req) => {
    const x = qrLogins.get((req.params as { id: string }).id);
    const b = (req.body ?? {}) as { k?: string };
    if (!x || !safeEqual(x.k, String(b.k ?? '')) || Date.now() - x.at > 5 * 60_000) throw new HttpError(410, 'QR-koden er utløpt. Last inn innloggingssiden på nytt.');
    const u = me(req);
    x.status = 'approved';
    x.token = signToken(secret, u.id, u.token_version, 'web');
    x.user = publicUser(u, false);
    return { ok: true };
  });

  // ---------- passkeys (Face ID / Touch ID / passordbehandler i nettleseren) ----------
  // Domenet og opprinnelsen tas fra nettleseren som spør (passkeys krever https, eller localhost).
  const rpOf = (req: FastifyRequest) => {
    const origin = String(req.headers.origin ?? '');
    let host = '';
    try { host = new URL(origin).hostname; } catch { host = ''; }
    if (!host) throw new HttpError(400, 'Passkeys virker bare i nettleseren');
    if (!origin.startsWith('https://') && host !== 'localhost') throw new HttpError(400, 'Passkeys krever https (f.eks. musikk.example.org)');
    return { rpID: host, origin };
  };
  const passkeyChallenges = new Map<string, { challenge: string; at: number; uid?: number }>();
  const takeChallenge = (key: string) => {
    const c = passkeyChallenges.get(key);
    passkeyChallenges.delete(key);
    return c && Date.now() - c.at < 5 * 60_000 ? c : null;
  };
  app.get('/api/auth/passkeys', async (req) => ({ passkeys: db.passkeys(me(req).id) }));
  app.delete('/api/auth/passkeys/:id', async (req) => {
    db.removePasskey(me(req).id, (req.params as { id: string }).id);
    return { ok: true };
  });
  app.post('/api/auth/passkey/register/options', async (req) => {
    const { rpID } = rpOf(req);
    const u = me(req);
    const options = await generateRegistrationOptions({
      rpName: 'Skjold Musikk',
      rpID,
      userName: u.username,
      userDisplayName: u.display_name ?? u.username,
      userID: new TextEncoder().encode(`skjold-${u.id}`),
      attestationType: 'none',
      authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
      excludeCredentials: db.passkeys(u.id).map((p) => ({ id: p.id })),
    });
    passkeyChallenges.set(`reg:${u.id}`, { challenge: options.challenge, at: Date.now(), uid: u.id });
    return options;
  });
  app.post('/api/auth/passkey/register', async (req) => {
    const { rpID, origin } = rpOf(req);
    const u = me(req);
    const b = (req.body ?? {}) as { response?: RegistrationResponseJSON; name?: string };
    const c = takeChallenge(`reg:${u.id}`);
    if (!c || !b.response) throw new HttpError(400, 'Registreringen gikk ut på tid. Prøv igjen.');
    const v = await verifyRegistrationResponse({ response: b.response, expectedChallenge: c.challenge, expectedOrigin: origin, expectedRPID: rpID }).catch((e: Error) => {
      throw new HttpError(400, `Passkey ble ikke godtatt: ${e.message}`);
    });
    if (!v.verified || !v.registrationInfo) throw new HttpError(400, 'Passkey ble ikke godtatt');
    const cred = v.registrationInfo.credential;
    db.addPasskey({ id: cred.id, userId: u.id, publicKey: Buffer.from(cred.publicKey).toString('base64url'), counter: cred.counter, transports: cred.transports, name: (b.name ?? '').slice(0, 60) || undefined });
    return { ok: true };
  });
  app.post('/api/auth/public/passkey/options', async (req) => {
    const { rpID } = rpOf(req);
    for (const [k, x] of passkeyChallenges) if (Date.now() - x.at > 5 * 60_000) passkeyChallenges.delete(k);
    const options = await generateAuthenticationOptions({ rpID, userVerification: 'preferred' });
    const flow = randomBytes(12).toString('base64url');
    passkeyChallenges.set(`auth:${flow}`, { challenge: options.challenge, at: Date.now() });
    return { flow, options };
  });
  app.post('/api/auth/public/passkey/login', async (req) => {
    if (!limiter.allow(req.ip)) throw new HttpError(429, 'For mange forsøk. Vent et kvarter.');
    const { rpID, origin } = rpOf(req);
    const b = (req.body ?? {}) as { flow?: string; response?: AuthenticationResponseJSON };
    const c = b.flow ? takeChallenge(`auth:${b.flow}`) : null;
    if (!c || !b.response) throw new HttpError(400, 'Innloggingen gikk ut på tid. Prøv igjen.');
    const pk = db.passkey(b.response.id);
    if (!pk) throw new HttpError(401, 'Ukjent passkey. Legg den til under Innstillinger → Konto først.');
    const v = await verifyAuthenticationResponse({
      response: b.response, expectedChallenge: c.challenge, expectedOrigin: origin, expectedRPID: rpID,
      credential: { id: pk.id, publicKey: new Uint8Array(Buffer.from(pk.public_key, 'base64url')), counter: pk.counter, transports: JSON.parse(pk.transports ?? '[]') },
    }).catch(() => null);
    if (!v?.verified) throw new HttpError(401, 'Passkey ble ikke godtatt');
    db.usePasskey(pk.id, v.authenticationInfo.newCounter);
    const user = db.getUser(pk.user_id);
    if (!user) throw new HttpError(401, 'Brukeren finnes ikke lenger');
    limiter.reset(req.ip);
    return { token: signToken(secret, user.id, user.token_version, 'web'), user: publicUser(user, false), version: VERSION };
  });

  // ---------- appvelgeren («Skjold-tjenestene») ----------
  // Lenker rett til de andre tjenestene på kontoen (naboene i Skjold Cloud). Se appvelger.ts.
  const appvelger = lagAppvelger({ her: 'musikk', kobling: () => cloud.kobling(), fetch: deps.cloud?.fetch });
  app.get('/api/apps', async () => appvelger.liste());

  app.post('/api/me/skjold/enhetsoppsett', async (req, reply) => {
    reply.header('Cache-Control', 'no-store');
    const sub = me(req).skjold_sub;
    if (!req.skjoldSession || !req.skjoldSid || !sub) throw new HttpError(403, 'Krever Skjold-innlogging');
    const sted = (req.body as { sted?: string })?.sted;
    if (sted !== undefined && (typeof sted !== 'string' || !/^(st_[a-z2-7]+|uten-hjem)$/.test(sted))) {
      throw new HttpError(400, 'Ugyldig hjem');
    }
    const svar = await cloud.enhetsoppsett(sub, req.skjoldSid, sted).catch(() => null);
    if (!svar) throw new HttpError(403, 'Bruk koblingskode eller fortsett lokalt');
    return svar;
  });

  // ---------- Skjold Cloud (admin) ----------
  app.get('/api/cloud', async (req) => {
    requireAdmin(req);
    return cloud.status();
  });
  app.put('/api/cloud', async (req) => {
    requireAdmin(req);
    const key = String(((req.body ?? {}) as { key?: string }).key ?? '').trim();
    if (!key) throw new HttpError(400, 'Lim inn koblingsnøkkelen fra Skjold Cloud');
    if (cloud.paired()) throw new HttpError(409, 'Serveren er allerede koblet til Skjold Cloud. Koble fra først.');
    try {
      return await cloud.setKey(key);
    } catch (e) {
      throw new HttpError(400, (e as Error).message);
    }
  });
  app.delete('/api/cloud', async (req) => {
    requireAdmin(req);
    return cloud.disconnect();
  });

  // ---------- Logg inn med Skjold (OIDC fra Skjold Cloud) ----------
  // Nettleseren: /api/auth/skjold/start?return=/login. Tilbake kommer /login?skjold=<engangskode>.
  // Appen (iOS/Android): /api/auth/skjold/start?app=skjoldklang://skjold-login&app_challenge=<S256>. Skjold Cloud sender
  // fortsatt til web-tilbakekallet her, og det sender videre til den dype lenken med engangskoden. Appen bytter koden
  // med app_verifier, så en annen app som fanger lenken ikke kan bruke den.
  // Koble til en lokal bruker: /api/auth/skjold/start?link=<billett fra POST /api/me/skjold/link>.
  //
  // Appen, rett til Skjold Cloud (først og fremst Android): POST /api/auth/public/skjold/begin gir adressen hos Skjold Cloud,
  // med redirect_uri = skjoldklang://skjold-login. Nettleseren er aldri innom serveren, så det virker også når appen bare
  // når serveren på en lokal http-adresse (Chrome stopper slike sider: ERR_LOCAL_NETWORK_PERMISSION_MISSING).
  // Appen sender koden og state tilbake med POST /api/auth/public/skjold/finish, sammen med app_verifier.
  type SkjoldFlow = { nonce: string; verifier: string; redirectUri: string; returnTo: string; at: number; appChallenge?: string; linkUid?: number; stille?: boolean };
  const skjoldFlows = new Map<string, SkjoldFlow>();
  const skjoldCodes = new Map<string, { uid: number; at: number; appChallenge?: string; ss?: string; rett?: SkjoldTokens; sub: string }>();
  const skjoldLinks = new Map<string, { uid: number; at: number }>();
  const sweepSkjold = () => {
    for (const [k, v] of skjoldFlows) if (Date.now() - v.at > 10 * 60_000) skjoldFlows.delete(k);
    for (const [k, v] of skjoldCodes) if (Date.now() - v.at > 2 * 60_000) skjoldCodes.delete(k);
    for (const [k, v] of skjoldLinks) if (Date.now() - v.at > 5 * 60_000) skjoldLinks.delete(k);
  };
  /** Bare stier på denne serveren (ikke andre nettsteder) er lov å sende brukeren tilbake til. */
  // Bare en sti her. Ikke «//», «/\\» eller styretegn (nettleserne fjerner tab og linjeskift: «/\t/vert» blir «//vert»).
  const safeReturn = (r: unknown) => (typeof r === 'string' && /^\/(?![/\\])/.test(r) && !/[\\\u0000-\u001f]/.test(r) ? r : '/login');
  /** Den dype lenken i appen (skjemaet skjoldklang://). Andre adresser godtas ikke. */
  const appReturn = (r: unknown) => (typeof r === 'string' && /^skjoldklang:\/\/[A-Za-z0-9/_-]*$/.test(r) ? r : null);
  const withParam = (path: string, key: string, value: string) => `${path}${path.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(value)}`;
  const s256 = (v: string) => createHash('sha256').update(v).digest('base64url');
  const NO_ACCESS = 'Skjold-kontoen din har ikke tilgang til denne serveren. Be eieren invitere deg i Skjold Cloud.';

  // passkey: «Logg inn med passkey» bruker den universelle Skjold-passkeyen (login_hint=passkey hos Skjold Cloud).
  // app: appen kan bruke /begin og /finish (rett til Skjold Cloud). base: der /api/auth/skjold/start bør åpnes fra en
  // nettleser (KLANG_PUBLIC_URL eller Skjold-adressen), for apper som ikke kan bruke /begin.
  app.get('/api/auth/public/skjold', async () =>
    cloud.oidcEnabled()
      ? { enabled: true, passkey: cloud.passkeyEnabled(), passkeyAccountUrl: cloud.passkeyAccountUrl(), app: cloud.appRedirectReady(), base: cloud.publicUrl() ?? null }
      : { enabled: false, reason: cloud.oidcProblem() });

  // Serverens egen engangs-id, så den kan kjenne seg selv igjen på en adresse (se egenAdresse.ts).
  app.get(INSTANS_STI, async (_req, reply) => { reply.header('cache-control', 'no-store'); return { instans: INSTANS }; });

  const UKJENT_ADRESSE = 'Fant ikke adressen til serveren, så innloggingen kan ikke komme tilbake hit. Åpne Skjold Musikk på adressen du vanligvis bruker og prøv igjen. Virker det fortsatt ikke, kan den som eier serveren sette en fast adresse (KLANG_PUBLIC_URL).';

  /**
   * Adressen Skjold Cloud sender innloggingen tilbake til. Fast adresse (KLANG_PUBLIC_URL, Skjold-adressen,
   * SKJOLD_LOCAL_URL) går foran. Ellers adressen nettleseren nådde serveren på, når serveren beviselig svarer der.
   * Sist den første adressen på maskinen (utenom Docker-nettet).
   */
  const egenBase = async (req: FastifyRequest): Promise<string | undefined> => {
    const fast = cloud.fastAdresse();
    if (fast) return fast;
    const fra = adresseFra(req.protocol, req.host);
    if (fra) {
      const viaProxy = Boolean(req.headers['x-forwarded-host'] || req.headers['x-forwarded-proto'] || req.headers['x-forwarded-for']);
      const ok = rettInn(fra, { address: req.socket?.localAddress, port: req.socket?.localPort }, viaProxy) || (await svarerSelv(fra, deps.cloud?.fetch));
      if (ok && (await cloud.laerAdresse(fra))) return fra;
      if (!ok) req.log.warn(`Logg inn med Skjold: serveren svarer ikke selv på ${fra}, brukes ikke`);
    }
    return cloud.baseUrl();
  };

  app.get('/api/auth/skjold/start', async (req, reply) => {
    sweepSkjold();
    const q = req.query as { return?: string; app?: string; app_challenge?: string; godkjenn?: string; link?: string; passkey?: string; metode?: string; prompt?: string };
    const appUrl = appReturn(q.app);
    const appChallenge = appUrl && typeof q.app_challenge === 'string' && /^[A-Za-z0-9_-]{43}$/.test(q.app_challenge) ? q.app_challenge : undefined;
    const returnTo = appUrl ?? safeReturn(q.return);
    if (appUrl && !appChallenge) return reply.redirect(withParam(returnTo, 'skjold_error', 'Appen sendte ingen app_challenge'));
    const problem = cloud.oidcProblem();
    if (problem) return reply.redirect(withParam(returnTo, 'skjold_error', problem));
    const base = await egenBase(req);
    if (!base) return reply.redirect(withParam(returnTo, 'skjold_error', UKJENT_ADRESSE));
    let linkUid: number | undefined;
    if (q.link) {
      const t = skjoldLinks.get(q.link);
      skjoldLinks.delete(q.link);
      if (!t) return reply.redirect(withParam(returnTo, 'skjold_error', 'Koblingen gikk ut på tid. Prøv igjen.'));
      linkUid = t.uid;
    }
    if (skjoldFlows.size > 500) throw new HttpError(429, 'For mange innloggingsforsøk. Prøv igjen om litt.');
    try {
      const redirectUri = `${base}/api/auth/skjold/callback`;
      // passkey=1: «Logg inn med passkey» (universell Skjold-passkey). Ikke ved «Koble til Skjold-konto».
      // prompt=none: stille innlogging (fra «Mine tjenester» i Skjold Cloud). Ikke for appen eller kobling.
      const stille = q.prompt === 'none' && !appUrl && linkUid === undefined;
      const a = await cloud.authorizeUrl(redirectUri, q.passkey === '1' && linkUid === undefined, stille ? 'none' : undefined, linkUid === undefined && !stille ? q.metode : undefined, q.godkjenn === "1" && !!appChallenge && !stille && linkUid === undefined);
      skjoldFlows.set(a.state, { nonce: a.nonce, verifier: a.verifier, redirectUri, returnTo, at: Date.now(), appChallenge, linkUid, stille });
      return reply.redirect(a.url);
    } catch (e) {
      return reply.redirect(withParam(returnTo, 'skjold_error', (e as Error).message));
    }
  });

  // En egen nøkkel per appinnlogging. Musikkens vanlige token kan også brukes i
  // medieadresser og er aldri alene nok til å godkjenne på vegne av en konto.
  db.sql.exec('CREATE TABLE IF NOT EXISTS godkjenn (id TEXT PRIMARY KEY, verdi TEXT NOT NULL, tid INTEGER NOT NULL)');
  const godkjenn = new SkjoldGodkjenn({
    secret, fetch: deps.cloud?.fetch ?? fetch,
    klient: () => cloud.godkjennKlient(),
    discover: issuer => cloud.godkjennDiscovery(issuer),
    lager: {
      hent: async id => (db.sql.prepare('SELECT verdi FROM godkjenn WHERE id=?').get(id) as { verdi: string } | undefined)?.verdi,
      lagre: async (id, verdi) => {
        db.sql.prepare('DELETE FROM godkjenn WHERE tid < ?').run(Date.now() - 90 * 86400_000);
        db.sql.prepare('INSERT OR REPLACE INTO godkjenn VALUES (?,?,?)').run(id, verdi, Date.now());
      },
      slett: async id => { db.sql.prepare('DELETE FROM godkjenn WHERE id=?').run(id); },
    },
  });
  const nokkelId = (u: UserRow, ss: string, nokkel: string) =>
    s256(JSON.stringify([cloud.serverId(), u.id, u.skjold_sub, u.token_version, ss, nokkel]));
  const appInnlogging = async (user: UserRow, device: string | undefined, r: { ss?: string; sub: string; rett?: SkjoldTokens }) => {
    if (!user.skjold_sub || user.skjold_sub !== r.sub) throw new HttpError(401, 'Skjold-kontoen er endret');
    let godkjenning: string | undefined;
    if (r.ss && r.rett?.refresh_token && r.rett.scope?.split(' ').includes(GODKJENN_SCOPE)) {
      godkjenning = randomBytes(32).toString('base64url');
      await godkjenn.husk(nokkelId(user, r.ss, godkjenning), r.rett);
    }
    return { token: signToken(secret, user.id, user.token_version, device, Date.now(), true, r.ss),
      user: publicUser(user, true), version: VERSION, godkjenning };
  };
  app.post('/api/me/godkjenn', async (req, reply) => {
    reply.header('Cache-Control', 'no-store');
    const b = (req.body ?? {}) as { qr?: {id: string; handling: string; kode?: string}; nokkel?: string; rid?: string; svar?: number | 'avvis' | 'ja'; glem?: boolean; husk?: boolean; oppdater?: boolean; push?: { type: string; token: string } };
    if (!req.skjoldSession || !req.skjoldSid || typeof b.nokkel !== 'string' || !/^[a-zA-Z0-9_-]{43}$/.test(b.nokkel))
      throw new HttpError(403, 'Krever Skjold-innlogging på telefonen');
    const id = nokkelId(me(req), req.skjoldSid, b.nokkel);
    if (!db.sql.prepare('SELECT 1 FROM godkjenn WHERE id=?').get(id)) throw new HttpError(403, 'Logg inn med Skjold på nytt');
    try {
      if (b.glem === true) { await godkjenn.glem(id); return { ok: true }; }
      if (b.qr !== undefined) {
        const q = b.qr;
        if (!q || typeof q.id !== 'string' || !/^[A-Za-z0-9_-]{32}$/.test(q.id) ||
            !['info', 'avvis', 'godkjenn'].includes(q.handling) ||
            (q.handling === 'godkjenn' && (typeof q.kode !== 'string' || !/^\d{6}$/.test(q.kode))))
          throw new HttpError(400, 'Ugyldig QR-svar');
        return await godkjenn.skyQr(id, q);
      }
      if (b.push !== undefined) {
        if (!b.push || !['ios', 'android'].includes(b.push.type) || typeof b.push.token !== 'string'
          || b.push.token.length < 50 || b.push.token.length > 4096) throw new HttpError(400, 'Ugyldig varslingsadresse');
        return await godkjenn.registrerPush(id, b.push);
      }
      if (b.rid === undefined && b.svar === undefined) return await godkjenn.ventende(id, b.oppdater === true);
      if (typeof b.rid !== 'string' || b.svar === undefined) throw new HttpError(400, 'Ugyldig svar');
      return await godkjenn.svar(id, b.rid, b.svar, b.husk === true);
    } catch (e) {
      if (e instanceof GodkjennFeil) throw new HttpError(e.status, e.message);
      throw e;
    }
  });

  /** Bytt koden fra Skjold Cloud og finn brukeren. Gir brukeren, eller en feiltekst til brukeren. */
  const skjoldUser = async (flow: SkjoldFlow, code: string): Promise<{ user: UserRow; ss?: string; rett?: SkjoldTokens; sub: string } | { error: string }> => {
    let rett: SkjoldTokens | undefined;
    const acc = await cloud.exchange(code, flow.redirectUri, flow.verifier, flow.nonce, t => { if (flow.appChallenge && !flow.linkUid) rett = t; });
    let user;
    if (flow.linkUid !== undefined) {
      // «Koble til Skjold-konto» for en bruker som er logget inn.
      const target = db.getUser(flow.linkUid);
      if (!target) return { error: 'Brukeren finnes ikke lenger' };
      if (!cloud.access(acc.sub)) await cloud.syncMembers().catch(() => []);
      if (!cloud.access(acc.sub)) return { error: NO_ACCESS };
      const other = db.getUserBySub(acc.sub);
      if (other && other.id !== target.id) return { error: `Skjold-kontoen er allerede koblet til brukeren ${other.username}.` };
      db.setUserSub(target.id, acc.sub);
      user = await cloud.userFor(acc);
    } else {
      user = await cloud.userFor(acc);
    }
    return user ? { user, sub: acc.sub, rett, ss: acc.sid ? sidHash(acc.sid) : undefined } : { error: NO_ACCESS };
  };

  app.get('/api/auth/skjold/callback', async (req, reply) => {
    const q = req.query as { code?: string; state?: string; error?: string; error_description?: string };
    const flow = q.state ? skjoldFlows.get(q.state) : undefined;
    if (q.state) skjoldFlows.delete(q.state);
    const back = flow?.returnTo ?? '/login';
    if (!flow || Date.now() - flow.at > 10 * 60_000) return reply.redirect(withParam(back, 'skjold_error', 'Innloggingen gikk ut på tid. Prøv igjen.'));
    // Flyten fra /begin skal tilbake til appen, ikke hit.
    if (flow.redirectUri === APP_REDIRECT) return reply.redirect(withParam('/login', 'skjold_error', 'Innloggingen hører til appen. Prøv igjen.'));
    // Stille innlogging uten Skjold-økt (eller som må bekreftes): vanlig innlogging hos Skjold Cloud i stedet.
    if (flow.stille && q.error && ['login_required', 'interaction_required', 'consent_required'].includes(q.error)) {
      return reply.redirect(withParam('/api/auth/skjold/start', 'return', back));
    }
    if (q.error || !q.code) return reply.redirect(withParam(back, 'skjold_error', q.error === 'access_denied' ? 'Innloggingen ble avbrutt' : q.error_description || 'Innloggingen ble avbrutt'));
    try {
      const r = await skjoldUser(flow, q.code);
      if ('error' in r) return reply.redirect(withParam(back, 'skjold_error', r.error));
      // Engangskode i adressen. Selve innloggings-tokenet hentes med POST, så det havner aldri i historikken.
      const one = randomBytes(18).toString('base64url');
      skjoldCodes.set(one, { uid: r.user.id, at: Date.now(), appChallenge: flow.appChallenge, ss: r.ss, rett: r.rett, sub: r.sub });
      return reply.redirect(withParam(back, 'skjold', one));
    } catch (e) {
      req.log.warn(`Logg inn med Skjold feilet: ${(e as Error).message}`);
      return reply.redirect(withParam(back, 'skjold_error', (e as Error).message));
    }
  });

  // Appen, rett til Skjold Cloud: lag adressen. app_challenge = base64url(sha256(app_verifier)), som i /start.
  app.post('/api/auth/public/skjold/begin', async (req) => {
    sweepSkjold();
    const b = (req.body ?? {}) as { app_challenge?: string; godkjenn?: boolean; passkey?: boolean; metode?: string; link?: string };
    const problem = cloud.oidcProblem();
    if (problem) throw new HttpError(400, problem);
    if (!cloud.appRedirectReady()) throw new HttpError(409, 'Serveren er ikke klar for innlogging fra appen ennå. Prøv igjen om litt.');
    if (typeof b.app_challenge !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(b.app_challenge)) throw new HttpError(400, 'Appen sendte ingen app_challenge');
    let linkUid: number | undefined;
    if (b.link) {
      const t = skjoldLinks.get(b.link);
      skjoldLinks.delete(b.link);
      if (!t) throw new HttpError(400, 'Koblingen gikk ut på tid. Prøv igjen.');
      linkUid = t.uid;
    }
    if (skjoldFlows.size > 500) throw new HttpError(429, 'For mange innloggingsforsøk. Prøv igjen om litt.');
    try {
      const a = await cloud.authorizeUrl(APP_REDIRECT, b.passkey === true && linkUid === undefined, undefined, linkUid === undefined ? b.metode : undefined, b.godkjenn === true && linkUid === undefined);
      skjoldFlows.set(a.state, { nonce: a.nonce, verifier: a.verifier, redirectUri: APP_REDIRECT, returnTo: APP_REDIRECT, at: Date.now(), appChallenge: b.app_challenge, linkUid });
      return { url: a.url, redirect: APP_REDIRECT };
    } catch (e) {
      throw new HttpError(502, (e as Error).message);
    }
  });

  // Appen, rett til Skjold Cloud: koden og state fra skjoldklang://skjold-login, og app_verifier. Gir innloggingen.
  app.post('/api/auth/public/skjold/finish', async (req) => {
    sweepSkjold();
    if (!limiter.allow(req.ip)) throw new HttpError(429, 'For mange forsøk. Vent et kvarter.');
    const b = (req.body ?? {}) as { code?: string; state?: string; app_verifier?: string; device?: string };
    const flow = typeof b.state === 'string' ? skjoldFlows.get(b.state) : undefined;
    if (flow) skjoldFlows.delete(b.state!);
    if (!flow || flow.redirectUri !== APP_REDIRECT || Date.now() - flow.at > 10 * 60_000) throw new HttpError(401, 'Innloggingen gikk ut på tid. Prøv igjen.');
    // Bare appen som startet innloggingen kjenner app_verifier. En annen app som fanger lenken, kommer ikke inn.
    if (!flow.appChallenge || typeof b.app_verifier !== 'string' || s256(b.app_verifier) !== flow.appChallenge) throw new HttpError(401, 'Innloggingen stemmer ikke. Prøv igjen.');
    if (typeof b.code !== 'string' || !b.code) throw new HttpError(400, 'Innloggingen ble avbrutt');
    let r: Awaited<ReturnType<typeof skjoldUser>>;
    try {
      r = await skjoldUser(flow, b.code);
    } catch (e) {
      req.log.warn(`Logg inn med Skjold (appen) feilet: ${(e as Error).message}`);
      throw new HttpError(401, (e as Error).message);
    }
    if ('error' in r) throw new HttpError(403, r.error);
    const user = db.getUser(r.user.id)!;
    limiter.reset(req.ip);
    nyEnhet(user, b.device, req.ip);
    return appInnlogging(user, b.device, r);
  });

  app.post('/api/auth/public/skjold/exchange', async (req) => {
    sweepSkjold();
    if (!limiter.allow(req.ip)) throw new HttpError(429, 'For mange forsøk. Vent et kvarter.');
    const b = (req.body ?? {}) as { code?: string; device?: string; app_verifier?: string };
    const c = b.code ? skjoldCodes.get(b.code) : undefined;
    if (b.code) skjoldCodes.delete(b.code);
    const user = c ? db.getUser(c.uid) : undefined;
    if (!c || !user || !user.skjold_sub) throw new HttpError(401, 'Innloggingen gikk ut på tid. Prøv igjen.');
    if (c.appChallenge && (typeof b.app_verifier !== 'string' || s256(b.app_verifier) !== c.appChallenge)) throw new HttpError(401, 'Innloggingen stemmer ikke. Prøv igjen.');
    limiter.reset(req.ip);
    nyEnhet(user, b.device, req.ip);
    return appInnlogging(user, b.device, c);
  });

  // ---------- felles utlogging og innlogging startet fra Skjold Cloud ----------
  // Back-channel (OpenID Connect Back-Channel Logout 1.0): Skjold Cloud POSTer logout_token (JWT signert av Cloud).
  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string', bodyLimit: 64 * 1024 }, (_req, body, done) => {
    done(null, Object.fromEntries(new URLSearchParams(String(body))));
  });
  app.post('/api/auth/skjold/backchannel-logout', async (req, reply) => {
    reply.header('Cache-Control', 'no-store');
    const token = (req.body as { logout_token?: unknown } | undefined)?.logout_token;
    if (typeof token !== 'string' || !token) return reply.status(400).send({ error: 'invalid_request', error_description: 'logout_token mangler' });
    try {
      await cloud.backchannelLogout(token);
      return reply.status(200).send({ ok: true });
    } catch (e) {
      if (!(e instanceof LogoutFeil)) req.log.warn(`Felles utlogging feilet: ${(e as Error).message}`);
      return reply.status(400).send({ error: 'invalid_request', error_description: (e as Error).message });
    }
  });
  // Front-channel: utloggingssiden i Skjold Cloud viser denne i en usynlig ramme (iss og sid). Økten avsluttes her på serveren.
  app.get('/api/auth/skjold/frontchannel-logout', async (req, reply) => {
    const q = req.query as { iss?: string; sid?: string };
    const ok = cloud.frontchannelLogout(q.iss, q.sid);
    reply.header('Cache-Control', 'no-store');
    reply.header('Content-Security-Policy', `default-src 'none'; frame-ancestors ${cloud.cloudOrigin()}`);
    reply.type('text/html; charset=utf-8');
    return `<!doctype html><meta charset="utf-8"><title>Skjold Musikk</title><p>${ok ? 'Logget ut.' : 'Ingenting å logge ut.'}</p>`;
  });
  // Innlogging startet fra Skjold Cloud («Åpne» i «Mine tjenester», OIDC Core 4): prøv stille først (prompt=none).
  app.get('/api/auth/skjold/initiate', async (req, reply) => {
    const q = req.query as { iss?: string };
    const kjent = (cloud.issuer() || '').replace(/\/+$/, '');
    if (q.iss && q.iss.replace(/\/+$/, '') !== kjent) return reply.redirect(withParam('/login', 'skjold_error', 'Innloggingen kom fra en ukjent Skjold Cloud'));
    return reply.redirect('/api/auth/skjold/start?return=%2Flogin&prompt=none');
  });

  /** «Koble til Skjold-konto»: en billett som gjelder i fem minutter, brukt i /api/auth/skjold/start?link=… */
  app.post('/api/me/skjold/link', async (req) => {
    sweepSkjold();
    if (!cloud.oidcEnabled()) throw new HttpError(400, 'Logg inn med Skjold er ikke slått på. Admin må koble serveren til Skjold Cloud.');
    if (skjoldLinks.size > 200) throw new HttpError(429, 'For mange forsøk. Prøv igjen om litt.');
    const ticket = randomBytes(18).toString('base64url');
    skjoldLinks.set(ticket, { uid: me(req).id, at: Date.now() });
    return { ticket };
  });

  // ---------- meg selv ----------
  app.get('/api/me', async (req) => self(req, me(req)));

  // Endre eget navn og brukernavn.
  app.patch('/api/me', async (req) => {
    const b = (req.body ?? {}) as { username?: string; displayName?: string | null; email?: string | null };
    const u = me(req);
    if (b.email !== undefined && b.email !== null && b.email.trim() && !validEmail(b.email)) throw new HttpError(400, 'Skriv en gyldig e-postadresse');
    if (b.email !== undefined) db.setEmail(u.id, b.email);
    if (b.username !== undefined) {
      const name = b.username.trim();
      if (!validUsername(name)) throw new HttpError(400, 'Brukernavnet må være 2–32 tegn: bokstaver, tall, punktum, - eller _');
      const taken = db.getUserByName(name);
      if (taken && taken.id !== u.id) throw new HttpError(409, 'Brukernavnet er tatt');
    }
    db.updateUser(u.id, {
      ...(b.username !== undefined ? { username: b.username.trim() } : {}),
      ...(b.displayName !== undefined ? { displayName: b.displayName?.trim() || null } : {}),
    });
    return self(req);
  });

  // ---------- tofaktor ----------
  // 1) setup: lager en ventende hemmelighet + QR. 2) enable: bekreft med en kode → på, og reservekoder vises én gang.
  app.post('/api/me/2fa/setup', async (req) => {
    const u = me(req);
    if (u.totp_secret) throw new HttpError(400, 'Tofaktor er allerede på');
    const totp = newTotpSecret();
    db.setTotp(u.id, { pending: totp });
    const uri = totpUri(totp, u.username);
    const qr = await QRCode.toString(uri, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } });
    return { secret: totp, uri, qr };
  });

  app.post('/api/me/2fa/enable', async (req) => {
    const u = me(req);
    const code = String(((req.body ?? {}) as { code?: string }).code ?? '');
    if (!u.totp_pending) throw new HttpError(400, 'Start oppsettet på nytt');
    const step = verifyTotp(u.totp_pending, code);
    if (step === null) throw new HttpError(400, 'Koden stemmer ikke. Sjekk at klokka på telefonen er riktig, og prøv den nyeste koden.');
    const codes = newRecoveryCodes();
    // Andre innloggede enheter logges ut; denne får nytt token.
    db.setTotp(u.id, { secret: u.totp_pending, pending: null, last: step, recovery: codes.map(hashRecovery) }, true);
    const fresh = db.getUser(u.id)!;
    return { recoveryCodes: codes, token: resign(req, fresh), user: self(req, fresh) };
  });

  app.post('/api/me/2fa/disable', async (req) => {
    const u = me(req);
    const b = (req.body ?? {}) as { password?: string };
    if (!verifyPassword(u.password_hash, b.password ?? '')) throw new HttpError(400, 'Feil passord');
    db.setTotp(u.id, { secret: null, pending: null, last: 0, recovery: null });
    return { user: self(req) };
  });

  app.post('/api/me/2fa/recovery', async (req) => {
    const u = me(req);
    const b = (req.body ?? {}) as { password?: string };
    if (!u.totp_secret) throw new HttpError(400, 'Tofaktor er ikke på');
    if (!verifyPassword(u.password_hash, b.password ?? '')) throw new HttpError(400, 'Feil passord');
    const codes = newRecoveryCodes();
    db.setTotp(u.id, { recovery: codes.map(hashRecovery) });
    return { recoveryCodes: codes };
  });

  app.get('/api/me/2fa', async (req) => {
    const u = me(req);
    return { enabled: Boolean(u.totp_secret), recoveryLeft: (JSON.parse(u.totp_recovery ?? '[]') as string[]).length };
  });

  // ---------- profilbilde ----------
  const avatarDir = join(config.dataDir, 'avatars');
  const AVATAR_TYPES: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
  const sniff = (b: Buffer): string | null => {
    if (b[0] === 0xff && b[1] === 0xd8) return 'jpg';
    if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
    if (b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP') return 'webp';
    if (b.subarray(0, 3).toString() === 'GIF') return 'gif';
    return null;
  };
  const clearAvatar = (id: number) => { for (const ext of Object.keys(AVATAR_TYPES)) rmSync(join(avatarDir, `${id}.${ext}`), { force: true }); };

  app.put('/api/me/avatar', { bodyLimit: 12 * 1024 * 1024 }, async (req) => {
    const u = me(req);
    const raw = String(((req.body ?? {}) as { image?: string }).image ?? '');
    const buf = Buffer.from(raw.replace(/^data:[^,]*,/, ''), 'base64');
    if (buf.length < 100) throw new HttpError(400, 'Mangler bilde');
    if (buf.length > 8 * 1024 * 1024) throw new HttpError(413, 'Bildet er for stort (maks 8 MB)');
    const ext = sniff(buf);
    if (!ext) throw new HttpError(415, 'Bruk JPEG, PNG, WebP eller GIF');
    mkdirSync(avatarDir, { recursive: true });
    clearAvatar(u.id);
    writeFileSync(join(avatarDir, `${u.id}.${ext}`), buf);
    db.setAvatar(u.id, `${ext}.${Date.now().toString(36)}`);
    return { user: self(req) };
  });

  app.delete('/api/me/avatar', async (req) => {
    const u = me(req);
    clearAvatar(u.id);
    db.setAvatar(u.id, null);
    return { user: self(req) };
  });

  app.get('/api/users/:id/avatar', async (req, reply) => {
    const u = db.getUser(Number((req.params as { id: string }).id));
    // Bildet fra Skjold ligger hos Skjold Cloud. Eldre apper som bare kjenner denne adressen, sendes dit.
    if (u && skjoldPictureWins(u)) return reply.header('Cache-Control', 'private, max-age=3600').redirect(u.skjold_picture!);
    const ext = u?.avatar?.split('.')[0];
    const file = u && ext ? join(avatarDir, `${u.id}.${ext}`) : '';
    if (!file || !existsSync(file)) throw new HttpError(404, 'Ingen profilbilde');
    // Adressen har ?v=<versjon>, så bildet kan caches lenge.
    reply.header('Content-Type', AVATAR_TYPES[ext!]).header('Cache-Control', 'private, max-age=31536000, immutable');
    return reply.send(readFileSync(file));
  });

  app.post('/api/me/password', async (req) => {
    const b = (req.body ?? {}) as { current?: string; password?: string };
    const u = me(req);
    if (!verifyPassword(u.password_hash, b.current ?? '')) throw new HttpError(400, 'Nåværende passord er feil');
    const problem = passwordProblem(b.password);
    if (problem) throw new HttpError(400, problem);
    db.updateUser(u.id, { passwordHash: hashPassword(b.password!) });
    const fresh = db.getUser(u.id)!;
    return { token: resign(req, fresh), user: self(req, fresh) };
  });

  // ---------- brukere (admin) ----------
  app.get('/api/users', async (req) => {
    requireAdmin(req);
    return { users: db.listUsers().map((u) => publicUser(u)) };
  });

  app.post('/api/users', async (req, reply) => {
    requireAdmin(req);
    const b = (req.body ?? {}) as { username?: string; password?: string; role?: Role; displayName?: string; email?: string };
    if (b.email?.trim() && !validEmail(b.email)) throw new HttpError(400, 'Skriv en gyldig e-postadresse');
    const username = (b.username ?? '').trim();
    if (!validUsername(username)) throw new HttpError(400, 'Brukernavnet må være 2–32 tegn: bokstaver, tall, punktum, - eller _');
    if (db.getUserByName(username)) throw new HttpError(409, 'Brukernavnet er tatt');
    const problem = passwordProblem(b.password);
    if (problem) throw new HttpError(400, problem);
    const user = db.createUser({ username, displayName: b.displayName?.trim() || undefined, passwordHash: hashPassword(b.password!), role: b.role === 'admin' ? 'admin' : 'user', email: b.email });
    reply.status(201);
    return { user: publicUser(user) };
  });

  app.patch('/api/users/:id', async (req) => {
    requireAdmin(req);
    const id = Number((req.params as { id: string }).id);
    const target = db.getUser(id);
    if (!target) throw new HttpError(404, 'Fant ikke brukeren');
    const b = (req.body ?? {}) as { password?: string; role?: Role; displayName?: string | null; username?: string; disableTwoFactor?: boolean; email?: string | null };
    if (b.email !== undefined && b.email !== null && b.email.trim() && !validEmail(b.email)) throw new HttpError(400, 'Skriv en gyldig e-postadresse');
    if (b.email !== undefined) db.setEmail(id, b.email);
    // Admin kan slå av tofaktor for noen som har mistet telefonen.
    if (b.disableTwoFactor) db.setTotp(id, { secret: null, pending: null, last: 0, recovery: null }, true);
    if (b.role && !['admin', 'user'].includes(b.role)) throw new HttpError(400, 'Rollen må være admin eller user');
    if (b.username !== undefined) {
      if (!validUsername(b.username.trim())) throw new HttpError(400, 'Brukernavnet må være 2–32 tegn: bokstaver, tall, punktum, - eller _');
      const taken = db.getUserByName(b.username.trim());
      if (taken && taken.id !== id) throw new HttpError(409, 'Brukernavnet er tatt');
    }
    if (b.role === 'user' && target.role === 'admin' && db.countAdmins() <= 1) throw new HttpError(400, 'Det må finnes minst én admin');
    if (b.password !== undefined) {
      const problem = passwordProblem(b.password);
      if (problem) throw new HttpError(400, problem);
    }
    db.updateUser(id, {
      ...(b.password !== undefined ? { passwordHash: hashPassword(b.password) } : {}),
      ...(b.role ? { role: b.role } : {}),
      ...(b.displayName !== undefined ? { displayName: b.displayName?.trim() || null } : {}),
      ...(b.username !== undefined ? { username: b.username.trim() } : {}),
    });
    return { user: publicUser(db.getUser(id)!) };
  });

  app.delete('/api/users/:id', async (req, reply) => {
    requireAdmin(req);
    const id = Number((req.params as { id: string }).id);
    const target = db.getUser(id);
    if (!target) throw new HttpError(404, 'Fant ikke brukeren');
    if (target.id === me(req).id) throw new HttpError(400, 'Du kan ikke slette deg selv');
    if (target.role === 'admin' && db.countAdmins() <= 1) throw new HttpError(400, 'Det må finnes minst én admin');
    for (const source of db.listSources()) {
      if (db.getSetting('musicOwner.' + source.id) !== String(id)) continue;
      db.deleteSource(source.id);
      db.setSetting('musicOwner.' + source.id, '');
    }
    library.reload();
    db.deleteUser(id);
    reply.status(204).send();
  });

  // ---------- innstillinger ----------
  const yubalUrl = () => db.getSetting('yubalUrl') ?? config.yubalUrl;
  const ytEnabled = () => (db.getSetting('ytmusicSearch') ?? String(config.ytmusicSearch)) === 'true';

  app.get('/api/settings', async () => ({
    duplicatePreference: library.preference,
    yubalUrl: yubalUrl() ?? null,
    ytmusicSearch: ytEnabled(),
    publicUrl: publicUrl() ?? null,
    version: VERSION,
    githubToken: Boolean(db.getSetting('githubToken')),
  }));

  app.put('/api/settings', async (req) => {
    requireAdmin(req);
    const b = (req.body ?? {}) as { duplicatePreference?: string; yubalUrl?: string | null; ytmusicSearch?: boolean; githubToken?: string | null };
    // GitHub-nøkkel (kun lesetilgang til repoet): lar Android-appen oppdatere seg selv.
    if (b.githubToken !== undefined) db.setSetting('githubToken', (b.githubToken ?? '').trim());
    if (b.duplicatePreference) {
      if (!['quality', 'priority'].includes(b.duplicatePreference)) throw new HttpError(400, 'duplicatePreference må være quality eller priority');
      db.setSetting('duplicatePreference', b.duplicatePreference);
    }
    if (b.yubalUrl !== undefined) db.setSetting('yubalUrl', (b.yubalUrl ?? '').replace(/\/+$/, ''));
    if (b.ytmusicSearch !== undefined) db.setSetting('ytmusicSearch', String(Boolean(b.ytmusicSearch)));
    return { ok: true };
  });

  // ---------- «Hvilken sang er dette?» (Android og web; iPhone bruker ShazamKit) ----------
  // Rå lyd i kroppen (audio/webm, audio/mp4 …), maks 4 MB (rundt 15 sekunder).
  app.addContentTypeParser(/^audio\//, { parseAs: 'buffer', bodyLimit: 4 * 1024 * 1024 }, (_req, body, done) => done(null, body));
  app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: 4 * 1024 * 1024 }, (_req, body, done) => done(null, body));
  const recognize = deps.recognize ?? defaultRecognizer;
  app.post('/api/recognize', async (req) => {
    const body = req.body as Buffer | undefined;
    if (!Buffer.isBuffer(body) || body.length < 2000) throw new HttpError(400, 'Opptaket er tomt');
    try {
      return { match: await recognize(body, String(req.headers['content-type'] ?? '')) };
    } catch (e) {
      throw new HttpError(502, `Fikk ikke gjenkjent sangen: ${(e as Error).message}`);
    }
  });

  // ---------- Android-appen oppdaterer seg selv ----------
  // Byggene ligger i det offentlige skjold-repoet (musikk-android-latest), så det trengs ingen nøkkel. Er en
  // GitHub-nøkkel lagt inn, brukes den bare for reserven i skjold-klang (se androidApp.ts).
  app.get('/api/app/android', async () => {
    const token = db.getSetting('githubToken');
    try {
      const r = await latestAndroid(token, deps.githubFetch);
      return { configured: true, latest: r ? { versionCode: r.versionCode, name: r.name, size: r.size, publishedAt: r.publishedAt } : null };
    } catch (err) {
      return { configured: true, latest: null, error: (err as Error).message };
    }
  });
  app.get('/api/app/android.apk', async (_req, reply) => {
    const token = db.getSetting('githubToken');
    const r = await latestAndroid(token, deps.githubFetch).catch((e: Error) => { throw new HttpError(502, e.message); });
    if (!r) throw new HttpError(404, 'Fant ingen Android-app å laste ned');
    const res = await downloadAndroid(token, r.assetUrl, deps.githubFetch).catch((e: Error) => { throw new HttpError(502, e.message); });
    reply.header('content-type', 'application/vnd.android.package-archive');
    reply.header('content-disposition', `attachment; filename="SkjoldMusikk-${r.versionCode}.apk"`);
    const len = res.headers.get('content-length');
    if (len) reply.header('content-length', len);
    return reply.send(Readable.fromWeb(res.body as import('node:stream/web').ReadableStream));
  });

  setupRoutes(app, db, library);
  // ---------- kilder ----------
  const publicSource = (s: SourceConfig) => ({
    id: s.id, kind: s.kind, name: s.name, url: s.url, username: s.username ?? null,
    hasPassword: Boolean(s.password), hasToken: Boolean(s.token), enabled: s.enabled, priority: s.priority,
    /** Brukerne som har tilgang (tom liste = alle). */
    users: library.sourceUsers()[s.id] ?? [],
    personal: Boolean(db.getSetting('musicOwner.' + s.id)),
  });
  const setSourceUsers = (id: string, users: unknown) => {
    if (!Array.isArray(users)) return;
    const map = library.sourceUsers();
    const ids = users.map(Number).filter((n) => Number.isInteger(n) && n > 0);
    if (ids.length) map[id] = ids;
    else delete map[id];
    db.setSetting('sourceUsers', JSON.stringify(map));
  };

  app.get('/api/sources', async (req) => {
    // Vanlige brukere ser bare kildene de har tilgang til.
    const u = me(req);
    const access = library.sourceUsers();
    return { sources: db.listSources().filter((x) => u.role === 'admin' || !access[x.id]?.length || access[x.id].includes(u.id)).map(publicSource) };
  });

  app.get('/api/sources/status', async (req) => {
    // Som /api/sources: vanlige brukere ser bare kildene de har tilgang til (feilmeldingene kan røpe adresser).
    const u = me(req);
    const access = library.sourceUsers();
    const sources = db.listSources().filter((x) => u.role === 'admin' || !access[x.id]?.length || access[x.id].includes(u.id));
    const status = await Promise.all(
      sources.map(async (s) => {
        if (!s.enabled) return { id: s.id, ok: false, message: 'Av' };
        try {
          const r = await library.source(s.id).ping();
          return { id: s.id, ...r };
        } catch (err) {
          return { id: s.id, ok: false, message: (err as Error).message };
        }
      }),
    );
    return { status };
  });

  app.post('/api/sources', async (req, reply) => {
    requireAdmin(req);
    const b = (req.body ?? {}) as Partial<SourceConfig>;
    if (!b.kind || !KINDS.includes(b.kind)) throw new HttpError(400, 'kind må være navidrome, jellyfin eller plex');
    if (!b.url || !/^https?:\/\//.test(b.url)) throw new HttpError(400, 'Adressen må starte med http:// eller https://');
    const existing = new Set(db.listSources().map((s) => s.id));
    let id: string = b.kind;
    for (let n = 2; existing.has(id); n++) id = `${b.kind}${n}`;
    const source: SourceConfig = {
      id, kind: b.kind, name: b.name?.trim() || b.kind[0].toUpperCase() + b.kind.slice(1), url: b.url.replace(/\/+$/, ''),
      username: b.username || undefined, password: b.password || undefined, token: b.token || undefined,
      enabled: b.enabled ?? true, priority: b.priority ?? (b.kind === 'navidrome' ? 30 : b.kind === 'jellyfin' ? 20 : 10),
    };
    db.upsertSource(source);
    setSourceUsers(id, (b as { users?: unknown }).users);
    library.reload();
    let status: { ok: boolean; message?: string };
    try {
      status = await library.source(id).ping();
    } catch (err) {
      status = { ok: false, message: (err as Error).message };
    }
    reply.status(201);
    return { source: publicSource(source), status };
  });

  app.patch('/api/sources/:id', async (req) => {
    requireAdmin(req);
    const { id } = req.params as { id: string };
    const current = db.getSource(id);
    if (!current) throw new HttpError(404, 'Fant ikke kilden');
    const b = (req.body ?? {}) as Partial<SourceConfig> & { clearPassword?: boolean; clearToken?: boolean };
    if (db.getSetting('musicOwner.' + id) && Object.keys(b).some(k => k !== 'enabled'))
      throw new HttpError(403, 'Bare eieren kan endre en personlig tilkobling via Konto.');
    const next: SourceConfig = {
      ...current,
      ...(b.name !== undefined ? { name: b.name } : {}),
      ...(b.url !== undefined ? { url: b.url.trim().replace(/\/+$/, '') } : {}),
      ...(b.username !== undefined ? { username: b.username?.trim() || undefined } : {}),
      ...(b.password ? { password: b.password } : {}),
      ...(b.token ? { token: b.token.trim() } : {}),
      ...(b.enabled !== undefined ? { enabled: Boolean(b.enabled) } : {}),
      ...(b.priority !== undefined ? { priority: Number(b.priority) } : {}),
    };
    // Bytte mellom passord og API-nøkkel (Jellyfin): det gamle må bort, ellers brukes det fortsatt.
    if (b.clearPassword) next.password = undefined;
    if (b.clearToken) next.token = undefined;
    db.upsertSource(next);
    setSourceUsers(id, (b as { users?: unknown }).users);
    library.reload();
    // Test innloggingen med en gang, så appen kan si om det virker.
    let status: { ok: boolean; message?: string } = { ok: false, message: 'Av' };
    if (next.enabled) {
      try {
        const r = await Promise.race([library.source(next.id).ping(), new Promise<never>((_, rej) => setTimeout(() => rej(new Error('svarte ikke i tide')), 8000))]);
        status = { ok: true, message: typeof r === 'string' ? r : undefined };
      } catch (err) {
        status = { ok: false, message: (err as Error).message };
      }
    }
    return { source: publicSource(next), status };
  });

  app.delete('/api/sources/:id', async (req, reply) => {
    requireAdmin(req);
    db.deleteSource((req.params as { id: string }).id);
    library.reload();
    reply.status(204).send();
  });

  // ---------- bibliotek ----------
  // ---------- sjangre (Søk: fargerike fliser) ----------
  app.get('/api/genres', async () => ({ genres: await genres.list() }));
  app.get('/api/genres/:name', async (req) => {
    const g = await genres.get(decodeURIComponent((req.params as { name: string }).name));
    if (!g) throw new HttpError(404, 'Fant ikke sjangeren');
    return g;
  });

  app.get('/api/home', async (req) => {
    const [recent, random, playlists] = await Promise.all([lib(req).recentAlbums(16), lib(req).randomAlbums(12), myPlaylists(me(req))]);
    const mostPlayed = mostPlayedAlbums(db, me(req).id, 18).map((r) => ({
      id: r.album_id, sourceId: r.source_id, title: r.album, artist: r.artist, coverId: r.cover_id ?? undefined, plays: r.n,
    }));
    const warnings = [...recent.warnings, ...random.warnings, ...playlists.warnings];

    // Snarveiene øverst: sanger, ikke album. Det du spiller mest, så favorittene dine, så sanger
    // fra nylig lagt til, til det er 27 (3 sider à 3 × 3).
    const played: Track[] = mostPlayedTracks(db, me(req).id, 80).map((r) => ({
      id: r.track_id, sourceId: r.source_id, title: r.title, artist: r.artist, album: r.album ?? undefined,
      albumId: r.album_id ?? undefined, coverId: r.cover_id ?? undefined, durationMs: r.duration_ms ?? undefined,
    } as Track));
    // Rekkefølgen fra anbefalingsmotoren: det du liker nå (tid på døgnet, hopp trukket fra), med variasjon.
    const kjenteNa = anbefaler.anbefal(me(req).id, [...played, ...(db.favorites(me(req).id) as Track[])], {
      antall: 27, modus: 'til-deg', andelKjent: 1, ikkeIgjenTimer: 0, maksPerArtist: 4, utforsk: 0.03,
    });
    let quick: Track[] = kjenteNa.map((f) => f.sang);
    if (quick.length < 27) {
      const fill = await soft(
        Promise.all(recent.albums.slice(0, 9).map((al) => lib(req).source(splitId(al.id).sourceId).album(splitId(al.id).id).catch(() => null))),
        4000,
        [],
      );
      for (const full of fill) quick.push(...(full?.tracks.slice(0, 3) ?? []));
    }
    quick = quick.filter((t, i, arr) => t.id && arr.findIndex((x) => x.id === t.id) === i).slice(0, 27);
    quick = await fillCovers(quick);

    // Hyllene under (som i Spotify): bygd på det du faktisk hører på, fra ditt eget bibliotek.
    const uid = me(req).id;
    const jumpBackIn = recentlyPlayedAlbums(db, uid, 12).map((r) => ({
      id: r.album_id, sourceId: r.source_id, title: r.album, artist: r.artist, coverId: r.cover_id ?? undefined,
    }));
    const favoriteArtists = (
      await soft(Promise.all(
        topArtists(db, uid, 8).map(async (a) => {
          const hit = await lib(req).search(a.artist, 5).catch(() => null);
          const artist = hit?.artists.find((x) => normalize(x.name) === normalize(a.artist));
          return artist ? { ...artist, coverId: artist.coverId ?? a.cover_id ?? undefined } : null;
        }),
      ), 4000, [])
    ).filter((x): x is NonNullable<typeof x> => Boolean(x));
    let moreLike: { artist: (typeof favoriteArtists)[number]; albums: typeof recent.albums } | null = null;
    if (favoriteArtists[0]) {
      const fa = favoriteArtists[0];
      const full = await soft(lib(req).source(fa.sourceId).artist(splitId(fa.id).id).catch(() => null), 4000, null);
      const seen = new Set(jumpBackIn.map((a) => a.id));
      const albums = (full?.albums ?? []).filter((a) => !seen.has(a.id)).slice(0, 12);
      if (albums.length) moreLike = { artist: fa, albums };
    }
    const likedAlbums = (db.favorites(uid) as Track[])
      .filter((t) => t.albumId)
      .filter((t, i, arr) => arr.findIndex((x) => x.albumId === t.albumId) === i)
      .slice(0, 12)
      .map((t) => ({ id: t.albumId!, sourceId: t.sourceId, title: t.album ?? t.title, artist: t.artist, coverId: t.coverId }));

    // «Glemte favoritter»: favoritter du ikke har spilt de siste 60 dagene, de du likte best først.
    const forgotten = somSanger(anbefaler.anbefal(uid, db.favorites(uid) as Track[], { antall: 12, modus: 'glemt', andelKjent: 1, maksPerArtist: 3 }));

    return {
      quickTracks: markStarred(req, quick),
      forgotten: markStarred(req, forgotten),
      jumpBackIn,
      favoriteArtists,
      moreLike,
      likedAlbums,
      recentlyAdded: recent.albums,
      mostPlayed,
      random: random.albums,
      playlists: playlists.playlists,
      warnings: dedupeWarnings(warnings),
    };
  });

  // ---------- topplister ----------
  const ytReady = () => ytEnabled();

  // Oversikt til Hjem: navn, farge, omslag og de tre første artistene. Lister som ikke kan hentes, utelates.
  app.get('/api/charts', async () => {
    if (!ytReady()) return { charts: [] };
    const all = await Promise.all(
      CHARTS.map((c) =>
        Promise.race([chartOf(c.id), new Promise<null>((r) => setTimeout(() => r(null), 10_000))]).catch(() => null),
      ),
    );
    return {
      charts: all
        .filter((c): c is Chart => Boolean(c?.items.length))
        .map((c) => ({
          id: c.id, name: c.name, color: c.color,
          covers: c.items.slice(0, 4).map((i) => i.thumbnail).filter(Boolean),
          artists: [...new Set(c.items.slice(0, 8).map((i) => i.artist))].slice(0, 3),
          top: c.items.slice(0, 10),
        })),
    };
  });

  // Hele lista, sammenlignet med biblioteket: det du har kan spilles, resten kan lastes ned.
  const chartMatches = new Map<string, { at: number; have: Map<number, Track> }>();
  app.get('/api/charts/:id', async (req) => {
    if (!ytReady()) throw new HttpError(400, 'Topplister krever at søk i YouTube Music er slått på');
    const chart = await chartOf((req.params as { id: string }).id).catch((e: Error) => {
      throw new HttpError(502, e.message);
    });
    let m = chartMatches.get(chart.id);
    if (!m || m.at !== chart.fetchedAt) {
      const have = new Map<number, Track>();
      const items = [...chart.items];
      // Noen få søk om gangen, så Navidrome ikke får 100 forespørsler samtidig.
      const worker = async () => {
        for (let it = items.shift(); it; it = items.shift()) {
          const r = await lib(req).search(it.title, 6).catch(() => null);
          const t = r?.tracks.find((x) => normalize(x.title) === normalize(it.title) && normalize(it.artist).split(' ').some((w) => w.length > 2 && normalize(x.artist).includes(w)));
          if (t) have.set(it.rank, t);
        }
      };
      await Promise.all(Array.from({ length: 6 }, worker));
      m = { at: chart.fetchedAt, have };
      chartMatches.set(chart.id, m);
    }
    const requested = db.requestedUrls();
    const tracks = markStarred(req, [...m.have.values()]);
    const byId = new Map(tracks.map((t) => [t.id, t]));
    return {
      id: chart.id, name: chart.name, color: chart.color, fetchedAt: new Date(chart.fetchedAt).toISOString(),
      items: chart.items.map((i) => {
        const t = m!.have.get(i.rank);
        return { ...i, have: Boolean(t), track: t ? byId.get(t.id) : undefined, requested: !t && requested.has(i.url) };
      }),
    };
  });

  // Det utvidede søket deler det korte bibliotekoppslaget med første treff.
  const raskeSok = new Map<string,{at:number; data:ReturnType<Library['search']>}>();
  app.get('/api/search', async (req) => {
    const { q = '', limit = '20', remote = 'true' } = req.query as Record<string, string>;
    const query = q.trim();
    if (query.length < 1) return { tracks: [], albums: [], artists: [], remote: [], warnings: [] };
    const bibliotek = lib(req);
    const antall = Math.min(Number(limit) || 20,50);
    const k = JSON.stringify([me(req).id,bibliotek.enabled().map(s=>s.config.id),query,antall]);
    const tid = Date.now();
    for (const [key,value] of raskeSok) if (tid - value.at > 1500) raskeSok.delete(key);
    let data = remote !== 'false' ? raskeSok.get(k)?.data : undefined;
    if (!data) {
      data = bibliotek.search(query,antall);
      if (remote === 'false' && raskeSok.size < 128) {
        raskeSok.set(k,{at:tid,data});
        data.catch(()=>raskeSok.delete(k));
      }
    }
    // Egen kopi: treff og varsler legges til under, og svaret deles med andre søk.
    const delt = await data;
    const local = { ...delt, tracks: [...delt.tracks], warnings: [...delt.warnings] };
    let remoteItems: RemoteItem[] = [];
    let playlists: RemotePlaylist[] = [];
    let artist: ArtistView | null = null;
    // YouTube Music i søket trenger ikke Yubal: sangene spilles rett fra YouTube (yt-dlp, /api/yt/stream).
    // Yubal trengs bare for å laste dem ned til biblioteket.
    if (remote !== 'false' && ytEnabled() && query.length >= 2) {
      const have = new Set<string>([
        ...local.tracks.map((t) => `${normalize(t.artist)}|${normalize(t.title)}`),
        ...local.albums.map((a) => `${normalize(a.artist)}|${normalize(a.title)}`),
      ]);
      const timeout = <T,>(p: Promise<T>) => new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('YouTube Music svarte ikke')), 9000);
        p.then(resolve, reject).finally(() => clearTimeout(timer));
      });
      const [found, disc, pls] = await Promise.allSettled([timeout(ytSearch(query, have)), timeout(ytArtist(query)), timeout(ytPlaylists(query))]);
      if (pls.status === 'fulfilled' && pls.value) playlists = pls.value;
      if (found.status === 'fulfilled') remoteItems = found.value;
      else {
        app.log.warn({ ytmusic: (found.reason as Error).message }, 'Søk i YouTube Music feilet');
        local.warnings.push({ sourceId: 'ytmusic', message: (found.reason as Error).message });
      }
      if (disc.status === 'fulfilled' && disc.value) artist = await matchDiscography(req, disc.value, local);
      // Sanger fra YouTube som du allerede har (f.eks. lastet ned av Yubal fra YT-spillelisten din), men som
      // ikke kom med i bibliotekssøket fordi du skrev annerledes (feilstaving o.l.): søk etter YouTube-tittelen
      // i biblioteket og vis din egen kopi i stedet for nedlastingsknappen.
      const loose = (x: string | undefined) => normalize(String(x ?? '').replace(/\(.*?\)|\[.*?\]|- .*$/g, ''));
      const same = (t: Track, r: RemoteItem) => {
        const a = loose(t.title), b = loose(r.title);
        const ta = normalize(t.artist), ra = normalize(r.artist);
        return Boolean(a && b && a === b && ta && ra && (ta.includes(ra) || ra.includes(ta)));
      };
      const songs = remoteItems.filter((r) => r.kind === 'song').slice(0, 8);
      const matches = await soft(Promise.all(songs.map(async (r) => {
        const kjent = local.tracks.find(t => same(t, r));
        if (kjent) return { r, t: kjent };
        const res = await lib(req).search(r.title.replace(/\(.*?\)|\[.*?\]/g, '').trim(), 8).catch(() => null);
        return { r, t: res?.tracks.find((t) => same(t, r)) ?? null };
      })), 4000, []);
      const ids = new Set(local.tracks.map((t) => t.id));
      for (const { r, t } of matches) {
        if (!t) continue;
        remoteItems = remoteItems.filter((x) => x !== r);
        if (!ids.has(t.id)) { ids.add(t.id); local.tracks.unshift(t); }
      }
    }
    const requested = db.requestedUrls();
    warmImages(remoteItems.map((r) => r.thumbnail), 160);
    return {
      ...local,
      tracks: markStarred(req, local.tracks),
      remote: remoteItems.map((r) => ({ ...r, requested: requested.has(r.url) })),
      /** Offentlige spillelister på YouTube Music. */
      playlists,
      artist,
      warnings: dedupeWarnings(local.warnings),
    };
  });

  // En offentlig YouTube Music-spilleliste: sangene, merket med det du allerede har.
  app.get('/api/yt/playlist/:id', async (req) => {
    if (!ytReady()) throw new HttpError(400, 'Krever at søk i YouTube Music er slått på');
    const id = (req.params as { id: string }).id;
    if (!/^[\w-]{10,64}$/.test(id)) throw new HttpError(400, 'Ugyldig spilleliste');
    const p = await ytPlaylistGet(id).catch((e: Error) => { throw new HttpError(502, e.message); });
    const requested = db.requestedUrls();
    const items = (await matchSongs(p.items)).map((i) => ({ ...i, requested: requested.has(i.url) }));
    return { ...p, items, requested: requested.has(p.url) };
  });

  app.get('/api/albums/:id', async (req) => {
    const raw = (req.params as { id: string }).id;
    const { artist, web } = req.query as Record<string, string>;
    const { sourceId, id } = splitId(artist ? paths.resolve(artist, raw) : raw);
    const album = await lib(req).source(sourceId).album(id);
    const result = { ...album, tracks: markStarred(req, album.tracks) };
    return web === '1' ? { ...result, ...paths.album(result) } : result;
  });

  const delArtist = delOppslag<ArtistWithAlbums>();
  app.get('/api/artists/:id', async (req) => {
    const raw = (req.params as { id: string }).id;
    const { sourceId, id } = splitId(raw.includes(':') ? raw : paths.resolve(raw));
    const kilde = lib(req).source(sourceId);
    const artist = await delArtist(kilde, id, () => kilde.artist(id));
    // Med YouTube Music i søket på: hele katalogen fra YouTube Music (bilde, populære sanger, album og singler),
    // merket med hva du har. Ellers bare det som ligger i biblioteket.
    let discography: ArtistView | null = null;
    // fast=1: bare det som ligger i biblioteket (svarer med en gang; appen henter katalogen etterpå).
    const fast = (req.query as Record<string, string>).fast === '1';
    if (!fast && ytEnabled()) {
      const disc = await Promise.race([
        ytArtist(artist.name).catch(() => null),
        new Promise<null>((res) => setTimeout(() => res(null), 9000)),
      ]);
      if (disc) {
        const local: SearchResult = { tracks: [], albums: artist.albums, artists: [{ ...artist, albums: undefined } as never] };
        discography = await matchDiscography(req, disc, local);
        warmImages([disc.artist.thumbnail], 900);
        warmImages([...disc.songs, ...disc.albums, ...disc.singles].map((x) => x.thumbnail), 160);
        warmImages([...disc.albums, ...disc.singles].map((x) => x.thumbnail), 400);
      }
    }
    // Det du selv har hørt på artisten (fra Klang-loggen, bare din bruker).
    const listening = db.artistPlays(me(req).id, artist.name);
    const webPath = (req.query as Record<string, string>).web === '1' ? paths.artist(artist.name, artist.id) : undefined;
    return { ...artist, discography, listening, webPath };
  });

  // «Lignende artister» nederst på artistsiden: fra kilden (de du har) og YouTube Music («Fans liker også»).
  // Har du artisten, åpnes din side; ellers YouTube Music-siden.
  app.get('/api/artists/:id/similar', async (req) => {
    const { sourceId, id } = splitId((req.params as { id: string }).id);
    const name = String((req.query as Record<string, string>).name ?? '');
    const src = lib(req).source(sourceId);
    const out: { name: string; id?: string; coverId?: string; thumbnail?: string }[] = [];
    const seen = new Set<string>();
    const push = (x: { name: string; id?: string; coverId?: string; thumbnail?: string }) => {
      const k = normalize(x.name);
      if (!k || seen.has(k) || k === normalize(name)) return;
      seen.add(k);
      out.push(x);
    };
    const [mine, rel] = await Promise.all([
      src.similarArtists ? soft(src.similarArtists(id, 15).catch(() => [] as Artist[]), 6000, [] as Artist[]) : Promise.resolve([] as Artist[]),
      name && ytEnabled() ? soft((deps.artistRelated ?? artistRelated)(name).catch(() => null), 8000, null) : Promise.resolve(null),
    ]);
    for (const a of mine) push({ name: a.name, id: a.id, coverId: a.coverId });
    const yt = rel?.similarArtists ?? (rel?.similar ?? []).map((n) => ({ name: n, thumbnail: undefined as string | undefined }));
    const local = await soft(Promise.all(yt.slice(0, 15).map((x) => lib(req).search(x.name, 5).then((r) => r.artists.find((a) => normalize(a.name) === normalize(x.name)) ?? null).catch(() => null))), 6000, []);
    yt.slice(0, 15).forEach((x, i) => {
      const hit = local[i];
      push(hit ? { name: hit.name, id: hit.id, coverId: hit.coverId, thumbnail: x.thumbnail } : { name: x.name, thumbnail: x.thumbnail });
    });
    return { artists: out.slice(0, 15) };
  });

  // Radio / start miks / autospill (som radio i Spotify og YouTube Music): kandidater fra kilden
  // («lignende sanger»), artisten, sjangeren, lignende artister (fra kilden og YouTube Music, slått opp
  // i ditt eget bibliotek) og din egen historikk, men bare det som passer frøet. Anbefalingsmotoren velger
  // og ordner: samme stemning som frøet, mest nytt for deg, ikke de du har hørt mest i det siste, ikke
  // samme artist på rad og ingen sang du nettopp har hørt. `?utforsk=0|1|2` er Kjent / Balansert / Utforsk.
  app.get('/api/mix/:id', async (req) => {
    const full = (req.params as { id: string }).id;
    const { sourceId, id } = splitId(full);
    const q = req.query as Record<string, string>;
    const uid = me(req).id;
    const niva = radioNivaFra(q.utforsk);
    const antall = 50;
    // Sanger fra YouTube Music (strømmet) har ingen kilde her: da blir miksen bygget fra artisten og sjangeren.
    let src: ReturnType<typeof library.source> | null = null;
    try { src = lib(req).source(sourceId); } catch { src = null; }
    const kjente = anbefaler.kjente(uid).filter((t) => t.sourceId !== 'podcast');
    const kjent = kjente.find((t) => t.id === full);
    const fro: Track = {
      id: full, sourceId, title: q.title || kjent?.title || '', artist: q.artist || kjent?.artist || '',
      genre: q.genre || kjent?.genre || undefined, year: Number(q.year) || kjent?.year || undefined,
    };
    const artistNavn = fro.artist ? mainArtist(fro.artist) : '';
    const artistKey = normalize(artistNavn);
    const artistSok = artistNavn ? lib(req).search(artistNavn, 40).catch(() => null) : Promise.resolve(null);

    // Lignende artister: fra kilden (Navidrome/Last.fm) og fra YouTube Music («Fans liker også»).
    // Hver kjede har sin egen tidsgrense, så radioen aldri venter mer enn noen sekunder.
    const fraKilden = (async () => {
      const r = await soft(artistSok, 4000, null);
      const a = r?.artists.find((x) => normalize(x.name) === artistKey);
      if (!a) return [] as string[];
      const s = lib(req).source(a.sourceId);
      if (!s.similarArtists) return [] as string[];
      const sim = await s.similarArtists(splitId(a.id).id, 12).catch(() => [] as Artist[]);
      return sim.map((x) => x.name);
    })();
    // YouTube Music: frøartistens populære sanger og «Fans liker også». Samme kall gir begge (huskes en uke).
    const ytPa = Boolean(artistNavn) && ytEnabled();
    const relatert = deps.artistRelated ?? artistRelated;
    const relFro = ytPa ? relatert(artistNavn).catch(() => null) : Promise.resolve(null);
    const fraYt = relFro.then((r) => r?.similarArtists?.map((x) => x.name) ?? r?.similar ?? []);
    const lignendeArtister = (async () => {
      const [a, b] = await Promise.all([soft(fraKilden, 5000, [] as string[]), soft(fraYt, 5000, [] as string[])]);
      // Fletter de to listene, så begge kildene får plass blant de første.
      const navn: string[] = [];
      for (let i = 0; i < Math.max(a.length, b.length); i++) navn.push(...[a[i], b[i]].filter((x): x is string => Boolean(x)));
      const unike = [...new Map(navn.map((n) => [normalize(mainArtist(n)), mainArtist(n)] as const)).entries()]
        .filter(([k]) => k && k !== artistKey)
        .slice(0, 10);
      // Slå dem opp i biblioteket ditt. Ta noen tilfeldige sanger per artist, ikke alltid de samme.
      const funn = await soft(Promise.all(unike.map(async ([k, n], rang) => {
        const r = await lib(req).search(n, 20).catch(() => null);
        const mine = (r?.tracks ?? []).filter((t) => normalize(mainArtist(t.artist)) === k);
        return { k, rang, alle: mine, sanger: [...mine].sort(() => Math.random() - 0.5).slice(0, 4) };
      })), 3000, []);
      return { artister: new Set(unike.map(([k]) => k)), funn };
    })();

    // Sanger du ikke har, rett fra YouTube Music (som radio i Spotify og YouTube): frøartistens populære
    // sanger og de populære sangene til noen lignende artister. Flere på Utforsk, ingen på Kjent.
    const ytSanger = (async (): Promise<Kandidat<Track>[]> => {
      if (!ytPa) return [];
      const start = Date.now();
      const r = await soft(relFro, 5000, null);
      const ut: Kandidat<Track>[] = [];
      for (const s of (r?.songs ?? []).slice(0, 10)) {
        const t = ytSpor(s);
        if (t) ut.push({ ...t, kilde: 'artist', likhet: 0.5 });
      }
      const navn = (r?.similarArtists?.map((x) => x.name) ?? r?.similar ?? []).slice(0, ([0, 3, 6] as const)[niva]);
      const rest = Math.max(500, 7000 - (Date.now() - start));
      const andre = await Promise.all(navn.map((n) => soft(relatert(n).catch(() => null), rest, null)));
      andre.forEach((a, rang) => {
        for (const s of (a?.songs ?? []).slice(0, 5)) {
          const t = ytSpor(s);
          if (t) ut.push({ ...t, kilde: 'utforsk', likhet: Math.max(0.4, 0.7 - 0.04 * rang) });
        }
      });
      return ut;
    })();

    const [lignende, fraArtist, fraSjanger, naboer, fraYtMusic] = await Promise.all([
      src?.similar ? soft(src.similar(id, 80).catch(() => [] as Track[]), 6000, [] as Track[]) : Promise.resolve([] as Track[]),
      soft(artistSok.then((r) => r?.tracks ?? []), 5000, [] as Track[]),
      fro.genre ? soft(sangerISjanger(req, fro.genre, fro.year), 5000, [] as Track[]) : Promise.resolve([] as Track[]),
      soft(lignendeArtister, 8000, { artister: new Set<string>(), funn: [] }),
      soft(ytSanger, 8000, [] as Kandidat<Track>[]),
    ]);
    // Kjente sanger: ikke hele historikken, bare de som passer frøet (samme eller lignende artist,
    // samme sjanger), og et begrenset antall. Ellers blir radioen de du har hørt mest.
    const g = sjangerNokkel(fro.genre);
    const passer = kjente
      .filter((t) => {
        const a = artistNokkel(t.artist);
        return a === artistKey || naboer.artister.has(a) || (g && sjangerNokkel(t.genre) === g);
      })
      .sort(() => Math.random() - 0.5)
      .slice(0, 60);
    const kandidater: Kandidat<Track>[] = [
      ...lignende.map((t, i) => ({ ...t, kilde: 'lignende' as const, likhet: 1 - (0.6 * i) / Math.max(1, lignende.length) })),
      ...fraArtist.filter((t) => normalize(mainArtist(t.artist)) === artistKey).map((t) => ({ ...t, kilde: 'artist' as const, likhet: 0.5 })),
      ...naboer.funn.flatMap((f) => f.sanger.map((t) => ({ ...t, kilde: 'utforsk' as const, likhet: Math.max(0.45, 0.75 - 0.03 * f.rang) }))),
      ...fraSjanger.map((t) => ({ ...t, kilde: 'sjanger' as const })),
      ...anbefaler.hortSammen(uid, [fro], 40).map((t) => ({ ...t, kilde: 'historikk' as const })),
      ...passer.map((t) => ({ ...t, kilde: 'historikk' as const })),
    ];
    // Har du sangen selv, brukes din versjon: YouTube-sanger som finnes i biblioteket ditt, tas ikke med.
    const egne = new Set([fro, ...kandidater, ...fraArtist, ...naboer.funn.flatMap((f) => f.alle)].filter((t) => !erYt(t)).map((t) => losNokkel(t.artist, t.title)));
    const ytNye = fraYtMusic.filter((t) => !egne.has(losNokkel(t.artist, t.title)));
    // Egne sanger først, så vinner de når samme sang finnes begge steder.
    const unike = lib(req).dedupeTracks([...kandidater, ...ytNye]) as Kandidat<Track>[];
    const valgt = anbefaler.anbefal(uid, unike, { antall: antall + 15, modus: 'radio', fro: [fro], utelat: new Set([full]), ...radioNiva(niva, antall) });
    // Ikke la YouTube-sangene ta over: høyst en andel av lista (ingen på Kjent). Er biblioteket tynt for
    // frøet (eller frøet selv er fra YouTube), fyller YouTube på, så radioen ikke blir kort.
    const antEgne = valgt.filter((f) => !erYt(f.sang)).length;
    let tak = Math.round(antall * ([0, 0.16, 0.3] as const)[niva]);
    if (sourceId === 'youtube' || antEgne < 20) tak = Math.max(tak, Math.min(antall - Math.min(antEgne, antall), niva === 0 ? 5 : 25));
    let antYt = 0;
    const ut = spreArtister(valgt.filter((f) => !erYt(f.sang) || antYt++ < tak).slice(0, antall), (f) => artistNokkel(f.sang.artist));
    const sanger = somSanger(ut).map((t) => (erYt(t) ? medYtAdresse(t) : t));
    warmImages(sanger.filter(erYt).map((t) => t.coverId), 160);
    return { tracks: markStarred(req, sanger) };
  });

  // Bla gjennom hele biblioteket (Artister / Album med A–Å). Store lister, så de huskes i 10 minutter
  // per sett med kilder brukeren har tilgang til.
  const browseCache = new Map<string, { at: number; v: Promise<unknown> }>();
  const browse = <T,>(req: Parameters<typeof lib>[0], what: string, load: () => Promise<T>): Promise<T> => {
    const key = `${what}:${lib(req).enabled().map((s) => s.config.id).join(',')}`;
    const hit = browseCache.get(key);
    if (hit && Date.now() - hit.at < 10 * 60_000) return hit.v as Promise<T>;
    const v = load();
    browseCache.set(key, { at: Date.now(), v });
    v.catch(() => browseCache.delete(key));
    return v;
  };
  app.get('/api/browse/artists', async (req) => browse(req, 'artists', () => lib(req).allArtists()));
  app.get('/api/browse/albums', async (req) => browse(req, 'albums', () => lib(req).allAlbums()));
  app.get('/api/browse', async (req) => {
    const [artists, albums, pls, gen] = await Promise.all([
      soft(browse(req, 'artists', () => lib(req).allArtists()), 8000, null),
      soft(browse(req, 'albums', () => lib(req).allAlbums()), 8000, null),
      myPlaylists(me(req)).catch(() => null),
      genres.list().catch(() => null),
    ]);
    return {
      artists: artists?.artists.length ?? null,
      albums: albums?.albums.length ?? null,
      playlists: pls?.playlists.length ?? null,
      genres: gen?.length ?? null,
    };
  });

  // Albumene i biblioteket, nyeste først (Bibliotek-fanen).
  app.get('/api/albums', async (req) => {
    const limit = Math.min(Number((req.query as Record<string, string>).limit) || 120, 500);
    return lib(req).recentAlbums(limit);
  });

  // Hver bruker har sine egne spillelister: de du har laget i appen. Lister uten eier (fra før, eller laget
  // direkte i Navidrome/Jellyfin) hører til admin.
  const canSee = (u: { id: number; role: string }, playlistId: string, owners = db.playlistOwners()) => {
    const o = owners.get(playlistId);
    return o === undefined ? u.role === 'admin' : o === u.id;
  };
  const myPlaylists = async (u: { id: number; role: string }) => {
    const r = await library.forUser(u.id).playlists();
    const owners = db.playlistOwners();
    return { ...r, playlists: r.playlists.filter((p) => canSee(u, p.id, owners)) };
  };
  app.get('/api/playlists', async (req) => myPlaylists(me(req)));

  // ---------- anbefalingsmotoren (server/src/anbefal) ----------
  // Én felles motor, men hver bruker har sin egen smaksprofil (egne avspillinger, favoritter og
  // spillelister). Spillelistene hentes i bakgrunnen og huskes en halvtime.
  const anbefaler = new Anbefaler(db, {
    spillelister: async (uid) => {
      const user = db.getUser(uid);
      const { playlists } = await myPlaylists({ id: uid, role: user?.role ?? (uid === 1 ? 'admin' : 'user') });
      const ulib = library.forUser(uid);
      return Promise.all(
        playlists.filter((p) => !p.smart).slice(0, 30).map((p) =>
          ulib.source(p.sourceId).playlist(p.id.slice(p.sourceId.length + 1)).then((x) => x.tracks).catch(() => [] as Track[]),
        ),
      );
    },
  });
  /** En sang fra YouTube Music som appen kan spille direkte (samme form som YouTube-treffene i søket). */
  const ytSpor = (s: RemoteItem): Track | null => {
    const vid = s.kind === 'song' ? videoIdOf(s.url) : null;
    if (!vid) return null;
    return medYtAdresse({ id: `youtube:${vid}`, sourceId: 'youtube', title: s.title, artist: s.artist, durationMs: s.durationMs ?? undefined, coverId: s.thumbnail });
  };
  const erYt = (t: { id: string; sourceId?: string }) => t.sourceId === 'youtube' || t.id.startsWith('youtube:');
  /** Relativ lydadresse; appen legger til serveren og innloggingsnøkkelen. */
  const medYtAdresse = (t: Track): Track => (t.url ? t : { ...t, url: `/api/yt/stream/${t.id.replace(/^youtube:/, '')}` });
  /** Løsere nøkkel for «har du denne selv»: tittel uten parenteser og « - Remastered» o.l. */
  const losNokkel = (artist: string, title: string) => sangNokkel(artist, title.replace(/\(.*?\)|\[.*?\]|\s-\s.*$/g, ''));
  /** Forslag som `Track` med grunnen i `reason` (appen viser den der den viser grunner). */
  const somSanger = (f: Forslag<Track>[]): Track[] => f.map((x) => ({ ...x.sang, reason: x.grunn }) as Track);
  /** Sanger fra en sjanger: noen tilfeldige album fra sjangeren (helst fra samme tiår som frøet). */
  const sangerISjanger = async (req: FastifyRequest, genre: string, year?: number, maks = 6): Promise<Track[]> => {
    const g = await genres.get(genre).catch(() => null);
    if (!g) return [];
    const mine = new Set(lib(req).enabled().map((x) => x.config.id));
    const albums = g.albums
      .filter((a) => mine.has(a.sourceId))
      .map((a) => ({ a, r: Math.random() + (year && a.year ? Math.exp(-Math.abs(a.year - year) / 8) : 0.3) }))
      .sort((x, y) => y.r - x.r)
      .slice(0, maks)
      .map((x) => x.a);
    const full = await Promise.all(albums.map((a) => lib(req).source(a.sourceId).album(splitId(a.id).id).catch(() => null)));
    return full.flatMap((al) => (al?.tracks ?? []).map((t) => ({ ...t, year: t.year ?? al?.year })));
  };

  /** Samme sang kan ligge i flere kilder: finn id-en i kilden spillelisten ligger i. */
  const idIn = (sourceId: string, ids: string[]) => ids.find((x) => splitId(x).sourceId === sourceId);

  // Hvilke spillelister en sang ligger i (for «Legg til i spilleliste»).
  app.get('/api/playlists/containing', async (req) => {
    const ids = String((req.query as Record<string, string>).ids ?? '').split(',').filter(Boolean);
    const { playlists } = await myPlaylists(me(req));
    const hits = await Promise.all(
      playlists.map(async (p) => {
        const { sourceId, id } = splitId(p.id);
        const src = lib(req).source(sourceId);
        if (!src.addToPlaylist || !idIn(sourceId, ids)) return null;
        const full = await src.playlist(id).catch(() => null);
        return full?.tracks.some((t) => ids.includes(t.id)) ? p.id : null;
      }),
    );
    // En sang fra YouTube Music kan legges i alle spillelistene dine (den kommer inn når den er lastet ned).
    const yt = ids.length > 0 && ids.every((x) => x.startsWith('youtube:'));
    return {
      containing: hits.filter(Boolean),
      editable: playlists.filter((p) => lib(req).source(splitId(p.id).sourceId).addToPlaylist && (yt || idIn(p.sourceId, ids))).map((p) => p.id),
    };
  });

  // Én aktiv jobb per bruker. Bare koblingen til lokal liste lagres permanent.
  type Job = { busy: boolean; count: number; total?: number; result?: Awaited<ReturnType<typeof reconcile>>; error?: string };
  const jobs = new Map<number,Job>();
  type Kobling = {name:string;link:string;local:string};
  function koblinger(uid:number): Kobling[] {
    const owners = db.playlistOwners();
    const saved: Kobling[] = JSON.parse(db.getSetting('listevalg.'+uid) ?? '[]');
    return saved.filter(k => owners.get(k.local) === uid);
  }
  app.get('/api/listeimport', async req => {
    const uid = me(req).id;
    const job = jobs.get(uid) ?? {busy:false,count:0};
    return job.busy ? job : {...job,links:koblinger(uid)};
  });
  app.post('/api/listeimport', async req => {
    const uid = me(req).id;
    const ref = parseList(String((req.body as { link?: string })?.link ?? ''));
    if (jobs.get(uid)?.busy) throw new HttpError(409,'En import kjører allerede.');
    const key = 'listeimport.' + uid + '.' + ref.service + '.' + ref.id;
    const mapped = db.getSetting(key);
    const previous = mapped && db.playlistOwners().get(mapped) === uid ? mapped : undefined;
    const src = lib(req).enabled().filter(s => s.createPlaylist && s.addToPlaylist && (!previous || s.config.id === splitId(previous).sourceId))
      .sort((a,b) => b.config.priority - a.config.priority)[0];
    if (!src) throw new HttpError(400,'Ingen skrivbar musikkilde.');
    const job: Job = { busy:true, count:0 };
    jobs.set(uid, job);
    void readList(ref,uid).then(async list => {
      job.total = list.songs.length;
      job.result = await reconcile(list,src,previous,id => {
        db.setPlaylistOwner(id,uid);
        db.setSetting(key,id);
        const link = ref.service === 'spotify' ? 'https://open.spotify.com/playlist/' + ref.id : 'https://www.youtube.com/playlist?list=' + ref.id;
        const saved = koblinger(uid).filter(k => k.link !== link);
        db.setSetting('listevalg.'+uid,JSON.stringify([{link,name:list.name,local:id},...saved].slice(0,40)));
      }, count => { job.count = count; });
      if (job.result.added) scheduleSync();
    }).catch(e => {
      job.error = e instanceof HttpError && !job.total ? e.message : 'Synkroniseringen ble avbrutt. Prøv samme lenke igjen.';
    }).finally(() => {
      job.busy = false;
      setTimeout(() => { if (jobs.get(uid) === job) jobs.delete(uid); }, 600000).unref();
    });
    return job;
  });

  app.post('/api/playlists', async (req, reply) => {
    const b = (req.body ?? {}) as { name?: string; trackIds?: string[]; artist?: string };
    if (b.artist) predictFromPlaylist(b.artist, me(req).id);
    const name = (b.name ?? '').trim();
    if (!name) throw new HttpError(400, 'Spillelisten må ha et navn');
    const ids = (b.trackIds ?? []).filter((x) => !x.startsWith('youtube:'));
    // Lag den i kilden der sangen finnes (Navidrome først).
    const order = lib(req).enabled().filter((s) => s.createPlaylist).sort((a, b2) => b2.config.priority - a.config.priority);
    const src = order.find((s) => !ids.length || idIn(s.config.id, ids)) ;
    if (!src) throw new HttpError(400, 'Ingen av kildene dine støtter nye spillelister for denne sangen');
    const local = ids.length ? [splitId(idIn(src.config.id, ids)!).id] : [];
    const p = await src.createPlaylist!(name, local);
    db.setPlaylistOwner(p.id, me(req).id);
    scheduleSync();
    reply.status(201);
    return { playlist: p };
  });

  app.delete('/api/playlists/:id', async (req) => {
    const full = (req.params as { id: string }).id;
    const user = me(req);
    if (!canSee(user, full)) throw new HttpError(404, 'Fant ikke spillelisten');
    const { sourceId, id } = splitId(full);
    const src = lib(req).source(sourceId);
    // Sjekk mot selve kildens spillelister. Jellyfin bruker samme slettesti for alle medietyper.
    const liste = (await src.playlists()).find(p => p.id === full);
    if (!liste || !canSee(user, full)) throw new HttpError(404, 'Fant ikke spillelisten');
    if (liste.smart || !src.deletePlaylist) throw new HttpError(403, 'Denne spillelisten kan ikke slettes');
    await src.deletePlaylist(id);
    db.forgetPlaylist(full);
    return { ok: true };
  });

  app.post('/api/playlists/:id/tracks', async (req) => {
    if (!canSee(me(req), (req.params as { id: string }).id)) throw new HttpError(403, 'Dette er ikke din spilleliste');
    const { sourceId, id } = splitId((req.params as { id: string }).id);
    const b = (req.body ?? {}) as { add?: string[]; remove?: string[]; artist?: string };
    if (b.add?.length && b.artist) predictFromPlaylist(b.artist, me(req).id);
    const src = lib(req).source(sourceId);
    if (!src.addToPlaylist || !src.removeFromPlaylist) throw new HttpError(400, 'Denne kilden støtter ikke endring av spillelister');
    const add = b.add?.length ? idIn(sourceId, b.add) : undefined;
    const remove = b.remove?.length ? idIn(sourceId, b.remove) : undefined;
    if (b.add?.length && !add) throw new HttpError(400, `Sangen finnes ikke i ${src.config.name}`);
    if (add) await src.addToPlaylist(id, [splitId(add).id]);
    if (remove) await src.removeFromPlaylist(id, [splitId(remove).id]);
    scheduleSync();
    return { ok: true };
  });

  // Foreslåtte sanger til en spilleliste (som i Apple Music): lignende sanger fra kilden og mer fra
  // artistene i lista, pluss det du selv hører sammen med sangene i den. Motoren velger det som passer
  // stemningen i lista. Bare sanger fra samme kilde, så de kan legges til.
  app.get('/api/playlists/:id/suggestions', async (req) => {
    const full = (req.params as { id: string }).id;
    // Som /api/playlists/:id: bare dine egne lister (forslagene røper hva som ligger i lista).
    if (!canSee(me(req), full)) throw new HttpError(404, 'Fant ikke spillelisten');
    const { sourceId, id } = splitId(full);
    const uid = me(req).id;
    const src = lib(req).source(sourceId);
    const pl = await src.playlist(id);
    const shuffle = <T,>(a: T[]) => a.map((x) => [Math.random(), x] as const).sort((p, q) => p[0] - q[0]).map((x) => x[1]);
    // Tom liste: ta utgangspunkt i det du hører mest på (fra samme kilde).
    const seeds: Track[] = pl.tracks.length
      ? shuffle(pl.tracks).slice(0, 25)
      : mostPlayedTracks(db, uid, 8).filter((r) => r.source_id === sourceId).map((r) => ({ id: r.track_id, sourceId: r.source_id, title: r.title, artist: r.artist } as Track));
    const found: Kandidat<Track>[] = [];
    if (src.similar) {
      const lists = await soft(Promise.all(seeds.slice(0, 4).map((t) => src.similar!(splitId(t.id).id, 15).catch(() => [] as Track[]))), 6000, []);
      for (const l of lists) l.forEach((t, i) => found.push({ ...t, kilde: 'lignende', likhet: 1 - (0.6 * i) / Math.max(1, l.length) }));
    }
    const artists = [...new Set(seeds.map((t) => mainArtist(t.artist)))].slice(0, 4);
    const hits = await soft(Promise.all(artists.map((a) => lib(req).search(a, 15).catch(() => null))), 6000, []);
    for (const h of hits) found.push(...(h?.tracks ?? []).map((t) => ({ ...t, kilde: 'artist' as const, likhet: 0.4 })));
    found.push(...anbefaler.hortSammen(uid, seeds, 40).map((t) => ({ ...t, kilde: 'historikk' as const })));
    found.push(...anbefaler.kjente(uid).map((t) => ({ ...t, kilde: 'historikk' as const })));
    const utelat = new Set(pl.tracks.map((t) => sangNokkel(t.artist, t.title)));
    const kandidater = found.filter((t) => t.sourceId === sourceId);
    const valgt = anbefaler.anbefal(uid, kandidater, { antall: 10, modus: 'spilleliste', fro: seeds, utelat, andelKjent: 0.5, ikkeIgjenTimer: 0 });
    return { tracks: markStarred(req, somSanger(valgt)) };
  });

  app.get('/api/playlists/:id', async (req) => {
    if (!canSee(me(req), (req.params as { id: string }).id)) throw new HttpError(404, 'Fant ikke spillelisten');
    const { sourceId, id } = splitId((req.params as { id: string }).id);
    const pl = await lib(req).source(sourceId).playlist(id);
    return { ...pl, tracks: markStarred(req, pl.tracks) };
  });

  // Favoritter er personlige. Admin sine følger i tillegg stjernene i kildene (Navidrome/Jellyfin/Plex),
  // siden det er admin sin konto der.
  app.get('/api/favorites', async (req) => {
    const u = me(req);
    const local = db.favorites(u.id) as Track[];
    if (u.role !== 'admin') return { tracks: local.map((t) => ({ ...t, starred: true })), warnings: [] };
    const fromSources = await lib(req).starred();
    const seen = new Set(local.map((t) => t.id));
    const merged = [...local, ...fromSources.tracks.filter((t) => !seen.has(t.id))].map((t) => ({ ...t, starred: true }));
    return { tracks: merged, warnings: fromSources.warnings };
  });

  app.post('/api/star', async (req) => {
    const b = (req.body ?? {}) as { id?: string; on?: boolean; track?: Track };
    if (!b.id) throw new HttpError(400, 'id mangler');
    const on = b.on !== false;
    const { sourceId, id } = splitId(b.id);
    db.setFavorite(me(req).id, b.id, on ? { ...(b.track ?? {}), id: b.id, sourceId, title: b.track?.title ?? '', artist: b.track?.artist ?? '' } : null);
    if (me(req).role === 'admin') await library.source(sourceId).setStar(id, on).catch(() => undefined);
    return { ok: true };
  });

  /**
   * Legg artistens katalog fra YouTube Music ved siden av det du har: hvert album og hver sang får
   * `have` (med id-en i biblioteket ditt) eller en nedlastingsknapp i appen.
   */
  async function matchDiscography(req: FastifyRequest, disc: Discography, local: SearchResult): Promise<ArtistView> {
    const name = normalize(disc.artist.name);
    const sameArtist = (a: string) => normalize(a) === name || normalize(a).includes(name);
    // Alle albumene til artisten i biblioteket (fra alle kildene), ikke bare de som matchet søket.
    const localArtists = local.artists.filter((a) => sameArtist(a.name));
    const fromArtists = await Promise.all(
      localArtists.map((a) => lib(req).source(a.sourceId).artist(splitId(a.id).id).then((x) => x.albums).catch(() => [])),
    );
    const albums = [...local.albums.filter((a) => sameArtist(a.artist)), ...fromArtists.flat()];
    const byName = await lib(req).search(disc.artist.name, 50).catch(() => ({ tracks: [] as Track[] }));
    const tracks = [...local.tracks, ...byName.tracks].filter((t) => sameArtist(t.artist));
    const requested = db.requestedUrls();
    const same = (a: string, b: string) => {
      const x = normalize(a), y = normalize(b);
      return x === y || (Math.min(x.length, y.length) >= 4 && (x.startsWith(y) || y.startsWith(x)));
    };
    const albumItem = (r: RemoteItem) => {
      const hit = albums.find((a) => same(a.title, r.title));
      return { ...r, have: Boolean(hit), localId: hit?.id, requested: !hit && requested.has(r.url) };
    };
    const starred = markStarred(req, tracks);
    return {
      ...disc.artist,
      localId: localArtists[0]?.id,
      albums: disc.albums.map(albumItem),
      singles: disc.singles.map((r) => {
        // En singel finnes hvis du har sangen, også om den ligger på et album.
        const a = albumItem(r);
        const t = starred.find((x) => same(x.title, r.title));
        return t && !a.have ? { ...a, have: true, track: t } : a;
      }),
      songs: disc.songs.map((r) => {
        const t = starred.find((x) => same(x.title, r.title));
        return { ...r, have: Boolean(t), track: t, requested: !t && requested.has(r.url) };
      }),
    };
  }

  function markStarred(req: FastifyRequest, tracks: Track[]): Track[] {
    const u = me(req);
    const fav = db.favoriteIds(u.id);
    return tracks.map((t) => ({ ...t, starred: fav.has(t.id) || (u.role === 'admin' && Boolean(t.starred)) }));
  }

  // ---------- lyd og bilder (proxy, så appene aldri ser passordene til kildene) ----------
  /** Filendelse ut fra lydtypen, så telefonen vet hvordan en nedlastet fil skal spilles. */
  function audioExt(contentType: string | null): string {
    const t = (contentType ?? '').toLowerCase();
    if (t.includes('flac')) return 'flac';
    if (t.includes('mpeg') || t.includes('mp3')) return 'mp3';
    if (t.includes('mp4') || t.includes('m4a') || t.includes('aac') || t.includes('alac')) return 'm4a';
    if (t.includes('opus')) return 'opus';
    if (t.includes('ogg') || t.includes('vorbis')) return 'ogg';
    if (t.includes('wav')) return 'wav';
    return 'mp3';
  }

  /** Send en lokal fil med støtte for Range (spoling), som lyd. */
  async function sendFile(req: FastifyRequest, reply: FastifyReply, path: string) {
    const { size } = statSync(path);
    const type = path.endsWith('.m4a') || path.endsWith('.mp4') ? 'audio/mp4' : path.endsWith('.webm') ? 'audio/webm' : path.endsWith('.mp3') ? 'audio/mpeg' : 'application/octet-stream';
    const m = /bytes=(\d*)-(\d*)/.exec(String(req.headers.range ?? ''));
    reply.header('accept-ranges', 'bytes').header('content-type', type).header('cache-control', 'private, max-age=86400');
    if (m) {
      const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
      const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
      reply.status(206).header('content-range', `bytes ${start}-${end}/${size}`).header('content-length', String(end - start + 1));
      return reply.send(createReadStream(path, { start, end }));
    }
    reply.header('content-length', String(size));
    return reply.send(createReadStream(path));
  }

  async function pipeUpstream(req: FastifyRequest, reply: FastifyReply, up: UpstreamRequest, cacheSeconds: number, downloadName?: string, hent: typeof fetch = fetch, typeOverstyr?: string) {
    const headers: Record<string, string> = { ...up.headers };
    if (req.headers.range) headers.Range = req.headers.range;
    const ctrl = new AbortController();
    req.raw.on('close', () => ctrl.abort());
    // Kilden (Navidrome, Jellyfin …) kan henge: gi opp hvis den ikke har svart innen 30 sekunder.
    let tidenGikk = false;
    const vakt = setTimeout(() => { tidenGikk = true; ctrl.abort(); }, 30_000);
    let res: Response;
    try {
      res = await hent(up.url, { headers, signal: ctrl.signal });
    } catch (err) {
      if (tidenGikk) throw new HttpError(504, 'Kilden svarte ikke i tide');
      throw new HttpError(502, `Fikk ikke hentet fra kilden: ${(err as Error).message}`);
    } finally {
      clearTimeout(vakt);
    }
    if (!res.ok && res.status !== 206) throw new HttpError(res.status === 404 ? 404 : 502, `Kilden svarte ${res.status}`);
    reply.status(res.status);
    for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag']) {
      const v = res.headers.get(h);
      if (v) reply.header(h, v);
    }
    // Noen lagringstjenester svarer «binary/octet-stream». Da vet ikke spilleren (iOS) at det er lyd, og gir opp.
    const ct = (res.headers.get('content-type') ?? '').toLowerCase();
    if (!ct || /octet-stream/.test(ct)) {
      const sti = (() => { try { return new URL(up.url).pathname.toLowerCase(); } catch { return ''; } })();
      const gjett = /\.(mp4|m4a|aac)$/.test(sti) ? 'audio/mp4' : /\.mp3$/.test(sti) ? 'audio/mpeg' : /\.ogg$/.test(sti) ? 'audio/ogg' : /\.flac$/.test(sti) ? 'audio/flac' : null;
      if (gjett) reply.header('content-type', gjett);
    }
    if (!res.headers.get('accept-ranges')) reply.header('accept-ranges', 'bytes');
    // DLNA-spillerne: samme MIME-type som i protocolInfo (de er kresne, f.eks. audio/x-flac).
    if (typeOverstyr) reply.header('content-type', typeOverstyr);
    if (downloadName) reply.header('content-disposition', `attachment; filename="${downloadName}.${audioExt(res.headers.get('content-type'))}"`);
    reply.header('cache-control', cacheSeconds ? `private, max-age=${cacheSeconds}` : 'no-store');
    return reply.send(res.body ? Readable.fromWeb(res.body as import('node:stream/web').ReadableStream) : null);
  }

  // ---------- Lyrion: sanger den ikke kan spole i selv, får den som WAV (se lyrionSpoling.ts) ----------
  const pcmMotor = deps.lyrionPcm ?? ffmpegMotor();
  /** Per sang: må Lyrion få WAV, og hvor lang er sangen. Huskes i en time. */
  const lyrionArt = new Map<string, { at: number; sek: number | null }>();
  const fraLyrion = (req: FastifyRequest) => (req.query as Record<string, string>).lms === '1' || LYRION_UA.test(String(req.headers['user-agent'] ?? ''));
  /** Spør kilden om formatet (bare den første byten): MIME-typen, og om lengden er kjent. */
  const proveFormat = async (kilde: UpstreamRequest): Promise<{ type: string | null; lengde: boolean } | null> => {
    const ctrl = new AbortController();
    const vakt = setTimeout(() => ctrl.abort(), 15_000);
    try {
      const res = await fetch(kilde.url, { headers: { ...kilde.headers, Range: 'bytes=0-0' }, signal: ctrl.signal });
      void res.body?.cancel().catch(() => undefined);
      if (!res.ok && res.status !== 206) return null;
      const total = /\/(\d+)$/.exec(res.headers.get('content-range') ?? '')?.[1] ?? (res.status === 200 ? res.headers.get('content-length') : null);
      return { type: res.headers.get('content-type'), lengde: Number(total) > 0 };
    } catch {
      return null;
    } finally {
      clearTimeout(vakt);
    }
  };
  /** Lengden (sekunder) når Lyrion trenger WAV for å kunne spole, ellers null. */
  const lyrionWav = async (nøkkel: string, kilde: UpstreamRequest, kjentFormat?: { type: string | null; lengde: boolean }): Promise<number | null> => {
    const hit = lyrionArt.get(nøkkel);
    if (hit && Date.now() - hit.at < 3600_000) return hit.sek;
    const format = kjentFormat ?? await proveFormat(kilde);
    if (!format) return null;
    let sek: number | null = null;
    if (!lyrionKanSpole(format.type, format.lengde)) {
      const v = await pcmMotor.varighet(kilde).catch(() => null);
      sek = v && v <= MAKS_SEK ? v : null;
    }
    lyrionArt.set(nøkkel, { at: Date.now(), sek });
    if (lyrionArt.size > 2000) lyrionArt.delete(lyrionArt.keys().next().value!);
    return sek;
  };
  const sendPcm = (req: FastifyRequest, reply: FastifyReply, kilde: UpstreamRequest, sek: number, type?: string) => {
    const svar = pcmSvar(pcmMotor, kilde, sek, req.headers.range);
    reply.status(svar.status);
    for (const [k, v] of Object.entries(svar.headers)) reply.header(k, v);
    if (type) reply.header('content-type', type);
    return reply.send(svar.kropp ?? '');
  };

  // ---------- DLNA-spillerne: formatet velges når sangen skal spilles (se dlna.ts) ----------
  /** Per sang: formatet hos kilden, om lengden er kjent, og lengden i sekunder (når den trengs for WAV). En time. */
  const dlnaArt = new Map<string, { at: number; type: string | null; lengde: boolean; sek?: number | null }>();
  const dlnaFormat = async (fullId: string): Promise<{ type: string | null; lengde: boolean; sek?: number | null } | null> => {
    const hit = dlnaArt.get(fullId);
    if (hit && Date.now() - hit.at < 3600_000) return hit;
    const { sourceId, id } = splitId(fullId);
    const f = await proveFormat(await library.source(sourceId).stream(id));
    if (!f) return null;
    dlnaArt.set(fullId, { at: Date.now(), ...f });
    if (dlnaArt.size > 2000) dlnaArt.delete(dlnaArt.keys().next().value!);
    return f;
  };
  /** Lengden når sangen sendes som WAV (samme tall i DIDL og i WAV-hodet). */
  const dlnaSek = async (fullId: string, kilde: UpstreamRequest): Promise<number | null> => {
    const hit = dlnaArt.get(fullId);
    if (hit?.sek !== undefined) return hit.sek;
    const v = await pcmMotor.varighet(kilde).catch(() => null);
    const sek = v && v <= MAKS_SEK ? v : null;
    dlnaArt.set(fullId, { at: hit?.at ?? Date.now(), type: hit?.type ?? null, lengde: hit?.lengde ?? false, sek });
    return sek;
  };

  // Sjekk stereo før appen bytter lyd. Bare varighet lagres, aldri kildeadressen.
  const stereo = new Map<string, { til: number; sek: number }>();
  let aktive = 0;
  app.get('/api/karaoke/:id', async (req, reply) => {
    const full = (req.params as { id: string }).id;
    const yt = /^youtube:([\w-]{11})$/.exec(full)?.[1];
    const { sourceId, id } = splitId(full);
    const src = yt ? null : lib(req).source(sourceId);
    const { vokal, profile } = req.query as { vokal?: string; profile?: string };
    const eq = profile === 'bass' ? 'volume=-4dB,bass=g=4:f=110' : profile === 'klar' ? 'volume=-3dB,treble=g=3:f=4000' : undefined;
    if (profile !== undefined && (!eq || vokal !== undefined)) throw new HttpError(400,'Ugyldig lydprofil');
    if (vokal !== undefined && (typeof vokal !== 'string' || !/^\d{1,2}$/.test(vokal))) throw new HttpError(400, 'Ugyldig vokalnivå');
    if (aktive >= 6) throw new HttpError(503, 'Alle karaokestrømmene er i bruk');
    aktive++;
    let strømmer = false;
    try {
      const kilde = yt ? await ytKilde(yt) : await src!.stream(id);
      if (!yt && !/^https?:\/\//i.test(kilde.url)) throw new HttpError(400, 'Kilden støtter ikke karaoke');
      const nøkkel = me(req).id + ':' + full;
      const treff = stereo.get(nøkkel);
      const sek = treff && treff.til > Date.now() ? treff.sek : await stereoSek(kilde);
      if (!sek) throw new HttpError(422, 'Karaoke krever en stereofil med kjent lengde');
      stereo.set(nøkkel, { til: Date.now() + 300000, sek });
      if (stereo.size > 256) stereo.delete(stereo.keys().next().value!);
      if (!eq && vokal === undefined) return reply.header('cache-control', 'no-store').send({ stereo: true });
      const motor = ffmpegMotor(undefined, undefined, eq ?? vokalfilter(Number(vokal)));
      const svar = pcmSvar(motor, kilde, sek, req.headers.range);
      reply.status(svar.status).headers(svar.headers);
      if (!svar.kropp || req.method === 'HEAD') return reply.send('');
      const lyd = svar.kropp;
      lyd.once('close', () => { aktive--; });
      strømmer = true;
      reply.raw.once('close', () => lyd.destroy());
      return reply.send(lyd);
    } finally {
      if (!strømmer) aktive--;
    }
  });

  app.get('/api/stream/:id', async (req, reply) => {
    // Lydbøker: bok:<bok-id>:<del>. Samme adresse for appen, Lyrion (Skjold-høyttalerne) og Chromecast.
    const bok = /^bok:([\w-]+):(\d+)$/.exec((req.params as { id: string }).id);
    if (bok) return bookRoutes.streamPart(req, reply, bok[1]!, Number(bok[2]), Boolean((req.query as Record<string, string>).dl));
    // YouTube Music-sanger (fra radio og autospill) har ingen kilde her: spill dem fra YouTube.
    const yt = /^youtube:([\w-]{11})$/.exec((req.params as { id: string }).id);
    if (yt) return spillYt(req, reply, yt[1]!);
    const { sourceId, id } = splitId((req.params as { id: string }).id);
    const { maxBitRate, dl, format } = req.query as Record<string, string>;
    const src = lib(req).source(sourceId);
    // dl=1: nedlasting for offline-lytting. Filnavnet får riktig endelse, som iOS trenger for å spille lokale filer.
    const name = dl ? `klang-${createHash('sha1').update((req.params as { id: string }).id).digest('hex').slice(0, 20)}${maxBitRate ? `-${maxBitRate}` : ''}` : undefined;
    // Mindre filer: kilden transkoder (mp3 for nedlasting, Opus for mobilnett). Feiler det, sendes originalen.
    const kbps = Number(maxBitRate);
    if (kbps > 0 && src.streamTranscoded) {
      const fmt = format === 'mp3' || format === 'aac' || format === 'opus' ? format : 'opus';
      try {
        return await pipeUpstream(req, reply, await src.streamTranscoded(id, kbps, fmt), 0, name);
      } catch (err) {
        if (reply.sent) throw err;
        req.log.warn({ err }, 'transkoding feilet, sender originalen');
      }
    }
    const kilde = await src.stream(id);
    // DLNA-spillerne: formatet serveren valgte (dlna.ts). WAV med kjent lengde, MP3, eller originalen.
    const dq = (req.query as Record<string, string>).dlna;
    if (!dl && (dq === 'wav' || dq === 'mp3' || dq === 'orig')) {
      const qt = String((req.query as Record<string, string>).ct ?? '');
      const ct = /^audio\/[\w.+-]{1,40}$/.test(qt) ? qt : undefined;
      reply.header('transferMode.dlna.org', 'Streaming');
      if (dq === 'wav') {
        const sek = await dlnaSek((req.params as { id: string }).id, kilde);
        if (sek) {
          reply.header('contentFeatures.dlna.org', dlnaFlagg(ct ?? 'audio/wav', true));
          return sendPcm(req, reply, kilde, sek, ct ?? 'audio/wav');
        }
      }
      if (dq === 'mp3' && src.streamTranscoded) {
        try {
          reply.header('contentFeatures.dlna.org', dlnaFlagg('audio/mpeg', false));
          return await pipeUpstream(req, reply, await src.streamTranscoded(id, 320, 'mp3'), 0, undefined, fetch, ct ?? 'audio/mpeg');
        } catch (err) {
          if (reply.sent) throw err;
        }
      }
      reply.header('contentFeatures.dlna.org', dlnaFlagg(ct ?? 'audio/mpeg', true));
      return pipeUpstream(req, reply, kilde, 0, undefined, fetch, dq === 'orig' ? ct : undefined);
    }
    // Lyrion kan ikke spole i Ogg/Opus o.l.: gi den WAV med kjent lengde (lyrionSpoling.ts).
    if (!dl && fraLyrion(req)) {
      const sek = await lyrionWav((req.params as { id: string }).id, kilde);
      if (sek) return sendPcm(req, reply, kilde, sek);
    }
    return pipeUpstream(req, reply, kilde, 0, name);
  });

  // ---------- smart nedlasting: forutsi hva du vil høre, og last det ned på forhånd ----------
  // Én «For deg»-motor per bruker: egen smaksprofil (egne avspillinger, spillelister og favoritter) og egne forslag.
  const predictors = new Map<number, Predictor>();
  const predictorFor = (uid: number) => {
    let p = predictors.get(uid);
    if (!p) {
      const user = db.listUsers().find((u) => u.id === uid);
      const role = user?.role ?? (uid === 1 ? 'admin' : 'user');
      p = new Predictor(db, library, {
        userId: uid,
        playlists: async () => (await myPlaylists({ id: uid, role })).playlists,
        sourceStars: role === 'admin',
        related: deps.artistRelated ?? artistRelated,
        requested: () => db.requestedUrls(),
        delayMs: deps.artistRelated ? 0 : 400,
        queue: async (item, reason) => {
          const url = yubalUrl();
          if (!url) throw new Error('Yubal er ikke satt opp');
          const id = await new YubalClient(url).createJob(item.url);
          db.addYubalJob({ id, user_id: 0, url: item.url, title: item.title, artist: `${item.artist} · ${reason}`.slice(0, 200), kind: item.kind, created_at: new Date().toISOString() });
        },
      });
      predictors.set(uid, p);
    }
    return p;
  };
  const predictOpts = () => ({
    enabled: (db.getSetting('predictEnabled') ?? 'true') === 'true',
    perDay: Math.max(1, Math.min(100, Number(db.getSetting('predictPerDay') ?? 15))),
    albums: db.getSetting('predictAlbums') === 'true',
  });
  const predictReady = () => predictOpts().enabled && Boolean(yubalUrl()) && ytEnabled();
  const pendingArtists = new Set<string>();
  let predictSoon: ReturnType<typeof setTimeout> | null = null;
  /** Ny sang i en spilleliste: hent mer fra artisten (samler opp i et halvt minutt). */
  let pendingUser = 1;
  function predictFromPlaylist(artist: string, uid = 1) {
    pendingUser = uid;
    if (!predictReady()) return;
    pendingArtists.add(artist);
    if (predictSoon) clearTimeout(predictSoon);
    predictSoon = setTimeout(() => {
      const list = [...pendingArtists];
      pendingArtists.clear();
      predictorFor(pendingUser).fromPlaylist(list, predictOpts()).catch(() => undefined);
    }, deps.artistRelated ? 10 : 30_000);
    predictSoon.unref?.();
  }
  if (deps.lyricsSchedule) {
    // Etter tur for hver bruker (ikke samtidig, så YouTube Music ikke får for mange kall).
    const tick = async () => {
      if (!predictReady()) return;
      for (const u of db.listUsers()) await predictorFor(u.id).run(predictOpts()).catch(() => undefined);
    };
    setTimeout(tick, 5 * 60_000).unref();
    setInterval(tick, 6 * 3600_000).unref();
  }
  app.get('/api/predict', async (req) => {
    requireAdmin(req);
    const o = predictOpts();
    const predictor = predictorFor(me(req).id);
    return { ...o, ready: predictReady(), usedToday: predictor.usedToday(), ...predictor.state };
  });
  app.post('/api/predict', async (req) => {
    requireAdmin(req);
    if (!yubalUrl()) throw new HttpError(409, 'Yubal er ikke satt opp. Legg inn adressen under Innstillinger.');
    if (!ytEnabled()) throw new HttpError(409, 'Slå på søk i YouTube Music først.');
    const predictor = predictorFor(me(req).id);
    const picks = await predictor.run(predictOpts());
    return { ...predictor.state, added: picks };
  });
  app.put('/api/predict', async (req) => {
    requireAdmin(req);
    const b = (req.body ?? {}) as { enabled?: boolean; perDay?: number; albums?: boolean };
    if (b.enabled !== undefined) db.setSetting('predictEnabled', String(Boolean(b.enabled)));
    if (b.perDay !== undefined) db.setSetting('predictPerDay', String(Math.max(1, Math.min(100, Math.round(b.perDay)))));
    if (b.albums !== undefined) db.setSetting('predictAlbums', String(Boolean(b.albums)));
    return predictOpts();
  });

  // ---------- Nytt (Apple Music «Nytt»): nytt i biblioteket, nytt fra artistene dine, lastet ned for deg ----------
  const discCache = new Map<string, { at: number; v: Discography | null }>();
  const discOf = async (name: string) => {
    const k = normalize(name);
    const hit = discCache.get(k);
    if (hit && Date.now() - hit.at < 12 * 3600_000) return hit.v;
    const v = await ytArtist(name).catch(() => null);
    discCache.set(k, { at: Date.now(), v });
    return v;
  };
  // YouTube-sanger som du allerede har (f.eks. lastet ned av Yubal fra YT-spillelistene dine): finn din kopi
  // i biblioteket, så listene viser ✓ og spiller den i stedet for nedlastingsknappen. Huskes i 20 min.
  const songMatch = new Map<string, { at: number; t: Track | null }>();
  /**
   * Sanger uten bilde (f.eks. fra avspillingsloggen, eller spilt fra YouTube Music før de ble lastet ned):
   * finn omslaget i biblioteket, ellers YouTube-bildet til videoen. Huskes, så det bare slås opp én gang.
   */
  const coverFill = new Map<string, string | null>();
  const fillCovers = async (tracks: Track[]) => {
    const todo = tracks.filter((t) => !t.coverId && !coverFill.has(t.id)).slice(0, 15);
    await soft(Promise.all(todo.map(async (t) => {
      const local = await findLocal(t.title, t.artist).catch(() => null);
      const yt = t.id.startsWith('youtube:') ? `https://i.ytimg.com/vi/${t.id.slice(8)}/hqdefault.jpg` : null;
      coverFill.set(t.id, local?.coverId ?? yt);
    })), 4000, []);
    return tracks.map((t) => (t.coverId ? t : { ...t, coverId: coverFill.get(t.id) ?? (t.id.startsWith('youtube:') ? `https://i.ytimg.com/vi/${t.id.slice(8)}/hqdefault.jpg` : undefined) }));
  };
  const findLocal = async (title: string, artist: string) => {
    const r = await library.search(title.replace(/\(.*?\)|\[.*?\]/g, '').trim(), 8).catch(() => null);
    return r?.tracks.find((x) => normalize(x.title) === normalize(title) && normalize(artist).split(' ').some((w) => w.length > 2 && normalize(x.artist).includes(w))) ?? null;
  };

  // «Legg i spilleliste» for en sang fra YouTube Music: legges inn med en gang hvis du har den, ellers
  // huskes den og legges inn når Yubal har lastet den ned (sjekkes hvert annet minutt, i opptil 14 dager).
  const addIfLocal = async (playlistId: string, title: string, artist: string) => {
    const { sourceId, id } = splitId(playlistId);
    const src = library.source(sourceId);
    const t = await findLocal(title, artist);
    const tid = t ? idIn(sourceId, [t.id, ...(t.alternatives ?? [])]) : undefined;
    if (!tid || !src.addToPlaylist) return false;
    const pl = await src.playlist(id).catch(() => null);
    if (!pl?.tracks.some((x) => x.id === tid || x.alternatives?.includes(tid))) await src.addToPlaylist(id, [splitId(tid).id]);
    scheduleSync();
    return true;
  };
  app.post('/api/playlists/:id/pending', async (req) => {
    const pid = (req.params as { id: string }).id;
    if (!canSee(me(req), pid)) throw new HttpError(403, 'Dette er ikke din spilleliste');
    const b = (req.body ?? {}) as { url?: string; title?: string; artist?: string };
    if (!b.url || !b.title) throw new HttpError(400, 'Mangler sangen');
    if (!lib(req).source(splitId(pid).sourceId).addToPlaylist) throw new HttpError(400, 'Denne kilden støtter ikke endring av spillelister');
    if (await addIfLocal(pid, b.title, b.artist ?? '')) return { added: true };
    db.addPending({ playlistId: pid, url: b.url, title: b.title, artist: b.artist ?? '', userId: me(req).id });
    return { pending: true };
  });
  // Lagre en toppliste / YouTube-spilleliste som din egen spilleliste: sangene du har legges inn i
  // rekkefølge, resten huskes og legges inn når Yubal har lastet dem ned.
  app.post('/api/playlists/import', async (req, reply) => {
    const b = (req.body ?? {}) as { name?: string; items?: { url: string; title: string; artist: string; trackIds?: string[] }[] };
    const name = (b.name ?? '').trim();
    if (!name) throw new HttpError(400, 'Spillelisten må ha et navn');
    const items = (b.items ?? []).filter((i) => i && i.url && i.title).slice(0, 500);
    const src = lib(req).enabled().filter((s) => s.createPlaylist && s.addToPlaylist).sort((a, b2) => b2.config.priority - a.config.priority)[0];
    if (!src) throw new HttpError(400, 'Ingen av kildene dine støtter nye spillelister');
    const sid = src.config.id;
    const local: string[] = [];
    const later: typeof items = [];
    const queue = items.map((it, i) => ({ it, i }));
    const found = new Map<number, string>();
    const worker = async () => {
      for (let x = queue.shift(); x; x = queue.shift()) {
        let id = x.it.trackIds?.length ? idIn(sid, x.it.trackIds) : undefined;
        if (!id) {
          const t = await findLocal(x.it.title, x.it.artist ?? '');
          id = t ? idIn(sid, [t.id, ...(t.alternatives ?? [])]) : undefined;
        }
        if (id) found.set(x.i, id);
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    items.forEach((it, i) => {
      const id = found.get(i);
      if (id) { if (!local.includes(id)) local.push(id); } else later.push(it);
    });
    const p = await src.createPlaylist!(name, local.map((x) => splitId(x).id));
    db.setPlaylistOwner(p.id, me(req).id);
    for (const it of later) db.addPending({ playlistId: p.id, url: it.url, title: it.title, artist: it.artist ?? '', userId: me(req).id });
    scheduleSync();
    reply.status(201);
    return { playlist: p, added: local.length, pending: later.length };
  });

  let resolving = false;
  const resolvePending = async () => {
    if (resolving) return;
    resolving = true;
    try {
      for (const p of db.pendingAdds()) {
        const done = await addIfLocal(p.playlist_id, p.title, p.artist).catch(() => false);
        if (done || Date.now() - Date.parse(p.added_at) > 14 * 86_400_000) db.removePending(p.playlist_id, p.url);
      }
    } finally {
      resolving = false;
    }
  };
  if (deps.lyricsSchedule) setInterval(() => void resolvePending(), 2 * 60_000).unref();
  const matchSongs = async <I extends { kind: string; title: string; artist: string; url: string }>(items: I[]) => {
    const todo = items.filter((i) => i.kind === 'song' && !(songMatch.get(i.url)?.at! > Date.now() - 20 * 60_000));
    const queue = [...todo];
    const worker = async () => {
      for (let it = queue.shift(); it; it = queue.shift()) songMatch.set(it.url, { at: Date.now(), t: await findLocal(it.title, it.artist) });
    };
    await soft(Promise.all(Array.from({ length: 6 }, worker)), 6000, []);
    warmImages(items.map((i) => (i as { thumbnail?: string }).thumbnail), 160);
    return items.map((i) => {
      const t = songMatch.get(i.url)?.t;
      return t ? { ...i, have: true, track: t } : i;
    });
  };

  app.get('/api/new', async (req) => {
    const uid = me(req).id;
    const recent = await lib(req).recentAlbums(30);
    let fromArtists: (RemoteItem & { have: boolean; localId?: string })[] = [];
    if (ytEnabled()) {
      const year = new Date().getFullYear();
      const artists = anbefaler.toppArtister(uid, 8).map((a) => mainArtist(a.navn));
      const discs = await soft(Promise.all([...new Set(artists)].map((n) => discOf(n))), 9000, []);
      for (const d of discs) {
        if (!d) continue;
        const local = (await lib(req).search(d.artist.name, 30).catch(() => null))?.albums ?? [];
        for (const it of [...d.albums, ...d.singles]) {
          if (!it.year || it.year < year - 1) continue;
          const mine = local.find((x) => normalize(x.title) === normalize(it.title));
          fromArtists.push({ ...it, have: Boolean(mine), localId: mine?.id });
        }
      }
      fromArtists = fromArtists.sort((a, b) => (b.year ?? 0) - (a.year ?? 0)).slice(0, 24);
    }
    const requested = db.requestedUrls();
    // Artistene du liker best nå (fra motoren: hopp trekker ned, nylig teller mer).
    const top = anbefaler.toppArtister(uid, 6).map((a) => mainArtist(a.navn)).filter((a, i, arr) => arr.indexOf(a) === i);

    // Topplister fra YouTube Music (det du ikke har, spilles derfra og hentes av Yubal).
    const chartItems = async (cid: string, n: number) => {
      if (!ytReady()) return [] as RemoteItem[];
      const c = await soft(chartOf(cid).catch(() => null), 8000, null);
      return (c?.items ?? []).slice(0, n).map((i) => ({ kind: 'song' as const, title: i.title, artist: i.artist, url: i.url, thumbnail: i.thumbnail, durationMs: i.durationMs ?? null }));
    };
    // «Fordi du hører på X»: toppsangene til artistene fans av X også liker.
    const because = async (name: string) => {
      const rel = await (deps.artistRelated ?? artistRelated)(name).catch(() => null);
      if (!rel) return null;
      const sims = await Promise.all(rel.similar.slice(0, 6).map((n) => (deps.artistRelated ?? artistRelated)(n).catch(() => null)));
      const songs = sims.flatMap((x, k) => (x?.songs.slice(0, 3) ?? []).map((s, j) => ({ s, likhet: 1 - k * 0.1 - j * 0.15 })));
      // Motoren ordner dem: sanger du har hoppet over forsvinner, og samme artist kommer ikke på rad.
      const ordnet = anbefaler.anbefal(uid, songs.map(({ s, likhet }) => ({ id: s.url, title: s.title, artist: s.artist, likhet })), {
        antall: 12, modus: 'til-deg', andelKjent: 0.3, ikkeIgjenTimer: 0, maksPerArtist: 2,
      });
      const items = await matchSongs(ordnet.map((f) => songs.find((x) => x.s.url === f.sang.id)!.s));
      return items.length ? { title: `Fordi du hører på ${rel.name}`, items } : null;
    };
    // Mer fra artistene du hører mest på, fra ditt eget bibliotek.
    const moreFrom = async (name: string) => {
      const r = await lib(req).search(name, 30).catch(() => null);
      const albums = (r?.albums ?? []).filter((a) => normalize(mainArtist(a.artist)) === normalize(name));
      return albums.length >= 2 ? { title: `Mer fra ${name}`, albums } : null;
    };
    // Glemte favoritter: likt før (hørt ferdig, ikke hoppet over), men ikke spilt de siste to månedene.
    const forgotten = somSanger(anbefaler.anbefal(uid, anbefaler.kjente(uid).filter((t) => t.sourceId !== 'podcast' && t.sourceId !== 'youtube'), {
      antall: 24, modus: 'glemt', andelKjent: 1, maksPerArtist: 3,
    }));

    const [norway, trending, becauseList, moreList, random, genreList] = await Promise.all([
      chartItems('norge', 24).then(matchSongs),
      chartItems('trender-norge', 18).then(matchSongs),
      ytEnabled() ? soft(Promise.all(top.slice(0, 3).map(because)), 10_000, []) : Promise.resolve([]),
      soft(Promise.all(top.slice(0, 4).map(moreFrom)), 6000, []),
      lib(req).randomAlbums(18).catch(() => ({ albums: [] as Album[] })),
      soft(genres.list(12), 6000, []),
    ]);
    return {
      added: recent.albums,
      fromArtists: fromArtists.map((r) => ({ ...r, requested: requested.has(r.url) })),
      forYou: predictorFor(uid).state.picks.slice(0, 30),
      profile: predictorFor(uid).state.profile.slice(0, 8),
      charts: [
        norway.length ? { id: 'norge', title: 'Populære låter i Norge', items: norway } : null,
        trending.length ? { id: 'trender-norge', title: 'Trender i Norge', items: trending } : null,
      ].filter(Boolean),
      because: becauseList.filter(Boolean).map((b) => ({ ...b!, items: b!.items.map((i) => ({ ...i, requested: requested.has(i.url) })) })),
      moreFrom: moreList.filter(Boolean),
      forgotten,
      rediscover: random.albums,
      genres: genreList,
      warnings: recent.warnings,
    };
  });

  // ---------- spill fra YouTube Music (det du ikke har selv) ----------
  const ytAudio = new YouTubeAudio(config.dataDir, deps.ytdlp, deps.ytOppslag ?? (deps.ytdlp ? null : new YtArbeider()));
  app.addHook('onClose', async () => ytAudio.stopp());
  if (deps.lyricsSchedule) {
    if (ytEnabled()) setTimeout(() => ytAudio.start(), 3_000).unref();
    setTimeout(() => ytAudio.update(), 30_000).unref();
    setInterval(() => ytAudio.update(), 24 * 3600_000).unref();
  }
  app.get('/api/yt/stream/:videoId', async (req, reply) => spillYt(req, reply, (req.params as { videoId: string }).videoId));
  async function spillYt(req: FastifyRequest, reply: FastifyReply, id: string) {
    // 1) Lastet ned før: spill fila. 2) Hent hele sangen i biter og spill den. 3) Tar det for lang tid: send strømmen
    // videre. 4) Avvist? Last ned med yt-dlp og spill fila.
    // Spiller en sang alt fra strømmen, må den fortsette der.
    const local = ytAudio.strommer(id) ? null : ytAudio.cached(id);
    if (local) return sendFile(req, reply, local);
    const start = Date.now();
    for (let i = 0; i < 2 && !ytAudio.isBlocked(id); i++) {
      let a: ResolvedAudio | null = null;
      try {
        a = await ytAudio.resolve(id);
        const oppslag = Date.now() - start;
        const fil = await ytAudio.filEllerStrom(id, a);
        if (fil) {
          req.log.info({ oppslagMs: oppslag, startMs: Date.now() - start, rask: Boolean(a.rask), via: 'fil' }, 'YouTube-sang startet');
          return sendFile(req, reply, fil);
        }
        const svar = await pipeUpstream(req, reply, { url: a.url, headers: a.headers }, 0, undefined);
        req.log.info({ oppslagMs: oppslag, startMs: Date.now() - start, rask: Boolean(a.rask), via: 'strom' }, 'YouTube-sang startet');
        return svar;
      } catch (err) {
        // Hoppet du videre før sangen kom i gang, er det ikke strømmen som er feil.
        if (reply.sent || req.raw.socket?.destroyed) throw err;
        // Avvist fra det raske oppslaget: prøv det vanlige før vi laster ned hele sangen.
        if (a && ytAudio.avvis(id, a)) continue;
        req.log.warn({ err }, 'YouTube-strømmen ble avvist, laster ned med yt-dlp');
        ytAudio.block(id);
      }
    }
    return sendFile(req, reply, await ytAudio.download(id));
  }
  /** Lyden fra YouTube for ffmpeg: fila når den er lastet ned, ellers strømmen. */
  async function ytKilde(id: string): Promise<UpstreamRequest> {
    const fil = ytAudio.cached(id);
    if (fil) return { url: fil };
    const a = await ytAudio.spillbar(id);
    return a ? { url: a.url, headers: a.headers } : { url: await ytAudio.download(id) };
  }
  // Rommene (Lyrion): YouTube gir oppdelt m4a (DASH), som Lyrion ikke alltid spiller. Her gjør ffmpeg
  // lyden om til vanlig mp3 underveis, så alle spillerne (squeezelite, Squeezebox) kan spille den.
  app.get('/api/yt/lms/:file', async (req, reply) => {
    const m = /^([\w-]{11})(?:\.mp3|\.wav)?$/.exec((req.params as { file: string }).file);
    if (!m) throw new HttpError(400, 'Ugyldig YouTube-id');
    const id = m[1]!;
    const kilde = await ytKilde(id);
    const { url: input, headers } = kilde;
    // Som WAV med kjent lengde, så Lyrion kan spole (lyrionSpoling.ts). Ukjent lengde: mp3 som før.
    const sek = await lyrionWav(`youtube:${id}`, kilde, { type: null, lengde: false });
    if (sek) return sendPcm(req, reply, kilde, sek);
    const hdr = headers && Object.keys(headers).length ? ['-headers', Object.entries(headers).map(([k, v]) => `${k}: ${v}\r\n`).join('')] : [];
    const p = spawn(process.env.KLANG_FFMPEG || 'ffmpeg', ['-nostdin', '-loglevel', 'error', ...hdr, '-i', input, '-vn', '-c:a', 'libmp3lame', '-b:a', '320k', '-f', 'mp3', 'pipe:1'], { stdio: ['ignore', 'pipe', 'ignore'] });
    p.on('error', (err) => req.log.warn({ err }, 'ffmpeg for Lyrion feilet'));
    req.raw.on('close', () => p.kill('SIGKILL'));
    reply.header('content-type', 'audio/mpeg').header('cache-control', 'no-store');
    return reply.send(p.stdout);
  });
  /** Slå opp lydstrømmen på forhånd (neste i køen, det du holder fingeren på), så avspillingen starter med en gang. */
  app.post('/api/yt/warm', async (req) => {
    const ids = ((req.body as { ids?: unknown })?.ids ?? []) as unknown[];
    const want = ids.filter((x): x is string => typeof x === 'string' && /^[\w-]{11}$/.test(x)).slice(0, 6);
    for (const id of want) void ytAudio.varm(id).catch(() => undefined);
    return { ok: true, n: want.length };
  });
  /** Appen spør her før den spiller et YouTube-treff: svarer når sangen faktisk kan spilles. */
  app.get('/api/yt/prepare/:videoId', async (req) => {
    const id = (req.params as { videoId: string }).videoId;
    if (!/^[\w-]{11}$/.test(id)) throw new HttpError(400, 'Ugyldig YouTube-id');
    return { mode: await ytAudio.prepare(id) };
  });
  // ---------- deling ----------
  // Del: YouTube Music-lenken når vi finner den (sang, album, artist), ellers en egen delingsside på serveren
  // med omslag og knapper til Spotify, Apple Music og YouTube Music.
  const shares = new Shares(db);
  const publicBase = (req: FastifyRequest) => {
    const proto = String(req.headers['x-forwarded-proto'] ?? 'http').split(',')[0];
    const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? 'localhost');
    return `${proto}://${host}`;
  };
  app.post('/api/share', async (req) => {
    const b = (req.body ?? {}) as { kind?: ShareItem['kind']; title?: string; artist?: string; coverId?: string; image?: string };
    if (!b.kind || !b.title) throw new HttpError(400, 'Mangler hva som skal deles');
    if (b.kind === 'track' || b.kind === 'album' || b.kind === 'artist') {
      const yt = await soft(ytMusicLink(b.kind, b.title, b.artist ?? '').catch(() => null), 6000, null);
      if (yt) return { url: yt, via: 'youtube-music' };
    }
    // Omslaget deles offentlig: bare fra kilder brukeren selv har tilgang til.
    if (b.coverId) lib(req).source(splitId(b.coverId).sourceId);
    // Bildet havner på en offentlig side (også i CSS): bare en vanlig https-adresse.
    if (b.image != null && !/^https:\/\/[^\s"'()\\<>]{1,2000}$/.test(String(b.image))) b.image = undefined;
    const id = shares.create({ kind: b.kind, title: b.title, artist: b.artist, coverId: b.coverId ?? null, image: b.image ?? null });
    return { url: `${publicBase(req)}/s/${id}`, via: 'skjold' };
  });
  app.get('/s/:token', async (req, reply) => {
    const item = shares.read((req.params as { token: string }).token);
    if (!item) throw new HttpError(404, 'Fant ikke den delte lenken');
    const cover = item.image ?? (item.coverId ? `${publicBase(req)}/s/${(req.params as { token: string }).token}/cover` : null);
    reply.header('content-type', 'text/html; charset=utf-8').header('cache-control', 'public, max-age=3600');
    return sharePage(item, cover, 'Skjold Musikk');
  });
  app.get('/s/:token/cover', async (req, reply) => {
    const item = shares.read((req.params as { token: string }).token);
    if (!item?.coverId) throw new HttpError(404, 'Ingen omslag');
    const { sourceId, id } = splitId(item.coverId);
    return pipeUpstream(req, reply, await library.source(sourceId).cover(id, 600), 7 * 86400);
  });

  // ---------- historikk (det du har spilt, nyeste først) ----------
  app.get('/api/history', async (req) => {
    const q = req.query as { limit?: string; before?: string };
    const limit = Math.min(Math.max(Number(q.limit) || 100, 1), 300);
    const before = q.before && !Number.isNaN(Date.parse(q.before)) ? q.before : '9999';
    const rows = db.sql.prepare(
      `SELECT track_id, source_id, title, artist, album, album_id, cover_id, duration_ms, played_at FROM plays
       WHERE user_id = ? AND played_at < ? AND source_id != 'podcast' ORDER BY played_at DESC LIMIT ?`,
    ).all(me(req).id, before, limit) as { track_id: string; source_id: string; title: string; artist: string; album: string | null; album_id: string | null; cover_id: string | null; duration_ms: number | null; played_at: string }[];
    return {
      items: rows.map((r) => ({
        playedAt: r.played_at,
        track: { id: r.track_id, sourceId: r.source_id, title: r.title, artist: r.artist, album: r.album ?? undefined, albumId: r.album_id ?? undefined, coverId: r.cover_id ?? undefined, durationMs: r.duration_ms ?? undefined },
      })),
    };
  });

  // ---------- nylige søk (delt mellom enhetene dine) ----------
  app.get('/api/me/recent-searches', async (req) => {
    const v = db.getSetting(`recent:${me(req).id}`);
    try { return v ? JSON.parse(v) : { items: [], queries: [], at: 0 }; } catch { return { items: [], queries: [], at: 0 }; }
  });
  app.put('/api/me/recent-searches', { bodyLimit: 512 * 1024 }, async (req) => {
    const b = (req.body ?? {}) as { items?: unknown[]; queries?: unknown[]; at?: number; baseAt?: number };
    const key = `recent:${me(req).id}`;
    let previous = 0;
    try { previous = Number(JSON.parse(db.getSetting(key) ?? '{}').at) || 0; } catch { /* som GET */ }
    // Eldre klienter sender ikke baseAt. Nye klienter kan spille av endringene på nytt ved konflikt.
    if (b.baseAt !== undefined && b.baseAt !== previous) throw new HttpError(409, 'Søkehistorikken er endret på en annen enhet');
    const v = { items: Array.isArray(b.items) ? b.items.slice(0, 12) : [], queries: Array.isArray(b.queries) ? b.queries.slice(0, 15).filter((q) => typeof q === 'string') : [], at: Math.max(previous + 1, Date.now()) };
    db.setSetting(key, JSON.stringify(v));
    return { ok: true };
  });

  // ---------- «Ikke interessert» ----------
  const dislikeKey = (artist: string, title: string) => `${normalize(artist)}|${normalize(title)}`;
  app.get('/api/dislikes', async (req) => ({ dislikes: db.dislikes(me(req).id).map((d) => ({ title: d.title, artist: d.artist, addedAt: d.added_at })) }));
  app.post('/api/dislikes', async (req) => {
    const b = (req.body ?? {}) as { title?: string; artist?: string; on?: boolean };
    if (!b.title || !b.artist) throw new HttpError(400, 'Mangler sang');
    db.setDislike(me(req).id, dislikeKey(b.artist, b.title), b.title, b.artist, b.on !== false);
    return { ok: true };
  });
  // Forslag, mikser, Nytt og Hjem: sanger du ikke er interessert i fjernes fra svaret.
  const RECOMMEND = /^\/api\/(mix\/|new|home|naa|playlists\/[^/]+\/suggestions|chart|predict|search\/browse)/;
  app.addHook('onSend', async (req, reply, payload) => {
    if (req.method !== 'GET' || !RECOMMEND.test(req.url) || typeof payload !== 'string' || !String(reply.getHeader('content-type') ?? '').includes('json')) return payload;
    const user = req.user;
    if (!user) return payload;
    const keys = new Set(db.dislikes(user.id).map((d) => d.key));
    if (!keys.size) return payload;
    const drop = (x: unknown): boolean => {
      if (!x || typeof x !== 'object') return false;
      const o = x as { title?: unknown; artist?: unknown; trackCount?: unknown };
      return typeof o.title === 'string' && typeof o.artist === 'string' && o.trackCount === undefined && keys.has(dislikeKey(o.artist, o.title));
    };
    const walk = (v: unknown): unknown => {
      if (Array.isArray(v)) return v.filter((x) => !drop(x)).map(walk);
      if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
      return v;
    };
    try { return JSON.stringify(walk(JSON.parse(payload))); } catch { return payload; }
  });

  // ---------- video til podkaster (YouTube, VGTV …) ----------
  const podVideo = new PodcastVideo(db, deps.ytdlp ?? defaultRunner, () => (ytAudio.hasCookies() ? ytAudio.cookiesFile : null));
  const videoFetch = lagTryggFetch();
  app.get('/api/podcasts/video', async (req) => {
    const q = req.query as Record<string, string>;
    if (!q.guid || !q.title) throw new HttpError(400, 'Mangler episode');
    return { video: await podVideo.find({ guid: q.guid, show: q.show ?? '', title: q.title, durationSec: Number(q.duration) || undefined, hint: q.hint || undefined }) };
  });
  app.put('/api/podcasts/video', async (req) => {
    const b = (req.body ?? {}) as { guid?: string; url?: string | null };
    if (!b.guid) throw new HttpError(400, 'Mangler episode');
    return { video: podVideo.setManual(b.guid, b.url?.trim() || null) };
  });
  /** Hvor appen skal spille videoen fra: HLS (via serveren) eller en mp4. */
  app.get('/api/video/source', async (req) => {
    const u = String((req.query as { u?: string }).u ?? '');
    if (!/^https?:\/\//.test(u)) throw new HttpError(400, 'Mangler videoadresse');
    await sjekkOffentligAdresse(u).catch((e: Error) => { throw new HttpError(400, e.message); });
    const preferMp4 = (req.query as { mp4?: string }).mp4 === '1';
    let r = await podVideo.resolve(u, preferMp4);
    // Sjekk at strømmen faktisk svarer (YouTube nekter iblant HLS); ellers prøv en vanlig mp4.
    const ok = await videoFetch(r.url, { headers: { ...podVideo.headersFor(r.url), Range: 'bytes=0-1' }, signal: AbortSignal.timeout(8000) })
      .then((x) => { x.body?.cancel().catch(() => undefined); return x.ok || x.status === 206; })
      .catch(() => false);
    if (!ok && r.hls) r = await podVideo.resolve(u, true);
    return { kind: r.hls ? 'hls' : 'mp4', path: podVideo.proxyPath(r.url) + (r.hls ? '&m=1' : '') };
  });
  // Segmenter og spillelister: signert adresse, ingen innlogging (AVPlayer sender ikke headere).
  app.get('/api/video/p/:sig', async (req, reply) => {
    const { sig } = req.params as { sig: string };
    const { u = '' } = req.query as { u?: string };
    const url = podVideo.verify(sig, u);
    const looksHls = /\.m3u8(\?|$)|\/playlist\/|manifest/.test(url) || (req.query as { m?: string }).m === '1';
    // Adressene kommer fra videotjenesten og spillelistene den gir: aldri hjemmenettet (nettvern.ts).
    if (looksHls) {
      const res = await videoFetch(url, { headers: podVideo.headersFor(url), signal: AbortSignal.timeout(30_000) }).catch((e: Error) => { throw new HttpError(502, e.message); });
      if (!res.ok) throw new HttpError(502, `Videotjenesten svarte ${res.status}`);
      const text = await res.text();
      if (text.startsWith('#EXTM3U')) {
        reply.header('content-type', 'application/vnd.apple.mpegurl').header('cache-control', 'no-store');
        return podVideo.rewrite(text, res.url || url);
      }
      reply.header('content-type', res.headers.get('content-type') ?? 'application/octet-stream');
      return Buffer.from(text);
    }
    return pipeUpstream(req, reply, { url, headers: podVideo.headersFor(url) }, 3600, undefined, videoFetch);
  });

  // ---------- auto-kobling: andre Skjold-servere på samme konto (tjenestetoken fra Skjold Cloud) ----------
  // Skjold Backup ser hvem som leder klyngen uten klyngenøkkel og uten adresse å skrive inn: den finner Musikk i
  // Skjold Cloud (naboer) og spør med et tjenestetoken (scope backup.les eller musikk.klynge, aud = denne serveren).
  const tjenesteSjekker = lagSjekker({ issuer: () => cloud.issuer(), serverId: () => cloud.serverId(), konto: () => cloud.accountSub(), fetch: deps.cloud?.fetch });
  app.get('/api/skjold/klynge', async (req) => {
    const r = await tjenesteSjekker.sjekk(fraHeader(req.headers), { scope: ['backup.les', 'musikk.klynge'] });
    if (!r.ok) throw new HttpError(401, `Ugyldig tjenestetoken: ${r.feil}`);
    if (!deps.cluster) return { enabled: false, server: 'skjold-musikk', version: VERSION };
    return { enabled: true, server: 'skjold-musikk', version: VERSION, ...(await deps.cluster.status()) };
  });

  // ---------- reserve-servere (klynge) ----------
  app.get('/api/cluster', async (req) => {
    requireAdmin(req);
    if (!deps.cluster) return { enabled: false };
    return { enabled: true, ...(await deps.cluster.status()) };
  });
  app.put('/api/cluster/preferred', async (req) => {
    requireAdmin(req);
    if (!deps.cluster) throw new HttpError(400, 'Reserve-servere er ikke satt opp');
    const node = String((req.body as { node?: string })?.node ?? '');
    try { deps.cluster.setPreferred(node); } catch (e) { throw new HttpError(400, (e as Error).message); }
    return { enabled: true, ...(await deps.cluster.status()) };
  });

  app.get('/api/yt/status', async (req) => {
    requireAdmin(req);
    return { ytdlp: await ytAudio.version(), cookies: ytAudio.hasCookies(), lastError: ytAudio.lastError };
  });
  /** Test: kan serveren spille en kjent sang fra YouTube Music nå? (brukes av oppsettsveiviseren) */
  app.post('/api/yt/test', async (req) => {
    requireAdmin(req);
    const id = 'dQw4w9WgXcQ';
    try {
      ytAudio.forget(id);
      const start = Date.now();
      const a = await ytAudio.spillbar(id);
      const ms = Date.now() - start;
      // Kvaliteten måles med kontoen (cookies), så testen viser om Premium virker.
      const konto = ytAudio.hasCookies() ? await ytAudio.maalKonto(id) : null;
      if (a) return { ok: true, via: 'stream', abr: konto ?? a.abr, ms };
      await ytAudio.download(id);
      return { ok: true, via: 'download', abr: konto };
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    }
  });
  app.put('/api/yt/cookies', { bodyLimit: 2 * 1024 * 1024 }, async (req) => {
    requireAdmin(req);
    ytAudio.setCookies(String(((req.body ?? {}) as { text?: string }).text ?? ''));
    return { cookies: ytAudio.hasCookies() };
  });
  app.delete('/api/yt/cookies', async (req) => {
    requireAdmin(req);
    ytAudio.setCookies(null);
    return { cookies: false };
  });

  app.get('/api/lyrics/:id', async (req) => {
    const full = (req.params as { id: string }).id;
    splitId(full);
    const { artist = '', title = '', album, durationMs, unison } = req.query as Record<string, string>;
    if (!artist || !title || full.startsWith('podcast:')) return { lyrics: null };
    const provider = (req.query as Record<string,string>).provider;
    if (provider === 'egen' || ((provider === 'auto' || !provider) && process.env.SKJOLD_LYRICS_DIR)) {
      const folder = process.env.SKJOLD_LYRICS_DIR;
      const filename = Buffer.from(full).toString('base64url') + '.lrc';
      const raw = folder && filename.length <= 255
        ? await readFile(join(folder,String(me(req).id),filename),'utf8').catch(()=>null) : null;
      const lyrics = raw ? egenTekst(raw) : null;
      if (lyrics || provider === 'egen') return {lyrics};
    }
    const lyrics = await lyricsService.forTrack(full, { artist, title, album: album || undefined, durationMs: Number(durationMs) || undefined }, unison === '1', provider);
    return { lyrics };
  });

  // ---------- synkroniserte spillelister (Navidrome, Jellyfin, Plex) ----------
  const playlistSync = new PlaylistSync(db, library);
  const syncOn = () => db.getSetting('playlistSync') === 'true';
  let syncSoon: ReturnType<typeof setTimeout> | null = null;
  /** Etter en endring i Klang: synk om litt (samler flere endringer i én runde). */
  const scheduleSync = () => {
    if (!syncOn()) return;
    if (syncSoon) clearTimeout(syncSoon);
    syncSoon = setTimeout(() => playlistSync.start(), 15_000);
    syncSoon.unref?.();
  };
  if (deps.lyricsSchedule) {
    setInterval(() => { if (syncOn()) playlistSync.start(); }, 30 * 60_000).unref();
  }
  app.get('/api/playlist-sync', async () => {
    const last = db.getSetting('playlistSyncLast');
    return { enabled: syncOn(), ...playlistSync.state, last: last ? JSON.parse(last) : null };
  });
  app.post('/api/playlist-sync', async (req) => {
    requireAdmin(req);
    return playlistSync.start();
  });
  app.put('/api/playlist-sync', async (req) => {
    requireAdmin(req);
    const { enabled } = (req.body ?? {}) as { enabled?: boolean };
    db.setSetting('playlistSync', String(Boolean(enabled)));
    if (enabled) playlistSync.start();
    return { enabled: syncOn() };
  });

  // ---------- oppdatering av serveren ----------
  // To måter: Skjold Oppdaterer (Docker: Unraid, Portainer, Compose), eller scripts/klang-update.sh i CT 104 (Proxmox),
  // som snakker med oss gjennom filer i data/updater/. Finnes ingen av dem, sier vi hvordan oppdatereren installeres.
  const updDir = join(config.dataDir, 'updater');
  const readUpdate = () => {
    try {
      return JSON.parse(readFileSync(join(updDir, 'status.json'), 'utf8')) as Record<string, unknown>;
    } catch {
      return null;
    }
  };
  const oppdaterer = config.oppdatererUrl
    ? oppdatererKlient({ url: config.oppdatererUrl, nokkel: config.oppdatererNokkel, container: config.oppdatererContainer, fetch: deps.oppdatererFetch })
    : null;
  const iDocker = deps.iDocker ?? existsSync('/.dockerenv');

  // «Oppdater» i Skjold Cloud (statussiden): samme to oppdaterere. Ingen av dem kan rulle tilbake til en valgt versjon
  // (Skjold Oppdaterer ruller tilbake av seg selv når den nye ikke starter). Versjonen i koden endres sjelden, så en ny
  // utgave meldes som <versjon>+<bildet eller commiten>; Cloud ser den som nyere.
  const nyUtgave = (x: string | null | undefined) => `${VERSION}+${String(x ?? '').replace(/^sha256:/, '').replace(/[^0-9A-Za-z]/g, '').slice(0, 12) || 'ny'}`;
  const tidMs = (x: unknown) => { const t = Date.parse(String(x ?? '')); return Number.isFinite(t) ? t : 0; };
  cloudOppdaterer = () => (oppdaterer || readUpdate() ? {
    async info() {
      const st = oppdaterer ? await oppdaterer.status().catch(() => null) : null;
      if (st) return { kan_oppdatere: true, kan_rulle_tilbake: false, ...(st.oppdateringTilgjengelig ? { siste_versjon: nyUtgave(st.nyeste?.digest) } : {}) };
      const f = readUpdate();
      if (!f) return null;
      const commits = Array.isArray(f.commits) ? (f.commits as { hash?: string }[]) : [];
      return { kan_oppdatere: true, kan_rulle_tilbake: false, ...(Number(f.behind) > 0 ? { siste_versjon: nyUtgave(commits[0]?.hash) } : {}) };
    },
    async start(k) {
      if (k.type !== 'oppdater') throw new Error('Serveren kan ikke rulle tilbake');
      if (oppdaterer && await oppdaterer.status().catch(() => null)) return oppdaterer.oppdater();
      if (!readUpdate()) throw new Error('Oppdatereren er ikke installert');
      mkdirSync(updDir, { recursive: true });
      writeFileSync(join(updDir, 'update.request'), new Date().toISOString());
    },
    async fremdrift(_k, startet) {
      // Klokkene i containerne kan gå litt ulikt: et minutt slingringsmonn.
      const st = oppdaterer ? await oppdaterer.status().catch(() => null) : null;
      if (st) {
        const j = st.jobb;
        if (!j || tidMs(j.startet) < startet - 60_000) return { tilstand: 'pågår' };
        if (j.tilstand === 'ferdig') return { tilstand: 'ok', ...(j.melding ? { melding: j.melding } : {}) };
        if (j.tilstand === 'feilet') return { tilstand: 'feil', melding: j.feil || 'Oppdateringen feilet' };
        if (j.tilstand === 'rullet-tilbake') return { tilstand: 'feil', melding: j.feil || 'Den nye versjonen startet ikke, og den forrige er tilbake' };
        return { tilstand: 'pågår' };
      }
      const f = readUpdate();
      if (!f || existsSync(join(updDir, 'update.request')) || tidMs(f.finishedAt) < startet - 60_000) return { tilstand: 'pågår' };
      if (f.state === 'done') return { tilstand: 'ok' };
      if (f.state === 'failed') return { tilstand: 'feil', melding: String(f.error || 'Oppdateringen feilet') };
      return { tilstand: 'pågår' };
    },
  } satisfies Oppdaterer : null);

  app.get('/api/system/update', async (req) => {
    requireAdmin(req);
    const base = { version: VERSION, build: config.build ?? null, docker: iDocker };
    let problem: string | null = null;
    if (oppdaterer) {
      try {
        const st = await oppdaterer.status();
        if (st) {
          const log = await oppdaterer.logg();
          return { ...base, installed: true, mode: 'docker', status: tilAppStatus(st), log: log ? log.split('\n').slice(-60).join('\n') : null, pending: false, problem: null };
        }
      } catch (err) {
        problem = `Skjold Oppdaterer svarte: ${(err as Error).message}`;
      }
    }
    const status = readUpdate();
    if (status) {
      let log: string | null = null;
      try {
        log = readFileSync(join(updDir, 'update.log'), 'utf8').split('\n').slice(-40).join('\n');
      } catch { /* ingen logg ennå */ }
      const pending = existsSync(join(updDir, 'update.request')) || existsSync(join(updDir, 'check.request'));
      return { ...base, installed: true, mode: 'fil', status, log, pending, problem: null };
    }
    return { ...base, installed: false, mode: null, status: null, log: null, pending: false, problem };
  });
  app.post('/api/system/update', async (req, reply) => {
    requireAdmin(req);
    const { action } = (req.body ?? {}) as { action?: string };
    if (action !== 'check' && action !== 'update') throw new HttpError(400, 'action må være check eller update');
    if (oppdaterer) {
      try {
        if (action === 'check') {
          if (await oppdaterer.status(true)) return { ok: true, mode: 'docker' };
        } else if (await oppdaterer.status()) {
          await oppdaterer.oppdater();
          reply.code(202);
          return { ok: true, mode: 'docker' };
        }
      } catch (err) {
        if (err instanceof OppdatererFeil) throw new HttpError(err.status === 409 ? 409 : 502, `Skjold Oppdaterer: ${err.message}`);
        throw err;
      }
    }
    if (!readUpdate()) {
      throw new HttpError(409, iDocker
        ? 'Oppdatereren er ikke installert. Installer Skjold Oppdaterer i Unraid (malen skjold-oppdaterer) på nettverket skjold.'
        : 'Oppdatereren er ikke installert. Installer Skjold Oppdaterer (Docker) eller kjør scripts/install-updater.sh (Proxmox).');
    }
    mkdirSync(updDir, { recursive: true });
    writeFileSync(join(updDir, `${action}.request`), new Date().toISOString());
    return { ok: true, mode: 'fil' };
  });

  // ---------- avspillingsenheter (Lyrion: Squeezebox, Skjold, Røst) ----------
  const oFetch = deps.outputsFetch ?? fetch;
  const lmsUrl = () => db.getSetting('lmsUrl') || '';
  // Lyrion funnet automatisk (lyrionFinn.ts) når lmsUrl er tom. Hurtiglagres i 10 minutter (1 minutt når ingen ble funnet).
  // lmsUrl i innstillingene overstyrer alltid.
  let lyrionAuto: { at: number; funnet: FunnetLyrion | null } | null = null;
  /** Alle Lyrion-serverne søket fant (den første er lyrionAuto). */
  let lyrionAutoAlle: FunnetLyrion[] = [];
  let lyrionLeter: Promise<FunnetLyrion | null> | null = null;
  const finnLyrionSelv = async (): Promise<FunnetLyrion | null> => {
    if (deps.lyrionFinn === false) return null;
    const ttl = lyrionAuto?.funnet ? 10 * 60_000 : 60_000;
    if (lyrionAuto && Date.now() - lyrionAuto.at < ttl) return lyrionAuto.funnet;
    lyrionLeter ??= finnAlleLyrion({ fetch: oFetch, ...(deps.lyrionFinn ?? {}) })
      .catch(() => [] as FunnetLyrion[])
      .then((alle) => {
        lyrionAutoAlle = alle;
        const funnet = alle[0] ?? null;
        if (funnet?.url !== lyrionAuto?.funnet?.url) skjoldCache = null;
        lyrionAuto = { at: Date.now(), funnet };
        if (funnet) app.log.info(`Lyrion funnet automatisk: ${funnet.url} (${funnet.via})`);
        return funnet;
      })
      .finally(() => { lyrionLeter = null; });
    return lyrionLeter;
  };
  /** Innstillingen kan ha flere adresser (komma eller mellomrom). Den første er hoved-Lyrion. */
  const lmsUrls = () => lmsUrl().split(/[\s,]+/).filter(Boolean);
  const lyrion = () => {
    const url = lmsUrls()[0] || lyrionAuto?.funnet?.url || '';
    return url ? new Lyrion(url, oFetch) : null;
  };
  /** Lyrion å bruke nå: innstillingen, ellers den som er funnet automatisk (leter hvis det trengs). */
  const lyrionNå = async () => {
    if (!lmsUrl()) await finnLyrionSelv();
    return lyrion();
  };
  let skjoldCache: { at: number; list: SkjoldInfo[] } | null = null;
  /**
   * Skjold-enhetene: de i innstillingen skjoldHosts (og de de kjenner, /api/rom), pluss Lyrion-spillerne som svarer
   * på http://<ip>:8765/api/status. Hurtiglagres i 5 minutter.
   */
  const skjoldDevices = async (spillere: LyrionPlayer[] = []) => {
    const seeds = (db.getSetting('skjoldHosts') || '').split(/[\s,]+/).filter(Boolean);
    const andre = deps.skjoldKilder ?? [];
    if (!seeds.length && !spillere.length && !andre.length) return [];
    if (skjoldCache && Date.now() - skjoldCache.at < 5 * 60_000) return skjoldCache.list;
    // Kildene: innstillingen (og de enhetene kjenner), andre kilder (f.eks. Skjold Cloud), så Lyrion-spillernes IP.
    const kjente = seeds.length ? (await discoverSkjold(seeds, oFetch)).map((x) => ({ ...x, kilde: 'innstilling' })) : [];
    const fraAndre = await Promise.all(andre.map((k) => k(spillere).catch(() => [] as SkjoldInfo[])));
    const fraSpillere = await skjoldFraSpillere(spillere, oFetch, 1500, [...kjente, ...fraAndre.flat()].map((k) => k.base)).catch(() => []);
    const list = samleSkjold([kjente, ...fraAndre, fraSpillere]);
    skjoldCache = { at: Date.now(), list };
    return list;
  };
  // Skjold-enhetene fra Skjold Cloud (sky:<id>): direkte på hjemmenettet når de svarer der, ellers via Skjold Cloud.
  const sky = new SkyEnheter({
    kobling: () => cloud.kobling(), fetch: deps.skyEnheter?.fetch ?? deps.cloud?.fetch, lokalFetch: oFetch,
    intervallMs: deps.skyEnheter?.intervallMs, lokalMs: deps.skyEnheter?.lokalMs,
    log: { info: (m) => app.log.info(m), warn: (m) => app.log.warn(m) },
  });
  sky.start();
  app.addHook('onClose', async () => sky.stopp());
  // ---------- flere Lyrion-servere: de andre på hjemmenettet legges til av seg selv ----------
  /** Hvilken Lyrion-server hver spiller hører til (fra forrige liste). Mangler den: hoved-Lyrion. */
  const spillerServer = new Map<string, string>();
  let lyrionAlle: { at: number; liste: FunnetLyrion[] } | null = null;
  let lyrionAlleLeter: Promise<FunnetLyrion[]> | null = null;
  const LYRION_VIA: Record<FunnetLyrion['via'], string> = {
    navn: 'i Docker-stacken', 'host.docker.internal': 'på verten', gateway: 'på verten', lokal: 'på samme maskin', udp: 'funnet på nettet (UDP)',
    innstilling: 'satt i innstillingene', finner: 'funnet av Skjold-finner', enhet: 'funnet av en Skjold-enhet', nettsok: 'funnet med nettsøk',
  };
  /**
   * Alle Lyrion-serverne serveren kjenner: innstillingen (flere adresser går), de den finner selv (UDP, stacken, verten)
   * og de fra «Søk etter spillere». Samme server (UUID fra serverstatus) står én gang. Hurtiglagres i 10 minutter;
   * etter første gang svarer den med det den har og leter på nytt i bakgrunnen.
   */
  const alleLyrion = async (): Promise<FunnetLyrion[]> => {
    const hent = () => (lyrionAlleLeter ??= (async () => {
      const ekstra = [
        ...lmsUrls().map((u) => ({ url: /^https?:\/\//.test(u) ? u : `http://${u}${/:\d+$/.test(u) ? '' : ':9000'}`, via: 'innstilling' as const })),
        ...søkt.lyrion,
      ];
      // Søket etter Lyrion (UDP, stacken, verten) er det samme som finner hoved-Lyrion, og hurtiglagres der.
      if (deps.lyrionFinn !== false) await finnLyrionSelv();
      const liste = samleLyrion([...await finnAlleLyrion({ fetch: oFetch, ekstra, bareEkstra: true }), ...(deps.lyrionFinn === false ? [] : lyrionAutoAlle)]);
      lyrionAlle = { at: Date.now(), liste };
      return liste;
    })().catch(() => lyrionAlle?.liste ?? []).finally(() => { lyrionAlleLeter = null; }));
    if (lyrionAlle && Date.now() - lyrionAlle.at < 10 * 60_000) return lyrionAlle.liste;
    if (lyrionAlle) { void hent(); return lyrionAlle.liste; }
    return hent();
  };
  /** De andre Lyrion-serverne (ikke hoved-Lyrion). Bare når serveren leter selv, eller søket har funnet noe. */
  const andreLyrion = async (hoved: Lyrion): Promise<FunnetLyrion[]> => {
    if (deps.lyrionFinn === false && !søkt.lyrion.length && lmsUrls().length < 2) return [];
    const alle = await alleLyrion();
    const h = alle.find((x) => x.url.toLowerCase() === hoved.adresse.toLowerCase());
    return alle.filter((x) => x !== h && x.url.toLowerCase() !== hoved.adresse.toLowerCase() && !(h?.uuid && x.uuid === h.uuid));
  };
  const serverNavn = (l: { url: string; name?: string }) => l.name || (() => { try { return new URL(l.url).hostname; } catch { return l.url; } })();

  const playerOf = async (id: string): Promise<{ lms: Lyrion; player: string; vei?: Vei }> => {
    if (id.startsWith(SKY_PREFIKS)) return sky.mål(id);
    if (!id.startsWith('lms:')) throw new HttpError(404, 'Ukjent enhet');
    const lms = await lyrionNå();
    const url = spillerServer.get(id.slice(4).toLowerCase());
    if (url && (!lms || url.toLowerCase() !== lms.adresse.toLowerCase())) return { lms: new Lyrion(url, oFetch), player: id.slice(4) };
    if (!lms) throw new HttpError(400, 'Lyrion er ikke satt opp');
    return { lms, player: id.slice(4) };
  };

  // ---------- «Søk etter spillere»: Skjold-finner, Skjold-enhetene og nettsøket (spillerSok.ts) ----------
  /** Nøkkelen Skjold-finner får første gang (lages her, lagres i databasen, aldri i koden). */
  const finnerNokkel = () => {
    let k = db.getSetting('finnerNokkel');
    if (!k) { k = randomBytes(32).toString('hex'); db.setSetting('finnerNokkel', k); }
    return k;
  };
  const finner = deps.spillerSok ? new FinnerKlient({ url: deps.spillerSok.finnerUrl ?? config.finnerUrl, gateway: deps.spillerSok.gateway, nokkel: finnerNokkel, fetch: deps.spillerSok.fetch ?? oFetch }) : null;
  type Søkt = { at: number; nettAt: number; dlna: { location: string; kilde: DlnaKilde }[]; lyrion: { url: string; via: FunnetLyrion['via']; name?: string }[]; nett: string[]; fraNett: Funn };
  let søkt: Søkt = { at: 0, nettAt: 0, dlna: [], lyrion: [], nett: [], fraNett: { dlna: [], lyrion: [] } };
  let søker: Promise<Søkt> | null = null;
  /** Nettene nettsøket leter i: SKJOLD_LOCAL_URL, VERT_IP, serverens LAN-adresser, Lyrion og Skjold-enhetene. */
  const nettene = () => deps.spillerSok?.nett ?? nettFra([
    ...(config.localUrls ?? []), config.vertIp, ...(deps.lyd?.lan ?? lanUrls(config.port || 4747)), lyrion()?.adresse,
    ...(skjoldCache?.list ?? []).map((x) => x.base), ...(db.getSetting('skjoldHosts') || '').split(/[\s,]+/),
  ]);
  /** Spør Skjold-finner og Skjold-enhetene (og nettsøket når `nett`). Ett søk om gangen. */
  const søkSpillere = (nett = false): Promise<Søkt> => (søker ??= (async () => {
    if (!deps.spillerSok) return søkt;
    const baser = [...(skjoldCache?.list ?? []).map((x) => x.base)];
    const [fin, enh] = await Promise.all([finner?.funn(nett) ?? null, fraEnheter(baser, oFetch)]);
    let fraNett = søkt.fraNett;
    let nettAt = søkt.nettAt;
    const nettListe = nettene();
    if (nett && deps.spillerSok.nettsok !== false && nettListe.length) {
      fraNett = await nettsok({ nett: nettListe, fetch: oFetch, apen: deps.spillerSok.apen, erLyrion: async (u) => Boolean(await bekreftLyrion(u, oFetch)) });
      nettAt = Date.now();
    }
    const ny: Søkt = {
      at: Date.now(), nettAt, nett: nettListe, fraNett,
      dlna: [
        ...(fin?.dlna ?? []).map((d) => ({ location: d.location, kilde: 'finner' as const })),
        ...enh.dlna.map((d) => ({ location: d.location, kilde: 'enhet' as const })),
        ...fraNett.dlna.map((d) => ({ location: d.location, kilde: 'nettsok' as const })),
      ],
      lyrion: [
        ...(fin?.lyrion ?? []).map((l) => ({ url: l.url, via: 'finner' as const, name: l.name })),
        ...enh.lyrion.map((l) => ({ url: l.url, via: 'enhet' as const, name: l.name })),
        ...fraNett.lyrion.map((l) => ({ url: l.url, via: 'nettsok' as const, name: l.name })),
      ],
    };
    // Nye Lyrion-servere: let på nytt neste gang.
    if (ny.lyrion.some((l) => !søkt.lyrion.some((x) => x.url === l.url))) lyrionAlle = null;
    søkt = ny;
    return ny;
  })().catch(() => søkt).finally(() => { søker = null; }));

  // ---------- DLNA-spillerne (dlna:<udn>, se dlna.ts) ----------
  const dlnaManuelle = () => (db.getSetting('dlnaManuelle') || '').split('\n').map((x) => x.trim()).filter(Boolean);
  const dlna = new DlnaUtganger({
    fetch: deps.dlna?.fetch ?? oFetch,
    ssdp: deps.dlna?.ssdp ?? false,
    manuelle: dlnaManuelle,
    kilder: async () => (deps.spillerSok ? (Date.now() - søkt.at > 60_000 ? await søkSpillere() : søkt).dlna : []),
    intervallMs: deps.dlna ? deps.dlna.intervallMs : 0,
    pollMs: deps.dlna?.pollMs,
    log: (m) => app.log.info(m),
  });
  dlna.start();
  app.addHook('onClose', async () => dlna.stopp());
  // Ved oppstart: søk etter spillere (med nettsøket) litt etter at serveren er oppe.
  if (deps.spillerSok && deps.spillerSok.vedStart !== false) {
    setTimeout(() => void søkSpillere(true).then(() => dlna.sok()).catch(() => undefined), 20_000).unref?.();
  }
  const dlnaSpiller = (id: string): DlnaSpiller => {
    const sp = dlna.spiller(id);
    if (!sp) throw new HttpError(404, 'Fant ikke DLNA-spilleren. Trykk «Søk på nytt».');
    return sp;
  };
  /** Lyrion, Skjold-enhetene og DLNA-spillerne bak samme metoder (control, status, radio). */
  const spillerOf = async (id: string): Promise<{ lms: Avspiller; player: string; vei?: Vei; dlna?: DlnaSpiller }> => {
    if (id.startsWith(DLNA_PREFIKS)) { const sp = dlnaSpiller(id); return { lms: sp, player: id, dlna: sp }; }
    return playerOf(id);
  };
  const outErr = (err: unknown): never => {
    if (err instanceof HttpError) throw err;
    throw new HttpError(424, `Lyrion: ${(err as Error).message}`);
  };

  /** Spillerne fra de andre Lyrion-serverne, merket med serveren de hører til. */
  const fraAndreLyrion = async (hoved: Lyrion | null, spillereHoved: LyrionPlayer[]): Promise<{ outputs: Output[]; servere: { id: string; navn: string; url: string; funnet: string }[] }> => {
    const andre = hoved ? await andreLyrion(hoved).catch(() => [])
      : søkt.lyrion.length ? await alleLyrion() : [];
    if (!andre.length) return { outputs: [], servere: [] };
    const per = await Promise.all(andre.map(async (l) => {
      try { return { l, sp: await new Lyrion(l.url, oFetch).players() }; } catch { return { l, sp: [] as LyrionPlayer[] }; }
    }));
    const skjold = await skjoldDevices([...spillereHoved, ...per.flatMap((p) => p.sp)]).catch(() => []);
    const outputs: Output[] = [];
    for (const { l, sp } of per) {
      const server = { id: l.uuid ?? l.url, navn: serverNavn(l) };
      for (const o of await listOutputs(new Lyrion(l.url, oFetch), skjold, sp)) {
        spillerServer.set(o.id.slice(4).toLowerCase(), l.url);
        outputs.push({ ...o, server, funnet: `Lyrion ${LYRION_VIA[l.via]}` });
      }
    }
    return { outputs, servere: per.map(({ l }) => ({ id: l.uuid ?? l.url, navn: serverNavn(l), url: l.url, funnet: LYRION_VIA[l.via] })) };
  };

  app.get('/api/outputs', async () => {
    // Skjold-enhetene fra Skjold Cloud kommer i tillegg (de Lyrion her kjenner, står bare én gang).
    const fraSky = (spillere: LyrionPlayer[] = []) => sky.utganger(spillere).catch(() => []);
    const fraDlna = () => dlna.utganger().catch(() => [] as Output[]);
    const lms = await lyrionNå();
    // Hent annonserte spillere også uten en hovedserver. Bruk samme mellomlager som DLNA.
    const utenHoved = async (feil?: string) => {
      if (deps.spillerSok && Date.now() - søkt.at > 60_000) await søkSpillere(false);
      const [andre, skyListe, dl] = await Promise.all([fraAndreLyrion(lms, []), fraSky(), fraDlna()]);
      return {
        configured: !!lms || !!andre.outputs.length,
        ...(andre.servere.length ? { servere: andre.servere } : {}),
        outputs: [...andre.outputs, ...skyListe, ...dl],
        ...(feil && !andre.outputs.length ? { error: feil } : {}),
      };
    };
    if (!lms) return utenHoved(deps.lyrionFinn === false ? undefined : IKKE_FUNNET);
    // Funnet automatisk: si hvor, så appen kan vise det.
    const auto = !lmsUrl() && lyrionAuto?.funnet ? { lyrion: { url: lyrionAuto.funnet.url, auto: true, via: lyrionAuto.funnet.via } } : {};
    try {
      const spillere = await lms.players();
      const [andre, dl] = await Promise.all([fraAndreLyrion(lms, spillere), fraDlna()]);
      let hoved = await listOutputs(lms, await skjoldDevices(spillere).catch(() => []), spillere);
      for (const o of hoved) spillerServer.delete(o.id.slice(4).toLowerCase());
      // Flere Lyrion-servere: appen grupperer spillerne per server.
      const servere = andre.servere.length ? [{ id: 'hoved', navn: `${serverNavn({ url: lms.adresse, name: lyrionAuto?.funnet?.name })}`, url: lms.adresse, funnet: lmsUrl() ? LYRION_VIA.innstilling : LYRION_VIA[lyrionAuto?.funnet?.via ?? 'innstilling'] }, ...andre.servere] : [];
      if (servere.length) hoved = hoved.map((o) => ({ ...o, server: { id: 'hoved', navn: servere[0]!.navn } }));
      // Samme spiller hos to servere: den som er koblet til, vinner.
      const sett = new Set(hoved.map((o) => o.id));
      const ekstra = andre.outputs.filter((o) => !sett.has(o.id) || (o.connected && !hoved.find((h) => h.id === o.id)?.connected));
      hoved = hoved.filter((o) => !ekstra.some((e) => e.id === o.id));
      return { configured: true, ...auto, ...(servere.length ? { servere } : {}), outputs: [...hoved, ...ekstra, ...await fraSky(spillere), ...dl] };
    } catch (err) {
      // Den automatisk funne svarer ikke lenger: let på nytt neste gang.
      if (!lmsUrl()) lyrionAuto = null;
      return utenHoved(`Fikk ikke kontakt med Lyrion: ${(err as Error).message}`);
    }
  });

  /**
   * «Søk etter spillere» / «Søk på nytt»: Skjold-finner, Skjold-enhetene, nettsøket, SSDP og Lyrion.
   * Høyst én gang i minuttet (nettsøket tar tid).  POST /api/outputs/sok → {dlna, lyrion, nett, finner}
   */
  let sistSøk = 0;
  app.post('/api/outputs/sok', async () => {
    const nett = Date.now() - sistSøk > 60_000;
    if (nett) sistSøk = Date.now();
    // Nettsøket kan ta et halvt minutt per nett: svar etter høyst 10 s, og la resten gå ferdig i bakgrunnen
    // (velgeren henter lista på nytt hvert 8. sekund).
    const alt = søkSpillere(nett).then(() => Promise.all([dlna.sok().catch(() => 0), (async () => { lyrionAlle = null; lyrionAuto = null; await alleLyrion().catch(() => []); })()]));
    const ferdig = await Promise.race([alt.then(() => true), sov(deps.spillerSok ? 10_000 : 3000).then(() => false)]);
    const n = (await dlna.utganger(0).catch(() => [])).length;
    return { ok: true, ferdig, dlna: n, lyrion: lyrionAlle?.liste.length ?? 0, nett: søkt.nett, nettsok: nett && Boolean(deps.spillerSok) && deps.spillerSok?.nettsok !== false, ...(finner ? { finner: finner.status } : {}) };
  });

  /** DLNA i innstillingene: spillerne, de manuelle adressene og Skjold-finner.  GET /api/outputs/dlna */
  app.get('/api/outputs/dlna', async (req) => {
    requireAdmin(req);
    await dlna.utganger().catch(() => []);
    return {
      spillere: dlna.liste(), manuelle: dlnaManuelle(), ssdp: Boolean(deps.dlna?.ssdp),
      finner: finner ? finner.status : null, sok: { sist: søkt.at || null, nettsok: søkt.nettAt || null, nett: søkt.nett },
      lyrion: (lyrionAlle?.liste ?? []).map((l) => ({ url: l.url, navn: serverNavn(l), funnet: LYRION_VIA[l.via] })),
    };
  });
  /** «Legg til DLNA-spiller»: adressen til beskrivelsen (description-XML).  POST /api/outputs/dlna {url} */
  app.post('/api/outputs/dlna', async (req) => {
    requireAdmin(req);
    const url = String(((req.body ?? {}) as { url?: string }).url ?? '').trim();
    if (!/^https?:\/\/[^\s]+$/i.test(url) || url.length > 500) throw new HttpError(400, 'Skriv adressen til beskrivelsen, f.eks. http://192.168.1.40:49152/description.xml');
    let r;
    try { r = await dlna.leggTil(url, 'manuell'); } catch (err) { throw new HttpError(400, `Fikk ikke lagt til spilleren: ${(err as Error).message}`); }
    const l = dlnaManuelle();
    if (!l.includes(url)) db.setSetting('dlnaManuelle', [...l, url].join('\n'));
    return { ok: true, id: `${DLNA_PREFIKS}${r.udn}`, navn: r.navn };
  });
  app.delete('/api/outputs/dlna', async (req) => {
    requireAdmin(req);
    const url = String((req.query as Record<string, string>).url ?? '').trim();
    db.setSetting('dlnaManuelle', dlnaManuelle().filter((x) => x !== url).join('\n'));
    dlna.glem(url);
    return { ok: true };
  });

  // ---------- adressen Lyrion og Skjold-enhetene henter lyden fra (se lydadresse.ts) ----------
  // To innstillinger, hver for seg (den ene overstyrer ikke den andre):
  //   streamBase       «Adressen Lyrion henter musikk fra» (Squeezebox og andre Lyrion-spillere)
  //   streamBaseEnhet  «Adressen Skjold-enhetene henter musikk fra» (Skjold-enhetene, som kan hente lyden selv)
  // Tomt felt: serveren velger selv (kandidatene i lydadresse.ts), og testlyden bekrefter valget.
  type Mål = 'lyrion' | 'enhet';
  const SB: Record<Mål, string> = { lyrion: 'streamBase', enhet: 'streamBaseEnhet' };
  const BEKREFTET: Record<Mål, string> = { lyrion: 'lydBaseBekreftet', enhet: 'lydBaseBekreftetEnhet' };
  const FELT: Record<Mål, string> = { lyrion: '«Adressen Lyrion henter musikk fra»', enhet: '«Adressen Skjold-enhetene henter musikk fra»' };

  // Før viste innstillingene den offentlige adressen som streamBase, og «Lagre og finn enheter» la den inn for godt.
  // Den første oppryddingen (streamBaseRyddet) fjernet den bare når den var nøyaktig lik publicUrl() ved oppstart.
  // Var adressen et eget domene, eller var Skjold-adressen ukjent akkurat da, ble den stående, og flagget ble satt
  // likevel. Nå fjernes enhver offentlig adresse (ikke på hjemmenettet) én gang. Den prøves uansett til slutt.
  if (!db.getSetting('streamBaseRyddet2')) {
    for (const nøkkel of Object.values(SB)) {
      const sb = db.getSetting(nøkkel);
      if (sb && !erLokalAdresse(sb)) {
        db.setSetting(nøkkel, '');
        db.setSetting(`${nøkkel}Fjernet`, sb);
        app.log.warn(`Lyrion: fjernet den offentlige adressen (${sb}) som adresse for lyden. Serveren velger nå adressen på hjemmenettet selv.`);
      }
    }
    db.setSetting('streamBaseRyddet', '1');
    db.setSetting('streamBaseRyddet2', '1');
  }

  const svarer: Svarer = deps.lyd?.svarer ?? ((url: string) => sjekkSelv(url, fetch, 1500));
  /** Docker: containernavnene (hostname og navnene i stackene) og containerens IP-er i Docker-nettet. */
  const docker = deps.lyd?.docker !== undefined ? deps.lyd.docker : existsSync('/.dockerenv') ? {
    navn: [...new Set([hostname(), 'skjold-musikk', 'skjold-klang'].filter(Boolean))],
    ip: Object.values(networkInterfaces()).flat().filter((a) => a && a.family === 'IPv4' && !a.internal && /^172\.(1[6-9]|2\d|3[01])\./.test(a.address)).map((a) => a!.address),
  } : null;
  const lydBaseCache = new Map<Mål, { at: number; nøkkel: string; v: LydBase }>();
  /** IP-en Lyrion-serveren har (serverstatus), og vertsnavnet i adressen serveren bruker til Lyrion. */
  const lyrionAdr = async (): Promise<{ ip: string | null; vert: string | null }> => {
    const lms = lyrion();
    if (!lms) return { ip: null, vert: null };
    let vert: string | null = null;
    try { vert = new URL(lms.adresse).hostname.replace(/^\[|\]$/g, ''); } catch { /* ugyldig */ }
    try {
      const r = await lms.rpc<{ ip?: string }>('', ['serverstatus', 0, 0]);
      if (r?.ip) return { ip: String(r.ip), vert };
    } catch {
      // svarer ikke
    }
    return { ip: vert, vert };
  };
  /** Kandidatene for Lyrion eller Skjold-enhetene. Skjold-enhetene står ikke i Docker-nettet: ingen containernavn. */
  const kandidater = async (mål: Mål, forespørsel: string | null): Promise<Kandidater> => {
    const streamBase = db.getSetting(SB[mål]) || null;
    const annen = db.getSetting(SB[mål === 'lyrion' ? 'enhet' : 'lyrion']) || null;
    const port = config.port || 4747;
    const l = await lyrionAdr();
    return {
      streamBase, bekreftet: db.getSetting(BEKREFTET[mål]) || null, publicUrl: publicUrl(),
      // Den andre innstillingen er en god kandidat (samme server), men overstyrer ikke.
      lokale: config.localUrls ?? [], annen,
      lyrionIp: l.ip, lyrionVert: mål === 'lyrion' ? l.vert : null, port, vertsport: config.hostPort,
      lan: deps.lyd?.lan ?? lanUrls(port), laerte: cloud.laerteAdresser(), forespørsel,
      ...(mål === 'lyrion' && docker ? { dockerNavn: docker.navn, containerIp: docker.ip } : {}),
    };
  };
  /** Basen for lydadressene. Hurtiglagres i 5 minutter (tømmes når innstillingene lagres eller testen finner en ny). */
  const lydBase = async (req: FastifyRequest, mål: Mål = 'lyrion'): Promise<LydBase> => {
    const forespørsel = adresseFra(req.protocol, req.host);
    const nøkkel = `${db.getSetting(SB[mål])}|${db.getSetting(BEKREFTET[mål])}|${publicUrl()}|${lmsUrl() || lyrionAuto?.funnet?.url || ''}|${forespørsel}`;
    const c = lydBaseCache.get(mål);
    if (c && c.nøkkel === nøkkel && Date.now() - c.at < 5 * 60_000) return c.v;
    const v = await velgLydBase(await kandidater(mål, forespørsel), svarer);
    if (c?.v.url !== v.url) app.log.info(`${mål === 'lyrion' ? 'Lyrion' : 'Skjold-enhetene'} henter lyden fra ${v.url} (${kildeTekst(v.kilde)}${v.sjekket ? ', svarer' : ''})`);
    lydBaseCache.set(mål, { at: Date.now(), nøkkel, v });
    return v;
  };
  /** Er spilleren en Skjold-enhet? Da gjelder streamBaseEnhet. Huskes i 5 minutter. */
  const målCache = new Map<string, { at: number; mål: Mål }>();
  const målFor = async (lms: Lyrion, player: string, vei?: Vei): Promise<Mål> => {
    // Via Skjold Cloud: en Skjold-enhet (med sin egen Lyrion).
    if (vei === 'sky') return 'enhet';
    const c = målCache.get(player);
    if (c && Date.now() - c.at < 5 * 60_000) return c.mål;
    let mål: Mål = 'lyrion';
    try {
      const sp = await lms.players();
      const o = (await listOutputs(lms, await skjoldDevices(sp).catch(() => []), sp)).find((x) => x.id === `lms:${player}`);
      if (o?.kind === 'skjold') mål = 'enhet';
    } catch {
      // Lyrion svarer ikke: som en vanlig spiller
    }
    målCache.set(player, { at: Date.now(), mål });
    return mål;
  };
  const autoSvar = (b: LydBase) => ({ url: b.url, kilde: b.kilde, tekst: kildeTekst(b.kilde), sjekket: b.sjekket, prøvd: prøvdTekst(b.prøvd) });

  /**
   * Adressen enheten henter lyden fra. Via Skjold Cloud er enheten ikke på nettet her, så den får den offentlige adressen.
   */
  const lydFor = async (req: FastifyRequest, lms: Lyrion, player: string, vei?: Vei): Promise<LydBase> => {
    if (vei !== 'sky') return lydBase(req, await målFor(lms, player));
    const pub = publicUrl();
    if (!pub) throw new HttpError(409, 'Skjold Musikk har ingen adresse utenfra, så enheten kan ikke hente musikken via Skjold Cloud. Slå på fjerntilgang for Musikk i Skjold Cloud.');
    return { url: pub.replace(/\/+$/, ''), kilde: 'offentlig', sjekket: false };
  };

  app.get('/api/outputs/settings', async (req) => {
    requireAdmin(req);
    const auto = lmsUrl() ? null : await finnLyrionSelv();
    const [base, enhet] = await Promise.all([lydBase(req, 'lyrion'), lydBase(req, 'enhet')]);
    const fjernet = db.getSetting('streamBaseFjernet') || null;
    return {
      // Bare det admin har skrevet inn (null = serveren velger selv). Før stod den offentlige adressen her.
      lmsUrl: lmsUrl() || null, skjoldHosts: db.getSetting('skjoldHosts') || '',
      streamBase: db.getSetting('streamBase') || null, streamBaseEnhet: db.getSetting('streamBaseEnhet') || null,
      // Adressen Lyrion og Skjold-enhetene faktisk får nå, og hvorfor (og hva som ble prøvd og feilet).
      streamBaseAuto: autoSvar(base), streamBaseEnhetAuto: autoSvar(enhet),
      ...(fjernet ? { streamBaseFjernet: fjernet } : {}),
      // «Funnet automatisk: http://…» i innstillingene (null når lmsUrl er satt eller ingen ble funnet).
      lmsAuto: auto ? { url: auto.url, via: auto.via, name: auto.name ?? null } : null,
      ...(!lmsUrl() && !auto && deps.lyrionFinn !== false ? { lmsFeil: IKKE_FUNNET } : {}),
    };
  });

  app.put('/api/outputs/settings', async (req) => {
    requireAdmin(req);
    const b = (req.body ?? {}) as { lmsUrl?: string; skjoldHosts?: string; streamBase?: string; streamBaseEnhet?: string };
    if (b.lmsUrl !== undefined) db.setSetting('lmsUrl', b.lmsUrl.trim());
    if (b.skjoldHosts !== undefined) db.setSetting('skjoldHosts', b.skjoldHosts.trim());
    const merknader: string[] = [];
    for (const mål of ['lyrion', 'enhet'] as const) {
      const verdi = mål === 'lyrion' ? b.streamBase : b.streamBaseEnhet;
      if (verdi === undefined) continue;
      const sb = verdi.trim().replace(/\/+$/, '');
      if (sb && !/^https?:\/\/[^/\s?#]+$/i.test(sb)) throw new HttpError(400, `${FELT[mål]} må være som http://192.168.1.20:4747 (uten sti)`);
      // Den offentlige adressen sendt tilbake (eldre apper sendte det feltet viste): brukes uansett til slutt.
      if (sb && publicUrl() && sb.toLowerCase() === publicUrl()!.replace(/\/+$/, '').toLowerCase()) {
        merknader.push(`${FELT[mål]}: den offentlige adressen lagres ikke. Den brukes av seg selv når ingen adresse på hjemmenettet virker.`);
        db.setSetting(SB[mål], '');
        continue;
      }
      if (sb && !erLokalAdresse(sb)) merknader.push(`${FELT[mål]}: ${sb} er ikke på hjemmenettet. Den prøves etter adressene på hjemmenettet.`);
      db.setSetting(SB[mål], sb);
    }
    skjoldCache = null;
    lydBaseCache.clear();
    målCache.clear();
    if (b.lmsUrl !== undefined && !b.lmsUrl.trim()) lyrionAuto = null; // tømt: let på nytt
    const merknad = merknader.length ? { merknad: merknader.join(' ') } : {};
    const lms = await lyrionNå();
    if (!lms) return { ok: true, players: 0, ...merknad };
    try {
      const spillere = await lms.players();
      return { ok: true, players: spillere.length, skjold: (await skjoldDevices(spillere)).length, ...merknad };
    } catch (err) {
      return outErr(err);
    }
  });

  /** Adressen Lyrion eller Skjold-enhetene henter lyden fra (for Skjold-appen o.l.).  GET /api/outputs/lydbase?for=enhet */
  app.get('/api/outputs/lydbase', async (req) => {
    const mål: Mål = (req.query as Record<string, string>).for === 'enhet' ? 'enhet' : 'lyrion';
    const v = await lydBase(req, mål);
    return { url: v.url, kilde: v.kilde, tekst: kildeTekst(v.kilde), sjekket: v.sjekket };
  });

  type Spor = { id: string; title: string; artist?: string; url?: string; album?: string; coverId?: string; durationSec?: number };
  /**
   * Adressen Lyrion henter sangen fra (Musikk-serveren). Adressen havner i Lyrion sin kø, database og nettside, så den
   * får et lydtoken (bare lyd), ikke innloggingsnøkkelen din.
   */
  const lmsItem = (u: UserRow, base: string, t: Spor) => {
    // Radio: Lyrion henter strømmen rett fra kanalen.
    if (t.id.startsWith('radio:') && t.url && /^https?:\/\//i.test(t.url)) return { url: t.url, title: t.title };
    const auth = signLydToken(secret, u.id, u.token_version);
    const title = t.artist ? `${t.title} – ${t.artist}` : t.title;
    // YouTube Music (radio og autospill): som mp3 fra Musikk-serveren, se /api/yt/lms.
    const yt = /^youtube:([\w-]{11})$/.exec(t.id);
    if (yt) return { url: `${base}/api/yt/lms/${yt[1]}.wav?t=${encodeURIComponent(auth)}`, title };
    // lms=1: Lyrion henter. Sanger den ikke kan spole i selv, får den som WAV (lyrionSpoling.ts).
    return { url: `${base}/api/stream/${encodeURIComponent(t.id)}?t=${encodeURIComponent(auth)}&lms=1`, title };
  };

  /**
   * En sang i køen til en DLNA-spiller. Formatet velges når den skal spilles, ut fra hva spilleren tar
   * (GetProtocolInfo): originalen når den kan, ellers WAV med kjent lengde (spoling virker), ellers MP3.
   */
  const dlnaKo = (u: UserRow, base: string, t: Spor): KoElement => {
    const auth = encodeURIComponent(signLydToken(secret, u.id, u.token_version));
    const felles = {
      title: t.title, ...(t.artist ? { artist: t.artist } : {}), ...(typeof t.album === 'string' && t.album ? { album: t.album } : {}),
      ...(typeof t.coverId === 'string' && t.coverId ? { cover: `${base}/api/cover/${encodeURIComponent(t.coverId)}?size=600&t=${auth}` } : {}),
    };
    // Radio: strømmen rett fra kanalen.
    if (t.id.startsWith('radio:') && t.url && /^https?:\/\//i.test(t.url)) return { title: t.title, artist: t.artist, url: t.url };
    const yt = /^youtube:([\w-]{11})$/.exec(t.id);
    if (yt) {
      return { title: t.title, artist: t.artist, los: async (sink) => {
        const v = velgFormat('audio/wav', true, sink);
        return { ...felles, url: `${base}/api/yt/lms/${yt[1]}.wav?t=${auth}`, mime: v.maate === 'wav' ? v.mime : 'audio/wav' };
      } };
    }
    return { title: t.title, artist: t.artist, los: async (sink) => {
      const f = await dlnaFormat(t.id).catch(() => null);
      let v = velgFormat(f?.type, Boolean(f?.lengde), sink);
      let sek = typeof t.durationSec === 'number' && t.durationSec > 0 ? t.durationSec : undefined;
      if (v.maate === 'wav') {
        const { sourceId, id } = splitId(t.id);
        const w = await dlnaSek(t.id, await library.source(sourceId).stream(id)).catch(() => null);
        // Lengden kan ikke leses (ffprobe): send originalen, så spiller den i alle fall.
        if (w) sek = w; else v = { maate: 'orig', mime: f?.type?.split(';')[0] || 'audio/mpeg' };
      }
      const url = `${base}/api/stream/${encodeURIComponent(t.id)}?t=${auth}&dlna=${v.maate}&ct=${encodeURIComponent(v.mime)}`;
      return { ...felles, url, mime: v.mime, ...(sek ? { durationSec: sek } : {}) };
    } };
  };
  const dlnaErr = (err: unknown): never => {
    if (err instanceof HttpError) throw err;
    throw new HttpError(424, `DLNA: ${(err as Error).message}`);
  };

  /**
   * Lydadresser for avspilling på en enhet appen har funnet på nettet den er på (ikke serverens nett): appen styrer
   * Lyrion der selv, og trenger signerte adresser (lydtoken, bare lyd) til sangene. `path` er relativ, så appen kan
   * sette foran adressen den selv bruker til serveren (den som virker fra nettet appen er på).
   *   POST /api/outputs/lydadresser {tracks:[{id,title,artist?,url?}]} → {items:[{url, path, title}]}
   *
   * DLNA-spillere appen fant selv (Mac-appen): `dlna: {sink}` (formatene spilleren tar, fra GetProtocolInfo) gir
   * formatet serveren velger for DLNA (som dlnaKo), med MIME-type, lengde, artist, album og omslag:
   *   → {items:[{url, path, title, mime, durationSec?, artist?, album?, cover?, coverPath?, live?}]}
   */
  app.post('/api/outputs/lydadresser', async (req) => {
    const b = (req.body ?? {}) as { tracks?: Spor[]; dlna?: { sink?: unknown } };
    if (!Array.isArray(b.tracks) || !b.tracks.length) throw new HttpError(400, 'Ingen sanger');
    const base = (publicUrl() || `${req.protocol}://${req.headers.host}`).replace(/\/+$/, '');
    const relativ = (u?: string) => (u && u.startsWith(`${base}/api/`) ? u.slice(base.length) : null);
    if (b.dlna && typeof b.dlna === 'object') {
      const sink = Array.isArray(b.dlna.sink) ? b.dlna.sink.filter((x): x is string => typeof x === 'string').slice(0, 200) : [];
      const spor = b.tracks.slice(0, 300).filter((t) => t && typeof t.id === 'string' && typeof t.title === 'string');
      const items = await Promise.all(spor.map(async (t) => {
        const k = dlnaKo(me(req), base, t);
        if (!k.los) return { url: k.url ?? '', path: null, title: t.title, ...(t.artist ? { artist: t.artist } : {}), mime: '', live: true };
        try {
          const el = await k.los(sink);
          return { ...el, path: relativ(el.url), ...(el.cover ? { coverPath: relativ(el.cover) } : {}) };
        } catch {
          // Formatet kunne ikke velges (kilden svarer ikke): samme adresse som Lyrion får, appen gjetter typen.
          const it = lmsItem(me(req), base, t);
          return { url: it.url, path: relativ(it.url), title: t.title, ...(t.artist ? { artist: t.artist } : {}), mime: '' };
        }
      }));
      return { items };
    }
    const items = b.tracks.slice(0, 300).filter((t) => t && typeof t.id === 'string' && typeof t.title === 'string').map((t) => {
      const it = lmsItem(me(req), base, t);
      // Radio o.l. har egen adresse (ingen sti på serveren).
      const m = /^https?:\/\/[^/]+(\/api\/.*)$/.exec(it.url);
      const path = m && !(t.id.startsWith('radio:') && t.url) ? m[1]! : null;
      return { url: path ? `${base}${path}` : it.url, path, title: it.title };
    });
    return { items };
  });

  // ---------- testlyden og «prøv adressene med Lyrion» ----------
  const TESTLYD = testLyd();
  app.get('/api/outputs/testlyd/:navn', async (_req, reply) => {
    reply.header('content-type', 'audio/wav').header('content-length', String(TESTLYD.length)).header('cache-control', 'no-store');
    return reply.send(TESTLYD);
  });
  const sov = (ms: number) => new Promise((r) => setTimeout(r, ms));

  /**
   * Det beste beviset: be Lyrion hente testlyden fra hver adresse etter tur. Køen er én testlyd per adresse, i
   * rekkefølgen kandidatene har. Får Lyrion ikke hentet en, hopper den til neste (som med sangene). Den første Lyrion
   * henter, virker. Den lagres (lydBaseBekreftet), så neste avspilling bruker den uten selvsjekk.
   */
  const provMedLyrion = async (lms: Lyrion, player: string, u: UserRow, mål: Mål, k: Kandidater, hopp: string[] = [], selv: Prøvd[] = []) => {
    const liste = alleKandidater(k).filter((c) => !hopp.includes(c.url));
    const prøvd: Prøvd[] = [];
    if (!liste.length) return { funnet: null as { url: string; kilde: LydKilde } | null, prøvd };
    vakter.get(player)?.stopp();
    const navn = randomBytes(6).toString('hex');
    const auth = signLydToken(secret, u.id, u.token_version);
    const items = liste.map((c, i) => ({ url: `${c.url}/api/outputs/testlyd/${navn}-${i}.wav?t=${encodeURIComponent(auth)}`, title: `Skjold Musikk – test ${i + 1} av ${liste.length}` }));
    const siden = Date.now();
    await lms.playQueue(player, items, 0).catch(outErr);
    const frist = siden + (deps.lyd?.provMs ?? Math.min(40_000, 8000 + 5000 * liste.length));
    const mønster = new RegExp(`${navn}-(\\d+)\\.wav`);
    let treff = -1;
    const avvist = new Map<number, number>();
    while (Date.now() < frist) {
      await sov(Math.min(500, vaktMs));
      for (const h of lydLogg) {
        const m = h.at >= siden ? mønster.exec(h.sti) : null;
        if (!m) continue;
        const i = Number(m[1]);
        if (h.status < 400) treff = treff < 0 ? i : Math.min(treff, i);
        else avvist.set(i, h.status);
      }
      if (treff >= 0) break;
      const st = await lms.status(player).catch(() => null);
      // Lyrion er ferdig med køen uten å hente noe.
      if (st && !st.playing && st.index >= liste.length - 1 && Date.now() - siden > 3000) break;
    }
    await lms.release(player).catch(() => undefined);
    const selvGrunn = new Map(selv.filter((p) => !p.ok && p.grunn).map((p) => [p.url, p.grunn!]));
    liste.forEach((c, i) => {
      if (treff >= 0 && i > treff) return; // ikke prøvd: en tidligere virket
      if (i === treff) return prøvd.push({ ...c, ok: true });
      const lyr = avvist.has(i) ? `Lyrion kom fram, men fikk HTTP ${avvist.get(i)}` : 'Lyrion kom ikke fram';
      prøvd.push({ ...c, ok: false, grunn: selvGrunn.has(c.url) ? `${lyr} (serveren selv: ${selvGrunn.get(c.url)})` : lyr });
    });
    const funnet = treff >= 0 ? liste[treff]! : null;
    if (funnet && funnet.kilde !== 'innstilling') {
      db.setSetting(BEKREFTET[mål], funnet.url);
      lydBaseCache.delete(mål);
      app.log.info(`${mål === 'lyrion' ? 'Lyrion' : 'Skjold-enheten'} hentet testlyden fra ${funnet.url} (${kildeTekst(funnet.kilde)}). Den brukes nå.`);
    }
    return { funnet, prøvd };
  };

  // ---------- hoppvakten: stopp når Lyrion hopper gjennom køen uten å spille (se hoppVakt.ts) ----------
  interface VaktInfo {
    vakt: HoppVakt; stopp: () => void; siden: number; base: LydBase; u: UserRow; mål: Mål; spor: Spor[]; forespørsel: string | null;
    /** Via Skjold Cloud: enheten er ikke på nettet her, så de lokale adressene prøves ikke. */
    sky?: boolean;
  }
  const vakter = new Map<string, VaktInfo>();
  const stoppet = new Map<string, LydFeil & { at: number }>();
  /** Når adressene sist ble prøvd med Lyrion for spilleren (én gang per ti minutter). */
  const sistProvd = new Map<string, number>();
  const vaktMs = deps.lyd?.vaktMs ?? 1500;
  /** Følg spilleren i ett minutt etter at en kø er sendt. */
  const startVakt = (lms: Lyrion, player: string, info: Omit<VaktInfo, 'vakt' | 'stopp' | 'siden'>) => {
    vakter.get(player)?.stopp();
    stoppet.delete(player);
    const vakt = new HoppVakt();
    const siden = Date.now();
    let ferdig = false;
    const timer = setInterval(async () => {
      if (ferdig) return;
      if (Date.now() - siden > 60_000) return stopp();
      const st = await lms.status(player).catch(() => null);
      if (!st || ferdig) return;
      if (!vakt.mat({ index: st.index, positionSec: st.positionSec })) return;
      stopp();
      await lms.control(player, 'stop').catch(() => undefined);
      await vaktSlo(lms, player, { ...info, vakt, stopp, siden }).catch((e: Error) => app.log.warn(`Hoppvakten: ${e.message}`));
    }, vaktMs);
    timer.unref?.();
    const stopp = () => { ferdig = true; clearInterval(timer); if (vakter.get(player)?.vakt === vakt) vakter.delete(player); };
    vakter.set(player, { ...info, vakt, stopp, siden });
  };
  /**
   * Vakten slo til. Første gang (per ti minutter): prøv adressene med Lyrion. Virker en, spilles køen igjen derfra,
   * med den adressen. Ellers stoppes avspillingen, og appen får feilen med alle adressene som ble prøvd.
   */
  const vaktSlo = async (lms: Lyrion, player: string, v: VaktInfo) => {
    const f = lydFeilmelding(lydLogg, v.siden, v.base.url, v.u.id);
    // Den bekreftede adressen virker ikke lenger: glem den.
    if (v.base.kilde === 'bekreftet') { db.setSetting(BEKREFTET[v.mål], ''); lydBaseCache.delete(v.mål); }
    // Lyrion kom ikke fram i det hele tatt (ingen forespørsel): prøv de andre adressene.
    const ingenKontakt = !lydLogg.some((h) => h.at >= v.siden && (h.uid === undefined || h.uid === v.u.id));
    const sist = sistProvd.get(player) ?? 0;
    if (ingenKontakt && !v.sky && Date.now() - sist > 10 * 60_000) {
      sistProvd.set(player, Date.now());
      const k = await kandidater(v.mål, v.forespørsel);
      const r = await provMedLyrion(lms, player, v.u, v.mål, k, [v.base.url], v.base.prøvd);
      // Har ingenting spilt, fra sangen du valgte. Ellers fra sangen der hoppingen begynte.
      const førsteFeil = v.vakt.spilt ? Math.max(0, v.vakt.førsteFeil ?? 0) : 0;
      if (r.funnet && v.spor.length) {
        const ny: LydBase = { url: r.funnet.url, kilde: r.funnet.kilde, sjekket: true };
        await lms.playQueue(player, v.spor.slice(førsteFeil).map((t) => lmsItem(v.u, ny.url, t)), 0);
        startVakt(lms, player, { ...v, base: ny, spor: v.spor.slice(førsteFeil) });
        app.log.warn(`Lyrion-spilleren ${player} fikk ikke hentet lyden fra ${v.base.url}. Den hentet den fra ${ny.url} (${kildeTekst(ny.kilde)}), og køen spilles igjen derfra.`);
        return;
      }
      const prøvd = [`${v.base.url} (${kildeTekst(v.base.kilde)}): Lyrion kom ikke fram`, ...prøvdTekst(r.prøvd)];
      stoppet.set(player, { ...f, prøvd, innstilling: true, at: Date.now() });
    } else {
      stoppet.set(player, { ...f, ...(v.base.prøvd ? { prøvd: prøvdTekst(v.base.prøvd) } : {}), at: Date.now() });
    }
    app.log.warn(`Lyrion-spilleren ${player} hoppet over flere sanger på rad uten å spille. Stoppet. ${f.årsak}`);
  };
  app.addHook('onClose', async () => { for (const v of vakter.values()) v.stopp(); });

  app.post('/api/outputs/:id/add', async (req) => {
    const oid = (req.params as { id: string }).id;
    const b = (req.body ?? {}) as { track?: Spor; next?: boolean };
    if (!b.track) throw new HttpError(400, 'Ingen sang');
    if (oid.startsWith(DLNA_PREFIKS)) {
      await dlnaSpiller(oid).add('', dlnaKo(me(req), (await lydBase(req, 'enhet')).url, b.track), Boolean(b.next)).catch(dlnaErr);
      return { ok: true };
    }
    const { lms, player, vei } = await playerOf(oid);
    await lms.add(player, lmsItem(me(req), (await lydFor(req, lms, player, vei)).url, b.track), Boolean(b.next)).catch(outErr);
    return { ok: true };
  });

  // Spill en kø på en enhet. Lyrion henter lyden fra Musikk-serveren selv (med et lydtoken).
  app.post('/api/outputs/:id/play', async (req) => {
    const oid = (req.params as { id: string }).id;
    const b = (req.body ?? {}) as { tracks?: Spor[]; index?: number; positionSec?: number };
    if (!b.tracks?.length) throw new HttpError(400, 'Ingen sanger');
    // DLNA: serveren holder køen og henter sangene til spilleren én og én (adressen som for Skjold-enhetene).
    if (oid.startsWith(DLNA_PREFIKS)) {
      const sp = dlnaSpiller(oid);
      const start = Math.max(0, b.index ?? 0);
      const base = await lydBase(req, 'enhet');
      const spor = b.tracks.slice(start, start + 300).filter((t) => t && typeof t.id === 'string' && typeof t.title === 'string');
      await sp.playQueue('', spor.map((t) => dlnaKo(me(req), base.url, t)), 0, b.positionSec ?? 0).catch(dlnaErr);
      return { ok: true, base: start };
    }
    const { lms, player, vei } = await playerOf(oid);
    // Bare køen fra sangen du står på og 300 videre (det før trenger ikke enheten).
    const start = Math.max(0, b.index ?? 0);
    const mål = await målFor(lms, player, vei);
    const base = await lydFor(req, lms, player, vei);
    const spor = b.tracks.slice(start, start + 300);
    const r = await lms.playQueue(player, spor.map((t) => lmsItem(me(req), base.url, t)), 0, b.positionSec ?? 0).catch(outErr);
    startVakt(lms, player, { base, u: me(req), mål, spor, forespørsel: adresseFra(req.protocol, req.host), sky: vei === 'sky' });
    return { ok: true, base: start + (r?.base ?? 0) };
  });

  /**
   * Hvorfor enheten ikke fikk hentet sangene (for spillerne appen styrer selv: appen har sin egen hoppvakt).
   *   GET /api/outputs/lydfeil?siden=<ms> → {melding, årsak, råd, base}
   */
  app.get('/api/outputs/lydfeil', async (req) => {
    const siden = Number((req.query as Record<string, string>).siden) || Date.now() - 60_000;
    return lydFeilmelding(lydLogg, siden, undefined, me(req).id);
  });

  /**
   * «Test avspilling på enheten»: Lyrion får en kort testlyd fra serveren (samme adresse og lydtoken som sangene).
   * Serveren ser om Lyrion hentet den, og leser statusen til spilleren. Kom Lyrion ikke fram, prøves de andre
   * adressene etter tur (provMedLyrion), og den første som virker, lagres. Etterpå går spilleren tilbake til det den
   * holdt på med.  POST /api/outputs/:id/test → {ok, base, kilde, mål, hentet, spilte, melding, årsak?, råd?, prøvd?, byttet?}
   */
  app.post('/api/outputs/:id/test', async (req) => {
    const oid = (req.params as { id: string }).id;
    if (oid.startsWith(DLNA_PREFIKS)) return testDlna(req, oid);
    const { lms, player, vei } = await playerOf(oid);
    const u = me(req);
    const mål = await målFor(lms, player, vei);
    const base = await lydFor(req, lms, player, vei);
    vakter.get(player)?.stopp();
    const navn = `${randomBytes(6).toString('hex')}.wav`;
    const siden = Date.now();
    const auth = signLydToken(secret, u.id, u.token_version);
    await lms.playQueue(player, [{ url: `${base.url}/api/outputs/testlyd/${navn}?t=${encodeURIComponent(auth)}`, title: 'Skjold Musikk – test' }], 0).catch(outErr);
    const frist = siden + (deps.lyd?.testMs ?? 8000);
    let hentet = false, avvist = false, spilte = false;
    while (Date.now() < frist) {
      await sov(Math.min(500, vaktMs));
      const mine = lydLogg.filter((h) => h.at >= siden && h.sti.includes(navn));
      hentet = mine.some((h) => h.status < 400);
      avvist = mine.some((h) => h.status >= 400);
      const st = await lms.status(player).catch(() => null);
      if (st && st.playing && st.positionSec > 0) spilte = true;
      if (avvist || (hentet && spilte)) break;
    }
    await lms.release(player).catch(() => undefined);
    const fra = `${base.url} (${kildeTekst(base.kilde)})`;
    const felles = { base: base.url, kilde: base.kilde, mål };
    if (hentet && spilte) return { ok: true, ...felles, hentet, spilte, melding: `Enheten spilte testlyden fra ${fra}.` };
    if (hentet) return { ok: false, ...felles, hentet, spilte, melding: `Enheten hentet testlyden fra ${fra}, men den spilte ikke.`, årsak: 'Lyrion fikk lyden, men spilleren startet ikke.', råd: 'Sjekk at spilleren er på og koblet til Lyrion (Lyrion → Innstillinger → Spiller).' };
    const f = lydFeilmelding(lydLogg.filter((h) => h.sti.includes(navn)), siden, base.url, u.id);
    if (avvist) return { ok: false, ...felles, hentet, spilte, melding: f.melding, årsak: f.årsak, råd: f.råd };
    // Via Skjold Cloud: bare den offentlige adressen gjelder.
    if (vei === 'sky') return { ok: false, ...felles, hentet, spilte, melding: f.melding, årsak: f.årsak, råd: 'Enheten henter lyden via Skjold Cloud fra den offentlige adressen. Sjekk at fjerntilgang for Musikk er på i Skjold Cloud.' };
    // Lyrion kom ikke fram: prøv de andre adressene etter tur.
    if (base.kilde === 'bekreftet') { db.setSetting(BEKREFTET[mål], ''); lydBaseCache.delete(mål); }
    const r = await provMedLyrion(lms, player, u, mål, await kandidater(mål, adresseFra(req.protocol, req.host)), [base.url], base.prøvd);
    sistProvd.set(player, Date.now());
    const prøvd = [`${fra}: Lyrion kom ikke fram`, ...prøvdTekst(r.prøvd)];
    if (r.funnet) {
      const ny = `${r.funnet.url} (${kildeTekst(r.funnet.kilde)})`;
      if (base.kilde === 'innstilling') {
        return {
          ok: false, ...felles, hentet: false, spilte: false, prøvd, funnet: r.funnet.url, innstilling: true,
          melding: `Lyrion kom ikke fram til ${fra}, men hentet testlyden fra ${ny}.`,
          årsak: `Adressen i ${FELT[mål]} virker ikke for Lyrion.`,
          råd: `Tøm feltet (da velger serveren ${r.funnet.url} selv), eller skriv inn ${r.funnet.url}.`,
        };
      }
      return {
        ok: true, ...felles, base: r.funnet.url, kilde: 'bekreftet', byttet: true, hentet: true, spilte: false, prøvd,
        melding: `Lyrion kom ikke fram til ${fra}, men hentet testlyden fra ${ny}. Den brukes nå.`,
      };
    }
    return { ok: false, ...felles, hentet, spilte, prøvd, innstilling: true, melding: f.melding, årsak: `${f.årsak} Ingen av adressene virket.`, råd: f.råd };
  });

  /** «Test avspilling» på en DLNA-spiller: testlyden som WAV, og se om spilleren henter og spiller den. */
  const testDlna = async (req: FastifyRequest, oid: string) => {
    const sp = dlnaSpiller(oid);
    const u = me(req);
    const base = await lydBase(req, 'enhet');
    const navn = `${randomBytes(6).toString('hex')}.wav`;
    const siden = Date.now();
    const auth = signLydToken(secret, u.id, u.token_version);
    const sink = await sp.formater();
    const mime = velgFormat('audio/wav', true, sink).mime;
    await sp.playQueue('', [{ title: 'Skjold Musikk – test', los: async () => ({ url: `${base.url}/api/outputs/testlyd/${navn}?t=${encodeURIComponent(auth)}`, mime: /wav|wave/.test(mime) ? mime : 'audio/wav', title: 'Skjold Musikk – test', durationSec: 2 }) }], 0).catch(dlnaErr);
    const frist = siden + (deps.lyd?.testMs ?? 8000);
    let hentet = false, spilte = false;
    while (Date.now() < frist) {
      await sov(Math.min(500, vaktMs));
      hentet = lydLogg.some((h) => h.at >= siden && h.sti.includes(navn) && h.status < 400);
      const st = await sp.status().catch(() => null);
      if (st?.playing) spilte = true;
      if (hentet && spilte) break;
    }
    await sp.release('').catch(() => undefined);
    const felles = { base: base.url, kilde: base.kilde, mål: 'enhet' as const };
    const fra = `${base.url} (${kildeTekst(base.kilde)})`;
    if (hentet && spilte) return { ok: true, ...felles, hentet, spilte, melding: `Spilleren spilte testlyden fra ${fra}.` };
    if (hentet) return { ok: false, ...felles, hentet, spilte, melding: `Spilleren hentet testlyden fra ${fra}, men startet ikke`, årsak: 'Spilleren tok imot adressen, men spilte ikke.', råd: `Formatene spilleren sier den tar: ${sink.slice(0, 8).join(', ') || 'ukjent'}. Sjekk at den er på og ikke brukes av en annen app.` };
    return { ok: false, ...felles, hentet, spilte, melding: `Spilleren hentet ikke testlyden fra ${fra}`, årsak: 'Spilleren kom ikke fram til Skjold Musikk.', råd: 'Sett «Adressen Skjold-enhetene henter musikk fra» (SKJOLD_LOCAL_URL) til serverens adresse på hjemmenettet, f.eks. http://192.168.1.20:4747.' };
  };

  app.post('/api/outputs/:id/control', async (req) => {
    const { lms, player, dlna: erDlna } = await spillerOf((req.params as { id: string }).id);
    const b = (req.body ?? {}) as { action?: string; value?: number };
    if (!b.action) throw new HttpError(400, 'action mangler');
    // Du hoppet selv: ikke en feil. Stopp/slutt: vakten trengs ikke lenger.
    if (b.action === 'next' || b.action === 'previous' || b.action === 'index' || b.action === 'seek') vakter.get(player)?.vakt.manuell();
    if (b.action === 'stop' || b.action === 'release') { vakter.get(player)?.stopp(); stoppet.delete(player); }
    await lms.control(player, b.action, b.value).catch(erDlna ? dlnaErr : outErr);
    return { ok: true };
  });

  app.get('/api/outputs/:id/status', async (req) => {
    const { lms, player, dlna: erDlna } = await spillerOf((req.params as { id: string }).id);
    const st = await lms.status(player).catch(erDlna ? dlnaErr : outErr);
    // Hoppvakten stoppet avspillingen: appen viser feilen (i fem minutter, eller til neste kø).
    const f = stoppet.get(player);
    if (f && Date.now() - f.at < 5 * 60_000) return { ...st, feil: { melding: f.melding, årsak: f.årsak, råd: f.råd, base: f.base, ...(f.prøvd?.length ? { prøvd: f.prøvd } : {}), ...(f.innstilling ? { innstilling: true } : {}), at: f.at } };
    return st;
  });

  // ---------- radio (Radio Browser, egne kanaler, favoritt 1–4, spilles nå) ----------
  registerRadio(app, { db, me, fetch: deps.radioFetch, apne: deps.radioApne, playerOf: spillerOf });
  // Opptak av sanger fra radio (KLANG_OPPTAK_DIR). Nye sanger: be Navidrome skanne biblioteket.
  const radioOpptak = new RadioOpptak({
    db, dir: config.opptakDir, apne: deps.radioApne, log: (m) => app.log.warn(m),
    rescan: () => { for (const s of library.enabled()) if (s instanceof NavidromeSource) void s.startScan().catch(() => undefined); },
  });
  registerRadioOpptak(app, { opptak: radioOpptak, me, requireAdmin });
  app.addHook('onClose', async () => radioOpptak.stoppAlle());
  if (deps.lyricsSchedule && radioOpptak.configured) setInterval(() => void radioOpptak.tikk().catch(() => undefined), 30_000).unref();

  // ---------- Podme (admin styrer kontoen og kan gi andre lyttetilgang) ----------
  let podmeClient: PodmeClient | null = null;
  const makePodme = () => {
    const email = db.getSetting('podmeEmail') ?? '';
    const password = db.getSetting('podmePassword') ?? '';
    podmeClient = email && password
      ? new PodmeClient(email, password, {
          load: () => JSON.parse(db.getSetting('podmeTokens') || 'null'),
          save: (t) => db.setSetting('podmeTokens', t ? JSON.stringify(t) : ''),
        }, deps.podmeFetch ?? fetch)
      : null;
  };
  makePodme();
  const podmeFor = (req: FastifyRequest) => {
    const u = me(req);
    return u.role === 'admin' || db.hasPodmeAccess(u.id) ? podmeClient : null;
  };

  app.put('/api/podme/access/:id', async (req) => {
    requireAdmin(req);
    const id = Number((req.params as { id: string }).id);
    const { enabled, email } = (req.body ?? {}) as { enabled?: boolean; email?: string };
    if (!Number.isSafeInteger(id) || typeof enabled !== 'boolean') throw new HttpError(400, 'Ugyldig valg');
    const user = db.getUser(id);
    if (!user) throw new HttpError(404, 'Fant ikke brukeren');
    if (user.role === 'admin') throw new HttpError(400, 'Administratorer har allerede tilgang');
    if (enabled && (!podmeClient || email !== db.getSetting('podmeEmail'))) throw new HttpError(409, 'Podme-kontoen er endret. Åpne innstillingene på nytt.');
    db.setPodmeAccess(id, enabled);
    return { ok: true };
  });
  // Podme-feil får 4xx-koder, så appen viser meldingen (502/503/504 tolkes som «serveren er nede»).
  const podmeHttp = (err: unknown): never => {
    if (err instanceof PodmeError) throw new HttpError(err.status >= 500 || err.status === 401 ? 424 : err.status, `Podme: ${err.message}`);
    throw new HttpError(424, `Podme: ${(err as Error).message}`);
  };

  app.get('/api/podme', async (req) => {
    requireAdmin(req);
    const test = Boolean((req.query as Record<string, string>).test);
    let error = podmeClient?.lastError ?? null;
    let username: string | undefined;
    if (test && podmeClient) {
      podmeClient.resetBackoff();
      try {
        username = (await podmeClient.me()).username;
        error = null;
      } catch (err) {
        error = (err as Error).message;
      }
    }
    const users = db.listUsers().filter((u) => u.role === 'user').map((u) => ({
      id: u.id, username: u.username, displayName: u.display_name, enabled: db.hasPodmeAccess(u.id),
    }));
    return { users, configured: Boolean(podmeClient), email: db.getSetting('podmeEmail') || null, loggedIn: Boolean(db.getSetting('podmeTokens')), error, username };
  });

  app.put('/api/podme', async (req) => {
    requireAdmin(req);
    const b = (req.body ?? {}) as { email?: string; password?: string };
    if (!b.email?.trim()) throw new HttpError(400, 'E-post mangler');
    const samePerson = b.email.trim() === db.getSetting('podmeEmail');
    if (!b.password && !samePerson) throw new HttpError(400, 'Passord mangler');
    if (!samePerson) db.clearPodmeAccess();
    db.setSetting('podmeEmail', b.email.trim());
    if (b.password) db.setSetting('podmePassword', b.password);
    db.setSetting('podmeTokens', '');
    makePodme();
    try {
      const who = await podmeClient!.me();
      return { ok: true, ...who };
    } catch (err) {
      return podmeHttp(err);
    }
  });

  app.delete('/api/podme', async (req) => {
    requireAdmin(req);
    db.clearPodmeAccess();
    for (const k of ['podmeEmail', 'podmePassword', 'podmeTokens']) db.setSetting(k, '');
    podmeClient = null;
    return { ok: true };
  });

  // Lyden til en Podme-episode, med filnavn og -endelse så den også kan lastes ned til telefonen.
  app.get('/api/podme/stream/:id', async (req, reply) => {
    const pm = podmeFor(req);
    if (!pm) throw new HttpError(404, 'Podme er ikke satt opp');
    const id = Number((req.params as { id: string }).id);
    const src = await pm.audioSource(id).catch((err) => {
      if (me(req).role === 'admin') return podmeHttp(err);
      throw new HttpError(424, 'Kunne ikke hente lyden fra Podme');
    });
    if (!req.headers.range || /^bytes=0-/.test(String(req.headers.range))) req.log.info({ podme: id, kind: src.kind }, 'Podme-lyd');
    if (src.kind === 'hls') {
      // Mange småbiter: settes sammen til én fil første gang (tar noen sekunder), så spilleren kan hoppe i den.
      const fil = await podmeFil(join(config.dataDir, 'podme-lyd'), id, src.url).catch((e: Error) => {
        req.log.warn({ err: e }, 'Podme: fikk ikke satt sammen lyden');
        if (me(req).role !== 'admin') throw new HttpError(424, 'Kunne ikke hente lyden fra Podme');
        throw new HttpError(502, `Fikk ikke hentet lyden fra Podme (${e.message})`);
      });
      reply.header('content-disposition', `attachment; filename="podme-${id}.m4a"`);
      return sendFile(req, reply, fil);
    }
    return pipeUpstream(req, reply, { url: src.url }, 0, `podme-${id}`);
  });

  // ---------- Skjold-enhetene: delt oppsett (ingen dobbel innlogging) ----------
  // Skjold-enhetene (S1, Node, Touch …) og Skjold-appen skal ikke trenge eget oppsett av Musikk, Podme og Lyrion.
  // En enhet i et hjem på samme Skjold-konto får et tjenestetoken (scope musikk.enhet, 5 min) fra Skjold Cloud.
  // Uten Skjold Cloud bruker enheten en vanlig Musikk-innlogging (tokenet Skjold-appen ga den).
  //   POST /api/skjold/enhet             {navn, base, lyrion} → status. Fyller inn Lyrion og enheten når de mangler her.
  //   POST /api/skjold/enhet/innlogging  (bare tjenestetoken) → Musikk-token for kontoeieren, så Skjold-appen slipper å logge inn
  //   GET  /api/skjold/enhet/podme       → tilgangsnøkkelen til Podme (enheten låner den; fornyelsen skjer bare her)
  /** Brukeren som eier Skjold-kontoen serveren er koblet til (eller første admin). */
  const eierBruker = (): UserRow | undefined => {
    const sub = cloud.accountSub();
    return (sub ? db.getUserBySub(sub) : undefined) ?? db.listUsers().find((u) => u.role === 'admin');
  };
  const enhetTilgang = async (req: FastifyRequest): Promise<{ user: UserRow; sky: boolean }> => {
    const jwt = fraHeader(req.headers);
    if (jwt) {
      const r = await tjenesteSjekker.sjekk(jwt, { scope: 'musikk.enhet' });
      if (!r.ok) throw new HttpError(401, `Ugyldig tjenestetoken: ${r.feil}`);
      const u = eierBruker();
      if (!u) throw new HttpError(409, 'Skjold Musikk har ingen admin ennå');
      return { user: u, sky: true };
    }
    const h = String(req.headers.authorization ?? '');
    const payload = readToken(secret, h.startsWith('Bearer ') ? h.slice(7).trim() : undefined);
    const user = payload ? db.getUser(payload.uid) : undefined;
    // Et lydtoken (fra Lyrion-køen) gir ikke enhetsoppsett eller Podme.
    if (!payload || payload.sc !== undefined || !user || user.token_version !== payload.tv) throw new HttpError(401, 'Ikke logget inn');
    return { user, sky: false };
  };
  /** «192.168.1.20:9000» eller «http://192.168.1.20:9000» → adressen, ellers null (ingen stier, brukernavn o.l.). */
  const enhetAdresse = (v: unknown, port: number): string | null => {
    const m = /^(?:(https?):\/\/)?([A-Za-z0-9.-]{1,253})(?::(\d{1,5}))?\/?$/.exec(String(v ?? '').trim());
    if (!m || (m[3] && (Number(m[3]) < 1 || Number(m[3]) > 65535))) return null;
    return `${m[1] ?? 'http'}://${m[2]}:${m[3] ?? port}`;
  };
  const MAKS_SKJOLD_HOSTS = 20;
  app.post('/api/skjold/enhet', async (req) => {
    const t = await enhetTilgang(req);
    const b = (req.body ?? {}) as { lyrion?: string; base?: string };
    const fylt: string[] = [];
    // Bare når det mangler, og bare for admin: det brukeren har skrevet inn selv, vinner alltid.
    if (t.user.role === 'admin') {
      const lyr = enhetAdresse(b.lyrion, 9000);
      if (lyr && !lmsUrl()) { db.setSetting('lmsUrl', lyr); fylt.push('lyrion'); }
      const base = enhetAdresse(b.base, 8765);
      const hosts = (db.getSetting('skjoldHosts') || '').split(/[\s,]+/).filter(Boolean);
      if (base && hosts.length < MAKS_SKJOLD_HOSTS && !hosts.some((x) => enhetAdresse(x, 8765) === base)) {
        db.setSetting('skjoldHosts', [...hosts, base].join(', '));
        fylt.push('enhet');
      }
      if (fylt.length) skjoldCache = null;
    }
    return {
      server: 'skjold-musikk', version: VERSION, url: publicUrl() || null, via: t.sky ? 'skjold-cloud' : 'innlogging',
      bruker: t.user.display_name || t.user.username,
      podme: { configured: t.user.role === 'admin' && Boolean(podmeClient) }, lyrion: lmsUrl() || null, fylt,
    };
  });
  app.post('/api/skjold/enhet/innlogging', async (req) => {
    const t = await enhetTilgang(req);
    if (!t.sky) throw new HttpError(403, 'Krever tjenestetoken fra Skjold Cloud');
    const b = (req.body ?? {}) as { navn?: string };
    const navn = String(b.navn ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 40) || 'Skjold-enhet';
    return { token: signToken(secret, t.user.id, t.user.token_version, `Skjold via ${navn}`), user: publicUser(t.user, false), url: publicUrl() || null, version: VERSION };
  });
  app.get('/api/skjold/enhet/podme', async (req, reply) => {
    const t = await enhetTilgang(req);
    reply.header('cache-control', 'no-store');
    if (t.user.role !== 'admin' || !podmeClient) return { configured: false };
    try {
      return { configured: true, ...(await podmeClient.lån()) };
    } catch (err) {
      return { configured: true, error: (err as Error).message };
    }
  });

  // ---------- podkaster ----------
  // Feeder og episoder hentes fra adresser brukerne skriver inn: bare offentlige adresser (nettvern.ts).
  const pFetch = deps.podcastFetch ?? lagTryggFetch();
  const feedOrNull = (url: string) => soft<PodcastFeed | null>(getFeed(url, pFetch).catch(() => null), 8000, null);

  // Delte brukere følger podkaster lokalt. Podme-kontoens følgerliste og historikk er private.
  const sharedFeed = async (pm: PodmeClient, feedUrl: string, pages = 3) => {
    const id = podmeShowId(feedUrl);
    if (!Number.isSafeInteger(id) || id <= 0 || feedUrl !== 'podme:' + id) throw new HttpError(400, 'Ugyldig Podme-podkast');
    const episodes = await pm.episodes(id, pages).catch(() => { throw new HttpError(424, 'Kunne ikke hente podkasten fra Podme'); });
    return {
      feedUrl, provider: 'podme', title: episodes[0]?.podcastTitle || 'Podme', image: episodes[0]?.image,
      episodes: episodes.map(({ progress: _p, ...e }) => e),
    };
  };

  app.get('/api/podcasts', async (req) => {
    const u = me(req);
    const pm = podmeFor(req);
    const shared = u.role !== 'admin' && pm !== null;
    const subs = db.podcastSubs(u.id).filter((s) => !isPodme(s.feedUrl) || shared);
    const progress = db.podcastProgress(u.id);
    const feeds = await Promise.all(subs.map((s) => pm && isPodme(s.feedUrl)
      ? soft<PodcastFeed | null>(sharedFeed(pm, s.feedUrl, 1).catch(() => null), 8000, null)
      : feedOrNull(s.feedUrl)));
    const shows = subs.map((s, i) => ({
      ...s,
      provider: isPodme(s.feedUrl) ? 'podme' : undefined,
      categories: feeds[i]?.categories,
      latestAt: feeds[i]?.episodes[0]?.publishedAt ?? null,
      unplayed: feeds[i]?.episodes.slice(0, 50).filter((e) => !progress[e.guid]?.completed).length ?? 0,
    })).sort((a, b) => (b.latestAt ?? '').localeCompare(a.latestAt ?? ''));
    // Nye episoder fra alt du abonnerer på, uten de du har hørt ferdig.
    const latest = feeds.flatMap((f) => (f ? f.episodes.slice(0, 5).map((e) => ({ ...e, show: f.title, progress: progress[e.guid] ?? null })) : []))
      .filter((e) => !e.progress?.completed)
      .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))
      .slice(0, 30);
    // Påbegynte episoder («Fortsett å lytte»).
    const allEpisodes = new Map(feeds.flatMap((f) => (f ? f.episodes.map((e) => [e.guid, { ...e, show: f.title }] as const) : [])));
    const inProgress = Object.entries(progress)
      .filter(([, p]) => !p.completed && p.positionSec > 30)
      .sort((a, b) => b[1].updatedAt.localeCompare(a[1].updatedAt))
      .map(([guid, p]) => (allEpisodes.has(guid) ? { ...allEpisodes.get(guid)!, progress: p } : null))
      .filter(Boolean)
      .slice(0, 10);
    if (!pm || shared) return { shows, latest, inProgress, podmeShared: shared, recap: podcastRecap(db, u.id, shows) };
    let podmeError: string | null = null;
    const note = (err: Error) => { podmeError ??= err.message; return []; };
    // Først det som ikke kom fram til Podme sist, så «Fortsett å lytte» der stemmer.
    await soft(pushPendingPodme(db, pm, u.id).catch(() => 0), 5000, 0);
    const [pShows, pFeed, pCont] = await Promise.all([
      soft(pm.myPodcasts().catch(note), 8000, []),
      soft(pm.feed().catch(note), 8000, []),
      soft(pm.continueListening().catch(note), 8000, []),
    ]);
    // Lyttehistorikken fra Podme inn her (det nyeste vinner), og svaret bygges fra den lagrede fremdriften.
    importPodmeProgress(db, u.id, [...pCont, ...pFeed]);
    const merged = db.podcastProgress(u.id);
    const names = new Map(pShows.map((s) => [s.feedUrl, s.title]));
    const named = <T extends { guid: string; feedUrl: string; show?: string; publishedAt?: string }>(e: T) => ({ ...e, show: e.show ?? names.get(e.feedUrl), progress: merged[e.guid] ?? null });
    const pLatest = pFeed.map(named).filter((e) => !e.progress?.completed);
    const pInProgress = pCont.map(named).filter((e) => e.progress && !e.progress.completed && e.progress.positionSec > 0)
      .sort((a, b) => b.progress!.updatedAt.localeCompare(a.progress!.updatedAt));
    return {
      recap: podcastRecap(db, u.id, [...pShows, ...shows]),
      shows: [...pShows.map((s) => ({ ...s, latestAt: null, unplayed: 0 })), ...shows],
      latest: [...pLatest, ...latest].sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '')).slice(0, 30),
      inProgress: [...pInProgress, ...inProgress].sort((a, b) => (b!.progress?.updatedAt ?? '').localeCompare(a!.progress?.updatedAt ?? '')).slice(0, 10),
      podmeError,
    };
  });

  app.get('/api/podcasts/top', async (req) => ({ shows: await topPodcasts(pFetch, String((req.query as { country?: string }).country ?? 'no').toLowerCase()).catch(() => []) }));

  app.get('/api/podcasts/search', async (req) => {
    const q = String((req.query as Record<string, string>).q ?? '').trim();
    if (!q) return { shows: [] };
    try {
      const pm = podmeFor(req);
      const url = /^https?:/i.test(q);
      const [podme, nrk, apple] = await Promise.all([
        pm && !url ? soft(pm.search(q).catch(() => []), 8000, []) : Promise.resolve([]),
        url ? Promise.resolve([]) : soft(searchNrk(q, pFetch).catch(() => []), 8000, []),
        searchPodcasts(q, pFetch).catch((err) => (pm || !url ? [] : Promise.reject(err))),
      ]);
      // NRK sine egne programmer først. NRK-podkaster fra Apple og Podme bruker gamle RSS-feeder som ikke
      // lenger oppdateres (derfor mangler nye episoder): de byttes ut med NRK-versjonen.
      const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9æøå]+/g, ' ').trim();
      const nrkShows = [...nrk];
      const isNrkCopy = (s: { title: string }) => nrkShows.some((n) => norm(n.title) === norm(s.title));
      const missing = [...podme, ...apple].filter((s) => /\bnrk\b/i.test(s.author ?? '') && !nrkShows.some((n) => norm(n.title) === norm(s.title)));
      if (missing.length) {
        const found = await soft(Promise.all(missing.slice(0, 5).map((s) => searchNrk(s.title, pFetch).then((r) => r.find((n) => norm(n.title) === norm(s.title)) ?? null).catch(() => null))), 8000, []);
        for (const f of found) if (f && !nrkShows.some((n) => n.feedUrl === f.feedUrl)) nrkShows.push(f);
      }
      return { shows: [...nrkShows, ...podme.filter((s) => !isNrkCopy(s)), ...apple.filter((s) => !isNrkCopy(s))] };
    } catch (err) {
      throw new HttpError(502, `Podkastsøket feilet: ${(err as Error).message}`);
    }
  });

  // NRK: slå opp den ferske lydadressen og send appen dit (podkast-mp3 eller HLS for radioprogrammer).
  app.get('/api/podcasts/nrk/audio/:type/:id', async (req, reply) => {
    const { type, id } = req.params as { type: string; id: string };
    if (type !== 'podcast' && type !== 'series') throw new HttpError(400, 'Ugyldig type');
    const url = await nrkAudio(type, id, pFetch).catch((e: Error) => { throw new HttpError(502, `NRK: ${e.message}`); });
    return reply.redirect(url, 302);
  });

  app.get('/api/podcasts/feed', async (req) => {
    const { url, refresh } = req.query as Record<string, string>;
    if (url && isPodme(url)) {
      const pm = podmeFor(req);
      if (!pm) throw new HttpError(404, 'Podme er ikke satt opp');
      const id = podmeShowId(url);
      const u = me(req);
      if (u.role !== 'admin') {
        const feed = await sharedFeed(pm, url);
        return { ...feed, subscribed: db.podcastSubs(u.id).some((s) => s.feedUrl === url), progress: db.podcastProgress(u.id, url) };
      }
      await soft(pushPendingPodme(db, pm, u.id).catch(() => 0), 5000, 0);
      const [episodes, mine] = await Promise.all([pm.episodes(id).catch(podmeHttp), pm.myPodcasts().catch(() => [])]);
      const show = mine.find((s) => s.feedUrl === url);
      const first = episodes[0];
      // Podme-historikken inn her; det som er hørt her (og er nyere) beholdes.
      importPodmeProgress(db, u.id, episodes);
      const progress = db.podcastProgress(u.id, url);
      return {
        feedUrl: url,
        title: show?.title ?? first?.title ?? 'Podme',
        author: show?.author,
        image: show?.image ?? first?.image,
        description: show?.description,
        categories: show?.categories ?? [],
        provider: 'podme',
        episodes: episodes.map(({ progress: _p, ...e }) => e),
        subscribed: Boolean(show),
        progress,
      };
    }
    if (!url || !(/^https?:\/\//i.test(url) || isNrk(url))) throw new HttpError(400, 'url mangler');
    let feed: PodcastFeed;
    try {
      feed = await getFeed(url, pFetch, Boolean(refresh));
    } catch (err) {
      throw new HttpError(502, `Fikk ikke hentet podkasten: ${(err as Error).message}`);
    }
    const u = me(req);
    const subscribed = db.podcastSubs(u.id).some((s) => s.feedUrl === url);
    return { ...feed, subscribed, progress: db.podcastProgress(u.id, url) };
  });

  app.post('/api/podcasts', async (req) => {
    const { feedUrl } = (req.body ?? {}) as { feedUrl?: string };
    if (!feedUrl) throw new HttpError(400, 'feedUrl mangler');
    if (isPodme(feedUrl)) {
      const pm = podmeFor(req);
      if (!pm) throw new HttpError(404, 'Podme er ikke satt opp');
      const u = me(req);
      if (u.role === 'admin') await pm.follow(podmeShowId(feedUrl), true).catch(podmeHttp);
      else {
        const feed = await sharedFeed(pm, feedUrl, 1);
        if (!feed.episodes.length) throw new HttpError(404, 'Fant ingen episoder');
        db.subscribePodcast(u.id, feed);
      }
      return { ok: true };
    }
    let feed: PodcastFeed;
    try {
      feed = await getFeed(feedUrl, pFetch);
    } catch (err) {
      throw new HttpError(502, `Fikk ikke hentet podkasten: ${(err as Error).message}`);
    }
    db.subscribePodcast(me(req).id, { feedUrl, title: feed.title, author: feed.author, image: feed.image });
    return { ok: true };
  });

  app.delete('/api/podcasts', async (req) => {
    const url = String((req.query as Record<string, string>).url ?? '');
    if (isPodme(url)) {
      const pm = podmeFor(req);
      if (me(req).role !== 'admin') db.unsubscribePodcast(me(req).id, url);
      else if (pm) await pm.follow(podmeShowId(url), false).catch(podmeHttp);
      return { ok: true };
    }
    db.unsubscribePodcast(me(req).id, url);
    return { ok: true };
  });

  app.put('/api/podcasts/progress', async (req) => {
    const b = (req.body ?? {}) as { guid?: string; feedUrl?: string; positionSec?: number; durationSec?: number; completed?: boolean };
    if (!b.guid || !b.feedUrl || typeof b.positionSec !== 'number') throw new HttpError(400, 'guid, feedUrl og positionSec må være med');
    const uid = me(req).id;
    // Podme: send fremdriften tilbake, så du fortsetter på samme sted i Podme-appen. Raden står som «ikke sendt»
    // til Podme har svart, så den prøves igjen ved neste synk hvis det feiler.
    if (isPodme(b.feedUrl) && !podmeFor(req)) throw new HttpError(403, 'Du har ikke tilgang til Podme');
    const pm = me(req).role === 'admin' && isPodme(b.feedUrl) && Number.isFinite(podmeEpisodeId(b.guid)) ? podmeFor(req) : null;
    const positionSec = Math.max(0, b.positionSec);
    const updatedAt = db.savePodcastProgress(uid, { guid: b.guid, feedUrl: b.feedUrl, positionSec, durationSec: b.durationSec, completed: b.completed, synced: !pm });
    if (pm) {
      const saved = db.podcastProgress(uid, b.feedUrl)[b.guid];
      if (saved) {
        pushPodmeProgress(db, pm, uid, { guid: b.guid, feedUrl: b.feedUrl, ...saved, updatedAt })
          .catch((err: Error) => req.log.warn({ err }, 'kunne ikke lagre Podme-fremdrift (prøves igjen senere)'));
      }
    }
    return { ok: true };
  });

  // Synk lyttehistorikken med Podme nå: send det som mangler, og hent «Fortsett å lytte», feeden og de nyeste
  // episodene i podkastene du følger.
  app.post('/api/podme/sync', async (req) => {
    requireAdmin(req);
    const pm = podmeFor(req);
    if (!pm) throw new HttpError(404, 'Podme er ikke satt opp');
    const uid = me(req).id;
    const pushed = await pushPendingPodme(db, pm, uid, 50).catch(podmeHttp);
    const [cont, feed, mine] = await Promise.all([
      pm.continueListening().catch(podmeHttp),
      pm.feed(50).catch(podmeHttp),
      pm.myPodcasts().catch(podmeHttp),
    ]);
    let imported = importPodmeProgress(db, uid, [...cont, ...feed]);
    for (const s of mine.slice(0, 30)) {
      const eps = await pm.episodes(podmeShowId(s.feedUrl), 1).catch(() => []);
      imported += importPodmeProgress(db, uid, eps);
    }
    return { ok: true, pushed, imported };
  });

  // ---------- lydbøker og e-bøker ----------
  const books = new Books({
    db, dataDir: config.dataDir, audioDir: config.audiobookDir, ebookDir: config.ebookDir,
    absUrl: config.audiobookshelfUrl, absToken: config.audiobookshelfToken, fetch: deps.booksFetch,
    log: (m) => app.log.warn(m),
  });
  const bookRoutes = registerBooks(app, {
    books, me, requireAdmin, fetch: deps.booksFetch, skjoldOs: process.env.STUDIO_PRIVATE === '1',
  });
  if (deps.lyricsSchedule && (books.audioDir || books.ebookDir || books.absClient())) {
    // Skann kort etter oppstart, og så hver 6. time (nye bøker dukker opp av seg selv).
    setTimeout(() => void books.scan().catch(() => undefined), 20_000).unref();
    setInterval(() => void books.scan().catch(() => undefined), 6 * 3600_000).unref();
  }

  // ---------- hopp over reklame i podkaster ----------
  // Lydbiter som går igjen i flere episoder (innlagt reklame, jingler) finnes automatisk; resten markerer brukerne.
  // Adresser fra NRK og Podme (ikke fra feeder brukerne legger inn) kan ffmpeg hente selv. De andre lastes ned med
  // den trygge fetch-en først (ffmpeg ville ellers slått opp navnet og fulgt omdirigeringer på egen hånd).
  const betrodd = new Set<string>();
  const merkBetrodd = (u: string) => {
    betrodd.add(u);
    if (betrodd.size > 500) betrodd.delete(betrodd.values().next().value!);
    return u;
  };
  const ffmpegKanHente = (u: string) => betrodd.has(u) || !/^https?:\/\//i.test(u) || !!deps.podcastFetch || tillatLokaleFraMiljø();
  /** Appens lydadresse for en episode → ekte adresse (NRK og Podme slås opp på nytt hver gang). */
  const resolveEpisodeAudio = async (u: string) => {
    const nrk = /^\/api\/podcasts\/nrk\/audio\/(podcast|series)\/([^/?]+)/.exec(u);
    if (nrk) return merkBetrodd(await nrkAudio(nrk[1] as 'podcast' | 'series', decodeURIComponent(nrk[2]!), pFetch));
    const pm = /^\/api\/podme\/stream\/(\d+)/.exec(u);
    if (pm) {
      if (!podmeClient) throw new Error('Podme er ikke satt opp');
      return merkBetrodd(await podmeClient.audioUrl(Number(pm[1])));
    }
    if (!/^https?:\/\//i.test(u)) throw new Error('ukjent lydadresse');
    // Sjekk tidlig, så feilen blir tydelig (ikke i tester med egen fetch). Selve hentingen sjekkes ved tilkoblingen.
    if (!deps.podcastFetch) await sjekkOffentligAdresse(u);
    return u;
  };
  const adFinder = new AdFinder(db, config.dataDir, {
    episodes: async (feedUrl) => {
      if (isPodme(feedUrl)) return podmeClient ? (await podmeClient.episodes(podmeShowId(feedUrl), 1)).map(({ progress: _p, ...e }) => e) : [];
      return (await getFeed(feedUrl, pFetch)).episodes;
    },
    resolveAudio: resolveEpisodeAudio,
    decode: deps.adDecode ?? ((url) => (ffmpegKanHente(url) ? decode(url) : decodeViaFil(url, pFetch))),
    log: (m) => app.log.info(m),
  });

  // ---------- lagre podkaster i mediemappen på serveren (KLANG_PODKAST_DIR) ----------
  const podkastLagring = new PodkastLagring({
    db, dir: config.podcastDir, fetch: pFetch, remux: deps.remux,
    // HLS settes sammen av ffmpeg, som henter adressene i spillelista selv: bare fra NRK og Podme.
    resolve: async (u) => {
      const url = await resolveEpisodeAudio(u);
      if (/\.m3u8(\?|$)/i.test(url) && !ffmpegKanHente(url)) throw new Error('HLS-strømmer fra egne feeder kan ikke lagres');
      return url;
    },
    log: (m) => app.log.warn(m),
    feed: async (feedUrl) => {
      if (isPodme(feedUrl)) {
        if (!podmeClient) throw new Error('Podme er ikke satt opp');
        const [episodes, mine] = await Promise.all([podmeClient.episodes(podmeShowId(feedUrl), 1), podmeClient.myPodcasts().catch(() => [])]);
        const show = mine.find((x) => x.feedUrl === feedUrl);
        return { title: show?.title ?? 'Podme', image: show?.image, episodes: episodes.map(({ progress: _p, ...e }) => e) };
      }
      const f = await getFeed(feedUrl, pFetch, true);
      return { title: f.title, image: f.image, episodes: f.episodes };
    },
  });
  registerPodkastLagring(app, { lagring: podkastLagring, me, requireAdmin });
  if (deps.lyricsSchedule && podkastLagring.configured) {
    // Automatisk lagring: første runde etter tre minutter, så hver tredje time.
    const tick = () => void podkastLagring.kjorAuto().catch((e: Error) => app.log.warn(`Podkastlagring: ${e.message}`));
    setTimeout(tick, 3 * 60_000).unref();
    setInterval(tick, 3 * 3600_000).unref();
  }

  app.get('/api/podcasts/segments', async (req) => {
    const { guid, feedUrl } = req.query as Record<string, string>;
    if (!guid) throw new HttpError(400, 'guid mangler');
    const status = feedUrl ? adFinder.request(feedUrl, guid) : adFinder.status(guid);
    return { segments: db.adSegments(guid), status };
  });

  app.post('/api/podcasts/segments', async (req) => {
    const b = (req.body ?? {}) as { guid?: string; feedUrl?: string; startSec?: number; endSec?: number };
    const start = Number(b.startSec), end = Number(b.endSec);
    if (!b.guid || !b.feedUrl) throw new HttpError(400, 'guid og feedUrl mangler');
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end - start < 2 || end - start > 20 * 60) throw new HttpError(400, 'Ugyldig start eller slutt (2 s–20 min)');
    const id = db.addAdSegment({ guid: b.guid, feedUrl: b.feedUrl, startSec: start, endSec: end, kind: 'reklame', userId: me(req).id });
    return { id, segments: db.adSegments(b.guid) };
  });

  app.delete('/api/podcasts/segments/:id', async (req) => {
    if (!db.hideAdSegment(Number((req.params as { id: string }).id))) throw new HttpError(404, 'Fant ikke biten');
    return { ok: true };
  });

  // Hent sangtekster til hele biblioteket (bakgrunnsjobb).
  app.get('/api/lyrics-scan', async () => ({ ...lyricsScanner.state, stored: db.lyricsStats(), auto: lyricsAuto(), lastScan: db.getSetting('lyricsLastScan') ?? null }));
  app.post('/api/lyrics-scan', async (req) => {
    requireAdmin(req);
    return { ...lyricsScanner.start(), stored: db.lyricsStats(), auto: lyricsAuto() };
  });
  app.delete('/api/lyrics-scan', async (req) => {
    requireAdmin(req);
    lyricsScanner.stop();
    return { ok: true };
  });
  app.put('/api/lyrics-scan', async (req) => {
    requireAdmin(req);
    const b = (req.body ?? {}) as { auto?: boolean };
    if (b.auto !== undefined) db.setSetting('lyricsAutoScan', String(Boolean(b.auto)));
    return { auto: lyricsAuto() };
  });

  // Logoen til en kilde, hentet fra serveren selv (Navidrome/Jellyfin har sitt eget ikon).
  app.get('/api/sources/:id/icon', async (req, reply) => {
    const src = library.source((req.params as { id: string }).id);
    const base = src.config.url.replace(/\/+$/, '');
    const path = src.config.kind === 'navidrome' ? '/app/android-chrome-192x192.png' : src.config.kind === 'jellyfin' ? '/web/touchicon.png' : null;
    if (!path) throw new HttpError(404, 'Ingen logo');
    return pipeUpstream(req, reply, { url: base + path }, 7 * 86400);
  });

  // Omslag og artistbilder huskes i minnet (opptil ~120 MB): Navidrome og YouTube Music kan bruke flere sekunder
  // første gang, og de samme bildene vises om og om igjen i lister.
  type Img = { type: string; body: Buffer };
  const coverCache = new Bildelager<Img>(120 * 1024 * 1024);
  const coverInflight = new Map<string, Promise<Img | null>>();
  // Alle bilder lagres også på disk (data/images), så de er der med en gang etter omstart, og en
  // bakgrunnsjobb fyller den med omslag og artistbilder for hele biblioteket.
  const imageDir = join(config.dataDir, 'images');
  mkdirSync(imageDir, { recursive: true });
  const imageFile = (key: string) => join(imageDir, `${createHash('sha1').update(key).digest('hex')}.img`);
  /**
   * Er dette et bilde? Kildene kan svare 200 med en feilmelding (Navidrome gir JSON «data not found» når en sang
   * ikke finnes). Slike svar skal aldri lagres som omslag, ellers vises tomme ruter til cachen slettes.
   */
  const isImage = (b: Buffer) => b.length > 8 && (
    (b[0] === 0xff && b[1] === 0xd8) ||                                              // JPEG
    (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) ||            // PNG
    b.subarray(0, 3).toString('latin1') === 'GIF' ||
    (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') ||
    b.subarray(4, 8).toString('latin1') === 'ftyp' ||                                 // AVIF/HEIC
    /^\s*(<\?xml|<svg)/i.test(b.subarray(0, 100).toString('utf8')));
  const sniffImage = (b: Buffer) => (b[0] === 0x89 && b[1] === 0x50 ? 'image/png' : b.subarray(0, 4).toString() === 'RIFF' ? 'image/webp' : b[0] === 0x3c ? 'image/svg+xml' : 'image/jpeg');
  const cachedImage = async (key: string, load: () => Promise<{ url: string; headers?: Record<string, string> } | null>): Promise<Img | null> => {
    const hit = coverCache.hent(key);
    if (hit) return hit;
    let p = coverInflight.get(key);
    if (!p) {
      p = (async () => {
        const file = imageFile(key);
        const saved = await readFile(file).catch(() => null);
        // Et lagret svar som ikke er et bilde (fra før denne sjekken fantes): slett det og hent på nytt.
        if (saved?.length && !isImage(saved)) await unlink(file).catch(() => undefined);
        else if (saved?.length) {
          const v = { type: sniffImage(saved), body: saved };
          coverCache.husk(key, v);
          return v;
        }
        const up = await load();
        if (!up) return null;
        const res = await fetch(up.url, { headers: up.headers, signal: AbortSignal.timeout(60_000) }).catch(() => null);
        if (!res?.ok) return null;
        const body = Buffer.from(await res.arrayBuffer());
        if (!body.length || !isImage(body)) return null;
        const v = { type: res.headers.get('content-type') ?? sniffImage(body), body };
        await writeFile(file, body).catch(() => undefined);
        coverCache.husk(key, v);
        return v;
      })().catch(() => null).finally(() => coverInflight.delete(key));
      coverInflight.set(key, p);
    }
    return p;
  };
  const sendImage = (reply: FastifyReply, img: Img | null) => {
    if (!img) throw new HttpError(404, 'Fant ikke bildet');
    reply.header('content-type', img.type);
    // Bilder kan være SVG fra kildene: åpnet direkte skal de aldri kjøre skript på serverens adresse.
    reply.header('content-security-policy', "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox");
    reply.header('cache-control', 'private, max-age=604800');
    return reply.send(img.body);
  };

  // Bilder fra YouTube Music (og podkastkataloger) via serveren: i riktig størrelse (YouTube gir ofte 2000+ px),
  // og husket, så de kommer med en gang i appen. Bare kjente bildetjenester.
  const IMG_HOSTS = /(^|\.)(googleusercontent\.com|ggpht\.com|ytimg\.com|mzstatic\.com)$/i;
  const imgBucket = (n: number) => (n <= 160 ? 160 : n <= 400 ? 400 : 900);
  const sizedImage = (u: string, size: number) =>
    /googleusercontent\.com|ggpht\.com/.test(u) ? u.replace(/=(w\d+-h\d+|s\d+)[^/?#]*$/, `=w${size}-h${size}-l90-rj`) : u;
  const remoteImage = (u: string, size: number) => {
    const s = imgBucket(size);
    return cachedImage(`img:${u}@${s}`, async () => ({ url: sizedImage(u, s) }));
  };
  /** Hent bilder i forkant (f.eks. når en artistside åpnes), så de ligger klare når appen ber om dem. */
  const bildeko = new Bildeko();
  const warmImages = (urls: (string | undefined | null)[], size: number) => {
    for (const u of urls.slice(0, 12)) {
      if (!u || !u.startsWith('https://')) continue;
      try {
        if (IMG_HOSTS.test(new URL(u).hostname)) bildeko.leggTil(u + '@' + size, () => remoteImage(u, size));
      } catch { /* ugyldig adresse */ }
    }
  };
  app.get('/api/img', async (req, reply) => {
    const { u = '', s = '400' } = req.query as Record<string, string>;
    let host = '';
    try { host = new URL(u).protocol === 'https:' ? new URL(u).hostname : ''; } catch { host = ''; }
    if (!IMG_HOSTS.test(host)) throw new HttpError(400, 'Ukjent bildeadresse');
    return sendImage(reply, await remoteImage(u, Number(s) || 400));
  });

  // Artister uten eget bilde (Navidrome finner ikke alltid et): bruk omslaget fra et av albumene deres.
  let artistCovers: Map<string, string> | null = null;
  let artistCoversAt = 0;
  const delOmslag = delOppslag<Map<string, string>>();
  const huskAlbum = (albums: Album[]) => {
    const m = new Map<string, string>();
    for (const al of albums) if (al.artistId && al.coverId && !m.has(al.artistId)) m.set(al.artistId, al.coverId);
    artistCovers = m;
    artistCoversAt = Date.now();
    return m;
  };
  const artistAlbumCover = async (artistKey: string) => {
    if (artistCovers && Date.now() - artistCoversAt < 6 * 3600_000) return artistCovers.get(artistKey) ?? null;
    const kart = await delOmslag(library, 'album', async () => {
      const { albums } = await library.allAlbums();
      return huskAlbum(albums);
    }).catch(() => artistCovers);
    return kart?.get(artistKey) ?? null;
  };
  const coverImage = async (full: string, size: number): Promise<Img | null> => {
    const { sourceId, id } = splitId(full);
    const img = await cachedImage(`${full}@${size}`, () => library.source(sourceId).cover(id, size));
    if (img || !id.startsWith('ar-')) return img;
    const alt = await artistAlbumCover(`${sourceId}:${id.slice(3)}`);
    return alt ? cachedImage(`${alt}@${size}`, async () => library.source(splitId(alt).sourceId).cover(splitId(alt).id, size)) : null;
  };
  app.get('/api/cover/:id', async (req, reply) => {
    const full = (req.params as { id: string }).id;
    const size = Math.min(Math.max(Number((req.query as Record<string, string>).size) || 300, 64), 1200);
    // Omslag fra en kilde brukeren ikke har tilgang til: 404 (som albumet selv).
    const sid = splitId(full).sourceId;
    let finnes = false;
    try { finnes = Boolean(sid && library.source(sid)); } catch { finnes = false; }
    if (finnes) lib(req).source(sid);
    return sendImage(reply, await coverImage(full, size));
  });

  // Bakgrunnsjobb: hent omslag og artistbilder for hele biblioteket til disken (300 og 600 px, samt 900 px for artister, slik
  // appen ber om), så listene alltid har bildene klare. Kjører kort etter oppstart og så to ganger i døgnet.
  let warming = false;
  const warmLibraryImages = async () => {
    if (warming) return;
    warming = true;
    try {
      const [{ albums }, { artists }] = await Promise.all([
        library.allAlbums().catch(() => ({ albums: [] as Album[] })),
        library.allArtists().catch(() => ({ artists: [] as Artist[] })),
      ]);
      // Del én iterator. Unngå synkrone diskkall og flytting av hele køen per omslag.
      if (albums.length) huskAlbum(albums);
      const artistbilder = new Set(artists.map(a => a.coverId));
      const unike = new Set<string>();
      for (const liste of [artists, albums]) {
        for (const x of liste) if (x.coverId && !/^https?:/.test(x.coverId)) unike.add(x.coverId);
      }
      const ko = unike.values();
      const worker = async () => {
        for (const id of ko) {
          for (const size of artistbilder.has(id) ? [300, 600, 900] : [300, 600]) {
            const key = `${id}@${size}`;
            if (await access(imageFile(key)).then(() => true, () => false)) continue;
            if (coverInflight.has(key)) continue;
            await coverImage(id, size).catch(() => null);
            coverCache.fjern(key);
          }
        }
      };
      await Promise.all(Array.from({ length: 4 }, worker));
    } finally {
      warming = false;
    }
  };
  if (deps.lyricsSchedule) {
    setTimeout(() => void warmLibraryImages(), 60_000).unref();
    setInterval(() => void warmLibraryImages(), 12 * 3600_000).unref();
  }

  // ---------- avspillingslogg og Recap ----------
  app.post('/api/plays', async (req) => {
    const b = (req.body ?? {}) as {
      trackId?: string; title?: string; artist?: string; album?: string; albumId?: string; coverId?: string;
      genre?: string; durationMs?: number; playedMs?: number; playedAt?: string; year?: number;
      /** Stedet (bare når lyttekartet er slått på): rom, nettverksnøkkel og/eller grov posisjon. */
      place?: StedSignal;
    };
    if (!b.trackId || !b.title || !b.artist) throw new HttpError(400, 'trackId, title og artist må være med');
    const { sourceId, id } = splitId(b.trackId);
    const playedMs = Math.max(0, Math.round(b.playedMs ?? 0));
    const playId = db.addPlay({
      user_id: me(req).id,
      track_id: b.trackId, source_id: sourceId, title: b.title, artist: b.artist, album: b.album ?? null,
      album_id: b.albumId ?? null, cover_id: b.coverId ?? null, genre: b.genre ?? null,
      duration_ms: b.durationMs ?? null, played_ms: playedMs, played_at: b.playedAt ?? new Date().toISOString(),
      year: gyldigAar(b.year),
    });
    lagreStedForAvspilling(db, me(req).id, playId, b.place);
    // Samme regel som Last.fm: telles som spilt etter halve sangen eller 4 minutter.
    const counts = playedMs >= Math.min(240_000, (b.durationMs ?? 0) / 2);
    // Bare admin scrobbler til kildene, så andres lytting ikke blandes inn i admin sin konto der.
    if (counts && me(req).role === 'admin') {
      lib(req).source(sourceId).reportPlay?.(id).catch((err: Error) => req.log.warn({ err }, 'kunne ikke rapportere avspilling til kilden'));
    }
    return { ok: true, scrobbled: counts };
  });

  // Utgivelsesår til musikkalderen: avspillinger logget før året ble lagret, får året fra albumet
  // i kilden (Navidrome year, Jellyfin ProductionYear, Plex year). Litt før hver Recap, og i bakgrunnen.
  const albumAar = async (albumId: string) => {
    const { sourceId, id } = splitId(albumId);
    return (await library.source(sourceId).album(id)).year ?? null;
  };
  const aarTilRecap = (userId: number) => fyllInnAar(db, albumAar, { userId, maks: 40, fristMs: 2500 }).catch(() => 0);
  if (deps.lyricsSchedule) {
    setTimeout(() => void fyllInnAar(db, albumAar, { maks: 400, fristMs: 120_000 }).catch(() => 0), 90_000).unref();
    setInterval(() => void fyllInnAar(db, albumAar, { maks: 400, fristMs: 120_000 }).catch(() => 0), 24 * 3600_000).unref();
  }

  app.get('/api/recap/:year', async (req) => {
    const year = Number((req.params as { year: string }).year);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new HttpError(400, 'Ugyldig år');
    await aarTilRecap(me(req).id);
    return buildRecap(db, year, me(req).id);
  });

  app.get('/api/recap/:year/:month', async (req) => {
    const p = req.params as { year: string; month: string };
    const year = Number(p.year);
    const month = Number(p.month);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new HttpError(400, 'Ugyldig år');
    if (!Number.isInteger(month) || month < 1 || month > 12) throw new HttpError(400, 'Ugyldig måned');
    await aarTilRecap(me(req).id);
    return buildRecap(db, year, me(req).id, month);
  });

  // ---------- lyttekartet: hva du hørte hvor ----------
  // Av som standard. Stedene og stedshistorikken er bare dine: de vises aldri for andre brukere og kan slettes.
  //   GET    /api/lyttekart?periode=aar|30d|alt  → {pa, steder (dine), kart: {steder, ukjente, medSted}}
  //   PUT    /api/lyttekart                      {pa}  → slå av/på
  //   POST   /api/lyttekart/steder               {navn, rom?, nett?, lat?, lon?}
  //   PUT    /api/lyttekart/steder/:id           (samme felt)
  //   DELETE /api/lyttekart/steder/:id
  //   DELETE /api/lyttekart?steder=1             → slett stedshistorikken (og stedene med steder=1)
  const lyttePeriode = (p: string | undefined) => {
    const na = new Date();
    if (p === '30d') return { fra: new Date(na.getTime() - 30 * 86400_000).toISOString(), til: new Date(na.getTime() + 86400_000).toISOString(), tekst: 'siste 30 dager' };
    if (p === 'alt') return { fra: '2000-01-01T00:00:00.000Z', til: '2100-01-01T00:00:00.000Z', tekst: 'totalt' };
    const y = /^\d{4}$/.test(p ?? '') ? Number(p) : na.getFullYear();
    return { fra: `${y}-01-01T00:00:00.000Z`, til: `${y + 1}-01-01T00:00:00.000Z`, tekst: y === na.getFullYear() ? 'i år' : `i ${y}` };
  };
  const stedFeil = (fn: () => unknown) => {
    try {
      return fn();
    } catch (err) {
      throw new HttpError(400, (err as Error).message);
    }
  };
  app.get('/api/lyttekart', async (req) => {
    const uid = me(req).id;
    const p = lyttePeriode((req.query as Record<string, string>).periode);
    return { pa: lyttekartPa(db, uid), periode: p.tekst, steder: mineSteder(db, uid), kart: byggLyttekart(db, uid, p.fra, p.til, p.tekst) };
  });
  app.put('/api/lyttekart', async (req) => {
    const b = (req.body ?? {}) as { pa?: boolean };
    settLyttekart(db, me(req).id, Boolean(b.pa));
    return { pa: lyttekartPa(db, me(req).id) };
  });
  app.post('/api/lyttekart/steder', async (req) => {
    const b = (req.body ?? {}) as { navn?: string; rom?: string[]; nett?: string[]; lat?: number | null; lon?: number | null };
    return { sted: stedFeil(() => lagSted(db, me(req).id, b)) };
  });
  app.put('/api/lyttekart/steder/:id', async (req) => {
    const b = (req.body ?? {}) as { navn?: string; rom?: string[]; nett?: string[]; lat?: number | null; lon?: number | null };
    const sted = stedFeil(() => endreSted(db, me(req).id, Number((req.params as { id: string }).id), b));
    if (!sted) throw new HttpError(404, 'Fant ikke stedet');
    return { sted };
  });
  app.delete('/api/lyttekart/steder/:id', async (req) => {
    if (!slettSted(db, me(req).id, Number((req.params as { id: string }).id))) throw new HttpError(404, 'Fant ikke stedet');
    return { ok: true };
  });
  app.delete('/api/lyttekart', async (req) => {
    const alt = (req.query as Record<string, string>).steder === '1';
    return { slettet: slettStedshistorikk(db, me(req).id, alt) };
  });

  // ---------- «Akkurat nå»: lister etter vær og tid på døgnet ----------
  // Været hentes fra MET Norway for posisjonen i innstillingene (eller KLANG_VAER_POSISJON). Uten posisjon
  // brukes bare klokka. Listene bygges av det du liker (historikken) og sanger fra sjangre som passer,
  // og lages på nytt hver time.
  //   GET /api/naa                 → {vaer, sted, lister: [{id, tittel, forklaring, tracks}]}
  //   GET /api/naa/liste/:id       → én liste
  //   GET/PUT /api/naa/innstillinger (PUT: admin) {pa, posisjon: "60.39,5.32", navn}
  const vaerKilde = new VaerKilde(deps.vaerFetch ?? fetch);
  const vaerPosisjon = () => tolkPosisjon(db.getSetting('vaerPosisjon')) ?? tolkPosisjon(config.vaerPosisjon);
  const vaerPa = () => db.getSetting('vaerPa') !== 'false';
  const naaInnstillinger = () => {
    const pos = vaerPosisjon();
    return {
      pa: vaerPa(),
      posisjon: pos ? `${pos.lat},${pos.lon}` : null,
      navn: db.getSetting('vaerNavn') || null,
      fraEnv: !db.getSetting('vaerPosisjon') && Boolean(tolkPosisjon(config.vaerPosisjon)),
      tidssone: config.tidssone || 'Europe/Oslo',
    };
  };
  const naaStemninger = async () => {
    const pos = vaerPa() ? vaerPosisjon() : null;
    const vaer = pos ? await soft(vaerKilde.hent(pos.lat, pos.lon), 7000, null) : null;
    return { vaer, stemninger: velgStemninger(vaer, tidspunkt(Date.now(), config.tidssone || 'Europe/Oslo')) };
  };
  const naaCache = new Map<string, { at: number; tracks: Track[] }>();
  const naaSanger = async (req: FastifyRequest, st: Stemning): Promise<Track[]> => {
    const uid = me(req).id;
    const time = Math.floor(Date.now() / 3600_000);
    const key = `${uid}:${st.id}:${time}`;
    const hit = naaCache.get(key);
    if (hit) return hit.tracks;
    // Sjangre i biblioteket som passer stemningen (litt tilfeldig hvilke, så listene varierer).
    const alle = await soft(genres.list(120), 4000, []);
    const passende = alle
      .filter((g) => { const n = g.name.toLowerCase(); return st.pluss.some((p) => n.includes(p)) && !st.minus.some((p) => n.includes(p)); })
      .map((g) => ({ g, r: Math.random() }))
      .sort((a, b) => a.r - b.r)
      .slice(0, 3)
      .map((x) => x.g.name);
    const fraSjanger = (await Promise.all(passende.map((g) => soft(sangerISjanger(req, g, undefined, 3), 5000, [] as Track[])))).flat();
    const kandidater = lib(req).dedupeTracks([
      ...anbefaler.kjente(uid).map((t) => ({ ...t, kilde: 'historikk' as const })),
      ...fraSjanger.map((t) => ({ ...t, kilde: 'sjanger' as const })),
    ]) as Kandidat<Track>[];
    const passer = velgForStemning(kandidater, st, 150);
    const valgt = somSanger(anbefaler.anbefal(uid, passer, { antall: 40, modus: 'til-deg', andelKjent: 0.6, maksPerArtist: 3, utforsk: 0.1 }));
    const tracks = await fillCovers(valgt);
    for (const k of naaCache.keys()) if (!k.endsWith(`:${time}`)) naaCache.delete(k);
    naaCache.set(key, { at: Date.now(), tracks });
    return tracks;
  };
  const naaListe = async (req: FastifyRequest, st: Stemning) => {
    const tracks = markStarred(req, await naaSanger(req, st));
    return { id: st.id, tittel: st.tittel, forklaring: st.forklaring, tracks };
  };
  app.get('/api/naa', async (req) => {
    const { vaer, stemninger } = await naaStemninger();
    const lister = (await Promise.all(stemninger.map((st) => naaListe(req, st).catch(() => null)))).filter((l): l is NonNullable<typeof l> => Boolean(l?.tracks.length));
    return { vaer: vaer ? { ...vaer, tekst: vaerTekst(vaer) } : null, sted: vaer ? db.getSetting('vaerNavn') || null : null, lister };
  });
  app.get('/api/naa/liste/:id', async (req) => {
    const { stemninger } = await naaStemninger();
    const st = stemninger.find((x) => x.id === (req.params as { id: string }).id);
    if (!st) throw new HttpError(404, 'Denne lista passer ikke akkurat nå. Gå tilbake til Hjem for nye lister.');
    return naaListe(req, st);
  });
  app.get('/api/naa/innstillinger', async () => naaInnstillinger());
  app.put('/api/naa/innstillinger', async (req) => {
    requireAdmin(req);
    const b = (req.body ?? {}) as { pa?: boolean; posisjon?: string | null; navn?: string | null };
    if (b.pa !== undefined) db.setSetting('vaerPa', String(Boolean(b.pa)));
    if (b.posisjon !== undefined) {
      const tom = !b.posisjon || !b.posisjon.trim();
      const pos = tom ? null : tolkPosisjon(b.posisjon);
      if (!tom && !pos) throw new HttpError(400, 'Skriv posisjonen som breddegrad, lengdegrad, f.eks. 60.39, 5.32');
      // Bare to desimaler (~1 km) lagres og sendes til MET.
      db.setSetting('vaerPosisjon', pos ? `${Math.round(pos.lat * 100) / 100},${Math.round(pos.lon * 100) / 100}` : '');
    }
    if (b.navn !== undefined) db.setSetting('vaerNavn', (b.navn ?? '').trim().slice(0, 60));
    naaCache.clear();
    return naaInnstillinger();
  });

  // ---------- Yubal ----------
  const yubal = () => {
    const url = yubalUrl();
    if (!url) throw new HttpError(409, 'Yubal er ikke satt opp. Legg inn adressen under Innstillinger.');
    return new YubalClient(url);
  };

  app.get('/api/yubal', async (req) => {
    const url = yubalUrl();
    if (!url) return { configured: false, online: false, jobs: [] };
    const client = new YubalClient(url);
    let jobs: YubalJob[] = [];
    let online = true;
    try {
      jobs = await client.jobs();
    } catch {
      online = false;
    }
    if (online) await rescanAfterYubal(jobs);
    const nyeste = jobs.slice().reverse();
    const funnet = await bibliotekFor(req, nyeste);
    const advarsel = online ? await yubalMappeAdvarsel(nyeste) : null;
    return { configured: true, online, jobs: nyeste.map((j) => (funnet.has(j.id) ? { ...j, library: funnet.get(j.id) } : j)), ...(advarsel ? { warning: advarsel } : {}) };
  });

  /** «Skann biblioteket på nytt» (Nedlastinger): be Navidrome skanne nå, og slå opp alle ferdige nedlastinger igjen. */
  app.post('/api/yubal/rescan', async () => {
    const jobs = await yubal().jobs().catch((): YubalJob[] => []);
    const utfall = await rescanAfterYubal(jobs, true);
    yubalOppslag.tøm();
    return { ok: utfall === 'startet' || utfall === 'venter', state: utfall };
  });

  /**
   * Ferdige nedlastinger: slå opp sangen (eller albumet) i biblioteket, så appen kan spille den.
   * Bare de 60 nyeste, seks om gangen, og aldri mer enn fem sekunder (resten vises som «Venter på skanning»).
   */
  const yubalOppslag = new YubalOppslag();
  async function bibliotekFor(req: FastifyRequest, jobs: YubalJob[]): Promise<Map<string, YubalBibliotek>> {
    const ut = new Map<string, YubalBibliotek>();
    const brukerLib = lib(req);
    const kø = jobs.filter((j) => j.status === 'completed').slice(0, 60);
    const arbeider = async () => {
      for (let j = kø.shift(); j; j = kø.shift()) {
        const job = j;
        const v = await yubalOppslag
          .slåOpp(`${me(req).id}:${job.id}`, () => finnIBiblioteket(brukerLib, job, db.yubalJob(job.id)))
          .catch((): YubalBibliotek => ({ state: 'scanning' }));
        ut.set(job.id, v.state === 'ready' ? { ...v, tracks: markStarred(req, v.tracks) } : v);
      }
    };
    await soft(Promise.all(Array.from({ length: 6 }, arbeider)), 5000, []);
    return ut;
  }

  app.post('/api/yubal/jobs', async (req, reply) => {
    const b = (req.body ?? {}) as { url?: string; title?: string; artist?: string; kind?: string };
    if (!b.url) throw new HttpError(400, 'url mangler');
    const url = spillelisteUrl(b.url) ?? b.url.trim();
    const id = await yubal().createJob(url);
    db.addYubalJob({ id, user_id: me(req).id, url, title: b.title ?? null, artist: b.artist ?? null, kind: b.kind ?? null, created_at: new Date().toISOString() });
    reply.status(201);
    return { id };
  });

  app.post('/api/yubal/jobs/:id/cancel', async (req) => {
    const id = (req.params as { id: string }).id;
    // Bare den som la jobben i kø (eller admin) kan avbryte den.
    if (me(req).role !== 'admin' && db.yubalJobOwner(id) !== me(req).id) throw new HttpError(403, 'Du kan bare avbryte dine egne nedlastinger');
    await yubal().cancelJob(id);
    return { ok: true };
  });

  app.post('/api/yubal/subscriptions', async (req, reply) => {
    const b = (req.body ?? {}) as { url?: string };
    if (!b.url) throw new HttpError(400, 'url mangler');
    const r = await yubal().subscribe(b.url);
    if (!r.finnes) {
      db.addYubalJob({ id: r.jobId, user_id: me(req).id, url: r.url, title: r.name ?? null,
        artist: null, kind: 'playlist', created_at: new Date().toISOString() });
    }
    reply.status(r.finnes ? 200 : 201);
    return r;
  });

  /** Når Yubal er ferdig med noe nytt (eller noe ikke er funnet ennå), ber vi Navidrome skanne. Se yubalSkann.ts. */
  const yubalSkanning = new YubalSkanning({
    hent: () => JSON.parse(db.getSetting('yubalScanned') ?? '[]') as string[],
    lagre: (ids) => db.setSetting('yubalScanned', JSON.stringify(ids)),
  });
  const navidromer = () => library.enabled().filter((s): s is NavidromeSource => s instanceof NavidromeSource);
  function rescanAfterYubal(jobs: YubalJob[], tving = false) {
    return yubalSkanning.etterYubal(jobs, navidromer(), new Set(yubalOppslag.ikkeFunnet().keys()), { tving });
  }

  // Nattjobber skal også skannes når ingen klient har Nedlastinger åpen.
  if (deps.lyricsSchedule) {
    const timer = setInterval(async () => {
      const url = yubalUrl();
      if (!url) return;
      try {
        const jobs = await new YubalClient(url).jobs();
        await rescanAfterYubal(jobs);
      } catch {
        // Ved nettbrudd prøver vi igjen på neste runde. Ikke logg private adresser.
      }
    }, 60_000);
    timer.unref();
    app.addHook('onClose', async () => { clearInterval(timer); });
  }

  /** Advarsel når Yubal ser ut til å lagre utenfor musikkmappa til den innebygde Navidrome (sjekkes høyst hvert 30. min). */
  let mappeSjekk: { at: number; v: string | null } = { at: 0, v: null };
  async function yubalMappeAdvarsel(jobs: YubalJob[]): Promise<string | null> {
    if (Date.now() - mappeSjekk.at < 30 * 60_000) return mappeSjekk.v;
    const mangler = new Set([...yubalOppslag.ikkeFunnet()].filter(([, st]) => st === 'missing').map(([id]) => id));
    if (!mangler.size) return null;
    const v = await mappeAdvarsel(process.env.ND_MUSICFOLDER, jobs, mangler).catch(() => null);
    mappeSjekk = { at: Date.now(), v };
    return v;
  }

  // ---------- web-grensesnittet ----------
  if (config.webDir && existsSync(config.webDir)) {
    await app.register(fastifyStatic, { root: resolve(config.webDir), wildcard: false, preCompressed: true });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/')) return reply.status(404).send({ error: 'Fant ikke' });
      return reply.sendFile('index.html');
    });
  }

  return { app, db, library, cloud };
}

function dedupeWarnings(w: { sourceId: string; message: string }[]) {
  const seen = new Set<string>();
  return w.filter((x) => {
    const k = `${x.sourceId}|${x.message}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/**
 * Sørg for at admin-brukeren finnes. KLANG_PASSWORD i .env gjelder første gang, og hver gang verdien
 * i .env endres (så man alltid kan komme inn igjen ved å endre den der). Bytter admin passord i appen,
 * gjelder det til KLANG_PASSWORD endres neste gang.
 */
export function ensureAdmin(db: Db, config: AppConfig) {
  const fingerprint = config.password ? createHash('sha256').update(`${config.adminUser}\n${config.password}`).digest('hex') : '';
  // Finn admin-brukeren fra .env selv om den har fått nytt brukernavn i appen.
  const remembered = Number(db.getSetting('adminEnvUserId') ?? 0);
  const existing = db.getUserByName(config.adminUser) ?? (remembered ? db.getUser(remembered) : undefined);
  if (!existing) {
    if (!db.listUsers().length) {
      if (!config.password) throw new Error('KLANG_PASSWORD må være satt første gang serveren starter (passordet til admin).');
      const created = db.createUser({ username: config.adminUser, passwordHash: hashPassword(config.password), role: 'admin' });
      db.setSetting('adminEnvFingerprint', fingerprint);
      db.setSetting('adminEnvUserId', String(created.id));
    }
    return;
  }
  if (!remembered) db.setSetting('adminEnvUserId', String(existing.id));
  if (fingerprint && db.getSetting('adminEnvFingerprint') !== fingerprint) {
    db.updateUser(existing.id, { passwordHash: hashPassword(config.password), role: 'admin' });
    db.setSetting('adminEnvFingerprint', fingerprint);
  }
}
