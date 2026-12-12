import type { FastifyInstance } from 'fastify';
import type { App } from '../app.js';
import { HttpError, requireUser, str } from '../http.js';
import { freeName, joinPath, type FileRow } from '../store.js';
import { brukerModus } from './tilgang.js';

/**
 * Lagringen i Kontor-appene (Skjold Dokument, Regneark og Presentasjon), som AutoSave i Word:
 *
 *  - «Lagre i Skjold Drive» (autolagring) på eller av, for hver bruker og fil. Standard er på. Av: motoren lagrer
 *    fortsatt av seg selv (det kan den ikke slås av for), men WOPI-verten legger ikke disse lagringene i Drive når
 *    økten kommer fra appen (`a` i tilgangsnøkkelen). Bare «Lagre» (Action_Save fra appen) skriver filen.
 *    Nettleseren i Drive har ikke bryteren, så økter derfra lagrer alltid som før.
 *  - Midlertidige filer («Bare på denne enheten»): filen ligger i MIDLERTIDIG_MAPPE mens du redigerer, og appen sletter
 *    den for godt når du har lagret den på enheten. Glemmes den, slettes den etter MIDLERTIDIG_DAGER dager.
 *
 *   GET    /api/kontor/lagring/:id                 → {autolagre, midlertidig}
 *   PUT    /api/kontor/lagring/:id {autolagre?, midlertidig: false?} → {autolagre, midlertidig, entry?}
 *          (midlertidig: false flytter filen til «Skjold Kontor» og beholder den i Drive)
 *   DELETE /api/kontor/midlertidig/:id             → {ok}   (bare dine egne midlertidige filer, slettes for godt)
 */

export const MIDLERTIDIG_MAPPE = '/Skjold Kontor/Midlertidig';
export const MIDLERTIDIG_DAGER = 7;
const BEHOLD_MAPPE = '/Skjold Kontor';

/** Er dette en lagring motoren gjør av seg selv (tidtaker, når du slutter å skrive, eller når økten lukkes)? */
export function automatiskLagring(h: Record<string, string | string[] | undefined>): boolean {
  const ja = (navn: string) => {
    const v = h[`x-cool-wopi-${navn}`] ?? h[`x-lool-wopi-${navn}`];
    return String(Array.isArray(v) ? v[0] : v ?? '').toLowerCase() === 'true';
  };
  return ja('isautosave') || ja('isexitsave');
}

export class Lagring {
  constructor(private app: App) {
    // Egne tabeller som lages her (ingen migrering i db.ts), som låsene i wopi.ts.
    app.ctx.db.raw.exec('CREATE TABLE IF NOT EXISTS kontor_autolagring (user_id TEXT NOT NULL, file_id TEXT NOT NULL, PRIMARY KEY (user_id, file_id))');
    app.ctx.db.raw.exec('CREATE TABLE IF NOT EXISTS kontor_midlertidig (file_id TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at INTEGER NOT NULL)');
  }

  /** Lagres endringene fortløpende i Drive? (Raden finnes bare når brukeren har slått det av.) */
  autolagre(userId: string, fileId: string): boolean {
    return !this.app.ctx.db.get('SELECT 1 AS x FROM kontor_autolagring WHERE user_id = ? AND file_id = ?', userId, fileId);
  }

  settAutolagre(userId: string, fileId: string, på: boolean) {
    if (på) this.app.ctx.db.run('DELETE FROM kontor_autolagring WHERE user_id = ? AND file_id = ?', userId, fileId);
    else this.app.ctx.db.run('INSERT OR IGNORE INTO kontor_autolagring (user_id, file_id) VALUES (?, ?)', userId, fileId);
  }

  erMidlertidig(userId: string, fileId: string): boolean {
    return Boolean(this.app.ctx.db.get('SELECT 1 AS x FROM kontor_midlertidig WHERE file_id = ? AND user_id = ?', fileId, userId));
  }

  merkMidlertidig(userId: string, fileId: string, nå = Date.now()) {
    this.app.ctx.db.run('INSERT OR REPLACE INTO kontor_midlertidig (file_id, user_id, created_at) VALUES (?, ?, ?)', fileId, userId, nå);
  }

  private glem(fileId: string) {
    this.app.ctx.db.run('DELETE FROM kontor_midlertidig WHERE file_id = ?', fileId);
    this.app.ctx.db.run('DELETE FROM kontor_autolagring WHERE file_id = ?', fileId);
  }

  /** Slett en midlertidig fil for godt (papirkurven og så borte, uten sikkerhetsbuffer). */
  async slett(userId: string, fileId: string): Promise<void> {
    const { store } = this.app.ctx;
    const row = store.byId(fileId);
    this.glem(fileId);
    if (!row || row.owner_id !== userId) return;
    // Ligger den alt i papirkurven inne i en mappe, får den bli der (mappa slettes ikke herfra).
    if (row.trashed_at && row.trash_root !== row.id) return;
    if (!row.trashed_at) await store.trash(userId, row);
    await store.purge(userId, [row.id]);
  }

  /** Behold en midlertidig fil i Drive: flytt den til «Skjold Kontor» (ledig navn) og glem at den var midlertidig. */
  async behold(userId: string, row: FileRow): Promise<FileRow> {
    const { store } = this.app.ctx;
    this.app.ctx.db.run('DELETE FROM kontor_midlertidig WHERE file_id = ?', row.id);
    if (row.owner_id !== userId || !row.path.startsWith(`${MIDLERTIDIG_MAPPE}/`)) return row;
    await store.ensureFolder(userId, BEHOLD_MAPPE);
    const navn = freeName(row.name, (n) => Boolean(store.byPath(userId, joinPath(BEHOLD_MAPPE, n))));
    return store.move(userId, row, joinPath(BEHOLD_MAPPE, navn));
  }

  /** Rydd bort midlertidige filer som er eldre enn MIDLERTIDIG_DAGER (appen ble lukket før filen ble lagret). */
  async rydd(nå = Date.now()): Promise<number> {
    const gamle = this.app.ctx.db.all<{ file_id: string; user_id: string }>(
      'SELECT file_id, user_id FROM kontor_midlertidig WHERE created_at < ?', nå - MIDLERTIDIG_DAGER * 86_400_000,
    );
    for (const g of gamle) await this.slett(g.user_id, g.file_id).catch(() => undefined);
    return gamle.length;
  }
}

export function lagringRoutes(f: FastifyInstance, app: App, lagring: Lagring) {
  const { store } = app.ctx;

  /** Filen, når brukeren har tilgang (ellers 404, som resten av Kontor). */
  const filFor = (req: { user?: unknown; params: unknown }) => {
    const u = requireUser(req as never);
    const id = (req.params as { id: string }).id;
    const row = store.byId(id);
    if (!row || row.trashed_at || row.type !== 'file' || !brukerModus(store, u, row)) throw new HttpError(404, 'Filen finnes ikke');
    return { u, row };
  };

  f.get('/api/kontor/lagring/:id', async (req) => {
    const { u, row } = filFor(req);
    return { autolagre: lagring.autolagre(u.id, row.id), midlertidig: lagring.erMidlertidig(u.id, row.id) };
  });

  f.put('/api/kontor/lagring/:id', async (req) => {
    const { u, row } = filFor(req);
    const b = (req.body ?? {}) as Record<string, unknown>;
    if (b.autolagre !== undefined && typeof b.autolagre !== 'boolean') throw new HttpError(400, 'autolagre må være true eller false');
    if (typeof b.autolagre === 'boolean') lagring.settAutolagre(u.id, row.id, b.autolagre);
    let ny = row;
    if (b.midlertidig === false && lagring.erMidlertidig(u.id, row.id)) ny = await lagring.behold(u.id, row);
    return {
      autolagre: lagring.autolagre(u.id, ny.id),
      midlertidig: lagring.erMidlertidig(u.id, ny.id),
      ...(ny !== row ? { entry: store.entry(ny, u.id) } : {}),
    };
  });

  f.delete('/api/kontor/midlertidig/:id', async (req) => {
    const u = requireUser(req);
    const id = str((req.params as { id: string }).id) ?? '';
    // Bare filer som er merket som midlertidige for deg. Alt annet slettes i Drive som vanlig.
    if (!lagring.erMidlertidig(u.id, id)) throw new HttpError(404, 'Ingen midlertidig fil med denne id-en');
    await lagring.slett(u.id, id);
    return { ok: true };
  });
}
