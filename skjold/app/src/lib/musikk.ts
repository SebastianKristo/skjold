// Skjold Musikk som musikktjeneste (Skjold Touch og web-appen på enheten). Alt går via Skjold-enheten
// (pi/skjold_musikk.py): /api/musikk/bib/* er biblioteket, /api/musikk/omslag omslagene og /api/musikk/lyd
// lydadressene Lyrion spiller. Nettleseren ser aldri et token. Enheten finner Musikk selv (Skjold Cloud eller
// innloggingen Skjold-appen ga den), eller du kobler til med adresse og innlogging i innstillingene.
// Sangene spilles som en kø fra appen (lib/library.ts), som Navidrome og YouTube Music.
import { signal } from '@preact/signals';
import { api, apiPost, apiReq, getBase, type MusikkStatus } from './api';
import { addToQueue, li, lq, lsvc, playNd } from './library';
import { showToast } from './store';
import type { NdSong } from './navidrome';
import { lyPlayer } from './lytarget';

export const MUSIKK_NAVN = 'Skjold Musikk';
/** Merket til Skjold Musikk (public/logo/tjenester). Relativt, så det virker både på / og /touch.html. */
export const MUSIKK_LOGO = 'logo/tjenester/musikk.png?v=6';

// ---------- typer (som i Skjold-appen, skjold/ios/Skjold/Klang.swift) ----------
export interface MuSang { id: string; title: string; artist: string; album?: string; albumId?: string; artistId?: string; coverId?: string; durationMs?: number }
export interface MuAlbum { id: string; title: string; artist: string; artistId?: string; coverId?: string; year?: number; trackCount?: number }
export interface MuListe { id: string; name: string; coverId?: string; trackCount?: number }
export interface MuArtist { id: string; name: string; coverId?: string; albumCount?: number }
export interface MuShow { feedUrl: string; title: string; author?: string; image?: string; provider?: string; unplayed?: number }
export interface MuEpisode { guid: string; feedUrl?: string; title: string; audioUrl: string; image?: string; show?: string; publishedAt?: string; durationSec?: number; progress?: { positionSec?: number; completed?: boolean } | null }
export interface MuHjem { quickTracks?: MuSang[]; forgotten?: MuSang[]; jumpBackIn?: MuAlbum[]; recentlyAdded?: MuAlbum[]; mostPlayed?: MuAlbum[]; random?: MuAlbum[]; likedAlbums?: MuAlbum[]; playlists?: MuListe[]; favoriteArtists?: MuArtist[] }

// ---------- status og oppsett ----------
export const muStatus = signal<MusikkStatus | null>(null);
/** Er Skjold Musikk funnet (Cloud eller innlogging) og svarer? */
export const muKoblet = (): boolean => !!muStatus.value?.koblet;
let hentet = 0;
export async function hentMusikkStatus(tving = false): Promise<MusikkStatus | null> {
  if (!tving && muStatus.value?.koblet && Date.now() - hentet < 60_000) return muStatus.value;
  try {
    const m = tving ? await api.musikkSett({ hei: true }) : await api.musikk();
    muStatus.value = m;
    if (!tving && !m.koblet && m.i_hjem) muStatus.value = await api.musikkSett({ hei: true });
    hentet = Date.now();
  } catch { /* beholder forrige */ }
  return muStatus.value;
}
/** «Koble til Skjold Musikk»: adresse og innlogging. Gir 'tofaktor' når Musikk vil ha koden fra appen. */
export async function kobleTilMusikk(url: string, bruker: string, passord: string, kode = ''): Promise<'ok' | 'tofaktor'> {
  const r = await apiPost<MusikkStatus & { tofaktor?: boolean }>('/api/musikk/logginn', { url, bruker, passord, kode });
  if (r.tofaktor) return 'tofaktor';
  muStatus.value = r; hentet = Date.now();
  return 'ok';
}
/** Web-appen: «Koble til Skjold Musikk» åpner Integrasjoner med Skjold Musikk valgt. */
export const muOppsettOnsket = signal(false);
export async function glemMusikk(): Promise<void> { muStatus.value = await api.musikkSett({ glem: true }); hentet = Date.now(); }

// ---------- biblioteket ----------
const bib = <T>(sti: string): Promise<T> => apiReq<T>('/api/musikk/bib/' + sti, undefined, undefined, 20000);
const q = encodeURIComponent;
export const muHjem = () => bib<MuHjem>('home');
export const muSpillelister = () => bib<{ playlists?: MuListe[] }>('playlists').then((r) => r.playlists ?? []);
export const muAlbumListe = (n = 120) => bib<{ albums?: MuAlbum[] }>('albums?limit=' + n).then((r) => r.albums ?? []);
export const muAlbum = (id: string) => bib<MuAlbum & { tracks?: MuSang[] }>('albums/' + q(id)).then((r) => ({ album: r, sanger: r.tracks ?? [] }));
export const muSpilleliste = (id: string) => bib<MuListe & { tracks?: MuSang[] }>('playlists/' + q(id)).then((r) => ({ liste: r, sanger: r.tracks ?? [] }));
export const muArtist = (id: string) => bib<MuArtist & { albums?: MuAlbum[] }>('artists/' + q(id) + '?fast=1').then((r) => ({ artist: r, album: r.albums ?? [] }));
export const muFavoritter = () => bib<{ tracks?: MuSang[] }>('favorites').then((r) => r.tracks ?? []);
export const muSok = (t: string) => bib<{ tracks?: MuSang[]; albums?: MuAlbum[]; artists?: MuArtist[] }>('search?remote=false&limit=30&q=' + q(t))
  .then((r) => ({ sanger: r.tracks ?? [], album: r.albums ?? [], artister: r.artists ?? [] }));
export const muPodkaster = () => bib<{ shows?: MuShow[]; latest?: MuEpisode[]; inProgress?: MuEpisode[] }>('podcasts');
export const muFeed = (url: string) => bib<MuShow & { episodes?: MuEpisode[]; progress?: Record<string, { positionSec?: number; completed?: boolean }> }>('podcasts/feed?url=' + q(url))
  .then((r) => ({ show: r, episoder: (r.episodes ?? []).map((e) => ({ ...e, show: e.show || r.title, progress: e.progress ?? r.progress?.[e.guid] ?? null })) }));

/** Artistene i biblioteket, fra albumlista (Musikk har ingen egen artistliste). */
export function artisterFra(album: MuAlbum[], fav: MuArtist[] = []): MuArtist[] {
  const m = new Map<string, MuArtist>();
  for (const a of fav) if (a.id && a.name) m.set(a.id, a);
  for (const al of album) if (al.artistId && al.artist && !m.has(al.artistId)) m.set(al.artistId, { id: al.artistId, name: al.artist, ...(al.coverId ? { coverId: al.coverId } : {}) });
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'nb'));
}

/** Omslaget via enheten (full adresse, så ndCover og bakgrunner kan bruke den). Bilder fra nettet går som de er,
 *  bortsett fra de Musikk skalerer (Apple/YouTube), som også går via enheten. */
export function muOmslag(id?: string, s = 300): string {
  if (!id) return '';
  if (/^https?:\/\//i.test(id) && !/(mzstatic|googleusercontent|ggpht|ytimg)\.com/i.test(id)) return id;
  const b = getBase() || (typeof location !== 'undefined' && /^https?:/.test(location.protocol) ? location.origin : '');
  return b + '/api/musikk/omslag?id=' + q(id) + '&s=' + s;
}

/** Som spor i køen (NdSong). stream fylles når sangen spilles (lydadressen fra Musikk). */
export function somSang(t: MuSang): NdSong {
  return { id: t.id, title: t.title, artist: t.artist || '', album: t.album || '', ...(t.albumId ? { albumId: t.albumId } : {}), duration: Math.round((t.durationMs ?? 0) / 1000), coverArt: muOmslag(t.coverId, 300), musikkCover: t.coverId ?? '' };
}

// ---------- avspilling ----------
/** Lydadresser (og omslag som full adresse til enheten) for sangene. Hentes én gang per sang. */
const lydCache = new Map<string, { url: string; bilde?: string }>();
async function medLyd(list: NdSong[]): Promise<NdSong[]> {
  const mangler = list.filter((s) => !s.stream && !lydCache.has(s.id));
  for (let i = 0; i < mangler.length; i += 300) {
    const del = mangler.slice(i, i + 300);
    const r = await apiPost<{ items: { id: string; url: string; bilde?: string }[] }>('/api/musikk/lyd', { tracks: del.map((s) => ({ id: s.id, title: s.title, artist: s.artist, coverId: s.musikkCover ?? '' })) });
    for (const it of r.items) if (it.url) lydCache.set(it.id, { url: it.url, ...(it.bilde ? { bilde: it.bilde } : {}) });
    if (lydCache.size > 5000) lydCache.clear();
  }
  return list.map((s) => { const l = lydCache.get(s.id); return l ? { ...s, stream: l.url, ...(l.bilde ? { image: l.bilde } : {}) } : s; }).filter((s) => !!s.stream);
}
const feil = (e: unknown) => showToast(e instanceof Error ? e.message : String(e));
function stokk<T>(a: T[]): T[] { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j]!, b[i]!]; } return b; }

/** Spill sangene fra i (tilfeldig rekkefølge med bland). Store lister: bare 300 fra sangen du trykket på. */
export async function spillMusikk(list: NdSong[], i = 0, bland = false): Promise<boolean> {
  try {
    let l = bland ? stokk(list) : list, start = bland ? 0 : i;
    if (l.length > 300) { l = l.slice(start, start + 300); start = 0; }
    const klar = await medLyd(l);
    const valgt = l[start];
    const idx = Math.max(0, klar.findIndex((s) => s.id === valgt?.id));
    if (!klar.length) { showToast('Fant ingen lyd å spille'); return false; }
    playNd(klar, idx, 'musikk');
    return true;
  } catch (e) { feil(e); return false; }
}
/** Legg sangene sist i køen. */
export async function leggIKo(list: NdSong[]): Promise<void> {
  try { addToQueue(await medLyd(list), 'musikk'); } catch (e) { feil(e); }
}
/** Spill neste: rett etter sangen som spilles nå. */
export async function spillNeste(list: NdSong[]): Promise<void> {
  try {
    const klar = await medLyd(list);
    if (!lq.value.length || lsvc.value !== 'musikk') { playNd(klar, 0, 'musikk'); return; }
    const k = lq.value.slice(); k.splice(li.value + 1, 0, ...klar); lq.value = k;
    showToast(klar.length === 1 ? 'Spilles neste' : klar.length + ' sanger spilles neste');
  } catch (e) { feil(e); }
}

/** Spill en podkastepisode fra Musikk via enheten (fortsetter der du slapp i Musikk). */
export async function spillEpisode(e: MuEpisode, fraStart = false): Promise<boolean> {
  try {
    const { url } = await apiPost<{ url: string }>('/api/musikk/episode', { url: e.audioUrl });
    const pos = !fraStart && !e.progress?.completed ? Math.round(e.progress?.positionSec ?? 0) : 0;
    const p = lyPlayer();
    await api.podPlay({ id: 'musikk-' + e.guid.slice(0, 80), url, title: e.title, show: e.show ?? '', image: e.image ? muOmslag(e.image, 600) : '', duration: e.durationSec ?? 0, ...(pos ? { start: pos } : { restart: true }), ...(p ? { player: p } : {}) });
    return true;
  } catch (er) { feil(er); return false; }
}
