import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { App } from './app.js';
import type { UserRow } from './auth.js';
import type { Db } from './db.js';
import { HttpError, requireAdmin, requireUser, str } from './http.js';
import { checkName, freeName, joinPath, within, type FileRow, type Store } from './store.js';

/**
 * Felles mapper per bolig (husstand). Administratoren lager en bolig («Hjemme», «Hytta») og velger medlemmene.
 * Mappa `/Bolig/<navn>` ligger i treet til eieren av boligen og deles automatisk med alle medlemmene som
 * redaktører. Nye medlemmer får tilgang med en gang; den som fjernes, mister den.
 *
 * For medlemmene ligger mappa på samme sti, `/Bolig/<navn>`, i deres egen Drive: stier under den peker til eierens
 * tre (access.ts), lista over `/Bolig` viser den (routes/files.ts), og synken (`/api/changes`) tar den med, så den
 * synkes til skrivebordet og appene som en vanlig mappe. Når medlemskapet endres, får medlemmets klienter hele treet
 * på nytt (`reset: true`), så mappa dukker opp eller forsvinner uten noe eget i klientene.
 *
 *   GET    /api/boliger                    → {boliger: [Bolig]}        (der du er medlem)
 *   GET    /api/admin/boliger              → {boliger: [Bolig]}        (alle)
 *   POST   /api/admin/boliger {navn, medlemmer: [id | brukernavn], eier_id?} → Bolig
 *   PATCH  /api/admin/boliger/:id {navn?, medlemmer?, legg_til?, fjern?} → Bolig
 *   DELETE /api/admin/boliger/:id          → {ok, mappe}               (mappa blir liggende hos eieren)
 */

export const BOLIG_ROT = '/Bolig';
export const boligSti = (navn: string) => joinPath(BOLIG_ROT, navn);

interface BoligRad { id: string; navn: string; eier_id: string; mappe_id: string | null; created_at: number; updated_at: number }
export interface BoligTilgang { id: string; navn: string; eier_id: string; sti: string }

/** Boligene brukeren er medlem av uten å eie dem: mappene som ligger hos en annen. */
export function lånteBoliger(db: Db, uid: string): BoligTilgang[] {
  return db
    .all<BoligRad>(`SELECT b.* FROM boliger b JOIN bolig_medlemmer m ON m.bolig_id = b.id WHERE m.user_id = ? AND b.eier_id != ? ORDER BY b.navn`, uid, uid)
    .map((b) => ({ id: b.id, navn: b.navn, eier_id: b.eier_id, sti: boligSti(b.navn) }));
}

/** Eieren av treet en sti hører til, når stien ligger i en bolig brukeren er (lånt) medlem av. */
export function boligEier(db: Db, uid: string, path: string): BoligTilgang | null {
  if (!within(path, BOLIG_ROT) || path === BOLIG_ROT) return null;
  return lånteBoliger(db, uid).find((b) => within(path, b.sti)) ?? null;
}

/** Bolig-mappene som skal vises når medlemmet åpner sin egen /Bolig. */
export function boligMapper(store: Store, uid: string): FileRow[] {
  return lånteBoliger(store.db, uid).map((b) => store.byPath(b.eier_id, b.sti)).filter((r): r is FileRow => Boolean(r));
}

/**
 * Mapper som ikke kan flyttes, gis nytt navn eller slettes fra Drive: bolig-mappa og mappene over den hos eieren.
 * Gir en feilmelding, eller null.
 */
export function boligSperre(db: Db, row: FileRow): string | null {
  if (row.type !== 'folder') return null;
  const b = db.all<BoligRad>('SELECT * FROM boliger WHERE eier_id = ?', row.owner_id).find((x) => within(boligSti(x.navn), row.path));
  return b ? `Mappa hører til boligen «${b.navn}». Administratoren kan endre eller fjerne boligen.` : null;
}

/** Synk-cursoren til brukeren: egne endringer og endringer i boligene. */
export function synkCursor(store: Store, uid: string, boliger = lånteBoliger(store.db, uid)): number {
  let c = store.cursor(uid);
  for (const b of boliger) {
    const s = store.db.get<{ s: number | null }>(
      'SELECT max(seq) AS s FROM changes WHERE user_id = ? AND (path = ? OR substr(path, 1, ?) = ? OR from_path = ? OR substr(from_path, 1, ?) = ?)',
      b.eier_id, b.sti, b.sti.length + 1, `${b.sti}/`, b.sti, b.sti.length + 1, `${b.sti}/`,
    )?.s ?? 0;
    if (s > c) c = s;
  }
  return c;
}

const NULLSTILL = (uid: string) => `synk_nullstill:${uid}`;
/** Seq der medlemskapet sist ble endret: klienter med eldre cursor får hele treet på nytt. */
export const nullstiltVed = (db: Db, uid: string) => db.getSetting<number>(NULLSTILL(uid)) ?? 0;

export class Boliger {
  constructor(private app: App) {}

  private get db() {
    return this.app.ctx.db;
  }
  private get store() {
    return this.app.ctx.store;
  }

  rad(id: string): BoligRad {
    const b = this.db.get<BoligRad>('SELECT * FROM boliger WHERE id = ?', id);
    if (!b) throw new HttpError(404, 'Boligen finnes ikke');
    return b;
  }

  vis(b: BoligRad, uid?: string) {
    const bruker = (u: Pick<UserRow, 'id' | 'username' | 'name' | 'avatar_url'>) => ({ id: u.id, username: u.username, name: u.name || u.username, avatar_url: u.avatar_url });
    const eier = this.db.get<UserRow>('SELECT * FROM users WHERE id = ?', b.eier_id)!;
    const medlemmer = this.db.all<UserRow>(
      'SELECT u.* FROM bolig_medlemmer m JOIN users u ON u.id = m.user_id WHERE m.bolig_id = ? ORDER BY u.name, u.username', b.id,
    );
    const mappe = this.store.byPath(b.eier_id, boligSti(b.navn));
    return {
      id: b.id,
      navn: b.navn,
      sti: boligSti(b.navn),
      mappe_id: mappe?.id ?? null,
      eier: bruker(eier),
      er_eier: uid === b.eier_id,
      medlemmer: medlemmer.map(bruker),
      created_at: b.created_at,
      updated_at: b.updated_at,
    };
  }

  /** Brukeren fra en id eller et brukernavn (aktive brukere). */
  bruker(nøkkel: unknown): UserRow {
    const k = String(nøkkel ?? '').trim();
    const u = k ? this.db.get<UserRow>('SELECT * FROM users WHERE (id = ? OR username = ?) AND disabled = 0', k, k.toLowerCase()) : undefined;
    if (!u) throw new HttpError(404, `Fant ingen bruker «${k}»`);
    return u;
  }

  /** Medlemmets klienter skal hente hele treet på nytt (mappa kommer eller går). Vekker også long-poll. */
  private async nullstill(uid: string) {
    const egen = await this.store.ensureFolder(uid, BOLIG_ROT);
    this.store.change(uid, 'upsert', BOLIG_ROT, egen);
    this.db.setSetting(NULLSTILL(uid), this.store.cursor(uid));
  }

  async leggTil(b: BoligRad, uid: string) {
    const nå = Date.now();
    this.db.run('INSERT INTO bolig_medlemmer (bolig_id, user_id, added_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', b.id, uid, nå);
    if (uid === b.eier_id) return;
    const sti = boligSti(b.navn);
    const mappe = this.store.byPath(b.eier_id, sti);
    if (!mappe) throw new HttpError(404, 'Bolig-mappa finnes ikke hos eieren');
    // Har medlemmet en egen mappe med samme navn, flyttes den til side så ingenting blir skjult.
    const egen = this.store.byPath(uid, sti);
    if (egen) {
      const ledig = freeName(`${b.navn} (egen)`, (n) => Boolean(this.store.byPath(uid, joinPath(BOLIG_ROT, n))));
      await this.store.move(uid, egen, joinPath(BOLIG_ROT, ledig));
    }
    const finnes = this.db.get<{ id: string }>(`SELECT id FROM shares WHERE file_id = ? AND kind = 'user' AND user_id = ?`, mappe.id, uid);
    if (finnes) this.db.run(`UPDATE shares SET role = 'editor', bolig_id = ?, expires_at = NULL WHERE id = ?`, b.id, finnes.id);
    else {
      this.db.run(
        `INSERT INTO shares (id, file_id, owner_id, kind, user_id, role, created_at, bolig_id) VALUES (?, ?, ?, 'user', ?, 'editor', ?, ?)`,
        randomUUID(), mappe.id, b.eier_id, uid, nå, b.id,
      );
    }
    await this.nullstill(uid);
  }

  async fjern(b: BoligRad, uid: string) {
    if (uid === b.eier_id) throw new HttpError(400, 'Eieren av boligen kan ikke fjernes. Lag boligen på nytt med en annen eier.');
    this.db.run('DELETE FROM shares WHERE bolig_id = ? AND user_id = ?', b.id, uid);
    this.db.run('DELETE FROM bolig_medlemmer WHERE bolig_id = ? AND user_id = ?', b.id, uid);
    await this.nullstill(uid);
  }

  medlemmer(b: BoligRad): string[] {
    return this.db.all<{ user_id: string }>('SELECT user_id FROM bolig_medlemmer WHERE bolig_id = ?', b.id).map((m) => m.user_id);
  }

  sjekkNavn(navn: unknown, unntak?: string): string {
    const n = checkName(String(navn ?? '').replace(/\s+/g, ' ').trim());
    if (n.length > 60) throw new HttpError(400, 'Navnet kan være høyst 60 tegn');
    const finnes = this.db.get<{ id: string }>('SELECT id FROM boliger WHERE lower(navn) = lower(?)', n);
    if (finnes && finnes.id !== unntak) throw new HttpError(409, `Det finnes allerede en bolig som heter «${n}»`);
    return n;
  }

  async lag(o: { navn: unknown; eier: UserRow; medlemmer: UserRow[] }) {
    const navn = this.sjekkNavn(o.navn);
    const sti = boligSti(navn);
    const før = this.store.byPath(o.eier.id, sti);
    if (før && før.type !== 'folder') throw new HttpError(409, `«${navn}» finnes allerede som fil i /Bolig hos eieren`);
    const mappeId = await this.store.ensureFolder(o.eier.id, sti);
    const nå = Date.now();
    const id = randomUUID();
    this.db.run('INSERT INTO boliger (id, navn, eier_id, mappe_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', id, navn, o.eier.id, mappeId, nå, nå);
    const b = this.rad(id);
    await this.leggTil(b, o.eier.id);
    for (const m of o.medlemmer) await this.leggTil(b, m.id);
    return b;
  }

  async giNyttNavn(b: BoligRad, nytt: unknown) {
    const navn = this.sjekkNavn(nytt, b.id);
    if (navn === b.navn) return;
    const mappe = this.store.byPath(b.eier_id, boligSti(b.navn));
    if (this.store.byPath(b.eier_id, boligSti(navn)) && navn.toLowerCase() !== b.navn.toLowerCase()) throw new HttpError(409, `«${navn}» finnes allerede i /Bolig hos eieren`);
    if (mappe) await this.store.move(b.eier_id, mappe, boligSti(navn));
    else await this.store.ensureFolder(b.eier_id, boligSti(navn));
    this.db.run('UPDATE boliger SET navn = ?, mappe_id = ?, updated_at = ? WHERE id = ?', navn, this.store.byPath(b.eier_id, boligSti(navn))?.id ?? null, Date.now(), b.id);
    for (const uid of this.medlemmer(b)) if (uid !== b.eier_id) await this.nullstill(uid);
  }

  async slett(b: BoligRad) {
    const medlemmer = this.medlemmer(b);
    this.db.run('DELETE FROM shares WHERE bolig_id = ?', b.id);
    this.db.run('DELETE FROM boliger WHERE id = ?', b.id);
    for (const uid of medlemmer) if (uid !== b.eier_id) await this.nullstill(uid);
  }
}

export function boligRoutes(f: FastifyInstance, app: App) {
  const { db, store } = app.ctx;
  const boliger = new Boliger(app);
  const liste = (sql: string, ...p: string[]) => db.all<BoligRad>(sql, ...p);

  f.get('/api/boliger', async (req) => {
    const u = requireUser(req);
    const rader = liste('SELECT b.* FROM boliger b JOIN bolig_medlemmer m ON m.bolig_id = b.id WHERE m.user_id = ? ORDER BY b.navn', u.id);
    // Medlemmets egen /Bolig er der mappene vises. Kommer den tilbake hvis den er slettet.
    if (rader.some((b) => b.eier_id !== u.id) && !store.byPath(u.id, '/Bolig')) await store.ensureFolder(u.id, '/Bolig');
    return { boliger: rader.map((b) => boliger.vis(b, u.id)) };
  });

  f.get('/api/admin/boliger', async (req) => {
    const u = requireAdmin(req);
    return { boliger: liste('SELECT * FROM boliger ORDER BY navn').map((b) => boliger.vis(b, u.id)) };
  });

  f.post('/api/admin/boliger', async (req) => {
    const u = requireAdmin(req);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const eier = b.eier_id ? boliger.bruker(b.eier_id) : u;
    const medlemmer = (Array.isArray(b.medlemmer) ? b.medlemmer : []).map((m) => boliger.bruker(m));
    const rad = await boliger.lag({ navn: b.navn, eier, medlemmer });
    return boliger.vis(rad, u.id);
  });

  f.patch('/api/admin/boliger/:id', async (req) => {
    const u = requireAdmin(req);
    const rad = boliger.rad((req.params as { id: string }).id);
    const b = (req.body ?? {}) as Record<string, unknown>;
    // Sjekk alle brukerne før noe endres.
    const ønsket = Array.isArray(b.medlemmer) ? b.medlemmer.map((m) => boliger.bruker(m).id) : null;
    const leggTil = (Array.isArray(b.legg_til) ? b.legg_til : []).map((m) => boliger.bruker(m).id);
    const fjern = (Array.isArray(b.fjern) ? b.fjern : []).map((m) => boliger.bruker(m).id);
    if (str(b.navn) !== undefined) await boliger.giNyttNavn(rad, b.navn);
    const nå = boliger.rad(rad.id);
    const har = new Set(boliger.medlemmer(nå));
    if (ønsket) {
      for (const id of ønsket) if (!har.has(id)) leggTil.push(id);
      for (const id of har) if (!ønsket.includes(id) && id !== nå.eier_id) fjern.push(id);
    }
    for (const id of new Set(leggTil)) if (!har.has(id)) await boliger.leggTil(nå, id);
    for (const id of new Set(fjern)) if (har.has(id)) await boliger.fjern(nå, id);
    db.run('UPDATE boliger SET updated_at = ? WHERE id = ?', Date.now(), nå.id);
    return boliger.vis(boliger.rad(nå.id), u.id);
  });

  f.delete('/api/admin/boliger/:id', async (req) => {
    requireAdmin(req);
    const rad = boliger.rad((req.params as { id: string }).id);
    await boliger.slett(rad);
    return { ok: true, mappe: boligSti(rad.navn) };
  });
}
