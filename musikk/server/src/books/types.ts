/** Lydbøker og e-bøker i Skjold Musikk. Samme modell sendes til appene (uten de interne feltene). */

export type BookSource = 'lokal' | 'audiobookshelf';

export interface BookChapter {
  title: string;
  /** Sekunder fra starten av hele boka. */
  startSec: number;
  endSec: number;
}

export interface BookPart {
  index: number;
  title: string;
  durationSec: number;
  /** Hvor delen starter i hele boka (sekunder). */
  startSec: number;
  /** Lydtype, f.eks. audio/mp4. */
  mime: string;
  /** Filendelse for nedlasting (m4a, mp3, flac, ogg). */
  ext: string;
  /** Internt: stien under lydbokmappa. */
  file?: string;
  /** Internt: filen i Audiobookshelf. */
  absIno?: string;
}

export interface AudioBook {
  id: string;
  kind: 'lydbok';
  source: BookSource;
  title: string;
  author?: string;
  narrator?: string;
  series?: string;
  seriesIndex?: number;
  description?: string;
  language?: string;
  year?: number;
  genre?: string;
  durationSec: number;
  parts: BookPart[];
  chapters: BookChapter[];
  /** Internt: «fil:<sti>» (bilde i mappa), «ut:<filnavn>» (hentet ut av taggene) eller «abs». */
  cover?: string;
  addedAt: string;
  /** Internt: endres når filene endres (da leses taggene på nytt). */
  sig?: string;
  /** Internt: Audiobookshelf har ikke sendt delene og kapitlene ennå. */
  partial?: boolean;
}

export type EBookFormat = 'epub' | 'pdf' | 'cbz';

export interface EBook {
  id: string;
  kind: 'ebok';
  source: BookSource;
  format: EBookFormat;
  title: string;
  author?: string;
  language?: string;
  series?: string;
  seriesIndex?: number;
  description?: string;
  sizeBytes: number;
  /** Bare CBZ: antall sider. */
  pageCount?: number;
  /** Internt: sidene (filnavn i arkivet) for CBZ. */
  pages?: string[];
  /** Internt: stien under e-bokmappa. */
  file?: string;
  cover?: string;
  addedAt: string;
  sig?: string;
}

export interface BookProgress {
  /** Lydbøker: sekunder fra starten av boka. */
  positionSec?: number;
  durationSec?: number;
  /** E-bøker: EPUB-posisjonen (CFI), eller sidetallet i CBZ/PDF som tekst. */
  cfi?: string;
  /** 0–1. */
  percent: number;
  completed: boolean;
  updatedAt: string;
}

/** Det appene får: uten stier og andre interne felt. */
export function publicAudioBook(b: AudioBook, withParts = true) {
  const { cover, sig: _s, partial: _p, parts, ...rest } = b;
  return {
    ...rest,
    hasCover: Boolean(cover),
    partCount: parts.length,
    chapterCount: b.chapters.length,
    ...(withParts ? { parts: parts.map(({ file: _f, absIno: _i, ...p }) => p) } : { parts: undefined, chapters: undefined }),
  };
}

export function publicEBook(b: EBook) {
  const { cover, sig: _s, pages: _p, file: _f, ...rest } = b;
  return { ...rest, hasCover: Boolean(cover) };
}
