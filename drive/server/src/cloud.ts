import { spawn as nodeSpawn } from 'node:child_process';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import type { Ctx } from './context.js';
import { suggestUsername, type UserRow } from './auth.js';
import { absolutePicture } from './oidc.js';
import { CloudStatus, oidcAdresser, type StatusLager } from './cloudStatus.js';

/**
 * Kobling til Skjold Cloud. To måter:
 *
 * 1. Med nøkkel (automatisk): eieren lager en koblingsnøkkel i Skjold Cloud og setter den som SKJOLD_CLOUD_KEY,
 *    eller limer den inn under Innstillinger → Skjold Cloud. Serveren kobler seg da til selv (POST /api/cloud/pair/auto).
 * 2. Med kode (se «Koble en server med kode» i skjold/sky/README.md): serveren ber om en kode, og administratoren
 *    godkjenner den på /koble.
 *
 * Begge gir samme svar: serverens nøkkel, en OIDC-klient for «Logg inn med Skjold», kontoen og eventuelt en tunnel
 * (Skjold-adressen). Etterpå synkes brukerne fra members-API-et, og tunnelen kjøres med cloudflared.
 *
 * Hemmelighetene (server_secret, client_secret, tunnel_token) ligger bare i databasen. De sendes aldri til appen
 * og skrives aldri til loggen.
 */
export const CLOUD_KIND = 'skjold-drive';

/** Nøkler i settings-tabellen. */
const K = {
  cloud: 'cloud',
  instanceId: 'cloud_instance_id',
  key: 'cloud_key',
  badKey: 'cloud_bad_key',
  offKey: 'cloud_off_key',
  webBases: 'cloud_web_bases',
} as const;

export interface CloudRemote {
  enabled: boolean;
  hostname?: string;
  url?: string;
  tunnel_id?: string;
  tunnel_token?: string;
  error?: string;
}

export interface CloudSetting {
  url: string;
  server_id: string;
  server_secret: string;
  oidc: { issuer: string; client_id: string; client_secret?: string } | null;
  account?: { sub: string; email?: string; name?: string; picture?: string };
  paired_at: string;
  last_sync_at?: string;
  remote?: CloudRemote;
  /** true når koblingen skjedde med nøkkelen (ikke med kode). */
  auto?: boolean;
}

export interface PairState {
  state: 'none' | 'pending' | 'paired' | 'expired' | 'denied' | 'error';
  user_code?: string;
  verification_uri?: string;
  verification_uri_complete?: string;
  expires_at?: string;
  error?: string;
}

/** Tilstanden for kobling med nøkkel. */
export type AutoState = 'off' | 'pairing' | 'waiting' | 'paired' | 'invalid_key' | 'error';
export type TunnelState = 'off' | 'running' | 'restarting' | 'missing';

export interface Member {
  sub: string;
  name?: string;
  email?: string;
  picture?: string;
  role: 'owner' | 'admin' | 'member';
  /**
   * Lagringsgrensen eieren har satt i Skjold Cloud: tall = grense i byte, null = ingen grense.
   * Mangler feltet, styres ikke grensen fra Cloud, og en grense satt av admin her blir stående.
   */
  quota_bytes?: number | null;
  /** Barneprofil i Skjold-familien: blir aldri administrator her. */
  barn?: boolean;
}

/** Hvor ofte medlemmer og lagringsgrenser hentes fra Skjold Cloud. */
export const SYNC_MS = 5 * 60_000;

/**
 * Lagringsgrensen et medlem skal ha her: tall (byte), null (ingen grense) eller undefined (ikke styrt fra Cloud,
 * ikke rør grensen). Eieren får aldri grense. En ugyldig verdi behandles som at feltet mangler.
 */
export function cloudQuota(m: Member): number | null | undefined {
  if (!('quota_bytes' in m)) return undefined;
  if (m.role === 'owner') return null;
  const q = m.quota_bytes;
  if (q === null) return null;
  return typeof q === 'number' && Number.isFinite(q) && q > 0 ? Math.floor(q) : undefined;
}

/** Det vi trenger av en barneprosess (byttes ut i tester). */
export interface ChildLike {
  on(event: 'exit', fn: (code: number | null) => void): unknown;
  on(event: 'error', fn: (err: Error & { code?: string }) => void): unknown;
  kill(signal?: NodeJS.Signals): unknown;
}
export type SpawnLike = (cmd: string, args: string[], opts: { env: NodeJS.ProcessEnv }) => ChildLike;
/** Kjør fn om ms millisekunder. Gir tilbake en funksjon som avbryter. */
export type Schedule = (fn: () => void, ms: number) => () => void;

export interface CloudOptions {
  spawn?: SpawnLike;
  schedule?: Schedule;
  /** Miljøet cloudflared får (standard process.env). */
  env?: NodeJS.ProcessEnv;
  /** Adressene på hjemmenettet. Standard: SKJOLD_LOCAL_URL, ellers første IPv4-adresse på maskinen. */
  localUrls?: string[];
  /** Hvor ofte hjerteslaget sendes (standard 2 min). */
  pulsMs?: number;
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
export const newInstanceId = () => Array.from({ length: 32 }, () => ALNUM[randomInt(ALNUM.length)]).join('');

/** Ventetid før nytt forsøk på kobling: 30 s, 1 min, 2 min … høyst 30 min. */
export const pairDelay = (attempt: number) => Math.min(30_000 * 2 ** attempt, 30 * 60_000);
/** Ventetid før tunnelen startes igjen: 1, 2, 4 … høyst 60 s. */
export const tunnelDelay = (attempt: number) => Math.min(1000 * 2 ** attempt, 60_000);

const trimSlash = (s: string) => s.replace(/\/+$/, '');

/**
 * Adresser på hjemmenettet som kan meldes til Skjold Cloud av seg selv: localhost, private IP-er, Tailscale (100.64/10),
 * .local/.lan/.home.arpa/.internal og navn uten punktum. En offentlig adresse fra Host-feltet meldes aldri automatisk:
 * da kunne hvem som helst som når serveren direkte, fått Skjold Cloud til å sende innloggingskoden til sin egen side.
 */
export function lokalAdresse(base: string): boolean {
  let h: string;
  try {
    h = new URL(base).hostname.toLowerCase().replace(/^\[|\]$/g, '');
  } catch {
    return false;
  }
  if (!h) return false;
  return h === 'localhost' || h === '::1' || /^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h)
    || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h) || /^f[cd][0-9a-f]{2}:/.test(h) || /\.(local|lan|home\.arpa|internal)$/.test(h) || !h.includes('.');
}

function lanUrls(port: number): string[] {
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) return [`http://${a.address}:${port}`];
  }
  return [];
}

const defaultSchedule: Schedule = (fn, ms) => {
  const t = setTimeout(fn, ms);
  t.unref?.();
  return () => clearTimeout(t);
};

export class Cloud {
  private pair: (PairState & { device_code?: string; interval?: number }) | null = null;
  private timer: NodeJS.Timeout | null = null;
  private syncTimer: NodeJS.Timeout | null = null;
  /** Koblingen fra databasen, holdt i minnet så lenker kan lages uten å spørre databasen. */
  private setting: CloudSetting | null = null;
  // Kobling med nøkkel.
  private autoState: AutoState = 'off';
  private message: string | null = null;
  private attempt = 0;
  private nextRetryAt: number | null = null;
  private cancelRetry: (() => void) | null = null;
  private busy: Promise<void> | null = null;
  private stopped = false;
  // Tunnelen.
  private child: ChildLike | null = null;
  private tunnelState: TunnelState = 'off';
  private tunnelAttempt = 0;
  private cancelTunnel: (() => void) | null = null;
  private tunnelToken: string | null = null;
  private readonly spawn: SpawnLike;
  private readonly schedule: Schedule;
  /** Hjerteslag, helse, kommandoer og varsler (cloudStatus.ts). */
  readonly puls: CloudStatus;

  constructor(private ctx: Ctx, private version: string, private opts: CloudOptions = {}) {
    this.spawn = opts.spawn ?? ((cmd, args, o) => nodeSpawn(cmd, args, { env: o.env, stdio: ['ignore', 'ignore', 'inherit'] }));
    this.schedule = opts.schedule ?? defaultSchedule;
    const lager: StatusLager = { hent: (k) => ctx.db.getSetting(k), lagre: (k, v) => ctx.db.setSetting(k, v) };
    this.puls = new CloudStatus({
      kobling: () => this.setting,
      felt: () => this.serverInfo(),
      disker: () => [
        { navn: 'filer', sti: ctx.config.filesDir },
        { navn: 'data', sti: ctx.config.dataDir },
      ],
      // Drive kan ikke oppdatere seg selv (Docker-bildet hentes på serveren). Kommandoer meldes som «feil».
      oppdatering: () => ({ kan_oppdatere: false, kan_rulle_tilbake: false }),
      lager,
      fetch: (...a) => ctx.fetch(...a),
      log: ctx.log,
      tjeneste: 'Skjold Drive',
      diskLenke: () => this.lenke('/'),
      intervallMs: opts.pulsMs,
    });
  }

  /** En lenke til en side i Drive (for varsler), eller undefined når Drive ikke har en kjent adresse. */
  lenke(sti: string): string | undefined {
    const b = this.baseUrl();
    return b ? `${trimSlash(b)}${sti}` : undefined;
  }

  private get cloudUrl() {
    return this.ctx.config.cloudUrl;
  }

  // ---------- adresser ----------
  /** Skjold-adressen (remote.url), hvis tunnelen er satt opp. */
  remoteUrl(): string | undefined {
    const r = this.setting?.remote;
    return r?.enabled && r.url ? trimSlash(r.url) : undefined;
  }

  /** Adressen i delte lenker: PUBLIC_URL, ellers Skjold-adressen. Uten begge brukes adressen i forespørselen. */
  publicUrl(): string | undefined {
    return this.ctx.config.publicUrl ?? this.remoteUrl();
  }

  private localUrls(): string[] {
    if (this.opts.localUrls) return this.opts.localUrls;
    if (this.ctx.config.localUrl) return [this.ctx.config.localUrl];
    return lanUrls(this.ctx.config.port);
  }

  /** Adressen «Logg inn med Skjold» sender brukeren tilbake til: offentlig adresse, Skjold-adressen eller hjemmenettet. */
  private baseUrl(): string | undefined {
    return this.publicUrl() ?? this.localUrls()[0];
  }

  private redirectUris(): string[] {
    const base = this.baseUrl();
    const out = base ? [`${trimSlash(base)}/api/auth/skjold/callback`] : [];
    // App-adressene kommer rett etter hovedadressen. Eldre Skjold Cloud tok bare vare på de 10 første, og da ble de
    // siste appene (Skjold Presentasjon) kuttet når det var flere adresser fra hjemmenettet.
    out.push(...this.ctx.config.oidc.appRedirectUris);
    // Adressene brukerne faktisk åpner Drive på (f.eks. http://192.168.1.20:8484), så «Logg inn med Skjold» virker der også.
    // De nyeste først, siden de er mest i bruk.
    for (const b of [...(this.ctx.db.getSetting<string[]>(K.webBases) ?? [])].reverse()) out.push(`${trimSlash(b)}/api/auth/skjold/callback`);
    return [...new Set(out)];
  }

  /**
   * Tilbakeadressen for «Logg inn med Skjold» fra nettleseren. Er adressen brukeren åpnet Drive på, ikke kjent i Skjold
   * Cloud ennå, legges den til (høyst 10) og Skjold Cloud oppdateres før innloggingen starter. Bare adresser på
   * hjemmenettet legges til (`lokalAdresse`). Ellers brukes Skjold-adressen, så innloggingen virker uansett.
   */
  async webRedirect(base: string): Promise<string> {
    const cb = `${trimSlash(base)}/api/auth/skjold/callback`;
    if (!this.setting || this.redirectUris().includes(cb)) return cb;
    let ok = false;
    if (/^https?:\/\/[^/?#\s]+$/i.test(trimSlash(base)) && lokalAdresse(trimSlash(base))) {
      const liste = [...new Set([...(this.ctx.db.getSetting<string[]>(K.webBases) ?? []), trimSlash(base)])].slice(-10);
      this.ctx.db.setSetting(K.webBases, liste);
      ok = await this.updateServer();
    }
    const pub = this.publicUrl();
    return ok || !pub ? cb : `${trimSlash(pub)}/api/auth/skjold/callback`;
  }

  private serverInfo(name = 'Skjold Drive') {
    return {
      kind: CLOUD_KIND,
      name,
      version: this.version,
      port: this.ctx.config.port,
      upstream: '127.0.0.1',
      urls: { remote: this.publicUrl() ?? '', local: this.localUrls() },
      redirect_uris: this.redirectUris(),
      // Felles utlogging og innlogging fra «Mine tjenester» i Skjold Cloud.
      oidc: oidcAdresser(this.baseUrl(), {
        backchannel: '/api/auth/skjold/backchannel-logout',
        frontchannel: '/api/auth/skjold/frontchannel-logout',
        start: '/api/auth/skjold/start',
      }),
    };
  }

  private remoteOption() {
    const r = this.ctx.config.cloudRemote;
    if (!r) return { remote: { name: 'drive' } };
    return /^(false|nei|no|0|off|av)$/i.test(r) ? { remote: { enabled: false } } : { remote: { name: r } };
  }

  // ---------- lagring ----------
  /** Tilfeldig id på 32 tegn, laget én gang. Samme id gjør at Skjold Cloud kjenner igjen serveren. */
  async instanceId(): Promise<string> {
    let id = this.ctx.db.getSetting<string>(K.instanceId);
    if (!id || !/^[A-Za-z0-9]{32}$/.test(id)) {
      id = newInstanceId();
      this.ctx.db.setSetting(K.instanceId, id);
    }
    return id;
  }

  private async load(): Promise<CloudSetting | null> {
    const s = this.ctx.db.getSetting<CloudSetting>(K.cloud);
    this.setting = s?.server_id && s.server_secret ? s : null;
    return this.setting;
  }

  /** Nøkkelen som gjelder: den fra appen, ellers SKJOLD_CLOUD_KEY. */
  private async activeKey(): Promise<string | undefined> {
    return (this.ctx.db.getSetting<string>(K.key)) || this.ctx.config.cloudKey || undefined;
  }

  private async savePairing(j: Record<string, any>, auto: boolean) {
    const setting: CloudSetting = {
      url: this.cloudUrl,
      server_id: String(j.server_id),
      server_secret: String(j.server_secret),
      oidc: j.oidc?.issuer && j.oidc?.client_id ? j.oidc : null,
      account: j.account ?? undefined,
      paired_at: new Date().toISOString(),
      remote: j.remote ?? { enabled: false },
      auto,
    };
    this.ctx.db.setSetting(K.cloud, setting);
    this.setting = setting;
    this.autoState = 'paired';
    this.message = null;
    this.attempt = 0;
    this.nextRetryAt = null;
    const r = this.remoteUrl();
    this.ctx.log.info(`Skjold Cloud: koblet til${setting.account?.email ? ` som ${setting.account.email}` : ''}${r ? `, adresse ${r}` : ''}`);
  }

  // ---------- livsløp ----------
  /**
   * Ved oppstart. Er serveren koblet: start tunnelen, meld adressene (PUT) og synk brukerne.
   * Ellers: koble til med nøkkelen, hvis den finnes.
   */
  async init(): Promise<void> {
    this.stopped = false;
    await this.instanceId();
    // Reserve på hytta: kopien har samme server, nøkkel og tunnel som hjemme. Start tunnelen, men meld ikke nye adresser
    // (de ville overskrevet adressene hjemme), og koble aldri til på nytt (det kunne gitt en ny server i Skjold Cloud).
    const reserve = this.ctx.config.reserveSted === 'hytta';
    if (await this.load()) {
      this.autoState = 'paired';
      await this.afterPaired(!reserve);
      return;
    }
    if (reserve) {
      this.ctx.log.warn('Skjold Cloud: reserve-modus uten kobling i kopien. Kobler ikke til på nytt herfra (koble til hjemme).');
      return;
    }
    await this.pairNow();
  }

  /** Admin har lagt inn (eller byttet) nøkkelen i appen. */
  async setKey(key: string) {
    const k = String(key ?? '').trim();
    if (!/^[A-Za-z0-9_.~+/=-]{8,512}$/.test(k)) throw new Error('Nøkkelen ser ikke riktig ut. Kopier den på nytt fra Skjold Cloud.');
    this.ctx.db.setSetting(K.key, k);
    this.ctx.db.deleteSetting(K.badKey);
    this.ctx.db.deleteSetting(K.offKey);
    this.attempt = 0;
    this.cancelRetry?.();
    this.cancelRetry = null;
    this.stopped = false;
    if (!this.setting) await this.pairNow();
    return this.status();
  }

  /** Koble fra: glem koblingen og nøkkelen. SKJOLD_CLOUD_KEY brukes ikke igjen før den byttes. */
  async disconnect() {
    const s = this.setting;
    this.cancelRetry?.();
    this.cancelRetry = null;
    this.nextRetryAt = null;
    this.stopTunnel();
    this.puls.stop();
    if (this.syncTimer) clearInterval(this.syncTimer);
    this.syncTimer = null;
    if (s) {
      // Fjern serveren i Skjold Cloud også. Går det ikke, glemmer vi den likevel her.
      await this.ctx
        .fetch(`${s.url}/api/cloud/servers/${encodeURIComponent(s.server_id)}`, { method: 'DELETE', headers: { authorization: this.basic(s) }, signal: AbortSignal.timeout(10_000) })
        .catch(() => undefined);
    }
    for (const key of [K.cloud, K.key, K.badKey]) this.ctx.db.deleteSetting(key);
    if (this.ctx.config.cloudKey) this.ctx.db.setSetting(K.offKey, sha(this.ctx.config.cloudKey));
    this.setting = null;
    this.pair = null;
    this.autoState = 'off';
    this.message = this.ctx.config.cloudKey ? 'Koblet fra. SKJOLD_CLOUD_KEY brukes ikke igjen før du bytter nøkkelen eller legger den inn her.' : null;
    this.ctx.log.info('Skjold Cloud: koblet fra');
    return this.status();
  }

  // ---------- kobling med nøkkel ----------
  /** Ett forsøk på å koble til. Feiler det med 429, 5xx eller nettverksfeil, prøver vi igjen senere. */
  pairNow(): Promise<void> {
    if (!this.busy) this.busy = this.tryAutoPair().finally(() => { this.busy = null; });
    return this.busy;
  }

  private async tryAutoPair(): Promise<void> {
    if (this.stopped || (await this.load())) return;
    if (this.ctx.config.reserveSted === 'hytta') return;
    const key = await this.activeKey();
    if (!key) {
      this.autoState = 'off';
      return;
    }
    const h = sha(key);
    if ((this.ctx.db.getSetting<string>(K.offKey)) === h) {
      this.autoState = 'off';
      return;
    }
    if ((this.ctx.db.getSetting<string>(K.badKey)) === h) {
      this.autoState = 'invalid_key';
      this.message = 'Nøkkelen er ugyldig. Lag en ny i Skjold Cloud og legg den inn her.';
      return;
    }
    this.autoState = 'pairing';
    this.nextRetryAt = null;
    let r: Response;
    try {
      r = await this.ctx.fetch(`${this.cloudUrl}/api/cloud/pair/auto`, {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ ...this.serverInfo(), instance_id: await this.instanceId(), ...this.remoteOption() }),
        signal: AbortSignal.timeout(20_000),
      });
    } catch (e) {
      return this.retry(`svarte ikke (${e instanceof Error ? e.message : String(e)})`);
    }
    if (r.status === 401) {
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      this.ctx.db.setSetting(K.badKey, h);
      this.autoState = 'invalid_key';
      this.message = 'Nøkkelen er ugyldig. Lag en ny i Skjold Cloud og legg den inn her.';
      this.ctx.log.error(
        `Skjold Cloud: nøkkelen ble avvist (${j.error ?? 'invalid_client'}). Bytt SKJOLD_CLOUD_KEY, eller legg inn en ny nøkkel under Innstillinger → Skjold Cloud. Prøver ikke igjen før nøkkelen er byttet.`,
      );
      return;
    }
    if (r.status === 429 || r.status >= 500) return this.retry(`svarte ${r.status}`);
    if (!r.ok) {
      this.autoState = 'error';
      this.message = `Skjold Cloud avviste koblingen (${r.status}).`;
      this.ctx.log.error(`Skjold Cloud: koblingen ble avvist (${r.status}). Prøver ikke igjen av seg selv.`);
      return;
    }
    const j = (await r.json().catch(() => null)) as Record<string, any> | null;
    if (!j?.server_id || !j.server_secret) return this.retry('svarte uten server_id');
    await this.savePairing(j, true);
    await this.afterPaired(false);
  }

  private retry(why: string) {
    const ms = pairDelay(this.attempt);
    this.attempt += 1;
    this.autoState = 'waiting';
    this.nextRetryAt = Date.now() + ms;
    this.message = `Skjold Cloud ${why}. Prøver igjen om ${ms >= 60_000 ? `${Math.round(ms / 60_000)} min` : `${Math.round(ms / 1000)} s`}.`;
    this.ctx.log.warn(`Skjold Cloud: ${this.message}`);
    this.cancelRetry?.();
    this.cancelRetry = this.schedule(() => {
      this.cancelRetry = null;
      void this.pairNow();
    }, ms);
  }

  /** Etter kobling og ved hver oppstart: tunnel, adressene (bare ved oppstart) og brukerne. */
  private async afterPaired(update: boolean) {
    const s = this.setting;
    if (!s) return;
    if (s.remote?.enabled && s.remote.tunnel_token) this.startTunnel(s.remote.tunnel_token);
    if (update) await this.updateServer();
    await this.syncMembers().catch((e) => this.ctx.log.warn(`Synk av brukere feilet: ${String(e)}`));
    this.startSync();
    // Hjerteslaget jevnlig (ikke fra reserven på hytta: den ville overskrevet adressene hjemme).
    if (this.ctx.config.reserveSted !== 'hytta') this.puls.start();
  }

  /** PUT /api/cloud/servers/<id>: navn, versjon, adresser og redirect-URI-er. */
  async updateServer(): Promise<boolean> {
    const s = this.setting;
    if (!s) return false;
    try {
      const r = await this.ctx.fetch(`${s.url}/api/cloud/servers/${encodeURIComponent(s.server_id)}`, {
        method: 'PUT',
        headers: { authorization: this.basic(s), 'content-type': 'application/json' },
        body: JSON.stringify(this.serverInfo()),
        signal: AbortSignal.timeout(15_000),
      });
      if (!r.ok) this.ctx.log.warn(`Skjold Cloud: fikk ikke oppdatert serveren (${r.status})`);
      return r.ok;
    } catch (e) {
      this.ctx.log.warn(`Skjold Cloud: fikk ikke oppdatert serveren (${e instanceof Error ? e.message : String(e)})`);
      return false;
    }
  }

  // ---------- kobling med kode ----------
  async start(name = 'Skjold Drive'): Promise<PairState> {
    const r = await this.ctx.fetch(`${this.cloudUrl}/api/cloud/pair/start`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(this.serverInfo(name)),
      signal: AbortSignal.timeout(15_000),
    });
    const j = (await r.json().catch(() => ({}))) as Record<string, any>;
    if (!r.ok || !j.device_code) throw new Error(`Skjold Cloud svarte ${r.status}${j.error ? `: ${j.error}` : ''}`);
    this.pair = {
      state: 'pending',
      device_code: j.device_code,
      user_code: j.user_code,
      verification_uri: j.verification_uri,
      verification_uri_complete: j.verification_uri_complete,
      expires_at: new Date(Date.now() + (Number(j.expires_in) || 600) * 1000).toISOString(),
      interval: Math.max(1, Number(j.interval) || 3),
    };
    this.schedulePoll();
    return this.status();
  }

  private schedulePoll(extra = 0) {
    if (this.timer) clearTimeout(this.timer);
    if (!this.pair || this.pair.state !== 'pending') return;
    this.timer = setTimeout(() => void this.pollOnce(), (this.pair.interval! + extra) * 1000);
    this.timer.unref?.();
  }

  /** Spør Skjold Cloud én gang om koden er godkjent. Brukes av tidtakeren (og av testene). */
  async pollOnce(): Promise<PairState> {
    const p = this.pair;
    if (!p || p.state !== 'pending' || !p.device_code) return this.status();
    if (p.expires_at && Date.parse(p.expires_at) < Date.now()) {
      p.state = 'expired';
      return this.status();
    }
    try {
      const r = await this.ctx.fetch(`${this.cloudUrl}/api/cloud/pair/poll`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ device_code: p.device_code }),
        signal: AbortSignal.timeout(15_000),
      });
      const j = (await r.json().catch(() => ({}))) as Record<string, any>;
      if (r.status === 200 && j.server_id) {
        await this.savePairing(j, false);
        p.state = 'paired';
        this.cancelRetry?.();
        this.cancelRetry = null;
        await this.afterPaired(false);
        return this.status();
      }
      if (r.status === 428) this.schedulePoll();
      else if (r.status === 429) {
        p.interval = (p.interval ?? 3) + 2;
        this.schedulePoll();
      } else if (j.error === 'expired_token') p.state = 'expired';
      else if (j.error === 'access_denied') p.state = 'denied';
      else {
        p.state = 'error';
        p.error = `Skjold Cloud svarte ${r.status}`;
      }
    } catch (e) {
      this.schedulePoll(3);
      p.error = String(e);
    }
    return this.status();
  }

  // ---------- status ----------
  /** Det appen får se. Ingen hemmeligheter. */
  async status() {
    const s = await this.load();
    const p = this.pair;
    const keySaved = Boolean(this.ctx.db.getSetting<string>(K.key));
    return {
      state: p?.state ?? (s ? 'paired' : ('none' as const)),
      user_code: p?.state === 'pending' ? p.user_code : undefined,
      verification_uri: p?.state === 'pending' ? p.verification_uri : undefined,
      verification_uri_complete: p?.state === 'pending' ? p.verification_uri_complete : undefined,
      expires_at: p?.state === 'pending' ? p.expires_at : undefined,
      error: p?.error,
      paired: Boolean(s),
      server_id: s?.server_id,
      account: s?.account ? { sub: s.account.sub, email: s.account.email, name: s.account.name, picture: s.account.picture } : undefined,
      last_sync_at: s?.last_sync_at,
      paired_at: s?.paired_at,
      /** Koblet med nøkkel (ikke med kode). */
      auto: Boolean(s?.auto),
      auto_state: s ? ('paired' as const) : this.autoState,
      message: this.message,
      next_retry_at: this.nextRetryAt ? new Date(this.nextRetryAt).toISOString() : null,
      /** Nøkkelen kommer fra SKJOLD_CLOUD_KEY. */
      env_key: Boolean(this.ctx.config.cloudKey),
      /** En nøkkel er lagret fra appen. */
      key_saved: keySaved,
      remote_url: this.remoteUrl() ?? null,
      remote_error: s && !s.remote?.enabled ? s.remote?.error ?? null : null,
      public_url: this.publicUrl() ?? null,
      tunnel: this.tunnelState,
      oidc: Boolean(s?.oidc),
      cloud_url: this.cloudUrl,
    };
  }

  private basic(s: CloudSetting) {
    return `Basic ${Buffer.from(`${s.server_id}:${s.server_secret}`).toString('base64')}`;
  }

  // ---------- brukere ----------
  /**
   * Henter medlemmene av serveren i Skjold Cloud og oppdaterer brukerne her. Nye medlemmer får en
   * bruker (uten passord; de logger inn med Skjold). Fjernede medlemmer sperres, men slettes ikke.
   * Navn og profilbilde følger Skjold, unntatt bildet når brukeren har satt et eget (avatar_custom).
   */
  async syncMembers(): Promise<{ created: number; updated: number; disabled: number }> {
    const s = await this.load();
    if (!s) throw new Error('Serveren er ikke koblet til Skjold Cloud');
    const r = await this.ctx.fetch(`${s.url}/api/cloud/servers/${encodeURIComponent(s.server_id)}/members`, {
      headers: { authorization: this.basic(s), accept: 'application/json' },
      signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) throw new Error(`Skjold Cloud svarte ${r.status} på medlemslisten`);
    const body = (await r.json()) as Member[] | { members?: Member[] };
    const members = Array.isArray(body) ? body : body.members ?? [];
    const base = s.oidc?.issuer ?? s.url;
    const res = { created: 0, updated: 0, disabled: 0 };
    const subs: string[] = [];
    const db = this.ctx.db;
    for (const m of members) {
      if (!m?.sub) continue;
      subs.push(m.sub);
      const barn = m.barn === true;
      const role = !barn && (m.role === 'owner' || m.role === 'admin') ? 'admin' : 'user';
      const picture = absolutePicture(m.picture, base) ?? null;
      const bySub = db.get<UserRow>('SELECT * FROM users WHERE skjold_sub = ?', m.sub);
      const byEmail = !bySub && m.email ? db.get<UserRow>('SELECT * FROM users WHERE lower(email) = lower(?) AND skjold_sub IS NULL', m.email) : undefined;
      const u = bySub ?? byEmail;
      const quota = cloudQuota(m);
      if (u) {
        if (quota !== undefined) db.run('UPDATE users SET quota_bytes = ? WHERE id = ?', quota, u.id);
        db.run(
          `UPDATE users SET skjold_sub = ?, name = COALESCE(NULLIF(?, ''), name), email = COALESCE(NULLIF(?, ''), email),
                  avatar_url = CASE WHEN avatar_custom = 1 THEN avatar_url ELSE COALESCE(?, avatar_url) END,
                  role = CASE WHEN ? = 1 THEN 'user' WHEN role = 'admin' THEN 'admin' ELSE ? END, disabled = 0
            WHERE id = ?`,
          m.sub, m.name ?? '', m.email ?? '', picture, barn ? 1 : 0, role, u.id,
        );
        res.updated++;
      } else {
        db.run(
          'INSERT INTO users (id, username, email, name, avatar_url, role, skjold_sub, quota_bytes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          randomUUID(), suggestUsername(db, m.email, m.name), m.email || null, m.name ?? '', picture, role, m.sub, quota ?? null, Date.now(),
        );
        res.created++;
      }
    }
    // Brukere fra Skjold som ikke lenger er medlemmer, og ikke har eget passord, sperres.
    const gone = db
      .all<{ id: string; skjold_sub: string }>('SELECT id, skjold_sub FROM users WHERE skjold_sub IS NOT NULL AND password_hash IS NULL AND disabled = 0')
      .filter((u) => !subs.includes(u.skjold_sub));
    for (const u of gone) {
      db.run('UPDATE users SET disabled = 1 WHERE id = ?', u.id);
      db.run('DELETE FROM sessions WHERE user_id = ?', u.id);
    }
    res.disabled = gone.length;
    const next = { ...s, last_sync_at: new Date().toISOString() };
    this.ctx.db.setSetting(K.cloud, next);
    this.setting = next;
    return res;
  }

  /** Synk brukerne og lagringsgrensene hvert 5. minutt, så endringer i Skjold Cloud kommer raskt. */
  startSync() {
    if (this.syncTimer) return;
    this.syncTimer = setInterval(() => {
      void this.load().then((s) => s && this.syncMembers().catch((e) => this.ctx.log.warn(`Synk av brukere feilet: ${String(e)}`)));
    }, SYNC_MS);
    this.syncTimer.unref?.();
  }

  // ---------- tunnel ----------
  private startTunnel(token: string) {
    if (this.child && this.tunnelToken === token) return;
    this.stopTunnel();
    this.tunnelToken = token;
    this.tunnelAttempt = 0;
    this.runTunnel();
  }

  private runTunnel() {
    if (this.stopped || !this.tunnelToken) return;
    const startedAt = Date.now();
    let ended = false;
    let child: ChildLike;
    // Tokenet går i miljøet (TUNNEL_TOKEN), aldri som argument. Da vises det ikke i prosesslista.
    const env = { ...(this.opts.env ?? process.env), TUNNEL_TOKEN: this.tunnelToken };
    const onEnd = (why: string, missing = false) => {
      if (ended) return;
      ended = true;
      if (this.child === child) this.child = null;
      if (this.stopped || !this.tunnelToken) {
        this.tunnelState = 'off';
        return;
      }
      // Har den gått en stund, starter vi fra kort ventetid igjen.
      if (Date.now() - startedAt > 60_000) this.tunnelAttempt = 0;
      const ms = tunnelDelay(this.tunnelAttempt);
      this.tunnelAttempt += 1;
      this.tunnelState = missing ? 'missing' : 'restarting';
      this.ctx.log.warn(`Skjold Cloud: tunnelen stoppet (${why}). Starter på nytt om ${Math.round(ms / 1000)} s.`);
      this.cancelTunnel = this.schedule(() => {
        this.cancelTunnel = null;
        this.runTunnel();
      }, ms);
    };
    try {
      child = this.spawn('cloudflared', ['tunnel', '--no-autoupdate', 'run'], { env });
    } catch (e) {
      child = { on: () => undefined, kill: () => undefined };
      onEnd(e instanceof Error ? e.message : String(e), true);
      return;
    }
    this.child = child;
    this.tunnelState = 'running';
    child.on('error', (err) => onEnd(err.code === 'ENOENT' ? 'cloudflared finnes ikke' : err.message, err.code === 'ENOENT'));
    child.on('exit', (code) => onEnd(`kode ${code ?? '?'}`));
  }

  private stopTunnel() {
    this.cancelTunnel?.();
    this.cancelTunnel = null;
    this.tunnelToken = null;
    const c = this.child;
    this.child = null;
    this.tunnelState = 'off';
    c?.kill('SIGTERM');
  }

  stop() {
    this.stopped = true;
    this.puls.stop();
    if (this.timer) clearTimeout(this.timer);
    if (this.syncTimer) clearInterval(this.syncTimer);
    this.syncTimer = null;
    this.cancelRetry?.();
    this.cancelRetry = null;
    this.stopTunnel();
  }
}
