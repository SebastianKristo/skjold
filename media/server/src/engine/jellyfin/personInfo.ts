/**
 * Mer om en person (Innhold › person): yrker, lenker (IMDb, TMDB, Instagram, X, Facebook, TikTok, YouTube, nettside)
 * og biografi. Jellyfin henter ikke personinfo før noen ber om det, så vi spør TMDB direkte når nøkkelen finnes
 * (bufret i en uke, sammen med filmografien fra combined_credits), og ber ellers Jellyfin hente den (én gang per døgn per person).
 */
import { getSettings } from '../../settings.js';
import { tmdbEnabled, tmdbGet } from '../../metadata/tmdb.js';
import { jf } from './client.js';
import type { Dto } from './map.js';
import { slimCredits, type PersonCredits } from '../../personPage.js';

export type PersonLinkKind = 'imdb' | 'tmdb' | 'instagram' | 'x' | 'facebook' | 'tiktok' | 'youtube' | 'web';
export interface PersonLink {
  kind: PersonLinkKind;
  url: string;
}

/** Jellyfins rolletyper → yrker på norsk, i fast rekkefølge (ren – testet). */
const JOBS: [RegExp, string][] = [
  [/^(actor|gueststar)$/i, 'Skuespiller'],
  [/^director$/i, 'Regissør'],
  [/^(writer|creator)$/i, 'Manusforfatter'],
  [/^producer$/i, 'Produsent'],
  [/^composer$/i, 'Komponist'],
];
const DEPARTMENT: Record<string, string> = {
  Acting: 'Skuespiller', Directing: 'Regissør', Writing: 'Manusforfatter', Production: 'Produsent', Sound: 'Komponist',
  Camera: 'Filmfotograf', Editing: 'Klipper', Art: 'Scenograf', 'Costume & Make-Up': 'Kostyme og sminke', Crew: 'Filmarbeider',
};

export function personJobs(types: string[], knownForDepartment?: string | null): string[] {
  const out = new Set<string>();
  const first = knownForDepartment ? DEPARTMENT[knownForDepartment] : undefined;
  if (first) out.add(first);
  for (const [re, label] of JOBS) if (types.some((t) => re.test(t))) out.add(label);
  return [...out];
}

/** Lenker fra Jellyfins ProviderIds og TMDBs external_ids/homepage (ren – testet). */
export function personLinks(providerIds: Record<string, string | undefined> | null | undefined, ext: Dto | null | undefined, homepage?: string | null): PersonLink[] {
  const links: PersonLink[] = [];
  const add = (kind: PersonLinkKind, url: string | null) => {
    if (url && !links.some((l) => l.kind === kind)) links.push({ kind, url });
  };
  const id = (v: unknown) => (typeof v === 'string' && v.trim() ? encodeURIComponent(v.trim().replace(/^@/, '')) : null);
  const imdb = id(ext?.imdb_id) ?? id(providerIds?.Imdb);
  const tmdb = id(ext?.id) ?? id(providerIds?.Tmdb);
  add('imdb', imdb ? `https://www.imdb.com/name/${imdb}/` : null);
  add('tmdb', tmdb ? `https://www.themoviedb.org/person/${tmdb}` : null);
  if (ext) {
    const ig = id(ext.instagram_id), tw = id(ext.twitter_id), fb = id(ext.facebook_id), tt = id(ext.tiktok_id), yt = id(ext.youtube_id);
    add('instagram', ig ? `https://www.instagram.com/${ig}/` : null);
    add('x', tw ? `https://x.com/${tw}` : null);
    add('facebook', fb ? `https://www.facebook.com/${fb}` : null);
    add('tiktok', tt ? `https://www.tiktok.com/@${tt}` : null);
    add('youtube', yt ? `https://www.youtube.com/${yt.startsWith('UC') ? `channel/${yt}` : `@${yt}`}` : null);
  }
  if (homepage && /^https?:\/\//i.test(homepage)) add('web', homepage);
  return links;
}

interface TmdbPerson {
  biography: string | null;
  birthday: string | null;
  deathday: string | null;
  placeOfBirth: string | null;
  knownForDepartment: string | null;
  alsoKnownAs: string[];
  homepage: string | null;
  external: Dto | null;
  /** Filmografien (combined_credits, utdrag) – personsiden (personPage.ts). */
  credits: PersonCredits | null;
}

const cache = new Map<number, { at: number; p: Promise<TmdbPerson | null> }>();
const WEEK = 7 * 24 * 3600_000;

/** TMDB-personen (norsk biografi først, ellers engelsk). null uten nøkkel eller ved feil. */
export function tmdbPerson(tmdbId: number | null): Promise<TmdbPerson | null> {
  if (!tmdbId || !tmdbEnabled()) return Promise.resolve(null);
  const hit = cache.get(tmdbId);
  if (hit && Date.now() - hit.at < WEEK) return hit.p;
  const p = (async () => {
    const lang = getSettings().metadataLanguage || 'nb-NO';
    const d = await tmdbGet<Dto>(`/person/${tmdbId}`, { language: lang, append_to_response: 'external_ids,combined_credits' });
    let bio: string | null = typeof d.biography === 'string' && d.biography.trim() ? d.biography.trim() : null;
    if (!bio && !/^en/i.test(lang)) {
      const en = await tmdbGet<Dto>(`/person/${tmdbId}`, { language: 'en-US' }).catch(() => null);
      bio = typeof en?.biography === 'string' && en.biography.trim() ? en.biography.trim() : null;
    }
    return {
      biography: bio,
      birthday: d.birthday || null,
      deathday: d.deathday || null,
      placeOfBirth: d.place_of_birth || null,
      knownForDepartment: d.known_for_department || null,
      alsoKnownAs: Array.isArray(d.also_known_as) ? d.also_known_as.filter((x: unknown) => typeof x === 'string').slice(0, 6) : [],
      homepage: d.homepage || null,
      external: d.external_ids ? { ...d.external_ids, id: String(tmdbId) } : { id: String(tmdbId) },
      credits: slimCredits(d.combined_credits),
    };
  })().catch(() => {
    cache.delete(tmdbId);
    return null;
  });
  cache.set(tmdbId, { at: Date.now(), p });
  return p;
}

const seasons = new Map<number, { at: number; p: Promise<number | null> }>();

/** Antall sesonger i en TMDB-serie («3 sesonger» under «Kjent for»), bufret i en uke. null uten nøkkel eller ved feil. */
export function tmdbSeasonCount(tvId: number): Promise<number | null> {
  if (!tvId || !tmdbEnabled()) return Promise.resolve(null);
  const hit = seasons.get(tvId);
  if (hit && Date.now() - hit.at < WEEK) return hit.p;
  const p = tmdbGet<Dto>(`/tv/${tvId}`, {})
    .then((d) => (typeof d.number_of_seasons === 'number' ? d.number_of_seasons : null))
    .catch(() => {
      seasons.delete(tvId);
      return null;
    });
  seasons.set(tvId, { at: Date.now(), p });
  return p;
}

const refreshed = new Map<string, number>();
/** Personen mangler biografi og fødselsdato i Jellyfin: be Jellyfin hente den (én gang per døgn). */
export function refreshPersonLater(personId: string) {
  const at = refreshed.get(personId) ?? 0;
  if (Date.now() - at < 24 * 3600_000) return;
  refreshed.set(personId, Date.now());
  void jf('POST', `/Items/${personId}/Refresh`, {
    query: { metadataRefreshMode: 'FullRefresh', imageRefreshMode: 'Default', replaceAllMetadata: false, replaceAllImages: false },
  }).catch(() => undefined);
}
