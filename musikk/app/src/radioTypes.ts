/** En radiokanal fra serveren: Radio Browser (rb:<uuid>) eller lagt inn selv (egen:<nr>). */
export interface RadioKanal {
  id: string;
  navn: string;
  url: string;
  bilde?: string;
  sjangre: string[];
  land?: string;
  landkode?: string;
  kodek?: string;
  bitrate?: number;
  hjemmeside?: string;
  hls?: boolean;
  egen?: boolean;
}

/** Favoritt 1–4 (knappene på Skjold Røst). */
export interface RadioFavoritt {
  plass: number;
  kanal: RadioKanal | null;
}

/** Det kanalen sier at den spiller nå (StreamTitle fra strømmen). */
export interface SpillesNa {
  raw: string | null;
  artist?: string;
  tittel?: string;
}

/** En episode lagret i mediemappen på serveren. */
export interface LagretEpisode {
  guid: string;
  feedUrl: string;
  podkast: string;
  tittel: string;
  publisert: string | null;
  fil: string;
  bytes: number;
  lagret: string;
  auto: boolean;
}

export interface AutoRegel {
  feedUrl: string;
  podkast: string;
  behold: number;
  maksDager: number | null;
}

export interface LagringJobb {
  guid: string;
  feedUrl: string;
  podkast: string;
  tittel: string;
  status: 'kø' | 'laster' | 'ferdig' | 'feil';
  bytes: number;
  total: number | null;
  feil?: string;
  auto: boolean;
}

export interface LagringStatus {
  /** KLANG_PODKAST_DIR er satt. */
  configured: boolean;
  dir: string | null;
  jobber: LagringJobb[];
  lagret: LagretEpisode[];
  regler: AutoRegel[];
  bruk: { podkaster: number; episoder: number; bytes: number };
}

/** Hvor opptakene havner: bare artistmappe, kanalens sjanger, eller en egen kategori. */
export type OpptakKategori = { type: 'artist' } | { type: 'sjanger' } | { type: 'egen'; navn: string };

export interface PagaendeOpptak {
  id: string;
  kanal: RadioKanal;
  kategori: OpptakKategori;
  startet: string;
  planId?: number;
  naa: string | null;
  sanger: number;
  hoppet: number;
  sisteSang?: string;
  sisteHopp?: string;
  feil: string | null;
  aktiv: boolean;
}

export interface OpptakSang { id: number; kategori: string | null; artist: string; tittel: string; kanal: string; fil: string; bytes: number; sekunder: number; lagret: string }
export interface OpptakPlan { id: number; kanal: RadioKanal; kategori: OpptakKategori; fra: string; til: string; dager: number[] }

export interface OpptakStatus {
  /** KLANG_OPPTAK_DIR er satt. */
  configured: boolean;
  dir: string | null;
  pagaende: PagaendeOpptak[];
  sanger: OpptakSang[];
  planer: OpptakPlan[];
  /** Egne kategorier som er i bruk. */
  kategorier: string[];
  /** Kategorien du sist valgte per kanal. */
  kanalKategorier: Record<string, OpptakKategori>;
}
