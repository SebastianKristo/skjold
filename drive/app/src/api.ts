import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { DriveClient, normalizeUrl, type Ref } from './core/client';
import type { Me } from './core/types';
import { getSecret, setSecret } from './storage';

export { ApiError, normalizeUrl } from './core/client';

// Innloggingen og klienten for hele appen. Holder serveradressen, tokenet og brukeren,
// og sier fra til skjermene når noe endres (api.changed()).

const KEY_URL = 'drive.server';
const KEY_TOKEN = 'drive.token';
const KEY_USER = 'drive.user';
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
  get loggedIn() { return Boolean(this.client.base && (this.client.token || this.cookieSession)); }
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

  async load() {
    this.client.base = (await getSecret(KEY_URL)) ?? this.defaultUrl();
    this.client.token = (await getSecret(KEY_TOKEN)) ?? '';
    try { const u = await getSecret(KEY_USER); this.user = u ? (JSON.parse(u) as Me) : null; } catch { this.user = null; }
    if (this.client.token && this.sameOrigin()) this.setCookie(this.client.token);
    if (!this.client.token && this.client.base && Platform.OS === 'web') {
      try { this.user = await this.client.me(); this.cookieSession = true; } catch { /* ikke logget inn */ }
    }
    this.ready = true;
    this.emit();
    if (this.loggedIn) this.refreshMe().catch(() => undefined);
  }

  async saveSession(url: string, token: string, user: Me | null) {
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

  async login(url: string, login: string, password: string) {
    const r = await this.client.login(url, login, password);
    await this.saveSession(url, r.token, r.user);
  }

  async setup(url: string, input: { username: string; email: string; password: string }) {
    const r = await this.client.setup(url, input);
    if (r) await this.saveSession(url, r.token, r.user);
    else await this.login(url, input.username, input.password);
  }

  async logout() {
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
    this.user = me;
    await setSecret(KEY_USER, JSON.stringify(me));
    this.emit();
    return me;
  }

  /** Kilde til expo-image / expo-video / expo-audio: med Authorization på telefon, informasjonskapsel på web. */
  source(uri: string): { uri: string; headers?: Record<string, string> } {
    return this.client.token && Platform.OS !== 'web' ? { uri, headers: this.client.authHeaders } : { uri };
  }

  thumb(ref: Ref, size: 256 | 1024 = 256) { return this.source(this.client.thumbUrl(ref, size)); }
  inline(ref: Ref) { return this.source(this.client.downloadUrl(ref, true)); }
}

export const api = new Api();
/** Kortform: api.c.list(...) */
export const drive = () => api.client;
