// Temamusikk: én felles lydspiller for detaljsidene (docs/API.md «Temamusikk»). Den lever utenfor sidene, så sangen
// kan fortsette når du går fra serien til en sesong i samme serie, og krysstones når neste side har en annen sang.
//
//  - start: vent ~600 ms, ton inn til en lav andel av spillerens volum over ~1,5 s
//  - stopp (side forlatt, avspilling, «Se sammen», fanen skjult, dempet): ton ut over ~1 s
//  - spilles maks to ganger (én repetisjon), så er det stille til neste side
//  - nettleseren kan nekte lyd uten et klikk: da står vi i «blocked» og høyttalerknappen starter sangen
//
// Tonene regnes ut fra klokka (ikke per bilde), så de blir ferdige også når fanen er skjult og tidtakerne går sakte.
import { useSyncExternalStore } from 'react';
import { mediaUrl } from '../api/client';
import { readLocal } from '../utils/storage';
import { getWebPrefs } from '../utils/webPrefs';

export const THEME_START_DELAY_MS = 600;
export const THEME_FADE_IN_MS = 1500;
export const THEME_FADE_OUT_MS = 1000;
/** Hvor lenge en sang venter før den tones ut når siden forsvinner (neste side kan ha samme serie). */
const RELEASE_GRACE_MS = 300;
const MAX_PLAYS = 2;
const MUTE_KEY = 'skjold.themeMuted';
/** Andel av spillerens volum (Innstillinger › Denne nettleseren › Avspilling › Temamusikk) */
export const THEME_LEVELS = { low: 0.15, medium: 0.3, high: 0.5 } as const;

export type ThemeStatus = 'idle' | 'waiting' | 'playing' | 'blocked' | 'done';

export interface ThemeSnapshot {
  /** Serien/filmen sangen hører til (null = ingen) */
  ownerId: string | null;
  status: ThemeStatus;
  /** Dempet med høyttalerknappen for resten av økten */
  muted: boolean;
}

interface Track {
  ownerId: string;
  url: string;
  el: HTMLAudioElement;
  plays: number;
  fade: { from: number; to: number; start: number; ms: number; done?: () => void } | null;
}

let current: Track | null = null;
/** Sanger som tones ut (krysstoning) */
const leaving = new Set<Track>();
let wanted: { ownerId: string; url: string } | null = null;
/** Den siste siden som ville ha sang (holdes mens neste side henter sin) */
let lastWanted: { ownerId: string; url: string } | null = null;
let startTimer: ReturnType<typeof setTimeout> | null = null;
let releaseTimer: ReturnType<typeof setTimeout> | null = null;
let ticker: ReturnType<typeof setInterval> | null = null;
/** Noe annet bruker lyden (spilleren, «Se sammen»): ingen temamusikk */
let suspended = false;
let snapshot: ThemeSnapshot = { ownerId: null, status: 'idle', muted: readMuted() };
const listeners = new Set<() => void>();

function readMuted(): boolean {
  try {
    return sessionStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function emit(patch: Partial<ThemeSnapshot>) {
  const next = { ...snapshot, ...patch };
  if (next.ownerId === snapshot.ownerId && next.status === snapshot.status && next.muted === snapshot.muted) return;
  snapshot = next;
  listeners.forEach((l) => l());
}

/** Målvolumet: valgt nivå × spillerens volum. */
export function themeVolume(): number {
  const level = THEME_LEVELS[getWebPrefs().themeMusicVolume] ?? THEME_LEVELS.medium;
  const player = Number(readLocal<number>('skjold.volume', 1));
  return Math.max(0, Math.min(1, level * (Number.isFinite(player) ? Math.max(0, Math.min(1, player)) : 1)));
}

const allowed = () => getWebPrefs().themeMusic && !snapshot.muted && !suspended && document.visibilityState !== 'hidden';

function tick() {
  const now = performance.now();
  let active = false;
  for (const t of [current, ...leaving]) {
    const f = t?.fade;
    if (!t || !f) continue;
    const p = Math.min(1, (now - f.start) / f.ms);
    t.el.volume = Math.max(0, Math.min(1, f.from + (f.to - f.from) * p));
    if (p >= 1) {
      t.fade = null;
      f.done?.();
    } else active = true;
  }
  if (!active && ticker) {
    clearInterval(ticker);
    ticker = null;
  }
}

function fadeTo(t: Track, to: number, ms: number, done?: () => void) {
  t.fade = { from: t.el.volume, to, start: performance.now(), ms: Math.max(1, ms), done };
  if (!ticker) ticker = setInterval(tick, 40);
  tick();
}

function dispose(t: Track) {
  leaving.delete(t);
  if (current === t) current = null;
  t.el.pause();
  t.el.removeAttribute('src');
  t.el.load();
  t.el.remove();
}

/** Ton ut og stopp sangen som spilles nå (krysstoner hvis en ny starter). */
function fadeOutCurrent(ms = THEME_FADE_OUT_MS) {
  const t = current;
  if (!t) return;
  current = null;
  leaving.add(t);
  fadeTo(t, 0, ms, () => dispose(t));
}

function clearTimers() {
  if (startTimer) clearTimeout(startTimer);
  if (releaseTimer) clearTimeout(releaseTimer);
  startTimer = releaseTimer = null;
}

function start(ownerId: string, url: string, immediate: boolean) {
  if (startTimer) clearTimeout(startTimer);
  emit({ ownerId, status: 'waiting' });
  startTimer = setTimeout(() => {
    startTimer = null;
    if (!wanted || wanted.ownerId !== ownerId) return;
    if (!allowed()) return emit({ status: 'idle' });
    const el = new Audio();
    el.preload = 'auto';
    el.volume = 0;
    el.dataset.skjoldTheme = ownerId;
    el.src = mediaUrl(url) ?? url;
    // Skjult i dokumentet (lettere å finne ved feilsøking); ingen kontroller vises
    el.hidden = true;
    document.body.appendChild(el);
    const t: Track = { ownerId, url, el, plays: 1, fade: null };
    el.addEventListener('ended', () => {
      if (current !== t) return;
      if (t.plays < MAX_PLAYS) {
        t.plays++;
        el.currentTime = 0;
        void el.play().catch(() => undefined);
      } else {
        dispose(t);
        emit({ status: 'done' });
      }
    });
    el.addEventListener('error', () => {
      // Ingen feilmelding: temamusikk er pynt. Bare stille.
      if (current === t) {
        dispose(t);
        emit({ status: 'done' });
      }
    });
    current = t;
    el.play().then(
      () => {
        if (current !== t) return;
        fadeTo(t, themeVolume(), THEME_FADE_IN_MS);
        emit({ status: 'playing' });
      },
      () => {
        // Nettleseren tillater ikke lyd før brukeren har klikket: vent på høyttalerknappen
        if (current !== t) return;
        dispose(t);
        emit({ status: 'blocked' });
      },
    );
  }, immediate ? 0 : THEME_START_DELAY_MS);
}

/**
 * Detaljsiden har en temasang. Samme serie/film som spilles nå: fortsett (og ton opp igjen om den var på vei ut).
 * En annen: ton ut den gamle og start den nye.
 */
export function wantTheme(ownerId: string, url: string) {
  const prev = lastWanted;
  wanted = lastWanted = { ownerId, url };
  if (releaseTimer) {
    clearTimeout(releaseTimer);
    releaseTimer = null;
  }
  if (!allowed()) {
    emit({ ownerId, status: snapshot.ownerId === ownerId && snapshot.status === 'done' ? 'done' : 'idle' });
    return;
  }
  // Allerede ferdig spilt for denne serien (begge rundene) – forblir stille til en annen side (eller en ny sang)
  if (snapshot.ownerId === ownerId && snapshot.status === 'done' && !current && prev?.url === url) return;
  // Samme serie, men ny sang («Legg til temasang …» / «Bytt temasang …»): bytt med en gang
  if (current && current.ownerId === ownerId && current.url !== url) {
    fadeOutCurrent(300);
    start(ownerId, url, true);
    return;
  }
  if (current && current.ownerId === ownerId) {
    if (current.fade && current.fade.to === 0) fadeTo(current, themeVolume(), THEME_FADE_IN_MS / 2);
    emit({ ownerId, status: 'playing' });
    return;
  }
  // Samme serie som er på vei ut (krysstoning avbrutt): hent den tilbake
  const back = [...leaving].find((t) => t.ownerId === ownerId && t.url === url);
  if (back) {
    fadeOutCurrent();
    leaving.delete(back);
    current = back;
    fadeTo(back, themeVolume(), THEME_FADE_IN_MS / 2);
    emit({ ownerId, status: 'playing' });
    return;
  }
  fadeOutCurrent();
  start(ownerId, url, false);
}

/**
 * En ny detaljside for (trolig) denne serien/filmen er åpnet og henter temainfo: ikke ton ut sangen i mellomtiden.
 * Svaret avgjør: wantTheme() fortsetter, releaseTheme() toner ut.
 */
export function holdTheme(ownerId: string | null | undefined) {
  if (!ownerId || !releaseTimer || lastWanted?.ownerId !== ownerId) return;
  clearTimeout(releaseTimer);
  releaseTimer = null;
  wanted = lastWanted;
}

/** Siden med denne serien/filmen forsvant. Venter litt: neste side kan høre til samme serie. */
export function releaseTheme(ownerId: string) {
  if (wanted?.ownerId !== ownerId) return;
  wanted = null;
  if (startTimer) {
    clearTimeout(startTimer);
    startTimer = null;
  }
  if (releaseTimer) clearTimeout(releaseTimer);
  releaseTimer = setTimeout(() => {
    releaseTimer = null;
    if (wanted) return;
    fadeOutCurrent();
    emit({ ownerId: null, status: 'idle' });
  }, RELEASE_GRACE_MS);
}

/** Lukk ned alt (avspilling, «Se sammen», skjult fane). */
export function stopTheme(ms = THEME_FADE_OUT_MS) {
  clearTimers();
  fadeOutCurrent(ms);
  if (snapshot.status === 'playing' || snapshot.status === 'waiting') emit({ status: 'done' });
}

/** Spilleren eller «Se sammen» bruker lyden. */
export function setThemeSuspended(on: boolean) {
  if (suspended === on) return;
  suspended = on;
  if (on) stopTheme();
}

/** Høyttalerknappen: demp for resten av økten, eller slå på igjen (starter med en gang – klikket tillater lyd). */
export function setThemeMuted(muted: boolean) {
  try {
    if (muted) sessionStorage.setItem(MUTE_KEY, '1');
    else sessionStorage.removeItem(MUTE_KEY);
  } catch {
    /* privat modus: gjelder til siden lastes på nytt */
  }
  emit({ muted });
  if (muted) {
    clearTimers();
    fadeOutCurrent(400);
    emit({ status: 'idle' });
  } else if (wanted && allowed()) {
    fadeOutCurrent(300);
    start(wanted.ownerId, wanted.url, true);
  }
}

/** «♪»: nettleseren stoppet autoavspillingen – start nå (fra et klikk). */
export function playThemeNow() {
  if (!wanted) return;
  if (snapshot.muted) return setThemeMuted(false);
  if (!allowed()) return;
  fadeOutCurrent(300);
  start(wanted.ownerId, wanted.url, true);
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') stopTheme();
  });  // The trailer button (pages/detail/Extras.tsx) asks the theme to fade out before a trailer starts
  window.addEventListener('skjold:theme-pause', () => stopTheme());
}

export function useThemeSnapshot(): ThemeSnapshot {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => snapshot,
  );
}

/** For tester og feilsøking: lydelementet som spilles nå. */
export const currentThemeElement = () => current?.el ?? null;
