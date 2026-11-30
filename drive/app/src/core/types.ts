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
  created_at?: number | string;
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
}

export type SortKey = 'name' | 'mtime' | 'size';
export type SortOrder = 'asc' | 'desc';
