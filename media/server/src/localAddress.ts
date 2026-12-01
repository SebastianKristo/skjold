// Lokal adresse (casting og Skjold Cloud): adressen en TV eller en annen maskin på hjemmenettet når serveren på,
// f.eks. http://192.168.1.20:7979.
//
// I Docker i bridge-modus (Unraid) ser serveren bare containerens egne IP-er (172.17.x). Derfor lærer Skjold adressen
// fra Host-headeren når noen åpner Skjold på den lokale adressen: er verten en privat LAN-IPv4 med port, og ikke
// containerens egen, er det Unraid-IP-en med porten som er åpnet ut. Den mest brukte lagres i innstillingene (sjelden:
// når den endres, ellers høyst én gang i timen) og overlever en omstart.
//
// Prioritet i localUrls(): SKJOLD_LOCAL_URLS › «Satt manuelt» (localUrlManual) › lært adresse › nettverkskortene
// (uten Docker-broene når serveren kjører i en container).
import fs from 'node:fs';
import os from 'node:os';
import { config } from './config.js';
import { getSettings, updateSettings } from './settings.js';

export type LocalUrlSource = 'env' | 'manual' | 'learned' | 'interfaces';

export interface OwnInterface {
  address: string;
  netmask: string;
}

const PRIVATE_V4 = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
const DOCKER_RANGE = /^172\.(1[6-9]|2\d|3[01])\./; // Docker-broene (172.17.0.0/16 osv.)
const CGNAT_V4 = /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./; // 100.64.0.0/10 (Tailscale)
const LAN_NAME = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.(local|lan|home\.arpa)$/;

export const HOUR_MS = 3600_000;
/** Et bytte av lært adresse lagres høyst så ofte. */
export const MIN_CHANGE_MS = 60_000;

// ───────────────────────────── Rene hjelpere

function v4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const v = Number(p);
    if (v > 255) return null;
    n = n * 256 + v;
  }
  return n;
}

export const isIPv4 = (h: string) => v4ToInt(h) !== null;
export const isCgnatV4 = (h: string) => isIPv4(h) && CGNAT_V4.test(h);

function inSubnet(ip: string, net: OwnInterface): boolean {
  const a = v4ToInt(ip);
  const b = v4ToInt(net.address);
  const m = v4ToInt(net.netmask);
  if (a === null || b === null || m === null) return false;
  return (a & m) >>> 0 === (b & m) >>> 0;
}

/** Normaliserer en kommaliste med adresser (`http(s)://vert[:port]`). Ugyldige oppføringer kommer i `invalid`. */
export function parseUrlList(text: string): { urls: string[]; invalid: string[] } {
  const urls: string[] = [];
  const invalid: string[] = [];
  for (const raw of text.split(',').map((u) => u.trim()).filter(Boolean)) {
    const u = raw.replace(/\/+$/, '');
    if (/^https?:\/\/[^\s/?#]+$/i.test(u)) {
      try {
        const p = new URL(u);
        urls.push(`${p.protocol}//${p.host}`);
        continue;
      } catch {
        /* ugyldig */
      }
    }
    invalid.push(raw);
  }
  return { urls: [...new Set(urls)], invalid };
}

/**
 * Klienten må selv stå på et privat nett (LAN, VPN, Docker-broen) for at Host-headeren skal læres – en forespørsel fra
 * internett kan ikke sette serverens lokale adresse.
 */
export function isLocalClient(ip: string | undefined | null): boolean {
  if (!ip) return false;
  let h = ip.trim().toLowerCase();
  if (h.startsWith('::ffff:')) h = h.slice(7);
  if (isIPv4(h)) return PRIVATE_V4.test(h) || CGNAT_V4.test(h) || h.startsWith('127.') || h.startsWith('169.254.');
  return h === '::1' || /^f[cd][0-9a-f]{2}:/.test(h) || h.startsWith('fe80:');
}

/**
 * Adressen Host-headeren peker på, hvis det er en adresse på hjemmenettet som andre maskiner kan bruke:
 * - privat IPv4 (10/8, 172.16/12, 192.168/16) med port, ikke en av containerens egne IP-er og ikke i et Docker-nett
 *   containeren selv står i (gatewayen 172.17.0.1 o.l.) → `kind: 'ip'`
 * - et vertsnavn som slutter på .local, .lan eller .home.arpa, med port → `kind: 'name'` (reserve: Chromecast slår ofte
 *   ikke opp mDNS-navn)
 * Loopback, 100.64/10 (Tailscale), offentlige navn og adresser uten port gir null.
 */
export function lanBaseFromHost(host: string | undefined | null, protocol: string, own: OwnInterface[]): { url: string; kind: 'ip' | 'name' } | null {
  if (!host) return null;
  const m = /^([a-z0-9.-]+):(\d{1,5})$/.exec(host.trim().toLowerCase());
  if (!m) return null;
  const h = m[1]!;
  const port = Number(m[2]);
  if (!port || port > 65535) return null;
  const proto = protocol === 'https' ? 'https' : 'http';
  if (isIPv4(h)) {
    if (!PRIVATE_V4.test(h)) return null;
    if (own.some((o) => o.address === h)) return null;
    if (own.some((o) => DOCKER_RANGE.test(o.address) && inSubnet(h, o))) return null;
    return { url: `${proto}://${h}:${port}`, kind: 'ip' };
  }
  if (LAN_NAME.test(h)) return { url: `${proto}://${h}:${port}`, kind: 'name' };
  return null;
}

/** Ranger nettverkskortenes adresser: 192.168 › 10 › 172.16/12 (ofte Docker-broer – hoppes over i en container). */
export function rankLanUrls(urls: string[], inContainer: boolean): string[] {
  const score = (u: string) => {
    let h = '';
    try {
      h = new URL(u).hostname;
    } catch {
      return -1;
    }
    if (h.startsWith('192.168.')) return 3;
    if (h.startsWith('10.')) return 2;
    if (DOCKER_RANGE.test(h)) return inContainer ? -1 : 1;
    return 0;
  };
  return urls.filter((u) => /^https?:\/\//i.test(u) && score(u) >= 0).sort((a, b) => score(b) - score(a));
}

/** Velger adressen etter prioriteten. Ren – alle kildene kommer inn som argumenter. */
export function pickLocalUrls(src: { env?: string | null; manual?: string | null; learned?: string[] | null; interfaces: string[] }): { urls: string[]; source: LocalUrlSource | null } {
  const env = parseUrlList(src.env?.trim() ?? '').urls;
  if (env.length) return { urls: env, source: 'env' };
  const manual = parseUrlList(src.manual?.trim() ?? '').urls;
  if (manual.length) return { urls: manual, source: 'manual' };
  const learned = (src.learned ?? []).filter((u) => /^https?:\/\/[^\s/]+$/i.test(u));
  if (learned.length) return { urls: learned, source: 'learned' };
  if (src.interfaces.length) return { urls: src.interfaces, source: 'interfaces' };
  return { urls: [], source: null };
}

// ───────────────────────────── Læring

interface Seen {
  kind: 'ip' | 'name';
  n: number;
  last: number;
}

export interface LearnerOptions {
  own: () => OwnInterface[];
  persist: (urls: string[], at: string) => void;
  now?: () => number;
  /** Det som er lagret fra før (overlever en omstart). */
  initial?: { urls: string[]; at: string | null };
}

/**
 * Teller adressene klientene bruker hjemme. Den mest brukte IP-en (og det mest brukte .local-navnet som reserve) lagres –
 * når den endres (høyst hvert minutt) eller én gang i timen. Tellerne halveres hver time, så en ny adresse (DHCP)
 * tar over etter en stund. Ved likt antall beholdes den som er lagret; ellers vinner den siste.
 */
export class LocalAddressLearner {
  private seen = new Map<string, Seen>();
  private saved: string[];
  private savedAt: number;
  private changedAt = 0;
  private lastDecay: number;
  private readonly now: () => number;

  constructor(private readonly opts: LearnerOptions) {
    this.now = opts.now ?? Date.now;
    this.saved = opts.initial?.urls ?? [];
    const at = opts.initial?.at ? Date.parse(opts.initial.at) : NaN;
    this.savedAt = Number.isFinite(at) ? at : 0;
    this.lastDecay = this.now();
    const t = Number.isFinite(at) ? at : 0;
    for (const u of this.saved) {
      let host = '';
      try {
        host = new URL(u).hostname;
      } catch {
        continue;
      }
      this.seen.set(u, { kind: isIPv4(host) ? 'ip' : 'name', n: 1, last: t });
    }
  }

  /** Lagret adresse (best først: IP, så navn). */
  get stored(): string[] {
    return [...this.saved];
  }

  /** Den beste IP-en og det beste navnet akkurat nå. */
  best(): string[] {
    const pick = (kind: 'ip' | 'name') => {
      let top: [string, Seen] | null = null;
      for (const e of this.seen) {
        if (e[1].kind !== kind) continue;
        if (!top || e[1].n > top[1].n || (e[1].n === top[1].n && e[1].last > top[1].last)) top = e;
      }
      if (!top) return null;
      // Likt antall: behold den lagrede (ingen veksling fram og tilbake mellom to adresser)
      const kept = this.saved.find((u) => this.seen.get(u)?.kind === kind);
      if (kept && kept !== top[0] && this.seen.get(kept)!.n >= top[1].n) return kept;
      return top[0];
    };
    return [pick('ip'), pick('name')].filter((u): u is string => !!u);
  }

  /** Én forespørsel. Billig: ingen lagring unntatt når adressen endres eller det har gått en time. Gir true når den lagret. */
  observe(host: string | undefined | null, protocol: string, clientIp: string | undefined | null): boolean {
    if (!host || !isLocalClient(clientIp)) return false;
    const hit = lanBaseFromHost(host, protocol, this.opts.own());
    if (!hit) return false;
    const t = this.now();
    const hours = Math.floor((t - this.lastDecay) / HOUR_MS);
    if (hours > 0) {
      const f = 2 ** -Math.min(hours, 30);
      for (const [k, v] of this.seen) {
        v.n *= f;
        if (v.n < 0.25 && !this.saved.includes(k)) this.seen.delete(k);
      }
      this.lastDecay += hours * HOUR_MS;
    }
    const s = this.seen.get(hit.url);
    if (s) {
      s.n += 1;
      s.last = t;
    } else this.seen.set(hit.url, { kind: hit.kind, n: 1, last: t });

    const next = this.best();
    const changed = next.join(',') !== this.saved.join(',');
    const due = changed ? t - this.changedAt >= MIN_CHANGE_MS || !this.saved.length : t - this.savedAt >= HOUR_MS;
    if (!due) return false;
    if (changed) this.changedAt = t;
    this.saved = next;
    this.savedAt = t;
    this.opts.persist(next, new Date(t).toISOString());
    return true;
  }
}

// ───────────────────────────── Serveren

let inContainer: boolean | null = null;
/** Kjører vi i Docker / Podman? */
export const containerized = () => (inContainer ??= fs.existsSync('/.dockerenv') || fs.existsSync('/run/.containerenv'));

let ownCache: { at: number; list: OwnInterface[] } | null = null;
/** Serverens egne IPv4-adresser (alle nettverkskort), bufret ett minutt. */
export function ownInterfaces(): OwnInterface[] {
  if (ownCache && Date.now() - ownCache.at < 60_000) return ownCache.list;
  const list: OwnInterface[] = [];
  for (const l of Object.values(os.networkInterfaces())) {
    for (const a of l ?? []) if (a.family === 'IPv4') list.push({ address: a.address, netmask: a.netmask });
  }
  ownCache = { at: Date.now(), list };
  return list;
}

/** Nettverkskortenes private adresser `http://<ip>:<port>` (uten Docker-broene i en container), best først. */
export function interfaceUrls(): string[] {
  const urls = ownInterfaces()
    .filter((a) => PRIVATE_V4.test(a.address))
    .map((a) => `http://${a.address}:${config.port}`);
  return rankLanUrls([...new Set(urls)], containerized());
}

let learner: LocalAddressLearner | null = null;
function serverLearner() {
  if (learner) return learner;
  const s = getSettings();
  learner = new LocalAddressLearner({
    own: ownInterfaces,
    persist: (urls, at) => updateSettings({ localUrlLearned: urls, localUrlLearnedAt: at }, { internal: true }),
    initial: { urls: Array.isArray(s.localUrlLearned) ? s.localUrlLearned : [], at: s.localUrlLearnedAt || null },
  });
  return learner;
}

/** Fra onRequest-kroken i index.ts. Kaster aldri. */
export function observeRequest(host: string | undefined | null, protocol: string, clientIp: string | undefined | null) {
  try {
    serverLearner().observe(host, protocol, clientIp);
  } catch {
    /* læringen skal aldri stoppe en forespørsel */
  }
}

/** Glem det lærte i minnet (tester, og når innstillingene nullstilles). */
export function _resetLearner() {
  learner = null;
}

export interface LocalAddressInfo {
  /** Den beste adressen (den første i `urls`), eller null. */
  url: string | null;
  urls: string[];
  source: LocalUrlSource | null;
  learned: { urls: string[]; at: string | null };
  manual: string;
  /** SKJOLD_LOCAL_URLS er satt og går foran alt annet. */
  env: boolean;
  interfaces: string[];
}

export function localAddressInfo(): LocalAddressInfo {
  const s = getSettings();
  const env = process.env.SKJOLD_LOCAL_URLS?.trim() || '';
  const learned = Array.isArray(s.localUrlLearned) ? s.localUrlLearned : [];
  const interfaces = interfaceUrls();
  const { urls, source } = pickLocalUrls({ env, manual: s.localUrlManual, learned, interfaces });
  return {
    url: urls[0] ?? null,
    urls,
    source,
    learned: { urls: learned, at: s.localUrlLearnedAt || null },
    manual: s.localUrlManual ?? '',
    env: !!parseUrlList(env).urls.length,
    interfaces,
  };
}

/** Lokale adresser `http://<ip>:<port>`, best først – brukes av casting, Skjold Cloud og Sonarr/Radarr-webhooken. */
export function localUrls(): string[] {
  return localAddressInfo().urls;
}
