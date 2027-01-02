import { HalvtSvar, lesJson } from './helSvar';
import { bibliotek } from './demo/bibliotek';
import { lesData, telefonBibliotek, TRENGER_SERVER } from './telefonBibliotek';
import { NRK_LYD, telefonKilder } from './telefonKilder';
import { lesTelefon, skrivNaa, skrivTelefon } from './telefonLager';
import { hentYtRadio } from './ytRadio';
import { anslaaOrd, kanLagres, velgTekst } from './ordtekst';
import { lesTekst, skrivTekst } from './tekstLager';
import { YUBAL_ENABLED } from './features';
import { manglerServer } from './utenServer';
import { Asset as DemoAsset } from 'expo-asset';
import { hentCloud } from './Installasjon';
import { AppState, Platform, NativeModules } from 'react-native';
import { logg } from './feilsok';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { getItem, setItem } from './storage';
import { tomSideDisk } from './sideDisk';
import { bakSkjoldOs, oktenUte } from './skjoldOs';
import { finnRedirect, finnTjenesteUrl, tolkFinnSvar, type FinnSvar } from './finnTjeneste';
import { radioNiva } from './radioValg';
import { LAAS_STOPP, skalLaases } from './innlogging/laas';
import { PLASSHOLDER as P } from './innlogging/plassholder';
import { settTillit, tillitAvvist, type Utsteder } from '../modules/skjold-tillit';
import { toast } from './toast';
import { innloggingsAdresse, erGammelStandard, rangerAdresser, slag, velgAdresse } from './adressevalg';
import { bildeNokkel, friskAdresse, utenToken } from './tokenUrl';
import type { AutoRegel, LagringJobb, LagringStatus, OpptakKategori, OpptakPlan, OpptakStatus, PagaendeOpptak, RadioFavoritt, RadioKanal, SpillesNa } from './radioTypes';

/** Det Lyrion trenger for å spille en sang. Radio har strømadressen med, så Lyrion henter den selv. */
// album, omslag og lengde: DLNA-spillerne viser dem (DIDL-Lite). Lyrion bruker bare tittel og artist.
const lmsTrack = (t: Track) => ({
  id: t.id, title: t.title, artist: t.artist, ...(t.radio ? { url: t.radio.url } : {}),
  ...(t.album ? { album: t.album } : {}), ...(t.coverId ? { coverId: t.coverId } : {}), ...(t.durationMs ? { durationSec: Math.round(t.durationMs / 1000) } : {}),
});
import type { AlbumWithTracks, Artist, ArtistWithAlbums, HomeResponse, Playlist, PlaylistWithTracks, Recap, SearchResponse, Settings, SourceInfo, SourceKind, SourceStatus, Track, Warning, YubalState, User, Role, Lyrics, Album, ChartSummary, ChartFull, LyricsScanState, PlaylistSyncState, GenreSummary, PredictState, NewResponse, Output, OutputStatus, LydFeil, PodcastEpisode, PodcastFeed, ServerUpdate, PodcastHome, ListenMap, ListenPlace, NowList, NowResponse, NowSettings, PlaceSignal, PodcastShow, PodcastVideo, AudioBook, EBook, BooksHome, BookProgress, LyrionServer, DlnaInnstillinger } from './types';

/** Svar fra /api/outputs/lydadresser. Feltene etter `title` kommer bare med `dlna`. */
export type LanLydadresse = { url: string; path: string | null; title: string; mime?: string; durationSec?: number; artist?: string; album?: string; cover?: string; coverPath?: string | null; live?: boolean };

/** Formen på tilgangen fra paringen med Skjold OS. */
const ENHET = new RegExp(`^${P.tilgang}_[a-f0-9]{64}$`);
const KEY_URL = 'klang.serverUrl';
const KEY_LOCAL = 'klang.localUrl';
const KEY_EXTERNAL = 'klang.externalUrl';
/** Skjold OS appen er koblet til. Beholdes når tilgangen er utløpt, så appen kan vise tilkoblingen på nytt. */
const KEY_OS = 'klang.skjoldOs';
/** Utstedersertifikatet til installasjonen (offentlig), låst til kjennemerket fra paringen. */
const KEY_UTSTEDER = 'klang.utsteder';
/** Svar fra /api/cluster (reserve-servere). */
/** Koblingen til Skjold Cloud, slik serveren viser den (ingen hemmeligheter). */
export interface CloudStatus {
  state: 'off' | 'pairing' | 'waiting' | 'paired' | 'invalid_key' | 'error';
  paired: boolean;
  auto: boolean;
  envKey: boolean;
  keySaved: boolean;
  pairedAt: string | null;
  account: { email: string | null; name: string | null; picture: string | null } | null;
  remoteUrl: string | null;
  remoteError: string | null;
  tunnel: 'off' | 'running' | 'restarting' | 'missing';
  oidc: boolean;
  members: number;
  message: string | null;
  nextRetryAt: string | null;
  cloudUrl: string;
}

export type ClusterInfo = { enabled: false } | {
  enabled: true; me: string; role: 'leader' | 'standby' | 'stepping-down'; leader: string | null; preferred: string; epoch: number;
  nodes: { name: string; priority: number; role: 'leader' | 'standby' | 'stepping-down' | 'offline'; reachable: boolean; lastSeen: number | null; epoch: number | null; replicaAt: number | null; replicaBehind: boolean; me: boolean }[];
  navidrome: { lastApply: number | null; lastResult: string | null; lastExport: number | null };
  hytte: null | { error?: string; node?: string; mirrors?: { id: string; node: string; path: string; status: string; last: { status: string; end: number; message: string } | null; stats: { files: number | null; bytes: number | null; at: number } | null }[] };
  log: { at: number; msg: string }[];
};

/** Eksempel i feltet for ekstern adresse. Appen fyller aldri inn en ekstern adresse av seg selv. */
export const EKSEMPEL_EKSTERN = 'https://musikk.eksempel.no';
const HEALTH_NAME = 'Skjold Klang Server';
const KEY_TOKEN = 'klang.token';
/** «Bruk uten server» er valgt. */
const KEY_LOKAL = 'klang.lokal';
/** Åpne kilder som telefonen kan hente selv når serveren ikke svarer. */
const AAPENT = /^\/api\/(podcasts\/(top|search|feed)|radio\/(sok|norske|topp)|charts|yt\/playlist\/)/;
const KEY_APPROVAL = 'klang.skjold.godkjenning';
export type Foresporsel = { rid: string; navn: string; sted: string; t: number; valg: number[]; trykk?: boolean };
type Godkjenning = { url: string; nokkel: string; bruker: number };
type GodkjennSvar = { valg?: string[]; navn?: string; sted?: string; ok?: boolean; aktiv?: boolean; ventende?: Foresporsel[]; status?: 'godkjent' | 'avvist'; trengerNyInnlogging?: boolean };
const KEY_USER = 'klang.user';

/** Svar uten feilmelding fra Klang kommer fra Cloudflare eller Docker: serveren kjører ikke akkurat nå. */
function unreachable(status: number) {
  if (status === 502 || status === 503 || status === 504 || status === 530) {
    return 'Får ikke kontakt med serveren akkurat nå. Den starter kanskje på nytt – prøv igjen om litt.';
  }
  return `Serveren svarte ${status}`;
}

/** Så lenge vi venter på et svar før vi gir opp (ms). Uten frist ga en server som henger en evig spinner. */
const FRIST_HENT = 30_000;
const FRIST_ENDRE = 120_000;

/**
 * fetch med frist. Fristen gjelder hele svaret (også innholdet), så `les` kalles før tidsuret stoppes.
 * Gir ApiError(0) med en klar melding når serveren ikke svarer i tide.
 */
async function hentMedFrist<T>(url: string, init: RequestInit, ms: number, les: (res: Response) => Promise<T>): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    return await les(res);
  } catch (e) {
    if (ctrl.signal.aborted) throw new ApiError(0, 'Serveren svarte ikke i tide. Prøv igjen om litt.');
    throw e;
  } finally {
    clearTimeout(t);
  }
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

type Listener = () => void;

/** Den dype lenken «Logg inn med Skjold» kommer tilbake til i appen (app.config.ts: scheme skjoldklang). */
export const SKJOLD_APP_RETURN = 'skjoldklang://skjold-login';
/** Adressen Skjold Cloud sender appen tilbake til når den har funnet serveren («Logg inn med Skjold» uten adresse). */
export const FINN_REDIRECT_URI = finnRedirect('skjoldklang');

/**
 * «Logg inn med Skjold» uten adresse: Skjold Cloud finner Skjold Musikk-serveren som er koblet til kontoen
 * (src/finnTjeneste.ts). På iOS åpnes en privat økt uten deling av Safari-data.
 */
export async function finnMedSkjold(metode = Platform.OS !== 'web' ? 'passkey' : 'valg'): Promise<FinnSvar> {
  const state = Array.from(Crypto.getRandomBytes(16), (b) => b.toString(16).padStart(2, '0')).join('');
  const r = await openSkjoldSession(finnTjenesteUrl({ cloud: await hentCloud(), tjeneste: 'musikk', redirectUri: FINN_REDIRECT_URI, state, metode }), FINN_REDIRECT_URI, { preferEphemeralSession: Platform.OS === 'ios' });
  if (r.type !== 'success') return { type: 'avbrutt' };
  return tolkFinnSvar(r.url, state);
}
/**
 * Innloggingen med Skjold som venter på den dype lenken. Verifier-en forlater aldri appen før koden byttes.
 * `direct`: appen gikk rett til Skjold Cloud (/api/auth/public/skjold/begin), og lenken har code og state i stedet
 * for engangskoden fra serveren.
 */
let pendingSkjold: { serverUrl: string; verifier: string; direct?: boolean } | null = null;

/** Privat adresse på hjemmenettet (eller localhost). Chrome på Android åpner ikke slike http-sider uten tillatelse. */
export function isPrivateHttp(url: string): boolean {
  const m = /^http:\/\/\[?([^/\]:]+)/i.exec(url.trim());
  if (!m) return false;
  const h = m[1]!.toLowerCase();
  return h === 'localhost' || !h.includes('.') || /\.(local|lan|home\.arpa|internal)$/.test(h)
    || /^(10|127)\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || /^169\.254\./.test(h) || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h);
}

/** Klient mot Skjold Klang Server. Holder adresse og token, og varsler når innloggingen endres. */
export interface AdSegment { id: number; startSec: number; endSec: number; kind: 'reklame' | 'intro' | 'outro'; origin: 'auto' | 'user' }
export type AdStatus = 'ferdig' | 'analyserer' | 'i kø' | 'feilet' | 'ikke analysert';

class Api {
  serverUrl = '';
  /** Har appen vært koblet til en server før (da hopper velkomsten rett til innlogging). */
  hasSavedServer = false;
  /** Hjemme: lokal adresse (f.eks. http://192.168.1.104:4747). Ute: den eksterne. */
  localUrl = '';
  externalUrl = '';
  /** Adressen til Skjold OS tilgangen kom fra. Tom for andre innlogginger. */
  osUrl = '';
  /** Tilgangen ble avvist av serveren, og brukeren må koble til på nytt. */
  utlopt = false;
  /** Utstederen de lokale adressene er låst til. */
  private utsteder: Utsteder | null = null;
  token = '';
  godkjennOkt = 0;
  private godkjenning?: Godkjenning;
  /** Hvem som er logget inn (brukes til å skjule admin-ting for vanlige brukere). */
  user: User | null = null;
  ready = false;
  private listeners = new Set<Listener>();

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    this.listeners.forEach((l) => l());
  }

  get loggedIn() {
    return !!this.demo || !!this.lokal || Boolean(this.serverUrl && this.token);
  }

  /** Web-versjonen som serveren selv leverer, bruker samme adresse som siden. */
  defaultUrl(): string {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin?.startsWith('http')) {
      return window.location.origin;
    }
    return '';
  }

  private lasting?: Promise<void>;
  load() {
    return this.lasting ??= this.lesInnlogging().finally(() => { this.lasting = undefined; });
  }

  private async lesInnlogging() {
    // Les uavhengige verdier samtidig. Ikke ta i bruk en halv innlogging hvis nøkkelringen er låst.
    const [saved, local, external, token, user] = await Promise.all([
      getItem(KEY_URL), getItem(KEY_LOCAL), getItem(KEY_EXTERNAL), getItem(KEY_TOKEN), getItem(KEY_USER),
    ]);
    this.hasSavedServer = Boolean(saved);
    this.serverUrl = saved ?? this.defaultUrl();
    this.localUrl = local ?? '';
    this.externalUrl = external ?? '';
    await this.ryddGammelStandard();
    this.token = token ?? '';
    // Uten denne virker resten som før. Er nøkkelringen låst, leses den ved neste start.
    this.osUrl = (await getItem(KEY_OS).catch(() => null)) ?? '';
    if (!this.osUrl && ENHET.test(this.token)) {
      // Koblet til før 0.3.74: Musikk svarte da på samme vert som Skjold OS, med fast port.
      const vert = /^https:\/\/([^/:]+)/.exec(this.serverUrl)?.[1];
      if (vert && this.serverUrl === P.tjenesteadresse(vert)) {
        this.osUrl = P.os(vert);
        await setItem(KEY_OS, this.osUrl).catch(() => undefined);
      }
    }
    if (this.osUrl) {
      try { this.utsteder = JSON.parse((await getItem(KEY_UTSTEDER)) ?? 'null'); } catch { this.utsteder = null; }
    }
    // Før første kall til serveren.
    this.laasLokale();
    try {
      this.user = JSON.parse(user ?? 'null');
    } catch {
      this.user = null;
    }
    this.godkjenning = undefined;
    await this.lesGodkjenning();
    if (!this.token && this.kanUtenServer && (await getItem(KEY_LOKAL).catch(() => null)) === '1') this.aapneLokal();
    this.ready = true;
    this.emit();
    // Hent brukeren på nytt i bakgrunnen: navn og profilbilde kan ha endret seg i Skjold siden sist.
    if (this.token) this.me().catch(() => undefined);
    // Hjemme eller ute? Velg adresse i bakgrunnen (lokal om den svarer, ellers ekstern).
    if (Platform.OS !== 'web' && this.serverUrl) this.pickAddress().catch(() => undefined);
    // …og på nytt hver gang appen kommer frem igjen (du kan ha gått hjemmefra siden sist).
    if (Platform.OS !== 'web' && !this.watching) {
      this.watching = true;
      void this.folgNettet();
      AppState.addEventListener('change', (st) => {
        if (st === 'active' && this.serverUrl) this.pickAddress().catch(() => undefined);
        if (st === 'active' && this.token) this.me().catch(() => undefined);
        if (st === 'active' && this.token && !this.godkjenning) void this.lesGodkjenning().then(() => { if (this.godkjenning) this.emit(); });
      });
    }
  }
  private watching = false;

  /** Startet iPhone appen i bakgrunnen mens den var låst, kunne ikke nøkkelen leses. Da prøves det igjen når appen åpnes. */
  private async lesGodkjenning() {
    const bruker = this.user;
    if (this.demo || Platform.OS === 'web' || this.godkjenning || !bruker?.skjold_session) return;
    try {
      const g: Godkjenning = JSON.parse((await getItem(KEY_APPROVAL)) || 'null');
      if (this.user?.id === bruker.id && g && g.bruker === bruker.id && g.url.startsWith('https://')) this.godkjenning = g;
    } catch { /* En eldre økt mangler godkjenning. */ }
  }

  /** Bytter telefonen nett mens appen er åpen (hjemmefra og ut døra), må adressen velges på nytt. */
  private async folgNettet() {
    try {
      const nett = await import('expo-network');
      let ur: ReturnType<typeof setTimeout> | undefined;
      nett.addNetworkStateListener((s) => {
        clearTimeout(ur);
        if (!s.isConnected) return;
        ur = setTimeout(() => { if (this.serverUrl) this.pickAddress().catch(() => undefined); }, 1000);
      });
    } catch { /* eldre bygg uten nettmodulen: adressen velges når appen åpnes */ }
  }

  // Bare Musikk-økten trenger tilgang etter første opplåsing for planlagte nedlastinger.
  async bakgrunnstilgang(aktiv: boolean) {
    if (this.demo || this.lokal) return;
    if (Platform.OS !== 'ios' || !this.loggedIn) return;
    const store = await import('expo-secure-store');
    const keychainAccessible = aktiv ? store.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY : store.WHEN_UNLOCKED;
    const verdier = [[KEY_URL, this.serverUrl], [KEY_LOCAL, this.localUrl], [KEY_EXTERNAL, this.externalUrl], [KEY_OS, this.osUrl],
      [KEY_TOKEN, this.token], [KEY_USER, this.user ? JSON.stringify(this.user) : '']];
    await Promise.all(verdier.filter(([, v]) => v).map(([k, v]) => store.setItemAsync(k, v, { keychainAccessible })));
  }

  /**
   * Svarer en Skjold Musikk-server på adressen? Rask sjekk (brukes til å velge lokal/ekstern og til søk).
   * `token` trengs bak Skjold OS, der inngangen avviser alle kall uten tilgang.
   */
  async probe(url: string, timeoutMs = 1200, token = ''): Promise<{ url: string; version?: string } | null> {
    const u = normalizeUrl(url);
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(`${u}/api/health`, { signal: ctrl.signal, ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}) });
      const body = await res.json().catch(() => ({}));
      return res.ok && body.name === HEALTH_NAME ? { url: u, version: body.version } : null;
    } catch {
      return null;
    } finally {
      clearTimeout(t);
    }
  }

  /**
   * Tidligere fylte appen inn en innebygd ekstern adresse av seg selv. Den ble lagret i Keychain/Keystore (som
   * overlever ny installasjon på iPhone) og tatt i bruk uten sjekk, også etter at den sluttet å virke. Rydd den bort.
   */
  private async ryddGammelStandard() {
    const sha = (t: string) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, t);
    try {
      if (this.externalUrl && (await erGammelStandard(this.externalUrl, sha))) {
        this.externalUrl = '';
        await setItem(KEY_EXTERNAL, null);
      }
      if (this.serverUrl && (await erGammelStandard(this.serverUrl, sha))) {
        // Brukte appen den gamle adressen, prøv den lokale i stedet. Ellers må serveren velges på nytt.
        this.serverUrl = this.localUrl;
        this.hasSavedServer = Boolean(this.localUrl);
        await setItem(KEY_URL, this.localUrl || null);
      }
    } catch {
      // uten krypto (eldre web): ingenting å rydde
    }
  }

  /** Adressen i bruk, når du nettopp tok den bort i Innstillinger. Da skal en av de nye brukes, hvis den svarer. */
  private fjernet = '';

  /** Adressene appen kjenner for serveren: den som brukes nå, lokal og ekstern. */
  adresser(): string[] {
    return rangerAdresser([this.localUrl, this.serverUrl === this.fjernet ? '' : this.serverUrl, this.externalUrl]);
  }

  /** Hva slags adresse appen bruker nå. */
  adresseSlag() {
    return slag(this.serverUrl);
  }

  /** Tilgangen til bruk i sjekken av en adresse. Bare over HTTPS, og bare til de lagrede adressene (fra Skjold OS, eller endret i Innstillinger). */
  private osNokkel(url: string): string {
    return this.osUrl && ENHET.test(this.token) && url.startsWith('https://') && [this.localUrl, this.externalUrl].includes(url) ? this.token : '';
  }

  /**
   * Bruk den beste adressen som svarer: lokal (hjemme), så Tailscale, så ekstern. Alle prøves samtidig med kort frist.
   * Svarer ingen, beholdes den appen bruker; den byttes aldri ut med en adresse som ikke svarer.
   */
  async pickAddress() {
    if (this.demo || this.lokal) return;
    if (Platform.OS === 'web') return;
    const sett = () => [this.serverUrl, this.localUrl, this.externalUrl].join('|');
    const for_ = sett();
    const next = await velgAdresse(this.adresser(), async (u) => Boolean(await this.probe(u, 2000, this.osNokkel(u))));
    // Serveren ble glemt eller endret mens vi prøvde: svaret gjelder ikke lenger.
    if (sett() !== for_) return;
    if (!next) logg('adresse', 'ingen av adressene svarer');
    // Den lokale adressen svarte med et annet sertifikat. Ingenting er sendt dit. Vis det bare når ingen adresse virker:
    // på et annet nett kan det være en helt annen maskin som har samme adresse.
    if (tillitAvvist()) {
      logg('adresse', 'kjennemerket stemmer ikke');
      if (!next) toast(LAAS_STOPP, 8000);
    }
    if (!this.demo && next && next !== this.serverUrl) {
      logg('adresse', `bytter fra ${slag(this.serverUrl)} til ${slag(next)}`);
      this.serverUrl = next;
      await setItem(KEY_URL, next);
      this.emit();
    }
  }

  /** «Glem server»: alle adressene og innloggingen fjernes. Neste gang starter appen på velkomsten. */
  async forgetServer() {
    if (this.demo) return this.logout();
    this.serverUrl = this.defaultUrl();
    this.localUrl = '';
    this.externalUrl = '';
    this.hasSavedServer = false;
    await this.settOs('');
    await Promise.all([KEY_URL, KEY_LOCAL, KEY_EXTERNAL].map((k) => setItem(k, null)));
    await this.logout();
  }

  /** Lagre lokal og ekstern adresse (oppsettet og tannhjulet). */
  async setAddresses(local: string, external: string) {
    if (this.demo) return;
    const gamle = [this.localUrl, this.externalUrl];
    this.localUrl = local.trim() ? normalizeUrl(local) : '';
    this.externalUrl = external.trim() ? normalizeUrl(external) : '';
    const nye = [this.localUrl, this.externalUrl];
    this.fjernet = nye.some(Boolean) && gamle.includes(this.serverUrl) && !nye.includes(this.serverUrl) ? this.serverUrl : '';
    this.laasLokale();
    this.emit();
    await setItem(KEY_LOCAL, this.localUrl || null);
    await setItem(KEY_EXTERNAL, this.externalUrl || null);
  }

  /**
   * Let etter serveren på hjemmenettet: kjente navn, og alle adressene i nettet du er på (port 4747).
   * `onFound` kalles for hver server som svarer.
   */
  async discover(onFound: (s: { url: string; version?: string }) => void, signal?: { cancelled: boolean }): Promise<void> {
    const seen = new Set<string>();
    const hit = (r: { url: string; version?: string } | null) => {
      if (r && !seen.has(r.url)) {
        seen.add(r.url);
        onFound(r);
      }
    };
    const names = ['skjold-musikk.local', 'skjold-klang.local', 'klang.local', 'media.local'].map((h) => `http://${h}:4747`);
    await Promise.all(names.map((u) => this.probe(u, 1500).then(hit)));
    let base: string | null = null;
    try {
      const Network = await import('expo-network');
      const ip = await Network.getIpAddressAsync();
      const m = ip?.match(/^(\d+\.\d+\.\d+)\.\d+$/);
      if (m && ip !== '0.0.0.0') base = m[1];
    } catch {
      // web eller uten nettverksmodul
    }
    if (!base) return;
    const hosts = Array.from({ length: 254 }, (_, i) => `http://${base}.${i + 1}:4747`);
    for (let i = 0; i < hosts.length; i += 48) {
      if (signal?.cancelled) return;
      await Promise.all(hosts.slice(i, i + 48).map((u) => this.probe(u, 900).then(hit)));
    }
  }

  get isAdmin() {
    // Eldre servere uten brukere: alle er admin.
    return !this.user || this.user.role === 'admin';
  }

  /** Sjekk at adressen er en Skjold Klang Server (før innlogging). */
  async ping(serverUrl: string): Promise<{ url: string; version?: string }> {
    const url = normalizeUrl(serverUrl);
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    try {
      const res = await fetch(`${url}/api/health`, { signal: ctrl.signal });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body.name !== HEALTH_NAME) throw new ApiError(res.status, `Fant ingen Skjold Musikk-server på ${url}`);
      return { url, version: body.version };
    } catch (e) {
      if (e instanceof ApiError) throw e;
      throw new ApiError(0, `Fikk ikke kontakt med ${url}. Sjekk adressen og at serveren kjører.`);
    } finally {
      clearTimeout(t);
    }
  }

  /** Gir `{ twoFactor: true }` når passordet stemmer, men brukeren har tofaktor og koden mangler. */
  /** `os`: Skjold OS tilgangen kom fra, adressene den oppga for Musikk, og utstederen når den er hentet. */
  async useSkjoldDevice(url: string, token: string, profile: unknown, os?: { url: string; lokal: string; ekstern: string; utsteder?: Utsteder | null }) {
    if (!url.startsWith("https://") || !ENHET.test(token) || !profile || typeof profile !== "object") throw Error("Ugyldig enhetsøkt");
    await this.setAddresses(os ? os.lokal : url, os ? os.ekstern : "");
    await this.settOs(os?.url ?? '', os?.utsteder);
    await this.adopt(url, {token, user: profile as User});
  }

  /**
   * Lås de lagrede lokale adressene til utstederen fra Skjold OS (modules/skjold-tillit). `ekstra` brukes mens en ny
   * paring prøves, før noe er lagret. Offentlige adresser har alltid vanlig kontroll.
   */
  laasLokale(ekstra?: { adresser: string[]; utsteder: Utsteder | null }) {
    const adresser = ekstra?.adresser ?? [this.localUrl, this.externalUrl];
    settTillit(adresser.filter(skalLaases).flatMap((a) => a.match(/^https:\/\/([^/:]+)/i)?.[1] ?? []), ekstra ? ekstra.utsteder : this.utsteder);
  }

  /** Skjold OS denne innloggingen hører til. Tom adresse glemmer den og utstederen. */
  private async settOs(url: string, utsteder?: Utsteder | null) {
    this.osUrl = url;
    this.utsteder = url ? utsteder ?? null : null;
    this.laasLokale();
    if (Platform.OS === 'web') return;
    await setItem(KEY_OS, url || null);
    await setItem(KEY_UTSTEDER, url && utsteder ? JSON.stringify(utsteder) : null);
    this.emit();
  }

  async login(serverUrl: string, username: string, password: string, code?: string): Promise<{ twoFactor: true } | void> {
    const url = normalizeUrl(serverUrl);
    const { res, body } = await hentMedFrist(`${url}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: username.trim() || undefined, password, device: Platform.OS, code: code?.trim() || undefined }),
    }, FRIST_HENT, async (res) => ({ res, body: await res.json().catch(() => ({})) })).catch((e) => {
      if (e instanceof ApiError) throw e;
      throw new ApiError(0, `Fikk ikke kontakt med ${url}. Sjekk adressen og at serveren kjører.`);
    });
    if (!res.ok) throw new ApiError(res.status, body.error ?? unreachable(res.status));
    if (body.twoFactor) return { twoFactor: true };
    this.godkjenning = undefined;
    if (Platform.OS !== 'web') await setItem(KEY_APPROVAL, null);
    this.utlopt = false;
    await this.settOs('');
    this.serverUrl = url;
    this.token = body.token;
    this.user = body.user ?? null;
    await setItem(KEY_URL, url);
    await setItem(KEY_TOKEN, body.token);
    await setItem(KEY_USER, JSON.stringify(this.user));
    this.emit();
  }

  /** Innlogging som er godkjent et annet sted (QR-kode fra mobilen, passkey): lagre økta. */
  private async adopt(url: string, body: { token: string; user: User; godkjenning?: string }) {
    this.godkjennOkt++;
    this.godkjenning = Platform.OS !== 'web' && url.startsWith('https://') && body.godkjenning && body.user.skjold_session
      ? { url, nokkel: body.godkjenning, bruker: body.user.id } : undefined;
    if (Platform.OS !== 'web') await setItem(KEY_APPROVAL, this.godkjenning ? JSON.stringify(this.godkjenning) : null);
    this.utlopt = false;
    if (!ENHET.test(body.token)) await this.settOs('');
    this.serverUrl = url;
    this.token = body.token;
    this.user = body.user ?? null;
    await setItem(KEY_URL, url);
    await setItem(KEY_TOKEN, body.token);
    await setItem(KEY_USER, JSON.stringify(this.user));
    this.emit();
  }

  private async pub<T>(serverUrl: string, path: string, body?: unknown): Promise<T> {
    const url = normalizeUrl(serverUrl);
    const { res, j } = await hentMedFrist(`${url}${path}`, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
      FRIST_HENT, async (res) => ({ res, j: await res.json().catch(() => ({})) }))
      .catch((e) => { if (e instanceof ApiError) throw e; throw new ApiError(0, `Fikk ikke kontakt med ${url}.`); });
    if (!res.ok) throw new ApiError(res.status, j.error ?? unreachable(res.status));
    return j as T;
  }

  /** QR-innlogging (nettleseren): lag en kode som mobilappen skanner. */
  qrStart = (serverUrl: string) => this.pub<{ id: string; k: string; svg: string; expiresInSec: number }>(serverUrl, '/api/auth/public/qr', {});
  /** Spør om mobilen har godkjent; logger inn når den har det. */
  async qrPoll(serverUrl: string, id: string, k: string): Promise<'pending' | 'approved' | 'expired'> {
    const r = await this.pub<{ status: 'pending' | 'approved' | 'expired'; token?: string; user?: User }>(serverUrl, `/api/auth/public/qr/${encodeURIComponent(id)}?k=${encodeURIComponent(k)}`);
    if (r.status === 'approved' && r.token && r.user) await this.adopt(normalizeUrl(serverUrl), { token: r.token, user: r.user });
    return r.status;
  }
  /** Mobilappen: godkjenn innloggingen i nettleseren som viser QR-koden. */
  godkjennEnhet = (id: string, kode: string) => this.req('/api/auth/enhet/godkjenn', { method: 'POST', body: { id, kode } });
  qrApprove = (id: string, k: string) => this.req(`/api/auth/qr/${encodeURIComponent(id)}/approve`, { method: 'POST', body: { k } });

  /** Om serveren har «Logg inn med Skjold» (koblet til Skjold Cloud med OIDC). */
  skjoldLoginEnabled = (serverUrl: string) => this.skjoldInfo(serverUrl).then((r) => r.enabled);
  /**
   * «Logg inn med Skjold» på serveren. `passkey`: serveren er koblet til Skjold Cloud, så «Logg inn med passkey» bruker den
   * universelle Skjold-passkeyen (Cloud starter Face ID / Touch ID med en gang). `passkeyAccountUrl`: der den administreres.
   */
  // `app`: serveren kan la appen gå rett til Skjold Cloud (begin/finish). `base`: serverens adresse utenfra (https).
  // `reason`: hvorfor innloggingen er av (eldre servere sender den ikke).
  skjoldInfo = (serverUrl: string) =>
    this.pub<{ enabled: boolean; passkey?: boolean; passkeyAccountUrl?: string; app?: boolean; base?: string | null; reason?: string | null }>(serverUrl, '/api/auth/public/skjold')
      .then((r) => ({
        enabled: Boolean(r.enabled), passkey: Boolean(r.enabled && r.passkey), passkeyAccountUrl: r.passkeyAccountUrl ?? null,
        app: Boolean(r.enabled && r.app), base: r.base ?? null, reason: r.reason ?? null,
      }))
      .catch(() => ({ enabled: false, passkey: false, passkeyAccountUrl: null as string | null, app: false, base: null as string | null, reason: null as string | null }));
  /**
   * Adressen nettleseren sendes til for «Logg inn med Skjold». Serveren sender tilbake til `returnTo` med en engangskode.
   * Med `passkey` ber serveren Skjold Cloud om den universelle passkeyen (login_hint=passkey).
   */
  skjoldLoginUrl = (serverUrl: string, returnTo = '/login', passkey = false, metode = '') =>
    `${normalizeUrl(serverUrl)}/api/auth/skjold/start?return=${encodeURIComponent(returnTo)}${passkey ? '&passkey=1' : metode ? '&metode=' + encodeURIComponent(metode) : ''}`;
  /** Bytt engangskoden fra «Logg inn med Skjold» i en innlogging. */
  async skjoldLogin(serverUrl: string, code: string) {
    const r = await this.pub<{ token: string; user: User }>(serverUrl, '/api/auth/public/skjold/exchange', { code, device: Platform.OS });
    await this.adopt(normalizeUrl(serverUrl), r);
  }
  /** Nettleseren: «Koble til Skjold-konto» for brukeren som er logget inn. Gir adressen nettleseren sendes til. */
  async skjoldLinkUrl(returnTo = '/login') {
    const { ticket } = await this.req<{ ticket: string }>('/api/me/skjold/link', { method: 'POST' });
    return `${this.serverUrl}/api/auth/skjold/start?${new URLSearchParams({ link: ticket, return: returnTo })}`;
  }

  /**
   * «Logg inn med Skjold» i appen (iOS og Android). Innloggingen åpnes i en nettleser-økt i appen
   * (expo-web-browser openAuthSessionAsync) og kommer tilbake til den dype lenken skjoldklang://skjold-login.
   *
   * Android: Chrome åpner ikke http-sider på hjemmenettet uten tillatelse (ERR_LOCAL_NETWORK_PERMISSION_MISSING), så
   * nettleseren skal aldri innom en lokal adresse. Kan serveren det, går appen rett til Skjold Cloud: serveren lager
   * adressen (begin), Skjold Cloud sender code og state til den dype lenken, og serveren bytter koden (finish).
   * Ellers åpnes /api/auth/skjold/start på serverens adresse utenfra (https), og vi gir en klar feil når den mangler.
   *
   * iOS: som før, /api/auth/skjold/start på adressen appen bruker. Serveren sender videre til den dype lenken med en
   * engangskode. Koden virker bare med app_verifier, som bare appen kjenner.
   *
   * `link` kobler Skjold-kontoen til brukeren som er logget inn. `passkey`: «Logg inn med passkey» med den universelle
   * Skjold-passkeyen (login_hint=passkey hos Skjold Cloud). Gir false når brukeren avbrøt.
   */
  async skjoldLoginApp(serverUrl: string, opts: { link?: boolean; passkey?: boolean; metode?: string } = {}): Promise<boolean> {
    const valgt = normalizeUrl(serverUrl);
    const url = opts.link ? valgt : await innloggingsAdresse(valgt, this.externalUrl,
      async u => Boolean(await this.probe(u, 3500)));
    const verifier = Array.from(Crypto.getRandomBytes(32), (b) => b.toString(16).padStart(2, '0')).join('');
    const challenge = (await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 }))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    if (Platform.OS === 'ios' && !opts.link && !opts.metode && opts.passkey === undefined) opts = { ...opts, passkey: true };
    const android = Platform.OS === 'android';
    // iOS, iPadOS og Android spør serveren først. Kan appen gå rett til Skjold Cloud (/begin), trengs ingen
    // serveradresse i nettleseren. Før gjorde bare Android det, og iPad fikk «Serveren vet ikke sin egen adresse».
    const info = await this.skjoldInfo(url);
    if (info && !info.enabled) throw new ApiError(0, info.reason || 'Logg inn med Skjold er ikke slått på for denne serveren. Admin kobler serveren til Skjold Cloud under Innstillinger → Skjold Cloud.');
    const ticket = opts.link ? (await this.req<{ ticket: string }>('/api/me/skjold/link', { method: 'POST' })).ticket : undefined;

    let authUrl: string;
    if (info?.app) {
      // Rett til Skjold Cloud (https). Serveren nås over API-et, som virker fint på hjemmenettet.
      const b = await this.pub<{ url: string }>(url, '/api/auth/public/skjold/begin', {
        app_challenge: challenge, godkjenn: url.startsWith('https://') && !ticket, ...(ticket ? { link: ticket } : opts.passkey ? { passkey: true } : { metode: opts.metode }),
      });
      authUrl = b.url;
      pendingSkjold = { serverUrl: url, verifier, direct: true };
    } else {
      // Nettleseren må innom serveren. På Android bare over https: serverens egen adresse utenfra, ellers appens
      // eksterne adresse, ellers den appen bruker hvis den ikke er en lokal http-adresse.
      let start = url;
      if (android) {
        // Bare en https-adresse som svarer nå. En gammel eller død adresse skal aldri åpnes.
        const https = rangerAdresser([info?.base, url, this.externalUrl].map((x) => (x ? normalizeUrl(x) : ''))).filter((x) => x.startsWith('https://'));
        const external = await velgAdresse(https, async (u) => Boolean(await this.probe(u, 2500)));
        if (external) start = external;
        else if (isPrivateHttp(url)) {
          throw new ApiError(0, 'Logg inn med Skjold trenger serverens eksterne adresse (https) på Android. Legg den inn som «Ekstern adresse (ute)» under serveradressene, eller oppdater Skjold Musikk-serveren.');
        }
      }
      const q: Record<string, string> = { app: SKJOLD_APP_RETURN, app_challenge: challenge };
      if (url.startsWith('https://') && !ticket) q.godkjenn = '1';
      if (ticket) q.link = ticket;
      else if (opts.passkey) q.passkey = '1';
      else if (opts.metode) q.metode = opts.metode;
      authUrl = `${start}/api/auth/skjold/start?${new URLSearchParams(q)}`;
      pendingSkjold = { serverUrl: url, verifier };
    }
    const r = await openSkjoldSession(authUrl, SKJOLD_APP_RETURN, { preferEphemeralSession: Platform.OS === 'ios' }, !opts.link);
    if (r.type !== 'success') {
      // Android: lenken kan ha kommet til appen (skjermen skjold-login) i stedet for hit.
      if (!pendingSkjold) return true;
      pendingSkjold = null;
      return false;
    }
    await this.finishSkjoldLogin(r.url);
    return true;
  }

  /**
   * Den dype lenken skjoldklang://skjold-login: ?skjold=<engangskode> fra serveren, eller ?code=…&state=… rett fra
   * Skjold Cloud. Gjør ingenting når ingen innlogging venter (eller den er ferdig).
   */
  async finishSkjoldLogin(link: string) {
    const p = pendingSkjold;
    if (!p) return;
    pendingSkjold = null;
    const q = Linking.parse(link).queryParams ?? {};
    const str = (k: string) => (typeof q[k] === 'string' ? (q[k] as string) : '');
    if (p.direct) {
      const err = str('error');
      if (err || !str('code') || !str('state')) throw new ApiError(0, err === 'access_denied' || !err ? 'Innloggingen ble avbrutt' : str('error_description') || 'Innloggingen ble avbrutt');
      const r = await this.pub<{ token: string; user: User; godkjenning?: string }>(p.serverUrl, '/api/auth/public/skjold/finish', { code: str('code'), state: str('state'), app_verifier: p.verifier, device: Platform.OS });
      await this.adopt(p.serverUrl, r);
      return;
    }
    const one = str('skjold');
    const err = str('skjold_error');
    if (err || !one) throw new ApiError(0, err || 'Innloggingen ble avbrutt');
    const r = await this.pub<{ token: string; user: User; godkjenning?: string }>(p.serverUrl, '/api/auth/public/skjold/exchange', { code: one, app_verifier: p.verifier, device: Platform.OS });
    await this.adopt(p.serverUrl, r);
  }

  /** Logg inn med passkey (nettleseren: Face ID / Touch ID / passordbehandler). */
  async passkeyLogin(serverUrl: string) {
    const { startAuthentication } = await import('@simplewebauthn/browser');
    const { flow, options } = await this.pub<{ flow: string; options: Parameters<typeof startAuthentication>[0]['optionsJSON'] }>(serverUrl, '/api/auth/public/passkey/options', {});
    const response = await startAuthentication({ optionsJSON: options });
    const r = await this.pub<{ token: string; user: User }>(serverUrl, '/api/auth/public/passkey/login', { flow, response });
    await this.adopt(normalizeUrl(serverUrl), r);
  }
  /** Legg til en passkey for brukeren som er logget inn. */
  async passkeyRegister(name?: string) {
    const { startRegistration } = await import('@simplewebauthn/browser');
    const options = await this.req<Parameters<typeof startRegistration>[0]['optionsJSON']>('/api/auth/passkey/register/options', { method: 'POST', body: {} });
    const response = await startRegistration({ optionsJSON: options });
    await this.req('/api/auth/passkey/register', { method: 'POST', body: { response, name } });
  }
  passkeys = () => this.req<{ passkeys: { id: string; name: string | null; created_at: string; last_used: string | null }[] }>('/api/auth/passkeys');
  removePasskey = (id: string) => this.req(`/api/auth/passkeys/${encodeURIComponent(id)}`, { method: 'DELETE' });

  get kanGodkjenne() {
    return !this.demo && !!this.godkjenning && this.loggedIn && this.user?.skjold_session && this.user.id === this.godkjenning.bruker;
  }

  // Bruk bare den opprinnelige HTTPS-adressen, også når musikken går over en lokal adresse.
  async godkjenn(b: { qr?: {id: string; handling: 'info' | 'godkjenn' | 'avvis'; kode?: string}; rid?: string; svar?: number | 'ja' | 'avvis'; husk?: boolean; glem?: boolean; oppdater?: boolean; push?: { type: string; token: string } } = {}): Promise<GodkjennSvar> {
    const g = this.godkjenning;
    if (!g || !this.kanGodkjenne) throw new ApiError(403, 'Logg inn med Skjold på nytt');
    const svar = await hentMedFrist(g.url + '/api/me/godkjenn', {
      method: 'POST', redirect: 'error',
      headers: { Authorization: 'Bearer ' + this.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...b, nokkel: g.nokkel }),
    }, 10000, async r => {
      if (!r.ok) throw new ApiError(r.status, 'Kunne ikke hente innloggingen');
      return await r.json() as GodkjennSvar;
    });
    if (g !== this.godkjenning) throw new ApiError(403, 'Økten er endret');
    return svar;
  }

  demo?: ReturnType<typeof bibliotek>;
  /** Serveren svarte ikke sist, og telefonen klarer seg selv (sok.ts). Første vellykkede svar slår det av. */
  utenServer = false;
  private original?: {serverUrl:string;localUrl:string;externalUrl:string;user:User|null};
  private lyd:string[]=[];
  private motiv:string[]=[];
  async startDemo() {
    if (!this.ready || this.loggedIn) return;
    const filer = await Promise.all([require('../assets/demo/0.m4a'),require('../assets/demo/1.m4a'),
      require('../assets/demo/2.m4a'),require('../assets/demo/hav.m4a'),require('../assets/demo/weather-night.jpg'),
      require('../assets/demo/weather-rain.jpg'),require('../assets/demo/oslo.jpg')].map(n=>DemoAsset.fromModule(n).downloadAsync()));
    if (this.loggedIn) return;
    this.lyd=filer.slice(0,4).map(a=>a.localUri||a.uri);
    this.motiv=filer.slice(4).map(a=>a.localUri||a.uri);
    this.original={serverUrl:this.serverUrl,localUrl:this.localUrl,externalUrl:this.externalUrl,user:this.user};
    this.demo=bibliotek();
    this.serverUrl='https://demo.invalid';
    this.localUrl=this.externalUrl='';
    this.user=this.demo.user;
    this.emit();
  }

  /** «Bruk uten server»: biblioteket ligger på telefonen, og lyden hentes rett fra YouTube. Satt så lenge valget gjelder. */
  lokal?: ReturnType<typeof telefonBibliotek>;
  /** Nettsiden får ikke spørre YouTube selv, og butikkutgaven har ikke YouTube. */
  readonly kanUtenServer = YUBAL_ENABLED && Platform.OS !== 'web';
  private aapneLokal() {
    this.original = { serverUrl: this.serverUrl, localUrl: this.localUrl, externalUrl: this.externalUrl, user: this.user };
    this.serverUrl = this.localUrl = this.externalUrl = '';
    this.lokal = telefonBibliotek(lesData(lesTelefon()), { lagre: skrivTelefon, feil: (m) => new ApiError(501, m), kilder: this.kilder });
    this.user = this.lokal.user;
    this.utenServer = true;
  }
  async startLokal() {
    if (!this.ready || this.loggedIn || !this.kanUtenServer) return;
    this.aapneLokal();
    this.emit();
    await setItem(KEY_LOKAL, '1');
  }

  async logout() {
    if (this.lokal && this.original) {
      // Det du har lagret, blir liggende til neste gang. Adressen til serveren er som før.
      skrivNaa();
      Object.assign(this, this.original);
      this.original = undefined;
      this.lokal = undefined;
      this.utenServer = false;
      this.emit();
      await setItem(KEY_LOKAL, null);
      return;
    }
    if (this.demo && this.original) {
      Object.assign(this,this.original);
      this.original=undefined;
      this.demo=undefined;
      this.lyd=[];this.motiv=[];
      this.emit();
      return;
    }
    if (this.kanGodkjenne) void this.godkjenn({ glem: true }).catch(() => undefined);
    this.godkjenning = undefined;
    if (Platform.OS !== 'web') await setItem(KEY_APPROVAL, null);
    this.token = '';
    this.user = null;
    tomSideDisk();
    await setItem(KEY_TOKEN, null);
    await setItem(KEY_USER, null);
    this.emit();
  }

  /** Sjekken som pågår (én om gangen per token, selv om mange forespørsler fikk 401 samtidig). */
  private checking: { token: string; gone: Promise<boolean> } | null = null;

  /**
   * Er innloggingen virkelig borte? Et enkelt 401 er ikke nok: serveren kan starte på nytt (oppdatering), en
   * reserve-server eller en proxy kan svare før hovedserveren er klar. Før ble du logget ut midt i en sang av ett
   * slikt svar. Nå spør vi /api/me tre ganger i løpet av ca. 9 sekunder, og logger bare ut når alle sier 401.
   * Får vi ikke svar i det hele tatt, vet vi ingenting, og da beholdes innloggingen.
   */
  sessionGone(token = this.token, waits: number[] = [3000, 6000]): Promise<boolean> {
    if (!token) return Promise.resolve(true);
    if (this.checking?.token === token) return this.checking.gone;
    const ask = async () => {
      try {
        // Uten svar i tide vet vi ingenting, og da beholdes innloggingen.
        return await hentMedFrist(`${this.serverUrl}/api/me`, { headers: { Authorization: `Bearer ${token}` } }, 10_000, async (r) => r.status === 401);
      } catch {
        return false;
      }
    };
    const gone = (async () => {
      if (!(await ask())) return false;
      for (const ms of waits) {
        await new Promise((r) => setTimeout(r, ms));
        if (this.token !== token) return false; // logget inn på nytt i mellomtiden
        if (!(await ask())) return false;
      }
      return true;
    })().finally(() => {
      if (this.checking?.token === token) this.checking = null;
    });
    this.checking = { token, gone };
    return gone;
  }

  private async req<T>(path: string, init: { method?: string; body?: unknown } = {}, again = false, avkuttet = false): Promise<T> {
    if (this.demo) return this.demo.kall(path,init.method || 'GET',init.body) as T;
    if (this.lokal) return this.lokal.kall(path, init.method ?? 'GET', init.body) as T;
    const token = this.token;
    const method = init.method ?? 'GET';
    let res: Response;
    let body: { error?: string } & Record<string, unknown>;
    try {
      ({ res, body } = await hentMedFrist(`${this.serverUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      }, method === 'GET' ? FRIST_HENT : FRIST_ENDRE, async (res) => ({ res, body: res.status === 204 || res.status === 401 ? {} : await lesJson(res, res.ok && method === 'GET') })));
    } catch (e) {
      // Forbindelsen brøt midt i svaret (vanlig på mobilnett): prøv én gang til.
      if (e instanceof HalvtSvar) {
        if (!avkuttet) return this.req<T>(path, init, again, true);
        throw new ApiError(0, 'Svaret fra serveren kom ikke helt fram. Prøv igjen.');
      }
      // Serveren er nede: det som ligger åpent på nettet, henter telefonen selv.
      if (method === 'GET' && this.kanUtenServer && (!(e instanceof ApiError) || manglerServer(e.status)) && AAPENT.test(path)) {
        this.reserve ??= telefonBibliotek(lesData(null), { lagre: () => undefined, feil: (m) => new ApiError(502, m), kilder: this.kilder });
        return await this.reserve.kall(path, 'GET') as T;
      }
      if (e instanceof ApiError) throw e;
      throw new ApiError(0, 'Fikk ikke kontakt med serveren');
    }
    if (res.status === 401) {
      // Bare logg ut når tokenet virkelig er avvist (og ikke byttet ut med en ny innlogging i mellomtiden).
      // Bak Skjold OS kommer 401 fra inngangen, og økten eies der. Appens egen innlogging vises aldri.
      if (bakSkjoldOs(token)) {
        if (await this.sessionGone(token, [1000])) {
          oktenUte();
          throw new ApiError(401, 'Innloggingen er utløpt. Logg inn på nytt.');
        }
      } else if (await this.sessionGone(token)) {
        if (this.token === token && token) { this.utlopt = true; await this.logout(); }
        throw new ApiError(401, 'Logget ut. Logg inn på nytt.');
      }
      // Tokenet virker: et kortvarig avslag. Henting (GET) prøves én gang til; annet sendes ikke dobbelt.
      if (!again && (init.method ?? 'GET') === 'GET') return this.req<T>(path, init, true);
      throw new ApiError(401, 'Serveren avviste forespørselen akkurat nå. Prøv igjen om litt.');
    }
    if (res.status === 204) return undefined as T;
    if (!res.ok) throw new ApiError(res.status, body.error ?? unreachable(res.status));
    this.utenServer = false;
    return body as T;
  }

  /** Radiostrømmen via serveren (for kanaler på http, som iPhone og nettleseren ikke vil spille direkte). */
  radioStreamUrl(kanalId: string) {
    return `${this.serverUrl}/api/radio/strom/${encodeURIComponent(kanalId)}?t=${encodeURIComponent(this.token)}`;
  }

  // ---------- radio ----------
  radioSok = (p: { q?: string; sjanger?: string; land?: string }) =>
    this.req<{ kanaler: RadioKanal[] }>(`/api/radio/sok?${new URLSearchParams(Object.entries(p).filter(([, v]) => v) as [string, string][])}`);
  radioNorske = () => this.req<{ kanaler: RadioKanal[] }>('/api/radio/norske');
  radioTopp = () => this.req<{ kanaler: RadioKanal[] }>('/api/radio/topp');
  radioSjangre = () => this.req<{ sjangre: string[] }>('/api/radio/sjangre');
  radioEgne = () => this.req<{ kanaler: RadioKanal[] }>('/api/radio/egne');
  radioNyKanal = (k: { navn: string; url: string; sjanger?: string }) => this.req<{ kanal: RadioKanal }>('/api/radio/egne', { method: 'POST', body: k });
  radioSlettKanal = (id: string) => this.req<{ ok: boolean }>(`/api/radio/egne/${encodeURIComponent(id)}`, { method: 'DELETE' });
  radioFavoritter = () => this.req<{ favoritter: RadioFavoritt[] }>('/api/radio/favoritter');
  radioSettFavoritt = (plass: number, kanal: RadioKanal | null) => this.req<{ favoritter: RadioFavoritt[] }>('/api/radio/favoritter', { method: 'PUT', body: { plass, kanal } });
  radioSpillesNa = (k: { url: string }) => this.req<SpillesNa>(`/api/radio/spilles-na?url=${encodeURIComponent(k.url)}`);
  radioSpillIRom = (output: string, kanal: RadioKanal) => this.req<{ ok: boolean }>('/api/radio/spill', { method: 'POST', body: { output, kanal } });

  // ---------- opptak fra radio (KLANG_OPPTAK_DIR) ----------
  radioOpptak = () => this.req<OpptakStatus>('/api/radio/opptak');
  radioStartOpptak = (kanal: RadioKanal, kategori: OpptakKategori) => this.req<{ opptak: PagaendeOpptak }>('/api/radio/opptak', { method: 'POST', body: { kanal, kategori } });
  radioStoppOpptak = (id: string) => this.req<{ ok: boolean }>(`/api/radio/opptak/${encodeURIComponent(id)}`, { method: 'DELETE' });
  radioSlettOpptakSang = (id: number) => this.req<{ ok: boolean }>(`/api/radio/opptak/sanger/${id}`, { method: 'DELETE' });
  radioNyPlan = (p: { kanal: RadioKanal; kategori: OpptakKategori; fra: string; til: string; dager?: number[] }) => this.req<{ plan: OpptakPlan }>('/api/radio/opptak/planer', { method: 'POST', body: p });
  radioSlettPlan = (id: number) => this.req<{ ok: boolean }>(`/api/radio/opptak/planer/${id}`, { method: 'DELETE' });

  // ---------- lagre podkaster på serveren (KLANG_PODKAST_DIR) ----------
  podkastLagring = (feedUrl?: string) => this.req<LagringStatus>(`/api/podcasts/lagring${feedUrl ? `?feedUrl=${encodeURIComponent(feedUrl)}` : ''}`);
  podkastLagre = (episode: PodcastEpisode, show: { title?: string; image?: string | null }) =>
    this.req<{ jobb: LagringJobb }>('/api/podcasts/lagring', {
      method: 'POST',
      body: { episode: { guid: episode.guid, feedUrl: episode.feedUrl, title: episode.title, audioUrl: episode.audioUrl, publishedAt: episode.publishedAt, image: episode.image }, show: { title: show.title, image: show.image ?? undefined } },
    });
  podkastSlettLagret = (guid: string) => this.req<{ ok: boolean }>(`/api/podcasts/lagring?guid=${encodeURIComponent(guid)}`, { method: 'DELETE' });
  podkastAuto = (r: AutoRegel) => this.req<{ regler: AutoRegel[] }>('/api/podcasts/lagring/auto', { method: 'PUT', body: r });
  podkastAutoKjor = () => this.req<{ hentet: number; slettet: number }>('/api/podcasts/lagring/auto/kjor', { method: 'POST' });

  // ---------- adresser til lyd og bilder (token i adressen, siden <audio>/<img> ikke kan sende headere) ----------
  streamUrl(trackId: string, maxBitRate?: number) {
    if (this.demo) return this.lyd[Number(trackId.split('-')[1])] || '';
    // Uten server finnes bare den direkte adressen. Denne feiler med en gang, og spilleren slår opp sangen på nytt.
    if (this.lokal) return `https://musikk.invalid/${encodeURIComponent(trackId)}`;
    const q = new URLSearchParams({ t: this.token });
    if (maxBitRate) q.set('maxBitRate', String(maxBitRate));
    return `${this.serverUrl}/api/stream/${encodeURIComponent(trackId)}?${q}`;
  }

  /** Fil til Apple Watch: mp3 i 128 kbps (klokka spiller ikke Opus, og plassen er liten). */
  watchFileUrl(trackId: string) {
    const q = new URLSearchParams({ t: this.token, maxBitRate: '128', format: 'mp3', dl: '1' });
    return `${this.serverUrl}/api/stream/${encodeURIComponent(trackId)}?${q}`;
  }

  sourceIconUrl(sourceId: string) {
    return `${this.serverUrl}/api/sources/${encodeURIComponent(sourceId)}/icon?t=${encodeURIComponent(this.token)}`;
  }

  /**
   * Bilder fra YouTube Music og Apple (podkaster) går via serveren: i riktig størrelse og husket der, så de
   * kommer med en gang (YouTube gir ofte bilder på over 2000 px). Andre nettadresser brukes som de er.
   */
  imageUrl(url: string, size = 400) {
    if (!this.serverUrl || this.utenServer || !/^https:\/\/[^/]*(googleusercontent\.com|ggpht\.com|ytimg\.com|mzstatic\.com)\//i.test(url)) return url;
    return `${this.serverUrl}/api/img?${new URLSearchParams({ u: url, s: String(size), t: this.token })}`;
  }

  coverUrl(coverId: string | undefined | null, size = 300) {
    if (!coverId) return undefined;
    if (this.demo) return this.motiv[Number(coverId.slice(5))];
    // Podkastbilder og YouTube Music-bilder er vanlige nettadresser.
    if (/^https?:\/\//.test(coverId)) return this.imageUrl(coverId, size);
    // Lydbøker og e-bøker: «bok:<id>».
    if (this.lokal) return undefined;
    if (coverId.startsWith('bok:')) return this.bookCoverUrl(coverId.slice(4));
    return `${this.serverUrl}/api/cover/${encodeURIComponent(coverId)}?size=${size}&t=${encodeURIComponent(this.token)}`;
  }

  // ---------- endepunkter ----------
  /** Appvelgeren («Skjold-tjenestene»): lenkene til de andre Skjold-tjenestene på kontoen. */
  apps = () => this.req<import('./components/Appvelger').AppvelgerSvar>('/api/apps');
  sjekkKaraoke = (id: string) => this.req<{ stereo: boolean }>(`/api/karaoke/${encodeURIComponent(id)}`);
  profilUrl = (id: string, profile: string) => this.absolute(`/api/karaoke/${encodeURIComponent(id)}?profile=${encodeURIComponent(profile)}`);
  karaokeUrl = (id: string, nivå: number) => this.absolute(`/api/karaoke/${encodeURIComponent(id)}?vokal=${nivå}`);
  home = () => this.req<HomeResponse>('/api/home');
  charts = () => this.req<{ charts: ChartSummary[] }>('/api/charts');
  ytPlaylist = (id: string) => this.req<import('./types').RemotePlaylistFull>(`/api/yt/playlist/${encodeURIComponent(id)}`);
  chart = (id: string) => this.req<ChartFull>(`/api/charts/${encodeURIComponent(id)}`);
  albums = (limit = 200) => this.req<{ albums: Album[]; warnings: Warning[] }>(`/api/albums?limit=${limit}`);
  search = (q: string, remote = true) => this.req<SearchResponse>(`/api/search?q=${encodeURIComponent(q)}&remote=${remote}`);
  album = (id: string, artistSlug?: string) => {
    const query = Platform.OS === 'web' || artistSlug ? '?web=1' + (artistSlug ? '&artist=' + encodeURIComponent(artistSlug) : '') : '';
    return this.req<AlbumWithTracks>(`/api/albums/${encodeURIComponent(id)}${query}`);
  };
  artist = (id: string, fast = false) => this.req<ArtistWithAlbums>(`/api/artists/${encodeURIComponent(id)}${fast ? '?fast=1' : ''}${Platform.OS === 'web' ? (fast ? '&web=1' : '?web=1') : ''}`);
  similarArtists = (id: string, name: string) =>
    this.req<{ artists: { name: string; id?: string; coverId?: string; thumbnail?: string }[] }>(`/api/artists/${encodeURIComponent(id)}/similar?${new URLSearchParams({ name })}`);
  playlists = () => this.req<{ playlists: Playlist[]; warnings: Warning[] }>('/api/playlists');
  deletePlaylist = (id: string) => this.req<{ ok: true }>(`/api/playlists/${encodeURIComponent(id)}`, { method: 'DELETE' });
  playlistSuggestions = (id: string) => this.req<{ tracks: Track[] }>(`/api/playlists/${encodeURIComponent(id)}/suggestions`);
  playlist = (id: string) => this.req<PlaylistWithTracks>(`/api/playlists/${encodeURIComponent(id)}`);
  favorites = () => this.req<{ tracks: Track[]; warnings: Warning[] }>('/api/favorites');
  star = (track: Track, on: boolean) => this.req<{ ok: boolean }>('/api/star', { method: 'POST', body: { id: track.id, on, track } });

  // ---------- brukere ----------
  me = async () => {
    if (this.demo) return this.demo.user;
    if (this.lokal) return this.lokal.user;
    const token = this.token;
    const u = await this.req<User>('/api/me');
    if (this.token !== token) return u; // en annen er logget inn i mellomtiden
    this.user = u;
    await setItem(KEY_USER, JSON.stringify(u));
    this.emit();
    return u;
  };
  updateMe = async (patch: { username?: string; displayName?: string | null; email?: string | null }) => {
    const token = this.token;
    const u = await this.req<User>('/api/me', { method: 'PATCH', body: patch });
    if (this.token !== token) return u;
    this.user = u;
    await setItem(KEY_USER, JSON.stringify(u));
    this.emit();
    return u;
  };
  changePassword = async (current: string, password: string) => {
    const r = await this.req<{ token: string; user: User }>('/api/me/password', { method: 'POST', body: { current, password } });
    this.token = r.token;
    this.user = r.user;
    await setItem(KEY_TOKEN, r.token);
    await setItem(KEY_USER, JSON.stringify(r.user));
    this.emit();
  };
  private async setSession(r: { token?: string; user: User }) {
    if (r.token) { this.token = r.token; await setItem(KEY_TOKEN, r.token); }
    this.user = r.user;
    await setItem(KEY_USER, JSON.stringify(r.user));
    this.emit();
  }

  // ---------- tofaktor ----------
  twoFactorStatus = () => this.req<{ enabled: boolean; recoveryLeft: number }>('/api/me/2fa');
  setupTwoFactor = () => this.req<{ secret: string; uri: string; qr: string }>('/api/me/2fa/setup', { method: 'POST' });
  enableTwoFactor = async (code: string) => {
    const r = await this.req<{ recoveryCodes: string[]; token: string; user: User }>('/api/me/2fa/enable', { method: 'POST', body: { code } });
    await this.setSession(r);
    return r.recoveryCodes;
  };
  disableTwoFactor = async (password: string) => this.setSession(await this.req<{ user: User }>('/api/me/2fa/disable', { method: 'POST', body: { password } }));
  newRecoveryCodes = (password: string) => this.req<{ recoveryCodes: string[] }>('/api/me/2fa/recovery', { method: 'POST', body: { password } }).then((r) => r.recoveryCodes);

  // ---------- profilbilde ----------
  /** `image` er en data-URL (data:image/jpeg;base64,…). */
  setAvatar = async (image: string) => this.setSession(await this.req<{ user: User }>('/api/me/avatar', { method: 'PUT', body: { image } }));
  removeAvatar = async () => this.setSession(await this.req<{ user: User }>('/api/me/avatar', { method: 'DELETE' }));
  avatarUrl(u: Pick<User, 'id' | 'avatar' | 'picture'> | null | undefined) {
    // Profilbildet fra Skjold er en offentlig adresse hos Skjold Cloud.
    if (u?.picture) return u.picture;
    if (!u?.avatar) return null;
    return `${this.serverUrl}/api/users/${u.id}/avatar?v=${encodeURIComponent(u.avatar)}&t=${encodeURIComponent(this.token)}`;
  }

  users = () => this.req<{ users: User[] }>('/api/users');
  addUser = (u: { username: string; password: string; role: Role; displayName?: string }) => this.req<{ user: User }>('/api/users', { method: 'POST', body: u });
  updateUser = (id: number, patch: { password?: string; role?: Role; displayName?: string | null; username?: string; disableTwoFactor?: boolean }) => this.req<{ user: User }>(`/api/users/${id}`, { method: 'PATCH', body: patch });
  deleteUser = (id: number) => this.req<void>(`/api/users/${id}`, { method: 'DELETE' });

  /** `place`: stedet (rom/nettverk), bare når lyttekartet er slått på. */
  reportPlay = (t: Track, playedMs: number, place?: PlaceSignal | null) =>
    this.req('/api/plays', {
      method: 'POST',
      body: {
        trackId: t.id, title: t.title, artist: t.artist, album: t.album, albumId: t.albumId, coverId: t.coverId,
        genre: t.genre, durationMs: t.durationMs, playedMs, year: t.year, ...(place ? { place } : {}),
      },
    });

  // ---------- lyttekartet (hva du hørte hvor) ----------
  listenMap = (periode: 'aar' | '30d' | 'alt' = 'aar') => this.req<ListenMap>(`/api/lyttekart?periode=${periode}`);
  setListenMap = (pa: boolean) => this.req<{ pa: boolean }>('/api/lyttekart', { method: 'PUT', body: { pa } });
  addPlace = (p: { navn: string; rom?: string[]; nett?: string[] }) => this.req<{ sted: ListenPlace }>('/api/lyttekart/steder', { method: 'POST', body: p });
  updatePlace = (id: number, p: { navn?: string; rom?: string[]; nett?: string[] }) => this.req<{ sted: ListenPlace }>(`/api/lyttekart/steder/${id}`, { method: 'PUT', body: p });
  deletePlace = (id: number) => this.req<{ ok: true }>(`/api/lyttekart/steder/${id}`, { method: 'DELETE' });
  /** Slett stedshistorikken (avspillingene blir). `places`: slett stedene også. */
  clearListenMap = (places = false) => this.req<{ slettet: number }>(`/api/lyttekart${places ? '?steder=1' : ''}`, { method: 'DELETE' });

  // ---------- «Akkurat nå» (vær og tid) ----------
  now = () => this.req<NowResponse>('/api/naa');
  nowList = (id: string) => this.req<NowList>(`/api/naa/liste/${encodeURIComponent(id)}`);
  nowSettings = () => this.req<NowSettings>('/api/naa/innstillinger');
  setNowSettings = (p: { pa?: boolean; posisjon?: string | null; navn?: string | null }) => this.req<NowSettings>('/api/naa/innstillinger', { method: 'PUT', body: p });

  /** Alle id-ene sangen har (samme sang i flere kilder). */
  private idsOf = (t: Track) => [t.id, ...(t.alternatives ?? [])];
  playlistsContaining = (t: Track) =>
    this.req<{ containing: string[]; editable: string[] }>(`/api/playlists/containing?ids=${encodeURIComponent(this.idsOf(t).join(','))}`);
  createPlaylist = (name: string, t?: Track) => {
    this.lokal?.kjenn(t);
    return this.req<{ playlist: Playlist }>('/api/playlists', { method: 'POST', body: { name, trackIds: t ? this.idsOf(t) : [], artist: t?.artist } });
  };
  /** Bibliotek → Bla gjennom: antall, og hele lista med artister/album (A–Å). */
  browse = () => this.req<{ artists: number | null; albums: number | null; playlists: number | null; genres: number | null }>('/api/browse');
  browseArtists = () => this.req<{ artists: Artist[] }>('/api/browse/artists');
  browseAlbums = () => this.req<{ albums: Album[] }>('/api/browse/albums');
  /** Lagre en toppliste / YouTube-spilleliste som egen spilleliste (det som mangler kommer når det er lastet ned). */
  importPlaylist = (name: string, items: { url: string; title: string; artist: string; trackIds?: string[] }[]) =>
    this.req<{ playlist: Playlist; added: number; pending: number }>('/api/playlists/import', { method: 'POST', body: { name, items } });
  /** Sang fra YouTube Music i en spilleliste: med en gang hvis du har den, ellers når den er lastet ned. */
  addPending = (playlistId: string, item: { url: string; title: string; artist: string }) =>
    this.req<{ added?: boolean; pending?: boolean }>(`/api/playlists/${encodeURIComponent(playlistId)}/pending`, { method: 'POST', body: item });
  changePlaylist = (playlistId: string, t: Track, on: boolean) => {
    this.lokal?.kjenn(t);
    return this.req(`/api/playlists/${encodeURIComponent(playlistId)}/tracks`, { method: 'POST', body: on ? { add: this.idsOf(t), artist: t.artist } : { remove: this.idsOf(t) } });
  };

  /** Radio og autospill. Sanger fra YouTube Music har en relativ lydadresse; den gjøres hel her (server + nøkkel). */
  mix = async (t: Track): Promise<{ tracks: Track[] }> => {
    const yt = this.kanUtenServer && !this.demo && /^youtube:([\w-]{11})$/.exec(t.id)?.[1];
    if (this.lokal) {
      if (!yt) throw new ApiError(501, TRENGER_SERVER);
      return { tracks: this.lokal.ranger(await hentYtRadio(yt)) };
    }
    try { return await this.serverMix(t); } catch (e) {
      // Serveren er nede: YouTube-sanger får radioen rett fra YouTube Music.
      if (!yt || !(e instanceof ApiError) || !manglerServer(e.status)) throw e;
      return { tracks: await hentYtRadio(yt) };
    }
  };
  private serverMix = (t: Track) =>
    this.req<{ tracks: Track[] }>(`/api/mix/${encodeURIComponent(t.id)}?${new URLSearchParams({ artist: t.artist, genre: t.genre ?? '', title: t.title, year: t.year ? String(t.year) : '', utforsk: String(radioNiva()) })}`)
      .then((r) => ({ ...r, tracks: r.tracks.map((x) => (x.url?.startsWith('/') ? { ...x, url: this.absolute(x.url) } : x)) }));
  listeimport = (link?: string) => this.req<{busy:boolean; links?:{name:string;link:string}[]; count:number; total?:number; error?:string; result?:{name:string;source:string;added:number;missing:string[]}}>('/api/listeimport', link ? {method:'POST',body:{link}} : {});
  private tekstlager = new Map<string,{at:number;data:Promise<{lyrics:Lyrics|null}>}>();
  lyrics = (t: Track, provider = 'auto') => {
    const key = JSON.stringify([this.serverUrl,this.user?.id,!!this.demo,t.id,t.title,t.artist,t.album,t.durationMs,provider]);
    const hit = this.tekstlager.get(key);
    if (hit && Date.now()-hit.at < 60000) return hit.data;
    const fraServer = () => this.req<{ lyrics: Lyrics | null }>(
      `/api/lyrics/${encodeURIComponent(t.id)}?unison=1&${new URLSearchParams({ provider, artist: t.artist, title: t.title, album: t.album ?? '', durationMs: String(t.durationMs ?? '') })}`,
    );
    // Nettsiden spør bare serveren. Telefonen henter ordtidene selv når serveren ikke har dem.
    const selv = Platform.OS !== 'web' && !this.demo && !t.podcast && !t.book && !t.radio;
    const lagret = selv && provider === 'auto' ? lesTekst(t.id) : null;
    const hentet = lagret ? Promise.resolve({ lyrics: lagret })
      : selv ? velgTekst(t, provider, this.lokal || provider === 'lyricsplus' ? null : () => fraServer().then((r) => r.lyrics)).then((lyrics) => {
        if (provider === 'auto' && kanLagres(lyrics)) skrivTekst(t.id, lyrics);
        return { lyrics };
      })
      : fraServer();
    // Tekst med bare linjetider får anslåtte ordtider, så den også kan følges ord for ord.
    const data = hentet.then((r) => ({ lyrics: r.lyrics ? anslaaOrd(r.lyrics) : null }));
    if (this.tekstlager.size >= 6) this.tekstlager.delete(this.tekstlager.keys().next().value!);
    this.tekstlager.set(key,{at:Date.now(),data});
    const remove = () => { if (this.tekstlager.get(key)?.data === data) this.tekstlager.delete(key); };
    void data.then(r => { if (!r.lyrics) remove(); },remove);
    return data;
  };
  /** Våre egne serveradresser (den som brukes nå, lokal og ekstern). */
  private servere() {
    return [this.serverUrl, this.localUrl, this.externalUrl].filter(Boolean);
  }
  /** Adressen med serveren og nøkkelen som gjelder nå (lagrede adresser kan ha en gammel nøkkel eller adresse). */
  private reserve?: ReturnType<typeof telefonBibliotek>;
  private kilder = telefonKilder((url, o) => fetch(url, o));
  private nrkLyd = new Map<string, { uri: string; til: number }>();
  /** Uten server har NRK-episoder en adresse som må slås opp før de spilles. */
  maaFinneLyd(url?: string) {
    return !!url?.startsWith(NRK_LYD) && !((this.nrkLyd.get(url)?.til ?? 0) > Date.now());
  }
  async finnLyd(url?: string) {
    if (!url || !this.maaFinneLyd(url)) return;
    this.nrkLyd.set(url, { uri: await this.kilder.nrkLyd(url), til: Date.now() + 30 * 60_000 });
  }

  fresh(url: string) {
    const nrk = this.nrkLyd.get(url);
    if (nrk) return nrk.uri;
    return friskAdresse(url, this.servere(), this.serverUrl, this.token);
  }
  /** Adressen uten innloggingsnøkkel (før den lagres på disken). */
  stripToken(url: string) {
    return utenToken(url, this.servere());
  }
  /** Nøkkel til bildemellomlageret, uten server og innloggingsnøkkel (se tokenUrl.ts). */
  imageKey(url: string) {
    return bildeNokkel(url, this.servere());
  }
  /** Adresse på Klang-serveren med innloggingsnøkkel (for lyd som spilles direkte, f.eks. Podme). */
  absolute(path: string) {
    return `${this.serverUrl}${path}${path.includes('?') ? '&' : '?'}t=${encodeURIComponent(this.token)}`;
  }
  // ---------- lydbøker og e-bøker ----------
  books = () => this.req<BooksHome>('/api/books');
  audiobook = (id: string) => this.req<AudioBook & { parts: NonNullable<AudioBook['parts']>; chapters: NonNullable<AudioBook['chapters']> }>(`/api/books/audio/${encodeURIComponent(id)}`);
  ebook = (id: string) => this.req<EBook>(`/api/books/ebook/${encodeURIComponent(id)}`);
  bookProgress = (id: string, p: { positionSec?: number; durationSec?: number; cfi?: string; percent?: number; completed?: boolean }) =>
    this.req<BookProgress>(`/api/books/${encodeURIComponent(id)}/progress`, { method: 'PUT', body: p });
  clearBookProgress = (id: string) => this.req<{ ok: boolean }>(`/api/books/${encodeURIComponent(id)}/progress`, { method: 'DELETE' });
  scanBooks = () => this.req<{ audiobooks: number; ebooks: number; errors: string[] }>('/api/books/scan', { method: 'POST' });
  bookSettings = () => this.req<{ audioDir: string | null; ebookDir: string | null; absUrl: string | null; absToken: boolean; skjoldOs?: boolean }>('/api/books/settings');
  saveBookSettings = (b: { absUrl?: string; absToken?: string }) =>
    this.req<{ ok: boolean; audiobookshelf: { ok: boolean; libraries: number; error?: string } | null }>('/api/books/settings', { method: 'PUT', body: b });
  bookCoverUrl(id: string) {
    return `${this.serverUrl}/api/books/${encodeURIComponent(id)}/cover?t=${encodeURIComponent(this.token)}`;
  }
  /** Leseren (EPUB og CBZ) som egen side på serveren. */
  readerUrl(id: string) {
    return `${this.serverUrl}/api/books/ebook/${encodeURIComponent(id)}/read?t=${encodeURIComponent(this.token)}`;
  }
  ebookFileUrl(id: string, download = false) {
    return `${this.serverUrl}/api/books/ebook/${encodeURIComponent(id)}/file?t=${encodeURIComponent(this.token)}${download ? '&dl=1' : ''}`;
  }
  serverUpdate = () => this.req<ServerUpdate>('/api/system/update');
  requestServerUpdate = (action: 'check' | 'update') => this.req<{ ok: boolean }>('/api/system/update', { method: 'POST', body: { action } });
  /** Svarer serveren? (Brukes mens den starter på nytt etter en oppdatering.) */
  async health(): Promise<{ version?: string } | null> {
    if (this.lokal) return null;
    try {
      return await hentMedFrist(`${this.serverUrl}/api/health`, {}, 5000, async (r) => (r.ok ? ((await r.json()) as { version?: string }) : null));
    } catch {
      return null;
    }
  }
  outputs = () => this.req<{ configured: boolean; outputs: Output[]; error?: string; lyrion?: { url: string; auto: boolean; via: string }; servere?: LyrionServer[] }>('/api/outputs');
  /** «Søk på nytt»: Skjold-finner, Skjold-enhetene, nettsøket, SSDP og Lyrion. */
  outputsSok = () => this.req<{ ok: boolean; dlna: number; lyrion: number; nett: string[]; nettsok: boolean; finner?: DlnaInnstillinger['finner'] }>('/api/outputs/sok', { method: 'POST', body: {} });
  dlnaInnstillinger = () => this.req<DlnaInnstillinger>('/api/outputs/dlna');
  /** «Legg til DLNA-spiller»: adressen til beskrivelsen (description-XML). */
  leggTilDlna = (url: string) => this.req<{ ok: boolean; id: string; navn: string }>('/api/outputs/dlna', { method: 'POST', body: { url } });
  fjernDlna = (url: string) => this.req<{ ok: boolean }>(`/api/outputs/dlna?url=${encodeURIComponent(url)}`, { method: 'DELETE' });
  /**
   * Signerte lydadresser (lydtoken) for avspilling på en enhet appen fant på nettet den er på. `dlna` (formatene
   * spilleren tar): formatet serveren velger for DLNA, med MIME-type, lengde og omslag (eldre servere gir dem ikke).
   */
  lydadresser = (tracks: Track[], dlna?: { sink: string[] }) =>
    this.req<{ items: LanLydadresse[] }>('/api/outputs/lydadresser', { method: 'POST', body: { tracks: tracks.map(lmsTrack), ...(dlna ? { dlna } : {}) } });
  /** Starter på enheten fra `index` (og `positionSec`). `base`: hvilken plass i køen enhetens første sang har. */
  outputPlay = (id: string, tracks: Track[], index: number, positionSec = 0) =>
    this.req<{ ok: boolean; base?: number }>(`/api/outputs/${encodeURIComponent(id)}/play`, { method: 'POST', body: { tracks: tracks.map(lmsTrack), index, positionSec } });
  outputAdd = (id: string, t: Track, next: boolean) =>
    this.req<{ ok: boolean }>(`/api/outputs/${encodeURIComponent(id)}/add`, { method: 'POST', body: { track: lmsTrack(t), next } });
  outputControl = (id: string, action: string, value?: number) =>
    this.req<{ ok: boolean }>(`/api/outputs/${encodeURIComponent(id)}/control`, { method: 'POST', body: { action, value } });
  outputStatus = (id: string) => this.req<OutputStatus>(`/api/outputs/${encodeURIComponent(id)}/status`);
  /** Spill en kort testlyd på enheten og se om Lyrion fikk hentet den fra serveren. */
  outputTest = (id: string) =>
    this.req<{ ok: boolean; base: string; kilde: string; mål?: 'lyrion' | 'enhet'; hentet: boolean; spilte: boolean; melding: string; årsak?: string; råd?: string; prøvd?: string[]; byttet?: boolean; funnet?: string }>(`/api/outputs/${encodeURIComponent(id)}/test`, { method: 'POST', body: {} });
  /** Hvorfor enheten ikke fikk hentet sangene (det serveren så av forespørsler fra Lyrion siden `siden`). */
  lydfeil = (siden: number) => this.req<LydFeil>(`/api/outputs/lydfeil?siden=${siden}`);
  outputSettings = () => this.req<{
    lmsUrl: string | null; skjoldHosts: string;
    /** Bare det admin har skrevet inn (null = serveren velger selv). */
    streamBase: string | null; streamBaseEnhet?: string | null;
    streamBaseAuto?: LydBaseAuto; streamBaseEnhetAuto?: LydBaseAuto;
    /** En gammel offentlig adresse serveren fjernet fra feltet. */
    streamBaseFjernet?: string;
    lmsAuto?: { url: string; via: string; name: string | null } | null; lmsFeil?: string;
  }>('/api/outputs/settings');
  /** Send bare feltene du har endret (aldri en verdi admin ikke har skrevet inn). */
  saveOutputSettings = (b: { lmsUrl?: string; skjoldHosts?: string; streamBase?: string; streamBaseEnhet?: string }) =>
    this.req<{ ok: boolean; players: number; skjold?: number; merknad?: string }>('/api/outputs/settings', { method: 'PUT', body: b });
  podme = (test = false) => this.req<{ users?: { id: number; username: string; displayName: string | null; enabled: boolean }[]; configured: boolean; email: string | null; loggedIn: boolean; error: string | null; username?: string }>(`/api/podme${test ? '?test=1' : ''}`);
  setPodmeAccess = (id: number, enabled: boolean, email: string) =>
    this.req<{ ok: boolean }>(`/api/podme/access/${id}`, { method: 'PUT', body: { enabled, email } });
  setPodme = (email: string, password: string) => this.req<{ ok: boolean; username?: string; subscriptions: number }>('/api/podme', { method: 'PUT', body: { email, password } });
  removePodme = () => this.req<{ ok: boolean }>('/api/podme', { method: 'DELETE' });
  /** Synk lyttehistorikken med Podme nå (begge veier). */
  podmeSync = () => this.req<{ ok: boolean; pushed: number; imported: number }>('/api/podme/sync', { method: 'POST' });
  podcasts = () => this.req<PodcastHome>('/api/podcasts');
  /** Toppliste fra Apple Podcasts: «no» (Norge) eller «us» (internasjonalt, engelsk). */
  podcastTop = (country = 'no') => this.req<{ shows: PodcastShow[] }>(`/api/podcasts/top?country=${country}`);
  podcastSearch = (q: string) => this.req<{ shows: PodcastShow[] }>(`/api/podcasts/search?q=${encodeURIComponent(q)}`);
  podcastFeed = (url: string, refresh = false) => this.req<PodcastFeed>(`/api/podcasts/feed?url=${encodeURIComponent(url)}${refresh ? '&refresh=1' : ''}`);
  subscribePodcast = (feedUrl: string) => this.req<{ ok: boolean }>('/api/podcasts', { method: 'POST', body: { feedUrl } });
  unsubscribePodcast = (feedUrl: string) => this.req<{ ok: boolean }>(`/api/podcasts?url=${encodeURIComponent(feedUrl)}`, { method: 'DELETE' });
  podcastProgress = (p: { guid: string; feedUrl: string; positionSec: number; durationSec?: number; completed?: boolean }) =>
    this.req<{ ok: boolean }>('/api/podcasts/progress', { method: 'PUT', body: p });
  /** Biter å hoppe over i en podkastepisode (reklame, intro, outro). Med feedUrl settes episoden i kø for analyse. */
  adSegments = (guid: string, feedUrl?: string) =>
    this.req<{ segments: AdSegment[]; status: AdStatus }>(`/api/podcasts/segments?guid=${encodeURIComponent(guid)}${feedUrl ? `&feedUrl=${encodeURIComponent(feedUrl)}` : ''}`);
  addAdSegment = (p: { guid: string; feedUrl: string; startSec: number; endSec: number }) =>
    this.req<{ id: number; segments: AdSegment[] }>('/api/podcasts/segments', { method: 'POST', body: p });
  removeAdSegment = (id: number) => this.req<{ ok: boolean }>(`/api/podcasts/segments/${id}`, { method: 'DELETE' });
  lyricsScan = () => this.req<LyricsScanState>('/api/lyrics-scan');
  startLyricsScan = () => this.req<LyricsScanState>('/api/lyrics-scan', { method: 'POST' });
  stopLyricsScan = () => this.req<{ ok: boolean }>('/api/lyrics-scan', { method: 'DELETE' });
  setLyricsAuto = (auto: boolean) => this.req<{ auto: boolean }>('/api/lyrics-scan', { method: 'PUT', body: { auto } });

  playlistSync = () => this.req<PlaylistSyncState>('/api/playlist-sync');
  runPlaylistSync = () => this.req<PlaylistSyncState>('/api/playlist-sync', { method: 'POST' });
  setPlaylistSync = (enabled: boolean) => this.req<{ enabled: boolean }>('/api/playlist-sync', { method: 'PUT', body: { enabled } });

  whatsNew = () => this.req<NewResponse>('/api/new');
  predict = () => this.req<PredictState>('/api/predict');
  runPredict = () => this.req<PredictState>('/api/predict', { method: 'POST' });
  setPredict = (patch: { enabled?: boolean; perDay?: number; albums?: boolean }) => this.req<{ enabled: boolean; perDay: number; albums: boolean }>('/api/predict', { method: 'PUT', body: patch });
  /** Reserve-servere: hvem leder, hvor ferske kopiene er, og Hytte-speilingen. */
  cluster = () => this.req<ClusterInfo>('/api/cluster');
  enhetsoppsett = (sted?: string) => this.req<{ hjem?: { id: string; navn: string }[]; kode?: string }>(
    '/api/me/skjold/enhetsoppsett', { method: 'POST', body: { sted } });
  /** Skjold Cloud (admin): status, legg inn nøkkelen, koble fra. */
  cloud = () => this.req<CloudStatus>('/api/cloud');
  setCloudKey = (key: string) => this.req<CloudStatus>('/api/cloud', { method: 'PUT', body: { key } });
  disconnectCloud = () => this.req<CloudStatus>('/api/cloud', { method: 'DELETE' });
  setClusterPreferred = (node: string) => this.req<ClusterInfo>('/api/cluster/preferred', { method: 'PUT', body: { node } });
  ytStatus = () => this.req<{ ytdlp: string | null; cookies: boolean; lastError?: { at: string; message: string } | null }>('/api/yt/status');
  /** Gjør et YouTube-treff klart på serveren (strøm eller nedlastet fil) før det spilles. */
  ytPrepare = (videoId: string) => this.req<{ mode: 'file' | 'stream' }>(`/api/yt/prepare/${encodeURIComponent(videoId)}`);
  /** Be serveren slå opp YouTube-strømmer i forkant (fyr og glem). */
  ytWarm = (ids: string[]) => { if (ids.length) this.req('/api/yt/warm', { method: 'POST', body: { ids } }).catch(() => undefined); };
  ytTest = () => this.req<{ ok: boolean; via?: 'stream' | 'download'; abr?: number | null; ms?: number; error?: string }>('/api/yt/test', { method: 'POST' });
  setYtCookies = (text: string) => this.req<{ cookies: boolean }>('/api/yt/cookies', { method: 'PUT', body: { text } });
  clearYtCookies = () => this.req<{ cookies: boolean }>('/api/yt/cookies', { method: 'DELETE' });
  genres = () => this.req<{ genres: GenreSummary[] }>('/api/genres');
  genre = (name: string) => this.req<{ name: string; albums: Album[] }>(`/api/genres/${encodeURIComponent(name)}`);

  share = (item: { kind: string; title: string; artist?: string; coverId?: string | null; image?: string | null }) => this.req<{ url: string; via: string }>('/api/share', { method: 'POST', body: item });
  history = (before?: string) => this.req<{ items: { playedAt: string; track: Track }[] }>(`/api/history?limit=100${before ? `&before=${encodeURIComponent(before)}` : ''}`);
  recentSearches = () => this.req<{ items: unknown[]; queries: string[]; at: number }>('/api/me/recent-searches');
  putRecentSearches = (body: { items: unknown[]; queries: string[]; at: number }) => this.req<{ ok: boolean }>('/api/me/recent-searches', { method: 'PUT', body });
  /** «Ikke interessert»: sangen dukker ikke opp i forslag, mikser og Nytt. */
  dislike = (t: Track, on = true) => this.req<{ ok: boolean }>('/api/dislikes', { method: 'POST', body: { title: t.title, artist: t.artist, on } });
  /** Videoen til en podkastepisode (YouTube, VGTV …), eller null. */
  podcastVideo = (t: Track) => {
    const q = new URLSearchParams({ guid: t.podcast?.guid ?? t.id, show: t.artist ?? '', title: t.title });
    if (t.durationMs) q.set('duration', String(Math.round(t.durationMs / 1000)));
    if (t.podcast?.videoHint) q.set('hint', t.podcast.videoHint);
    return this.req<{ video: PodcastVideo | null }>(`/api/podcasts/video?${q}`);
  };
  setPodcastVideo = (guid: string, url: string | null) => this.req<{ video: PodcastVideo | null }>('/api/podcasts/video', { method: 'PUT', body: { guid, url } });
  /** Hvor videoen spilles fra: HLS eller mp4, via serveren. */
  videoSource = async (pageUrl: string, mp4 = false) => {
    const r = await this.req<{ kind: 'hls' | 'mp4'; path: string }>(`/api/video/source?u=${encodeURIComponent(pageUrl)}${mp4 ? '&mp4=1' : ''}`);
    return { kind: r.kind, uri: this.absolute(r.path) };
  };
  recap = (year: number, month?: number) => this.req<Recap>(month ? `/api/recap/${year}/${month}` : `/api/recap/${year}`);

  musicSetup = () => this.req<{
    show: boolean; selected?: string; standard?: string; pending?: string; approved: string[];
    sources: Pick<SourceInfo, 'id' | 'name' | 'kind' | 'personal'>[];
  }>('/api/music-setup');
  localMusic = () => this.req<{ list: { kind: SourceKind; url: string }[] }>('/api/music-setup/local');
  setupAction = (body: { action: 'seen' } | { action: 'choose' | 'disconnect'; id: string } | { action: 'request'; note: string }
    | { action: 'address' | 'approveHost'; kind: SourceKind; url: string }
    | { action: 'connect'; kind: SourceKind; url: string; username: string; secret: string }) =>
    this.req<{ ok?: boolean; url?: string; allowed?: boolean; name?: string }>('/api/music-setup', { method: 'POST', body });
  setupAdmin = () => this.req<{ standard: string; requests: { uid: number; id: string; user: string; note: string; url?: string }[] }>('/api/music-setup/admin');
  setupDecision = (body: { action: 'default'; source: string } | { action: 'accept' | 'reject'; id: string; uid: number; source?: string }) =>
    this.req('/api/music-setup/admin', { method: 'POST', body });
  sources = () => this.req<{ sources: SourceInfo[] }>('/api/sources');
  sourceStatus = () => this.req<{ status: SourceStatus[] }>('/api/sources/status');
  addSource = (s: { kind: SourceKind; name?: string; url: string; username?: string; password?: string; token?: string }) =>
    this.req<{ source: SourceInfo; status: SourceStatus }>('/api/sources', { method: 'POST', body: s });
  updateSource = (id: string, patch: Partial<SourceInfo> & { password?: string; token?: string; clearPassword?: boolean; clearToken?: boolean }) =>
    this.req<{ source: SourceInfo; status?: SourceStatus }>(`/api/sources/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch });
  deleteSource = (id: string) => this.req<void>(`/api/sources/${encodeURIComponent(id)}`, { method: 'DELETE' });

  settings = () => this.req<Settings>('/api/settings');
  androidApp = () => this.req<{ configured: boolean; latest: { versionCode: number; name: string; size: number; publishedAt: string } | null; error?: string }>('/api/app/android');
  saveSettings = (s: Partial<Omit<Settings, 'githubToken'>> & { githubToken?: string | null }) => this.req('/api/settings', { method: 'PUT', body: s });

  yubal = () => this.req<YubalState>('/api/yubal');
  yubalFetch = (url: string, meta: { title?: string; artist?: string; kind?: string } = {}) =>
    this.req<{ id: string }>('/api/yubal/jobs', { method: 'POST', body: { url, ...meta } });
  yubalCancel = (id: string) => this.req(`/api/yubal/jobs/${encodeURIComponent(id)}/cancel`, { method: 'POST' });
  /** Be Navidrome skanne biblioteket nå, og slå opp alle ferdige nedlastinger på nytt. */
  yubalRescan = () => this.req<{ ok: boolean; state: 'startet' | 'venter' | 'feilet' | 'ingenting' }>('/api/yubal/rescan', { method: 'POST' });
  yubalSubscribe = (url: string) => this.req<{ jobId?: string; finnes?: boolean }>('/api/yubal/subscriptions', { method: 'POST', body: { url } });
}

export function normalizeUrl(input: string): string {
  let u = input.trim().replace(/\/+$/, '');
  if (u && !/^https?:\/\//i.test(u)) u = (/^(\d+\.){3}\d+|localhost/.test(u) ? 'http://' : 'https://') + u;
  return u;
}

export const api = new Api();

/** Adressen Lyrion eller Skjold-enhetene får nå, hvorfor, og hva som ble prøvd og feilet. */
export interface LydBaseAuto { url: string; kilde: string; tekst: string; sjekket: boolean; prøvd?: string[] }


// null betyr at innloggingen krever interaksjon i nettleseren. Respekter avbrudd.
async function openSkjoldSession(url: string, callback: string, options: WebBrowser.AuthSessionOpenOptions, native = true) {
  if (native && Platform.OS === 'android' && NativeModules.SkjoldPasskey) {
    const result: string | null = await NativeModules.SkjoldPasskey.login(url, callback);
    if (result === '') return { type: 'cancel' as const };
    if (result) return { type: 'success' as const, url: result };
  }
  return WebBrowser.openAuthSessionAsync(url, callback, options);
}
