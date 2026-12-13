import * as N from './normalize';
import { cleanPath } from './paths';
import type { EpostSvar, Invitasjon, LaastMappe } from './types';
import type { ActivityItem, ChangesPage, Disk, GodkjennStatus, KobleInfo, SkjoldConfig, Entry, EntryInfo, HomeData, Label, LabelKey, Me, MyShare, Project, Share, SortKey, SortOrder, SystemInfo, Usage, Version } from './types';

// Klienten mot Skjold Drive-serveren (kontrakten v1). Ren TypeScript uten React Native, så den kan testes
// mot den falske serveren (tests/client.test.ts). src/api.ts legger på lagring av innloggingen.

export class ApiError extends Error {
  constructor(public status: number, message: string, public body?: unknown) {
    super(message);
  }
}

/** Serveren vil ha koden fra autentiseringsappen (tofaktor) før innloggingen er ferdig. */
export const trengerTofaktor = (e: unknown): boolean =>
  e instanceof ApiError && e.status === 401 && Boolean((e.body as { two_factor?: boolean } | undefined)?.two_factor);

export type Query = Record<string, string | number | boolean | undefined | null>;

/** «drive.eksempel.no» → «https://drive.eksempel.no». Lokale adresser får http. Fjerner «/» på slutten. */
export function normalizeUrl(u: string): string {
  let s = u.trim().replace(/\/+$/, '');
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) {
    const local = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)|\.local\b|:\d+$/.test(s);
    s = `${local ? 'http' : 'https'}://${s}`;
  }
  return s;
}

export function errorMessage(status: number, body: unknown): string {
  const m = body && typeof body === 'object' ? ((body as { message?: string }).message ?? (body as { error?: string }).error) : null;
  if (m) return String(m);
  if (status === 0) return 'Får ikke kontakt med serveren. Sjekk adressen og nettet.';
  if (status === 401) return 'Feil brukernavn eller passord.';
  if (status === 403) return 'Du har ikke tilgang til dette.';
  if (status === 404) return 'Fant ikke filen eller mappen.';
  if (status === 409) return 'Det finnes allerede noe med det navnet.';
  if (status === 412) return 'Filen er endret et annet sted i mellomtiden.';
  if (status === 413) return 'Filen er for stor for serveren.';
  if (status === 507) return 'Lagringsplassen er full.';
  if (status >= 502 && status <= 504) return 'Får ikke kontakt med serveren akkurat nå. Prøv igjen om litt.';
  return `Serveren svarte ${status}.`;
}

export function withQuery(url: string, query?: Query): string {
  if (!query) return url;
  const qs = Object.entries(query)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return qs ? url + (url.includes('?') ? '&' : '?') + qs : url;
}

export interface ClientOptions {
  base?: string;
  token?: string;
  fetch?: typeof fetch;
  /** Web fra samme server: send informasjonskapselen. */
  credentials?: RequestCredentials;
  /** Kalles når serveren svarer 401 på et vanlig kall (økten er utløpt). */
  onUnauthorized?: () => void;
  deviceName?: string;
}

/** Spør etter `path` eller `id`, slik kontrakten sier. */
export type Ref = string | { id: string };
const refQuery = (r: Ref): Query => (typeof r === 'string' ? { path: cleanPath(r) } : { id: r.id });
/** Samme som refQuery, men for JSON-body (`path` eller `id`). */
const refBody = (r: Ref): Record<string, string> => (typeof r === 'string' ? { path: cleanPath(r) } : { id: r.id });
/** Kilde for flytt/kopi: `{from}` eller `{id}` (v1.1). */
const fromBody = (r: Ref): Record<string, string> => (typeof r === 'string' ? { from: cleanPath(r) } : { id: r.id });
/** Mål for flytt/kopi: en sti, eller en mappe (id) og et navn (v1.1, for mapper som er delt med meg). */
export type Dest = string | { parent_id: string; name?: string };
const toBody = (d: Dest): Record<string, string> => (typeof d === 'string' ? { to: cleanPath(d) } : { parent_id: d.parent_id, ...(d.name ? { name: d.name } : {}) });

/** Rotmappa har id «root» (v1.1). */
export const ROOT_ID = 'root';

/** Svaret fra skanne-innboksen: fila, mappa den havnet i, og hva serveren leste ut av teksten. */
export interface SkannResultat {
  fil: Entry;
  mappe: string;
  type: string | null;
  dato: string | null;
  avsender: string | null;
  /** «ok», «mangler» (ingen tekstgjenkjenning på serveren) eller «feilet». */
  ocr: 'ok' | 'mangler' | 'feilet';
}

export class DriveClient {
  base: string;
  token: string;
  private f: typeof fetch;
  credentials?: RequestCredentials;
  onUnauthorized?: () => void;
  deviceName?: string;

  constructor(o: ClientOptions = {}) {
    this.base = o.base ? normalizeUrl(o.base) : '';
    this.token = o.token ?? '';
    this.f = o.fetch ?? ((...a) => fetch(...a));
    this.credentials = o.credentials;
    this.onUnauthorized = o.onUnauthorized;
    this.deviceName = o.deviceName;
  }

  url(path: string, query?: Query): string {
    return withQuery(this.base + path, query);
  }

  get authHeaders(): Record<string, string> {
    return this.token ? { Authorization: `Bearer ${this.token}` } : {};
  }

  async raw(path: string, init: { method?: string; query?: Query; body?: unknown; headers?: Record<string, string>; base?: string; json?: boolean } = {}): Promise<Response> {
    const base = init.base ?? this.base;
    if (!base) throw new ApiError(0, 'Ingen server valgt.');
    const full = withQuery((init.base ? normalizeUrl(init.base) : this.base) + path, init.query);
    const headers: Record<string, string> = { Accept: 'application/json', ...(!init.base || normalizeUrl(init.base) === this.base ? this.authHeaders : {}), ...init.headers };
    let body: BodyInit | undefined;
    if (init.body !== undefined) {
      if (init.json === false) body = init.body as BodyInit;
      else { body = JSON.stringify(init.body); headers['Content-Type'] = 'application/json'; }
    }
    let res: Response;
    try {
      res = await this.f(full, { method: init.method ?? 'GET', headers, body, credentials: this.credentials });
    } catch {
      throw new ApiError(0, errorMessage(0, null));
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      let b: unknown = text;
      try { b = text ? JSON.parse(text) : null; } catch { /* tekst */ }
      if (res.status === 401 && !init.base && !path.startsWith('/api/auth/')) this.onUnauthorized?.();
      throw new ApiError(res.status, errorMessage(res.status, b), b);
    }
    return res;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async req<T = any>(path: string, init: { method?: string; query?: Query; body?: unknown; base?: string } = {}): Promise<T> {
    const res = await this.raw(path, init);
    const text = await res.text();
    try { return (text ? JSON.parse(text) : null) as T; } catch { return text as unknown as T; }
  }

  // ---------- Server og innlogging ----------

  async systemInfo(base?: string): Promise<SystemInfo> {
    return N.systemInfo(await this.req('/api/system/info', { base }));
  }

  async setupStatus(base?: string): Promise<{ needsAdmin: boolean }> {
    const r = await this.req<{ needsAdmin?: boolean; needs_admin?: boolean }>('/api/setup', { base });
    return { needsAdmin: Boolean(r?.needsAdmin ?? r?.needs_admin) };
  }

  async setup(base: string, input: { username: string; email: string; password: string }): Promise<{ token: string; user: Me } | null> {
    const r = await this.req<{ token?: string; user?: unknown }>('/api/setup', { base, method: 'POST', body: input });
    return r?.token ? { token: r.token, user: N.me(r.user) } : null;
  }

  /**
   * `login` er brukernavn eller e-post. `code` er koden fra autentiseringsappen (eller en reservekode) når brukeren
   * har tofaktor. Uten den svarer serveren 401 med `two_factor: true` (se `trengerTofaktor`).
   */
  async login(base: string, login: string, password: string, code?: string): Promise<{ token: string; user: Me }> {
    const l = login.trim();
    const body = { ...(l.includes('@') ? { email: l } : { username: l }), password, device_name: this.deviceName, ...(code ? { code: code.trim() } : {}) };
    const r = await this.req<{ token?: string; user?: unknown }>('/api/auth/login', { base, method: 'POST', body });
    if (!r?.token) throw new ApiError(500, 'Serveren sendte ikke noe token.');
    return { token: r.token, user: N.me(r.user) };
  }

  async logout() {
    await this.req('/api/auth/logout', { method: 'POST', body: {} });
  }

  /**
   * Det appen trenger for sin egen PKCE-innlogging hos Skjold (samme som Skjold Bilder):
   * {enabled, issuer, client_id, authorization_endpoint, scope, app_redirect_uris}.
   */
  async skjoldConfig(base: string): Promise<SkjoldConfig> {
    const r = await this.req<{ enabled?: boolean; issuer?: string; client_id?: string; authorization_endpoint?: string | null; scope?: string; app_redirect_uris?: unknown; passkey?: boolean }>('/api/auth/skjold/config', { base });
    return {
      enabled: Boolean(r?.enabled),
      issuer: r?.issuer,
      clientId: r?.client_id,
      authorizationEndpoint: r?.authorization_endpoint,
      scope: r?.scope,
      appRedirectUris: Array.isArray(r?.app_redirect_uris) ? r.app_redirect_uris.map(String) : [],
      passkey: Boolean(r?.enabled && r?.passkey),
    };
  }

  async skjoldApp(base: string, code: string, codeVerifier: string, redirectUri: string): Promise<{ token: string; user: Me }> {
    const r = await this.req<{ token?: string; user?: unknown }>('/api/auth/skjold/app', { base, method: 'POST', body: { code, code_verifier: codeVerifier, redirect_uri: redirectUri } });
    if (!r?.token) throw new ApiError(500, 'Serveren sendte ikke noe token.');
    return { token: r.token, user: N.me(r.user) };
  }

  async me(): Promise<Me> { return N.me(await this.req('/api/me')); }

  // ---------- «Godkjenn innlogging» og «Skriv inn kode» (Skjold Cloud via serveren) ----------

  /** Innlogginger på Skjold-kontoen som venter på godkjenning. `trengerNyInnlogging`: logg inn med Skjold på nytt. */
  async godkjenn(): Promise<GodkjennStatus> {
    const r = await this.req<{ ventende?: unknown; trengerNyInnlogging?: boolean; tilgjengelig?: boolean }>('/api/skjold/godkjenn');
    const ventende = (Array.isArray(r?.ventende) ? r.ventende : []).map((x: any) => ({
      rid: String(x?.rid ?? ''), navn: String(x?.navn ?? ''), sted: String(x?.sted ?? ''), t: Number(x?.t ?? 0),
      valg: Array.isArray(x?.valg) ? x.valg.map(Number) : [],
    })).filter((x) => x.rid && x.valg.length);
    return { ventende, trengerNyInnlogging: Boolean(r?.trengerNyInnlogging), tilgjengelig: r?.tilgjengelig !== false };
  }

  /** Svar på «Er det deg?»: tallet fra den andre skjermen, eller «avvis». */
  async godkjennSvar(rid: string, svar: number | 'avvis'): Promise<'godkjent' | 'avvist'> {
    const r = await this.req<{ status?: string }>(`/api/skjold/godkjenn/${encodeURIComponent(rid)}`, { method: 'POST', body: { svar } });
    return r?.status === 'godkjent' ? 'godkjent' : 'avvist';
  }

  async kobleInfo(kode: string): Promise<KobleInfo> {
    const r = await this.req<any>('/api/skjold/koble', { query: { kode } });
    return { kode: String(r?.kode ?? kode), navn: String(r?.navn ?? ''), type: String(r?.type ?? ''), versjon: String(r?.versjon ?? ''), fra: String(r?.fra ?? ''),
      adresser: Array.isArray(r?.adresser) ? r.adresser.map(String) : [], innlogging: Boolean(r?.innlogging), fjerntilgang: Boolean(r?.fjerntilgang) };
  }

  async koble(kode: string, ja: boolean, fjern?: boolean): Promise<{ status: 'koblet' | 'avvist'; navn: string; adresse: string }> {
    const r = await this.req<any>('/api/skjold/koble', { method: 'POST', body: { kode, svar: ja ? 'ja' : 'nei', ...(fjern === false ? { fjern: false } : {}) } });
    return { status: r?.status === 'koblet' ? 'koblet' : 'avvist', navn: String(r?.navn ?? ''), adresse: String(r?.adresse ?? '') };
  }

  // ---------- Filer ----------

  /** Innholdet i en mappe. Delte mapper fra andre åpnes med id. */
  async list(ref: Ref, sort: SortKey = 'name', order: SortOrder = 'asc'): Promise<{ folder: Entry; entries: Entry[] }> {
    const r = await this.req('/api/files', { query: { ...refQuery(ref), sort, order } });
    return { folder: N.entry(r?.folder ?? { path: typeof ref === 'string' ? ref : '/', type: 'folder' }), entries: N.entries(r) };
  }

  // ---------- Eksterne disker (Skjold Drive Lager) ----------

  /** Diskene til brukeren. Eldre servere uten disker gir en tom liste. */
  async disks(): Promise<Disk[]> {
    try {
      const r = await this.req<any>('/api/disks');
      return (Array.isArray(r?.disks) ? r.disks : []).map((d: any): Disk => ({
        id: String(d.id), name: String(d.name ?? 'Disk'), online: Boolean(d.online), host: d.host ?? null, read_only: Boolean(d.read_only),
        total_bytes: typeof d.total_bytes === 'number' ? d.total_bytes : null, free_bytes: typeof d.free_bytes === 'number' ? d.free_bytes : null,
        backup: Boolean(d.backup), last_seen_at: typeof d.last_seen_at === 'number' ? d.last_seen_at : null, root_id: String(d.root_id ?? `disk:${d.id}:/`),
      }));
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return [];
      throw e;
    }
  }

  /** En mappe på en disk. 503 med «Disken er ikke tilkoblet» når den er av. */
  async diskList(id: string, path: string): Promise<{ folder: Entry; entries: Entry[] }> {
    const r = await this.req(`/api/disks/${encodeURIComponent(id)}/files`, { query: { path: cleanPath(path) } });
    return { folder: N.entry(r?.folder ?? { path, type: 'folder' }), entries: N.entries(r) };
  }

  async info(ref: Ref): Promise<EntryInfo> { return N.info(await this.req('/api/files/info', { query: refQuery(ref) })); }

  downloadUrl(ref: Ref, inline = false): string {
    return this.url('/api/files/download', { ...refQuery(ref), inline: inline ? 1 : undefined });
  }

  zipUrl(path: string): string { return this.url('/api/files/zip', { path: cleanPath(path) }); }

  /** `v` (starten av etag) gir ny adresse når fila endres, så bufferen ikke viser en gammel miniatyr. */
  thumbUrl(ref: Ref, size: 256 | 1024 = 256, v?: string): string { return this.url('/api/thumb', { ...refQuery(ref), size, v: v || undefined }); }

  async text(ref: Ref, max = 512 * 1024): Promise<{ text: string; truncated: boolean }> {
    const res = await this.raw('/api/files/download', { query: { ...refQuery(ref), inline: 1 }, headers: { Range: `bytes=0-${max - 1}`, Accept: '*/*' } });
    const t = await res.text();
    const total = Number(res.headers.get('content-range')?.split('/')[1] ?? NaN);
    return { text: t, truncated: res.status === 206 && Number.isFinite(total) && total > max };
  }

  /** Liten fil i ett kall (rå body). `ifMatch` gir 412 ved konflikt. */
  async upload(path: string, body: BodyInit, opts: { mtime?: number; ifMatch?: string; conflict?: 'rename'; mime?: string } = {}): Promise<Entry> {
    const res = await this.raw('/api/files/upload', {
      method: 'PUT',
      query: { path: cleanPath(path), mtime: opts.mtime, conflict: opts.conflict },
      body,
      json: false,
      headers: { 'Content-Type': opts.mime || 'application/octet-stream', ...(opts.ifMatch ? { 'If-Match': opts.ifMatch } : {}) },
    });
    return N.entry(await res.json());
  }

  uploadUrl(path: string, opts: { mtime?: number; conflict?: 'rename' } = {}): string {
    return this.url('/api/files/upload', { path: cleanPath(path), mtime: opts.mtime, conflict: opts.conflict });
  }

  // Store filer i biter.
  async startUpload(path: string, size: number, mtime?: number): Promise<{ id: string; chunk_size: number }> {
    const r = await this.req('/api/uploads', { method: 'POST', body: { path: cleanPath(path), size, mtime } });
    return { id: String(r.id), chunk_size: Number(r.chunk_size) || 0 };
  }
  chunkUrl(id: string, offset: number): string { return this.url(`/api/uploads/${encodeURIComponent(id)}`, { offset }); }
  async putChunk(id: string, offset: number, body: BodyInit): Promise<void> {
    await this.raw(`/api/uploads/${encodeURIComponent(id)}`, { method: 'PUT', query: { offset }, body, json: false, headers: { 'Content-Type': 'application/octet-stream' } });
  }
  async uploadOffset(id: string): Promise<number> { return Number((await this.req(`/api/uploads/${encodeURIComponent(id)}`))?.offset ?? 0); }
  async finishUpload(id: string, sha256?: string): Promise<Entry> {
    return N.entry(await this.req(`/api/uploads/${encodeURIComponent(id)}/finish`, { method: 'POST', body: sha256 ? { sha256 } : {} }));
  }

  // Skanne-innboksen: sidene lastes opp én og én, og serveren lager PDF, leser teksten og sorterer til riktig mappe.
  async skannStart(): Promise<{ id: string; maks_sider: number }> {
    const r = await this.req('/api/skann', { method: 'POST', body: {} });
    return { id: String(r.id), maks_sider: Number(r.maks_sider) || 30 };
  }
  skannSideUrl(id: string, nr: number): string { return this.url(`/api/skann/${encodeURIComponent(id)}/sider/${nr}`); }
  async skannFerdig(id: string, b: { tittel?: string; mappe?: string } = {}): Promise<SkannResultat> {
    const r = await this.req(`/api/skann/${encodeURIComponent(id)}/ferdig`, { method: 'POST', body: b });
    return { fil: N.entry(r?.fil), mappe: String(r?.mappe ?? ''), type: r?.type ?? null, dato: r?.dato ?? null, avsender: r?.avsender ?? null, ocr: r?.ocr === 'ok' || r?.ocr === 'feilet' ? r.ocr : 'mangler' };
  }
  async skannAvbryt(id: string): Promise<void> { await this.req(`/api/skann/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => undefined); }

  /** Ny mappe. Med `{parent_id, name}` i en mappe som er delt med meg. */
  async mkdir(dest: string | { parent_id: string; name: string }): Promise<Entry> {
    const body = typeof dest === 'string' ? { path: cleanPath(dest) } : dest;
    return N.entry(await this.req('/api/files/folder', { method: 'POST', body }));
  }
  /** Gi nytt navn i samme mappe (v1.1). */
  async rename(ref: Ref, name: string): Promise<Entry> { return N.entry(await this.req('/api/files/rename', { method: 'POST', body: { ...refBody(ref), name } })); }
  /** Flytt. 409 når navnet er tatt, med mindre `overwrite` (da går det som lå der i papirkurven). Mapper tar med alt under. */
  async move(from: Ref, to: Dest, opts: { overwrite?: boolean } = {}): Promise<Entry> {
    return N.entry(await this.req('/api/files/move', { method: 'POST', body: { ...fromBody(from), ...toBody(to), ...(opts.overwrite ? { overwrite: true } : {}) } }));
  }
  async copy(from: Ref, to: Dest, opts: { overwrite?: boolean } = {}): Promise<Entry> {
    return N.entry(await this.req('/api/files/copy', { method: 'POST', body: { ...fromBody(from), ...toBody(to), ...(opts.overwrite ? { overwrite: true } : {}) } }));
  }
  /** Til papirkurven. Flere på en gang med en liste av id-er (`?ids=a,b,c`). */
  async remove(ref: Ref | string[]): Promise<void> {
    const query = Array.isArray(ref) ? { ids: ref.join(',') } : refQuery(ref);
    await this.req('/api/files', { method: 'DELETE', query });
  }
  /** Mappefarge (v1.2): `#rrggbb`, eller null for standard. */
  async setColor(ref: Ref, color: string | null): Promise<Entry> { return N.entry(await this.req('/api/files', { method: 'PATCH', body: { ...refBody(ref), color } })); }
  /** Aktivitet (v1.2): nye filer, endringer, flytting, sletting og deling. */
  async activity(before?: number): Promise<ActivityItem[]> { return N.activity(await this.req('/api/activity', { query: { limit: '60', ...(before ? { before: String(before) } : {}) } })); }
  async star(ref: Ref, starred: boolean): Promise<void> { await this.req('/api/files/star', { method: 'POST', body: { ...refBody(ref), starred } }); }

  /** Søk (v1.2 tar også `source`, `label`, `modified_after` og `sort`). Kan gjøres med bare filtre. */
  async search(q: string, type?: string, opts: { source?: 'mine' | 'shared' | 'all'; label?: LabelKey; modified_after?: number; sort?: 'size' } = {}): Promise<Entry[]> {
    return N.entries(await this.req('/api/search', { query: { q: q || undefined, type, ...opts } }));
  }

  // ---------- Hjem, festede, etiketter og prosjekter (v1.2) ----------

  async home(): Promise<HomeData> { return N.home(await this.req('/api/home')); }
  async pins(): Promise<Entry[]> { return N.entries(await this.req('/api/pins')); }
  /** Fest på Hjem, eller løsne. */
  async pin(id: string, on: boolean): Promise<Entry[]> {
    return N.entries(on ? await this.req('/api/pins', { method: 'POST', body: { id } }) : await this.req(`/api/pins/${encodeURIComponent(id)}`, { method: 'DELETE' }));
  }
  async labels(): Promise<Label[]> { return N.labels(await this.req('/api/labels')); }
  /** Endre farge, etiketter eller stjerne (`PATCH /api/files`). */
  async patch(ref: Ref, body: { color?: string | null; labels?: LabelKey[]; starred?: boolean }): Promise<Entry> {
    return N.entry(await this.req('/api/files', { method: 'PATCH', body: { ...refBody(ref), ...body } }));
  }
  async projects(): Promise<Project[]> { const r = await this.req('/api/projects'); return (Array.isArray(r?.projects) ? r.projects : []).map(N.project); }
  async project(id: string): Promise<Project & { entries: Entry[] }> {
    const r = await this.req(`/api/projects/${encodeURIComponent(id)}`);
    return { ...N.project(r), entries: N.entries(r) };
  }
  async createProject(b: { name: string; description?: string; color?: string | null; ids?: string[] }): Promise<Project> { return N.project(await this.req('/api/projects', { method: 'POST', body: b })); }
  async editProject(id: string, b: { name?: string; description?: string; color?: string | null }): Promise<Project> { return N.project(await this.req(`/api/projects/${encodeURIComponent(id)}`, { method: 'PATCH', body: b })); }
  async deleteProject(id: string): Promise<void> { await this.req(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' }); }
  async addToProject(id: string, ids: string[]): Promise<Project> { return N.project(await this.req(`/api/projects/${encodeURIComponent(id)}/files`, { method: 'POST', body: { ids } })); }
  async removeFromProject(id: string, ids: string[]): Promise<Project> { return N.project(await this.req(`/api/projects/${encodeURIComponent(id)}/files`, { method: 'DELETE', body: { ids } })); }
  /** En snarvei til Skjold Skriv/Notat (huskes som åpnet). */
  async snarvei(id: string): Promise<unknown> { return this.req('/api/snarvei', { query: { id } }); }
  async recent(): Promise<Entry[]> { return N.entries(await this.req('/api/recent')); }
  async starred(): Promise<Entry[]> { return N.entries(await this.req('/api/starred')); }
  async sharedWithMe(): Promise<Entry[]> { return N.entries(await this.req('/api/shared-with-me')); }

  async versions(path: string): Promise<Version[]> {
    const r = await this.req('/api/files/versions', { query: { path: cleanPath(path) } });
    return (Array.isArray(r?.versions) ? r.versions : []).map(N.version);
  }
  async restoreVersion(id: string): Promise<void> { await this.req(`/api/files/versions/${encodeURIComponent(id)}/restore`, { method: 'POST', body: {} }); }

  async trash(): Promise<Entry[]> { return N.entries(await this.req('/api/trash')); }
  async restoreTrash(ids: string[]): Promise<void> { await this.req('/api/trash/restore', { method: 'POST', body: { ids } }); }
  /** Uten ids: tøm hele papirkurven. */
  async emptyTrash(ids?: string[]): Promise<void> { await this.req('/api/trash', { method: 'DELETE', body: ids ? { ids } : {} }); }

  async usage(): Promise<Usage> { return N.usage(await this.req('/api/usage')); }

  /** `reset: true` i svaret betyr at serveren ikke kjente cursoren, og at svaret er hele treet (som cursor=0). */
  async changes(cursor: number, limit = 1000): Promise<ChangesPage> { return N.changesPage(await this.req('/api/changes', { query: { cursor, limit } })); }

  /** Long-poll (v1.1): svarer når noe er endret etter `cursor`, eller etter `timeout` sekunder. `cursor=-1` gir bare gjeldende cursor. */
  async waitChanges(cursor: number, timeout?: number): Promise<{ changed: boolean; cursor: number }> {
    const r = await this.req('/api/changes/wait', { query: { cursor, timeout } });
    return { changed: Boolean(r?.changed), cursor: Number(r?.cursor) || 0 };
  }

  // ---------- Deling ----------

  async createLink(path: string, opts: { expires_at?: number | string; password?: string; allow_upload?: boolean; role?: 'viewer' | 'editor' } = {}): Promise<Share> {
    return N.share(await this.req('/api/shares', { method: 'POST', body: { path: cleanPath(path), kind: 'link', ...opts } }));
  }
  async shareWithUser(path: string, who: { user_id?: string; email?: string }, role: 'viewer' | 'editor'): Promise<Share> {
    return N.share(await this.req('/api/shares', { method: 'POST', body: { path: cleanPath(path), kind: 'user', ...who, role } }));
  }
  async shares(path: string): Promise<Share[]> {
    const r = await this.req('/api/shares', { query: { path: cleanPath(path) } });
    const list = Array.isArray(r) ? r : (r?.shares ?? []);
    return (list as unknown[]).map(N.share);
  }
  /** Alle mine delinger (lenker og personer), med hva som er delt. */
  async myShares(): Promise<MyShare[]> {
    const r = await this.req('/api/shares');
    return ((Array.isArray(r) ? r : (r?.shares ?? [])) as unknown[]).map(N.myShare);
  }
  /** Del med en e-postadresse: invitasjon til en gjest uten konto (docs/epost.md), eller vanlig deling med en bruker her. */
  async shareEmail(path: string, body: { email: string; role: 'viewer' | 'commenter' | 'editor'; message?: string; dager?: number }): Promise<{ url: string; email: EpostSvar; invitasjon?: Invitasjon }> {
    return this.req('/api/shares/email', { method: 'POST', body: { path: cleanPath(path), ...body } });
  }
  async invitations(path: string): Promise<Invitasjon[]> {
    const r = await this.req('/api/invitasjoner', { query: { path: cleanPath(path) } });
    return (r?.invitasjoner ?? []) as Invitasjon[];
  }
  async resendInvitation(id: string, message?: string): Promise<{ url: string; email: EpostSvar }> {
    return this.req(`/api/invitasjoner/${encodeURIComponent(id)}/send`, { method: 'POST', body: message ? { message } : {} });
  }
  async removeInvitation(id: string): Promise<void> { await this.req(`/api/invitasjoner/${encodeURIComponent(id)}`, { method: 'DELETE' }); }
  /** Hvordan serveren sender e-post: `smtp`, `skjold-post` eller `null` (eieren kopierer lenken). */
  async emailSetup(): Promise<string | null> {
    const r = await this.req('/api/epost').catch(() => null);
    return (r?.oppsett as string | null) ?? null;
  }
  async deleteShare(id: string): Promise<void> { await this.req(`/api/shares/${encodeURIComponent(id)}`, { method: 'DELETE' }); }
  shareUrl(s: Share): string { return s.url || (s.token ? `${this.base}/s/${s.token}` : this.base); }

  // ---------- Låste mapper ----------

  /** Mine låste mapper, og om de er åpne for denne økten. */
  async laaste(): Promise<LaastMappe[]> {
    const r = await this.req('/api/laast').catch((e) => { if (e instanceof ApiError && e.status === 404) return { mapper: [] }; throw e; });
    return ((r?.mapper ?? []) as any[]).map((m): LaastMappe => ({
      id: String(m.id), name: String(m.name ?? ''), path: cleanPath(String(m.path ?? '/')), apen: Boolean(m.apen),
      utloper_at: typeof m.utloper_at === 'number' ? m.utloper_at : null, minutter: Number(m.minutter) || 15,
    }));
  }
  /** Lås en mappe som finnes (`{id}`), eller lag en ny låst mappe (`{parent_id, name}` eller `{path}`). Gjenopprettingsnøkkelen vises bare nå. */
  async laas(b: { id?: string; path?: string; parent_id?: string; name?: string; passord: string }): Promise<{ mappe: Entry; gjenopprettingsnokkel: string }> {
    const r = await this.req('/api/laast', { method: 'POST', body: b });
    return { mappe: N.entry(r?.mappe), gjenopprettingsnokkel: String(r?.gjenopprettingsnokkel ?? '') };
  }
  /** Lås opp for denne økten. Feil passord gir 403 (`feil: 'passord'`), for mange forsøk 429 (`retry_after`). */
  async laasOpp(id: string, b: { passord?: string; gjenopprettingsnokkel?: string }): Promise<void> {
    await this.req(`/api/laast/${encodeURIComponent(id)}/opp`, { method: 'POST', body: b });
  }
  /** «Lås nå»: glemmer nøkkelen på alle enheter. */
  async laasNaa(id: string): Promise<void> { await this.req(`/api/laast/${encodeURIComponent(id)}/laas`, { method: 'POST', body: {} }); }
  async laasPassord(id: string, b: { passord?: string; gjenopprettingsnokkel?: string; nytt_passord: string }): Promise<void> {
    await this.req(`/api/laast/${encodeURIComponent(id)}/passord`, { method: 'PUT', body: b });
  }
  async fjernLaas(id: string, passord: string): Promise<void> {
    await this.req(`/api/laast/${encodeURIComponent(id)}`, { method: 'DELETE', body: { passord } });
  }
}
