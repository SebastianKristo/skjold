/**
 * Personsiden (GET /api/people/:id): filmografi, «Kjent for» og hjelpere som begge motorene bruker.
 *
 * Kilden er TMDB-personens `combined_credits` (hentet sammen med personen i engine/jellyfin/personInfo.ts og bufret i
 * en uke). Titler som finnes på serveren får `itemId` (match på TMDB-id), så klientene kan lenke til detaljsiden og vise
 * «På <server>». Uten TMDB-nøkkel bygges filmografien av titlene på serveren alene.
 *
 * Plakater fra TMDB går gjennom Skjold (`/api/images/remote/<sig>?u=`, util/remoteImage.ts): klienten snakker aldri
 * med TMDB og ser aldri nøkkelen. Funksjonene her er rene og testet (test/person-page.test.ts).
 */
import { TMDB_IMAGE_BASE } from './metadata/tmdb.js';
import { remoteThumbUrl } from './util/remoteImage.js';

export type MediaKind = 'movie' | 'show';
export type CreditKind = 'acting' | 'self' | 'crew';

/** Én TMDB-kreditt slik vi tar vare på den (et utdrag av combined_credits.cast/crew). */
export interface TmdbCredit {
  id: number;
  media_type: 'movie' | 'tv';
  title: string;
  date: string | null;
  character: string | null;
  job: string | null;
  department: string | null;
  genre_ids: number[];
  episode_count: number | null;
  poster_path: string | null;
  popularity: number;
  vote_count: number;
  order: number | null;
}

export interface PersonCredits {
  cast: TmdbCredit[];
  crew: TmdbCredit[];
}

export interface FilmographyEntry {
  tmdbId: number | null;
  mediaType: MediaKind;
  title: string;
  year: number | null;
  /** Premieredato (film) eller første sendedato (serie), ÅÅÅÅ-MM-DD. */
  date: string | null;
  /** acting = skuespiller, self = opptredener som seg selv (talkshow, nyheter, dokumentarer), crew = stab. */
  kind: CreditKind;
  /** Rollen (acting/self) eller jobben på norsk (crew). Flere roller i samme tittel skilles med « / ». */
  role: string | null;
  /** Bare crew: avdelingen på norsk («Regi», «Manus», «Produksjon» …) – klientene lager én fane per avdeling. */
  department: string | null;
  episodeCount: number | null;
  /** Tittelen på serveren, når den finnes der. */
  itemId: string | null;
}

export interface KnownForTitle {
  tmdbId: number;
  mediaType: MediaKind;
  title: string;
  year: number | null;
  /** TMDB-plakaten gjennom Skjold (signert adresse), null uten plakat. */
  posterUrl: string | null;
  episodeCount: number | null;
  itemId: string | null;
}

/** `movie:603` / `show:1396` → elementets id på serveren. */
export type LocalIndex = Map<string, string>;
export const localKey = (mediaType: MediaKind, tmdbId: number | string) => `${mediaType}:${Number(tmdbId)}`;

/** TMDB-sjangrene «Talk» og «News»: alt der er opptredener. */
const TALK_NEWS = new Set([10767, 10763]);
const SELF_ROLE = /\b(?:self|himself|herself|themselves|themself)\b|\b(?:seg|ham|henne|dem) selv\b/i;

/** Rollen er personen selv («Self», «Himself – Guest», talkshow og nyheter). */
export function isSelfCredit(c: Pick<TmdbCredit, 'character' | 'genre_ids'>): boolean {
  if (c.character && SELF_ROLE.test(c.character)) return true;
  return c.genre_ids.some((g) => TALK_NEWS.has(g));
}

const DEPARTMENT_NO: Record<string, string> = {
  Directing: 'Regi', Writing: 'Manus', Production: 'Produksjon', Sound: 'Musikk', Camera: 'Foto', Editing: 'Klipp',
  Art: 'Scenografi', 'Costume & Make-Up': 'Kostyme og sminke', 'Visual Effects': 'Visuelle effekter', Lighting: 'Lys',
  Crew: 'Stab', Creator: 'Manus', Acting: 'Skuespiller',
};
const JOB_NO: Record<string, string> = {
  Director: 'Regissør', 'Co-Director': 'Medregissør', Writer: 'Manus', Screenplay: 'Manus', Teleplay: 'Manus',
  Story: 'Historie', Novel: 'Roman', Characters: 'Figurer', Creator: 'Skaper', Producer: 'Produsent',
  'Executive Producer': 'Utøvende produsent', 'Co-Producer': 'Medprodusent', 'Associate Producer': 'Assisterende produsent',
  'Original Music Composer': 'Musikk', Music: 'Musikk', Composer: 'Komponist', 'Director of Photography': 'Filmfotograf',
  Editor: 'Klipper', 'Casting': 'Rollebesetning', 'Production Design': 'Produksjonsdesign',
};

export const departmentNo = (d: string | null | undefined) => (d ? DEPARTMENT_NO[d] ?? d : 'Stab');
export const jobNo = (j: string | null | undefined) => (j ? JOB_NO[j] ?? j : null);

const yearOf = (date: string | null) => (date && /^\d{4}/.test(date) ? Number(date.slice(0, 4)) : null);
const mediaOf = (m: TmdbCredit['media_type']): MediaKind => (m === 'tv' ? 'show' : 'movie');

/** TMDB combined_credits (rå) → våre utdrag. Ugyldige oppføringer tas ut. */
export function slimCredits(raw: { cast?: unknown; crew?: unknown } | null | undefined): PersonCredits | null {
  if (!raw) return null;
  const slim = (list: unknown): TmdbCredit[] =>
    (Array.isArray(list) ? list : [])
      .filter((c: any) => c && typeof c.id === 'number' && (c.media_type === 'movie' || c.media_type === 'tv'))
      .map((c: any) => ({
        id: c.id,
        media_type: c.media_type,
        title: String(c.title ?? c.name ?? c.original_title ?? c.original_name ?? '').trim(),
        date: (c.release_date || c.first_air_date || null) as string | null,
        character: typeof c.character === 'string' && c.character.trim() ? c.character.trim() : null,
        job: typeof c.job === 'string' && c.job.trim() ? c.job.trim() : null,
        department: typeof c.department === 'string' ? c.department : null,
        genre_ids: Array.isArray(c.genre_ids) ? c.genre_ids.filter((g: unknown) => typeof g === 'number') : [],
        episode_count: typeof c.episode_count === 'number' ? c.episode_count : null,
        poster_path: typeof c.poster_path === 'string' ? c.poster_path : null,
        popularity: Number(c.popularity) || 0,
        vote_count: Number(c.vote_count) || 0,
        order: typeof c.order === 'number' ? c.order : null,
      }))
      .filter((c) => c.title);
  return { cast: slim(raw.cast), crew: slim(raw.crew) };
}

/** Nyeste først; titler uten dato (under arbeid) sist, ellers alfabetisk. */
function byNewest(a: FilmographyEntry, b: FilmographyEntry) {
  if (a.date && b.date && a.date !== b.date) return a.date < b.date ? 1 : -1;
  if (!!a.date !== !!b.date) return a.date ? -1 : 1;
  return a.title.localeCompare(b.title, 'nb');
}

/**
 * Filmografien fra TMDB: én rad per tittel og type (skuespiller, opptreden, eller én per stabsavdeling), rollene slått
 * sammen, nyeste først. `local` gir `itemId` for titler som finnes på serveren.
 */
export function buildFilmography(credits: PersonCredits, local: LocalIndex): FilmographyEntry[] {
  const rows = new Map<string, FilmographyEntry>();
  const add = (c: TmdbCredit, kind: CreditKind, role: string | null, department: string | null) => {
    const mediaType = mediaOf(c.media_type);
    const key = `${kind}|${department ?? ''}|${mediaType}|${c.id}`;
    const hit = rows.get(key);
    if (hit) {
      if (role && !(hit.role ?? '').split(' / ').includes(role)) hit.role = hit.role ? `${hit.role} / ${role}` : role;
      if (c.episode_count != null) hit.episodeCount = Math.max(hit.episodeCount ?? 0, c.episode_count);
      return;
    }
    rows.set(key, {
      tmdbId: c.id,
      mediaType,
      title: c.title,
      year: yearOf(c.date),
      date: c.date,
      kind,
      role,
      department,
      episodeCount: c.episode_count,
      itemId: local.get(localKey(mediaType, c.id)) ?? null,
    });
  };
  for (const c of credits.cast) add(c, isSelfCredit(c) ? 'self' : 'acting', c.character, null);
  for (const c of credits.crew) add(c, 'crew', jobNo(c.job), departmentNo(c.department));
  return [...rows.values()].sort(byNewest);
}

/** Uten TMDB: filmografien av titlene på serveren (rollen fra Jellyfin / databasen). */
export interface LocalCredit {
  itemId: string;
  mediaType: MediaKind;
  title: string;
  year: number | null;
  date: string | null;
  tmdbId: number | null;
  /** Jellyfins rolletype: Actor, GuestStar, Director, Writer, Producer, Composer … */
  type: string;
  role: string | null;
}

const LOCAL_DEPARTMENT: Record<string, string> = { Director: 'Regi', Writer: 'Manus', Creator: 'Manus', Producer: 'Produksjon', Composer: 'Musikk' };
const LOCAL_JOB: Record<string, string> = { Director: 'Regissør', Writer: 'Manus', Creator: 'Skaper', Producer: 'Produsent', Composer: 'Komponist' };

export function localFilmography(credits: LocalCredit[]): FilmographyEntry[] {
  const rows = new Map<string, FilmographyEntry>();
  for (const c of credits) {
    const acting = /^(actor|gueststar)$/i.test(c.type);
    const self = acting && !!c.role && SELF_ROLE.test(c.role);
    const kind: CreditKind = acting ? (self ? 'self' : 'acting') : 'crew';
    const department = kind === 'crew' ? LOCAL_DEPARTMENT[c.type] ?? 'Stab' : null;
    const role = kind === 'crew' ? LOCAL_JOB[c.type] ?? c.type : c.role || null;
    const key = `${kind}|${department ?? ''}|${c.itemId}`;
    const hit = rows.get(key);
    if (hit) {
      if (role && !(hit.role ?? '').split(' / ').includes(role)) hit.role = hit.role ? `${hit.role} / ${role}` : role;
      continue;
    }
    rows.set(key, { tmdbId: c.tmdbId, mediaType: c.mediaType, title: c.title, year: c.year, date: c.date ?? (c.year ? `${c.year}-01-01` : null), kind, role, department, episodeCount: null, itemId: c.itemId });
  }
  return [...rows.values()].sort(byNewest);
}

/**
 * «Kjent for»: de mest kjente titlene (flest stemmer på TMDB) i personens fag – skuespill for skuespillere, ellers
 * avdelingen TMDB oppgir. Opptredener som seg selv tas ikke med; gjesteroller i serier (under tre episoder) og små
 * roller langt nede på rollelisten teller mindre.
 */
export function pickKnownFor(credits: PersonCredits, knownForDepartment: string | null | undefined, local: LocalIndex, limit = 10): KnownForTitle[] {
  const acting = !knownForDepartment || knownForDepartment === 'Acting';
  let pool = acting ? credits.cast.filter((c) => !isSelfCredit(c)) : credits.crew.filter((c) => c.department === knownForDepartment);
  if (!pool.length) pool = [...credits.cast.filter((c) => !isSelfCredit(c)), ...credits.crew];
  const score = (c: TmdbCredit) => {
    let w = 1;
    if (c.media_type === 'tv' && acting && (c.episode_count ?? 0) < 3) w = 0.15;
    if (c.media_type === 'movie' && acting && c.order != null && c.order > 8) w = 0.3;
    return c.vote_count * w + c.popularity / 100;
  };
  const best = new Map<string, { c: TmdbCredit; s: number }>();
  for (const c of pool) {
    if (c.genre_ids.some((g) => TALK_NEWS.has(g))) continue;
    const key = localKey(mediaOf(c.media_type), c.id);
    const s = score(c);
    const hit = best.get(key);
    if (!hit || s > hit.s) best.set(key, { c: hit && hit.c.episode_count != null && c.episode_count == null ? hit.c : c, s: Math.max(s, hit?.s ?? 0) });
  }
  return [...best.values()]
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map(({ c }) => {
      const mediaType = mediaOf(c.media_type);
      return {
        tmdbId: c.id,
        mediaType,
        title: c.title,
        year: yearOf(c.date),
        posterUrl: c.poster_path ? remoteThumbUrl(`${TMDB_IMAGE_BASE}w342${c.poster_path}`) : null,
        episodeCount: c.episode_count,
        itemId: local.get(localKey(mediaType, c.id)) ?? null,
      };
    });
}

/** Biblioteket (Jellyfins VirtualFolder) en fil eller mappe ligger i, ut fra stien. */
export function libraryOf<V extends { Locations?: string[] }>(folders: V[], path: string | null | undefined): V | null {
  if (!path) return null;
  for (const v of folders) {
    if ((v.Locations ?? []).some((l) => path === l || path.startsWith(l.endsWith('/') ? l : `${l}/`))) return v;
  }
  return null;
}
