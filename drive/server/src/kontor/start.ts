import type { FastifyInstance } from 'fastify';
import type { App } from '../app.js';
import { HttpError, requireUser, str } from '../http.js';
import { markOpened, rawBody, uploadRaw } from '../routes/files.js';
import { isHidden, joinPath, normPath, type FileRow } from '../store.js';
import { GALLERI } from './galleri.js';
import { MALER, type Slag } from './maler.js';
import { NORSKE_MALER, norskBilde } from './norske-maler.js';
import { brukerModus } from './tilgang.js';
import { MIDLERTIDIG_MAPPE, type Lagring } from './lagring.js';

/**
 * Startvinduet i Skjold Kontor (web, Mac/Windows og appene): malgalleriet, «Nylig» og opplasting av en fil fra
 * maskinen eller fra en annen app. Lite og for seg selv; resten av Kontor står i index.ts.
 *
 *   GET  /api/kontor/maler?slag=          → {maler: [{id, slag, navn, beskrivelse, ext, bilde, gruppe?}]}
 *                                           (galleriet fra motoren, og de norske malene med gruppe «Hjem og økonomi»)
 *   GET  /api/kontor/maler/:id/bilde      → første side (image/webp). Åpen: malene er ikke private.
 *   GET  /api/kontor/nylige?limit=        → {entries: [Entry & {apnet_at}]}: Kontor-filer du sist åpnet (også delte
 *                                           med deg), og så dine sist endrede Kontor-filer.
 *   PUT  /api/kontor/last-opp?navn=&mappe=&midlertidig= → Entry. Rå body. Mappa lages (standard «/Skjold Kontor»), og
 *                                           navnet blir ledig («Rapport (2).docx»). Bare filtyper Kontor åpner.
 *                                           midlertidig=1: en fil fra enheten som bare redigeres og lagres tilbake
 *                                           på enheten (lagring.ts), i «Skjold Kontor/Midlertidig».
 */

export const STANDARD_MAPPE = '/Skjold Kontor';
/** Filtypene appene og skrivebordsprogrammet tar imot (samme som motoren kan åpne). */
export const LAST_OPP_TYPER = ['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp', 'doc', 'xls', 'ppt', 'rtf', 'csv', 'txt', 'dotx', 'xltx', 'potx', 'ppsx', 'fodt', 'fods', 'fodp'];

const filtype = (navn: string) => (navn.lastIndexOf('.') > 0 ? navn.slice(navn.lastIndexOf('.') + 1).toLowerCase() : '');

/** Malen som hører til en id (eller den tomme for slaget). */
export function malFor(slag: Slag, id?: string | null): { navn: string; ext: string; data: Buffer } {
  const norsk = id ? NORSKE_MALER.find((g) => g.id === id) : undefined;
  if (norsk) {
    if (norsk.slag !== slag) throw new HttpError(400, 'Malen finnes ikke');
    return { navn: norsk.navn, ext: norsk.ext, data: norsk.lag() };
  }
  const m = id ? GALLERI.find((g) => g.id === id) : undefined;
  if (id && (!m || m.slag !== slag)) throw new HttpError(400, 'Malen finnes ikke');
  if (!m || !m.base64) return { navn: MALER[slag].navn, ext: MALER[slag].ext, data: Buffer.from(MALER[slag].base64, 'base64') };
  return { navn: m.navn, ext: m.ext, data: Buffer.from(m.base64, 'base64') };
}

/** Et ledig navn i mappa: «Rapport.docx», «Rapport (2).docx» … */
function ledig(navn: string, finnes: (n: string) => boolean) {
  if (!finnes(navn)) return navn;
  const p = navn.lastIndexOf('.');
  const [stamme, ext] = p > 0 ? [navn.slice(0, p), navn.slice(p)] : [navn, ''];
  for (let i = 2; ; i++) if (!finnes(`${stamme} (${i})${ext}`)) return `${stamme} (${i})${ext}`;
}

export function kontorStartRoutes(f: FastifyInstance, app: App, lagring?: Lagring) {
  const { store, db } = app.ctx;

  f.get('/api/kontor/maler', async (req) => {
    requireUser(req);
    const slag = str((req.query as Record<string, unknown>).slag);
    return {
      maler: [
        ...GALLERI.map((m) => ({ id: m.id, slag: m.slag, navn: m.navn, beskrivelse: m.beskrivelse, ext: m.ext, bilde: `/api/kontor/maler/${m.id}/bilde` })),
        ...NORSKE_MALER.map((m) => ({ id: m.id, slag: m.slag, navn: m.navn, beskrivelse: m.beskrivelse, ext: m.ext, bilde: `/api/kontor/maler/${m.id}/bilde`, gruppe: m.gruppe })),
      ].filter((m) => !slag || m.slag === slag),
    };
  });

  f.get('/api/kontor/maler/:id/bilde', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const norsk = NORSKE_MALER.find((g) => g.id === id);
    const m = norsk ? null : GALLERI.find((g) => g.id === id);
    if (!norsk && !m) throw new HttpError(404, 'Malen finnes ikke');
    const bilde = norsk ? await norskBilde(norsk) : Buffer.from(m!.bilde, 'base64');
    reply.header('content-type', 'image/webp').header('cache-control', 'public, max-age=86400');
    return reply.send(bilde);
  });

  f.get('/api/kontor/nylige', async (req) => {
    const u = requireUser(req);
    const limit = Math.min(200, Math.max(1, Number((req.query as Record<string, unknown>).limit) || 50));
    const ut = new Map<string, { row: FileRow; apnet: number | null }>();
    const ok = (r: FileRow | undefined): r is FileRow =>
      Boolean(r && !r.trashed_at && r.type === 'file' && !isHidden(r.name) && LAST_OPP_TYPER.includes(filtype(r.name)) && !store.laas?.mappeForRad(r));
    for (const o of db.all<{ file_id: string; opened_at: number }>('SELECT file_id, opened_at FROM file_opens WHERE user_id = ? ORDER BY opened_at DESC LIMIT 500', u.id)) {
      const r = store.byId(o.file_id);
      if (ok(r) && brukerModus(store, u, r)) ut.set(r.id, { row: r, apnet: o.opened_at });
      if (ut.size >= limit) break;
    }
    if (ut.size < limit) {
      for (const r of db.all<FileRow>(`SELECT * FROM files WHERE owner_id = ? AND trashed_at IS NULL AND type = 'file' ORDER BY updated_at DESC LIMIT 1000`, u.id)) {
        if (!ut.has(r.id) && ok(r)) ut.set(r.id, { row: r, apnet: null });
        if (ut.size >= limit) break;
      }
    }
    return { entries: [...ut.values()].map(({ row, apnet }) => ({ ...store.entry(row, u.id), apnet_at: apnet })) };
  });

  void f.register(async (s) => {
    rawBody(s);
    s.put('/api/kontor/last-opp', async (req) => {
      const u = requireUser(req);
      const q = req.query as Record<string, unknown>;
      // Bare selve filnavnet: uten mapper, styretegn og punktum foran.
      const navn = (str(q.navn) ?? '').split(/[\\/]/).pop()!.replace(/[\u0000-\u001f]/g, '').replace(/^[.\s]+/, '').trim();
      if (!navn || isHidden(navn)) throw new HttpError(400, 'navn mangler');
      if (!LAST_OPP_TYPER.includes(filtype(navn))) throw new HttpError(415, 'Skjold Kontor åpner ikke denne filtypen');
      const midlertidig = Boolean(lagring) && (q.midlertidig === '1' || q.midlertidig === 'true');
      const mappe = midlertidig ? MIDLERTIDIG_MAPPE : normPath(str(q.mappe) || STANDARD_MAPPE);
      await store.ensureFolder(u.id, mappe);
      const fil = ledig(navn, (n) => Boolean(store.byPath(u.id, joinPath(mappe, n))));
      const row = await uploadRaw(app, req, u.id, joinPath(mappe, fil), {});
      markOpened(app, u.id, row.id);
      if (midlertidig) lagring!.merkMidlertidig(u.id, row.id);
      return store.entry(row, u.id);
    });
  });
}
