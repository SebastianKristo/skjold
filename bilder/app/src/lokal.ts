import { useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import { api } from './api';
import { getJson, setJson } from './storage';
import { aktivTransport, kandidater, LOKAL_TIMEOUT_MS, velgLokal, type NettType } from './backup/nett';

// Lokalt nett: når telefonen er på samme nett som serveren, går opplasting (og lesing) rett til serveren hjemme
// i stedet for gjennom Skjold Cloud. Du skriver ikke inn noen adresse: serveren melder adressene sine
// (GET /api/server → local_urls), og appen prøver dem med kort tidsfrist mot /api/health og sjekker at
// server_id er den samme. Det sjekkes på nytt når nettet endres og når appen kommer tilbake i forgrunnen.

const KEY_INFO = 'bilder.lokal.info';
const KEY_INNST = 'bilder.lokal.innstillinger';
// Den lokale adressen du skrev inn (eller som søket fant) i oppsettet. Prøves sammen med adressene serveren melder.
const KEY_MANUELL = 'bilder.lokal.manuell';
let manuell = '';

export interface LokalInnstillinger {
  /** «Bruk lokalt nett når mulig». */
  useLocal: boolean;
}

interface ServerInfo {
  serverUrl: string;
  serverId: string | null;
  localUrls: string[];
}

export interface LokalStatus extends LokalInnstillinger {
  /** Lokal adresse som svarte og er samme server, eller null. */
  aktiv: string | null;
  /** Lokale adresser å prøve (fra serveren). */
  kandidater: string[];
  nett: NettType;
  sjekket: number | null;
  sjekker: boolean;
}

let state: LokalStatus = { useLocal: true, aktiv: null, kandidater: [], nett: 'unknown', sjekket: null, sjekker: false };
let info: ServerInfo | null = null;
const ls = new Set<() => void>();
function update(p: Partial<LokalStatus>) {
  state = { ...state, ...p };
  ls.forEach((l) => l());
}

export const lokal = {
  get status() { return state; },
  subscribe(l: () => void) { ls.add(l); return () => { ls.delete(l); }; },
};

export function useLokal(): LokalStatus {
  return useSyncExternalStore(lokal.subscribe, () => state);
}

let lastet: Promise<void> | null = null;
function ensureLoaded() {
  lastet ??= (async () => {
    const s = await getJson<LokalInnstillinger>(KEY_INNST, { useLocal: true });
    info = await getJson<ServerInfo | null>(KEY_INFO, null);
    manuell = (await getJson<string>(KEY_MANUELL, '')) || '';
    update({ useLocal: s.useLocal !== false });
  })();
  return lastet;
}

export async function setUseLocal(on: boolean) {
  await ensureLoaded();
  update({ useLocal: on });
  await setJson(KEY_INNST, { useLocal: on });
  api.setLocalBase(on ? state.aktiv : null);
  if (on) void sjekkLokal(true);
}

/** Den lokale adressen fra oppsettet («Lokal adresse (hjemme)»), eller ''. */
export async function manuellLokal(): Promise<string> {
  await ensureLoaded();
  return manuell;
}

/** Lagre den lokale adressen fra oppsettet. Tom streng fjerner den. */
export async function settManuellLokal(url: string) {
  await ensureLoaded();
  manuell = url.trim().replace(/\/+$/, '');
  await setJson(KEY_MANUELL, manuell);
  update({ sjekket: null });
}

async function lesNett(): Promise<NettType> {
  if (Platform.OS === 'web') return 'unknown';
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Network = require('expo-network') as typeof import('expo-network');
    const n = await Network.getNetworkStateAsync();
    // Et øyeblikksbilde kan være tomt mens standardruten skifter.
    // Et faktisk frakoblingsvarsel skal fortsatt stoppe opplasting straks.
    const type = nettType(n.type, n.isConnected);
    return bekreftNett(type === 'none' ? 'unknown' : type).then(svar => svar === 'unknown' ? type : svar);
  } catch {
    return bekreftNett('unknown');
  }
}

// Expo kan rapportere mobilnett når den aktive ruten også bruker Wi-Fi.
function bekreftNett(type: NettType) {
  return aktivTransport(type, async () => {
    const { requireOptionalNativeModule } = require('expo-modules-core') as typeof import('expo-modules-core');
    const modul = requireOptionalNativeModule<{ nettTransport?: () => Promise<string> }>('SkjoldDel');
    return nettType(await modul?.nettTransport?.(), undefined);
  });
}

function nettType(type: string | undefined, connected: boolean | undefined): NettType {
  if (connected === false || type === 'NONE') return 'none';
  if (type === 'WIFI') return 'wifi';
  if (type === 'ETHERNET') return 'ethernet';
  if (type === 'CELLULAR') return 'cellular';
  if (!type || type === 'UNKNOWN') return 'unknown';
  return 'other';
}

/** Hent server_id og adressene på hjemmenettet fra serveren (etter innlogging). Eldre servere: bare helsesjekken. */
async function hentInfo(): Promise<ServerInfo | null> {
  if (!api.loggedIn) return null;
  try {
    const r = await api.serverInfo();
    info = { serverUrl: api.serverUrl, serverId: r.serverId, localUrls: r.localUrls };
  } catch {
    if (info?.serverUrl !== api.serverUrl) {
      const h = await api.health(api.serverUrl).catch(() => null);
      info = { serverUrl: api.serverUrl, serverId: h?.serverId ?? null, localUrls: [] };
    }
  }
  await setJson(KEY_INFO, info);
  return info;
}

/** Svar fra helsesjekken: server_id ('' hvis serveren ikke har det), eller null hvis den ikke svarte i tide. */
async function prov(url: string): Promise<string | null> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), LOKAL_TIMEOUT_MS);
  try {
    const res = await fetch(`${url}/api/health`, { signal: ctl.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const j = (await res.json()) as { server_id?: string | null };
    return j?.server_id ?? '';
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

// Egen Wi-Fi-rute for backup når standardruten er mobil. Ikke endre
// adressen resten av appen bruker, og krev samme server som ellers.
export async function lokalForBackup(): Promise<string | null> {
  await ensureLoaded();
  if (!state.useLocal) return null;
  const server = api.serverUrl;
  const urls = info?.serverUrl === server ? info : await hentInfo();
  const kand = kandidater(server, [...(urls?.localUrls ?? []), ...(manuell ? [manuell] : [])]);
  const svar = await Promise.all(kand.map(prov));
  return api.serverUrl === server ? velgLokal(kand, svar, urls?.serverId ?? null, server) : null;
}

let nettversjon = 0;
let pagaar: Promise<string | null> | null = null;

/**
 * Finn den lokale adressen nå (eller bruk svaret fra det siste minuttet). Gir tilbake adressen, eller null.
 * `tving` sjekker på nytt uansett (nettet er endret).
 */
export function sjekkLokal(tving = false): Promise<string | null> {
  if (Platform.OS === 'web') return Promise.resolve(null);
  if (pagaar) return tving ? pagaar.then(() => sjekkLokal()) : pagaar;
  if (!tving && state.sjekket && Date.now() - state.sjekket < 60_000) return Promise.resolve(state.useLocal ? state.aktiv : null);
  const versjon = nettversjon;
  pagaar = (async () => {
    await ensureLoaded();
    if (!api.ready) await api.load();
    update({ sjekker: true });
    try {
      const nett = await lesNett();
      if (!info || info.serverUrl !== api.serverUrl || tving || !state.sjekket) await hentInfo();
      const kand = kandidater(api.serverUrl, [...(info?.localUrls ?? []), ...(manuell ? [manuell] : [])]);
      // Mobildata og ingen nett: hjemmenettet nås ikke (spar tidsfristen).
      const kanNaa = nett !== 'cellular' && nett !== 'none';
      let aktiv: string | null = null;
      if (state.useLocal && kanNaa && kand.length) {
        const svar = await Promise.all(kand.map(prov));
        aktiv = velgLokal(kand, svar, info?.serverId ?? null, api.serverUrl);
      }
      if (versjon !== nettversjon) return null;
      update({ aktiv, kandidater: kand, nett, sjekket: Date.now() });
      api.setLocalBase(state.useLocal ? aktiv : null);
      return state.useLocal ? aktiv : null;
    } finally {
      update({ sjekker: false });
    }
  })().finally(() => { pagaar = null; });
  return pagaar;
}

let sistFeil = 0;
/**
 * Et bilde fra den lokale adressen lastet ikke (du har kanskje gått hjemmefra): sjekk adressen på nytt,
 * men høyst hvert 30. sekund, så mange bilder som feiler samtidig bare gir én sjekk.
 */
export function lokalFeilet() {
  if (Platform.OS === 'web' || Date.now() - sistFeil < 30_000) return;
  sistFeil = Date.now();
  void sjekkLokal(true).catch(() => undefined);
}

/** Nettet slik det er nå (Wi-Fi, mobil …), uten å prøve adressene. */
export async function naavaerendeNett(): Promise<NettType> {
  const versjon = nettversjon;
  const n = await lesNett();
  if (versjon !== nettversjon) return state.nett;
  if (n !== state.nett) {
    // Ikke bruk en adresse fra mobilnettet etter et stille bytte til Wi-Fi.
    nettversjon++;
    api.setLocalBase(null);
    update({ nett: n, aktiv: null, sjekket: null });
  }
  return n;
}

let lytter = false;
/** Sjekk på nytt når nettet endres og når appen kommer i forgrunnen. `etter` kalles når adressen kan ha endret seg. */
export function startLokal(etter?: () => void, vedBytte?: () => void) {
  if (Platform.OS === 'web' || lytter) return;
  lytter = true;
  const sjekk = () => { void sjekkLokal(true).then(() => etter?.()).catch(() => undefined); };
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Network = require('expo-network') as typeof import('expo-network');
    let forrige: NettType | undefined;
    let hendelse = 0;
    Network.addNetworkStateListener(async (e) => {
      const nr = ++hendelse;
      const type = nettType(e.type, e.isConnected);
      const nett = type === 'none' ? type : await bekreftNett(type);
      if (nr !== hendelse || (nett === forrige && nett === state.nett)) return;
      const byttet = forrige !== undefined || nett !== state.nett;
      forrige = nett;
      if (byttet) {
        nettversjon++;
        vedBytte?.();
        api.setLocalBase(null);
        update({ aktiv: null, sjekket: null });
      }
      update({ nett });
      sjekk();
    });
  } catch { /* ikke tilgjengelig */ }
  AppState.addEventListener('change', (st) => { if (st === 'active') sjekk(); });
  // Når du logger inn eller ut: glem den lokale adressen og sjekk på nytt.
  let inne = api.loggedIn;
  api.subscribe(() => {
    if (api.loggedIn === inne) return;
    inne = api.loggedIn;
    info = null;
    update({ aktiv: null, kandidater: [], sjekket: null });
    api.setLocalBase(null);
    if (inne) sjekk();
  });
  sjekk();
}
