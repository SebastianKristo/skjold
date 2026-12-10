import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { App } from '../app.js';
import { one } from '../db.js';
import { IN_LIBRARY, NOT_LIVE_PART, VISIBLE } from '../assets.js';
import { HttpError, isUuid, requireUser } from '../http.js';
import { FORMATER, MAKS_BILDER, MALER, lagFotobok, tidsrom, type Format, type FotobokBilde, type Mal } from '../fotobok.js';
import { LOCAL } from './assets.js';

/**
 * Fotobok som PDF: GET /api/fotobok.pdf?… (lenker og nedlasting i nettleseren) eller POST /api/fotobok med JSON.
 * Valgene: album_id, eller fra og til (YYYY-MM-DD); mal (enkel, kollasj, ett-per-side); format (a4, kvadrat);
 * tittel og undertittel. Uten tittel brukes albumnavnet eller tidsrommet.
 */
export function fotobokRoutes(f: FastifyInstance, app: App) {
  const { sql } = app.ctx;

  /** Bildene som skal med, i tidsrekkefølge, med stien til forhåndsvisningen. Bare bilder (ikke video). */
  const KOLONNER = `a.id, a.width, a.height, ${LOCAL}::text AS taken_at, a.city AS sted,
    COALESCE((SELECT path FROM asset_files af WHERE af.asset_id = a.id AND af.kind = 'preview'),
             (SELECT path FROM asset_files af WHERE af.asset_id = a.id AND af.kind = 'thumb')) AS path`;

  async function lag(req: FastifyRequest, reply: FastifyReply, b: Record<string, unknown>) {
    const u = requireUser(req);
    const mal = (b.mal ?? 'enkel') as Mal;
    const format = (b.format ?? 'a4') as Format;
    if (!MALER.includes(mal)) throw new HttpError(400, `Ukjent mal. Gyldige: ${MALER.join(', ')}`);
    if (!FORMATER.includes(format)) throw new HttpError(400, `Ukjent format. Gyldige: ${FORMATER.join(', ')}`);
    const dato = (v: unknown, hva: string) => {
      if (v === undefined || v === null || v === '') return null;
      if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || !Number.isFinite(Date.parse(v))) throw new HttpError(400, `Ugyldig ${hva}-dato`);
      return v;
    };
    let rows: Array<FotobokBilde & { id: string }>;
    let standardTittel = '';
    if (b.album_id) {
      if (!isUuid(b.album_id)) throw new HttpError(404, 'Finner ikke albumet');
      const al = await one<{ id: string; name: string }>(
        sql,
        `SELECT al.id, al.name FROM albums al LEFT JOIN album_members m ON m.album_id = al.id AND m.user_id = $2
          WHERE al.id = $1 AND (al.owner_id = $2 OR m.user_id IS NOT NULL)`,
        [b.album_id, u.id],
      );
      if (!al) throw new HttpError(404, 'Finner ikke albumet');
      standardTittel = al.name;
      rows = await sql.query(
        `SELECT ${KOLONNER} FROM album_assets aa JOIN assets a ON a.id = aa.asset_id
          WHERE aa.album_id = $1 AND NOT a.is_trashed AND NOT a.is_offline AND ${IN_LIBRARY} AND ${NOT_LIVE_PART} AND a.type = 'image'
          ORDER BY ${LOCAL} LIMIT ${MAKS_BILDER + 1}`,
        [al.id],
      );
    } else {
      const fra = dato(b.fra, 'fra');
      const til = dato(b.til, 'til');
      if (!fra || !til) throw new HttpError(400, 'Velg et album, eller et tidsrom med fra og til');
      if (fra > til) throw new HttpError(400, 'Fra-datoen må være før til-datoen');
      standardTittel = tidsrom(fra, til);
      rows = await sql.query(
        `SELECT ${KOLONNER} FROM assets a
          WHERE a.owner_id = $1 AND ${VISIBLE} AND NOT a.is_archived AND a.type = 'image'
            AND ${LOCAL} >= $2::timestamp AND ${LOCAL} < $3::date + 1
            ${b.favoritter === true || b.favoritter === 'true' ? 'AND a.is_favorite' : ''}
          ORDER BY ${LOCAL} LIMIT ${MAKS_BILDER + 1}`,
        [u.id, fra, til],
      );
    }
    rows = rows.filter((r) => r.path);
    if (!rows.length) throw new HttpError(400, 'Fant ingen bilder å lage fotobok av');
    if (rows.length > MAKS_BILDER) throw new HttpError(400, `Fotoboka kan ha høyst ${MAKS_BILDER} bilder. Velg et kortere tidsrom eller et mindre album.`);
    const tittel = String(b.tittel ?? '').trim().slice(0, 120) || standardTittel || 'Fotobok';
    const undertittel = String(b.undertittel ?? '').trim().slice(0, 160) || tidsrom(rows[0].taken_at, rows[rows.length - 1].taken_at);
    const pdf = await lagFotobok(rows, { tittel, undertittel, mal, format });
    const filnavn = `${tittel.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim() || 'Fotobok'}.pdf`;
    return reply
      .header('content-type', 'application/pdf')
      .header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(filnavn)}`)
      .header('cache-control', 'no-store')
      .header('x-skjold-bilder', String(rows.length))
      .send(Buffer.from(pdf));
  }

  f.get('/api/fotobok.pdf', async (req, reply) => lag(req, reply, (req.query ?? {}) as Record<string, unknown>));
  f.post('/api/fotobok', async (req, reply) => lag(req, reply, (req.body ?? {}) as Record<string, unknown>));
}
