/**
 * Podme (podme.com): podkastene du følger der, inkludert premium-episoder fra abonnementet ditt.
 *
 * Podme har ikke et offentlig API. Dette gjør det samme som Podme-appen for Android: logger inn med
 * Schibsted-kontoen (OAuth med PKCE), og bruker mobil-API-et på api.podme.com. Kartlagt etter det åpne
 * biblioteket podme_api (github.com/bendikrb/podme_api). Endrer Podme noe, må dette oppdateres.
 *
 * Innloggingen (tilgangs- og fornyelsesnøkkel) lagres i databasen, så passordet bare brukes når
 * fornyelsen ikke lenger virker.
 */
import { createHash, randomBytes } from 'node:crypto';
import type { PodcastEpisode, PodcastShow } from './podcasts.js';

const AUTH_BASE = 'https://payment.schibsted.no/';
const CLIENT_ID = '62557b19f552881812b7431c';
const REDIRECT = `pme.podme.${CLIENT_ID}:/login`;
const API = 'https://api.podme.com/mobile/api/';
const AUTH_UA = 'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0';
const API_UA = 'Podme android app/6.38.5 (Linux;Android 15) AndroidXMedia3/1.5.1';
const DEVICE = JSON.stringify({
  platform: 'Android', userAgent: 'Chrome', userAgentVersion: '128.0.0.0', hasLiedOs: '0', hasLiedBrowser: '0',
  fonts: ['Arial', 'Courier', 'Courier New', 'Georgia', 'Helvetica', 'Monaco', 'Palatino', 'Tahoma', 'Times', 'Times New Roman', 'Verdana'],
  plugins: [],
});

/** Podkaster fra Podme har «feed-adresser» på formen podme:<id>, så de passer inn ved siden av RSS-podkastene. */
export const PODME_PREFIX = 'podme:';
export const isPodme = (feedUrl: string) => feedUrl.startsWith(PODME_PREFIX);
export const podmeShowId = (feedUrl: string) => Number(feedUrl.slice(PODME_PREFIX.length));
export const podmeEpisodeGuid = (id: number) => `podme-${id}`;
export const podmeEpisodeId = (guid: string) => (guid.startsWith('podme-') ? Number(guid.slice(6)) : NaN);

export interface PodmeProgress { positionSec: number; durationSec?: number; completed: boolean; updatedAt: string }

/** Podme bruker «0001-01-01» når episoden aldri er spilt. Gir et ISO-tidspunkt, eller null når det mangler. */
export function podmeTime(v: unknown): string | null {
  if (typeof v !== 'string' || !v) return null;
  const t = Date.parse(v);
  return Number.isFinite(t) && t > Date.UTC(2000, 0, 1) ? new Date(t).toISOString() : null;
}

/**
 * Fremdriften din i Podme for én episode (currentSpotSec, hasCompleted, hasPlayed, playInfoUpdatedAt).
 * Når Podme har et tidspunkt tas den med også uten plass (f.eks. «ikke hørt» satt i Podme-appen), så den kan
 * overstyre en eldre plass her. Uten tidspunkt får den 1970, så den aldri vinner over noe som er lagret her.
 */
export function podmeProgress(e: J, durationSec?: number): PodmeProgress | null {
  const pos = Number(e.currentSpotSec ?? seconds(e.currentSpot) ?? 0) || 0;
  const completed = Boolean(e.hasCompleted);
  const at = podmeTime(e.playInfoUpdatedAt);
  if (!completed && !e.hasPlayed && pos <= 0 && !at) return null;
  return {
    positionSec: completed ? durationSec ?? pos : pos,
    durationSec,
    completed,
    updatedAt: at ?? new Date(0).toISOString(),
  };
}

export interface PodmeTokens {
  access_token: string;
  refresh_token?: string;
  expiration_time: number; // sekunder (unix)
}

export interface PodmeStore {
  load(): PodmeTokens | null;
  save(t: PodmeTokens | null): void;
}

export class PodmeError extends Error {
  constructor(message: string, readonly status = 502) {
    super(message);
  }
}

type FetchLike = typeof fetch;
type J = Record<string, any>;

const b64url = (b: Buffer) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** «01:02:03», «01:02:03.5» eller sekunder → sekunder. */
function seconds(v: unknown): number | undefined {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string' || !v) return undefined;
  const parts = v.split('.')[0].split(':').map(Number);
  if (parts.some(Number.isNaN)) return undefined;
  return parts.reduce((a, n) => a * 60 + n, 0);
}

/** Informasjonskapsler for Schibsted-innloggingen. Følger Domain= (f.eks. .schibsted.no), så de blir med på tvers av underdomener. */
class CookieJar {
  private cookies = new Map<string, { domain: string; hostOnly: boolean; value: string }>();
  store(url: string, res: Response) {
    const host = new URL(url).hostname;
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [pair, ...attrs] = c.split(';');
      const i = pair.indexOf('=');
      if (i <= 0) continue;
      const name = pair.slice(0, i).trim();
      const value = pair.slice(i + 1).trim();
      const dom = attrs.map((a) => a.trim()).find((a) => /^domain=/i.test(a))?.slice(7).replace(/^\./, '').toLowerCase();
      const domain = dom ?? host;
      const expired = attrs.some((a) => /^max-age=0/i.test(a.trim())) || attrs.some((a) => /^expires=/i.test(a.trim()) && Date.parse(a.trim().slice(8)) < Date.now());
      const key = `${domain}|${name}`;
      if (expired) this.cookies.delete(key);
      else this.cookies.set(key, { domain, hostOnly: !dom, value });
    }
  }
  header(url: string) {
    const host = new URL(url).hostname;
    const out: string[] = [];
    for (const [key, c] of this.cookies) {
      const ok = c.hostOnly ? host === c.domain : host === c.domain || host.endsWith(`.${c.domain}`);
      if (ok) out.push(`${key.split('|')[1]}=${c.value}`);
    }
    return out.length ? out.join('; ') : undefined;
  }
}

export class PodmeClient {
  private tokens: PodmeTokens | null;
  private loggingIn: Promise<PodmeTokens> | null = null;
  /** Etter en mislykket innlogging venter vi før neste forsøk, så Schibsted ikke låser kontoen. */
  private failedLogin: { at: number; err: Error } | null = null;
  /** Siste feil mot Podme (vises i appen). */
  lastError: string | null = null;
  private streamCache = new Map<number, { at: number; kind: 'file' | 'hls'; url: string }>();

  constructor(
    private email: string,
    private password: string,
    private store: PodmeStore,
    private fetchImpl: FetchLike = fetch,
  ) {
    this.tokens = store.load();
  }

  // ---------- innlogging ----------
  private async login(): Promise<PodmeTokens> {
    if (!this.email || !this.password) throw new PodmeError('Podme mangler e-post eller passord', 400);
    const jar = new CookieJar();
    const req = async (url: string, init: RequestInit & { form?: Record<string, string> } = {}) => {
      const headers: Record<string, string> = { Accept: 'text/html', 'User-Agent': AUTH_UA, Referer: 'https://podme.com', ...(init.headers as Record<string, string>) };
      const cookie = jar.header(url);
      if (cookie) headers.Cookie = cookie;
      let body = init.body;
      if (init.form) {
        body = new URLSearchParams(init.form).toString();
        headers['Content-Type'] = 'application/x-www-form-urlencoded';
      }
      const res = await this.fetchImpl(url, { ...init, headers, body, redirect: 'manual', signal: AbortSignal.timeout(15_000) });
      jar.store(url, res);
      return res;
    };
    const auth = (path: string, params: Record<string, string> = {}) => `${AUTH_BASE}${path}${Object.keys(params).length ? `?${new URLSearchParams(params)}` : ''}`;

    const verifier = b64url(randomBytes(48));
    const challenge = b64url(createHash('sha256').update(verifier).digest());
    const start = await req(auth('oauth/authorize', {
      client_id: CLIENT_ID, redirect_uri: REDIRECT, response_type: 'code', scope: 'openid offline_access',
      state: randomBytes(16).toString('hex'), nonce: b64url(randomBytes(16)), code_challenge: challenge,
      code_challenge_method: 'S256', prompt: 'select_account',
    }));
    // Følg hele kjeden til innloggingssiden (som Podme-appen gjør), så Schibsted husker hvor vi skal tilbake.
    let loginPage = start.headers.get('location');
    if (!loginPage) throw new PodmeError(`Podme-innloggingen svarte uventet (${start.status})`);
    let base = `${AUTH_BASE}oauth/authorize`;
    for (let hop = 0; hop < 10 && loginPage; hop++) {
      const u = new URL(loginPage, base).toString();
      const r = await req(u);
      base = u;
      loginPage = r.status >= 300 && r.status < 400 ? r.headers.get('location') : null;
    }

    const csrfRes = await req(auth('authn/api/settings/csrf', { client_id: CLIENT_ID }), { headers: { Accept: 'application/json' } });
    const csrf = ((await csrfRes.json().catch(() => ({}))) as J)?.data?.attributes?.csrfToken as string | undefined;
    if (!csrf) throw new PodmeError('Fikk ikke startet Podme-innloggingen (CSRF)');

    const login = await req(auth('authn/api/identity/login/', { client_id: CLIENT_ID }), {
      method: 'POST',
      headers: { 'X-CSRF-Token': csrf, Accept: 'application/json' },
      form: { username: this.email, password: this.password, remember: 'true', deviceData: DEVICE },
    });
    if (login.status === 401 || login.status === 400 || login.status === 403) throw new PodmeError('Podme avviste e-post eller passord', 401);
    if (!login.ok) throw new PodmeError(`Podme-innloggingen svarte ${login.status}`);

    const finish = await req(auth('authn/identity/finish/', { client_id: CLIENT_ID }), {
      method: 'POST',
      form: { deviceData: DEVICE, remember: 'true', _csrf: csrf, redirectToAccountPage: '' },
    });
    // Følg omdirigeringene til Schibsted sender oss tilbake til appen med en kode (antallet varierer).
    let next = finish.headers.get('location');
    let code: string | null = null;
    let last = `finish ${finish.status}`;
    for (let hop = 0; hop < 10 && next && !code; hop++) {
      const url = new URL(next, AUTH_BASE);
      if (url.protocol.startsWith('pme.podme') || url.searchParams.has('code')) {
        code = url.searchParams.get('code');
        if (!code) throw new PodmeError(`Schibsted avbrøt innloggingen (${url.searchParams.get('error_description') ?? url.searchParams.get('error') ?? 'ukjent feil'})`);
        break;
      }
      const r = await req(url.toString());
      last = `${url.pathname} ${r.status}`;
      next = r.headers.get('location');
      if (!next && r.ok) {
        // En side i stedet for en omdirigering: samtykke, vilkår eller totrinnsbekreftelse.
        const html = await r.text().catch(() => '');
        const title = html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim();
        const where = `${url.hostname}${url.pathname}${title ? ` («${title}»)` : ''}`;
        const twoFactor = /two.?factor|totrinn|engangskode|verification code|one-time code/i.test(html);
        throw new PodmeError(twoFactor
          ? `Schibsted ber om totrinnsbekreftelse (${where}). Det støttes ikke ennå.`
          : `Innloggingen stoppet på en side hos Schibsted: ${where}`);
      }
    }
    if (!code) throw new PodmeError(`Fikk ingen innloggingskode fra Podme (stoppet etter ${last})`);

    const tok = await req(auth('oauth/token'), {
      method: 'POST',
      headers: { 'X-OIDC': 'v1', 'X-Region': 'NO', Accept: 'application/json' },
      form: { client_id: CLIENT_ID, grant_type: 'authorization_code', code, redirect_uri: REDIRECT, code_verifier: verifier },
    });
    if (!tok.ok) throw new PodmeError(`Podme ga ikke tilgang (${tok.status})`);
    return this.keep((await tok.json()) as J);
  }

  private keep(j: J, prev?: PodmeTokens | null): PodmeTokens {
    const t: PodmeTokens = {
      access_token: j.access_token,
      refresh_token: j.refresh_token ?? prev?.refresh_token,
      expiration_time: Math.floor(Date.now() / 1000) + Number(j.expires_in ?? 3600),
    };
    this.tokens = t;
    this.store.save(t);
    return t;
  }

  private async refresh(): Promise<PodmeTokens | null> {
    const t = this.tokens;
    if (!t?.refresh_token) return null;
    const res = await this.fetchImpl(`${AUTH_BASE}oauth/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'AccountSDKAndroidWeb/6.4.0 (Linux; Android 15; API 35; Google; sdk_gphone64_arm64)',
        'X-OIDC': 'v1', 'X-Region': 'NO', Accept: 'application/json',
      },
      body: new URLSearchParams({ client_id: CLIENT_ID, grant_type: 'refresh_token', refresh_token: t.refresh_token }).toString(),
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null);
    if (!res?.ok) return null;
    return this.keep((await res.json()) as J, t);
  }

  /** Gyldig tilgangsnøkkel: lagret → fornyet → ny innlogging. Bare én innlogging om gangen. */
  private async token(force = false): Promise<string> {
    const t = this.tokens;
    if (!force && t && t.expiration_time - 60 > Date.now() / 1000) return t.access_token;
    if (this.failedLogin && Date.now() - this.failedLogin.at < 10 * 60_000) throw this.failedLogin.err;
    if (!this.loggingIn) {
      this.loggingIn = (async () => (await this.refresh()) ?? (await this.login()))().then(
        (t) => { this.failedLogin = null; this.lastError = null; return t; },
        (err: Error) => {
          const e = err instanceof PodmeError ? err : new PodmeError(`Fikk ikke kontakt med Podme (${err.message})`);
          this.failedLogin = { at: Date.now(), err: e };
          this.lastError = e.message;
          throw e;
        },
      ).finally(() => {
        this.loggingIn = null;
      });
    }
    return (await this.loggingIn).access_token;
  }

  /**
   * Bare tilgangsnøkkelen (aldri fornyelsesnøkkelen eller passordet), for Skjold-enhetene som låner innloggingen.
   * Fornyelsen skjer bare her, så enhetene og serveren kommer ikke i konflikt om fornyelsesnøkkelen.
   */
  async lån(): Promise<{ access_token: string; expiration_time: number }> {
    const access_token = await this.token();
    return { access_token, expiration_time: this.tokens?.expiration_time ?? Math.floor(Date.now() / 1000) + 300 };
  }

  // ---------- API ----------
  private async api<T = J>(path: string, init: { method?: string; params?: Record<string, string | number | undefined>; json?: unknown } = {}, retry = 0): Promise<T> {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(init.params ?? {})) if (v !== undefined) q.set(k, String(v));
    const url = `${API}${path}${q.size ? `?${q}` : ''}`;
    const res = await this.fetchImpl(url, {
      method: init.method ?? 'GET',
      headers: {
        Accept: 'application/json', 'X-Region': 'NO', 'User-Agent': API_UA,
        Authorization: `Bearer ${await this.token(retry > 0)}`,
        ...(init.json !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 401 && retry === 0) {
      this.tokens = null;
      return this.api<T>(path, init, 1);
    }
    if (res.status === 404) throw new PodmeError('Fant ikke dette hos Podme', 404);
    if (!res.ok) throw new PodmeError(`Podme svarte ${res.status}`);
    const text = await res.text();
    return (text ? JSON.parse(text) : true) as T;
  }

  private async pages(path: string, params: Record<string, string | number | undefined> = {}, maxPages = 4, itemsKey?: string): Promise<J[]> {
    const out: J[] = [];
    for (let page = 0; page < maxPages; page++) {
      const r = await this.api<J | J[]>(path, { params: { pageSize: 50, page, ...params } });
      const items = (Array.isArray(r) ? r : itemsKey ? (r as J)[itemsKey] : []) as J[] | undefined;
      if (!items?.length) break;
      out.push(...items);
      if (items.length < 50) break;
    }
    return out;
  }

  /** Sjekk innloggingen og hvem som er logget inn. */
  /** Prøv på nytt med en gang (hopper over pausen etter en mislykket innlogging). */
  resetBackoff() {
    this.failedLogin = null;
  }

  async me(): Promise<{ username?: string; subscriptions: number }> {
    const user = await this.api<J>('v2/user');
    const subs = await this.api<J[]>('v2/subscriptions').catch(() => [] as J[]);
    return { username: user?.email ?? user?.userName ?? user?.name, subscriptions: Array.isArray(subs) ? subs.length : 0 };
  }

  showOf(p: J): PodcastShow & { provider: 'podme'; premium?: boolean } {
    return {
      feedUrl: `${PODME_PREFIX}${p.id ?? p.podcastId}`,
      title: p.title ?? p.podcastTitle ?? 'Podme',
      author: p.authorFullName ?? undefined,
      image: p.largeImageUrl ?? p.mediumImageUrl ?? p.imageUrl ?? undefined,
      description: p.description ?? undefined,
      categories: (p.categories ?? []).map((c: J) => c.name).filter(Boolean),
      provider: 'podme',
      premium: Boolean(p.isPremium),
    };
  }

  episodeOf(e: J): PodcastEpisode & { podcastTitle?: string; progress: PodmeProgress | null } {
    const dur = seconds(e.length) ?? seconds(e.audioLength);
    return {
      guid: podmeEpisodeGuid(e.id),
      podcastTitle: e.podcastTitle,
      feedUrl: `${PODME_PREFIX}${e.podcastId}`,
      title: e.title,
      description: e.description ?? undefined,
      publishedAt: e.publishDate ?? e.dateAdded ?? undefined,
      durationSec: dur,
      // Lyden går via Klang-serveren (appen legger på adressen og nøkkelen).
      audioUrl: `/api/podme/stream/${e.id}`,
      image: e.imageUrl || e.podcastImageUrl || e.mediumImageUrl || undefined,
      episode: e.number ?? undefined,
      progress: podmeProgress(e, dur),
    };
  }

  async myPodcasts() {
    return (await this.pages('v2/podcasts/mypodcasts')).map((p) => this.showOf(p));
  }

  async search(q: string) {
    return (await this.pages('v2/podcasts/search', { searchText: q }, 1, 'podcasts')).map((p) => this.showOf(p));
  }

  /** Nyeste episoder i en podkast, med fremdriften din fra Podme. */
  async episodes(podcastId: number, maxPages = 3) {
    return (await this.pages(`v2/episodes/podcast/${podcastId}`, {}, maxPages)).map((e) => this.episodeOf(e));
  }

  async continueListening() {
    return (await this.pages('v2/episodes/continue', {}, 1)).map((e) => ({ ...this.episodeOf(e), show: undefined as string | undefined }));
  }

  async feed(limit = 30) {
    const raw = await this.pages('v2/episodes/feed', { excludeCompleted: 'true', orderBy: 0 }, 1);
    return raw.slice(0, limit).map((e) => ({ ...this.episodeOf(e), show: e.podcastTitle as string | undefined }));
  }

  async follow(podcastId: number, on: boolean) {
    await this.api(`v2/podcasts/bookmarks/${podcastId}`, { method: on ? 'POST' : 'DELETE' });
  }

  /**
   * Send fremdriften til Podme (samme kall som Podme-appen, se podme_api: scrobble_episode og mark_episode_played).
   * - plassen: POST v3/episodes/player-update { episodeId, currentSpotSec }
   * - hørt / ikke hørt: PATCH v2/episodes/<id>/completed | uncompleted
   * Kaster ved feil, så den som kaller kan prøve igjen senere.
   */
  async saveProgress(episodeId: number, positionSec: number, completed?: boolean) {
    if (completed === false) {
      // «Merk som ikke hørt»: kan feile hos Podme hvis den aldri var hørt ferdig. Plassen sendes uansett.
      await this.api(`v2/episodes/${episodeId}/uncompleted`, { method: 'PATCH' }).catch(() => undefined);
    }
    await this.api('v3/episodes/player-update', { method: 'POST', json: { episodeId, currentSpotSec: Math.max(0, Math.round(positionSec)), playMode: null, playAction: null } });
    if (completed) await this.api(`v2/episodes/${episodeId}/completed`, { method: 'PATCH' });
  }

  /**
   * Hvor lyden til en episode ligger. Podme gir enten en direkte fil, en HLS-spilleliste som peker på én mp4-fil
   * (hentes med vanlige Range-forespørsler), eller en HLS-spilleliste med mange småbiter. Den siste kan ikke sendes
   * som én fil direkte: `kind: 'hls'` betyr at serveren må sette bitene sammen selv (ffmpeg).
   */
  async audioSource(episodeId: number): Promise<{ kind: 'file' | 'hls'; url: string }> {
    const hit = this.streamCache.get(episodeId);
    if (hit && Date.now() - hit.at < 30 * 60_000) return { kind: hit.kind, url: hit.url };
    const e = await this.api<J>(`v2/episodes/${episodeId}`);
    if (e.episodeCanBePlayed === false) throw new PodmeError('Episoden krever et Podme-abonnement du ikke har', 403);
    const direct: string | undefined = e.url ?? undefined;
    const stream: string | undefined = e.streamUrl ?? e.hlsV4Url ?? e.hlsV3Url ?? e.smoothStreamingUrl ?? undefined;
    let src: { kind: 'file' | 'hls'; url: string } | undefined;
    if (direct) src = { kind: 'file', url: direct };
    else if (stream) src = stream.includes('m3u8') ? await this.resolveHls(stream) : { kind: 'file', url: stream };
    if (!src) throw new PodmeError('Fant ingen lyd for episoden');
    this.streamCache.set(episodeId, { at: Date.now(), ...src });
    return src;
  }

  /** Adressen ffmpeg (reklamehopp) kan hente: lydfilen, eller HLS-spillelisten. */
  async audioUrl(episodeId: number): Promise<string> {
    return (await this.audioSource(episodeId)).url;
  }

  private async resolveHls(master: string): Promise<{ kind: 'file' | 'hls'; url: string }> {
    const get = async (u: string) => {
      const r = await this.fetchImpl(u, { headers: { 'User-Agent': API_UA }, signal: AbortSignal.timeout(15_000) });
      if (!r.ok) throw new PodmeError(`Podme-strømmen svarte ${r.status}`);
      return r.text();
    };
    const masterText = await get(master);
    const playlistLine = masterText.split(/\r?\n/).find((l) => l && !l.startsWith('#') && l.includes('.m3u8'));
    // Noen ganger er «master» allerede lydspillelisten.
    const playlist = playlistLine ? new URL(playlistLine.trim(), master).toString() : master;
    const playlistText = playlistLine ? await get(playlist) : masterText;
    const segs = playlistText.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
    // Bitene sammenlignes uten spørringen, men adressen som brukes beholder den: Podme kan signere adressene
    // (nøkkel og utløpstid i spørringen), og uten den svarer lagringen 403 og ingenting spilles.
    const hele = segs.map((l) => new URL(l, playlist));
    const files = new Set(hele.map((u) => `${u.origin}${u.pathname}`));
    // Én mp4-fil med byte-områder: den kan sendes som den er.
    if (files.size === 1 && /mp4|m4a/i.test([...files][0]!)) return { kind: 'file', url: hele[0]!.toString() };
    if (!segs.length) throw new PodmeError('Fant ikke lyden i Podme-strømmen');
    return { kind: 'hls', url: playlist };
  }
}
