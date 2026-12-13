import { HttpError } from './http.js';

/**
 * Filtre og sortering for tidslinjen («Alle», «Skjermbilder», «Nyeste først» …) og søket.
 *
 * Alt regnes ut fra metadataene vi allerede har (filnavn, filtype, kamera, objektiv, størrelse og sted), så filtrene
 * virker med en gang, også for bilder som er hentet fra Immich eller ligger i et eksternt bibliotek.
 *
 * Skjermbilder kjennes igjen slik:
 * - filnavnet sier det: «Screenshot», «Screen Shot», «Simulator Screen Shot», «Skjermbilde», «Skjermdump»,
 *   «Bildschirmfoto», «Capture d’écran», «Captura de pantalla», «Schermata», «Skärmavbild», «Skærmbillede»
 *   (Android, macOS, Windows, iOS-simulatoren og de vanlige språkene), eller
 * - det er en PNG uten kamera og objektiv i EXIF (iPhone lagrer skjermbilder som PNG uten kameradata).
 */

export const FILTRE = ['all', 'image', 'video', 'screenshot', 'live', 'selfie', 'favorite', 'raw', 'panorama', 'no_location'] as const;
export type Filter = (typeof FILTRE)[number];

export const SORTERINGER = ['newest', 'oldest', 'added', 'size', 'name'] as const;
export type Sortering = (typeof SORTERINGER)[number];

const SKJERMBILDE_NAVN = String.raw`(screenshot|screen shot|skjermbilde|skjermdump|bildschirmfoto|capture d.{1,2}[ée]cran|captura de pantalla|schermata|sk[äa]rmavbild|sk[æa]rmbillede|kuvakaappaus)`;

/** RAW-filer: filendelsen (samme liste som opplastingen godtar, og noen til). */
const RAW_ENDELSE = String.raw`\.(dng|cr2|cr3|crw|nef|nrw|arw|srf|sr2|raf|orf|rw2|pef|srw|x3f|3fr|erf|kdc|mrw|rwl|iiq|raw)$`;

/** SQL for ett filter (mot `assets a`). `null` = ingen begrensning. Verdiene er faste tekster, aldri fra brukeren. */
export function filterSql(f: Filter): string | null {
  switch (f) {
    case 'all': return null;
    case 'image': return `a.type = 'image'`;
    case 'video': return `a.type = 'video'`;
    case 'live': return `a.type = 'image' AND a.live_photo_video_id IS NOT NULL`;
    case 'favorite': return 'a.is_favorite';
    case 'screenshot':
      return `a.type = 'image' AND (a.original_name ~* '${SKJERMBILDE_NAVN}'
        OR ((lower(a.mime_type) = 'image/png' OR a.original_name ~* '\\.png$')
          AND a.camera_make IS NULL AND a.camera_model IS NULL AND a.lens IS NULL))`;
    // Frontkameraet: iPhone og mange Android-telefoner skriver «front camera» i objektivet.
    case 'selfie': return `a.type = 'image' AND (a.lens ILIKE '%front%' OR a.original_name ILIKE '%selfie%')`;
    case 'raw': return `a.type = 'image' AND (a.original_name ~* '${RAW_ENDELSE}' OR a.mime_type ILIKE 'image/x-%')`;
    // Panorama: filnavnet (PANO_…) eller et kamerabilde som er minst dobbelt så bredt som det er høyt.
    // Kravet om kamera gjør at høye skjermbilder fra telefonen ikke blir regnet med.
    case 'panorama':
      return `a.type = 'image' AND (a.original_name ILIKE 'pano%' OR a.original_name ILIKE '%panorama%'
        OR (a.camera_model IS NOT NULL AND a.width IS NOT NULL AND a.height > 0 AND a.width >= 2 * a.height))`;
    case 'no_location': return 'a.lat IS NULL AND a.city IS NULL AND a.country IS NULL';
  }
}

/** Leser `filter` (og de gamle `type`/`live`/`favorites`) fra spørringen. Ukjent filter gir 400. */
export function lesFilter(q: Record<string, string | undefined>): Filter[] {
  const ut: Filter[] = [];
  const f = q.filter;
  if (f !== undefined && f !== '') {
    for (const del of f.split(',')) {
      if (!(FILTRE as readonly string[]).includes(del)) throw new HttpError(400, `Ukjent filter. Gyldige: ${FILTRE.join(', ')}`);
      ut.push(del as Filter);
    }
  }
  if (q.type === 'image' || q.type === 'video' || q.type === 'live' || q.type === 'screenshot') ut.push(q.type);
  if (q.live === 'true') ut.push('live');
  if (q.favorites === 'true' || q.favorite === 'true') ut.push('favorite');
  return [...new Set(ut)].filter((x) => x !== 'all');
}

export function filterWhere(q: Record<string, string | undefined>): string[] {
  return lesFilter(q).map(filterSql).filter((x): x is string => Boolean(x)).map((x) => `(${x})`);
}

export function lesSortering(q: Record<string, string | undefined>): Sortering {
  const s = q.sort ?? '';
  if (!s) return 'newest';
  if (!(SORTERINGER as readonly string[]).includes(s)) throw new HttpError(400, `Ukjent sortering. Gyldige: ${SORTERINGER.join(', ')}`);
  return s as Sortering;
}

/** Sorteringer som ikke følger datoen, deles i sider i stedet for måneder («side-1», «side-2» …). */
export const SIDE_STR = 300;
export const erSideSortering = (s: Sortering) => s === 'size' || s === 'name';

/** Datoen tidslinjen grupperes etter: tatt (lokal tid) eller lagt til. */
export function datoUttrykk(s: Sortering, local: string): string {
  return s === 'added' ? `(a.created_at AT TIME ZONE 'UTC')` : local;
}

/** ORDER BY for bildene. */
export function rekkefolge(s: Sortering, local: string): string {
  switch (s) {
    case 'oldest': return `${local} ASC, a.id`;
    case 'added': return 'a.created_at DESC, a.id';
    case 'size': return 'a.file_size DESC, a.id';
    case 'name': return 'lower(a.original_name) ASC, a.original_name, a.id';
    default: return `${local} DESC, a.id`;
  }
}
