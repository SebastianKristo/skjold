// Lokalt nett og vilkår for backup (ren logikk, uten React Native, så den kan testes).

/** `unknown` = kunne ikke lese nettet; `other` = VPN, Bluetooth o.l. (ikke Wi-Fi). */
export type NettType = 'wifi' | 'ethernet' | 'cellular' | 'other' | 'none' | 'unknown';

// Når Expo oppgir mobilnett eller VPN, kan systemet kjenne den faktiske Wi-Fi-ruten.
export async function aktivTransport(type: NettType, les: () => Promise<NettType>): Promise<NettType> {
  if (type === 'none' || type === 'wifi' || type === 'ethernet') return type;
  const aktiv = await les().catch(() => 'unknown' as const);
  return aktiv === 'unknown' ? type : aktiv;
}

// En alternativ Wi-Fi-rute gjelder kun backup med mobildata sperret på selve forespørselen.
// Behold standardruten for resten av appen.
export async function backupNett(nett: NettType, wifiOnly: boolean, harWifiRute: () => Promise<boolean>): Promise<NettType> {
  if (!wifiOnly || nett === 'wifi' || nett === 'ethernet') return nett;
  return await harWifiRute().catch(() => false) ? 'wifi' : nett;
}

/** Over dette går opplastingen ikke gjennom Skjold Cloud (Cloudflare tar høyst 100 MB per forespørsel). */
export const FJERN_MAKS_BYTE = 95 * 1024 * 1024;

/** Ventetid for å prøve en lokal adresse. */
export const LOKAL_TIMEOUT_MS = 1500;

const trim = (u: string) => u.trim().replace(/\/+$/, '');

/** Vertsnavnet uten port: «http://192.168.1.20:2283» → «192.168.1.20». */
export function vert(url: string): string {
  const m = /^[a-z]+:\/\/(\[[^\]]+\]|[^/:?#]+)/i.exec(url.trim());
  return m ? m[1].toLowerCase() : '';
}

/** Adresse på hjemmenettet: privat IPv4 (10/8, 172.16/12, 192.168/16) eller *.local. */
export function erLokalUrl(url: string): boolean {
  const h = vert(url);
  if (!h) return false;
  if (/\.local$/.test(h)) return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(h);
  if (!m) return false;
  const a = Number(m[1]);
  const b = Number(m[2]);
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

/**
 * Adressene appen skal prøve på hjemmenettet, de beste først: det serveren melder (GET /api/server), og
 * serveradressen selv hvis du logget inn med en lokal adresse. Bare http/https, uten duplikater.
 */
export function kandidater(serverUrl: string, fraServer: readonly string[]): string[] {
  const alle = [...fraServer, ...(erLokalUrl(serverUrl) ? [serverUrl] : [])].map(trim).filter((u) => /^https?:\/\/[^/\s]+$/i.test(u));
  return [...new Set(alle)];
}

/**
 * Velg adressen som svarte: den første kandidaten (i rekkefølge) der helsesjekken var samme server.
 * `svar[i]` er server_id fra kandidat i, eller null hvis den ikke svarte.
 */
export function velgLokal(kand: readonly string[], svar: readonly (string | null | undefined)[], serverId: string | null, serverUrl: string): string | null {
  for (let i = 0; i < kand.length; i++) {
    const id = svar[i];
    if (id == null) continue;
    // ID-en må stemme. Uten kjent ID (eldre server) godtas bare adressen du logget inn med.
    if (serverId ? id === serverId : kand[i] === trim(serverUrl)) return kand[i];
  }
  return null;
}

/**
 * Samme fil via serveradressen: «http://192.168.1.20:2283/api/assets/x/thumb» → «https://bilder.eksempel.no/api/assets/x/thumb».
 * Null når adressen ikke gikk til hjemmenettet (da er det ingenting å falle tilbake til).
 */
export function tilServerAdresse(uri: string, lokal: string | null, serverUrl: string): string | null {
  if (!lokal || !serverUrl || lokal === serverUrl || !uri.startsWith(`${lokal}/`)) return null;
  return serverUrl + uri.slice(lokal.length);
}

/**
 * Nøkkelen i bildebufferen: alltid serveradressen + stien, så et bilde hentet hjemme og ute er det samme,
 * mens to ulike servere aldri deler nøkkel.
 */
export function bufferNokkel(uri: string, lokal: string | null, serverUrl: string): string | undefined {
  if (!serverUrl) return undefined;
  if (uri.startsWith(`${serverUrl}/`)) return uri;
  return tilServerAdresse(uri, lokal, serverUrl) ?? undefined;
}

/** Hvilken adresse brukes nå, til visning: «Lokalt: 192.168.1.20» eller «Via Skjold Cloud». */
export function adresseTekst(lokal: string | null, serverUrl: string): string {
  if (lokal) return `Lokalt: ${vert(lokal)}`;
  const h = vert(serverUrl);
  if (!h) return 'Ingen server';
  if (erLokalUrl(serverUrl)) return `Lokalt: ${h}`;
  return `Via ${h}`;
}

export interface Vilkar {
  wifiOnly: boolean;
  localOnly: boolean;
  chargingOnly: boolean;
  /** Bruk lokalt nett når mulig. */
  useLocal: boolean;
  nett: NettType;
  /** Lokal adresse som svarte (samme server), eller null. */
  lokal: string | null;
  /** null = ukjent. */
  lader: boolean | null;
}

/** Hvorfor backupen må vente, eller null hvis den kan kjøre. */
export function hindring(v: Vilkar): string | null {
  if (v.nett === 'none') return 'Venter på nett';
  if (v.wifiOnly && v.nett !== 'wifi' && v.nett !== 'ethernet') return 'Venter på Wi-Fi';
  if (v.localOnly && !v.lokal) return 'Venter på lokalt nett';
  if (v.chargingOnly && v.lader === false) return 'Venter på lading';
  return null;
}

/** Adressen opplastingen skal gå til. */
export function opplastingsAdresse(serverUrl: string, lokal: string | null, useLocal: boolean): string {
  return useLocal && lokal ? lokal : serverUrl;
}

/**
 * Skal filen vente til telefonen er hjemme? Store filer går ikke gjennom Skjold Cloud (Cloudflare, 100 MB).
 * Bare når en lokal adresse finnes å vente på; uten den prøver vi likevel.
 */
export function ventPaLokal(bytes: number | null | undefined, viaLokal: boolean, harLokaleAdresser: boolean): boolean {
  return !viaLokal && harLokaleAdresser && (bytes ?? 0) > FJERN_MAKS_BYTE;
}

export interface StatusInn {
  enabled: boolean;
  state: 'idle' | 'checking' | 'running' | 'waiting' | 'done' | 'error' | 'off';
  message: string | null;
  total: number;
  backedUp: number;
  remaining: number;
  /** Store filer som venter på lokalt nett. */
  deferred?: number;
}

/** Overskriften for backupen: «Tar vare på 3 av 120», «Alt er tatt vare på», «Venter på Wi-Fi» … */
export function statusTekst(b: StatusInn): string {
  if (!b.enabled || b.state === 'off') return 'Backup er av';
  if (b.state === 'running') return b.total ? `Tar vare på ${Math.min(b.backedUp + 1, b.total)} av ${b.total}` : 'Laster opp …';
  if (b.state === 'checking') return b.backedUp && b.remaining ? `Sjekker biblioteket · ${b.backedUp} av ${b.total} bekreftet` : 'Ser etter nye bilder …';
  if (b.state === 'waiting') return b.message ?? 'Venter';
  if (b.state === 'error') return 'Noe gikk galt';
  if (b.remaining > 0) {
    if (b.deferred && b.deferred >= b.remaining) return 'Venter på lokalt nett';
    return `${b.remaining} venter`;
  }
  if (b.total > 0 || b.state === 'done') return 'Alt er tatt vare på';
  return 'Klar';
}

/** Skal appen spørre «Ta vare på bildene automatisk?» Bare én gang, på telefon, og bare hvis backup er av. */
export function skalTilbyBackup(o: { platform: string; loggedIn: boolean; tilbudt: boolean; enabled: boolean }): boolean {
  return o.platform !== 'web' && o.loggedIn && !o.tilbudt && !o.enabled;
}

/** Kjør bare én gang etter en serie endringer (biblioteket endres ofte flere ganger på rad). */
export function debounce<A extends unknown[]>(fn: (...a: A) => void, ms: number) {
  let t: ReturnType<typeof setTimeout> | null = null;
  const f = (...a: A) => {
    if (t) clearTimeout(t);
    t = setTimeout(() => { t = null; fn(...a); }, ms);
  };
  f.cancel = () => { if (t) clearTimeout(t); t = null; };
  return f;
}

/** En runde tilhører nettet den startet på, også ved Wi-Fi → mobil → Wi-Fi. */
export function nettvakt(stopp: () => void) {
  let versjon = 0;
  return {
    start() {
      const min = versjon;
      return () => versjon !== min;
    },
    bytt() {
      versjon++;
      stopp();
    },
  };
}

export function ventetekst(melding: string, nett: NettType) {
  if (melding !== 'Venter på Wi-Fi') return melding;
  if (nett === 'cellular') return 'Mobilnett er aktivt. Venter på Wi-Fi.';
  if (nett === 'wifi' || nett === 'ethernet') return 'Nett tilkoblet. Sjekker backup …';
  if (nett === 'none') return 'Venter på nett';
  return 'Kan ikke bekrefte Wi-Fi. Sjekker igjen …';
}
