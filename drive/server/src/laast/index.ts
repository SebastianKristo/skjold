import { randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { App } from '../app.js';
import { resolveRow, resolveTarget } from '../access.js';
import { maskIp, passwordProblem, type UserRow } from '../auth.js';
import { boligSperre } from '../bolig.js';
import { HttpError, contentDisposition, requireUser, str, trygInlineType } from '../http.js';
import { ROOT_ID, type FileRow, type Store } from '../store.js';
import { klarStorrelse, lesDel, lesGjenopprettingsnokkel } from './krypto.js';
import { sperretMelding, type KryptRad, type LaastMappe } from './laas.js';

export { Laas } from './laas.js';

type Q = Record<string, unknown>;

// ---------- tilgangsreglene (brukes av access.ts og rutene) ----------

/**
 * Får brukeren se denne raden? Låste mapper deles aldri: andre enn eieren ser verken mappa eller innholdet. Eieren ser
 * alltid selve mappa (med lås-ikon), men innholdet bare når mappa er låst opp i denne økten. Ellers 423.
 */
export function sjekk(store: Store, user: UserRow | undefined, row: FileRow) {
  const laas = store.laas;
  if (!laas || row.id === ROOT_ID) return;
  const m = laas.mappeForRad(row);
  if (!m) return;
  if (!user || user.id !== row.owner_id) throw new HttpError(404, 'Finnes ikke');
  if (row.id === m.id) return;
  if (!laas.erApen(m.id, user.session_pub)) throw laastFeil(m);
}

/** Et mål (opplasting, ny mappe, flytt): inne i en låst mappe krever det at den er låst opp. */
export function sjekkMaal(store: Store, user: UserRow, ownerId: string, path: string) {
  const laas = store.laas;
  if (!laas) return;
  const m = laas.mappeFor(ownerId, path);
  if (!m) return;
  if (user.id !== ownerId) throw new HttpError(404, 'Mappa finnes ikke');
  if (path === m.path) return;
  if (!laas.erApen(m.id, user.session_pub)) throw laastFeil(m);
}

/** Innholdet i en låst mappe (listing, zip): krever opplåsing. */
export function sjekkInnhold(store: Store, user: UserRow | undefined, row: FileRow) {
  const laas = store.laas;
  if (!laas || row.type !== 'folder' || row.id === ROOT_ID || !laas.erLaastMappe(row.id)) return;
  if (!user || user.id !== row.owner_id) throw new HttpError(404, 'Finnes ikke');
  if (!laas.erApen(row.id, user.session_pub)) throw laastFeil({ id: row.id, path: row.path, name: row.name });
}

export const laastFeil = (m: LaastMappe) =>
  new HttpError(423, `«${m.name || 'Mappa'}» er låst. Lås den opp med passordet først.`, { laast: { id: m.id, name: m.name, path: m.path } });

/**
 * Filter for lister (søk, Nylige, Hjem, stjernemerkede, Kontor): skjul innholdet i låste mapper som ikke er låst opp i
 * økten (`alltidSkjul`: også når den er låst opp). Selve den låste mappa vises bare for eieren. Uten bruker (delelenker,
 * synk, WebDAV): alt i låste mapper skjules, også mappa.
 */
export function synlig(store: Store, user?: UserRow, o: { alltidSkjul?: boolean } = {}): (r: FileRow) => boolean {
  const laas = store.laas;
  if (!laas) return () => true;
  const lister = new Map<string, LaastMappe[]>();
  const liste = (eier: string) => {
    let l = lister.get(eier);
    if (!l) lister.set(eier, (l = laas.mapper(eier)));
    return l;
  };
  return (r) => {
    if (r.id === ROOT_ID) return true;
    const m = laas.mappeForRad(r, r.trashed_at ? undefined : liste(r.owner_id));
    if (!m) return true;
    if (!user || user.id !== r.owner_id) return false;
    if (r.id === m.id) return true;
    return !o.alltidSkjul && laas.erApen(m.id, user.session_pub, false);
  };
}

/** Låste mapper deles aldri. Gjelder også mapper over og under en låst mappe. */
export function ikkeLaastDeling(store: Store, row: FileRow) {
  const laas = store.laas;
  if (!laas) return;
  if (laas.mappeForRad(row)) throw new HttpError(409, 'Låste mapper og filene i dem kan ikke deles.');
  if (laas.inneholderLaast(row)) throw new HttpError(409, 'Mappa har en låst mappe i seg. Låste mapper kan ikke deles. Flytt den låste mappa ut først.');
}

/** Er raden kryptert (ligger i en låst mappe)? */
export const erKryptert = (r: FileRow) => Boolean((r as KryptRad).laas_nokkel);

/** Send en kryptert fil dekryptert, med Range og ETag (som sendFile). Krever at mappa er låst opp. */
export async function sendKryptert(
  store: Store,
  req: FastifyRequest,
  reply: FastifyReply,
  r: FileRow,
  abs: string,
  opts: { name?: string; inline?: boolean; etag?: string; mtime?: number } = {},
) {
  const fk = store.laas!.filnokkel(r as KryptRad);
  const { stat } = await import('node:fs/promises');
  const st = await stat(abs).catch(() => null);
  if (!st) throw new HttpError(404, 'Filen finnes ikke');
  const size = klarStorrelse(st.size).storrelse;
  const type = r.mime ?? 'application/octet-stream';
  reply.header('content-type', opts.inline ? trygInlineType(type) : type);
  reply.header('accept-ranges', 'bytes');
  reply.header('x-content-type-options', 'nosniff');
  // Aldri i delte hurtigbuffere.
  reply.header('cache-control', 'private, no-store');
  if (opts.etag) reply.header('etag', `"${opts.etag}"`);
  if (opts.mtime) reply.header('last-modified', new Date(opts.mtime).toUTCString());
  if (opts.name !== undefined) reply.header('content-disposition', contentDisposition(opts.name, Boolean(opts.inline)));
  if (opts.etag && String(req.headers['if-none-match'] ?? '').replace(/"/g, '') === opts.etag) return reply.code(304).send();
  let start = 0;
  let end = size - 1;
  const m = req.headers.range?.match(/^bytes=(\d*)-(\d*)$/);
  if (m && (m[1] || m[2])) {
    start = m[1] ? Number(m[1]) : size - Number(m[2]);
    end = m[1] && m[2] ? Number(m[2]) : size - 1;
    start = Math.max(0, start);
    end = Math.min(size - 1, end);
    if (start > end || start >= size) return reply.code(416).header('content-range', `bytes */${size}`).send();
    reply.code(206).header('content-range', `bytes ${start}-${end}/${size}`);
  }
  reply.header('content-length', Math.max(0, end - start + 1));
  if (req.method === 'HEAD' || size === 0) return reply.send(req.method === 'HEAD' ? undefined : '');
  return reply.send(await lesDel(abs, fk, start, end));
}

// ---------- API ----------

const enhet = (req: FastifyRequest) => ({ ip: maskIp(req.ip), enhet: req.user?.session_device ?? null });

export function laastRoutes(f: FastifyInstance, app: App) {
  const { store, db } = app.ctx;
  const laas = store.laas!;

  const egen = (u: UserRow, id: string) => {
    const l = laas.rad(id);
    const row = l ? store.byId(id) : undefined;
    if (!l || !row || l.owner_id !== u.id) throw new HttpError(404, 'Den låste mappa finnes ikke');
    return { l, row };
  };

  const visning = (u: UserRow, m: { id: string; name: string; path: string }) => ({
    id: m.id,
    name: m.name,
    path: m.path,
    apen: laas.erApen(m.id, u.session_pub, false),
    utloper_at: laas.utloper(m.id, u.session_pub),
    minutter: app.ctx.config.laastMinutter,
  });

  /**
   * Sjekk passord eller gjenopprettingsnøkkel, med ventetid etter for mange feil. Gir mappenøkkelen. Forsøkene på én
   * mappe tas ett om gangen, så mange forsøk samtidig ikke kommer forbi telleren.
   */
  const køer = new Map<string, Promise<unknown>>();
  const bevis = (req: FastifyRequest, u: UserRow, id: string, b: Q) => {
    const før = køer.get(id) ?? Promise.resolve();
    const neste = før.catch(() => undefined).then(() => bevis_(req, u, id, b));
    const hale = neste.catch(() => undefined);
    køer.set(id, hale);
    void hale.then(() => {
      if (køer.get(id) === hale) køer.delete(id);
    });
    return neste;
  };
  const bevis_ = async (req: FastifyRequest, u: UserRow, id: string, b: Q) => {
    const { l, row } = egen(u, id);
    const nå = Date.now();
    if (l.sperret_til > nå) throw new HttpError(429, sperretMelding(l.sperret_til - nå), { retry_after: Math.ceil((l.sperret_til - nå) / 1000) });
    const pw = str(b.passord);
    const gjen = str(b.gjenopprettingsnokkel);
    let mk: Buffer | null = null;
    if (gjen) {
      const k = lesGjenopprettingsnokkel(gjen);
      mk = k ? laas.provGjenoppretting(l, k) : null;
    } else if (pw) mk = await laas.provPassord(l, pw);
    else throw new HttpError(400, 'Skriv inn passordet');
    if (!mk) {
      const vent = laas.feilet(l);
      laas.logg(l.id, u.id, gjen ? 'feil gjenopprettingsnøkkel' : 'feil passord', enhet(req));
      app.ctx.log.warn(`Låst mappe: feil ${gjen ? 'gjenopprettingsnøkkel' : 'passord'} for «${row.name}» (${u.username})`);
      if (vent) throw new HttpError(429, sperretMelding(vent), { feil: gjen ? 'nokkel' : 'passord', retry_after: Math.ceil(vent / 1000) });
      throw new HttpError(403, gjen ? 'Feil gjenopprettingsnøkkel' : 'Feil passord', { feil: gjen ? 'nokkel' : 'passord' });
    }
    laas.lyktes(l);
    return { l, row, mk };
  };

  f.get('/api/laast', async (req) => {
    const u = requireUser(req);
    return { mapper: laas.mapper(u.id).map((m) => visning(u, m)), minutter: app.ctx.config.laastMinutter };
  });

  /**
   * Lås en mappe (`id` eller `path`), eller lag en ny låst mappe (`parent_id` + `name`, eller `path` som ikke finnes).
   * Svarer med gjenopprettingsnøkkelen, som bare vises denne ene gangen.
   */
  f.post('/api/laast', async (req) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as Q;
    const passord = str(b.passord);
    const feil = passwordProblem(passord);
    if (feil) throw new HttpError(400, feil, { feil: 'passord' });
    let row: FileRow | undefined;
    if (str(b.id) || (str(b.path) && !str(b.name))) {
      try {
        row = resolveRow(store, u, { id: b.id, path: b.path }, 'editor');
      } catch (e) {
        if (!(e instanceof HttpError && e.status === 404 && !str(b.id))) throw e;
      }
    }
    let nySti: string | undefined;
    if (!row) {
      const t = resolveTarget(store, u, b);
      if (t.ownerId !== u.id) throw new HttpError(403, 'Du kan bare låse dine egne mapper');
      nySti = t.path;
      // Sjekkene under gjøres før mappa lages, med en tenkt rad.
      row = { ...store.rootRow(u.id), id: '', name: t.path.slice(t.path.lastIndexOf('/') + 1), path: t.path };
    }
    if (row.id === ROOT_ID) throw new HttpError(400, 'Hele Min Drive kan ikke låses. Velg en mappe.');
    if (row.owner_id !== u.id) throw new HttpError(403, 'Du kan bare låse dine egne mapper');
    if (row.type !== 'folder') throw new HttpError(400, 'Bare mapper kan låses');
    const bolig = boligSperre(db, row);
    if (bolig) throw new HttpError(409, bolig);
    if (row.id && laas.erLaastMappe(row.id)) throw new HttpError(409, 'Mappa er allerede låst');
    if (laas.mappeFor(u.id, row.path)) throw new HttpError(409, 'Mappa ligger i en låst mappe');
    if (row.id && laas.inneholderLaast(row)) throw new HttpError(409, 'Mappa har en låst mappe i seg');
    if (delt(row)) throw new HttpError(409, 'Mappa (eller noe i den, eller en mappe over den) er delt. Låste mapper kan ikke deles. Stopp delingen først.');
    if (!u.session_pub) throw new HttpError(403, 'Logg inn i appen eller nettleseren for å låse mapper');
    if (nySti) row = await store.mkdir(u.id, nySti);
    const mk = randomBytes(32);
    const pakker = await laas.nyePakker(row.id, passord!, mk);
    const mappe = row;
    await store.lock(u.id, async () => {
      const nå = Date.now();
      db.run(
        `INSERT INTO laaste_mapper (id, owner_id, kdf, salt, pakket_passord, gjen_salt, pakket_gjen, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        mappe.id, u.id, pakker.kdf, pakker.salt, pakker.pakket_passord, pakker.gjen_salt, pakker.pakket_gjen, nå, nå,
      );
      laas.aapne(mappe.id, mk, u.session_pub);
      try {
        await laas.tilpass(u.id, store.descendants(u.id, mappe.path));
      } catch (e) {
        // Noe gikk galt underveis: gjør det som er kryptert om igjen til vanlige filer, og fjern låsen.
        db.run('DELETE FROM laaste_mapper WHERE id = ?', mappe.id);
        await laas.tilpass(u.id, store.descendants(u.id, mappe.path), mappe.id).catch(() => undefined);
        laas.glem(mappe.id);
        throw e;
      }
      // Synk (Mac, Windows, Finder) sletter sin ukrypterte kopi av mappa.
      store.change(u.id, 'delete', mappe.path, mappe.id);
    });
    laas.logg(row.id, u.id, 'låst', enhet(req));
    app.ctx.log.info(`Låst mappe: ${u.username} låste «${row.name}»`);
    const ny = store.byId(row.id)!;
    return { mappe: store.entry(ny, u.id), laast: visning(u, ny), gjenopprettingsnokkel: pakker.gjenopprettingsnokkel };
  });

  const delt = (row: FileRow) =>
    Boolean(
      db.get(
        `SELECT 1 AS x FROM shares s JOIN files f ON f.id = s.file_id WHERE f.owner_id = ? AND f.trashed_at IS NULL
           AND (f.path = ? OR substr(f.path, 1, ?) = ? OR substr(?, 1, length(f.path) + 1) = f.path || '/')`,
        row.owner_id, row.path, row.path.length + 1, `${row.path}/`, row.path,
      ),
    );

  f.post('/api/laast/:id/opp', async (req) => {
    const u = requireUser(req);
    if (!u.session_pub) throw new HttpError(403, 'Låste mapper kan bare låses opp i appen eller nettleseren');
    const id = (req.params as { id: string }).id;
    const { row, mk } = await bevis(req, u, id, (req.body ?? {}) as Q);
    laas.aapne(id, mk, u.session_pub);
    laas.logg(id, u.id, 'låst opp', enhet(req));
    return { ...visning(u, row), apen: true };
  });

  /** «Lås nå»: glemmer nøkkelen på alle enheter. */
  f.post('/api/laast/:id/laas', async (req) => {
    const u = requireUser(req);
    const id = (req.params as { id: string }).id;
    const { row } = egen(u, id);
    laas.glem(id);
    laas.logg(id, u.id, 'låst nå', enhet(req));
    return visning(u, row);
  });

  f.post('/api/laast/laas-alle', async (req) => {
    const u = requireUser(req);
    for (const m of laas.mapper(u.id)) laas.glem(m.id);
    return { ok: true };
  });

  /** Nytt passord. Med det gamle passordet eller gjenopprettingsnøkkelen. Filene krypteres ikke på nytt. */
  f.put('/api/laast/:id/passord', async (req) => {
    const u = requireUser(req);
    const id = (req.params as { id: string }).id;
    const b = (req.body ?? {}) as Q;
    const nytt = str(b.nytt_passord);
    const feil = passwordProblem(nytt);
    if (feil) throw new HttpError(400, feil, { feil: 'nytt_passord' });
    const { l, row, mk } = await bevis(req, u, id, b);
    const p = await laas.nyePakker(id, nytt!, mk);
    db.run('UPDATE laaste_mapper SET kdf = ?, salt = ?, pakket_passord = ?, updated_at = ? WHERE id = ?', p.kdf, p.salt, p.pakket_passord, Date.now(), l.id);
    if (u.session_pub) laas.aapne(id, mk, u.session_pub);
    else mk.fill(0);
    laas.logg(id, u.id, str(b.gjenopprettingsnokkel) ? 'nytt passord med gjenopprettingsnøkkel' : 'nytt passord', enhet(req));
    return { ok: true, laast: visning(u, row) };
  });

  /** Ny gjenopprettingsnøkkel (den gamle slutter å virke). Vises én gang. */
  f.post('/api/laast/:id/gjenopprettingsnokkel', async (req) => {
    const u = requireUser(req);
    const id = (req.params as { id: string }).id;
    const b = (req.body ?? {}) as Q;
    if (!str(b.passord)) throw new HttpError(400, 'Skriv inn passordet', { feil: 'passord' });
    const { l, mk } = await bevis(req, u, id, { passord: b.passord });
    const p = await laas.nyePakker(id, String(b.passord), mk);
    mk.fill(0);
    db.run('UPDATE laaste_mapper SET gjen_salt = ?, pakket_gjen = ?, updated_at = ? WHERE id = ?', p.gjen_salt, p.pakket_gjen, Date.now(), l.id);
    laas.logg(id, u.id, 'ny gjenopprettingsnøkkel', enhet(req));
    return { gjenopprettingsnokkel: p.gjenopprettingsnokkel };
  });

  /** Fjern låsen: filene dekrypteres og mappa blir vanlig igjen. Krever passordet. */
  f.delete('/api/laast/:id', async (req) => {
    const u = requireUser(req);
    const id = (req.params as { id: string }).id;
    const { row, mk } = await bevis(req, u, id, (req.body ?? {}) as Q);
    if (row.trashed_at) throw new HttpError(409, 'Mappa ligger i papirkurven. Gjenopprett den først.');
    laas.aapne(id, mk, u.session_pub ?? `fjern-${id}`);
    await store.lock(u.id, async () => {
      const rader = store.descendants(u.id, row.path);
      // Dekrypter: regn ut som om mappa ikke var låst (raden fjernes etterpå).
      const kopi = db.get<Record<string, unknown>>('SELECT * FROM laaste_mapper WHERE id = ?', id)!;
      db.run('DELETE FROM laaste_mapper WHERE id = ?', id);
      try {
        await laas.tilpass(u.id, rader, id);
      } catch (e) {
        const k = Object.keys(kopi);
        db.run(`INSERT INTO laaste_mapper (${k.join(', ')}) VALUES (${k.map(() => '?').join(', ')})`, ...(k.map((x) => kopi[x]) as never[]));
        throw e;
      }
      laas.glem(id);
      // Synk henter mappa og filene igjen.
      store.change(u.id, 'upsert', row.path, row.id);
      for (const d of store.descendants(u.id, row.path)) store.change(u.id, 'upsert', d.path, d.id);
    });
    laas.logg(id, u.id, 'lås fjernet', enhet(req));
    app.ctx.log.info(`Låst mappe: ${u.username} fjernet låsen på «${row.name}»`);
    return { ok: true, mappe: store.entry(store.byId(id)!, u.id) };
  });

  /** Hendelsene for en låst mappe (låst opp, feil passord, nytt passord …). Passord lagres aldri. */
  f.get('/api/laast/:id/logg', async (req) => {
    const u = requireUser(req);
    const id = (req.params as { id: string }).id;
    egen(u, id);
    return { hendelser: db.all('SELECT at, hva, ip, enhet FROM laast_logg WHERE laas_id = ? AND owner_id = ? ORDER BY id DESC LIMIT 50', id, u.id) };
  });
}

/** Ligger stien inne i en låst mappe (ikke selve mappa)? For endringsloggen, der bare stien er kjent. */
export function stiILaast(store: Store, ownerId: string, path: string | null | undefined, liste = store.laas?.mapper(ownerId) ?? []): boolean {
  if (!path || !store.laas) return false;
  const m = store.laas.mappeFor(ownerId, path, liste);
  return Boolean(m && m.path !== path);
}
