import type { FastifyInstance, FastifyRequest } from 'fastify';
import sharp from 'sharp';
import type { App } from '../app.js';
import { one, type Sql } from '../db.js';
import { HttpError, isUuid, needUuid, requireUser, sendFile } from '../http.js';
import { Innloggingssperre, randomKey, safeEqual, sha256, sperretMelding } from '../auth.js';
import { dagensDato, kanVises, skjermsparerBilder, type SkjermsparerValg } from '../skjermsparer.js';
import { skjermsparerSide } from '../skjermsparerSide.js';

interface Rad {
  id: string;
  owner_id: string;
  name: string;
  token_hash: string;
  album_ids: string[];
  person_ids: string[];
  skjul_private: boolean;
  intervall_s: number;
  last_seen_at: Date | null;
  created_at: Date;
}

const vis = (r: Rad) => ({
  id: r.id,
  name: r.name,
  album_ids: r.album_ids,
  person_ids: r.person_ids,
  skjul_private: r.skjul_private,
  intervall_s: r.intervall_s,
  last_seen_at: r.last_seen_at,
  created_at: r.created_at,
});

/** Adressen enhetene og TV-en åpner (siden), og API-et de kan hente lista fra selv. */
const adresser = (id: string, token: string) => ({
  side: `/skjermsparer?enhet=${id}&token=${encodeURIComponent(token)}`,
  api: `/api/skjermsparer?enhet=${id}&token=${encodeURIComponent(token)}`,
});

/** Bare egne album og personer kan velges. */
async function egne(sql: Sql, ownerId: string, tabell: 'albums' | 'people', v: unknown): Promise<string[]> {
  if (v === undefined) return [];
  if (!Array.isArray(v) || !v.every(isUuid)) throw new HttpError(400, `${tabell === 'albums' ? 'album_ids' : 'person_ids'} må være en liste med ID-er`);
  const ids = [...new Set(v as string[])];
  if (!ids.length) return [];
  const rows = await sql.query<{ id: string }>(`SELECT id FROM ${tabell} WHERE id = ANY($1::uuid[]) AND owner_id = $2`, [ids, ownerId]);
  if (rows.length !== ids.length) throw new HttpError(404, tabell === 'albums' ? 'Finner ikke albumet' : 'Finner ikke personen');
  return ids;
}

const intervall = (v: unknown, fallback: number) => {
  if (v === undefined) return fallback;
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < 5 || n > 3600) throw new HttpError(400, 'Intervallet må være mellom 5 og 3600 sekunder');
  return n;
};

export function skjermsparerRoutes(f: FastifyInstance, app: App) {
  const { ctx } = app;
  const { sql } = ctx;
  const sperre = new Innloggingssperre({ hva: 'skjermsparer', logg: (m) => ctx.log.warn(m) });

  // ---------- innstillinger (innlogget) ----------
  async function egen(userId: string, id: string): Promise<Rad> {
    const r = await one<Rad>(sql, 'SELECT * FROM skjermsparere WHERE id = $1 AND owner_id = $2', [needUuid(id, 'skjermsparer'), userId]);
    if (!r) throw new HttpError(404, 'Finner ikke skjermspareren');
    return r;
  }

  f.get('/api/skjermsparere', async (req) => {
    const u = requireUser(req);
    const rows = await sql.query<Rad>('SELECT * FROM skjermsparere WHERE owner_id = $1 ORDER BY created_at', [u.id]);
    return rows.map(vis);
  });

  /** Ny enhet. Svaret har nøkkelen og adressene; nøkkelen vises bare her (og ved «Ny nøkkel»). */
  f.post('/api/skjermsparere', async (req) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const token = randomKey(24);
    const [r] = await sql.query<Rad>(
      `INSERT INTO skjermsparere (owner_id, name, token_hash, album_ids, person_ids, skjul_private, intervall_s)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [
        u.id, String(b.name ?? '').trim().slice(0, 100) || 'Skjermsparer', sha256(token),
        await egne(sql, u.id, 'albums', b.album_ids), await egne(sql, u.id, 'people', b.person_ids),
        b.skjul_private !== false, intervall(b.intervall_s, 15),
      ],
    );
    return { ...vis(r), token, ...adresser(r.id, token) };
  });

  f.patch('/api/skjermsparere/:id', async (req) => {
    const u = requireUser(req);
    const r = await egen(u.id, (req.params as { id: string }).id);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const [ny] = await sql.query<Rad>(
      `UPDATE skjermsparere SET name = $2, album_ids = $3, person_ids = $4, skjul_private = $5, intervall_s = $6 WHERE id = $1 RETURNING *`,
      [
        r.id,
        typeof b.name === 'string' && b.name.trim() ? b.name.trim().slice(0, 100) : r.name,
        b.album_ids === undefined ? r.album_ids : await egne(sql, u.id, 'albums', b.album_ids),
        b.person_ids === undefined ? r.person_ids : await egne(sql, u.id, 'people', b.person_ids),
        typeof b.skjul_private === 'boolean' ? b.skjul_private : r.skjul_private,
        intervall(b.intervall_s, r.intervall_s),
      ],
    );
    return vis(ny);
  });

  /** Ny nøkkel: den gamle slutter å virke med en gang. */
  f.post('/api/skjermsparere/:id/nokkel', async (req) => {
    const u = requireUser(req);
    const r = await egen(u.id, (req.params as { id: string }).id);
    const token = randomKey(24);
    await sql.query('UPDATE skjermsparere SET token_hash = $2 WHERE id = $1', [r.id, sha256(token)]);
    return { ...vis(r), token, ...adresser(r.id, token) };
  });

  f.delete('/api/skjermsparere/:id', async (req) => {
    const u = requireUser(req);
    const r = await egen(u.id, (req.params as { id: string }).id);
    await sql.query('DELETE FROM skjermsparere WHERE id = $1', [r.id]);
    return { ok: true };
  });

  /** Forhåndsvisning i appen: samme liste som enheten får, uten nøkkel. */
  f.get('/api/skjermsparere/:id/bilder', async (req) => {
    const u = requireUser(req);
    const r = await egen(u.id, (req.params as { id: string }).id);
    const dato = dagensDato((req.query as { dato?: string }).dato);
    return { dato, bilder: await skjermsparerBilder(sql, r, dato) };
  });

  // ---------- for enhetene (nøkkel, ingen innlogging) ----------
  /** Nøkkelen kommer som ?token= eller i headeren x-skjold-enhet-token. */
  async function enhet(req: FastifyRequest): Promise<Rad> {
    const q = req.query as { enhet?: string; token?: string };
    const token = String(req.headers['x-skjold-enhet-token'] ?? q.token ?? '');
    const id = q.enhet;
    if (!isUuid(id) || !token) throw new HttpError(401, 'Mangler enhet eller nøkkel');
    const vent = sperre.vent(req.ip, id);
    if (vent > 0) throw new HttpError(429, sperretMelding(vent), { retry_after: Math.ceil(vent / 1000) });
    // Skjermsparere til en deaktivert bruker får ingen bilder.
    const r = await one<Rad>(sql, 'SELECT s.* FROM skjermsparere s JOIN users u ON u.id = s.owner_id WHERE s.id = $1 AND NOT u.is_disabled', [id]);
    if (!r || !safeEqual(r.token_hash, sha256(token))) {
      sperre.feilet(req.ip, id);
      throw new HttpError(401, 'Feil nøkkel for skjermspareren');
    }
    sperre.lyktes(req.ip, id);
    return r;
  }

  /**
   * Lista enheten viser: `{dato, tittel, intervall_s, bilder: [{id, url, tekst, kilde, years_ago, taken_at, width, height}]}`.
   * `url` er relativ til serveren og har nøkkelen med; legg på `&w=<bredde>` for en JPEG i den størrelsen.
   */
  f.get('/api/skjermsparer', async (req, reply) => {
    const r = await enhet(req);
    const q = req.query as { token?: string; dato?: string };
    const token = String(req.headers['x-skjold-enhet-token'] ?? q.token ?? '');
    const dato = dagensDato(q.dato);
    await sql.query('UPDATE skjermsparere SET last_seen_at = now() WHERE id = $1', [r.id]);
    const bilder = await skjermsparerBilder(sql, r, dato);
    reply.header('cache-control', 'no-store');
    return {
      dato,
      tittel: bilder.some((b) => b.kilde === 'dagen') ? 'På denne dagen' : 'Minner',
      navn: r.name,
      intervall_s: r.intervall_s,
      bilder: bilder.map((b) => ({ ...b, url: `/api/skjermsparer/bilde/${b.id}?enhet=${r.id}&token=${encodeURIComponent(token)}` })),
    };
  });

  /** Selve bildet: forhåndsvisningen (WebP), eller en JPEG med bredden `w` (enhetene med liten skjerm, eldre TV-er). */
  f.get('/api/skjermsparer/bilde/:id', async (req, reply) => {
    const r = await enhet(req);
    const id = (req.params as { id: string }).id;
    const valg: SkjermsparerValg = r;
    if (!isUuid(id) || !(await kanVises(sql, valg, id))) throw new HttpError(404, 'Finner ikke bildet');
    const fil = async (k: string) => (await one<{ path: string }>(sql, 'SELECT path FROM asset_files WHERE asset_id = $1 AND kind = $2', [id, k]))?.path;
    const path = (await fil('preview')) ?? (await fil('thumb'));
    if (!path) throw new HttpError(404, 'Ikke klar ennå');
    const w = Number((req.query as { w?: string }).w);
    if (Number.isFinite(w) && w > 0) {
      const bredde = Math.min(3840, Math.max(64, Math.round(w)));
      const buf = await sharp(path).resize({ width: bredde, height: bredde, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
      return reply.header('content-type', 'image/jpeg').header('cache-control', 'private, max-age=86400').send(buf);
    }
    return sendFile(req, reply, path, 'image/webp');
  });

  /** Fullskjermssiden for TV-en og enhetene med nettleser: /skjermsparer?enhet=<id>&token=<nøkkel>. */
  f.get('/skjermsparer', async (_req, reply) => reply.type('text/html; charset=utf-8').header('cache-control', 'no-cache').send(skjermsparerSide()));
}
