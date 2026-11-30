// Filtypene Skjold Kontor åpner: filendelse, MIME-type, Apple-typen (UTI) og hvilket program (Dokument, Regneark,
// Presentasjon). Ren TypeScript uten React Native, så app.config.ts (dokumenttypene på iOS og intent-filtrene på
// Android) og testene bruker samme liste.

export type Slag = 'dokument' | 'regneark' | 'presentasjon';

/** Alle tre programmene (den samlede Skjold Kontor). */
const ALLE: Slag[] = ['dokument', 'regneark', 'presentasjon'];

export interface Filtype {
  ext: string;
  mime: string;
  /** Apple-typen (UTI). Alle er systemets egne typer, så appen trenger ikke å deklarere nye. */
  uti: string;
  slag: Slag;
  /** Kan lages med «Ny» (malene i Drive er .docx, .xlsx og .pptx). */
  ny?: boolean;
}

export const FILTYPER: Filtype[] = [
  { ext: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', uti: 'org.openxmlformats.wordprocessingml.document', slag: 'dokument', ny: true },
  { ext: 'odt', mime: 'application/vnd.oasis.opendocument.text', uti: 'org.oasis-open.opendocument.text', slag: 'dokument' },
  { ext: 'doc', mime: 'application/msword', uti: 'com.microsoft.word.doc', slag: 'dokument' },
  { ext: 'rtf', mime: 'application/rtf', uti: 'public.rtf', slag: 'dokument' },
  { ext: 'txt', mime: 'text/plain', uti: 'public.plain-text', slag: 'dokument' },
  { ext: 'xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', uti: 'org.openxmlformats.spreadsheetml.sheet', slag: 'regneark', ny: true },
  { ext: 'ods', mime: 'application/vnd.oasis.opendocument.spreadsheet', uti: 'org.oasis-open.opendocument.spreadsheet', slag: 'regneark' },
  { ext: 'xls', mime: 'application/vnd.ms-excel', uti: 'com.microsoft.excel.xls', slag: 'regneark' },
  { ext: 'csv', mime: 'text/csv', uti: 'public.comma-separated-values-text', slag: 'regneark' },
  { ext: 'pptx', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', uti: 'org.openxmlformats.presentationml.presentation', slag: 'presentasjon', ny: true },
  { ext: 'odp', mime: 'application/vnd.oasis.opendocument.presentation', uti: 'org.oasis-open.opendocument.presentation', slag: 'presentasjon' },
  { ext: 'ppt', mime: 'application/vnd.ms-powerpoint', uti: 'com.microsoft.powerpoint.ppt', slag: 'presentasjon' },
];

/** Andre MIME-typer det samme kan komme med (e-postprogrammer og filbehandlere er ikke alltid enige). */
export const EKSTRA_MIME: Record<string, string> = {
  'text/rtf': 'rtf',
  'text/comma-separated-values': 'csv',
  'application/csv': 'csv',
};

export const SLAG: Record<Slag, { navn: string; farge: string; ext: string }> = {
  dokument: { navn: 'Dokument', farge: '#7a8cff', ext: 'docx' },
  regneark: { navn: 'Regneark', farge: '#5fb3a1', ext: 'xlsx' },
  presentasjon: { navn: 'Presentasjon', farge: '#d9a441', ext: 'pptx' },
};

export const filendelse = (navn: string) => (navn.lastIndexOf('.') > 0 ? navn.slice(navn.lastIndexOf('.') + 1).toLowerCase() : '');

export const typeForExt = (ext: string) => FILTYPER.find((t) => t.ext === ext.toLowerCase());

export function typeForMime(mime: string | null | undefined, slag: Slag[] = ALLE): Filtype | undefined {
  const m = (mime ?? '').split(';')[0]!.trim().toLowerCase();
  const t = FILTYPER.find((x) => x.mime === m) ?? (EKSTRA_MIME[m] ? typeForExt(EKSTRA_MIME[m]!) : undefined);
  return t && slag.includes(t.slag) ? t : undefined;
}

/** Kan appen åpne filen? `slag` er programmene appen har (Skjold Dokument har bare «dokument»). */
export const erKontorFil = (navn: string, slag: Slag[] = ALLE) => {
  const t = typeForExt(filendelse(navn));
  return Boolean(t && slag.includes(t.slag));
};

/** Dokument, Regneark eller Presentasjon ut fra navnet (Dokument når typen er ukjent). */
export const slagFor = (navn: string): Slag => typeForExt(filendelse(navn))?.slag ?? 'dokument';

export const mimeFor = (navn: string) => typeForExt(filendelse(navn))?.mime ?? 'application/octet-stream';

// ---------- iOS og Android ----------

/**
 * `CFBundleDocumentTypes` på iOS: én oppføring per program appen har, med systemets typer. «Alternate»: appen åpner
 * filene, men tar ikke over som standard for dem i Filer.
 */
export function iosDokumenttyper(programmer: Slag[] = ALLE) {
  return programmer.map((slag) => ({
    CFBundleTypeName: SLAG[slag].navn,
    CFBundleTypeRole: 'Editor',
    LSHandlerRank: 'Alternate',
    LSItemContentTypes: FILTYPER.filter((t) => t.slag === slag).map((t) => t.uti),
  }));
}

/**
 * Intent-filtre på Android: «Åpne med» (VIEW) fra filbehandlere, e-post og nettlesere, for MIME-typene til
 * programmene appen har. Android sender en content://-adresse, som appen kopierer, laster opp til Drive og åpner.
 */
export function androidIntentFiltre(programmer: Slag[] = ALLE) {
  const egne = FILTYPER.filter((t) => programmer.includes(t.slag));
  const ekstra = Object.entries(EKSTRA_MIME).filter(([, ext]) => egne.some((t) => t.ext === ext)).map(([m]) => m);
  const mimer = [...new Set([...egne.map((t) => t.mime), ...ekstra])];
  return [
    {
      action: 'VIEW',
      category: ['DEFAULT', 'BROWSABLE'],
      data: mimer.flatMap((mimeType) => [{ scheme: 'content', mimeType }, { scheme: 'file', mimeType }]),
    },
  ];
}
