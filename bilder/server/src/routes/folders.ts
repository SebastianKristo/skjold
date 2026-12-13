import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { App } from '../app.js';
import { LIST_COLUMNS, NOT_LIVE_PART, VISIBLE_ANYWHERE, serializeAsset } from '../assets.js';
import { hashPassword, Innloggingssperre, sperretMelding, verifyPassword, type UserRow } from '../auth.js';
import { HttpError, isUuid, requireUser, uuidList } from '../http.js';
import { deleteFolder, KODE_SCRYPT_N, kodeProblem, kodeType, moveAssets, nøkkelVarighet, ownFolder, type FolderRow } from '../folders.js';
import { PEOPLE_LIST } from './people.js';
import { LOCAL } from './assets.js';

/**
 * Avlukkede mapper (se folders.ts). Egen adresse (`/api/private-folders`), så de ikke blandes med `/api/folders`,
 * som er mappene bildene ligger i på disken.
 */
export function folderRoutes(f: FastifyInstance, app: App) {
  const { ctx } = app;
  const { sql } = ctx;
  const sperre = new Innloggingssperre({ hva: 'avlukket mappe', logg: (m) => ctx.log.warn(m) });

  /**
   * Sjekk PIN-koden til mappa eller passordet til kontoen, med sperre mot gjetting (per IP og mappe, og per mappe fra
   * alle IP-er). Gir false når ingen av dem er sendt; kaster 401 ved feil og 429 når sperren slår inn.
   */
  async function bekreft(req: FastifyRequest, u: UserRow, fo: FolderRow, pin: unknown, password: unknown): Promise<boolean> {
    const harPin = typeof pin === 'string' && pin !== '' && Boolean(fo.pin_hash);
    const harPassord = !harPin && typeof password === 'string' && password !== '' && Boolean(u.password_hash);
    if (!harPin && !harPassord) return false;
    const key = `mappe:${fo.id}`;
    const vent = sperre.vent(req.ip, key);
    if (vent > 0) throw new HttpError(429, sperretMelding(vent), { retry_after: Math.ceil(vent / 1000) });
    const ok = harPin ? await verifyPassword(fo.pin_hash, pin as string) : await verifyPassword(u.password_hash, password as string);
    if (!ok) {
      sperre.feilet(req.ip, key);
      throw new HttpError(401, harPin ? (fo.lock_type === 'password' ? 'Feil passord for mappa' : 'Feil PIN-kode') : 'Feil passord', {
        retry_after: Math.ceil(sperre.vent(req.ip, key) / 1000) || undefined,
      });
    }
    sperre.lyktes(req.ip, key);
    return true;
  }

  async function folder(userId: string, id: string): Promise<FolderRow> {
    const fo = isUuid(id) ? await ownFolder(sql, userId, id) : undefined;
    if (!fo) throw new HttpError(404, 'Finner ikke mappa');
    return fo;
  }

  const SUMMARY = `fo.id, fo.name, fo.require_unlock, (fo.pin_hash IS NOT NULL) AS has_pin,
    CASE WHEN fo.pin_hash IS NULL THEN NULL ELSE COALESCE(fo.lock_type, 'pin') END AS lock_type, fo.created_at, fo.updated_at,
    (SELECT count(*)::int FROM assets a WHERE a.folder_id = fo.id AND ${VISIBLE_ANYWHERE}) AS asset_count,
    -- Omslaget vises ikke for låste mapper (da skal ingenting av innholdet synes før mappa er åpnet).
    CASE WHEN fo.require_unlock THEN NULL ELSE
      (SELECT a.id FROM assets a WHERE a.folder_id = fo.id AND ${VISIBLE_ANYWHERE} ORDER BY ${LOCAL} DESC LIMIT 1) END AS cover_asset_id`;

  const summary = async (id: string) => (await sql.query(`SELECT ${SUMMARY} FROM folders fo WHERE fo.id = $1`, [id]))[0];

  /** Mappene til brukeren (Bibliotek → Mapper). */
  f.get('/api/private-folders', async (req) => {
    const u = requireUser(req);
    return sql.query(`SELECT ${SUMMARY} FROM folders fo WHERE fo.owner_id = $1 ORDER BY lower(fo.name)`, [u.id]);
  });

  /** Koden (`pin`) med typen (`lock_type` 'pin' | 'password', eller gjettet ut fra koden). Kaster 400 hvis den ikke holder. */
  const nyKode = async (pin: unknown, type: unknown): Promise<{ hash: string; type: 'pin' | 'password' }> => {
    const t = kodeType(pin, type);
    const feil = kodeProblem(pin, t);
    if (feil) throw new HttpError(400, feil);
    return { hash: await hashPassword(pin as string, KODE_SCRYPT_N), type: t };
  };

  /**
   * Ny mappe: {name, require_unlock?, pin?, lock_type?, asset_ids?} (asset_ids flyttes inn med en gang). `pin` er koden:
   * en PIN-kode (4–8 sifre) eller et passord for mappa (minst 6 tegn, `lock_type: 'password'`).
   */
  f.post('/api/private-folders', async (req) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as { name?: string; require_unlock?: boolean; pin?: string; lock_type?: string; asset_ids?: unknown };
    const name = String(b.name ?? '').trim();
    if (!name) throw new HttpError(400, 'Mappa må ha et navn');
    const kode = b.pin !== undefined && b.pin !== null && b.pin !== '' ? await nyKode(b.pin, b.lock_type) : null;
    const [row] = await sql.query<FolderRow>(
      'INSERT INTO folders (owner_id, name, require_unlock, pin_hash, lock_type) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [u.id, name.slice(0, 200), Boolean(b.require_unlock), kode?.hash ?? null, kode?.type ?? null],
    );
    if (b.asset_ids !== undefined) await moveAssets(ctx, u.id, uuidList(b.asset_ids), row.id);
    return summary(row.id);
  });

  /**
   * Innholdet: `{...mappa, assets, people}`. `?trashed=true` gir bildene fra mappa som ligger i papirkurven (de vises
   * ikke i den vanlige papirkurven).
   */
  f.get('/api/private-folders/:id', async (req) => {
    const u = requireUser(req);
    const fo = await folder(u.id, (req.params as { id: string }).id);
    app.laas.krevMappe(req, fo);
    const trashed = (req.query as { trashed?: string }).trashed === 'true';
    const [assets, people] = await Promise.all([
      sql.query(
        trashed
          ? `SELECT ${LIST_COLUMNS} FROM assets a WHERE a.folder_id = $1 AND a.is_trashed AND ${NOT_LIVE_PART} ORDER BY a.trashed_at DESC`
          : `SELECT ${LIST_COLUMNS} FROM assets a WHERE a.folder_id = $1 AND ${VISIBLE_ANYWHERE} ORDER BY ${LOCAL} DESC`,
        [fo.id],
      ),
      sql.query(
        `SELECT * FROM (SELECT ${PEOPLE_LIST} FROM people p WHERE p.folder_id = $1 AND NOT p.is_hidden) x WHERE face_count > 0
          ORDER BY (name IS NULL OR name = ''), face_count DESC`,
        [fo.id],
      ),
    ]);
    return { ...(await summary(fo.id)), cover_asset_id: assets[0]?.id ?? null, assets: assets.map(serializeAsset), people };
  });

  /**
   * Endre: {name?, require_unlock?, pin?: '1234' | null}. Å endre eller fjerne PIN-koden (når mappa har en eller er
   * låst), eller slå av låsen, krever gjeldende PIN-kode (`current_pin`) eller passordet til kontoen (`password`). Har
   * verken mappa PIN-kode eller kontoen passord, er det ingenting å bekrefte med (første PIN-kode for en Skjold-bruker).
   */
  f.patch('/api/private-folders/:id', async (req) => {
    const u = requireUser(req);
    const fo = await folder(u.id, (req.params as { id: string }).id);
    const b = (req.body ?? {}) as { name?: string; require_unlock?: boolean; pin?: string | null; lock_type?: string; current_pin?: string; password?: string };
    if (typeof b.pin === 'string') { const feil = kodeProblem(b.pin, kodeType(b.pin, b.lock_type)); if (feil) throw new HttpError(400, feil); }
    // Bekreftelse trengs for å slå av låsen, og for å endre PIN-koden når mappa har en eller er låst.
    const låsAv = b.require_unlock === false && fo.require_unlock;
    const pinEndres = b.pin !== undefined && (Boolean(fo.pin_hash) || fo.require_unlock);
    if ((pinEndres || låsAv) && (fo.pin_hash || u.password_hash)) {
      if (!(await bekreft(req, u, fo, b.current_pin, b.password))) {
        throw new HttpError(403, fo.pin_hash ? 'Skriv inn PIN-koden til mappa først' : 'Skriv inn passordet ditt først', {
          needs_current_pin: Boolean(fo.pin_hash), needs_password: !fo.pin_hash,
        });
      }
    }
    if (typeof b.name === 'string') {
      if (!b.name.trim()) throw new HttpError(400, 'Mappa må ha et navn');
      await sql.query('UPDATE folders SET name = $2 WHERE id = $1', [fo.id, b.name.trim().slice(0, 200)]);
    }
    if (typeof b.require_unlock === 'boolean') await sql.query('UPDATE folders SET require_unlock = $2 WHERE id = $1', [fo.id, b.require_unlock]);
    if (b.pin === null) await sql.query('UPDATE folders SET pin_hash = NULL, lock_type = NULL WHERE id = $1', [fo.id]);
    else if (b.pin !== undefined) {
      const kode = await nyKode(b.pin, b.lock_type);
      await sql.query('UPDATE folders SET pin_hash = $2, lock_type = $3 WHERE id = $1', [fo.id, kode.hash, kode.type]);
    }
    await sql.query('UPDATE folders SET updated_at = now() WHERE id = $1', [fo.id]);
    return summary(fo.id);
  });

  /** Slett mappa: {assets: 'library' (standard) | 'trash'}. */
  f.delete('/api/private-folders/:id', async (req) => {
    const u = requireUser(req);
    const fo = await folder(u.id, (req.params as { id: string }).id);
    const b = (req.body ?? {}) as { assets?: string };
    // Å slette mappa legger bildene i biblioteket eller papirkurven, der de kan ses: krever at mappa er låst opp.
    app.laas.krevMappe(req, fo);
    await deleteFolder(ctx, fo, b.assets === 'trash' ? 'trash' : 'library');
    return { ok: true };
  });

  /** Flytt bilder inn i mappa: {ids}. Fra biblioteket eller fra en annen mappe. */
  f.put('/api/private-folders/:id/assets', async (req) => {
    const u = requireUser(req);
    const fo = await folder(u.id, (req.params as { id: string }).id);
    const ids = uuidList(((req.body ?? {}) as { ids?: unknown }).ids);
    // Bilder som flyttes ut av en annen, låst mappe, krever nøkkelen til den.
    await app.laas.krevAssets(req, ids);
    return moveAssets(ctx, u.id, ids, fo.id);
  });

  /** Flytt bilder ut av mappa, tilbake til biblioteket: {ids}. */
  f.delete('/api/private-folders/:id/assets', async (req) => {
    const u = requireUser(req);
    const fo = await folder(u.id, (req.params as { id: string }).id);
    app.laas.krevMappe(req, fo);
    const ids = uuidList(((req.body ?? {}) as { ids?: unknown }).ids);
    const inFolder = await sql.query<{ id: string }>('SELECT id FROM assets WHERE id = ANY($1::uuid[]) AND folder_id = $2', [ids, fo.id]);
    return moveAssets(ctx, u.id, inFolder.map((r) => r.id), null);
  });

  /**
   * Lås opp: {pin} (koden til mappa: PIN-kode eller passord), eller {password} for kontoen, og `minutes` (1–15, standard
   * 15). Svarer `{ok: true, key, expires_at}`: nøkkelen sendes som `X-Mappe-Nokkel` (eller `?mk=` på bildeadressene).
   * 401 ved feil, 429 når sperren slår inn. Appen husker koden bak Face ID / Touch ID og sender den hit.
   */
  f.post('/api/private-folders/:id/unlock', async (req) => {
    const u = requireUser(req);
    const fo = await folder(u.id, (req.params as { id: string }).id);
    const b = (req.body ?? {}) as { pin?: string; password?: string; minutes?: number };
    if (!fo.pin_hash && !u.password_hash) {
      throw new HttpError(400, 'Sett en PIN-kode for mappa først (kontoen din har ikke passord)', { needs_pin: true });
    }
    if (!(await bekreft(req, u, fo, b.pin, b.password))) {
      throw new HttpError(400, fo.pin_hash ? 'Skriv inn PIN-koden' : 'Skriv inn passordet ditt', { needs_pin: false });
    }
    return { ok: true, ...app.laas.utsted(u.id, fo, Date.now(), nøkkelVarighet(b.minutes)) };
  });

  /**
   * «Lås nå»: alle opplåsingsnøklene til mappa slutter å virke med en gang, på alle enheter (`lock_epoch` øker).
   * Trenger ingen kode: å låse er alltid lov.
   */
  f.post('/api/private-folders/:id/lock', async (req) => {
    const u = requireUser(req);
    const fo = await folder(u.id, (req.params as { id: string }).id);
    await sql.query('UPDATE folders SET lock_epoch = lock_epoch + 1 WHERE id = $1', [fo.id]);
    return { ok: true };
  });

  /** «Lås alle nå»: det samme for alle mappene til brukeren. */
  f.post('/api/private-folders/lock', async (req) => {
    const u = requireUser(req);
    const r = await sql.query('UPDATE folders SET lock_epoch = lock_epoch + 1 WHERE owner_id = $1 RETURNING id', [u.id]);
    return { ok: true, locked: r.length };
  });
}
