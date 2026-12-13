// Bibliotekene (YouTube Music, Navidrome, Skjold Musikk): kø, historikk og avspilling. Navidrome via Subsonic-API-et,
// YouTube Music og Skjold Musikk via Skjold-enheten (/api/ytm/*, lib/ytm.ts; /api/musikk/*, lib/musikk.ts).
// Alle spilles som en strøm-URL via /api/radio/play, så køen styres herfra.
import { signal } from '@preact/signals';
import { api, ApiError, type Status } from './api';
import { act, showToast, status } from './store';
import { ndCover, ndStream, type NdSong } from './navidrome';
import { lyMaal, spillPaaLyrion } from './lytarget';

export type LibId = 'ytm' | 'nd' | 'musikk';
export const LIB_NAME: Record<LibId, string> = { ytm: 'YouTube Music', nd: 'Navidrome', musikk: 'Skjold Musikk' };
export const LIB_TABS: Record<LibId, string[]> = { ytm: ['Hjem', 'Spillelister', 'Historikk'], nd: ['Album', 'Spillelister', 'Historikk'], musikk: ['Hjem', 'Spillelister', 'Album', 'Artister', 'Podkaster'] };

/** Køen appen styrer (forsterkeren spiller én strøm om gangen; neste/forrige sendes herfra). */
export const lq = signal<NdSong[]>([]);
export const li = signal(0);
export const lsvc = signal<LibId | null>(null);

export interface HistItem { s: NdSong; at: number }
const HKEY = 'skjold-libhist';
function loadHist(): Record<string, HistItem[]> { try { return JSON.parse(localStorage.getItem(HKEY) || '{}') as Record<string, HistItem[]>; } catch { return {}; } }
export const hist = signal<Record<string, HistItem[]>>(loadHist());
function saveHist(): void { try { localStorage.setItem(HKEY, JSON.stringify(hist.value)); } catch { /* ignore */ } }
export function clearHist(lib: LibId): void { hist.value = { ...hist.value, [lib]: [] }; saveHist(); }

export function whenText(at: number): string {
  const d = new Date(at), now = new Date();
  const hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  const days = Math.floor((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 864e5);
  if (days === 0) return 'I dag ' + hm;
  if (days === 1) return 'I går ' + hm;
  if (days < 7) return ['Søndag', 'Mandag', 'Tirsdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lørdag'][d.getDay()] ?? '';
  return d.getDate() + '.' + (d.getMonth() + 1) + '.';
}

/** Spill låt i fra listen via forsterkeren. YouTube Music-låter har ferdig strøm-URL (s.stream). */
export function playNd(list: NdSong[], i: number, lib: LibId = 'nd'): void {
  const s = list[i]; if (!s) return;
  lq.value = list; li.value = i; lsvc.value = lib;
  const h = (hist.value[lib] ?? []).filter((x) => x.s.id !== s.id);
  hist.value = { ...hist.value, [lib]: [{ s, at: Date.now() }, ...h].slice(0, 30) }; saveHist();
  const image = s.image || ndCover(s.coverArt, 600), name = LIB_NAME[lib];
  if (lyMaal.value) {   // valgt Lyrion-spiller (Squeezebox …): låten og resten av lista spilles der
    const items = list.slice(i).map((x) => ({ url: x.stream || ndStream(x.id), title: x.title + (x.artist ? ' – ' + x.artist : '') }));
    void spillPaaLyrion(items).then((n) => showToast('Spiller på ' + n), (e: unknown) => showToast(e instanceof Error ? e.message : String(e)));
    return;
  }
  void act(async () => {
    try { return await api.radioPlay({ url: s.stream || ndStream(s.id), title: s.title + (s.artist ? ' – ' + s.artist : ''), ...(image ? { image } : {}), genre: name, track: s.title, artist: s.artist, album: s.album, duration: s.duration, source: name }); }
    catch (e) { if (e instanceof ApiError && e.status === 404) throw new ApiError(404, 'forsterkeren kan ikke spille strømmer direkte ennå'); throw e; }
  }, { input: 'radio', station: s.title });
}
export function addToQueue(list: NdSong[], lib: LibId = 'nd'): void {
  if (!lq.value.length || lsvc.value !== lib) { playNd(list, 0, lib); return; }
  lq.value = [...lq.value, ...list]; showToast(list.length === 1 ? 'Lagt i køen' : list.length + ' låter lagt i køen');
}
/** Låten fra køen som enheten faktisk spiller nå, ellers null. Køen er appens egen: spiller enheten noe annet
 *  (radio, en annen kilde, eller du har byttet rom), gjelder den ikke. */
export function libNow(s: Status | null): NdSong | null {
  if (!lsvc.value || !s || s.input !== 'radio') return null;
  const cur = lq.value[li.value];
  if (!cur) return null;
  const url = s.radio_now?.url ?? '';
  return (cur.stream ? url === cur.stream : url.includes('id=' + encodeURIComponent(cur.id))) || (s.station || s.radio_now?.name || '').startsWith(cur.title) ? cur : null;
}
/** Neste/forrige i køen. Gir false når enheten ikke spiller fra køen – da skal kilden selv bytte låt. */
export function libNext(d: 1 | -1): boolean {
  const lib = lsvc.value;
  if (!lib || !lq.value.length || !libNow(status.value)) return false;
  playNd(lq.value, (li.value + d + lq.value.length) % lq.value.length, lib); return true;
}
export const fmtDur = (s: number) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
