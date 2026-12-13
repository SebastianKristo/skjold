import type { FastifyInstance } from 'fastify';
import type { App } from '../app.js';
import { lånteBoliger, nullstiltVed, synkCursor, type BoligTilgang } from '../bolig.js';
import { requireUser } from '../http.js';
import { SEL, isHidden, within, type FileRow } from '../store.js';
import { synlig } from '../laast/index.js';
import type { LaastMappe } from '../laast/laas.js';

/**
 * Synk for skrivebordsprogrammet og offline i appene.
 * `cursor=0` gir hele treet som upsert. Etterpå gir hver endring én linje: upsert, delete eller move
 * (en flyttet eller slettet mappe gjelder alt under den). Klienten lagrer `cursor` til neste gang.
 *
 * Bolig-mapper (bolig.ts): et medlem får også mappa /Bolig/<navn> fra eierens tre, med samme sti. Endringer der
 * kommer med i lista. Når medlemskapet endres, svarer serveren med hele treet (`reset: true`).
 *
 * Låste mapper (laast/) er aldri med i synk: verken mappa eller det som er i den. Når en mappe låses, kommer en
 * `delete` for den, så klientene fjerner kopien sin. Flyttes noe inn, blir det `delete`; ut, blir det `upsert`.
 */
export function syncRoutes(f: FastifyInstance, app: App) {
  const { db, store, config } = app.ctx;

  const iBolig = (p: string | null, b: BoligTilgang[]) => (p ? b.find((x) => within(p, x.sti)) : undefined);

  f.get('/api/changes', async (req) => {
    const u = requireUser(req);
    const q = req.query as { cursor?: string; limit?: string };
    let cursor = Math.max(0, Math.floor(Number(q.cursor ?? 0)) || 0);
    const limit = Math.min(5000, Math.max(1, Number(q.limit ?? 1000) || 1000));
    const boliger = lånteBoliger(db, u.id);
    const now = synkCursor(store, u.id, boliger);
    let reset = false;
    // Kjenner vi ikke cursoren (f.eks. ny database etter gjenoppretting), eller er medlemskapet i en bolig endret
    // siden sist, begynner klienten på nytt.
    if (cursor > now || (cursor > 0 && cursor < nullstiltVed(db, u.id))) {
      cursor = 0;
      reset = true;
    }
    if (cursor === 0) {
      const egne = db.all<FileRow>(`${SEL} WHERE f.owner_id = ? AND f.trashed_at IS NULL ORDER BY f.path`, u.id).filter((r) => !iBolig(r.path, boliger));
      const lånt = boliger.flatMap((b) => {
        const mappe = store.byPath(b.eier_id, b.sti);
        return mappe ? [mappe, ...store.descendants(b.eier_id, b.sti)] : [];
      });
      const vis = synlig(store);
      const rows = [...egne, ...lånt].filter((r) => !isHidden(r.name) && vis(r)).sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
      return {
        cursor: now,
        more: false,
        reset,
        changes: rows.map((r) => ({ seq: now, op: 'upsert', path: r.path, from_path: null, file_id: r.id, entry: store.entry(r, u.id) })),
      };
    }
    const vilkår = ['user_id = ?'];
    const params: (string | number)[] = [u.id];
    for (const b of boliger) {
      vilkår.push('(user_id = ? AND (path = ? OR substr(path, 1, ?) = ? OR from_path = ? OR substr(from_path, 1, ?) = ?))');
      params.push(b.eier_id, b.sti, b.sti.length + 1, `${b.sti}/`, b.sti, b.sti.length + 1, `${b.sti}/`);
    }
    const rows = db.all<{ seq: number; user_id: string; op: string; path: string; from_path: string | null; file_id: string | null }>(
      `SELECT seq, user_id, op, path, from_path, file_id FROM changes WHERE seq > ? AND (${vilkår.join(' OR ')}) ORDER BY seq LIMIT ?`, cursor, ...params, limit,
    );
    // Låste mapper hos meg og hos eierne av boligene: det som skjer der inne, er ikke med.
    const låste = new Map<string, LaastMappe[]>();
    const iLaast = (eier: string, p: string | null) => {
      if (!p || !store.laas) return false;
      let l = låste.get(eier);
      if (!l) låste.set(eier, (l = store.laas.mapper(eier)));
      return Boolean(store.laas.mappeFor(eier, p, l));
    };
    const utenLaast = <T extends { user_id: string; op: string; path: string; from_path: string | null; file_id: string | null }>(c: T): T | null => {
      const inn = iLaast(c.user_id, c.path);
      if (c.op === 'delete') {
        // Bare slettingen av selve den låste mappa (eller når den låses) slipper gjennom, ikke det som skjer i den.
        return !inn || store.laas?.mapper(c.user_id).some((m) => m.path === c.path) ? c : null;
      }
      if (c.op === 'upsert') return inn ? null : c;
      const fra = iLaast(c.user_id, c.from_path);
      if (!inn && !fra) return c;
      if (inn && fra) return null;
      if (inn) return { ...c, op: 'delete', path: c.from_path!, from_path: null };
      return { ...c, op: 'upsert', from_path: null };
    };
    const changes = rows
      .map((c) => utenLaast(c))
      .filter((c): c is NonNullable<typeof c> => Boolean(c))
      .map((c) => {
        if (c.user_id === u.id) return iBolig(c.path, boliger) ? null : c;
        // Fra en bolig: bare det som skjer inne i bolig-mappa. Flyttet inn eller ut gjøres til upsert eller delete.
        const inn = iBolig(c.path, boliger)?.eier_id === c.user_id;
        const fra = iBolig(c.from_path, boliger)?.eier_id === c.user_id;
        if (c.op !== 'move') return inn ? c : null;
        if (inn && fra) return c;
        if (inn) return { ...c, op: 'upsert', from_path: null };
        if (fra) return { ...c, op: 'delete', path: c.from_path!, from_path: null, file_id: null };
        return null;
      })
      .filter((c): c is NonNullable<typeof c> => Boolean(c) && !isHidden(c!.path.slice(c!.path.lastIndexOf('/') + 1)))
      .map((c) => {
        const row = c.op !== 'delete' && c.file_id ? store.byId(c.file_id) : undefined;
        // file_id er med også for delete, så klienter som holder rede på id-er (Finder på Mac) vet hva som ble borte.
        return { seq: c.seq, op: c.op, path: c.path, from_path: c.from_path, file_id: c.file_id, entry: row && !row.trashed_at ? store.entry(row, u.id) : null };
      });
    return { cursor: rows.length ? rows[rows.length - 1]!.seq : cursor, more: rows.length === limit, reset, changes };
  });

  /** Long-poll: svarer med en gang det er noe nytt etter `cursor`, ellers etter høyst 55 s. */
  f.get('/api/changes/wait', async (req, reply) => {
    const u = requireUser(req);
    const q = req.query as { cursor?: string; timeout?: string };
    const cursor = Number(q.cursor ?? 0) || 0;
    const ms = Math.min(config.longPollMs, q.timeout ? Math.max(1, Number(q.timeout)) * 1000 : config.longPollMs);
    const boliger = lånteBoliger(db, u.id);
    const now = synkCursor(store, u.id, boliger);
    if (now !== cursor) return { changed: now > cursor || now < cursor, cursor: now };
    const eiere = new Set(boliger.map((b) => b.eier_id));
    const changed = await new Promise<boolean>((resolve) => {
      const done = (v: boolean) => {
        clearTimeout(t);
        store.events.off('change', on);
        reply.raw.off('close', onClose);
        resolve(v);
      };
      const on = (ownerId: string) => {
        if (ownerId === u.id) done(true);
        // Endringer hos eieren av en bolig: bare når cursoren faktisk flyttet seg (noe inne i bolig-mappa).
        else if (eiere.has(ownerId) && synkCursor(store, u.id, boliger) !== cursor) done(true);
      };
      const onClose = () => done(false);
      const t = setTimeout(() => done(false), ms);
      store.events.on('change', on);
      reply.raw.on('close', onClose);
    });
    return { changed, cursor: synkCursor(store, u.id, lånteBoliger(db, u.id)) };
  });
}
