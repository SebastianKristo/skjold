import { createHash, createHmac } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import type { Ctx } from './context.js';
import { one, type Sql } from './db.js';
import { safeEqual } from './auth.js';
import { HttpError } from './http.js';
import { withLiveParts } from './assets.js';
import { refreshCover } from './faces.js';
import { syncPersonShare } from './personSkjold.js';

/**
 * Avlukkede mapper («Tronds bilder»).
 *
 * Bildene hører til brukeren, men ligger i en egen mappe (`assets.folder_id`). De vises bare inne i mappa: ikke i
 * tidslinjen, søk, minner, personer, steder, kart, ting, stikkord, «nylig», album, delte lenker eller «Bilder av deg».
 * Filteret ligger i `VISIBLE` (assets.ts), som alle listene bruker.
 *
 * Personer: ansiktene i en mappe gjenkjennes som før, men grupperes bare med andre ansikter i den samme mappa, og
 * personene de lager hører til mappa (`people.folder_id`). Det er enklest å forstå: en person er enten i biblioteket
 * eller i én mappe, og det som er i mappa, blir der. Flyttes et bilde ut eller inn, løsnes ansiktene fra personer på
 * det andre stedet og grupperes på nytt der bildet havner.
 *
 * «Krev Face ID/PIN for å åpne» (`require_unlock`) håndheves av serveren (se `Mappelaas` under): innholdet (lista,
 * bildene, miniatyrene, originalene, personene og stablene i mappa) krever en kortlivet opplåsingsnøkkel. Nøkkelen
 * gis av `POST /api/private-folders/:id/unlock` etter riktig PIN-kode (eller passordet til kontoen). Appen husker
 * PIN-koden i nøkkelringen bak Face ID / Touch ID, så Face ID fortsatt er nok på telefonen.
 */

export interface FolderRow {
  id: string;
  owner_id: string;
  name: string;
  require_unlock: boolean;
  pin_hash: string | null;
  /** Hva koden er: 'pin' (4–8 sifre) eller 'password' (et passord bare for mappa). null = ingen kode. */
  lock_type: 'pin' | 'password' | null;
  /** Øker ved «Lås nå». Er med i signaturen til nøklene, så gamle nøkler slutter å virke. */
  lock_epoch: number;
  created_at: Date;
  updated_at: Date;
}

/** Mappa, hvis den finnes og er brukerens. */
export async function ownFolder(sql: Sql, userId: string, id: string): Promise<FolderRow | undefined> {
  return one<FolderRow>(sql, 'SELECT * FROM folders WHERE id = $1 AND owner_id = $2', [id, userId]);
}

/** Finn mappa med navnet hos brukeren, eller lag den. */
export async function folderByName(sql: Sql, ownerId: string, name: string, requireUnlock = false): Promise<FolderRow> {
  const n = name.trim().slice(0, 200);
  const found = await one<FolderRow>(sql, 'SELECT * FROM folders WHERE owner_id = $1 AND lower(name) = lower($2) ORDER BY created_at LIMIT 1', [ownerId, n]);
  if (found) return found;
  const [row] = await sql.query<FolderRow>('INSERT INTO folders (owner_id, name, require_unlock) VALUES ($1, $2, $3) RETURNING *', [ownerId, n, requireUnlock]);
  return row;
}

export interface MoveResult {
  /** Bildene (med videodelene til levende bilder) som ble flyttet. */
  moved: number;
}

/**
 * Flytt bilder inn i en mappe (`folderId`) eller ut til biblioteket (null). Bare eierens egne bilder. Videodelen av et
 * levende bilde følger bildet.
 *
 * - Ansikter: personer på stedet bildet forlater, slippes (ansiktet får ingen person), og ansiktene grupperes på nytt
 *   der bildet havner. Personer uten navn som ikke har ansikter igjen, slettes.
 * - Inn i en mappe: albumomslag som var et av bildene, nullstilles (albumet viser det ikke lenger).
 * - `manual`: brukeren flyttet selv. Ut av en mappe huskes (`left_folder_at`), så en ny import ikke flytter bildet
 *   tilbake.
 */
export async function moveAssets(ctx: Ctx, ownerId: string, ids: string[], folderId: string | null, manual = true): Promise<MoveResult> {
  const { sql } = ctx;
  if (!ids.length) return { moved: 0 };
  const all = await withLiveParts(sql, ids);
  const touched = await sql.tx(async (q) => {
    const rows = await q.query<{ id: string }>(
      `UPDATE assets SET folder_id = $3, updated_at = now(),
              left_folder_at = CASE WHEN $3::uuid IS NULL AND folder_id IS NOT NULL AND $4 THEN now() WHEN $3::uuid IS NOT NULL THEN NULL ELSE left_folder_at END
        WHERE id = ANY($1::uuid[]) AND owner_id = $2 AND folder_id IS DISTINCT FROM $3::uuid RETURNING id`,
      [all, ownerId, folderId, manual],
    );
    const moved = rows.map((r) => r.id);
    if (!moved.length) return { moved, people: [] as string[] };
    // Ansikter som hører til en person et annet sted (biblioteket eller en annen mappe), slippes.
    const loose = await q.query<{ person_id: string }>(
      `UPDATE faces f SET person_id = NULL, source = CASE WHEN f.source = 'user' THEN 'ml' ELSE f.source END
         FROM people p
        WHERE f.person_id = p.id AND f.asset_id = ANY($1::uuid[]) AND p.folder_id IS DISTINCT FROM $2::uuid
        RETURNING p.id AS person_id`,
      [moved, folderId],
    );
    if (folderId) await q.query('UPDATE albums SET cover_asset_id = NULL WHERE cover_asset_id = ANY($1::uuid[])', [moved]);
    return { moved, people: [...new Set(loose.map((r) => r.person_id))] };
  });
  for (const pid of touched.people) {
    await sql.query(`DELETE FROM people p WHERE p.id = $1 AND (p.name IS NULL OR p.name = '') AND NOT EXISTS (SELECT 1 FROM faces WHERE person_id = p.id)`, [pid]);
    await refreshCover(sql, pid);
    await syncPersonShare(sql, pid);
  }
  // De løse ansiktene grupperes på nytt (i køen, så flyttingen går raskt).
  if (touched.people.length) await ctx.jobs.enqueue('face-cluster', null, { owner_id: ownerId });
  return { moved: touched.moved.length };
}

/**
 * Slett mappa. `assets: 'library'` flytter bildene tilbake til biblioteket (personene i mappa blir vanlige personer),
 * `'trash'` legger dem i papirkurven.
 */
export async function deleteFolder(ctx: Ctx, folder: FolderRow, assets: 'library' | 'trash') {
  const { sql } = ctx;
  await sql.tx(async (q) => {
    if (assets === 'trash') {
      await q.query(`UPDATE assets SET is_trashed = true, trashed_at = COALESCE(trashed_at, now()), updated_at = now() WHERE folder_id = $1`, [folder.id]);
    } else {
      await q.query('UPDATE people SET folder_id = NULL, updated_at = now() WHERE folder_id = $1', [folder.id]);
    }
    // I papirkurven: bildene beholder ikke mappa (de vises i den vanlige papirkurven og kan gjenopprettes til biblioteket).
    await q.query('UPDATE assets SET folder_id = NULL, updated_at = now() WHERE folder_id = $1', [folder.id]);
    await q.query('DELETE FROM folders WHERE id = $1', [folder.id]);
  });
}

// ---------- koden (PIN-kode eller passord) ----------

export type KodeType = 'pin' | 'password';

/** Kostnaden til scrypt for koden til en mappe (2^15, litt tyngre enn for kontoen). */
export const KODE_SCRYPT_N = 32768;

/**
 * Hva slags kode er dette? Oppgitt type vinner. Ellers: 4–8 sifre er en PIN-kode, alt annet et passord.
 */
export function kodeType(kode: unknown, oppgitt?: unknown): KodeType {
  if (oppgitt === 'pin' || oppgitt === 'password') return oppgitt;
  return typeof kode === 'string' && /^\d{4,8}$/.test(kode) ? 'pin' : 'password';
}

/** Feilmeldingen hvis koden ikke holder (null = god nok). */
export function kodeProblem(kode: unknown, type: KodeType): string | null {
  if (typeof kode !== 'string') return type === 'pin' ? 'PIN-koden må være 4 til 8 sifre' : 'Skriv et passord for mappa';
  if (type === 'pin') return /^\d{4,8}$/.test(kode) ? null : 'PIN-koden må være 4 til 8 sifre';
  if (kode.trim().length < 6) return 'Passordet til mappa må ha minst 6 tegn';
  if (kode.length > 200) return 'Passordet til mappa kan ha høyst 200 tegn';
  return null;
}

// ---------- opplåsingsnøkler ----------

/**
 * Hvor lenge en opplåsingsnøkkel gjelder (høyst). Klienten kan be om kortere tid (`minutes` 1–15 ved opplåsing).
 * Appen låser selv igjen når tiden er ute, når den går i bakgrunnen og ved «Lås nå».
 */
export const NOKKEL_MS = 15 * 60_000;

/** Varigheten klienten ba om (minutter, 1–15), i millisekunder. Ugyldig eller mangler: 15 minutter. */
export function nøkkelVarighet(minutes: unknown): number {
  const m = Math.round(Number(minutes));
  return Number.isFinite(m) && m >= 1 && m <= 15 ? m * 60_000 : NOKKEL_MS;
}

/** Nøklene klienten sender: hodet `X-Mappe-Nokkel` (flere med komma) eller `?mk=` (for <img> og <video> på web). */
export function nøklerFra(req: FastifyRequest): string[] {
  const h = req.headers['x-mappe-nokkel'];
  const q = (req.query as Record<string, unknown> | undefined)?.mk;
  return [h, q]
    .flatMap((v) => (Array.isArray(v) ? v : [v]))
    .filter((v): v is string => typeof v === 'string')
    .flatMap((v) => v.split(','))
    .map((v) => v.trim())
    .filter(Boolean)
    .slice(0, 20);
}

/**
 * Låsen på serveren. En nøkkel er `<mappe-id>.<utløp>.<signatur>`, signert med serverens hemmelighet, brukeren,
 * hashen til koden og `lock_epoch`. Ny kode eller «Lås nå» gjør altså gamle nøkler ugyldige. Ingen økter å lagre.
 */
/** Det nøkkelen er bundet til. */
type NokkelMappe = Pick<FolderRow, 'id' | 'pin_hash'> & { lock_epoch?: number };

export class Mappelaas {
  private readonly key: Buffer;
  constructor(private readonly sql: Sql, secret: string) {
    this.key = createHash('sha256').update(`skjold-mappe|${secret}`).digest();
  }

  private sig(userId: string, fo: NokkelMappe, exp: string) {
    return createHmac('sha256', this.key).update(`${userId}|${fo.id}|${exp}|${fo.pin_hash ?? ''}|${fo.lock_epoch ?? 0}`).digest('base64url').slice(0, 32);
  }

  /** Ny nøkkel etter riktig kode eller passord. `ms`: hvor lenge den gjelder (høyst `NOKKEL_MS`). */
  utsted(userId: string, fo: NokkelMappe, nå = Date.now(), ms = NOKKEL_MS): { key: string; expires_at: string } {
    const varer = Math.min(Math.max(ms, 60_000), NOKKEL_MS);
    const exp = (nå + varer).toString(36);
    return { key: `${fo.id}.${exp}.${this.sig(userId, fo, exp)}`, expires_at: new Date(nå + varer).toISOString() };
  }

  gyldig(nøkler: string[], userId: string, fo: NokkelMappe, nå = Date.now()): boolean {
    for (const k of nøkler) {
      const [id, exp, s] = k.split('.');
      if (id !== fo.id || !exp || !s) continue;
      const t = parseInt(exp, 36);
      if (!(t > nå) || t - nå > NOKKEL_MS + 60_000) continue;
      if (safeEqual(s, this.sig(userId, fo, exp))) return true;
    }
    return false;
  }

  /** 403 hvis mappa er låst og forespørselen ikke har en gyldig nøkkel. */
  krevMappe(req: FastifyRequest, fo: FolderRow) {
    if (!fo.require_unlock) return;
    if (req.user && this.gyldig(nøklerFra(req), req.user.id, fo)) return;
    throw new HttpError(403, 'Mappa er låst. Lås den opp først.', { locked: true, folder_id: fo.id });
  }

  /** Samme for en mappe-ID (null = biblioteket, alltid åpent). */
  async krev(req: FastifyRequest, folderId: string | null | undefined) {
    if (!folderId) return;
    const fo = await one<FolderRow>(this.sql, 'SELECT * FROM folders WHERE id = $1', [folderId]);
    if (fo) this.krevMappe(req, fo);
  }

  /** Bildene (eller noen av dem) ligger i låste mapper: krev nøkkel for hver av mappene. */
  async krevAssets(req: FastifyRequest, ids: string[]) {
    if (!ids.length) return;
    const låste = await this.sql.query<FolderRow>(
      `SELECT DISTINCT fo.* FROM assets a JOIN folders fo ON fo.id = a.folder_id WHERE a.id = ANY($1::uuid[]) AND fo.require_unlock`,
      [ids],
    );
    for (const fo of låste) this.krevMappe(req, fo);
  }
}
