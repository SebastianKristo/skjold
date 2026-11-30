import { useSyncExternalStore } from 'react';
import { api, type AdSegment, type AdStatus } from './api';
import { player } from './player';
import { getItem, setItem } from './storage';
import { toast } from './toast';

/**
 * Hopp over reklame (og intro/outro) i podkaster.
 *
 * Serveren finner biter som går igjen i flere episoder, og brukerne kan markere resten selv. Her hentes bitene
 * for episoden som spilles, og spilleren hopper over dem automatisk (hvis det er slått på) eller viser en knapp.
 * Kjører uansett om spilleren er åpen, så den hopper også når appen ligger i bakgrunnen.
 */
export interface AdSkipState {
  guid: string | null;
  segments: AdSegment[];
  status: AdStatus | null;
  /** Biten spilleren står i nå (vis «Hopp over»). */
  active: AdSegment | null;
  /** Start på en markering brukeren holder på med («Reklame starter her»). */
  markStart: number | null;
  /** Hoppet nettopp over (for «Angre»). */
  lastSkip: { seg: AdSegment; from: number; at: number } | null;
  auto: boolean;
}

const AUTO_KEY = 'podcast.adskip.auto';
let state: AdSkipState = { guid: null, segments: [], status: null, active: null, markStart: null, lastSkip: null, auto: false };
const subs = new Set<() => void>();
const set = (p: Partial<AdSkipState>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };

void getItem(AUTO_KEY).then((v) => set({ auto: v === '1' }));

let feedUrl = '';
let pollTimer: ReturnType<typeof setTimeout> | null = null;
/** Biter som allerede er hoppet over (eller angret) i denne avspillingen – hopp ikke igjen. */
const handled = new Set<number>();

async function load(guid: string, feed: string, again = false) {
  if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; }
  try {
    const r = await api.adSegments(guid, feed);
    if (state.guid !== guid) return;
    set({ segments: r.segments, status: r.status });
    // Serveren analyserer i bakgrunnen (et halvt minutt til noen minutter): spør igjen.
    if (r.status === 'i kø' || r.status === 'analyserer') pollTimer = setTimeout(() => void load(guid, feed, true), again ? 30_000 : 15_000);
  } catch {
    if (state.guid === guid) set({ status: 'feilet' });
  }
}

function onPlayer() {
  const { queue, index, positionSec } = player.get();
  const t = queue[index];
  const guid = t?.podcast?.guid ?? null;
  if (guid !== state.guid) {
    handled.clear();
    feedUrl = t?.podcast?.feedUrl ?? '';
    set({ guid, segments: [], status: null, active: null, markStart: null, lastSkip: null });
    if (guid && feedUrl) void load(guid, feedUrl);
    return;
  }
  if (!guid) return;
  const pos = positionSec;
  const active = state.segments.find((x) => pos >= x.startSec && pos < x.endSec - 1) ?? null;
  if (active?.id !== state.active?.id) set({ active });
  if (active && state.auto && !handled.has(active.id) && player.get().playing) skip(true);
}

player.subscribe(onPlayer);

const label = (k: AdSegment['kind']) => (k === 'intro' ? 'intro' : k === 'outro' ? 'outro' : 'reklame');

/** Hopp over biten spilleren står i nå. */
export function skip(auto = false) {
  const seg = state.active;
  if (!seg) return;
  handled.add(seg.id);
  const from = player.get().positionSec;
  player.seek(seg.endSec);
  set({ active: null, lastSkip: { seg, from, at: Date.now() } });
  if (auto) toast(`Hoppet over ${label(seg.kind)} (${Math.round(seg.endSec - from)} s)`);
}

/** Angre siste hopp (gå tilbake dit du var). */
export function undoSkip() {
  const l = state.lastSkip;
  if (!l) return;
  player.seek(l.from);
  set({ lastSkip: null });
}

export async function setAuto(on: boolean) {
  set({ auto: on });
  await setItem(AUTO_KEY, on ? '1' : '0');
}

/** Merk reklame: første trykk = start, andre trykk = slutt (lagres på serveren for alle). */
export async function mark() {
  const pos = player.get().positionSec;
  if (state.markStart == null) {
    set({ markStart: pos });
    toast('Trykk igjen når reklamen slutter');
    return;
  }
  const start = Math.min(state.markStart, pos), end = Math.max(state.markStart, pos);
  set({ markStart: null });
  if (!state.guid || end - start < 2) { toast('For kort – prøv igjen'); return; }
  try {
    const r = await api.addAdSegment({ guid: state.guid, feedUrl, startSec: start, endSec: end });
    handled.add(r.id);
    set({ segments: r.segments });
    toast(`Reklame markert (${Math.round(end - start)} s) – hoppes over neste gang`);
  } catch (e) {
    toast(`Fikk ikke lagret: ${(e as Error).message}`);
  }
}

export function cancelMark() { set({ markStart: null }); }

/** «Ikke reklame»: fjern biten (automatiske skjules, så de ikke kommer tilbake). */
export async function notAd(seg: AdSegment) {
  handled.add(seg.id);
  set({ segments: state.segments.filter((x) => x.id !== seg.id), active: null, lastSkip: null });
  try { await api.removeAdSegment(seg.id); toast('Fjernet'); } catch (e) { toast(`Fikk ikke fjernet: ${(e as Error).message}`); }
}

export function useAdSkip(): AdSkipState {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => state, () => state);
}

export const adLabel = label;
