// «Spill på» en ren Lyrion-spiller (Squeezebox, piCorePlayer, Skjold Røst …): når en slik spiller er valgt, går
// Navidrome, YouTube Music, radio, podkaster og NRK dit i stedet for til Skjold-enheten. Selve avspillingen går
// gjennom Skjold (POST /api/lyrion/play, /api/pod/play og /api/nrk/play med «player»), så Navidrome-strømmer blir
// en ren …/<id>.mp3 som Lyrion kjenner igjen, og podkaster fortsetter der du slapp.
import { computed, effect, signal } from '@preact/signals';
import { apiPost, type Status } from './api';
import { lms, lmsBilde, type Bildekilde, type LmsSpiller, type LmsStatus } from './lms';
import { showToast, status } from './store';

const KEY = 'skjold-ly-maal';
export interface LyMaal { id: string; name: string }

function les(): LyMaal | null {
  try { const v = JSON.parse(localStorage.getItem(KEY) || 'null') as LyMaal | null; return v && v.id ? v : null; } catch { return null; }
}

/** Lyrion-spilleren musikken skal spilles på, null = Skjold-enheten selv. */
export const lyMaal = signal<LyMaal | null>(les());

export function velgLyMaal(m: LyMaal | null): void {
  lyMaal.value = m;
  try { if (m) localStorage.setItem(KEY, JSON.stringify(m)); else localStorage.removeItem(KEY); } catch { /* privat modus */ }
}

/** Spiller-ID-en når en Lyrion-spiller er valgt, ellers undefined (til «player» i /api/pod/play og /api/nrk/play). */
export const lyPlayer = (): string | undefined => lyMaal.value?.id || undefined;

/** Spill en kø (eller én strøm) på den valgte Lyrion-spilleren. Gir navnet på spilleren tilbake. */
export async function spillPaaLyrion(items: { url: string; title: string }[]): Promise<string> {
  const m = lyMaal.value;
  if (!m) throw new Error('ingen Lyrion-spiller valgt');
  await apiPost('/api/lyrion/play', { player: m.id, items: items.filter((x) => /^https?:\/\//.test(x.url)).slice(0, 100) });
  return m.name;
}

/** Lyrion-spillerne på serveren som ikke er Skjold-enheter (dem styrer du som rom). */
export async function lyrionSpillere(utenom: string[]): Promise<LmsSpiller[]> {
  const r = await lms<{ players_loop?: LmsSpiller[] }>('', ['players', 0, 50]);
  const skjold = new Set(utenom.map((x) => x.toLowerCase()));
  return (r.players_loop ?? []).filter((p) => p.playerid && !skjold.has(p.playerid.toLowerCase()));
}

// ---------- det som spilles på den valgte Lyrion-spilleren ----------
// Når en Lyrion-spiller er valgt, viser spilleren (dokken, «Spiller nå», minispilleren) den spillerens låt, omslag,
// spill/pause, posisjon og volum, og knappene styrer den – ikke Skjold-enheten.

const lyRaw = signal<{ id: string; r: LmsStatus; at: number } | null>(null);
let holdTil = 0;

function tilStatus(m: LyMaal, r: LmsStatus | null, base: Status | null, at: number): Status {
  const t = r?.playlist_loop?.[0] ?? r?.remoteMeta;
  const vol = Number(r?.['mixer volume'] ?? 0);
  const playing = r?.mode === 'play';
  const pos = Number(r?.time ?? 0) + (playing && at ? (Date.now() - at) / 1000 : 0);
  const dur = Number(r?.duration ?? t?.duration ?? 0);
  return {
    ...((base ?? {}) as Status),
    power: r ? r.power !== 0 : true, input: 'radio', source_label: m.name, source: 'lyrion', name: m.name,
    playing, paused: r?.mode === 'pause',
    title: (t?.title || r?.current_title || '').trim(), artist: (t?.artist || '').trim(), album: (t?.album || '').trim(),
    duration: dur, position: dur > 0 ? Math.min(pos, dur) : pos,
    volume: Math.abs(vol), mute: vol < 0,
    cover: '', cover_url: lmsBilde(t as Bildekilde | undefined, 600) ?? '', radio_now: null, station: '',
    airplay_device: '', bt_device: '', subwave: false, headphones: false
  };
}

/** Status som spilleren skal vise: den valgte Lyrion-spilleren, ellers Skjold-enheten. */
export const visStatus = computed<Status | null>(() => {
  const m = lyMaal.value;
  if (!m) return status.value;
  const raw = lyRaw.value;
  return tilStatus(m, raw && raw.id === m.id ? raw.r : null, status.value, raw?.at ?? 0);
});

export async function hentLyStatus(): Promise<void> {
  const m = lyMaal.value;
  if (!m || Date.now() < holdTil) return;
  try {
    const r = await lms<LmsStatus>(m.id, ['status', '-', 1, 'tags:alcdKJN']);
    if (lyMaal.value?.id === m.id && Date.now() >= holdTil) lyRaw.value = { id: m.id, r, at: Date.now() };
  } catch { /* prøver igjen ved neste runde */ }
}

let pollT = 0, tickT = 0;
effect(() => {
  const m = lyMaal.value;
  clearInterval(pollT); clearInterval(tickT);
  if (!m) { lyRaw.value = null; return; }
  void hentLyStatus();
  pollT = window.setInterval(() => { if (document.visibilityState !== 'hidden') void hentLyStatus(); }, 2500);
  // posisjonen går videre mellom rundene
  tickT = window.setInterval(() => { const r = lyRaw.value; if (r?.r.mode === 'play') lyRaw.value = { ...r }; }, 1000);
});

function lokal(patch: Partial<LmsStatus>, ms = 1500): void {
  const r = lyRaw.value, m = lyMaal.value;
  if (!m) return;
  const now = Date.now();
  const cur = r && r.id === m.id ? r : { id: m.id, r: {} as LmsStatus, at: now };
  // ta med posisjonen hittil, så den ikke hopper
  const time = Number(cur.r.time ?? 0) + (cur.r.mode === 'play' ? (now - cur.at) / 1000 : 0);
  lyRaw.value = { id: m.id, r: { ...cur.r, time, ...patch }, at: now };
  holdTil = now + ms;
}

async function kommando(cmd: (string | number)[], etter = 400): Promise<void> {
  const m = lyMaal.value; if (!m) return;
  try { await lms(m.id, cmd); }
  catch (e) { holdTil = 0; showToast(e instanceof Error ? e.message : 'Lyrion svarte ikke'); }
  window.setTimeout(() => { holdTil = 0; void hentLyStatus(); }, etter);
}

/** Er en Lyrion-spiller valgt? Da går spill/pause, neste/forrige, volum og spoling dit. */
export const lyAktiv = (): boolean => !!lyMaal.value;

export function lyPlayPause(): void {
  const spiller = lyRaw.value?.r.mode === 'play';
  lokal({ mode: spiller ? 'pause' : 'play' });
  void kommando(spiller ? ['pause', 1] : ['play']);
}
export function lyStep(d: 1 | -1): void {
  lokal({ time: 0 }, 800);
  void kommando(['playlist', 'index', d > 0 ? '+1' : '-1'], 600);
}
let volT = 0;
export function lyVolume(v: number): void {
  v = Math.max(0, Math.min(100, Math.round(v)));
  lokal({ 'mixer volume': v }, 2000);
  clearTimeout(volT);
  volT = window.setTimeout(() => void kommando(['mixer', 'volume', v], 800), 120);
}
export function lyMute(on: boolean): void {
  const v = Math.abs(Number(lyRaw.value?.r['mixer volume'] ?? 0));
  lokal({ 'mixer volume': on ? -v : v });
  void kommando(['mixer', 'muting', on ? 1 : 0]);
}
export function lySeek(pos: number): void {
  lokal({ time: Math.max(0, pos) }, 2000);
  void kommando(['time', Math.max(0, Math.round(pos))], 800);
}
