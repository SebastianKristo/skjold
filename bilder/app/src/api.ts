import { galleri } from './demo';
import { Asset as ExpoAsset } from 'expo-asset';
import { Image as LokaltBilde } from 'react-native';
const motiver = [require('./components/fjord.jpg'),require('./demobilder/oslo.jpg'),
  require('./demobilder/weather-clear.jpg'),require('./demobilder/weather-cloudy.jpg'),
  require('./demobilder/weather-rain.jpg'),require('./demobilder/weather-night.jpg'),require('./demobilder/weather-snow.jpg')];
import type { Samtale, Melding } from './oppdateringer';
import { lesKontroll } from './backup/fremdrift';
import { Platform } from 'react-native';
import * as N from './normalize';
import { gyldigeDager } from './rulling';
import { getSecret, setSecret } from './storage';
import { bufferNokkel, tilServerAdresse } from './backup/nett';
import { unlocked } from './avlukketLogikk';
import { normGodkjenn, normKoble, type GodkjennStatus, type KobleInfo } from './godkjennLogikk';
import { fotobokQuery, normRegel, normSkjermsparer, normSkjermsparerBilder, type Delingsregel, type FotobokValg, type Skjermsparer, type SkjermsparerBilde } from './minnerLogikk';
import { normInvitasjon, type EpostSvar, type Invitasjon } from './invitasjon';
import { slaSammen, type DelSvar, type EpostOppsett, type Forslag, type Rolle } from './delPerson';
import type {
  Kandidat,
  Album, AlbumDetail, Asset, AssetDetail, Bucket, CloudPair, Explore, ImmichOptions, ImmichProgress, JobQueue, Library,
  FolderView, Marker, Memory, Person, RecentKind, SearchFilters, SharedLink, Stack, User,
} from './types';

// Klient mot Skjold Bilder-serveren (bilder/docs/KONTRAKT.md). Holder adressen og innloggingen,
// og sier fra til skjermene når den endres.

const KEY_URL = 'bilder.server';
const KEY_TOKEN = 'bilder.token';
const KEY_USER = 'bilder.user';
const COOKIE = 'skjold_bilder';

/** Enhetens tidssone («Europe/Oslo»). Serveren deler bildene i dager slik appen gjør. */
function tidssone(): string | undefined {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined; } catch { return undefined; }
}

export class ApiError extends Error {
  /** `data`: hele svaret fra serveren (f.eks. `{locked: true}` eller `{two_factor: true}`). */
  constructor(public status: number, message: string, public data?: unknown) {
    super(message);
  }
}

/** Innloggingen trenger koden fra autentiseringsappen (tofaktor). */
export const trengerKode = (e: unknown) => e instanceof ApiError && (e.data as { two_factor?: boolean } | null)?.two_factor === true;

type Query = Record<string, string | number | boolean | undefined | null>;
type Listener = () => void;

/** Gjør «bilder.eksempel.no» om til «https://bilder.eksempel.no», og fjerner / på slutten. */
export function normalizeUrl(u: string): string {
  let s = u.trim().replace(/\/+$/, '');
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) {
    // Lokale adresser (192.168.x.x, *.local, :port) er som regel vanlig http.
    const local = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)|\.local\b|:\d+$/.test(s);
    s = `${local ? 'http' : 'https'}://${s}`;
  }
  return s;
}

function message(status: number, body: unknown): string {
  const m = body && typeof body === 'object' ? ((body as { message?: string; error?: string }).message ?? (body as { error?: string }).error) : null;
  if (m) return String(m);
  if (status === 401) return 'Feil e-post eller passord.';
  if (status === 403) return 'Du har ikke tilgang til dette.';
  if (status === 404) return 'Fant ikke det du lette etter.';
  if ((status >= 502 && status <= 504) || status === 424) return 'Får ikke kontakt med serveren akkurat nå. Prøv igjen om litt.';
  return `Serveren svarte ${status}.`;
}

class Api {
  serverUrl = '';
  /** Adressen på hjemmenettet når telefonen er hjemme og den er samme server (se lokal.ts). Bare på telefon. */
  localBase: string | null = null;
  token = '';
  user: User | null = null;
  ready = false;
  lagretKonto = '';
  /** Web etter «Logg inn med Skjold»: økten ligger i en informasjonskapsel, ikke i et token. */
  cookieSession = false;
  private listeners = new Set<Listener>();
  /** Øker når noe endres (favoritt, arkiv, sletting), så listene kan hente på nytt. */
  version = 0;

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  private emit() {
    this.listeners.forEach((l) => l());
  }

  /** Si fra at innholdet er endret (lister henter på nytt). */
  changed() {
    this.version += 1;
    this.emit();
  }

  /** Adressen kallene går til nå: hjemmenettet hvis det svarer, ellers serveradressen. */
  get base(): string {
    return this.localBase && Platform.OS !== 'web' ? this.localBase : this.serverUrl;
  }

  setLocalBase(url: string | null) {
    this.localBase = url;
  }

  private ownBase(base: string) {
    return base === this.serverUrl || (this.localBase !== null && base === this.localBase);
  }

  get loggedIn() {
    return !!this.demo || Boolean(this.serverUrl && (this.token || this.cookieSession));
  }

  get isAdmin() {
    return this.user?.role === 'admin';
  }

  /** Web-appen som serveren selv leverer, bruker samme adresse som siden. */
  defaultUrl(): string {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin?.startsWith('http')) {
      return window.location.origin;
    }
    return '';
  }

  private sameOrigin(url = this.serverUrl) {
    return Platform.OS === 'web' && typeof window !== 'undefined' && url === window.location.origin;
  }

  async load() {
    this.serverUrl = (await getSecret(KEY_URL)) ?? this.defaultUrl();
    this.token = (await getSecret(KEY_TOKEN)) ?? '';
    try {
      const u = await getSecret(KEY_USER);
      this.user = u ? (JSON.parse(u) as User) : null;
    } catch {
      this.user = null;
    }
    if (this.token && this.sameOrigin()) this.setCookie(this.token);
    // Web: kanskje logget inn med Skjold (økt i informasjonskapsel).
    if (!this.token && this.serverUrl && Platform.OS === 'web') {
      try {
        const me = await this.raw('/api/me');
        this.user = N.user(me);
        this.cookieSession = true;
      } catch { /* ikke logget inn */ }
    }
    if (!this.ready && this.token && this.user?.id) this.lagretKonto = JSON.stringify([this.serverUrl, this.user.id]);
    this.ready = true;
    this.emit();
    if (this.loggedIn) this.refreshMe().catch(() => undefined);
  }

  private setCookie(token: string | null) {
    if (typeof document === 'undefined') return;
    // Bildene (<img>) i nettleseren kan ikke sende Authorization, så de bruker informasjonskapselen.
    document.cookie = token
      ? `${COOKIE}=${encodeURIComponent(token)}; path=/; SameSite=Lax${window.location.protocol === 'https:' ? '; Secure' : ''}`
      : `${COOKIE}=; path=/; max-age=0`;
  }

  async useSkjoldDevice(url: string, token: string, profile: unknown) {
    if (!url.startsWith("https://") || !/^skm_[a-f0-9]{64}$/.test(token) || !profile || typeof profile !== "object") throw Error("Ugyldig enhetsøkt");
    await this.saveSession(url, token, N.user(profile));
  }

  private async saveSession(url: string, token: string, user: User | null) {
    this.serverUrl = url;
    this.token = token;
    this.user = user;
    this.cookieSession = !token;
    await setSecret(KEY_URL, url);
    await setSecret(KEY_TOKEN, token || null);
    await setSecret(KEY_USER, user ? JSON.stringify(user) : null);
    if (token && this.sameOrigin(url)) this.setCookie(token);
    this.emit();
  }

  demo?: ReturnType<typeof galleri>;
  private tidligere?: {serverUrl:string;localBase:string|null;user:User|null};
  startDemo() {
    if (!this.ready || this.loggedIn) return;
    this.tidligere={serverUrl:this.serverUrl,localBase:this.localBase,user:this.user};
    this.demo=galleri();
    this.user=this.demo.user;
    this.serverUrl='https://demo.invalid';
    this.localBase=null;
    this.changed();
  }

  async logout() {
    if (this.demo && this.tidligere) {
      Object.assign(this,this.tidligere);
      this.tidligere=undefined;
      this.demo=undefined;
      this.changed();
      return;
    }
    try { await this.req('/api/auth/logout', { method: 'POST' }); } catch { /* uansett */ }
    this.setCookie(null);
    this.token = '';
    this.user = null;
    this.cookieSession = false;
    await setSecret(KEY_TOKEN, null);
    await setSecret(KEY_USER, null);
    this.emit();
  }

  private async raw(path: string, init: RequestInit & { base?: string; query?: Query } = {}): Promise<unknown> {
    if (this.demo) {
      if (init.body && typeof init.body !== 'string') throw Error('Opplasting er av i demoen.');
      return this.demo.kall(path,init.method || 'GET',init.query || {},typeof init.body==='string'?JSON.parse(init.body):{});
    }
    const base = init.base ?? this.base;
    if (!base) throw new ApiError(0, 'Ingen server valgt.');
    let url = base + path;
    if (init.query) {
      const qs = Object.entries(init.query)
        .filter(([, v]) => v !== undefined && v !== null && v !== '')
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
        .join('&');
      if (qs) url += (url.includes('?') ? '&' : '?') + qs;
    }
    const headers: Record<string, string> = { Accept: 'application/json', ...(init.headers as Record<string, string> | undefined) };
    if (this.token && this.ownBase(base)) headers.Authorization = `Bearer ${this.token}`;
    // Opplåsingsnøklene til låste mapper som er åpne nå (serveren krever dem for innholdet).
    const mk = this.ownBase(base) ? unlocked.keys() : [];
    if (mk.length) headers['X-Mappe-Nokkel'] = mk.join(',');
    if (init.body && typeof init.body === 'string') headers['Content-Type'] = 'application/json';
    let res: Response;
    try {
      res = await fetch(url, { ...init, headers, credentials: Platform.OS === 'web' ? 'include' : undefined });
    } catch {
      // Hjemmenettet svarer ikke lenger (du har gått ut): prøv serveradressen.
      if (!init.base && this.localBase && base === this.localBase) {
        this.localBase = null;
        return this.raw(path, init);
      }
      throw new ApiError(0, 'Får ikke kontakt med serveren. Sjekk adressen og nettet.');
    }
    const text = await res.text();
    let body: unknown = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = text; }
    if (!res.ok) {
      // 401 fra en låst mappe betyr feil kode (eller passord), ikke at økten er utløpt.
      if (res.status === 401 && this.ownBase(base) && this.loggedIn && !path.startsWith('/api/auth/') && !path.startsWith('/api/private-folders/')) {
        // Økten er utløpt: logg ut, så innloggingen vises.
        void this.logout();
      }
      throw new ApiError(res.status, message(res.status, body), body);
    }
    return body;
  }

  /** JSON-kall mot den innloggede serveren. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async req<T = any>(path: string, opts: { method?: string; body?: unknown; query?: Query; base?: string } = {}): Promise<T> {
    return (await this.raw(path, {
      method: opts.method ?? 'GET',
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      query: opts.query,
      base: opts.base,
    })) as T;
  }

  // ---------- Server og innlogging ----------

  async health(url: string): Promise<{ ok: boolean; version?: string; serverId: string | null }> {
    const r = await this.req<{ ok?: boolean; version?: string; server_id?: string | null }>('/api/health', { base: normalizeUrl(url) });
    return { ok: r?.ok !== false, version: r?.version, serverId: r?.server_id ?? null };
  }

  /** ID-en og adressene på hjemmenettet (GET /api/server). Alltid mot serveradressen. */
  async serverInfo(): Promise<{ serverId: string | null; localUrls: string[]; publicUrl: string | null }> {
    const r = await this.req<{ server_id?: string; local_urls?: unknown; public_url?: string | null }>('/api/server', { base: this.serverUrl });
    const urls = Array.isArray(r?.local_urls) ? r.local_urls.filter((u): u is string => typeof u === 'string') : [];
    return { serverId: r?.server_id ?? null, localUrls: urls, publicUrl: r?.public_url ?? null };
  }

  /** `passkey`: serveren er koblet til Skjold Cloud, så den universelle Skjold-passkeyen kan brukes. */
  async setupStatus(url: string): Promise<{ needsAdmin: boolean; skjold: boolean; passkey: boolean }> {
    const base = normalizeUrl(url);
    const r = await this.req<{ needsAdmin?: boolean; needs_admin?: boolean; skjold?: boolean }>('/api/setup', { base });
    const cfg = await this.skjoldConfig(base).catch(() => null);
    return { needsAdmin: Boolean(r?.needsAdmin ?? r?.needs_admin), skjold: cfg ? cfg.enabled : r?.skjold !== false, passkey: Boolean(cfg?.enabled && cfg.passkey) };
  }

  /** Er «Logg inn med Skjold» slått på, og hva trenger appen for sin egen PKCE-flyt. */
  async skjoldConfig(url: string): Promise<{ enabled: boolean; issuer?: string; clientId?: string; authorizationEndpoint?: string | null; scope?: string; appRedirectUri?: string; passkey?: boolean }> {
    const r = await this.req<{ enabled?: boolean; issuer?: string; client_id?: string; authorization_endpoint?: string | null; scope?: string; app_redirect_uri?: string; passkey?: boolean }>('/api/auth/skjold/config', { base: normalizeUrl(url) });
    return { enabled: Boolean(r?.enabled), issuer: r?.issuer, clientId: r?.client_id, authorizationEndpoint: r?.authorization_endpoint, scope: r?.scope, appRedirectUri: r?.app_redirect_uri, passkey: Boolean(r?.passkey) };
  }

  async createAdmin(url: string, input: { email: string; name: string; password: string }) {
    const base = normalizeUrl(url);
    const r = await this.req<{ token?: string; user?: unknown }>('/api/setup', { base, method: 'POST', body: input });
    if (r?.token) await this.saveSession(base, r.token, N.user(r.user ?? {}));
    else await this.login(base, input.email, input.password);
  }

  /**
   * Innlogging med e-post og passord. Med tofaktor på svarer serveren 401 med `two_factor: true` til koden er med
   * (`code`: fra autentiseringsappen, eller en reservekode). Se `trengerKode`.
   */
  async login(url: string, email: string, password: string, code?: string) {
    const base = normalizeUrl(url);
    const r = await this.req<{ token: string; user: unknown }>('/api/auth/login', { base, method: 'POST', body: { email: email.trim(), password, ...(code ? { code: code.trim() } : {}) } });
    if (!r?.token) throw new ApiError(500, 'Serveren sendte ikke noe token.');
    await this.saveSession(base, r.token, N.user(r.user ?? {}));
  }

  /** Etter «Logg inn med Skjold»: bytt koden fra Skjold-ID i et token hos serveren. */
  async skjoldExchange(url: string, code: string, codeVerifier: string, redirectUri: string) {
    const base = normalizeUrl(url);
    const r = await this.req<{ token: string; user: unknown }>('/api/auth/skjold/app', {
      base, method: 'POST', body: { code, code_verifier: codeVerifier, redirect_uri: redirectUri },
    });
    await this.saveSession(base, r.token, N.user(r.user ?? {}));
  }

  /** «Koble til Skjold-konto» i appen: bytt koden og koble kontoen til den innloggede brukeren. Gir en Skjold-økt. */
  async skjoldLinkExchange(code: string, codeVerifier: string, redirectUri: string) {
    const r = await this.req<{ token: string; user: unknown }>('/api/auth/skjold/app/link', {
      method: 'POST', body: { code, code_verifier: codeVerifier, redirect_uri: redirectUri },
    });
    await this.saveSession(this.serverUrl, r.token, N.user(r.user ?? {}));
  }

  /**
   * «Koble til Skjold-konto» på web: serveren gir adressen til Skjold. Callbacken setter en ny Skjold-økt
   * som informasjonskapsel. Derfor glemmer vi tokenet her, så appen bruker den nye økten når siden lastes igjen.
   * Avbryter brukeren, gjelder den gamle informasjonskapselen fortsatt (web-appen fra samme server).
   */
  async skjoldLinkUrl(returnTo = '/innstillinger'): Promise<string> {
    const r = await this.req<{ url: string }>('/api/auth/skjold/link', { method: 'POST', body: { return_to: returnTo } });
    if (this.sameOrigin()) await setSecret(KEY_TOKEN, null);
    return r.url;
  }

  /** Web: økten er satt som informasjonskapsel av serveren (etter /api/auth/skjold/callback). */
  async adoptCookieSession(url: string) {
    const base = normalizeUrl(url);
    const me = await this.req('/api/me', { base });
    await this.saveSession(base, '', N.user(me));
  }

  // ---------- «Godkjenn innlogging» og «Skriv inn kode» (Skjold Cloud via serveren) ----------

  /** Innlogginger på Skjold-kontoen som venter på godkjenning. `trengerNyInnlogging`: logg inn med Skjold på nytt. */
  async godkjenn(): Promise<GodkjennStatus> { return normGodkjenn(await this.req('/api/skjold/godkjenn')); }

  /** Svar på «Er det deg?»: tallet fra den andre skjermen, eller «avvis». */
  async godkjennSvar(rid: string, svar: number | 'avvis'): Promise<'godkjent' | 'avvist'> {
    const r = await this.req<{ status?: string }>(`/api/skjold/godkjenn/${encodeURIComponent(rid)}`, { method: 'POST', body: { svar } });
    return r?.status === 'godkjent' ? 'godkjent' : 'avvist';
  }

  async kobleInfo(kode: string): Promise<KobleInfo> { return normKoble(await this.req('/api/skjold/koble', { query: { kode } }), kode); }

  async koble(kode: string, ja: boolean, fjern?: boolean): Promise<{ status: 'koblet' | 'avvist'; navn: string }> {
    const r = await this.req<{ status?: string; navn?: string }>('/api/skjold/koble', { method: 'POST', body: { kode, svar: ja ? 'ja' : 'nei', ...(fjern === false ? { fjern: false } : {}) } });
    return { status: r?.status === 'koblet' ? 'koblet' : 'avvist', navn: String(r?.navn ?? '') };
  }

  async refreshMe() {
    const demo=this.demo;
    const me = N.user(await this.req('/api/me'));
    if (demo || this.demo) return me;
    this.user = me;
    await setSecret(KEY_USER, JSON.stringify(me));
    this.emit();
    return me;
  }

  // ---------- Bildeadresser ----------

  /**
   * Web: <img> og <video> kan ikke sende Authorization, så tokenet går som ?t= (serveren godtar det), og nøklene til
   * åpne låste mapper som ?mk=. På telefonen går begge i hodene (se `source`).
   */
  private withToken(url: string) {
    if (Platform.OS !== 'web') return url;
    const q: string[] = [];
    if (this.token) q.push(`t=${encodeURIComponent(this.token)}`);
    const mk = unlocked.keys();
    if (mk.length) q.push(`mk=${encodeURIComponent(mk.join(','))}`);
    return q.length ? `${url}${url.includes('?') ? '&' : '?'}${q.join('&')}` : url;
  }

  /** Hodet med nøklene til åpne låste mapper (tomt når ingen er åpne). */
  private get mappeHode(): Record<string, string> {
    const mk = unlocked.keys();
    return mk.length ? { 'X-Mappe-Nokkel': mk.join(',') } : {};
  }

  /** En annen adresse på serveren, med tokenet på web (for <img>). */
  medToken(path: string) {
    return this.withToken(`${this.base}${path}`);
  }

  fileUrl(id: string, kind: 'thumb' | 'preview' | 'original' | 'video') {
    if (this.demo) {
      const motiv = motiver[Number(id.split('-')[1])] ?? motiver[0];
      return Platform.OS==='web'?ExpoAsset.fromModule(motiv).uri:LokaltBilde.resolveAssetSource(motiv)?.uri ?? "";
    }
    return this.withToken(`${this.base}/api/assets/${encodeURIComponent(id)}/${kind}`);
  }

  /** `skjold`: omslaget er Skjold-profilbildet (egen adresse, så hurtigbufferen ikke blander dem). */
  personThumbUrl(id: string, skjold = false) {
    return this.withToken(`${this.base}/api/people/${encodeURIComponent(id)}/thumb${skjold ? '?omslag=skjold' : ''}`);
  }

  /** Kilde til expo-image / expo-video: med Authorization på telefon, informasjonskapsel på web. */
  source(uri: string): { uri: string; headers?: Record<string, string>; cacheKey?: string } {
    if (!this.token || Platform.OS === 'web') return { uri };
    // Samme hurtigbuffer hjemme og ute: nøkkelen er alltid serveradressen + stien (og aldri delt mellom servere).
    const cacheKey = bufferNokkel(uri, this.localBase, this.serverUrl);
    return { uri, headers: { Authorization: `Bearer ${this.token}`, ...this.mappeHode }, ...(cacheKey ? { cacheKey } : {}) };
  }

  /** Samme fil via serveradressen, når den gikk til hjemmenettet (se Thumb.tsx: reserve når bildet ikke lastes). */
  viaServer(uri: string): string | null {
    return Platform.OS === 'web' ? null : tilServerAdresse(uri, this.localBase, this.serverUrl);
  }

  get authHeaders(): Record<string, string> {
    return this.token ? { Authorization: `Bearer ${this.token}`, ...this.mappeHode } : {};
  }

  // ---------- Tidslinje og bilder ----------

  /**
   * `stacks`: like bilder samles bak forsidebildet (Innstillinger → Visning → «Slå sammen like bilder»).
   * `filter` og `sort`: valget over rutenettet («Skjermbilder», «Eldste først»; bibliotekFilterLogikk.ts). Sortert på
   * størrelse eller navn kommer sider («side-1» …) i stedet for måneder, i den rekkefølgen serveren gir.
   */
  async buckets(opts: { favorites?: boolean; archived?: boolean; stacks?: boolean; filter?: string; sort?: string } = {}): Promise<Bucket[]> {
    const r = await this.req('/api/timeline/buckets', { query: { size: 'month', previews: true, tz: tidssone(), is_favorite: opts.favorites || undefined, is_archived: opts.archived || undefined, stacks: opts.stacks || undefined, filter: opts.filter, sort: opts.sort } });
    return N.list(r, 'buckets').map((b) => ({ bucket: String(b.bucket ?? b.timeBucket ?? b.month), count: Number(b.count ?? 0), previews: Array.isArray(b.previews) ? b.previews : undefined, days: gyldigeDager(b.days, Number(b.count ?? 0)) }));
  }

  async bucket(bucket: string, opts: { stacks?: boolean; filter?: string; sort?: string } = {}): Promise<Asset[]> {
    return N.assets(await this.req('/api/timeline/bucket', { query: { bucket, stacks: opts.stacks || undefined, filter: opts.filter, sort: opts.sort } }));
  }

  // ---------- Stabler (like bilder samlet bak ett forsidebilde) ----------

  async stack(id: string): Promise<Stack> { return N.stack(await this.req(`/api/stacks/${encodeURIComponent(id)}`)); }
  /** «Slå sammen»: bildene (og hele stablene de er med i) blir én stabel. */
  async createStack(ids: string[], coverAssetId?: string): Promise<Stack> {
    const r = N.stack(await this.req('/api/stacks', { method: 'POST', body: { ids, ...(coverAssetId ? { cover_asset_id: coverAssetId } : {}) } }));
    this.changed();
    return r;
  }
  async setStackCover(id: string, assetId: string): Promise<Stack> {
    const r = N.stack(await this.req(`/api/stacks/${encodeURIComponent(id)}`, { method: 'PATCH', body: { cover_asset_id: assetId } }));
    this.changed();
    return r;
  }
  /** «Ta ut av stabel». Gir stabelen, eller null hvis den ble løst opp (bare ett bilde igjen). */
  async removeFromStack(id: string, ids: string[]): Promise<Stack | null> {
    const r = await this.req<Record<string, unknown>>(`/api/stacks/${encodeURIComponent(id)}/assets`, { method: 'DELETE', body: { ids } });
    this.changed();
    return r && r.dissolved ? null : N.stack(r);
  }
  async dissolveStack(id: string) { await this.req(`/api/stacks/${encodeURIComponent(id)}`, { method: 'DELETE' }); this.changed(); }
  /** «Behold bare dette»: de andre bildene i stabelen går til papirkurven. */
  async keepOnlyInStack(id: string, assetId: string): Promise<number> {
    const r = await this.req<{ trashed?: number }>(`/api/stacks/${encodeURIComponent(id)}/keep`, { method: 'POST', body: { asset_id: assetId } });
    this.changed();
    return Number(r?.trashed ?? 0);
  }

  async asset(id: string): Promise<AssetDetail> {
    return N.assetDetail(await this.req(`/api/assets/${encodeURIComponent(id)}`));
  }

  async updateAsset(id: string, patch: Partial<{ is_favorite: boolean; is_archived: boolean; description: string | null; taken_at: string; lat: number | null; lon: number | null }>) {
    await this.req(`/api/assets/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch });
  }

  /**
   * Last opp en ny fil (POST /api/assets, multipart). Brukes når et redigert bilde lagres og når et bilde dupliseres.
   * `fil` er en Blob på web og `{uri, name, type}` på telefon. Svaret er id-en og om serveren hadde filen fra før.
   */
  async lastOpp(fil: Blob | { uri: string; name: string; type: string }, navn: string, takenAt?: string): Promise<{ id: string; duplicate: boolean }> {
    const form = new FormData();
    if (typeof Blob !== 'undefined' && fil instanceof Blob) form.append('file', fil, navn);
    else form.append('file', fil as unknown as Blob);
    form.append('device_id', `skjold-bilder-${Platform.OS}`);
    if (takenAt) form.append('taken_at', takenAt);
    const r = (await this.raw('/api/assets', { method: 'POST', body: form as unknown as BodyInit })) as { id?: string; duplicate?: boolean } | null;
    if (!r?.id) throw new ApiError(0, 'Serveren svarte ikke med et bilde.');
    this.changed();
    return { id: String(r.id), duplicate: Boolean(r.duplicate) };
  }

  /** Mange på en gang (PATCH /api/assets {ids, …}); eldre servere får ett kall per bilde. */
  async updateAssets(ids: string[], patch: Partial<{ is_favorite: boolean; is_archived: boolean }>) {
    try {
      await this.req('/api/assets', { method: 'PATCH', body: { ids, ...patch } });
    } catch (e) {
      if (!(e instanceof ApiError) || ![404, 405].includes(e.status)) throw e;
      await Promise.all(ids.map((id) => this.updateAsset(id, patch)));
    }
    this.changed();
  }

  async trashAssets(ids: string[]) {
    try {
      await this.req('/api/assets', { method: 'DELETE', body: { ids } });
    } catch (e) {
      if (!(e instanceof ApiError) || ![404, 405].includes(e.status)) throw e;
      await Promise.all(ids.map((id) => this.req(`/api/assets/${encodeURIComponent(id)}`, { method: 'DELETE' })));
    }
    this.changed();
  }

  async setTags(id: string, names: string[]) {
    await this.req(`/api/assets/${encodeURIComponent(id)}/tags`, { method: 'PUT', body: { names } });
    this.changed();
  }

  async kontrollerBackup(checksums: string[]) {
    return lesKontroll(await this.req('/api/assets/check', { method: 'POST', body: { checksums, verify: true } }));
  }

  async checkChecksums(checksums: string[]): Promise<Set<string>> {
    const r = await this.req('/api/assets/check', { method: 'POST', body: { checksums } });
    // Godtar {existing: [sum | {checksum}]}, [...], {results: [{checksum, exists}]} eller {<sum>: true}.
    const found = new Set<string>();
    const add = (s: unknown) => {
      if (typeof s === 'string') found.add(s.toLowerCase());
      else if (s && typeof s === 'object' && typeof (s as { checksum?: unknown }).checksum === 'string') found.add((s as { checksum: string }).checksum.toLowerCase());
    };
    if (Array.isArray(r)) r.forEach((x) => (typeof x === 'string' ? add(x) : x?.exists && add(x.checksum)));
    else if (r && typeof r === 'object') {
      const o = r as Record<string, unknown>;
      for (const k of ['existing', 'found', 'exists', 'duplicates']) if (Array.isArray(o[k])) (o[k] as unknown[]).forEach(add);
      if (Array.isArray(o.results)) (o.results as { checksum?: string; exists?: boolean }[]).forEach((x) => x.exists && add(x.checksum));
      for (const [k, v] of Object.entries(o)) if (v === true && /^[0-9a-f]{40}$/i.test(k)) add(k);
    }
    return found;
  }

  /**
   * Backup: hvilke av bildene på telefonen har serveren fra før (id på telefonen, eller filnavn og tidspunkt)?
   * Gir null hvis serveren er for gammel til å kunne svare.
   */
  async assetsExist(assets: { id: string; name: string; taken: number }[]): Promise<Set<string> | null> {
    try {
      const r = await this.req<{ existing?: unknown }>('/api/assets/exist', { method: 'POST', body: { assets } });
      return new Set(Array.isArray(r?.existing) ? r.existing.filter((x): x is string => typeof x === 'string') : []);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 404 || e.status === 405)) return null;
      throw e;
    }
  }

  async trash() { return N.assets(await this.req('/api/trash')); }
  async restoreTrash(ids?: string[]) { await this.req('/api/trash/restore', { method: 'POST', body: ids ? { ids } : {} }); this.changed(); }
  async emptyTrash() { await this.req('/api/trash/empty', { method: 'POST', body: {} }); this.changed(); }
  async archive() { return N.assets(await this.req('/api/archive')); }
  async favorites() { return N.assets(await this.req('/api/favorites')); }

  // ---------- Album ----------

  async albums(): Promise<Album[]> { return N.list(await this.req('/api/albums'), 'albums').map(N.album); }
  async album(id: string): Promise<AlbumDetail> { return N.albumDetail(await this.req(`/api/albums/${encodeURIComponent(id)}`)); }
  async createAlbum(name: string, ids: string[] = []): Promise<Album> {
    const a = N.album(await this.req('/api/albums', { method: 'POST', body: { name, asset_ids: ids } }));
    if (ids.length) await this.addToAlbum(a.id, ids).catch(() => undefined);
    this.changed();
    return a;
  }
  async updateAlbum(id: string, patch: { name?: string; description?: string; cover_asset_id?: string }) {
    await this.req(`/api/albums/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch });
    this.changed();
  }
  async deleteAlbum(id: string) { await this.req(`/api/albums/${encodeURIComponent(id)}`, { method: 'DELETE' }); this.changed(); }
  async addToAlbum(id: string, ids: string[]) { await this.req(`/api/albums/${encodeURIComponent(id)}/assets`, { method: 'PUT', body: { ids } }); this.changed(); }
  async removeFromAlbum(id: string, ids: string[]) { await this.req(`/api/albums/${encodeURIComponent(id)}/assets`, { method: 'DELETE', body: { ids } }); this.changed(); }
  // Del med e-post (gjester uten konto): se src/invitasjon.ts og bilder/server/src/gjest.ts.
  async inviter(albumId: string, body: { email: string; role: 'viewer' | 'contributor'; allow_download: boolean; message?: string; dager: number }): Promise<{ invitasjon: Invitasjon; url: string; email: EpostSvar }> {
    const r = await this.req<{ invitasjon: Record<string, unknown>; url: string; email: EpostSvar }>(`/api/albums/${encodeURIComponent(albumId)}/invitasjoner`, { method: 'POST', body });
    return { invitasjon: normInvitasjon(r.invitasjon), url: r.url, email: r.email };
  }
  async invitasjoner(albumId: string): Promise<Invitasjon[]> {
    const r = await this.req<{ invitasjoner?: Record<string, unknown>[] }>(`/api/albums/${encodeURIComponent(albumId)}/invitasjoner`);
    return (r.invitasjoner ?? []).map(normInvitasjon);
  }
  async sendInvitasjonIgjen(id: string, message?: string): Promise<{ url: string; email: EpostSvar }> {
    return this.req(`/api/invitasjoner/${encodeURIComponent(id)}/send`, { method: 'POST', body: message === undefined ? {} : { message } });
  }
  async fjernInvitasjon(id: string) { await this.req(`/api/invitasjoner/${encodeURIComponent(id)}`, { method: 'DELETE' }); }
  async setAlbumMembers(id: string, members: { user_id: string; role: string }[]) { await this.req(`/api/albums/${encodeURIComponent(id)}/members`, { method: 'PUT', body: { members } }); }

  // ---------- Personer ----------

  async people(): Promise<Person[]> { return N.list(await this.req('/api/people'), 'people').map(N.person); }
  async person(id: string): Promise<Person> { return N.person(await this.req(`/api/people/${encodeURIComponent(id)}`)); }
  async personAssets(id: string): Promise<Asset[]> { return N.assets(await this.req(`/api/people/${encodeURIComponent(id)}/assets`)); }
  async updatePerson(id: string, patch: { name?: string; birth_date?: string | null; is_hidden?: boolean }) {
    await this.req(`/api/people/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch });
    this.changed();
  }
  /** Skjold-kontoene som kan kobles til personen: medlemmene i Skjold Cloud og brukerne her. */
  async personCandidates(id: string): Promise<{ cloud: boolean; cloudError?: string | null; candidates: Kandidat[] }> {
    const r = await this.req(`/api/people/${encodeURIComponent(id)}/kandidater`);
    return { cloud: Boolean(r?.cloud), cloudError: r?.cloud_error ?? null, candidates: N.list(r?.candidates ?? r, 'candidates').map(N.kandidat) };
  }
  /** Koble til en konto ({sub} eller {user_id}) og/eller endre valgene (share_photos, use_avatar). */
  async linkPerson(id: string, body: { sub?: string; user_id?: string; share_photos?: boolean; use_avatar?: boolean }): Promise<Person> {
    const p = N.person(await this.req(`/api/people/${encodeURIComponent(id)}/skjold`, { method: 'PUT', body }));
    this.changed();
    return p;
  }
  async unlinkPerson(id: string) { await this.req(`/api/people/${encodeURIComponent(id)}/skjold`, { method: 'DELETE' }); this.changed(); }
  async mergePeople(id: string, ids: string[]) { await this.req(`/api/people/${encodeURIComponent(id)}/merge`, { method: 'POST', body: { ids } }); this.changed(); }
  async moveFace(faceId: string, personId: string | null) { await this.req(`/api/faces/${encodeURIComponent(faceId)}`, { method: 'PATCH', body: { person_id: personId } }); this.changed(); }

  // ---------- Utforsk, søk og kart ----------

  async explore(): Promise<Explore> { return N.explore(await this.req('/api/explore')); }
  /** `filter`: brikkene under søkefeltet («screenshot», «raw» …; bibliotekFilterLogikk.ts). Serveren gjør utvalget. */
  async search(f: SearchFilters, opts: { filter?: string; limit?: number } = {}): Promise<Asset[]> {
    return N.assets(await this.req('/api/search', { query: {
      filter: opts.filter, q: f.q, search_type: f.q && f.searchType && f.searchType !== 'smart' ? f.searchType : undefined, person: f.person, place: f.place,
      from: f.from, to: f.to, type: f.type, tag: f.tag, camera: f.camera, favorite: f.favorite || undefined, archived: f.archived || undefined, limit: opts.limit ?? 500,
    } }));
  }
  async markers(opts: { from?: string; to?: string } = {}): Promise<Marker[]> { return N.markers(await this.req('/api/map/markers', { query: opts })); }
  async placeAssets(city: string): Promise<Asset[]> { return N.assets(await this.req(`/api/places/${encodeURIComponent(city)}/assets`)); }
  /** Bilder med en ting (objekt). Stikkord og eldre servere: via søket. */
  async thingAssets(label: string): Promise<Asset[]> {
    try {
      const list = N.assets(await this.req(`/api/things/${encodeURIComponent(label)}/assets`));
      if (list.length) return list;
    } catch (e) { if (!(e instanceof ApiError) || e.status !== 404) throw e; }
    const byTag = await this.search({ tag: label }).catch(() => [] as Asset[]);
    return byTag.length ? byTag : this.search({ q: label });
  }
  async memories(): Promise<Memory[]> { return N.memories(await this.req('/api/memories')); }
  /** «Høydepunkter fra oktober» og «Den gylne timen». Eldre servere har dem ikke: da ingen. */
  async highlights(): Promise<Memory[]> {
    try { return N.memories(await this.req('/api/memories/highlights')); } catch (e) { if (e instanceof ApiError && e.status === 404) return []; throw e; }
  }
  /** Minnene øverst i tidslinjen: høydepunktene først, så «For n år siden». */
  async allMemories(): Promise<Memory[]> {
    const [h, m] = await Promise.all([this.highlights().catch(() => [] as Memory[]), this.memories()]);
    return [...h, ...m];
  }
  async recent(kind: RecentKind, limit = 200): Promise<Asset[]> { return N.assets(await this.req('/api/recent', { query: { kind, limit } })); }
  async recentSummary(): Promise<Record<RecentKind, Asset[]>> {
    const r = await this.req<Record<string, unknown>>('/api/recent', { query: { limit: 4 } }).catch(() => ({} as Record<string, unknown>));
    return { added: N.assets(r.added ?? []), viewed: N.assets(r.viewed ?? []), edited: N.assets(r.edited ?? []), shared: N.assets(r.shared ?? []) };
  }
  /** Si fra at bildet er sett («Nylig sett»). Feil spiller ingen rolle. */
  markViewed(id: string) { this.req(`/api/assets/${encodeURIComponent(id)}/viewed`, { method: 'POST', body: {} }).catch(() => undefined); }
  async folders(path?: string): Promise<FolderView> {
    const r = await this.req<Record<string, unknown>>('/api/folders', { query: { path } });
    return {
      path: String(r.path ?? ''), parent: r.parent ? String(r.parent) : null, root: String(r.root ?? ''),
      folders: N.list(r.folders).map((f) => ({ name: String(f.name), path: String(f.path), count: Number(f.count ?? 0), cover: f.cover ? String(f.cover) : null })),
      assets: N.assets(r.assets ?? []),
    };
  }

  // ---------- Deling ----------

  async sharedLinks(): Promise<SharedLink[]> { return N.list(await this.req('/api/shared-links'), 'links').map(N.sharedLink); }
  async createSharedLink(input: { album_id?: string; asset_ids?: string[]; password?: string; expires_at?: string | null; allow_download?: boolean }): Promise<SharedLink> {
    return N.sharedLink(await this.req('/api/shared-links', { method: 'POST', body: { allow_download: true, ...input } }));
  }
  // «Del med en person» (src/delPerson.ts, bilder/server/src/routes/delMedPerson.ts).
  async samtaler() {
    try { return await this.req<Samtale[]>('/api/samtaler'); }
    catch (e) { if (e instanceof ApiError && e.status === 404) return null; throw e; }
  }
  samtale(id: string, before?: string) {
    return this.req<{ navn: string; meldinger: Melding[] }>('/api/samtaler/' + encodeURIComponent(id), { query: { before } });
  }
  lest(id: string, nr: string) {
    return this.req('/api/samtaler/' + encodeURIComponent(id) + '/lest', { method: 'POST', body: { nr } });
  }
  sendMelding(id: string, tekst: string, bilder: string[] = []) {
    return this.req('/api/samtaler/' + encodeURIComponent(id), { method: 'POST', body: { tekst, bilder } });
  }
  async lagreMelding(nr: string) {
    await this.req('/api/meldinger/' + encodeURIComponent(nr) + '/lagre', { method: 'POST', body: {} });
    this.changed();
  }
  async trekkTilbake(nr: string) {
    await this.req('/api/meldinger/' + encodeURIComponent(nr), { method: 'DELETE' });
    this.changed();
  }
  async delingForslag(): Promise<{ forslag: Forslag[]; epost: EpostOppsett }> {
    const r = await this.req<{ brukere?: Record<string, unknown>[]; tidligere?: Record<string, unknown>[]; epost?: EpostOppsett }>('/api/deling/forslag');
    return { forslag: slaSammen(r.brukere ?? [], r.tidligere ?? []), epost: r.epost ?? null };
  }
  async delMedPerson(body: { email: string; asset_ids?: string[]; album_id?: string; rolle?: Rolle; melding?: string; expires_at?: string | null; password?: string; allow_download?: boolean }): Promise<DelSvar> {
    const r = await this.req<DelSvar>('/api/deling/person', { method: 'POST', body });
    if (r.type === 'bruker') this.changed();
    return r;
  }
  async deleteSharedLink(id: string) { await this.req(`/api/shared-links/${encodeURIComponent(id)}`, { method: 'DELETE' }); }

  // ---------- Minner og deling (skjermsparer, automatisk deling, fotobok) ----------

  async skjermsparere(): Promise<Skjermsparer[]> { return N.list(await this.req('/api/skjermsparere'), 'items').map(normSkjermsparer); }
  async lagSkjermsparer(input: { name: string }): Promise<Skjermsparer> {
    return normSkjermsparer(await this.req('/api/skjermsparere', { method: 'POST', body: input }));
  }
  async endreSkjermsparer(id: string, patch: Partial<{ name: string; album_ids: string[]; person_ids: string[]; skjul_private: boolean; intervall_s: number }>): Promise<Skjermsparer> {
    return normSkjermsparer(await this.req(`/api/skjermsparere/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch }));
  }
  async nySkjermsparerNokkel(id: string): Promise<Skjermsparer> {
    return normSkjermsparer(await this.req(`/api/skjermsparere/${encodeURIComponent(id)}/nokkel`, { method: 'POST', body: {} }));
  }
  async slettSkjermsparer(id: string) { await this.req(`/api/skjermsparere/${encodeURIComponent(id)}`, { method: 'DELETE' }); }
  async skjermsparerBilder(id: string): Promise<SkjermsparerBilde[]> {
    const d = new Date();
    const dato = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return normSkjermsparerBilder(await this.req(`/api/skjermsparere/${encodeURIComponent(id)}/bilder`, { query: { dato } }));
  }
  /** Privat album: vises aldri på skjermspareren. */
  async settAlbumPrivat(id: string, privat: boolean) { await this.req(`/api/albums/${encodeURIComponent(id)}`, { method: 'PATCH', body: { is_private: privat } }); this.changed(); }

  /** Brukerne på serveren (ikke deg selv), for å velge hvem noe deles med. */
  async brukere(): Promise<User[]> {
    return N.list(await this.req('/api/users'), 'users').map(N.user).filter((u) => u.id !== this.user?.id);
  }
  async delingsregler(): Promise<Delingsregel[]> { return N.list(await this.req('/api/delingsregler'), 'items').map(normRegel); }
  async lagDelingsregel(input: { person_ids: string[]; krav: 'noen' | 'alle'; album_id?: string; album_navn?: string; mottakere?: string[]; ta_med_eldre?: boolean }): Promise<Delingsregel> {
    const r = normRegel(await this.req('/api/delingsregler', { method: 'POST', body: input }));
    this.changed();
    return r;
  }
  async endreDelingsregel(id: string, patch: Partial<{ pauset: boolean; name: string; person_ids: string[]; krav: 'noen' | 'alle'; mottakere: string[] }>): Promise<Delingsregel> {
    const r = normRegel(await this.req(`/api/delingsregler/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch }));
    this.changed();
    return r;
  }
  async angreDelingsregel(id: string): Promise<number> {
    const r = await this.req<{ fjernet?: number }>(`/api/delingsregler/${encodeURIComponent(id)}/angre`, { method: 'POST', body: {} });
    this.changed();
    return Number(r?.fjernet) || 0;
  }
  async slettDelingsregel(id: string, angre: boolean) {
    await this.req(`/api/delingsregler/${encodeURIComponent(id)}`, { method: 'DELETE', query: { angre: angre ? 'true' : undefined } });
    this.changed();
  }

  /** Adressen til fotoboka (PDF). På web med token, så en vanlig lenke laster den ned. */
  fotobokUrl(v: FotobokValg): string {
    const qs = Object.entries(fotobokQuery(v)).map(([k, x]) => `${encodeURIComponent(k)}=${encodeURIComponent(x)}`).join('&');
    return this.withToken(`${this.base}/api/fotobok.pdf?${qs}`);
  }
  shareUrl(l: SharedLink) { return l.url ?? `${this.serverUrl}/s/${l.key}`; }

  // ---------- Admin ----------

  async users(): Promise<User[]> { return N.list(await this.req('/api/admin/users'), 'users').map(N.user); }
  async updateUser(id: string, patch: { role?: string; name?: string }) { await this.req('/api/admin/users', { method: 'PATCH', body: { id, ...patch } }); }
  async libraries(): Promise<Library[]> { return N.list(await this.req('/api/admin/libraries'), 'libraries').map(N.library); }
  async addLibrary(input: { path: string; exclude?: string[]; scan_cron?: string }) { return N.library(await this.req('/api/admin/libraries', { method: 'POST', body: input })); }
  async deleteLibrary(id: string) { await this.req(`/api/admin/libraries/${encodeURIComponent(id)}`, { method: 'DELETE' }); }
  async scanLibrary(id: string) { await this.req(`/api/admin/libraries/${encodeURIComponent(id)}/scan`, { method: 'POST', body: {} }); }
  async jobs(): Promise<JobQueue[]> { return N.jobs(await this.req('/api/admin/jobs')); }
  async runJob(type: string, run: 'missing' | 'all') { await this.req(`/api/admin/jobs/${encodeURIComponent(type)}`, { method: 'POST', body: { run } }); }
  async immichTest(url: string, apiKey: string): Promise<{ ok: boolean; assets?: number; albums?: number; people?: number; version?: string; message?: string }> {
    const r = await this.req('/api/admin/immich', { method: 'POST', body: { url, api_key: apiKey } });
    return { ok: r?.ok !== false, assets: r?.assets ?? r?.counts?.assets, albums: r?.albums ?? r?.counts?.albums, people: r?.people ?? r?.counts?.people, version: r?.version, message: r?.message };
  }
  async immichImport(url: string, apiKey: string, opts: ImmichOptions) {
    await this.req('/api/admin/immich/import', { method: 'POST', body: { url, api_key: apiKey, ...opts } });
  }
  async immichProgress(): Promise<ImmichProgress> { return N.immichProgress(await this.req('/api/admin/immich/import')); }
  async cloudPairStart(): Promise<CloudPair> { return N.cloudPair(await this.req('/api/admin/cloud/pair', { method: 'POST', body: {} })); }
  async cloudPairStatus(): Promise<CloudPair> { return N.cloudPair(await this.req('/api/admin/cloud/pair')); }
  /** Lagre koblingsnøkkelen. Serveren kobler seg til med en gang hvis den ikke er koblet. */
  async cloudSetKey(key: string): Promise<CloudPair> { return N.cloudPair(await this.req('/api/admin/cloud/key', { method: 'PUT', body: { key } })); }
  async cloudDisconnect(): Promise<CloudPair> { return N.cloudPair(await this.req('/api/admin/cloud', { method: 'DELETE' })); }
}

export const api = new Api();
