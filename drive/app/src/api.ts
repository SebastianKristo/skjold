import { nyDemo } from './core/demo';
import { AppState, Platform } from 'react-native';
import Constants from 'expo-constants';
import { DriveClient, normalizeUrl, type Ref } from './core/client';
import type { Me } from './core/types';
import { getSecret, setSecret } from './storage';

export { ApiError, normalizeUrl, trengerTofaktor } from './core/client';

// Innloggingen og klienten for hele appen. Holder serveradressen, tokenet og brukeren,
// og sier fra til skjermene når noe endres (api.changed()).

const KEY_URL = 'drive.server';
const KEY_TOKEN = 'drive.token';
const KEY_USER = 'drive.user';
// To adresser til samme server: lokal (hjemme) og ekstern (ute). Appen bruker den lokale når den svarer.
const KEY_LOCAL = 'drive.server.lokal';
const KEY_EXTERNAL = 'drive.server.ekstern';
const COOKIE = 'skjold_drive';

type Listener = () => void;

function deviceName(): string {
  const d = (Constants as unknown as { deviceName?: string }).deviceName;
  if (d) return d;
  return Platform.OS === 'ios' ? 'iPhone/iPad' : Platform.OS === 'android' ? 'Android' : 'Nettleser';
}

class Api {
  client = new DriveClient({ deviceName: deviceName(), credentials: Platform.OS === 'web' ? 'include' : undefined, onUnauthorized: () => void this.logout() });
  user: Me | null = null;
  ready = false;
  /** Web etter «Logg inn med Skjold»: økten ligger i en informasjonskapsel, ikke i et token. */
  cookieSession = false;
  /** Øker når innholdet endres, så listene henter på nytt. */
  version = 0;
  private listeners = new Set<Listener>();

  get serverUrl() { return this.client.base; }
  get token() { return this.client.token; }
  get loggedIn() { return this.demo || Boolean(this.client.base && (this.client.token || this.cookieSession)); }
  get isAdmin() { return this.user?.role === 'admin'; }

  subscribe(fn: Listener) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  private emit() { this.listeners.forEach((l) => l()); }
  changed() { this.version += 1; this.emit(); }

  /** Web-appen som serveren selv leverer, bruker samme adresse som siden. */
  defaultUrl(): string {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin?.startsWith('http')) return window.location.origin;
    return '';
  }

  private sameOrigin(url = this.client.base) {
    return Platform.OS === 'web' && typeof window !== 'undefined' && url === window.location.origin;
  }

  private setCookie(token: string | null) {
    if (typeof document === 'undefined') return;
    // <img> og <video> i nettleseren kan ikke sende Authorization, så de bruker informasjonskapselen (kontrakten godtar den).
    document.cookie = token
      ? `${COOKIE}=${encodeURIComponent(token)}; path=/; SameSite=Lax${window.location.protocol === 'https:' ? '; Secure' : ''}`
      : `${COOKIE}=; path=/; max-age=0`;
  }

  /** Adressen hjemme (f.eks. http://192.168.1.20:8484), eller ''. */
  localUrl = '';
  /** Adressen ute (f.eks. https://drive.eksempel.no), eller ''. */
  externalUrl = '';
  private watching = false;

  /** Svarer Skjold Drive på adressen? Rask sjekk (oppsettet, søket på hjemmenettet og valget hjemme/ute). */
  async probe(url: string, ms = 1500): Promise<{ url: string; versjon?: string } | null> {
    const u = normalizeUrl(url);
    if (!u) return null;
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    try {
      const res = await fetch(`${u}/api/system/info`, { signal: ctl.signal, headers: { Accept: 'application/json' } });
      if (!res.ok) return null;
      const j = (await res.json().catch(() => null)) as { name?: string; version?: string } | null;
      return j && /drive/i.test(j.name ?? '') ? { url: u, versjon: j.version } : null;
    } catch {
      return null;
    } finally {
      clearTimeout(t);
    }
  }

  /** Lagre den lokale og den eksterne adressen (oppsettet). */
  async setAddresses(local: string, external: string) {
    if (this.demo) return;
    this.localUrl = local.trim() ? normalizeUrl(local) : '';
    this.externalUrl = external.trim() ? normalizeUrl(external) : '';
    await setSecret(KEY_LOCAL, this.localUrl || null);
    await setSecret(KEY_EXTERNAL, this.externalUrl || null);
  }

  /** Hjemme eller ute: bruk den lokale adressen når den svarer, ellers den eksterne. */
  async pickAddress() {
    if (this.demo) return;
    if (Platform.OS === 'web' || !this.localUrl || !this.loggedIn) return;
    const home = await this.probe(this.localUrl, 1500);
    const next = home ? home.url : this.externalUrl || this.client.base;
    if (next && next !== this.client.base) {
      this.client.base = next;
      await setSecret(KEY_URL, next);
      this.changed();
    }
  }

  async load() {
    this.client.base = (await getSecret(KEY_URL)) ?? this.defaultUrl();
    this.localUrl = (await getSecret(KEY_LOCAL)) ?? '';
    this.externalUrl = (await getSecret(KEY_EXTERNAL)) ?? '';
    this.client.token = (await getSecret(KEY_TOKEN)) ?? '';
    try { const u = await getSecret(KEY_USER); this.user = u ? (JSON.parse(u) as Me) : null; } catch { this.user = null; }
    if (this.client.token && this.sameOrigin()) this.setCookie(this.client.token);
    if (!this.client.token && this.client.base && Platform.OS === 'web') {
      try { this.user = await this.client.me(); this.cookieSession = true; } catch { /* ikke logget inn */ }
    }
    this.ready = true;
    this.emit();
    if (this.loggedIn) this.refreshMe().catch(() => undefined);
    // Velg adresse nå og hver gang appen kommer frem igjen (du kan ha gått hjemmefra siden sist).
    this.pickAddress().catch(() => undefined);
    if (Platform.OS !== 'web' && !this.watching) {
      this.watching = true;
      AppState.addEventListener('change', (st) => { if (st === 'active') this.pickAddress().catch(() => undefined); });
    }
  }

  async saveSession(url: string, token: string, user: Me | null) {
    if (Platform.OS !== 'web' && this.client.token !== token) await (await import('./widgets')).clearWidgets();
    this.client.base = normalizeUrl(url);
    this.client.token = token;
    this.user = user;
    this.cookieSession = !token;
    await setSecret(KEY_URL, this.client.base);
    await setSecret(KEY_TOKEN, token || null);
    await setSecret(KEY_USER, user ? JSON.stringify(user) : null);
    if (token && this.sameOrigin()) this.setCookie(token);
    this.emit();
  }

  async login(url: string, login: string, password: string, code?: string) {
    const r = await this.client.login(url, login, password, code);
    await this.saveSession(url, r.token, r.user);
  }

  async setup(url: string, input: { username: string; email: string; password: string }) {
    const r = await this.client.setup(url, input);
    if (r) await this.saveSession(url, r.token, r.user);
    else await this.login(url, input.username, input.password);
  }

  private vanlig?: DriveClient;
  get demo() { return !!this.vanlig; }
  startDemo() {
    if (!this.ready || this.loggedIn) return;
    const {user,lokal} = nyDemo();
    this.vanlig = this.client;
    this.client = new DriveClient({fetch:lokal});
    this.client.base = 'https://demo.invalid';
    this.user = user;
    this.changed();
  }

  async logout() {
    if (Platform.OS !== 'web') await (await import('./widgets')).clearWidgets();
    if (this.vanlig) {
      this.client = this.vanlig;
      this.vanlig = undefined;
      this.user = null;
      this.changed();
      return;
    }
    try { if (this.loggedIn) await this.client.logout(); } catch { /* uansett */ }
    this.setCookie(null);
    this.client.token = '';
    this.user = null;
    this.cookieSession = false;
    await setSecret(KEY_TOKEN, null);
    await setSecret(KEY_USER, null);
    this.emit();
  }

  async refreshMe() {
    const me = await this.client.me();
    if (this.demo || me.id === 'demo' && !this.loggedIn) return me;
    this.user = me;
    await setSecret(KEY_USER, JSON.stringify(me));
    this.emit();
    return me;
  }

  /** Kilde til expo-image / expo-video / expo-audio: med Authorization på telefon, informasjonskapsel på web. */
  source(uri: string): { uri: string; headers?: Record<string, string> } {
    return this.client.token && Platform.OS !== 'web' ? { uri, headers: this.client.authHeaders } : { uri };
  }

  thumb(ref: Ref, size: 256 | 1024 = 256, v?: string) { return this.source(this.client.thumbUrl(ref, size, v)); }
  inline(ref: Ref) { return this.source(this.client.downloadUrl(ref, true)); }
}

export const api = new Api();
/** Kortform: api.c.list(...) */
export const drive = () => api.client;
