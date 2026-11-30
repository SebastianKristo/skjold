/**
 * Gratis filmer (docs/GRATIS-FILMER.md): lovlig gratis innhold fra Internet Archive, offisielle YouTube-kanaler,
 * Blender Studio og Wikimedia Commons. Typene her er det klientene ser (docs/API.md «Gratis filmer»).
 */

export type FreeSource = 'archive' | 'youtube' | 'blender' | 'commons';
export const FREE_SOURCES: readonly FreeSource[] = ['archive', 'youtube', 'blender', 'commons'];

export const SOURCE_LABEL: Record<FreeSource, string> = {
  archive: 'Internet Archive',
  youtube: 'YouTube',
  blender: 'Blender Studio',
  commons: 'Wikimedia Commons',
};

export interface Licence {
  /** pd = offentlig eiendom, cc0, cc-by, cc-by-sa, cc-by-nc, cc-by-nd, cc-by-nc-sa, cc-by-nc-nd, youtube = lagt ut av rettighetshaver */
  code: string;
  /** Norsk tekst klientene viser, f.eks. «Offentlig eiendom» eller «CC BY 3.0» */
  label: string;
  url: string | null;
}

export interface FreeItem {
  /** `<kilde>:<id hos kilden>` */
  id: string;
  source: FreeSource;
  /** id hos kilden (Archive-identifikator, YouTube-video-id, Blender-slug, Commons-filnavn uten «File:») */
  sourceId: string;
  title: string;
  year: number | null;
  overview: string | null;
  /** sekunder */
  runtime: number | null;
  /** stående (2:3) eller kvadratisk bilde fra kilden; null = klienten tegner en plassholder */
  posterUrl: string | null;
  /** liggende (16:9) bilde */
  thumbUrl: string | null;
  licence: Licence;
  /** «Blender Foundation», kanalnavnet på YouTube, opphavspersonen på Commons … */
  attribution: string | null;
  /** siden hos kilden */
  sourceUrl: string;
  sourceLabel: string;
  /** film (standard) eller series (en serie med episoder – detaljene har `episodes`) */
  kind?: FreeKind;
  /** Nedlasting til biblioteket (settes når svaret sendes, se download.ts). null = ikke lastet ned */
  download?: FreeDownloadState | null;
}

export type FreeKind = 'film' | 'series';

/** Tilstanden klientene viser på kortene: «Lastes ned 42 %», «I biblioteket». */
export interface FreeDownloadState {
  status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
  /** 0–1 */
  progress: number;
  /** for serier: hvor mange episoder som er lastet ned / i kø */
  done?: number;
  total?: number;
}

/** En episode i en serie. */
export interface FreeEpisode {
  /** «<Archive-id>» (én post = én episode) eller «<Archive-id>/<filnavn>» (én post med mange filer) */
  id: string;
  season: number;
  episode: number;
  title: string;
  year: number | null;
  runtime: number | null;
  /** Archive-posten episoden ligger i */
  itemId: string;
  /** filen i posten; null = den beste filen i posten (hentes fra detaljene til `itemId`) */
  file: string | null;
  /** null når filen ikke er slått opp ennå (spill via detaljene til `itemId`) */
  play: PlayInfo | null;
  thumbUrl: string | null;
  licence: Licence;
  sourceUrl: string;
  download?: FreeDownloadState | null;
}

export type PlayInfo =
  | { kind: 'file'; url: string; mime: string | null; width: number | null; height: number | null; sizeBytes: number | null }
  | { kind: 'youtube'; videoId: string; embedUrl: string; watchUrl: string };

export interface FreeDetail extends FreeItem {
  play: PlayInfo | null;
  /** «Sjanger», emneord o.l. fra kilden */
  tags: string[];
  /** bare for serier */
  episodes?: FreeEpisode[];
  /** når filmen er en episode av en serie: seriens id («archive:serie:<nøkkel>») */
  seriesId?: string;
  /** false for YouTube («Kan bare strømmes») og når ingen fil finnes. Settes av freeDetail (index.ts) */
  downloadable?: boolean;
}

export interface FreeRow {
  id: string;
  title: string;
  source: FreeSource;
  /** poster (2:3) eller thumb (16:9) – hvilke kort klienten bør bruke */
  layout: 'poster' | 'thumb';
  items: FreeItem[];
}

export interface SourceError {
  source: FreeSource;
  message: string;
}
