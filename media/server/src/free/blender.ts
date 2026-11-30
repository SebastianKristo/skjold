/**
 * Blender Studio sine åpne filmer (Creative Commons, Blender Foundation). Listen er fast; bilder, lisens og filer
 * hentes fra Wikimedia Commons der filmene ligger med lisensen oppgitt. Finnes ikke filen der, prøver vi
 * Internet Archive og til slutt Blender sin egen nedlastingsside.
 * Beskrivelsene er våre egne, korte tekster.
 */
import { archiveImage, archivePlay } from './archive.js';
import { cached, TTL } from './cache.js';
import { commonsLookup, commonsPageToItem, pickCommonsSource, type CommonsPage } from './commons.js';
import { errorText, getJson } from './http.js';
import { COMMONS_API } from './commons.js';
import { licenceFromName } from './licence.js';
import { norm } from './text.js';
import { SOURCE_LABEL, type FreeDetail, type FreeItem, type Licence, type PlayInfo } from './types.js';
import { HttpError } from '../util/misc.js';

export interface BlenderFilm {
  slug: string;
  title: string;
  year: number;
  /** sekunder, omtrent */
  runtime: number;
  /** lisensen Blender oppgir – brukes hvis Commons ikke svarer */
  licence: string;
  overview: string;
  /** filnavn på Wikimedia Commons (uten «File:»), det første som finnes brukes */
  commons: string[];
  /** Internet Archive-identifikator (reserve) */
  archive?: string;
  /** direkte fil fra download.blender.org (siste reserve) */
  direct?: string;
}

export const BLENDER_FILMS: BlenderFilm[] = [
  {
    slug: 'elephants-dream',
    title: 'Elephants Dream',
    year: 2006,
    runtime: 654,
    licence: 'CC BY 2.5',
    overview: 'To menn går gjennom en uendelig, mekanisk verden som bare den ene av dem ser. Den aller første åpne filmen fra Blender.',
    commons: ['Elephants Dream (2006).webm', 'Elephants Dream (2006) 1080p24.webm', 'Elephants Dream.ogv'],
    archive: 'ElephantsDream',
  },
  {
    slug: 'big-buck-bunny',
    title: 'Big Buck Bunny',
    year: 2008,
    runtime: 596,
    licence: 'CC BY 3.0',
    overview: 'En stor, snill kanin får nok av tre plagsomme gnagere i skogen – og legger en plan.',
    commons: ['Big Buck Bunny 4K.webm', 'Big Buck Bunny medium.ogv'],
    archive: 'BigBuckBunny_124',
    direct: 'https://download.blender.org/peach/bigbuckbunny_movies/BigBuckBunny_320x180.mp4',
  },
  {
    slug: 'sintel',
    title: 'Sintel',
    year: 2010,
    runtime: 888,
    licence: 'CC BY 3.0',
    overview: 'En ung kvinne leter gjennom et kaldt og farlig land etter dragen hun en gang reddet.',
    commons: ['Sintel movie 4K.webm', 'Sintel movie 720x306.ogv'],
    archive: 'Sintel',
    direct: 'https://download.blender.org/durian/movies/Sintel.2010.720p.mkv',
  },
  {
    slug: 'tears-of-steel',
    title: 'Tears of Steel',
    year: 2012,
    runtime: 734,
    licence: 'CC BY 3.0',
    overview: 'Science fiction i Amsterdam: en gruppe forskere prøver å redde verden fra roboter ved å gjenskape et brudd.',
    commons: ['Tears of Steel in 4k - Official Blender Foundation release.webm', 'Tears of Steel 1080p.webm'],
    direct: 'https://download.blender.org/demo/movies/ToS/tears_of_steel_720p.mov',
  },
  {
    slug: 'cosmos-laundromat',
    title: 'Cosmos Laundromat: First Cycle',
    year: 2015,
    runtime: 730,
    licence: 'CC BY 4.0',
    overview: 'En lei sau på en øde øy får tilbud om et nytt liv av en mystisk selger.',
    commons: ['Cosmos Laundromat - First Cycle - Official Blender Foundation release.webm', 'Cosmos Laundromat - First Cycle.webm'],
  },
  {
    slug: 'agent-327',
    title: 'Agent 327: Operation Barbershop',
    year: 2017,
    runtime: 231,
    licence: 'CC BY 4.0',
    overview: 'Hemmelig agent 327 sporer en forsvunnet kollega til en frisørsalong som skjuler mer enn saks og kammer.',
    commons: ['Agent 327 - Operation Barbershop.webm', 'Agent 327 Operation Barbershop.webm'],
  },
  {
    slug: 'spring',
    title: 'Spring',
    year: 2019,
    runtime: 464,
    licence: 'CC BY 4.0',
    overview: 'En gjeterjente og hunden hennes møter gamle ånder for å få våren tilbake.',
    commons: ['Spring - Blender Open Movie.webm', 'Spring (2019 film).webm'],
  },
  {
    slug: 'coffee-run',
    title: 'Coffee Run',
    year: 2020,
    runtime: 184,
    licence: 'CC BY 4.0',
    overview: 'En ung kvinne løper gjennom minnene sine – drevet av altfor mye kaffe.',
    commons: ['Coffee Run - Blender Open Movie.webm'],
  },
  {
    slug: 'sprite-fright',
    title: 'Sprite Fright',
    year: 2021,
    runtime: 629,
    licence: 'CC BY 4.0',
    overview: 'En gjeng tenåringer på tur i skogen møter små sopp-vesener som ikke liker søppel.',
    commons: ['Sprite Fright - Blender Open Movie.webm'],
  },
  {
    slug: 'charge',
    title: 'Charge',
    year: 2022,
    runtime: 232,
    licence: 'CC BY 4.0',
    overview: 'I en dystopisk fremtid bryter en gammel mann seg inn i et kraftverk for å stjele energi.',
    commons: ['Charge - Blender Open Movie.webm'],
  },
  {
    slug: 'wing-it',
    title: 'Wing It!',
    year: 2023,
    runtime: 237,
    licence: 'CC BY 4.0',
    overview: 'En katt og en hund bygger et romskip av skrap på en gård. Hva kan gå galt?',
    commons: ['Wing It! - Blender Open Movie.webm'],
  },
];

const ATTRIBUTION = 'Blender Foundation – studio.blender.org';
const studioUrl = (slug: string) => `https://studio.blender.org/films/${slug}/`;
const NAME = SOURCE_LABEL.blender;

function fallbackLicence(f: BlenderFilm): Licence {
  return licenceFromName(f.licence) ?? { code: 'cc-by', label: f.licence, url: null };
}

function baseItem(f: BlenderFilm): FreeItem {
  return {
    id: `blender:${f.slug}`,
    source: 'blender',
    sourceId: f.slug,
    title: f.title,
    year: f.year,
    overview: f.overview,
    runtime: f.runtime,
    posterUrl: null,
    thumbUrl: null,
    licence: fallbackLicence(f),
    attribution: ATTRIBUTION,
    sourceUrl: studioUrl(f.slug),
    sourceLabel: NAME,
  };
}

/** Første Commons-side som finnes for filmen. */
function commonsFor(f: BlenderFilm, pages: Map<string, CommonsPage>): CommonsPage | null {
  for (const c of f.commons) {
    const p = pages.get(c.replace(/_/g, ' '));
    if (p && !p.missing) return p;
  }
  return null;
}

/** Fant vi ikke filnavnet: søk etter tittelen, men godta bare en video med samme tittel, fri lisens og omtrent samme lengde. */
async function searchCommons(f: BlenderFilm, withDerivatives: boolean): Promise<CommonsPage | null> {
  const sp = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    generator: 'search',
    gsrnamespace: '6',
    gsrsearch: `filetype:video intitle:"${f.title.replace(/"/g, '')}"`,
    gsrlimit: '10',
    ...(withDerivatives
      ? { prop: 'videoinfo', viprop: 'url|size|mime|mediatype|extmetadata|derivatives', viurlwidth: '1280' }
      : { prop: 'imageinfo', iiprop: 'url|size|mime|mediatype|extmetadata', iiurlwidth: '640' }),
  });
  const r = await getJson<{ query?: { pages?: CommonsPage[] } }>(`${COMMONS_API}?${sp.toString()}`, SOURCE_LABEL.commons);
  const want = norm(f.title);
  const pages = [...(r.query?.pages ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  for (const p of pages) {
    const it = commonsPageToItem(p);
    if (!it || !norm(p.title).includes(want) || /trailer|teaser|making/i.test(p.title)) continue;
    if (!it.licence.code.startsWith('cc-by') && it.licence.code !== 'cc0') continue;
    if (it.runtime && Math.abs(it.runtime - f.runtime) > f.runtime * 0.35) continue;
    return p;
  }
  return null;
}

/** Raden: fast liste, med bilde og lisens fra Commons når det går. Svarer ikke Commons, vises listen uten bilder. */
export async function blenderList(): Promise<FreeItem[]> {
  try {
    return await cached('blender:list', TTL.rows, async () => {
      const pages = await commonsLookup(BLENDER_FILMS.flatMap((f) => f.commons));
      return BLENDER_FILMS.map((f) => {
        const base = baseItem(f);
        const page = commonsFor(f, pages);
        const c = page ? commonsPageToItem(page) : null;
        return c ? { ...base, thumbUrl: c.thumbUrl, licence: c.licence, runtime: c.runtime ?? base.runtime } : base;
      });
    });
  } catch {
    // Bufres ikke: neste gang prøver vi Commons igjen
    return BLENDER_FILMS.map(baseItem);
  }
}

export function blenderSearch(q: string): FreeItem[] {
  const n = norm(q);
  if (!n) return [];
  return BLENDER_FILMS.filter((f) => norm(`${f.title} ${f.overview}`).includes(n)).map(baseItem);
}

export async function blenderDetail(slug: string): Promise<FreeDetail> {
  const f = BLENDER_FILMS.find((x) => x.slug === slug);
  if (!f) throw new HttpError(404, 'Fant ikke filmen');
  const base = baseItem(f);
  const tags = ['Animasjon', 'Kortfilm'];
  try {
    // Bare treff bufres. Reserven (Blender sin egen fil) bufres ikke, så vi prøver Commons igjen neste gang.
    return await cached(`blender:detail:${slug}`, TTL.detail, async () => {
      const errors: string[] = [];
      // 1. Wikimedia Commons (lisensen står på filen)
      try {
        const page = commonsFor(f, await commonsLookup(f.commons, true)) ?? (await searchCommons(f, true));
        const info = page?.videoinfo?.[0] ?? page?.imageinfo?.[0];
        const c = page ? commonsPageToItem(page) : null;
        const src = info ? pickCommonsSource(info) : null;
        if (c && src) {
          return {
            ...base,
            thumbUrl: c.thumbUrl,
            licence: c.licence,
            runtime: c.runtime ?? base.runtime,
            play: { kind: 'file', url: src.url, mime: src.mime, width: src.width, height: src.height, sizeBytes: null },
            tags,
          } satisfies FreeDetail;
        }
      } catch (e) {
        errors.push(errorText(e));
      }
      // 2. Internet Archive
      if (f.archive) {
        try {
          const play = await archivePlay(f.archive);
          if (play) return { ...base, posterUrl: archiveImage(f.archive), play, tags } satisfies FreeDetail;
        } catch (e) {
          errors.push(errorText(e));
        }
      }
      throw new HttpError(502, errors[0] ?? 'Fant ingen fil for filmen');
    });
  } catch (e) {
    // 3. Blender sin egen nedlastingsside
    if (!f.direct) throw e;
    const mime = /\.mp4$/i.test(f.direct) ? 'video/mp4' : /\.mkv$/i.test(f.direct) ? 'video/x-matroska' : 'video/quicktime';
    return { ...base, play: { kind: 'file', url: f.direct, mime, width: null, height: null, sizeBytes: null } satisfies PlayInfo, tags };
  }
}
