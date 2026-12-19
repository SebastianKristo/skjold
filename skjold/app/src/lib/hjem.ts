// Skjold-hjem (docs/SKJOLD_HJEM.md): steder i skyen, stedsvelger og relé når en enhet ikke nås på LAN.
// Web-UI servert fra skyen bruker relative stier og nettleserens Access-informasjonskapsel. Fra en enhets eget
// web-UI (annen origin) prøves sky-adressen med credentials: 'include' – virker bare hvis skyen tillater CORS
// for den origin-en; ellers vises «Logg inn på Skjold-hjem» som åpner skyen i en ny fane.
import { signal } from '@preact/signals';
import { ApiError, getBase, isAccessBlock, isNative, isRelayBase, probe, setBase, settFraSkyen } from './api';
import { loadSettings, reconnect } from './store';
import type { Vedlikehold } from './vedlikehold';

export const SKY_DEFAULT = 'https://hjem.skjold-lab.com';
/** Adressen skyen hadde før skjold-lab.com. Web-UI-et som åpnes derfra skal fortsatt virke. */
const SKY_GAMMEL = 'https://skjold-styring.smarthjemexperten.no';
const SKY_KEY = 'skjold-sky-url', STED_KEY = 'skjold-sted', LAN_KEY = 'skjold-lan-host', PICK_KEY = 'skjold-sted-enhet:';

/** `egen` = kontoens skjulte «Uten hjem» (vises ikke som et hjem). `familie` = delt med deg via familien. */
export interface Sted { id: string; navn: string; rolle: 'eier' | 'medlem'; enheter: number; online: number | boolean; hoved?: string; reserve?: string[]; autoLegg?: boolean; egen?: boolean; familie?: boolean }
/** En enhet i «Uten hjem» (GET /api/hjem/uten-hjem). */
export interface UtenHjemEnhet { id: string; navn: string; produkt: string; rom?: string; online: boolean; lagtTil?: number }
export interface Medlem { epost: string; rolle: 'eier' | 'medlem'; familie?: boolean; navn?: string; bilde?: string }
/** Svar fra POST /api/hjem/kobl-ny. */
export interface NyKobling { kode: string; utloper: number | string; sted: string; stedNavn: string; egen: boolean }
/** Brukes som `til` når en enhet flyttes til «Uten hjem». */
export const UTEN_HJEM = 'uten-hjem';
export interface Enhet {
  id: string; navn: string; produkt: string; rom?: string; online: boolean; aktivHoved: boolean; hoved: boolean;
  reserveNr: number | null; lan?: unknown; sist?: number;
}

const ls = {
  get: (k: string): string => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } },
  set: (k: string, v: string): void => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* ignore */ } }
};

/** Hjemmene dine (uten det skjulte «Uten hjem»). */
export const steder = signal<Sted[]>([]);
/** Kontoens «Uten hjem» (bare når det har enheter), og enhetene der. */
export const utenHjem = signal<{ id: string; enheter: UtenHjemEnhet[] } | null>(null);
/** '' = «Dette nettverket» (LAN-oppdagelse som før). */
export const stedId = signal<string>(ls.get(STED_KEY));
export const enheter = signal<Enhet[]>([]);
/** Enheten appen styrer nå i valgt sted. */
export const aktivEnhet = signal<string>('');
export const hjemState = signal<'ukjent' | 'laster' | 'ok' | 'login' | 'feil'>('ukjent');
export const hjemErr = signal('');
/** Skjold Cloud har vedlikehold (fra 503 eller /meg). Lokalt virker alt som før. */
export const vedlikehold = signal<Vedlikehold | null>(null);
/** Kontoen har totrinnsbekreftelse, og denne enheten er ikke bekreftet ennå. */
export const tofaMangler = signal(false);
/** Web-UI-et er servert fra skyen selv (relative stier). */
export const sameOrigin = signal(false);

export function skyUrl(): string { return ls.get(SKY_KEY) || SKY_DEFAULT; }
export function setSkyUrl(u: string): void { const v = u.trim().replace(/\/+$/, ''); ls.set(SKY_KEY, v && v !== SKY_DEFAULT ? (/^https?:\/\//.test(v) ? v : 'https://' + v) : ''); }
export function skyBase(): string { return sameOrigin.value ? '' : skyUrl(); }
const enc = encodeURIComponent;
export function relayBase(sted: string, id: string): string { return `${skyBase()}/api/hjem/steder/${enc(sted)}/enheter/${enc(id)}`; }
export function loginUrl(): string { return skyUrl() + '/inn?neste=%2Fkonto%2F%3Ffra%3Dapp'; }
export function stedNavn(): string {
  if (stedId.value && stedId.value === utenHjem.value?.id) return utenHjem.value.enheter.find((e) => e.id === aktivEnhet.value)?.navn ?? 'Uten hjem';
  return steder.value.find((s) => s.id === stedId.value)?.navn ?? (stedId.value ? 'Sted' : 'Dette nettverket');
}

async function hj<T>(path: string, init?: RequestInit, timeoutMs = 8000): Promise<T> {
  const ctl = new AbortController(); const t = window.setTimeout(() => ctl.abort(), timeoutMs);
  try {
    let r: Response;
    try {
      r = await fetch(skyBase() + path, {
        cache: 'no-store', credentials: sameOrigin.value ? 'same-origin' : 'include', redirect: 'manual', ...init, signal: ctl.signal,
        ...(init?.body ? { headers: { 'Content-Type': 'application/json' } } : {})
      });
    } catch (e) {
      // Fra en annen origin gir Access-omdirigering/CORS bare «Failed to fetch» – behandles som «logg inn»
      if (!sameOrigin.value && !ctl.signal.aborted) throw new ApiError(401, 'Logg inn på Skjold-hjem');
      throw e instanceof Error ? new ApiError(0, ctl.signal.aborted ? 'Tidsavbrudd' : e.message) : e;
    }
    if (isAccessBlock(r)) throw new ApiError(401, 'Logg inn på Skjold-hjem');
    const ct = r.headers.get('content-type') ?? '';
    if (!r.ok) {
      let msg = 'HTTP ' + r.status;
      try {
        const j = (await r.json()) as { error?: string; feil?: string; vedlikehold?: Vedlikehold };
        msg = j.error || j.feil || msg;
        if (r.status === 503 && j.error === 'vedlikehold') { vedlikehold.value = j.vedlikehold ?? { aktiv: true }; msg = 'Skjold Cloud har vedlikehold'; }
        if (r.status === 401 && j.error === '2fa') tofaMangler.value = true;
      } catch { /* ingen JSON */ }
      throw new ApiError(r.status, msg);
    }
    if (!ct.includes('json')) throw new ApiError(401, 'Logg inn på Skjold-hjem');   // HTML = Access-innloggingsside
    if (vedlikehold.value && !path.startsWith('/api/hjem/meg')) vedlikehold.value = null;
    tofaMangler.value = false;
    return (await r.json()) as T;
  } finally { clearTimeout(t); }
}
const body = (method: string, b?: unknown): RequestInit => ({ method, ...(b !== undefined ? { body: JSON.stringify(b) } : {}) });

export const hjem = {
  steder: () => hj<Sted[]>('/api/hjem/steder'),
  nyttSted: (navn: string) => hj<Sted>('/api/hjem/steder', body('POST', { navn })),
  endreSted: (id: string, p: { navn?: string; hoved?: string; reserve?: string[]; autoLegg?: boolean }) => hj<Sted>('/api/hjem/steder/' + enc(id), body('PATCH', p)),
  slettSted: (id: string) => hj<unknown>('/api/hjem/steder/' + enc(id), body('DELETE')),
  enheter: (id: string) => hj<Enhet[]>('/api/hjem/steder/' + enc(id) + '/enheter'),
  kobling: (id: string) => hj<{ kode: string; utloper: number | string }>('/api/hjem/steder/' + enc(id) + '/kobling', body('POST', {})),
  fjernEnhet: (id: string, enhet: string) => hj<unknown>('/api/hjem/steder/' + enc(id) + '/enheter/' + enc(enhet), body('DELETE')),
  medlemmer: (id: string) => hj<{ eier: string; medlemmer: Medlem[] }>('/api/hjem/steder/' + enc(id) + '/medlemmer'),
  /** Del hjemmet. Med `epostInvitasjon` får personen også en e-post med lenke, så hen kan lage konto. */
  inviter: (id: string, epost: string, epostInvitasjon = false) => hj<{ invitasjon?: { sendt: boolean; grunn?: string; lenke?: string } }>('/api/hjem/steder/' + enc(id) + '/medlemmer', body('POST', epostInvitasjon ? { epost, inviter: true } : { epost })),
  /** Kode for en ny enhet i oppsettet. Uten `sted` havner enheten i «Uten hjem». */
  koblNy: (sted?: string) => hj<NyKobling>('/api/hjem/kobl-ny', body('POST', sted ? { sted } : {})),
  utenHjem: () => hj<{ id: string; enheter: UtenHjemEnhet[] }>('/api/hjem/uten-hjem'),
  /** Flytt en enhet til et annet hjem (`til` = sted-id eller UTEN_HJEM). Enheten må være på nett (ellers 409). */
  flytt: (sted: string, id: string, til: string) => hj<{ ok: boolean; til: string; tilNavn: string }>('/api/hjem/steder/' + enc(sted) + '/enheter/' + enc(id) + '/flytt', body('POST', { til })),
  fjernMedlem: (id: string, epost: string) => hj<unknown>('/api/hjem/steder/' + enc(id) + '/medlemmer/' + enc(epost), body('DELETE')),
  nyEier: (id: string, epost: string) => hj<unknown>('/api/hjem/steder/' + enc(id) + '/eier', body('POST', { epost })),
  meg: async () => {
    const m = await hj<{ epost: string; valhalla: boolean; eier: boolean; adminRolle?: 'eier' | 'admin' | 'support' | null; tofa?: boolean; tofaOk?: boolean; vedlikehold?: Vedlikehold | null }>('/api/hjem/meg');
    vedlikehold.value = m.vedlikehold?.aktiv ? m.vedlikehold : null;
    tofaMangler.value = !!m.tofa && !m.tofaOk;
    return m;
  },
  ventende: () => hj<{ rid: string; navn: string; sted: string; t: number; valg: number[] }[]>('/api/hjem/konto/godkjenn/ventende', undefined, 6000),
  godkjenn: (rid: string, svar: number | 'avvis') => hj<{ status: string }>('/api/hjem/konto/godkjenn/' + enc(rid), body('POST', { svar })),
  konto: () => hj<{ navn: string; bilde: string; epost: string }>('/api/hjem/konto')
};

function fail(e: unknown): void {
  if (e instanceof ApiError && e.status === 401) { hjemState.value = 'login'; hjemErr.value = ''; }
  else { hjemState.value = 'feil'; hjemErr.value = e instanceof Error ? e.message : String(e); }
}

/** Hent stedene (og enhetene i valgt sted). Kalles ved oppstart, når menyen åpnes og etter endringer. */
export async function loadSteder(): Promise<void> {
  if (hjemState.value !== 'ok') hjemState.value = 'laster';
  try {
    const svar = await hjem.steder(), l = Array.isArray(svar) ? svar : [];
    steder.value = l.filter((s) => !s.egen); hjemState.value = 'ok'; hjemErr.value = '';
    const egen = l.find((s) => s.egen);
    if (egen) { try { const u = await hjem.utenHjem(); utenHjem.value = { id: u.id || egen.id, enheter: Array.isArray(u.enheter) ? u.enheter : [] }; } catch { utenHjem.value = { id: egen.id, enheter: [] }; } }
    else utenHjem.value = null;
    if (stedId.value) await loadEnheter();
  } catch (e) { fail(e); }
}
export async function loadEnheter(): Promise<void> {
  const id = stedId.value; if (!id) { enheter.value = []; return; }
  try { const l = await hjem.enheter(id); if (stedId.value === id) enheter.value = Array.isArray(l) ? l : []; } catch (e) { fail(e); }
}

/** LAN-adressen skyen kjenner for enheten (`lan`: "ip:port", URL eller {ip,port}). */
export function lanBase(e: Enhet): string | null {
  const l = e.lan as unknown;
  if (!l) return null;
  if (typeof l === 'string') { if (/^https?:\/\//.test(l)) return l.replace(/\/+$/, ''); return 'http://' + (/:\d+$/.test(l) ? l : l + ':8765'); }
  if (typeof l === 'object' && l && 'ip' in l) { const o = l as { ip: string; port?: number }; return `http://${o.ip}:${o.port ?? 8765}`; }
  return null;
}

/** Direkte på LAN hvis enheten svarer innen 1,5 s (ikke fra en https-side – blandet innhold blokkeres), ellers relé. */
export async function baseFor(e: Enhet): Promise<string> {
  const lan = lanBase(e);
  const canHttp = isNative || location.protocol !== 'https:';
  if (lan && canHttp) { const st = await probe(lan, 1500); if (st && (!st.id || st.id === e.id)) return lan; }
  return relayBase(stedId.value, e.id);
}

async function connect(base: string): Promise<void> { setBase(base); reconnect(); await loadSettings(); }

/** Styr en enhet i valgt sted. */
export async function velgEnhet(e: Enhet): Promise<void> {
  aktivEnhet.value = e.id; ls.set(PICK_KEY + stedId.value, e.id);
  await connect(await baseFor(e));
}

/** Bytt sted ('' = Dette nettverket). Valget huskes. */
export async function selectSted(id: string): Promise<void> {
  if (id === stedId.value && (id === '' || enheter.value.length)) return;
  if (!stedId.value) { const b = getBase(); if (!isRelayBase(b)) ls.set(LAN_KEY, b); }
  stedId.value = id; ls.set(STED_KEY, id); enheter.value = []; aktivEnhet.value = '';
  if (!id) { const lan = ls.get(LAN_KEY); setBase(lan || null); reconnect(); await loadSettings(); return; }
  await loadEnheter();
  const list = enheter.value, last = ls.get(PICK_KEY + id);
  const e = list.find((x) => x.id === last) ?? list.find((x) => x.aktivHoved) ?? list.find((x) => x.online) ?? list[0];
  if (e) await velgEnhet(e);
}

/** Styr en enhet som ligger i «Uten hjem» (via kontoens skjulte sted). */
export async function styrUtenHjem(id: string): Promise<void> {
  const u = utenHjem.value; if (!u) return;
  ls.set(PICK_KEY + u.id, id);
  await selectSted(u.id);
  const e = enheter.value.find((x) => x.id === id);
  if (e && aktivEnhet.value !== id) await velgEnhet(e);
}

let started = false;
/** Oppstart: finn ut om vi er servert fra skyen, hent steder og koble til valgt sted. */
export async function startHjem(): Promise<void> {
  if (started) return; started = true;
  if (!isNative && location.protocol.startsWith('http')) {
    if (location.origin === SKY_DEFAULT || location.origin === SKY_GAMMEL || location.origin === skyUrl() || location.pathname.startsWith('/lyd/')) sameOrigin.value = true;
    else {
      try {   // en enhet svarer 404 her; skyen (eller lokal test) svarer med en JSON-liste
        const r = await fetch('/api/hjem/steder', { cache: 'no-store', redirect: 'manual' });
        if (r.ok && (r.headers.get('content-type') ?? '').includes('json')) sameOrigin.value = true;
        else if (isAccessBlock(r)) sameOrigin.value = true;
      } catch { /* ikke skyen */ }
    }
  }
  if (sameOrigin.value) settFraSkyen(true);
  // Lenke fra Skjold Cloud-dashbordet: /lyd/?sted=<id> åpner det hjemmet
  const fraLenke = new URLSearchParams(location.search).get('sted');
  if (fraLenke && /^st_[a-z0-9]+$/i.test(fraLenke)) { stedId.value = fraLenke; ls.set(STED_KEY, fraLenke); }
  await loadSteder();
  // Et valgt hjem som ikke finnes lenger (slettet, eller tilgangen er fjernet): glem det, så et annet kan velges
  if (sameOrigin.value && stedId.value && steder.value.length && !steder.value.some((x) => x.id === stedId.value)) {
    stedId.value = ''; ls.set(STED_KEY, ''); enheter.value = []; if (hjemState.value === 'feil') { hjemState.value = 'ok'; hjemErr.value = ''; }
  }
  if (stedId.value) {
    const list = enheter.value, b = getBase(), last = ls.get(PICK_KEY + stedId.value);
    const e = list.find((x) => x.id === last) ?? list.find((x) => x.aktivHoved) ?? list[0];
    // Var vi på relé eller servert fra skyen: velg beste vei på nytt (LAN hvis den svarer)
    if (e && (isRelayBase(b) || sameOrigin.value || !b)) await velgEnhet(e);
    else if (e) aktivEnhet.value = e.id;
  } else if (sameOrigin.value && steder.value.length) {
    // Skyen har ikke noe «Dette nettverket» – velg første sted
    const first = steder.value[0]; if (first) await selectSted(first.id);
  }
  // Hold online/aktiv-merkene ferske
  window.setInterval(() => { if (stedId.value && document.visibilityState === 'visible' && hjemState.value === 'ok') void loadEnheter(); }, 15000);
}

/** Merket for en enhet i romlista. */
export function rolleMerke(e: Enhet): string {
  return e.hoved ? 'Hoved' : e.reserveNr ? 'Reserve ' + e.reserveNr : '';
}
/** Vis stedsvelgeren som tittel på telefon (bare når Skjold-hjem er i bruk). */
export const visSted = (): boolean => !!stedId.value || steder.value.length > 0 || !!utenHjem.value || sameOrigin.value;
