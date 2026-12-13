import { normalize, type Library } from './library.js';
import { splitId, type Track } from './types.js';
import type { YubalJob } from './yubal.js';
import type { YubalJobRow } from './db.js';

// Når Yubal er ferdig, ligger filen i musikkmappen, og Navidrome skanner den inn (se rescanAfterYubal i app.ts).
// Yubal vet ikke hvilken id sangen får i biblioteket, så vi slår den opp her: samme tittel og artist,
// og varighet når vi kjenner den. Albumer slås opp som album, så hele albumet kan spilles.

export type YubalBibliotek =
  /** Funnet i biblioteket: sporene kan spilles (én sang, eller hele albumet i rekkefølge). */
  | { state: 'ready'; kind: 'song' | 'album'; tracks: Track[]; albumId?: string }
  /** Ferdig hos Yubal, men ikke skannet inn ennå. */
  | { state: 'scanning' }
  /** Ferdig for lenge siden, men vi finner den ikke (annet navn i taggene, eller flyttet). */
  | { state: 'missing' };

/** Hvor lenge etter at Yubal er ferdig vi regner med at Navidrome fortsatt skanner. */
export const SKANNETID_MS = 60 * 60_000;

/** Er jobben én sang (og ikke et album eller en spilleliste)? */
export function erSang(job: YubalJob, row?: YubalJobRow): boolean {
  if (row?.kind) return row.kind === 'song' || row.kind === 'track';
  const kind = job.content_info?.kind?.toLowerCase();
  if (kind) return kind === 'track' || kind === 'song';
  if (job.content_info?.track_count != null) return job.content_info.track_count <= 1;
  return /[?&]v=|youtu\.be\//.test(job.url);
}

/** Tittel og artist slik Yubal fant dem, ellers det appen sendte da den la jobben i kø. */
export function hvaSomVarLastetNed(job: YubalJob, row?: YubalJobRow): { title: string; artist: string } | null {
  const title = job.content_info?.title?.trim() || row?.title?.trim() || '';
  // Forslag lagret av serveren har «Artist · grunn» i artistfeltet.
  const artist = job.content_info?.artist?.trim() || row?.artist?.split(' · ')[0]?.trim() || '';
  return title ? { title, artist } : null;
}

const utenParentes = (s: string) => s.replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\s+/g, ' ').trim();
const sammeTittel = (a: string, b: string) => normalize(a) === normalize(b) || normalize(utenParentes(a)) === normalize(utenParentes(b));
/** Minst ett ord (over to bokstaver) fra artisten finnes i artisten i biblioteket. «Topic»-kanaler gir tom artist. */
function sammeArtist(want: string, have: string): boolean {
  const ord = normalize(want.replace(/\s*-\s*topic$/i, '')).split(' ').filter((w) => w.length > 2);
  if (!ord.length) return true;
  const h = normalize(have);
  return ord.some((w) => h.includes(w));
}

/** Finn én sang. Ved flere treff: den med varighet nærmest (når vi vet den), ellers den første. */
export async function finnSang(lib: Library, title: string, artist: string, durationMs?: number | null): Promise<Track | null> {
  const r = await lib.search(utenParentes(title) || title, 20);
  const treff = r.tracks.filter((t) => sammeTittel(t.title, title) && sammeArtist(artist, t.artist));
  if (!treff.length) return null;
  if (!durationMs) return treff[0];
  const avvik = (t: Track) => (t.durationMs ? Math.abs(t.durationMs - durationMs) : 60_000);
  return treff.slice().sort((a, b) => avvik(a) - avvik(b))[0];
}

/** Finn et album og sporene på det, i rekkefølge. */
export async function finnAlbum(lib: Library, title: string, artist: string): Promise<{ albumId: string; tracks: Track[] } | null> {
  const r = await lib.search(utenParentes(title) || title, 20);
  const album = r.albums.find((a) => sammeTittel(a.title, title) && sammeArtist(artist, a.artist));
  if (!album) return null;
  const { sourceId, id } = splitId(album.id);
  const full = await lib.source(sourceId).album(id);
  return full.tracks.length ? { albumId: album.id, tracks: full.tracks } : null;
}

/** Slå opp en ferdig nedlasting i biblioteket. */
export async function finnIBiblioteket(lib: Library, job: YubalJob, row?: YubalJobRow, now = Date.now()): Promise<YubalBibliotek> {
  const hva = hvaSomVarLastetNed(job, row);
  const ferdig = job.completed_at ? Date.parse(job.completed_at) : NaN;
  const ikkeFunnet: YubalBibliotek = Number.isFinite(ferdig) && now - ferdig > SKANNETID_MS ? { state: 'missing' } : { state: 'scanning' };
  if (!hva) return ikkeFunnet;
  if (erSang(job, row)) {
    const t = await finnSang(lib, hva.title, hva.artist);
    return t ? { state: 'ready', kind: 'song', tracks: [t], ...(t.albumId ? { albumId: t.albumId } : {}) } : ikkeFunnet;
  }
  const a = await finnAlbum(lib, hva.title, hva.artist);
  return a ? { state: 'ready', kind: 'album', tracks: a.tracks, albumId: a.albumId } : ikkeFunnet;
}

/**
 * Husker oppslagene, så køen ikke søker i biblioteket på nytt hver gang appen spør (hvert 3.–8. sekund).
 * Funnet: 15 min. Ikke funnet: 10 s (skanningen kan bli ferdig når som helst).
 */
export class YubalOppslag {
  private cache = new Map<string, { at: number; v: YubalBibliotek }>();

  async slåOpp(key: string, finn: () => Promise<YubalBibliotek>, now = Date.now()): Promise<YubalBibliotek> {
    const hit = this.cache.get(key);
    if (hit && now - hit.at < (hit.v.state === 'ready' ? 15 * 60_000 : 10_000)) return hit.v;
    const v = await finn();
    this.cache.set(key, { at: now, v });
    if (this.cache.size > 2000) this.cache.delete(this.cache.keys().next().value!);
    return v;
  }
}
