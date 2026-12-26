import type { SkjoldTokens } from './godkjenn.js';
import { spawn as nodeSpawn } from 'node:child_process';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { rmSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { hashPassword } from './auth.js';
import {
  Kommandoer, LogoutFeil, Utlogginger, Varsler, lesSkjoldClaims, sjekkLogoutToken,
  type Helse, type Jwk, type Oppdaterer, type SkjoldClaims, type Varsel,
} from './cloudTjeneste.js';
import type { Db, Role, UserRow } from './db.js';

/*
 * Kobling til Skjold Cloud.
 *
 * Eieren lager en koblingsnøkkel (`skk_…`) i Skjold Cloud og setter den som SKJOLD_CLOUD_KEY, eller limer den inn
 * under Innstillinger → Skjold Cloud. Serveren kobler seg da til av seg selv (POST /api/cloud/pair/auto), lagrer
 * svaret, starter tunnelen (cloudflared) og slår på «Logg inn med Skjold» når svaret har OIDC.
 *
 * Hemmelighetene (server_secret, client_secret, tunnel_token) ligger bare i databasen på serveren.
 * De sendes aldri til appen og skrives aldri til loggen.
 */

export const DEFAULT_CLOUD_URL = '';
const KIND = 'skjold-musikk';
/**
 * Den dype lenken i appen. Den meldes inn som redirect-URI, så appen kan gå rett til Skjold Cloud og få koden
 * tilbake uten å innom serveren i nettleseren (Chrome på Android stopper sider på http-adresser hjemme).
 */
export const APP_REDIRECT = 'skjoldklang://skjold-login';

/** Nøkler i settings-tabellen. */
const K = {
  instanceId: 'skjoldCloud.instanceId',
  key: 'skjoldCloud.key',
  pairing: 'skjoldCloud.pairing',
  badKey: 'skjoldCloud.badKey',
  offKey: 'skjoldCloud.offKey',
  members: 'skjoldCloud.members',
  /** sha256 av nøkkelen vi sist koblet på nytt med fordi OIDC manglet. Hindrer at det skjer igjen og igjen. */
  oidcRepair: 'skjoldCloud.oidcRepair',
  /** Skjold-claims (familiekonto) per sub, fra siste innlogging. */
  claims: 'skjoldCloud.claims',
  /** Adresser serveren har lært fra innlogginger når ingen adresse er satt (JSON-liste, nyeste først). */
  laerte: 'skjoldCloud.laerteAdresser',
} as const;

/** Så mange lærte adresser huskes. Eldre går ut. */
const MAKS_LAERTE = 3;

export interface CloudAccount {
  sub: string; email?: string; name?: string; picture?: string;
  /** Skjold-økten i id_token (brukes i felles utlogging). */
  sid?: string;
  /** Familiekontoen: rolle, barn, grenser og tjenester. */
  skjold?: SkjoldClaims;
}
export interface CloudOidc { issuer: string; client_id: string; client_secret: string }
export interface CloudRemote { enabled: boolean; hostname?: string; url?: string; tunnel_id?: string; tunnel_token?: string; error?: string }
export interface CloudPairing {
  server_id: string;
  server_secret: string;
  oidc: CloudOidc | null;
  account: CloudAccount | null;
  remote: CloudRemote;
}
interface StoredPairing extends CloudPairing {
  /** true når koblingen skjedde med nøkkelen (SKJOLD_CLOUD_KEY eller innstillingene). */
  auto: boolean;
  pairedAt: string;
  cloudUrl: string;
}
export interface CloudMember {
  sub: string; email?: string; name?: string; picture?: string; role?: string;
  /** Familiekontoen: barneprofil (blir aldri administrator her). */
  barn?: boolean; skjold_rolle?: string; grenser?: { alder?: number };
}

export type CloudState = 'off' | 'pairing' | 'waiting' | 'paired' | 'invalid_key' | 'error';
export type TunnelState = 'off' | 'running' | 'restarting' | 'missing';

/** Det appen får se. Ingen hemmeligheter. */
export interface CloudStatus {
  state: CloudState;
  paired: boolean;
  auto: boolean;
  /** Nøkkelen kommer fra SKJOLD_CLOUD_KEY. */
  envKey: boolean;
  /** En nøkkel er lagret på serveren (fra innstillingene). */
  keySaved: boolean;
  pairedAt: string | null;
  account: { email: string | null; name: string | null; picture: string | null } | null;
  remoteUrl: string | null;
  remoteError: string | null;
  tunnel: TunnelState;
  oidc: boolean;
  members: number;
  message: string | null;
  nextRetryAt: string | null;
  cloudUrl: string;
}

/** Det vi trenger av en barneprosess (byttes ut i tester). */
export interface ChildLike {
  on(event: 'exit', fn: (code: number | null) => void): unknown;
  on(event: 'error', fn: (err: Error) => void): unknown;
  kill(signal?: NodeJS.Signals): unknown;
}
export type SpawnLike = (cmd: string, args: string[], opts: { env: NodeJS.ProcessEnv }) => ChildLike;
/** Kjør fn om ms millisekunder. Gir tilbake en funksjon som avbryter. */
export type Schedule = (fn: () => void, ms: number) => () => void;

export interface SkjoldCloudOptions {
  db: Db;
  version: string;
  port: number;
  /** SKJOLD_CLOUD_KEY. */
  envKey?: string;
  cloudUrl?: string;
  /** SKJOLD_CLOUD_REMOTE: navnet tunnelen skal få, eller «false» for ingen ekstern adresse. */
  remote?: string;
  /** KLANG_PUBLIC_URL, hvis den er satt. Da brukes den foran Skjold-adressen. */
  publicUrl?: string;
  name?: string;
  upstream?: string;
  /** Adressene på hjemmenettet. Standard: første IPv4-adresse på maskinen. */
  localUrls?: string[];
  fetch?: typeof fetch;
  spawn?: SpawnLike;
  schedule?: Schedule;
  log?: { info(msg: string): void; warn(msg: string): void; error(msg: string): void };
  /** Miljøet cloudflared får (standard process.env). */
  env?: NodeJS.ProcessEnv;
  /** Hvor ofte medlemmene hentes på nytt (ms). Standard én time. 0 slår det av. */
  syncEvery?: number;
  /**
   * Fil med server_id, utsteder og konto (ingen hemmeligheter), så klyngeagenten på samme maskin kan sjekke
   * tjenestetoken fra Skjold Cloud også når hovedserveren ikke kjører her (reserve).
   */
  idFile?: string;
  /** Hvor ofte hjerteslaget sendes (ms). Standard 5 min. 0 slår det av (bare ved oppstart). */
  pulsHvert?: number;
  /** Helsa i hjerteslaget (diskplass, siste backup). */
  helse?: () => Helse | null | Promise<Helse | null>;
  /** Oppdatereren tjenesten har (Skjold Oppdaterer eller filene til klang-update.sh). */
  oppdaterer?: () => Oppdaterer | null;
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
export const newInstanceId = () => Array.from({ length: 32 }, () => ALNUM[randomInt(ALNUM.length)]).join('');

/** Ventetid før nytt forsøk på kobling: 30 s, 1 min, 2 min … maks 30 min. */
export const pairDelay = (attempt: number) => Math.min(30_000 * 2 ** attempt, 30 * 60_000);
/** Ventetid før tunnelen startes igjen: 1, 2, 4 … maks 60 s. */
export const tunnelDelay = (attempt: number) => Math.min(1000 * 2 ** attempt, 60_000);

/** Docker sitt interne nett (172.17–31.x). Den adressen kan ikke nås fra hjemmenettet. */
export const erDockerIp = (ip: string) => /^172\.(1[7-9]|2\d|3[01])\./.test(ip);

/** Maskinens adresse på hjemmenettet. I Docker (bare 172.17–31.x) finnes ingen, da må SKJOLD_LOCAL_URL settes. */
export function lanUrls(port: number, ifs: ReturnType<typeof networkInterfaces> = networkInterfaces()): string[] {
  for (const list of Object.values(ifs)) {
    for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal && !erDockerIp(a.address)) return [`http://${a.address}:${port}`];
  }
  return [];
}

const defaultSchedule: Schedule = (fn, ms) => {
  const t = setTimeout(fn, ms);
  t.unref?.();
  return () => clearTimeout(t);
};

export class SkjoldCloud {
  private readonly db: Db;
  private readonly fetch: typeof fetch;
  private readonly spawn: SpawnLike;
  private readonly schedule: Schedule;
  private readonly log: NonNullable<SkjoldCloudOptions['log']>;
  readonly cloudUrl: string;
  private state: CloudState = 'off';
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
  private syncTimer: ReturnType<typeof setInterval> | null = null;
  // OIDC (Logg inn med Skjold).
  private discovery: { issuer: string; at: number; doc: { authorization_endpoint: string; token_endpoint: string; issuer?: string; jwks_uri?: string } } | null = null;
  private jwks: { at: number; keys: Jwk[] } | null = null;
  private pulsTimer: ReturnType<typeof setInterval> | null = null;
  /** Cloud avviste helse/oppdatering/oidc i hjerteslaget (eldre versjon). Sendes ikke igjen før omstart. */
  private ekstraAvvist = false;
  readonly kommandoer: Kommandoer;
  readonly varsler: Varsler;
  readonly utlogginger: Utlogginger;
  /** Skjold Cloud har godtatt APP_REDIRECT som redirect-URI (ved kobling eller oppdatering). */
  private appRedirectOk = false;
  /** Skjold Cloud avviste APP_REDIRECT (eldre versjon). Da meldes den ikke inn igjen før omstart. */
  private appRedirectRejected = false;

  constructor(private readonly opts: SkjoldCloudOptions) {
    this.db = opts.db;
    this.fetch = opts.fetch ?? fetch;
    this.spawn = opts.spawn ?? ((cmd, args, o) => nodeSpawn(cmd, args, { env: o.env, stdio: ['ignore', 'ignore', 'inherit'] }));
    this.schedule = opts.schedule ?? defaultSchedule;
    this.log = opts.log ?? { info: console.log, warn: console.warn, error: console.error };
    this.cloudUrl = (this.pairing()?.cloudUrl || opts.cloudUrl || DEFAULT_CLOUD_URL).replace(/\/+$/, '');
    this.kommandoer = new Kommandoer({
      lagring: this.db, oppdaterer: () => opts.oppdaterer?.() ?? null, plan: this.schedule, log: this.log,
      meld: (id, status, ekstra) => this.meldKommando(id, status, ekstra),
    });
    this.varsler = new Varsler({ send: (v) => this.sendVarsel(v), log: this.log });
    this.utlogginger = new Utlogginger(this.db);
  }

  // ---------- lagring ----------
  /** Tilfeldig id på 32 tegn, laget én gang. Samme id kobler samme server på nytt. */
  instanceId(): string {
    let id = this.db.getSetting(K.instanceId);
    if (!id || !/^[A-Za-z0-9]{32}$/.test(id)) {
      id = newInstanceId();
      this.db.setSetting(K.instanceId, id);
    }
    return id;
  }

  /** Koblingen for appvelgeren (naboene på samme konto). Null når serveren ikke er koblet. */
  kobling(): { url: string; server_id: string; server_secret: string } | null {
    const p = this.pairing();
    return p ? { url: p.cloudUrl || this.cloudUrl, server_id: p.server_id, server_secret: p.server_secret } : null;
  }

  pairing(): StoredPairing | null {
    const raw = this.db.getSetting(K.pairing);
    if (!raw) return null;
    try {
      const p = JSON.parse(raw) as StoredPairing;
      return p.server_id && p.server_secret ? p : null;
    } catch {
      return null;
    }
  }

  paired(): boolean {
    return Boolean(this.pairing());
  }

  /** Nøkkelen som gjelder: den fra innstillingene, ellers SKJOLD_CLOUD_KEY. */
  private activeKey(): string | undefined {
    return this.db.getSetting(K.key) || this.opts.envKey || undefined;
  }

  members(): CloudMember[] {
    try {
      return JSON.parse(this.db.getSetting(K.members) ?? '[]') as CloudMember[];
    } catch {
      return [];
    }
  }

  /** Skjold-adressen (remote.url), hvis tunnelen er satt opp. */
  remoteUrl(): string | undefined {
    const p = this.pairing();
    return p?.remote?.enabled && p.remote.url ? p.remote.url.replace(/\/+$/, '') : undefined;
  }

  /** Adressen tjenesten bruker i lenker: KLANG_PUBLIC_URL, ellers Skjold-adressen. */
  publicUrl(): string | undefined {
    return this.opts.publicUrl || this.remoteUrl();
  }

  private localUrls(): string[] {
    return this.opts.localUrls ?? lanUrls(this.opts.port);
  }

  /** Adressen «Logg inn med Skjold» sender brukeren tilbake til. */
  baseUrl(): string | undefined {
    return this.publicUrl() ?? this.localUrls()[0];
  }

  /**
   * Adressen som er satt fast: KLANG_PUBLIC_URL, Skjold-adressen eller SKJOLD_LOCAL_URL. Da overstyrer den adressen
   * serveren ellers lærer fra forespørselen. Undefined når ingen er satt (f.eks. Docker uten variabler).
   */
  fastAdresse(): string | undefined {
    return this.publicUrl() ?? this.opts.localUrls?.[0];
  }

  /** Adressene serveren har lært (nyeste først). */
  laerteAdresser(): string[] {
    try {
      const v = JSON.parse(this.db.getSetting(K.laerte) ?? '[]') as unknown;
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && /^https?:\/\//.test(x)).slice(0, MAKS_LAERTE) : [];
    } catch {
      return [];
    }
  }

  /**
   * Husk en adresse serveren svarer på (sjekket av den som kaller), og meld den inn i Skjold Cloud som redirect-URI,
   * så innloggingen kan komme tilbake dit. Eldste lærte adresse går ut. Sant når Skjold Cloud kjenner adressen.
   */
  async laerAdresse(base: string): Promise<boolean> {
    const b = base.replace(/\/+$/, '');
    const gml = this.laerteAdresser();
    if (gml[0] === b) return true;
    const kjent = gml.includes(b);
    this.db.setSetting(K.laerte, JSON.stringify([b, ...gml.filter((x) => x !== b)].slice(0, MAKS_LAERTE)));
    // Allerede innmeldt: bare flytt den fremst. Ny: Cloud må vite om den før innloggingen sendes dit.
    if (kjent) return true;
    const ok = await this.updateServer();
    // Cloud fikk den ikke: glem den igjen, så neste forsøk melder den inn på nytt.
    if (!ok) this.db.setSetting(K.laerte, JSON.stringify(gml));
    return ok;
  }

  /**
   * Redirect-URI-ene til OIDC-klienten. Den dype lenken i appen er alltid med. Da lager Skjold Cloud innloggingsklienten
   * også når serveren ikke vet noen adresse ennå (Docker uten KLANG_PUBLIC_URL og SKJOLD_LOCAL_URL: Skjold-adressen
   * kommer først i svaret på koblingen). Før fikk serveren da ingen klient, og «Logg inn med Skjold» var av for godt.
   */
  private redirectUris(): string[] {
    const bases = [this.opts.publicUrl, this.remoteUrl(), ...this.localUrls(), ...this.laerteAdresser()].filter((x): x is string => Boolean(x));
    const web = [...new Set(bases.map((b) => `${b.replace(/\/+$/, '')}/api/auth/skjold/callback`))];
    return this.appRedirectRejected ? web : [...web, APP_REDIRECT];
  }

  private describe() {
    return {
      kind: KIND,
      name: this.opts.name ?? 'Skjold Musikk',
      version: this.opts.version,
      port: this.opts.port,
      upstream: this.opts.upstream ?? '127.0.0.1',
      // Egen adresse (KLANG_PUBLIC_URL) eller Skjold-adressen. Uten den, og uten adresse hjemme, lager Skjold Cloud
      // ingen flis for dem tjenesten er delt med.
      urls: { remote: this.publicUrl() ?? '', local: [...new Set([...this.localUrls(), ...this.laerteAdresser()])].slice(0, 5) },
      redirect_uris: this.redirectUris(),
    };
  }

  /**
   * Felt i hjerteslaget i tillegg til describe(): helse (disk), oppdatering og adressene for felles utlogging og
   * innlogging startet fra Skjold Cloud («Mine tjenester»).
   */
  private async ekstra(): Promise<Record<string, unknown>> {
    if (this.ekstraAvvist) return {};
    const ut: Record<string, unknown> = {};
    try {
      const h = await this.opts.helse?.();
      if (h) ut.helse = h;
    } catch (e) { this.log.warn(`Skjold Cloud: fikk ikke lest helsa (${(e as Error).message})`); }
    const opp = this.opts.oppdaterer?.();
    const info = opp ? await opp.info().catch(() => null) : null;
    ut.oppdatering = info ?? { kan_oppdatere: false, kan_rulle_tilbake: false };
    const oidc = this.oidcAdresser();
    if (oidc) ut.oidc = oidc;
    return ut;
  }

  /**
   * Adressene Skjold Cloud bruker for felles utlogging og «Åpne» i «Mine tjenester». Back-channel krever at Cloud når
   * serveren, så den meldes bare med en offentlig adresse. Front-channel og resten går gjennom nettleseren.
   */
  oidcAdresser(): { backchannel_logout_uri: string; frontchannel_logout_uri: string; post_logout_redirect_uris: string[]; initiate_login_uri: string } | null {
    if (!this.oidcEnabled()) return null;
    const base = this.baseUrl()?.replace(/\/+$/, '');
    if (!base) return null;
    const pub = this.publicUrl()?.replace(/\/+$/, '');
    return {
      backchannel_logout_uri: pub ? `${pub}/api/auth/skjold/backchannel-logout` : '',
      frontchannel_logout_uri: `${base}/api/auth/skjold/frontchannel-logout`,
      post_logout_redirect_uris: [`${base}/login`],
      initiate_login_uri: `${base}/api/auth/skjold/initiate`,
    };
  }

  private remoteOption() {
    const r = this.opts.remote;
    if (!r) return {};
    return /^(false|nei|no|0|off)$/i.test(r) ? { remote: { enabled: false } } : { remote: { name: r } };
  }

  // ---------- status ----------
  status(): CloudStatus {
    const p = this.pairing();
    return {
      state: p ? 'paired' : this.state,
      paired: Boolean(p),
      auto: Boolean(p?.auto),
      envKey: Boolean(this.opts.envKey),
      keySaved: Boolean(this.db.getSetting(K.key)),
      pairedAt: p?.pairedAt ?? null,
      account: p?.account ? { email: p.account.email ?? null, name: p.account.name ?? null, picture: p.account.picture ?? null } : null,
      remoteUrl: this.remoteUrl() ?? null,
      remoteError: p && !p.remote?.enabled ? p.remote?.error ?? null : null,
      tunnel: this.tunnelState,
      oidc: Boolean(p?.oidc),
      members: this.members().length,
      message: this.message,
      nextRetryAt: this.nextRetryAt ? new Date(this.nextRetryAt).toISOString() : null,
      cloudUrl: this.cloudUrl,
    };
  }

  // ---------- livsløp ----------
  /** Ved oppstart: koble til hvis nøkkelen finnes og serveren ikke er koblet. Ellers oppdater og start tunnelen. */
  async start(): Promise<void> {
    this.stopped = false;
    this.appRedirectRejected = false;
    this.instanceId();
    if (this.paired()) {
      this.state = 'paired';
      await this.afterPaired();
      return;
    }
    await this.pairNow();
  }

  stop(): void {
    this.stopped = true;
    if (this.syncTimer) clearInterval(this.syncTimer);
    this.syncTimer = null;
    if (this.pulsTimer) clearInterval(this.pulsTimer);
    this.pulsTimer = null;
    this.kommandoer.stopp();
    this.cancelRetry?.();
    this.cancelRetry = null;
    this.stopTunnel();
  }

  /** Admin har lagt inn (eller byttet) nøkkelen i innstillingene. */
  async setKey(key: string): Promise<CloudStatus> {
    const k = key.trim();
    if (!/^skk_[A-Za-z0-9_-]{8,}$/.test(k)) throw new Error('Nøkkelen skal starte med skk_');
    this.db.setSetting(K.key, k);
    this.db.setSetting(K.badKey, '');
    this.db.setSetting(K.offKey, '');
    this.attempt = 0;
    this.cancelRetry?.();
    this.cancelRetry = null;
    this.stopped = false;
    await this.pairNow();
    return this.status();
  }

  /** Koble fra: glem koblingen og nøkkelen. SKJOLD_CLOUD_KEY brukes ikke igjen før den byttes. */
  disconnect(): CloudStatus {
    this.cancelRetry?.();
    this.cancelRetry = null;
    this.nextRetryAt = null;
    this.stopTunnel();
    for (const key of [K.pairing, K.key, K.badKey, K.members]) this.db.setSetting(key, '');
    this.writeIdFile();
    if (this.opts.envKey) this.db.setSetting(K.offKey, sha(this.opts.envKey));
    if (this.syncTimer) clearInterval(this.syncTimer);
    this.syncTimer = null;
    if (this.pulsTimer) clearInterval(this.pulsTimer);
    this.pulsTimer = null;
    this.kommandoer.stopp();
    this.utlogginger.glemAlt();
    this.jwks = null;
    this.db.sql.prepare('UPDATE users SET skjold_sub = NULL, skjold_picture = NULL, skjold_picture_at = 0').run();
    this.discovery = null;
    this.appRedirectOk = false;
    this.state = 'off';
    this.message = this.opts.envKey ? 'Koblet fra. SKJOLD_CLOUD_KEY brukes ikke igjen før du bytter nøkkelen eller legger den inn her.' : null;
    this.log.info('Skjold Cloud: koblet fra');
    return this.status();
  }

  // ---------- kobling ----------
  /** Ett forsøk på å koble til. Feiler det med 429/5xx eller nettverksfeil, prøver vi igjen senere. */
  pairNow(): Promise<void> {
    if (!this.busy) this.busy = this.tryPair().finally(() => { this.busy = null; });
    return this.busy;
  }

  /**
   * `repair`: serveren er koblet, men uten OIDC-klient. Koble på nytt med samme instance_id (Skjold Cloud bytter ut den
   * gamle koblingen og beholder navnet på fjerntilgangen). Den gamle koblingen beholdes til den nye er på plass.
   */
  private async tryPair(repair = false): Promise<void> {
    if (this.stopped || (!repair && this.paired())) return;
    const key = this.activeKey();
    if (!key) { this.state = 'off'; return; }
    const h = sha(key);
    if (this.db.getSetting(K.offKey) === h) { this.state = 'off'; return; }
    if (repair && this.db.getSetting(K.badKey) === h) return;
    if (this.db.getSetting(K.badKey) === h) {
      this.state = 'invalid_key';
      this.message = 'Nøkkelen er ugyldig. Lag en ny i Skjold Cloud.';
      return;
    }
    // Ingen innebygd adresse: si det rett ut i stedet for å prøve på nytt mot ingenting.
    if (!this.cloudUrl) {
      this.state = 'error';
      this.message = 'Adressen til Skjold Cloud mangler. Sett SKJOLD_CLOUD_URL på serveren og start den på nytt.';
      this.log.error(`Skjold Cloud: ${this.message}`);
      return;
    }
    if (!repair) this.state = 'pairing';
    this.nextRetryAt = null;
    const send = () => this.fetch(`${this.cloudUrl}/api/cloud/pair/auto`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ ...this.describe(), instance_id: this.instanceId(), ...this.remoteOption() }),
      signal: AbortSignal.timeout(20_000),
    });
    let res: Response;
    try {
      res = await send();
      // En eldre Skjold Cloud kan avvise den dype lenken som redirect-URI. Prøv da uten.
      if (res.status === 400 && !this.appRedirectRejected) {
        this.appRedirectRejected = true;
        res = await send();
      }
    } catch (e) {
      if (repair) { this.log.warn(`Skjold Cloud: fikk ikke koblet på nytt for å slå på «Logg inn med Skjold» (${(e as Error).message}). Prøver ved neste oppstart.`); return; }
      return this.retry(`fikk ikke kontakt (${(e as Error).message})`);
    }
    if (repair && !res.ok) {
      if (res.status !== 429 && res.status < 500) this.db.setSetting(K.oidcRepair, h);
      if (res.status === 401) this.db.setSetting(K.badKey, h);
      this.log.warn(`Skjold Cloud: fikk ikke koblet på nytt for å slå på «Logg inn med Skjold» (${res.status}).`);
      return;
    }
    if (res.status === 401) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      this.db.setSetting(K.badKey, h);
      this.state = 'invalid_key';
      this.message = 'Nøkkelen er ugyldig. Lag en ny i Skjold Cloud.';
      this.log.error(`Skjold Cloud: nøkkelen er ugyldig (${body.error ?? 'invalid_client'}). Bytt SKJOLD_CLOUD_KEY eller legg inn en ny nøkkel under Innstillinger → Skjold Cloud. Prøver ikke igjen før nøkkelen er byttet.`);
      return;
    }
    if (res.status === 429 || res.status >= 500) return this.retry(`svarte ${res.status}`);
    if (!res.ok) {
      this.state = 'error';
      this.message = `Skjold Cloud svarte ${res.status}.`;
      this.log.error(`Skjold Cloud: koblingen ble avvist (${res.status}). Prøver ikke igjen av seg selv.`);
      return;
    }
    const body = (await res.json().catch(() => null)) as CloudPairing | null;
    if (!body?.server_id || !body.server_secret) {
      if (repair) { this.log.warn('Skjold Cloud: svarte uten server_id da serveren skulle kobles på nytt.'); return; }
      return this.retry('svarte uten server_id');
    }
    const stored: StoredPairing = {
      server_id: String(body.server_id),
      server_secret: String(body.server_secret),
      oidc: body.oidc?.issuer && body.oidc.client_id ? body.oidc : null,
      account: body.account ?? null,
      remote: body.remote ?? { enabled: false },
      auto: true,
      pairedAt: new Date().toISOString(),
      cloudUrl: this.cloudUrl,
    };
    this.db.setSetting(K.pairing, JSON.stringify(stored));
    if (repair) this.db.setSetting(K.oidcRepair, h);
    this.appRedirectOk = Boolean(stored.oidc) && !this.appRedirectRejected;
    this.attempt = 0;
    this.state = 'paired';
    this.message = null;
    this.log.info(`Skjold Cloud: koblet til${stored.account?.email ? ` som ${stored.account.email}` : ''}${stored.remote.enabled && stored.remote.url ? `, adresse ${stored.remote.url}` : ''}${stored.oidc ? ', «Logg inn med Skjold» er på' : ''}`);
    await this.afterPaired();
  }

  private retry(why: string) {
    const ms = pairDelay(this.attempt);
    this.attempt += 1;
    this.state = 'waiting';
    this.nextRetryAt = Date.now() + ms;
    this.message = `Skjold Cloud ${why}. Prøver igjen om ${ms >= 60_000 ? `${Math.round(ms / 60_000)} min` : `${Math.round(ms / 1000)} s`}.`;
    this.log.warn(`Skjold Cloud: ${this.message}`);
    this.cancelRetry?.();
    this.cancelRetry = this.schedule(() => { this.cancelRetry = null; void this.pairNow(); }, ms);
  }

  /** Etter kobling (og ved hver oppstart): tunnel, oppdatert navn og adresser, og medlemmene. */
  private async afterPaired() {
    const p = this.pairing();
    if (!p) return;
    this.writeIdFile();
    if (p.remote?.enabled && p.remote.tunnel_token) this.startTunnel(p.remote.tunnel_token);
    await this.updateServer().catch(() => undefined);
    if (!p.oidc) {
      await this.repairOidc();
      // Ble serveren koblet på nytt, har den nye koblingen alt gjort resten (afterPaired igjen).
      if (this.pairing()?.server_id !== p.server_id) return;
    }
    await this.syncMembers().catch(() => undefined);
    // En oppdatering som pågikk da tjenesten startet på nytt: meld resultatet.
    void this.kommandoer.sjekk();
    // Hjerteslaget jevnlig, så statussiden i Skjold Cloud ser at serveren er oppe (nede etter 10 minutter uten).
    const puls = this.opts.pulsHvert ?? 5 * 60_000;
    if (puls > 0 && !this.pulsTimer && !this.stopped) {
      this.pulsTimer = setInterval(() => { void this.updateServer(); }, puls);
      this.pulsTimer.unref?.();
    }
    // Medlemmene, navn og bilder hentes på nytt hver time.
    const every = this.opts.syncEvery ?? 3600_000;
    if (every > 0 && !this.syncTimer && !this.stopped) {
      this.syncTimer = setInterval(() => { void this.syncMembers().catch((e) => this.log.warn(`Skjold Cloud: fikk ikke hentet medlemmene (${(e as Error).message})`)); }, every);
      this.syncTimer.unref?.();
    }
  }

  /**
   * Koblet, men uten OIDC-klient (Skjold Cloud lager den bare når serveren melder inn minst én redirect-URI, og en
   * server i Docker uten adresse meldte inn ingen). Med koblingsnøkkelen kobler vi på nytt én gang, nå med redirect-URI-er.
   * Uten nøkkel må eieren koble fra og til igjen; det står i statusen under Innstillinger → Skjold Cloud.
   */
  private async repairOidc() {
    const key = this.activeKey();
    const h = key ? sha(key) : '';
    if (!key || this.db.getSetting(K.offKey) === h || this.db.getSetting(K.badKey) === h || this.db.getSetting(K.oidcRepair) === h) {
      this.message = 'Koblet til Skjold Cloud, men uten «Logg inn med Skjold». Koble fra og til igjen for å slå det på.';
      this.log.warn(`Skjold Cloud: ${this.message}`);
      return;
    }
    this.log.info('Skjold Cloud: koblingen mangler «Logg inn med Skjold». Kobler på nytt med nøkkelen for å slå det på.');
    await this.tryPair(true);
  }

  /** Appen kan gå rett til Skjold Cloud og få koden tilbake til den dype lenken (se APP_REDIRECT). */
  appRedirectReady(): boolean {
    return this.oidcEnabled() && this.appRedirectOk;
  }

  /** Hvorfor «Logg inn med Skjold» ikke virker, med hva admin kan gjøre. Null når det virker. */
  oidcProblem(): string | null {
    if (!this.paired()) return 'Logg inn med Skjold er ikke slått på. Serveren er ikke koblet til Skjold Cloud. Admin kobler den til under Innstillinger → Skjold Cloud.';
    if (!this.oidcEnabled()) return 'Logg inn med Skjold er ikke slått på. Serveren er koblet til Skjold Cloud, men uten innlogging. Admin kobler fra og til igjen under Innstillinger → Skjold Cloud.';
    return null;
  }

  // ---------- auto-kobling: tjenestetoken fra serverne på samme konto ----------
  /** Egen server_id i Skjold Cloud (aud i tjenestetoken), eller null. */
  serverId(): string | null { return this.pairing()?.server_id ?? null; }
  /** Utstederen av tokenene (Skjold Cloud). */
  issuer(): string { return (this.pairing()?.oidc?.issuer || this.pairing()?.cloudUrl || this.cloudUrl).replace(/\/+$/, ''); }
  /** Kontoen serveren er koblet til (samme sub som i id_token). */
  accountSub(): string | null { return this.pairing()?.account?.sub ?? null; }
  private writeIdFile() {
    const f = this.opts.idFile;
    if (!f) return;
    try {
      const id = this.serverId();
      if (!id) { rmSync(f, { force: true }); return; }
      writeFileSync(f, JSON.stringify({ server_id: id, issuer: this.issuer(), konto: this.accountSub() }));
    } catch (e) { this.log.warn(`Skjold Cloud: kunne ikke skrive ${f} (${(e as Error).message})`); }
  }

  private basic(p: StoredPairing) {
    return `Basic ${Buffer.from(`${p.server_id}:${p.server_secret}`).toString('base64')}`;
  }

  async enhetsoppsett(sub: string, ss: string, sted?: string) {
    const p = this.pairing();
    if (!p) return null;
    const res = await this.fetch(`${p.cloudUrl || this.cloudUrl}/api/cloud/servers/${encodeURIComponent(p.server_id)}/enhetsoppsett`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(6000),
      headers: { Authorization: this.basic(p), 'Content-Type': 'application/json' },
      body: JSON.stringify({ sub, ss, sted }),
    });
    if (!res.ok) return null;
    const data = await res.json() as { hjem?: { id: string; navn: string }[]; kode?: string };
    if (sted) return typeof data.kode === 'string' && /^[A-Z0-9]{6}$/.test(data.kode) ? { kode: data.kode } : null;
    if (!Array.isArray(data.hjem) || !data.hjem.every(h => typeof h.id === 'string' && typeof h.navn === 'string')) return null;
    return { hjem: data.hjem.map(({ id, navn }) => ({ id, navn })) };
  }

  /**
   * Hjerteslaget: PUT /api/cloud/servers/<id> med navn, versjon, adresser, helse, oppdatering og OIDC-adressene.
   * Svaret kan ha kommandoer («oppdater», «rull-tilbake»); de startes her og kjøres høyst én gang hver.
   */
  async updateServer(): Promise<boolean> {
    const p = this.pairing();
    if (!p) return false;
    try {
      let ekstra = await this.ekstra();
      const send = () => this.fetch(`${this.cloudUrl}/api/cloud/servers/${encodeURIComponent(p.server_id)}`, {
        method: 'PUT',
        headers: { Authorization: this.basic(p), 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...this.describe(), ...ekstra }),
        signal: AbortSignal.timeout(15_000),
      });
      let res = await send();
      // 400: prøv først uten de nye feltene (en eldre Skjold Cloud), så uten den dype lenken som redirect-URI.
      if (res.status === 400 && Object.keys(ekstra).length) {
        ekstra = {};
        res = await send();
        if (res.ok) {
          this.ekstraAvvist = true;
          this.log.warn('Skjold Cloud: godtok ikke helse, oppdatering eller OIDC-adressene i hjerteslaget. Sender dem ikke igjen før omstart.');
        }
      }
      if (res.status === 400 && !this.appRedirectRejected) {
        this.appRedirectRejected = true;
        this.appRedirectOk = false;
        res = await send();
      }
      if (!res.ok) { this.log.warn(`Skjold Cloud: fikk ikke oppdatert serveren (${res.status})`); return false; }
      if (p.oidc && !this.appRedirectRejected) this.appRedirectOk = true;
      const body = (await res.json().catch(() => ({}))) as { kommandoer?: unknown };
      await this.kommandoer.håndter(body.kommandoer);
      return true;
    } catch (e) {
      this.log.warn(`Skjold Cloud: fikk ikke oppdatert serveren (${(e as Error).message})`);
      return false;
    }
  }

  /** POST /api/cloud/servers/<id>/kommando/<kid>: hvordan det gikk med en kommando. */
  private async meldKommando(id: string, status: 'startet' | 'ok' | 'feil', ekstra: { versjon?: string; melding?: string } = {}) {
    const p = this.pairing();
    if (!p) throw new Error('ikke koblet');
    const res = await this.fetch(`${this.cloudUrl}/api/cloud/servers/${encodeURIComponent(p.server_id)}/kommando/${encodeURIComponent(id)}`, {
      method: 'POST',
      headers: { Authorization: this.basic(p), 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, ...(ekstra.versjon ? { versjon: ekstra.versjon } : {}), ...(ekstra.melding ? { melding: ekstra.melding.slice(0, 300) } : {}) }),
      signal: AbortSignal.timeout(15_000),
    });
    // 404: Cloud kjenner ikke kommandoen (lenge siden). Da er det ingenting mer å melde.
    if (!res.ok && res.status !== 404) throw new Error(`kommando ${res.status}`);
  }

  /** POST /api/cloud/servers/<id>/varsel. null når serveren ikke er koblet. */
  private async sendVarsel(v: Varsel): Promise<number | null> {
    const p = this.pairing();
    if (!p) return null;
    const res = await this.fetch(`${this.cloudUrl}/api/cloud/servers/${encodeURIComponent(p.server_id)}/varsel`, {
      method: 'POST',
      headers: { Authorization: this.basic(p), 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...v, til: 'konto' }),
      signal: AbortSignal.timeout(15_000),
    });
    return res.status;
  }

  /**
   * Varsel til eieren i Skjold Cloud (varslingssenteret). Uten kobling skjer ingenting. Samme `nøkkel` sendes høyst
   * én gang per `pause` (standard 6 timer). Lenken går til tjenesten (offentlig adresse, ellers hjemme).
   */
  varsle(v: Varsel & { nøkkel: string; pause?: number }): Promise<boolean> {
    if (!this.paired()) return Promise.resolve(false);
    const lenke = v.lenke ?? this.baseUrl();
    return this.varsler.varsle({ ...v, ...(lenke ? { lenke } : {}) });
  }

  /** GET /api/cloud/servers/<id>/members: hvem som har tilgang. Eieren kobles til første admin. */
  async syncMembers(): Promise<CloudMember[]> {
    const p = this.pairing();
    if (!p) return [];
    const res = await this.fetch(`${this.cloudUrl}/api/cloud/servers/${encodeURIComponent(p.server_id)}/members`, {
      headers: { Authorization: this.basic(p), Accept: 'application/json' },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`members ${res.status}`);
    const body = (await res.json()) as CloudMember[] | { members?: CloudMember[] };
    const list = (Array.isArray(body) ? body : body.members ?? []).filter((m) => m && typeof m.sub === 'string' && m.sub);
    const members = list.map((m) => ({
      sub: m.sub, email: m.email, name: m.name, picture: m.picture, role: m.role,
      ...(m.barn === true || m.skjold_rolle === 'barn' ? { barn: true } : {}),
      ...(m.skjold_rolle ? { skjold_rolle: m.skjold_rolle } : {}),
      ...(m.grenser && typeof m.grenser === 'object' ? { grenser: m.grenser } : {}),
    }));
    this.db.setSetting(K.members, JSON.stringify(members));
    this.linkOwner();
    // Hvert medlem får bruker (eller får sin bruker koblet), med navn og bilde fra Skjold.
    for (const m of members) this.linkMember(m);
    return members;
  }

  /**
   * Kontoen som koblet serveren (eieren) blir administrator. Den kobles på sub, så på e-post, ellers til den
   * første admin-brukeren som ikke er koblet. Navn og bilde fra koblingssvaret brukes bare første gang.
   */
  linkOwner() {
    const a = this.pairing()?.account;
    if (!a?.sub) return;
    const linked = this.db.getUserBySub(a.sub);
    if (linked) {
      if (linked.role !== 'admin') this.db.updateUser(linked.id, { role: 'admin' });
      return;
    }
    const byEmail = a.email ? this.db.getUserByEmail(a.email) : undefined;
    const target = byEmail && !byEmail.skjold_sub ? byEmail : this.db.listUsers().find((u) => u.role === 'admin' && !u.skjold_sub);
    if (target) this.db.setUserSub(target.id, a.sub);
    this.linkMember({ ...a, role: 'owner' });
  }

  /** Eieren eller et medlem i Skjold Cloud. Null betyr ingen tilgang. */
  access(sub: string): CloudMember | null {
    const a = this.pairing()?.account;
    if (a?.sub === sub) return { ...a, role: 'owner' };
    return this.members().find((m) => m.sub === sub) ?? null;
  }

  /**
   * Finn brukeren til en Skjold-konto: først på sub, så på e-post. Finnes ingen, lages en.
   * Navn, e-post og bilde oppdateres fra Skjold. Eieren (og admin i Skjold Cloud, for nye brukere) blir admin.
   */
  linkMember(m: CloudMember): UserRow {
    let u = this.db.getUserBySub(m.sub);
    if (!u && m.email) {
      const e = this.db.getUserByEmail(m.email);
      if (e && !e.skjold_sub) u = e;
    }
    const owner = m.role === 'owner' || this.pairing()?.account?.sub === m.sub;
    if (!u) {
      const base = ((m.email ?? '').split('@')[0] || (m.name ?? 'skjold')).normalize('NFKD').replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 28) || 'skjold';
      let username = base.length >= 2 ? base : `${base}-skjold`;
      for (let i = 2; this.db.getUserByName(username); i++) username = `${base.slice(0, 28)}${i}`;
      // Barneprofiler (familiekontoen) blir aldri administrator her.
      const role: Role = owner || (!m.barn && /^(owner|admin|eier)$/i.test(m.role ?? '')) ? 'admin' : 'user';
      u = this.db.createUser({ username, displayName: m.name, email: m.email, passwordHash: hashPassword(randomBytes(24).toString('base64url')), role });
      this.db.setSetting('musicChoice.' + u.id, 'new');
    }
    if (u.skjold_sub !== m.sub) this.db.setUserSub(u.id, m.sub);
    if (owner && u.role !== 'admin') this.db.updateUser(u.id, { role: 'admin' });
    else if (!owner && m.barn && u.role === 'admin') this.db.updateUser(u.id, { role: 'user' });
    this.db.setSkjoldProfile(u.id, { name: m.name, email: m.email, picture: m.picture });
    return this.db.getUser(u.id)!;
  }

  /** Brukeren til en innlogget Skjold-konto, eller null når kontoen ikke har tilgang til serveren. */
  async userFor(acc: CloudAccount): Promise<UserRow | null> {
    this.linkOwner();
    let m = this.access(acc.sub);
    if (!m) {
      await this.syncMembers().catch(() => []);
      m = this.access(acc.sub);
    }
    if (!m) return null;
    // Det som står i innloggingen er ferskest. Mangler det, brukes medlemslista.
    if (acc.skjold) this.lagreClaims(acc.sub, acc.skjold);
    return this.linkMember({
      sub: acc.sub, role: m.role, barn: acc.skjold?.barn ?? m.barn,
      email: acc.email ?? m.email, name: acc.name ?? m.name, picture: acc.picture ?? m.picture,
    });
  }

  /** Skjold-claims fra siste innlogging (familiekontoen), per sub. */
  claims(sub: string): SkjoldClaims | null {
    try { return (JSON.parse(this.db.getSetting(K.claims) || '{}') as Record<string, SkjoldClaims>)[sub] ?? null; } catch { return null; }
  }
  private lagreClaims(sub: string, c: SkjoldClaims) {
    let alle: Record<string, SkjoldClaims & { t?: number }> = {};
    try { alle = JSON.parse(this.db.getSetting(K.claims) || '{}'); } catch { /* starter på nytt */ }
    alle[sub] = { ...c, t: Date.now() };
    const liste = Object.entries(alle).sort((a, b) => (b[1].t ?? 0) - (a[1].t ?? 0)).slice(0, 500);
    this.db.setSetting(K.claims, JSON.stringify(Object.fromEntries(liste)));
  }

  // ---------- felles utlogging ----------
  /** JWKS fra Skjold Cloud (nøklene som signerer logout_token). Hentes på nytt etter en time, eller når `ny`. */
  private async nøkler(ny: boolean): Promise<Jwk[]> {
    if (this.jwks && (!ny ? Date.now() - this.jwks.at < 3600_000 : Date.now() - this.jwks.at < 60_000)) return this.jwks.keys;
    const { oidc, doc } = await this.oidcConfig();
    const uri = doc.jwks_uri || `${oidc.issuer.replace(/\/+$/, '')}/.well-known/jwks.json`;
    const res = await this.fetch(uri, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new LogoutFeil(`JWKS ${res.status}`);
    const body = (await res.json()) as { keys?: Jwk[] };
    this.jwks = { at: Date.now(), keys: Array.isArray(body.keys) ? body.keys : [] };
    return this.jwks.keys;
  }

  /**
   * Back-channel: Skjold Cloud POSTer logout_token. Sjekkes (signatur, iss, aud, hendelse, ingen nonce, ikke brukt før),
   * og Skjold-øktene med samme sid (eller alle for sub) avsluttes. Kaster LogoutFeil når tokenet ikke godtas.
   */
  async backchannelLogout(token: string): Promise<{ sub?: string; sid?: string }> {
    const oidc = this.pairing()?.oidc;
    if (!oidc) throw new LogoutFeil('Logg inn med Skjold er ikke slått på');
    const utstedere = [oidc.issuer];
    if (this.discovery?.doc.issuer) utstedere.push(this.discovery.doc.issuer);
    const r = await sjekkLogoutToken(token, { utstedere, klientId: oidc.client_id, nøkler: (ny) => this.nøkler(ny) });
    if (!this.utlogginger.brukJti(r.jti, r.exp)) throw new LogoutFeil('tokenet er brukt før');
    this.utlogginger.loggUt(r);
    this.log.info(`Skjold Cloud: logget ut ${r.sid ? 'én Skjold-økt' : 'alle Skjold-øktene til en konto'} (back-channel)`);
    return { sub: r.sub, sid: r.sid };
  }

  /** Front-channel: utloggingssiden i Skjold Cloud viser oss i en usynlig ramme med iss og sid. */
  frontchannelLogout(iss: string | undefined, sid: string | undefined): boolean {
    const oidc = this.pairing()?.oidc;
    if (!oidc || !sid || !iss) return false;
    const rens = (x: string) => x.replace(/\/+$/, '');
    const kjente = [oidc.issuer, this.discovery?.doc.issuer].filter((x): x is string => Boolean(x)).map(rens);
    if (!kjente.includes(rens(iss))) return false;
    this.utlogginger.loggUt({ sid });
    return true;
  }

  /** Opphavet til Skjold Cloud (for frame-ancestors på front-channel-siden). */
  cloudOrigin(): string {
    try { return new URL(this.pairing()?.oidc?.issuer || this.pairing()?.cloudUrl || this.cloudUrl).origin; } catch { return this.cloudUrl; }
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
    // Tokenet går i miljøet (TUNNEL_TOKEN), aldri som argument: da vises det ikke i prosesslista.
    const env = { ...(this.opts.env ?? process.env), TUNNEL_TOKEN: this.tunnelToken };
    const onEnd = (why: string, missing = false) => {
      if (ended) return;
      ended = true;
      if (this.child === child) this.child = null;
      if (this.stopped || !this.tunnelToken) { this.tunnelState = 'off'; return; }
      // Har den gått en stund, starter vi fra kort ventetid igjen.
      if (Date.now() - startedAt > 60_000) this.tunnelAttempt = 0;
      const ms = tunnelDelay(this.tunnelAttempt);
      this.tunnelAttempt += 1;
      this.tunnelState = missing ? 'missing' : 'restarting';
      this.log.warn(`Skjold Cloud: tunnelen stoppet (${why}). Starter på nytt om ${Math.round(ms / 1000)} s.`);
      this.cancelTunnel = this.schedule(() => { this.cancelTunnel = null; this.runTunnel(); }, ms);
    };
    try {
      child = this.spawn('cloudflared', ['tunnel', '--no-autoupdate', 'run'], { env });
    } catch (e) {
      child = { on: () => undefined, kill: () => undefined };
      onEnd((e as Error).message, true);
      return;
    }
    this.child = child;
    this.tunnelState = 'running';
    child.on('error', (err: Error & { code?: string }) => onEnd(err.code === 'ENOENT' ? 'cloudflared finnes ikke' : err.message, err.code === 'ENOENT'));
    child.on('exit', (code: number | null) => onEnd(`kode ${code ?? '?'}`));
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

  // ---------- Logg inn med Skjold (OIDC) ----------
  oidcEnabled(): boolean {
    return Boolean(this.pairing()?.oidc);
  }

  private async oidcConfig() {
    const oidc = this.pairing()?.oidc;
    if (!oidc) throw new Error('Logg inn med Skjold er ikke slått på');
    const issuer = oidc.issuer.replace(/\/+$/, '');
    if (this.discovery && this.discovery.issuer === issuer && Date.now() - this.discovery.at < 3600_000) return { oidc, doc: this.discovery.doc };
    const res = await this.fetch(`${issuer}/.well-known/openid-configuration`, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`Fikk ikke kontakt med Skjold Cloud (${res.status})`);
    const doc = (await res.json()) as { authorization_endpoint: string; token_endpoint: string; issuer?: string; jwks_uri?: string };
    if (!doc.authorization_endpoint || !doc.token_endpoint) throw new Error('Skjold Cloud mangler OIDC-oppsett');
    this.discovery = { issuer, at: Date.now(), doc };
    return { oidc, doc };
  }

  /**
   * Universell Skjold-passkey (docs/UNIVERSELL_PASSKEY.md i skjold-repoet): OIDC-klienten kommer alltid fra koblingen
   * til Skjold Cloud, så «Logg inn med passkey» kan be Cloud om passkeyen med en gang (login_hint=passkey).
   */
  passkeyEnabled(): boolean {
    return this.oidcEnabled();
  }

  /** Der brukeren lager og administrerer den universelle passkeyen (Skjold Cloud → Konto → Sikkerhet). */
  passkeyAccountUrl(): string {
    return `${(this.pairing()?.cloudUrl || this.cloudUrl).replace(/\/+$/, '')}/konto/?side=sikkerhet`;
  }

  async godkjennKlient() {
    const { oidc } = await this.oidcConfig();
    return { issuer: oidc.issuer.replace(/\/+$/, ''), clientId: oidc.client_id, clientSecret: oidc.client_secret };
  }

  async godkjennDiscovery(issuer: string) {
    const { oidc, doc } = await this.oidcConfig();
    if (issuer !== oidc.issuer.replace(/\/+$/, '')) throw new Error('Skjold-koblingen er endret');
    return doc;
  }

  /**
   * Lag adressen brukeren sendes til. PKCE og nonce lages her og må tas vare på til tilbakekallet.
   * Med `passkey` får adressen login_hint=passkey: Skjold Cloud starter Face ID / Touch ID med en gang.
   */
  async authorizeUrl(redirectUri: string, passkey = false, prompt?: 'none', metode?: string, mobil = false) {
    const { oidc, doc } = await this.oidcConfig();
    const state = randomBytes(18).toString('base64url');
    const nonce = randomBytes(18).toString('base64url');
    const verifier = randomBytes(32).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const u = new URL(doc.authorization_endpoint);
    u.search = new URLSearchParams({
      response_type: 'code', client_id: oidc.client_id, redirect_uri: redirectUri, scope: 'openid profile email skjold.oppsett' + (mobil ? ' skjold.godkjenn' : ''),
      state, nonce, code_challenge: challenge, code_challenge_method: 'S256',
      ...(metode && ['qr', 'passord', 'reset'].includes(metode) && this.passkeyEnabled() ? { login_hint: metode } : {}),
      ...(passkey && this.passkeyEnabled() ? { login_hint: 'passkey' } : {}),
      // Stille innlogging (fra «Mine tjenester» i Skjold Cloud): ingen side, bare en kode eller en feil.
      ...(prompt ? { prompt } : {}),
    }).toString();
    return { url: u.toString(), state, nonce, verifier };
  }

  /**
   * Bytt koden i en id-token og sjekk innholdet. Tokenet kommer rett fra Skjold Cloud over TLS, med klient-
   * hemmeligheten, så vi sjekker utsteder, mottaker, utløp og nonce (OIDC Core 3.1.3.7) uten egen signatursjekk.
   */
  async exchange(code: string, redirectUri: string, verifier: string, nonce: string, husk?: (tokens: SkjoldTokens) => void): Promise<CloudAccount> {
    const { oidc, doc } = await this.oidcConfig();
    const res = await this.fetch(doc.token_endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json',
        Authorization: `Basic ${Buffer.from(`${encodeURIComponent(oidc.client_id)}:${encodeURIComponent(oidc.client_secret)}`).toString('base64')}`,
      },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: verifier }).toString(),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json().catch(() => ({}))) as SkjoldTokens & { id_token?: string; error?: string };
    if (!res.ok || !body.id_token) throw new Error(`Skjold Cloud godtok ikke innloggingen (${body.error ?? res.status})`);
    const part = body.id_token.split('.')[1];
    let claims: Record<string, unknown>;
    try {
      claims = JSON.parse(Buffer.from(part ?? '', 'base64url').toString()) as Record<string, unknown>;
    } catch {
      throw new Error('Ugyldig svar fra Skjold Cloud');
    }
    const issuers = new Set([oidc.issuer.replace(/\/+$/, ''), (doc.issuer ?? oidc.issuer).replace(/\/+$/, '')]);
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!issuers.has(String(claims.iss ?? '').replace(/\/+$/, ''))) throw new Error('Innloggingen kom fra feil utsteder');
    if (!aud.includes(oidc.client_id)) throw new Error('Innloggingen var ikke for denne serveren');
    if (typeof claims.exp !== 'number' || claims.exp * 1000 < Date.now() - 60_000) throw new Error('Innloggingen er utløpt');
    if (claims.nonce !== nonce) throw new Error('Innloggingen stemmer ikke (nonce)');
    if (typeof claims.sub !== 'string' || !claims.sub) throw new Error('Innloggingen mangler konto');
    husk?.({ refresh_token: body.refresh_token, access_token: body.access_token, expires_in: body.expires_in, scope: body.scope });
    return {
      sub: claims.sub,
      email: typeof claims.email === 'string' ? claims.email : undefined,
      name: typeof claims.name === 'string' ? claims.name : undefined,
      picture: typeof claims.picture === 'string' ? claims.picture : undefined,
      sid: typeof claims.sid === 'string' && claims.sid ? claims.sid : undefined,
      skjold: lesSkjoldClaims(claims),
    };
  }
}
