import { nyDemo } from '../../../drive/app/src/core/demo';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { DriveClient, normalizeUrl, type Me } from './drive';
import { getSecret, setSecret } from './storage';
import { VARIANT } from './variant';

export { ApiError, normalizeUrl } from './drive';

// Innloggingen mot Skjold Drive. Appen snakker bare med Drive (filer og engangslenker), aldri med motoren.
// Som src/api.ts i Drive-appen, men med egne nøkler, så appene kan være logget inn på hver sin server.

const KEY_URL = 'kontor.server';
const KEY_TOKEN = 'kontor.token';
const KEY_USER = 'kontor.user';

type Listener = () => void;

function deviceName(): string {
  const d = (Constants as unknown as { deviceName?: string }).deviceName;
  const sted = d || (Platform.OS === 'ios' ? 'iPhone/iPad' : Platform.OS === 'android' ? 'Android' : 'nettleser');
  return `${VARIANT.navn} på ${sted}`;
}

class Api {
  client = new DriveClient({ deviceName: deviceName(), credentials: Platform.OS === 'web' ? 'include' : undefined, onUnauthorized: () => this.utløp() });
  user: Me | null = null;
  ready = false;
  /**
   * Økten er utløpt (serveren svarte 401). I det brede oppsettet (iPad) blir du værende, og et banner nederst ber deg
   * logge på igjen. På telefonen logges du ut med en gang, som før (Skall setter `beholdVedUtløp`).
   */
  utløpt = false;
  beholdVedUtløp = false;
  /** Øker når noe endres (ny fil, opplasting), så listene henter på nytt. */
  version = 0;
  private listeners = new Set<Listener>();

  get serverUrl() { return this.client.base; }
  get loggedIn() { return !!this.demo || Boolean(this.client.base && this.client.token); }

  subscribe(fn: Listener) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  private emit() { this.listeners.forEach((l) => l()); }
  changed() { this.version += 1; this.emit(); }

  async load() {
    this.client.base = (await getSecret(KEY_URL)) ?? '';
    this.client.token = (await getSecret(KEY_TOKEN)) ?? '';
    try { const u = await getSecret(KEY_USER); this.user = u ? (JSON.parse(u) as Me) : null; } catch { this.user = null; }
    this.ready = true;
    this.emit();
    if (this.loggedIn) this.client.me().then((me) => { this.user = me; void setSecret(KEY_USER, JSON.stringify(me)); this.emit(); }).catch(() => undefined);
  }

  utløp() {
    if (!this.loggedIn || this.utløpt) return;
    if (!this.beholdVedUtløp) { void this.logout(); return; }
    this.utløpt = true;
    this.emit();
  }

  async saveSession(url: string, token: string, user: Me | null) {
    this.utløpt = false;
    this.client.base = normalizeUrl(url);
    this.client.token = token;
    this.user = user;
    await setSecret(KEY_URL, this.client.base);
    await setSecret(KEY_TOKEN, token || null);
    await setSecret(KEY_USER, user ? JSON.stringify(user) : null);
    this.emit();
  }

  async useSkjoldDevice(url: string, token: string, profile: unknown) {
    if (!url.startsWith("https://") || !/^skm_[a-f0-9]{64}$/.test(token) || !profile || typeof profile !== "object") throw Error("Ugyldig enhetsøkt");
    await this.saveSession(url, token, profile as Me);
  }

  async login(url: string, login: string, password: string) {
    const r = await this.client.login(url, login, password);
    await this.saveSession(url, r.token, r.user);
  }

  demo?: Map<string,{rader:string[];sider:string[];tekst:string}>;
  private original?: DriveClient;
  startDemo() {
    if (!this.ready || this.loggedIn) return;
    const {user,lokal}=nyDemo(true);
    this.original=this.client;
    this.demo=new Map();
    this.client=new DriveClient({fetch:lokal});
    this.client.base='https://demo.invalid';
    this.user=user;
    this.changed();
  }

  async logout() {
    if (this.original) {
      this.client=this.original;
      this.original=undefined;
      this.demo=undefined;
      this.user=null;
      this.changed();
      return;
    }
    try { if (this.loggedIn) await this.client.logout(); } catch { /* uansett */ }
    this.client.token = '';
    this.user = null;
    this.utløpt = false;
    await setSecret(KEY_TOKEN, null);
    await setSecret(KEY_USER, null);
    this.emit();
  }
}

export const api = new Api();
