// Global tilstand (Preact signals): status-polling, innstillinger, navigasjon.
import { signal, computed, effect, type ReadonlySignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { api, ApiError, coverUrl, logoUrl, credFor, getBase, needsHost, productOf, utenEnhet, type Status, type InputId } from './api';
import { DEF, defaultEq, mergeSettings, type Settings, type EqProfiles, type EqSource } from './settings';

export type Page = 'lms' | 'home' | 'play' | 'eq' | 'radio' | 'rooms' | 'settings' | 'lib' | 'grp' | 'int' | 'plug' | 'ma' | 'kass' | 'vinyl' | 'quiz' | 'abs' | 'qhist';
export interface Route { page: Page; cat?: string }

export const status = signal<Status | null>(null);
export const online = signal<boolean>(false);
export const lastError = signal<string>('');
export const route = signal<Route>({ page: typeof location !== 'undefined' && location.hash.startsWith('#sanglek') ? 'quiz' : 'home' });
export const fullPlayer = signal<boolean>(false);          // telefon: fullskjerm-spiller
const hash = typeof location !== 'undefined' ? location.hash : '';
const welcomed = (() => { try { return localStorage.getItem('skjold-welcomed') === '1'; } catch { return true; } })();
/** welcome = intro + velkomstside (første start i appen), find = oppsett 1, setup = oppsett 2–4, rost = legg til Skjold Røst, app = appen. */
const bareLyrion = (() => { try { return !!localStorage.getItem('skjold-lms-direkte'); } catch { return false; } })();   // appen brukes bare som Lyrion-fjernkontroll
export const mode = signal<'welcome' | 'find' | 'setup' | 'rost' | 'enhetwifi' | 'lyrion' | 'app'>(hash === '#velkommen' ? 'welcome' : hash === '#finn' ? 'find' : hash === '#oppsett' ? 'setup' : hash === '#rost' ? 'rost' : hash === '#lyrion' ? 'lyrion' : needsHost() ? (bareLyrion ? 'lyrion' : welcomed ? 'find' : 'welcome') : 'app');
export function leaveWelcome(): void { try { localStorage.setItem('skjold-welcomed', '1'); } catch { /* ignore */ } mode.value = needsHost() || hash === '#velkommen' ? 'find' : 'app'; }
/** Fullskjermspilleren: køen vises i stedet for omslaget / kildevalget er åpent. */
export const queueOpen = signal(false);
export const srcOpen = signal(false);
export const settings = signal<Settings>({ ...DEF, eq: defaultEq() });
export const settingsSource = signal<'api' | 'local' | 'none'>('none');
export const toast = signal<string>('');
/** Nøkler daemonen faktisk bruker (GET /api/settings → applied). Resten lagres bare. */
export const applied = signal<string[]>([]);
/** Nøkler daemonen ikke kjenner (forkastes av POST) – lagres lokalt på denne enheten. */
export const localOnly = signal<string[]>([]);

const LOCAL_KEY = 'skjold-settings-local';
let toastT = 0;
export function showToast(msg: string, ms = 2600): void {
  toast.value = msg; clearTimeout(toastT); toastT = window.setTimeout(() => (toast.value = ''), ms);
}

// ---------- navigasjon med historikk (tilbake-sveip, nettleserens/musens tilbake-knapp går ett nivå opp i appen) ----------
// Hver side (go), fullskjermspilleren (openFull) og hvert undernivå på en side (album, spilleliste, NRK-serie, plugin,
// «Legg til kanal» … – se trackSub/useSub) får sin egen oppføring i historikken. Tilbake lukker det øverste nivået
// i stedet for å sende deg ut av siden.
interface NavState { skjold: true; page: Page; cat?: string; full: boolean; sub?: number }
const subs: { id: number; close: () => void }[] = [];   // åpne undernivåer, nederst først
let subSeq = 0, ignorePops = 0, popping = false;
const navState = (): NavState => ({ skjold: true, page: route.value.page, ...(route.value.cat ? { cat: route.value.cat } : {}), full: fullPlayer.value, ...(subs.length ? { sub: subs.length } : {}) });
function pushNav(): void { try { history.pushState(navState(), ''); } catch { /* ignore */ } }
/** Lukk alle undernivåer uten å gå i historikken (ny side via go). */
function dropSubs(): void { popping = true; try { while (subs.length) subs.pop()!.close(); } finally { popping = false; } }
/** Et undernivå åpnes: ny oppføring i historikken. `close` kalles når brukeren går tilbake. */
function subOpen(close: () => void): number { const id = ++subSeq; subs.push({ id, close }); pushNav(); return id; }
/** Undernivået ble lukket i appen (egen tilbake-/lukk-knapp): fjern oppføringen(e) fra historikken også. */
function subClose(id: number): void {
  if (popping) return;
  const i = subs.findIndex((x) => x.id === id);
  if (i < 0) return;
  const n = subs.length - i;
  subs.splice(i);
  ignorePops++;
  try { history.go(-n); } catch { ignorePops--; }
}
/** Gjør et signal til et undernivå: åpent når verdien er «sann», lukkes med `close` ved tilbake. */
export function trackSub(sig: ReadonlySignal<unknown>, close: () => void): void {
  let id = 0;
  effect(() => {
    const open = !!sig.value;
    if (open && !id) id = subOpen(() => { id = 0; close(); });
    else if (!open && id) { const x = id; id = 0; subClose(x); }
  });
}
/** Samme som trackSub, for lokal tilstand i en komponent. */
export function useSub(open: boolean, close: () => void): void {
  const id = useRef(0), cl = useRef(close);
  cl.current = close;
  useEffect(() => {
    if (open && !id.current) id.current = subOpen(() => { id.current = 0; cl.current(); });
    else if (!open && id.current) { const x = id.current; id.current = 0; subClose(x); }
  }, [open]);
  useEffect(() => () => { if (id.current) { const x = id.current; id.current = 0; subClose(x); } }, []);
}
export function go(page: Page, cat?: string): void {
  const same = route.value.page === page && route.value.cat === cat && !fullPlayer.value && !subs.length;
  dropSubs();
  route.value = cat ? { page, cat } : { page };
  fullPlayer.value = false;
  if (!same) pushNav();
  // En ny side (eller en ny innstillingskategori, som Oppdatering) starter alltid øverst – også på PC, der siden ellers
  // åpnet like langt ned som den forrige var rullet. Blir man på samme side (valg i innstillingene), står den stille.
  if (!same && typeof window !== 'undefined') {
    window.scrollTo({ top: 0 });
    requestAnimationFrame(() => { window.scrollTo({ top: 0 }); for (const el of document.querySelectorAll<HTMLElement>('main.main, .scroll')) el.scrollTop = 0; });
  }
}
export function openFull(): void { if (!fullPlayer.value) { fullPlayer.value = true; pushNav(); } }
/** Lukk fullskjermspilleren: gå tilbake i historikken hvis den ble åpnet med openFull, ellers bare lukk. */
export function closeFull(): void {
  if (!fullPlayer.value) return;
  const st = history.state as NavState | null;
  if (st?.skjold && st.full) history.back(); else fullPlayer.value = false;
}
/** Er vi på «rot» (Hjem uten noe åpent)? Brukes av Android-tilbakeknappen for å avslutte appen der. */
export function atRoot(): boolean { return route.value.page === 'home' && !fullPlayer.value && !subs.length; }
if (typeof window !== 'undefined') {
  // Last på nytt (F5, eller mobilnettleseren kastet fanen): bli på siden du var på i stedet for å havne på Hjem
  try {
    const st0 = history.state as NavState | null;
    if (st0?.skjold && st0.page && !location.hash.startsWith('#sanglek')) route.value = st0.cat ? { page: st0.page, cat: st0.cat } : { page: st0.page };
  } catch { /* ignore */ }
  try { history.replaceState(navState(), ''); } catch { /* ignore */ }
  window.addEventListener('popstate', (e) => {
    if (ignorePops > 0) { ignorePops--; return; }   // vi gikk selv tilbake fordi et undernivå ble lukket i appen
    const st = e.state as NavState | null;
    const depth = st?.skjold ? st.sub ?? 0 : 0;
    popping = true;
    try { while (subs.length > depth) subs.pop()!.close(); } finally { popping = false; }
    if (st?.skjold) {
      route.value = st.cat ? { page: st.page, cat: st.cat } : { page: st.page };
      fullPlayer.value = st.full;
    } else { route.value = { page: 'home' }; fullPlayer.value = false; }
  });
}

// ---------- synk med forsterkeren ----------
// Brukerens siste handling «holdes» en kort stund: status som kommer inn (polling, SSE, svar på eldre POST) og som
// ennå ikke viser endringen, overstyres så knapper og volum ikke hopper tilbake. Holdet slippes straks status er enig.
const holds = new Map<string, { v: unknown; until: number }>();
export function hold(patch: Partial<Status>, ms = 1500): void {
  const until = Date.now() + ms;
  for (const [k, v] of Object.entries(patch)) holds.set(k, { v, until });
  if ('playing' in patch) holds.set('paused', { v: !patch.playing, until });
}
/** Ta imot status fra forsterkeren (polling, /api/events eller svar på en handling). */
export function applyStatus(incoming: Status): void {
  const now = Date.now();
  const s = { ...incoming } as unknown as Record<string, unknown>;
  for (const [k, h] of holds) {
    if (now > h.until || JSON.stringify(s[k]) === JSON.stringify(h.v)) { if (now > h.until) holds.delete(k); continue; }
    s[k] = h.v;
  }
  // Kanallogo fra Skjold (/api/logo) foran Lyrion-/eksterne bildeadresser, som ofte ikke kan nås fra nettleseren
  const rn = s['radio_now'] as { logo?: string; image?: string } | null | undefined;
  if (rn && rn.logo) s['radio_now'] = { ...rn, image: logoUrl(rn.logo) };
  status.value = s as unknown as Status; online.value = true; failures = 0; lastError.value = '';
}

let timer = 0, inflight: string | null = null, failures = 0;
export const live = signal<boolean>(false);   // /api/events er tilkoblet
export async function refresh(): Promise<void> {
  // Én forespørsel om gangen per enhet. Et svar fra enheten du nettopp byttet bort fra, skal ikke vises som det nye rommet.
  const b = getBase();
  // Fra skyen uten valgt enhet finnes det ingen å spørre (egen adresse er Skjold-hjem, ikke en enhet)
  if (utenEnhet(b)) { failures = 0; lastError.value = ''; return; }
  if (inflight === b) return; inflight = b;
  try {
    const st = await api.status();
    if (getBase() === b) applyStatus(st);
  } catch (e) {
    if (getBase() === b) {
      failures++;
      if (failures >= 2) { online.value = false; lastError.value = e instanceof Error ? e.message : String(e); }
    }
  } finally { if (inflight === b) inflight = null; }
}
/** Hent status nå (brukes når noe utenfor store vet at noe nettopp endret seg). */
export function refreshNow(): Promise<void> { return refresh(); }
/** Som setInterval, men hopper over rundene mens fanen er skjult: ingen grunn til å spørre enheten når ingen ser svaret. */
export function everyVisible(fn: () => void, ms: number): number {
  return window.setInterval(() => { if (document.visibilityState !== 'hidden') fn(); }, ms);
}
/** Settes av lib/localplay: mens denne enheten spiller, må status følges også når fanen er skjult eller skjermen låst. */
export const keepAlive = signal(false);
function schedule(): void {
  clearTimeout(timer);
  if (document.visibilityState === 'hidden' && !keepAlive.value) return;
  const playing = status.value?.playing;
  // Med /api/events er polling bare en sikkerhetsline
  const ms = live.value ? 15000 : online.value ? (playing ? 1000 : 2000) : 4000;
  timer = window.setTimeout(async () => { await refresh(); schedule(); }, ms);
}

let es: EventSource | null = null, esRetry = 0, esFails = 0;
function connectEvents(): void {
  clearTimeout(esRetry);
  if (es || typeof EventSource === 'undefined' || (document.visibilityState === 'hidden' && !keepAlive.value) || utenEnhet()) return;
  try { const b = getBase(); es = new EventSource(b + '/api/events', { withCredentials: credFor(b) === 'include' }); } catch { es = null; return; }
  // Tellingen nullstilles først når det faktisk kommer data: en proxy/relé som godtar tilkoblingen og lukker den
  // med en gang, ga ellers ny tilkobling hvert 3. sekund for alltid.
  const current = es;
  es.onopen = () => { if (current !== es) return; live.value = true; schedule(); };
  es.onmessage = (e) => { if (current !== es) return; esFails = 0; try { applyStatus(JSON.parse(e.data as string) as Status); } catch { /* ignore */ } };
  es.onerror = () => {
    if (current !== es) return;
    // eldre daemon (404), nett borte eller CORS: tilbake til polling, prøv igjen senere
    es?.close(); es = null; if (live.value) { live.value = false; schedule(); }
    esFails++; esRetry = window.setTimeout(connectEvents, Math.min(60000, 3000 * esFails));
  };
}
function disconnectEvents(): void { clearTimeout(esRetry); es?.close(); es = null; live.value = false; }
/** Ny vert valgt (Finn Skjold / Rom): koble events på nytt. */
export function reconnect(): void {
  holds.clear(); failures = 0; volWant = null; clearTimeout(volT);   // volum og «hold» gjaldt forrige rom
  disconnectEvents(); esFails = 0; connectEvents(); void refresh();
}

export function startPolling(): void {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { void refresh(); connectEvents(); } else if (!keepAlive.value) disconnectEvents();
    schedule();
  });
  connectEvents();
  void refresh().then(schedule);
}
/** Kjør en API-handling med optimistisk oppdatering (holdes til forsterkeren er enig), og vis feil som toast. */
export async function act(fn: () => Promise<Status>, optimistic?: Partial<Status>, holdMs = 1500): Promise<void> {
  if (optimistic && status.value) { hold(optimistic, holdMs); status.value = { ...status.value, ...optimistic }; }
  const base = getBase();
  try { const data = await fn(); if (getBase() === base) applyStatus(data); }
  catch (e) {
    if (getBase() !== base) return;
    if (optimistic) for (const k of Object.keys(optimistic)) holds.delete(k);
    showToast(e instanceof ApiError ? 'Forsterkeren svarte: ' + e.message : 'Fikk ikke kontakt med forsterkeren');
    void refresh();
  }
}

/** Spill/pause: viser motsatt tilstand straks og holder den til kilden har fulgt etter (maks 3 s). */
export function playPause(): void {
  const s = status.value; if (!s) return;
  void act(() => api.transport(s.playing ? 'pause' : 'play'), { playing: !s.playing, paused: s.playing }, 3000);
}

// Volum: maks 10 POST/s, alltid siste verdi til slutt, og bare én forespørsel om gangen (ingen utdaterte svar)
let volWant: number | null = null, volBusy = false, volLast = 0, volT = 0;
export function setVolume(v: number, final = false): void {
  v = Math.max(0, Math.min(100, Math.round(v)));
  hold({ volume: v }, 1200);
  if (status.value) status.value = { ...status.value, volume: v };
  volWant = v;
  clearTimeout(volT);
  const wait = final ? 0 : Math.max(0, 100 - (Date.now() - volLast));
  volT = window.setTimeout(sendVolume, wait);
}
async function sendVolume(): Promise<void> {
  if (volBusy || volWant === null) return;
  const v = volWant; volWant = null; volBusy = true; volLast = Date.now();
  const base = getBase();
  try {
    const r = await api.volume(v);
    if (getBase() !== base) return;
    // 800 ms etter siste svar ignoreres eldre verdier. Uten nyere ønske holdes det forsterkeren faktisk satte
    // (den kan ha begrenset verdien, f.eks. «Maks volum»), så glideren viser riktig med en gang.
    hold({ volume: volWant ?? r.volume ?? v }, 800);
    applyStatus(r);
  } catch { if (getBase() !== base) return; showToast('Fikk ikke kontakt med forsterkeren'); holds.delete('volume'); void refresh(); }
  finally { volBusy = false; if (volWant !== null) volT = window.setTimeout(sendVolume, Math.max(0, 100 - (Date.now() - volLast))); }
}


// ---------- settings ----------
const MIGRATE_KEYS = ['nameCustom', 'updChannel', 'updAuto', 'setupDone'];
let loadSeq = 0, loadRetryT = 0, loadFails = 0, loadedBase: string | null = null;
export async function loadSettings(): Promise<void> {
  const seq = ++loadSeq, base = getBase();
  clearTimeout(loadRetryT);
  try {
    const r = await api.getSettings();
    if (seq !== loadSeq) return;   // en nyere henting (annen enhet) er i gang
    loadFails = 0;
    const missing = Object.keys(DEF).filter((k) => !(k in r.settings));
    let loc: Record<string, unknown> = {};
    try { loc = JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}') as Record<string, unknown>; } catch { /* ignore */ }
    const extra: Record<string, unknown> = {};
    for (const k of missing) if (k in loc) extra[k] = loc[k];
    // Nøkler som tidligere bare lå i localStorage (nameCustom, updChannel, updAuto, setupDone) lagres nå i daemonen:
    // flytt en lokal verdi dit én gang hvis daemonen fortsatt har standardverdien.
    const migrate: Record<string, unknown> = {};
    for (const k of MIGRATE_KEYS) {
      if (k in r.settings && k in loc && loc[k] !== (DEF as unknown as Record<string, unknown>)[k] && r.settings[k] === (DEF as unknown as Record<string, unknown>)[k]) migrate[k] = loc[k];
    }
    settings.value = mergeSettings({ ...r.settings, ...extra, ...migrate }); settingsSource.value = 'api'; loadedBase = base;
    applied.value = r.applied ?? []; localOnly.value = missing;
    if (Object.keys(migrate).length) {
      try { const m = await api.setSettings(migrate); if (seq === loadSeq) settings.value = mergeSettings({ ...m.settings, ...extra }); } catch { /* prøv igjen neste gang */ }
    }
    return;
  } catch (e) {
    if (seq !== loadSeq) return;
    // Nettverksfeil (enheten starter, Wi-Fi hikker): vis det lokale i mellomtiden, men prøv igjen – ellers ble
    // innstillingene bare lagret i nettleseren resten av økten. 404 = eldre daemon uten /api/settings.
    if (!(e instanceof ApiError && e.status === 404) && !utenEnhet(base)) {
      loadFails++;
      loadRetryT = window.setTimeout(() => { if (getBase() === base && (settingsSource.value !== 'api' || loadedBase !== base)) void loadSettings(); }, Math.min(60000, 3000 * loadFails));
      // Samme enhet som allerede er lastet: behold det vi har i stedet for å vise den lokale kopien en stund
      if (settingsSource.value === 'api' && loadedBase === base) return;
    }
  }
  loadedBase = null;
  try { settings.value = mergeSettings(JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}')); } catch { settings.value = { ...DEF, eq: defaultEq() }; }
  settingsSource.value = 'local';
}
let saveT = 0, saving = false, pendingBase = ''; let pending: Record<string, unknown> = {};
export function setSetting<K extends keyof Settings>(k: K, v: Settings[K]): void {
  settings.value = { ...settings.value, [k]: v };
  const b = getBase();
  if (b !== pendingBase) { pending = {}; pendingBase = b; }   // endringer til en annen enhet skal ikke sendes hit
  pending[k] = v;
  clearTimeout(saveT);
  saveT = window.setTimeout(flushSettings, 350);
}
export function setEqProfile(src: EqSource, patch: Partial<EqProfiles[EqSource]>): void {
  const eq: EqProfiles = { ...settings.value.eq, [src]: { ...settings.value.eq[src], ...patch } };
  setSetting('eq', eq);
}
function saveLocal(): void { try { localStorage.setItem(LOCAL_KEY, JSON.stringify(settings.value)); } catch { /* ignore */ } }
async function flushSettings(): Promise<void> {
  // Én lagring om gangen: et eldre svar som kom sist, satte ellers tilbake en nyere endring (glideren hoppet).
  if (saving) return;
  if (pendingBase && pendingBase !== getBase()) { pending = {}; return; }   // byttet enhet før lagringen
  const patch = pending; pending = {};
  if (!Object.keys(patch).length) return;
  if (localOnly.value.some((k) => k in patch)) saveLocal();
  if (settingsSource.value === 'local') {
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify(settings.value)); } catch { /* ignore */ }
    return;
  }
  const base = getBase();
  saving = true;
  try {
    const r = await api.setSettings(patch);
    if (getBase() !== base) return;
    // behold lokale endringer som kom inn mens vi lagret
    const keep: Record<string, unknown> = {};
    for (const k of localOnly.value) keep[k] = (settings.value as unknown as Record<string, unknown>)[k];
    settings.value = mergeSettings({ ...r.settings, ...keep, ...pending });
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) { settingsSource.value = 'local'; try { localStorage.setItem(LOCAL_KEY, JSON.stringify(settings.value)); } catch { /* ignore */ } }
    else showToast('Innstillingen ble ikke lagret på forsterkeren');
  } finally {
    saving = false;
    if (Object.keys(pending).length) { clearTimeout(saveT); saveT = window.setTimeout(flushSettings, 50); }
  }
}

// ---------- avledet ----------
export const eqActiveSource = computed<EqSource>(() => {
  const s = status.value;
  if (!s) return 'air';
  if (s.headphones) return 'hp';
  const m: Record<InputId, EqSource> = { airplay: 'air', bt: 'bt', radio: 'radio', aux: 'aux', aux2: 'aux', usb: 'usb', spotify: 'air', plex: 'air', roon: 'air' };
  return m[s.input] ?? 'air';
});

export function inputLabel(id: InputId): string {
  const st = settings.value;
  switch (id) {
    case 'aux': return st.nAux1 || 'AUX 1';
    case 'aux2': return st.nAux2 || 'AUX 2';
    case 'usb': return 'USB';
    case 'airplay': return 'AirPlay';
    case 'bt': return 'Blåtann';
    case 'radio': return 'Radio';
    case 'spotify': return 'Spotify';
    case 'plex': return 'Plex';
  }
  return id;
}

export const product = computed(() => productOf(status.value));

export const deviceName = computed(() => {
  const st = settings.value;
  // daemonen avgjør navnet (eget navn > valg > KI_AMP_NAME) og bruker det i AirPlay/Spotify/Blåtann
  if (settingsSource.value === 'api' && status.value?.name) return status.value.name;
  if (st.nameCustom) return st.nameCustom;
  const names = ['Skjold S1', 'Stue', 'Kontor', 'Soverom'];
  if (st.name > 0 && names[st.name]) return names[st.name] as string;
  return status.value?.name && status.value.name !== 'Pultforsterker' ? status.value.name : 'Skjold S1';
});

// Lagre siste kjente status i sessionStorage, så første render ikke blinker
effect(() => { const s = status.value; if (s) { try { sessionStorage.setItem('skjold-last', JSON.stringify(s)); } catch { /* ignore */ } } });
try { const j = sessionStorage.getItem('skjold-last'); if (j && !status.value) status.value = JSON.parse(j) as Status; } catch { /* ignore */ }

// ---------- Nylig spilt (lagres på denne enheten, fra det forsterkeren faktisk har spilt) ----------
export interface Recent { key: string; title: string; big: string; kind: string; input: InputId; station: boolean; image?: string; url?: string; /** fra forsterkeren (GET /api/recent): spilles igjen med POST /api/recent/play */ server?: boolean }
const RECENT_KEY = 'skjold-recent';
export const recent = signal<Recent[]>((() => { try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]') as Recent[]; } catch { return []; } })());
// Nyere forsterkere husker Nylig spilt selv (alt som er spilt, fra alle kilder og alle apper). Da brukes den listen;
// eldre forsterkere uten /api/recent bruker listen appen har laget lokalt.
let recentServer = false, recentTimer = 0;
export async function loadRecent(): Promise<void> {
  try {
    const r = await api.recent();
    recentServer = true;
    recent.value = r.items.map((x) => ({ key: x.key, title: x.title, big: x.sub || x.title, kind: x.station ? 'Radio · kanal' : x.kind + (x.sub ? ' · ' + x.sub : ''),
      input: x.input, station: x.station, ...(x.image ? { image: x.image } : {}), server: true }));
  } catch (e) { if (e instanceof ApiError && e.status === 404) recentServer = false; }
}
/** Spill en oppføring i Nylig spilt igjen (fra forsterkerens liste). Gir false for lokale oppføringer. */
export function playRecentServer(x: Recent): boolean {
  if (!x.server) return false;
  void act(() => api.recentPlay(x.key), { input: x.input });
  return true;
}
let recentNøkkel = '';
effect(() => {   // hent listen på nytt når noe nytt begynner å spille (forsterkeren legger det til etter noen sekunder)
  const s = status.value;
  const k = s ? [s.input, s.title, s.station, s.radio_now?.name, s.playing].join('|') : '';
  if (!s || k === recentNøkkel) return;
  const først = !recentNøkkel;
  recentNøkkel = k;
  window.clearTimeout(recentTimer);
  recentTimer = window.setTimeout(() => void loadRecent(), først ? 300 : 7000);
});
effect(() => {
  const s = status.value;
  if (!s || !s.power || !s.playing || recentServer) return;
  let r: Recent | null = null;
  // Bilde: kanalens logo, ellers coveret Skjold viser nå (Lyrion/Navidrome/AirPlay – /api/cover?v=<hash> endrer seg ikke)
  const cov = s.radio_now?.image || coverUrl(s) || '';
  if (s.input === 'radio' && s.source_label && s.title) {   // låt fra et bibliotek (Navidrome) spilt via Lyrion
    r = { key: 'lib:' + s.title + ':' + s.artist, title: s.title, big: s.artist || s.title, kind: s.source_label + ' · låt', input: 'radio', station: false, ...(cov ? { image: cov } : {}) };
  } else if (s.input === 'radio') {
    const name = s.radio_now?.name || s.station;
    if (name) r = { key: 'radio:' + name, title: name, big: name, kind: 'Radio · kanal', input: 'radio', station: true, ...(cov ? { image: cov } : {}), ...(s.radio_now?.url ? { url: s.radio_now.url } : {}) };
  } else if (s.title) {
    r = { key: s.input + ':' + s.title + ':' + s.artist, title: s.title, big: s.artist || s.title, kind: inputLabel(s.input) + ' · låt', input: s.input, station: false, ...(cov ? { image: cov } : {}) };
  }
  if (!r) return;
  const top = recent.peek()[0];
  if (top?.key === r.key && (top.image || !r.image)) return;   // samme som sist – men fyll inn bildet når det kommer
  const next = [r, ...recent.peek().filter((x) => x.key !== r!.key)].slice(0, 12);
  recent.value = next;
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* ignore */ }
});
export function eqActiveProfile(): number[] { return settings.value.eq[eqActiveSource.value]?.eq ?? [0, 0, 0, 0, 0]; }
