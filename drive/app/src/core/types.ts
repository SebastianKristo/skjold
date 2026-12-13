// Typene fra Skjold Drive-kontrakten (v1). Feltnavnene er som serveren sender dem (snake_case).

export type EntryType = 'file' | 'folder';

export interface Entry {
  id: string;
  name: string;
  /** Relativ til brukerens rot, starter alltid med «/». */
  path: string;
  type: EntryType;
  size: number;
  mime: string;
  /** Millisekunder siden 1970. */
  mtime: number;
  etag: string;
  starred: boolean;
  shared: boolean;
  has_thumb: boolean;
  /** Mappefarge (`#rrggbb`) fra serveren (v1.2), ellers null. */
  color?: string | null;
  /** Etikettene (v1.2), i fast rekkefølge. */
  labels?: LabelKey[];
  /** Det finnes en lenke til den (v1.2). `shared && !link_shared` er «begrenset». */
  link_shared?: boolean;
  /** Når den ble lastet opp (ms, v1.2). */
  created_at?: number;
  /** Bare i «Delt med meg»: når den ble delt med deg, og rollen din. */
  shared_at?: number;
  role?: 'owner' | 'editor' | 'viewer';
  /** Låst mappe (passord, kryptert på serveren). */
  locked?: boolean;
  /** Innholdet er kryptert (fil i en låst mappe, eller mappen selv). */
  encrypted?: boolean;
  /** Bare i papirkurven: når den ble slettet (ms). */
  trashed_at?: number | null;
  /** Bare i «Delt med meg»: hvem som eier den. */
  owner?: { id: string; name?: string; username?: string; avatar_url?: string | null; ring?: boolean } | null;
}

export interface Share {
  id: string;
  kind: 'link' | 'user';
  url?: string | null;
  token?: string | null;
  role: 'viewer' | 'editor';
  user_id?: string | null;
  expires_at?: number | string | null;
  allow_upload?: boolean;
  has_password?: boolean;
  created_at?: number | string;
  /** Lenken hører til en invitasjon på e-post. */
  invitasjon?: boolean;
}

/** En linje i Aktivitet (`GET /api/activity`, v1.2). */
export interface ActivityItem {
  id: string;
  type: 'created' | 'folder_created' | 'edited' | 'moved' | 'renamed' | 'trashed' | 'shared_link' | 'shared_user' | 'shared_with_you';
  at: number;
  actor: { id: string; name: string; avatar_url?: string | null; ring?: boolean } | null;
  entry: Entry | null;
  name: string;
  path: string;
  from_path: string | null;
  target: { id: string; name: string } | null;
  role: string | null;
  count: number;
  entries: Entry[];
}

export interface EntryInfo extends Entry {
  versions: number;
  shares: Share[];
  /** v1.2: festet på Hjem, og prosjektene den er med i. */
  pinned: boolean;
  projects: { id: string; name: string; color: string | null }[];
}

/** De fem etikettene (v1.2). */
export type LabelKey = 'rod' | 'gronn' | 'bla' | 'gra' | 'gul';
export interface Label { key: LabelKey; name: string; color: string; count: number }

/** Et prosjekt: en samling filer og mapper fra hvor som helst (v1.2). */
export interface Project {
  id: string;
  name: string;
  description: string;
  color: string | null;
  created_at: number;
  updated_at: number;
  file_count: number;
  size: number;
  preview: Entry[];
}

export interface TypeUsage { count: number; bytes: number }

/** `GET /api/home` (v1.2). */
export interface HomeData {
  folders: (Entry & { last_activity: number; item_count: number })[];
  files: (Entry & { reason: 'opened' | 'edited' | 'uploaded' | 'shared'; reason_at: number })[];
  pins: Entry[];
  storage: { used_bytes: number; quota_bytes: number | null; free_bytes: number | null; by_type: Record<string, TypeUsage> };
}

/** En av mine delinger (`GET /api/shares` uten sti), med hva som er delt. */
export interface MyShare extends Share {
  path: string;
  name: string;
  type: EntryType;
  file_id: string;
  user_name?: string | null;
}

export interface Version {
  id: string;
  size: number;
  mtime: number;
  created_at: number | string;
}

export interface Me {
  id: string;
  username: string;
  email: string;
  name: string;
  avatar_url: string | null;
  role: 'admin' | 'user';
  skjold: boolean;
  skjold_session: boolean;
  ring: boolean;
  quota_bytes: number | null;
  used_bytes: number;
}

export interface Usage {
  used_bytes: number;
  quota_bytes: number | null;
  by_type: Record<string, number>;
}

export interface SystemInfo {
  name: string;
  version: string;
  setup: boolean;
  skjold: { login: boolean };
  webdav: string;
}

export type ChangeOp = 'upsert' | 'delete' | 'move';

export interface Change {
  seq: number;
  op: ChangeOp;
  path: string;
  from_path: string | null;
  entry: Entry | null;
}

export interface ChangesPage {
  cursor: number;
  more: boolean;
  /** Serveren kjente ikke cursoren (f.eks. etter gjenoppretting av databasen): `changes` er hele treet. */
  reset: boolean;
  changes: Change[];
}

export interface SkjoldConfig {
  enabled: boolean;
  issuer?: string;
  clientId?: string;
  authorizationEndpoint?: string | null;
  scope?: string;
  /** Redirect-URI-ene serveren har registrert hos Skjold Cloud for appene. */
  appRedirectUris: string[];
  /** Serveren er koblet til Skjold Cloud, så appen kan be om den universelle passkeyen (login_hint=passkey). */
  passkey: boolean;
}

export type SortKey = 'name' | 'mtime' | 'size';
export type SortOrder = 'asc' | 'desc';

/** En innlogging på Skjold-kontoen som venter på «Er det deg?». `valg` er de tre tallene (ett er riktig). */
export interface Ventende { rid: string; navn: string; sted: string; t: number; valg: number[] }
export interface GodkjennStatus { ventende: Ventende[]; trengerNyInnlogging: boolean; tilgjengelig: boolean }
/** Koden fra en server som skal kobles til Skjold-kontoen («Skriv inn kode»). */
export interface KobleInfo { kode: string; navn: string; type: string; versjon: string; fra: string; adresser: string[]; innlogging: boolean; fjerntilgang: boolean }

/** En ekstern disk (Skjold Drive Lager), f.eks. et datasett på TrueNAS. Filene har id `disk:<id>:<sti>`. */
export interface Disk {
  id: string;
  name: string;
  online: boolean;
  host: string | null;
  read_only: boolean;
  total_bytes: number | null;
  free_bytes: number | null;
  backup: boolean;
  last_seen_at: number | null;
  root_id: string;
}

/** En gjest invitert på e-post (GET /api/invitasjoner, docs/epost.md). */
export interface Invitasjon {
  id: string;
  email: string;
  navn: string | null;
  rolle: 'viewer' | 'commenter' | 'editor';
  status: 'invitert' | 'apnet' | 'utlopt';
  melding: string | null;
  sendt_at: number | null;
  apnet_at: number | null;
  sist_sett: number | null;
  utloper: number;
}

export type EpostSvar = { sent: true; via: string } | { sent: false; reason: string };

/** En låst mappe og om den er låst opp for denne økten (GET /api/laast). */
export interface LaastMappe {
  id: string;
  name: string;
  path: string;
  apen: boolean;
  /** Når den låses igjen av seg selv (ms), hvis den er åpen. */
  utloper_at: number | null;
  minutter: number;
}
