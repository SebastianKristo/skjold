import { createHash, createHmac } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { App } from '../app.js';
import { roleFor } from '../access.js';
import { safeEqual, sha256, type UserRow } from '../auth.js';
import { HttpError, requireAdmin, requireUser, str } from '../http.js';
import { ROOT_ID, SEL, baseName, freeName, joinPath, parentPath, type FileRow } from '../store.js';
import { markOpened } from './files.js';
import {
  MAKS_BYTES, SNARVEI_APPER, adresseTillatt, adresseliste, erSnarveiApp, lesSnarvei, skrivSnarvei, snarveiAppFor, snarveiFilnavn,
  type Snarvei, type SnarveiApp,
} from '../snarvei.js';

/**
 * Snarveier til Skjold Skriv og Skjold Notat. Se docs/KONTRAKT.md («Snarveier til Skriv og Notat»).
 *
 * - `GET  /api/snarvei?id=`     les en snarvei (og husk at den er åpnet)
 * - `POST /api/snarvei`         lag eller oppdater en snarvei (JSON, innlogget)
 * - `GET  /api/snarvei/ny?…`    det samme fra nettleseren (Notat/Skriv sender brukeren hit), så tilbake
 * - `GET/PUT /api/admin/apper`  adressene til Skriv og Notat
 */

type Q = Record<string, unknown>;
const INNSTILLING = 'app_adresser';

/**
 * Standardadressen til en app, laget av Drives egen Skjold-adresse: «drive» byttes med «skriv»/«notat» først i vertsnavnet
 * (drive.eksempel.no → skriv.eksempel.no, drive-hytta.eksempel.no → skriv-hytta.eksempel.no). Skjold Cloud gir tjenestene
 * navn på samme måte, så det stemmer uten oppsett. Gir null når Drive ikke har en slik adresse.
 */
export function standardAdresse(driveUrl: string | undefined | null, a: SnarveiApp): string | null {
  if (!driveUrl) return null;
  try {
    const u = new URL(driveUrl);
    if (u.protocol !== 'https:' || !/^drive(?=[.-])/.test(u.hostname)) return null;
    return `https://${u.hostname.replace(/^drive/, a)}`;
  } catch {
    return null;
  }
}

/** Adressene til appene: innstillingen i Administrasjon, ellers miljøet (SKJOLD_SKRIV_URL / SKJOLD_NOTAT_URL), ellers standard. */
export function appAdresser(app: App): Record<SnarveiApp, { adresser: string[]; fra: 'innstilling' | 'miljo' | 'standard' | 'ingen' }> {
  const s = app.ctx.db.getSetting<Partial<Record<SnarveiApp, string[] | null>>>(INNSTILLING) ?? {};
  const en = (a: SnarveiApp) => {
    const lagret = s[a];
    if (Array.isArray(lagret) && lagret.length) return { adresser: adresseliste(lagret), fra: 'innstilling' as const };
    const env = app.ctx.config.appAdresser[a];
    if (env.length) return { adresser: env, fra: 'miljo' as const };
    const std = standardAdresse(app.cloud.publicUrl(), a);
    return std ? { adresser: [std], fra: 'standard' as const } : { adresser: [], fra: 'ingen' as const };
  };
  return { skriv: en('skriv'), notat: en('notat') };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** En liten side i Skjold-stil (svar til nettleseren). */
function side(reply: FastifyReply, status: number, tittel: string, tekst: string, lenke?: { href: string; tekst: string }, lukk = false) {
  return reply
    .code(status)
    .header('cache-control', 'no-store')
    .type('text/html; charset=utf-8')
    .send(`<!doctype html><html lang="nb"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Skjold Drive</title><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0b0c;color:#f2f2ee;font-family:Sora,system-ui,sans-serif}
main{max-width:420px;padding:32px 16px}.merke{font-family:'IBM Plex Mono',monospace;letter-spacing:.3em;font-size:12px;font-weight:600}
.merke b{color:#f0c46a}h1{font-size:24px;margin:20px 0 8px}p{color:#8b8b86;line-height:1.55}
a{display:inline-block;margin-top:12px;padding:10px 18px;border-radius:999px;background:#f2f2ee;color:#0b0b0c;text-decoration:none;font-weight:600}
</style></head><body><main><div class="merke">SKJOLD <b>Drive</b></div><h1>${esc(tittel)}</h1><p>${esc(tekst)}</p>
${lenke ? `<a href="${esc(lenke.href)}">${esc(lenke.tekst)}</a>` : ''}
${lukk ? '<script>if(window.opener){setTimeout(function(){window.close()},1500)}</script>' : ''}</main></body></html>`);
}

export function snarveiRoutes(f: FastifyInstance, app: App) {
  const { db, store } = app.ctx;

  /** Kom forespørselen fra Drive selv, eller fra en av appenes kjente adresser? */
  const fraKjentSted = (req: FastifyRequest, alle: string[]) => {
    const site = str(req.headers['sec-fetch-site']);
    if (site === 'same-origin') return true;
    const ref = str(req.headers.referer);
    if (!ref) return false;
    try {
      const r = new URL(ref);
      return alle.some((a) => {
        try {
          return new URL(a).origin === r.origin;
        } catch {
          return false;
        }
      });
    } catch {
      return false;
    }
  };
  /** Bekreftelsen er bundet til økten, så en annen side ikke kan lage den. */
  const bekreftelse = (req: FastifyRequest) => createHmac('sha256', app.ctx.secret).update(`snarvei-ny|${sha256(req.token ?? '')}`).digest('base64url').slice(0, 32);
  const gyldigBekreftelse = (req: FastifyRequest, b: string | undefined) => Boolean(req.token && b && safeEqual(b, bekreftelse(req)));

  /** Leser snarveien i en fil (null hvis filen ikke er en gyldig snarvei). */
  const les = async (r: FileRow): Promise<Snarvei | null> => {
    // Krypterte filer (låste mapper) leses ikke.
    if (r.type !== 'file' || r.laas_nokkel || r.size > MAKS_BYTES || !snarveiAppFor(r.name, r.mime)) return null;
    const txt = await readFile(store.abs(r.owner_id, r.path), 'utf8').catch(() => null);
    return txt == null ? null : lesSnarvei(txt);
  };

  /** Finner en snarvei til dokumentet: først i mappa (kan være delt med meg), så i hele mitt eget tre. */
  const finn = async (u: UserRow, a: SnarveiApp, docId: string, mappe: FileRow | null): Promise<FileRow | undefined> => {
    const mime = SNARVEI_APPER[a].mime;
    const kandidater: FileRow[] = [];
    if (mappe && mappe.owner_id !== u.id) {
      kandidater.push(...db.all<FileRow>(`${SEL} WHERE f.parent_id = ? AND f.type = 'file' AND f.trashed_at IS NULL AND f.mime = ?`, mappe.id, mime));
    }
    kandidater.push(...db.all<FileRow>(`${SEL} WHERE f.owner_id = ? AND f.type = 'file' AND f.trashed_at IS NULL AND f.mime = ? ORDER BY f.updated_at DESC`, u.id, mime));
    for (const r of kandidater) {
      const s = await les(r);
      if (s && s.app === a && s.id === docId) return r;
    }
    return undefined;
  };

  /** Skriver innholdet til stien (ny versjon hvis filen finnes). */
  const skriv = async (ownerId: string, path: string, s: Snarvei): Promise<FileRow> => {
    const data = Buffer.from(skrivSnarvei(s));
    const tmp = store.tmpFile();
    await writeFile(tmp, data);
    return store.commit(ownerId, path, tmp, { size: data.length, etag: createHash('sha256').update(data).digest('hex') });
  };

  /** Mappa snarveien skal i: den oppgitte (krever redaktør), ellers «Skjold Skriv»/«Skjold Notat» i roten. */
  const målmappe = async (u: UserRow, a: SnarveiApp, mappeId: string | undefined): Promise<{ ownerId: string; dir: string }> => {
    if (mappeId && mappeId !== ROOT_ID) {
      const r = store.byId(mappeId);
      const rolle = r && !r.trashed_at && r.type === 'folder' ? roleFor(store, u, r) : null;
      if (rolle === 'owner' || rolle === 'editor') return { ownerId: r!.owner_id, dir: r!.path };
      throw new HttpError(404, 'Fant ikke mappa i Drive, eller du kan ikke legge noe i den');
    }
    if (mappeId === ROOT_ID) return { ownerId: u.id, dir: '/' };
    const dir = `/${SNARVEI_APPER[a].mappe}`;
    await store.ensureFolder(u.id, dir);
    return { ownerId: u.id, dir };
  };

  /** Lag eller oppdater snarveien. Samme app + id oppdaterer den som finnes (ny tittel gir nytt navn). */
  const lagre = async (u: UserRow, inn: Q): Promise<{ row: FileRow; ny: boolean; snarvei: Snarvei }> => {
    if (!erSnarveiApp(inn.app)) throw new HttpError(400, 'Ukjent app (skriv eller notat)');
    const a = inn.app;
    const s = lesSnarvei({
      skjold: 'snarvei', v: 1, app: a, id: inn.id, url: inn.url, tittel: inn.tittel,
      endret: typeof inn.endret === 'string' ? inn.endret : new Date().toISOString(), utdrag: inn.utdrag,
    });
    if (!s) throw new HttpError(400, 'Snarveien mangler id eller har en ugyldig adresse');
    const kjente = appAdresser(app)[a].adresser;
    if (!kjente.length) throw new HttpError(403, `Drive kjenner ikke adressen til ${SNARVEI_APPER[a].produkt}. Administratoren legger den inn i Drive under Administrasjon.`);
    if (!adresseTillatt(s.url, kjente)) throw new HttpError(403, `Adressen hører ikke til ${SNARVEI_APPER[a].produkt} på denne serveren`);
    if (typeof inn.endret !== 'string') s.endret = new Date().toISOString();

    const mappeId = str(inn.mappe) || undefined;
    const mappeRad = mappeId && mappeId !== ROOT_ID ? store.byId(mappeId) ?? null : null;
    const finnes = await finn(u, a, s.id, mappeRad);
    if (finnes) {
      const rolle = roleFor(store, u, finnes);
      if (rolle !== 'owner' && rolle !== 'editor') throw new HttpError(403, 'Du kan ikke endre denne snarveien');
      let row = await skriv(finnes.owner_id, finnes.path, s);
      // Ny tittel i appen: gi filen nytt navn (i samme mappe).
      const ønsket = snarveiFilnavn(s.tittel, a);
      if (row.name !== ønsket) {
        const dir = parentPath(row.path);
        const navn = freeName(ønsket, (n) => n !== row.name && Boolean(store.byPath(row.owner_id, joinPath(dir, n))));
        if (navn !== row.name) row = await store.move(row.owner_id, row, joinPath(dir, navn));
      }
      return { row, ny: false, snarvei: s };
    }
    const mål = await målmappe(u, a, mappeId);
    const navn = freeName(snarveiFilnavn(s.tittel, a), (n) => Boolean(store.byPath(mål.ownerId, joinPath(mål.dir, n))));
    const row = await skriv(mål.ownerId, joinPath(mål.dir, navn), s);
    return { row, ny: true, snarvei: s };
  };

  // ---------- les ----------
  f.get('/api/snarvei', async (req) => {
    const u = requireUser(req);
    const id = str((req.query as Q).id);
    const r = id ? store.byId(id) : undefined;
    if (!r || r.trashed_at || !roleFor(store, u, r)) throw new HttpError(404, 'Finnes ikke');
    const s = await les(r);
    if (!s) throw new HttpError(422, 'Filen er ikke en gyldig snarvei');
    markOpened(app, u.id, r.id);
    return { ...s, kjent: adresseTillatt(s.url, appAdresser(app)[s.app].adresser), produkt: SNARVEI_APPER[s.app].produkt };
  });

  // ---------- lag / oppdater (JSON) ----------
  f.post('/api/snarvei', async (req) => {
    const u = requireUser(req);
    const { row, ny, snarvei } = await lagre(u, (req.body ?? {}) as Q);
    return { ny, snarvei, entry: store.entry(store.byId(row.id)!, u.id) };
  });

  // ---------- fra nettleseren (Notat/Skriv sender brukeren hit) ----------
  f.get('/api/snarvei/ny', async (req, reply) => {
    if (!req.user) {
      // Logg inn først (passord eller Skjold), så tilbake hit. Web-appen følger «neste».
      return reply.redirect(`/?neste=${encodeURIComponent(req.url)}`, 302);
    }
    const q = req.query as Q;
    const tilbake = str(q.tilbake);
    const alle = Object.values(appAdresser(app)).flatMap((x) => x.adresser);
    // Mot CSRF: en GET som endrer noe, må komme fra Skriv/Notat (Referer), fra Drive selv, eller være bekreftet her.
    if (!fraKjentSted(req, alle) && !gyldigBekreftelse(req, str(q.bekreft))) {
      const u = new URL(req.url, 'http://x');
      u.searchParams.set('bekreft', bekreftelse(req));
      const tittel = str(q.tittel)?.slice(0, 120) || 'dokumentet';
      return side(reply, 200, 'Legge i Drive?', `Vil du legge en snarvei til «${tittel}» i Skjold Drive?`, { href: `${u.pathname}${u.search}`, tekst: 'Legg i Drive' });
    }
    try {
      const { row, ny } = await lagre(req.user, q);
      if (tilbake && adresseTillatt(tilbake, alle)) return reply.redirect(tilbake, 303);
      const mappe = row.parent_id ? `/mappe/${encodeURIComponent(row.parent_id)}` : '/min-drive';
      const navn = baseName(row.path);
      return side(reply, 200, ny ? 'Lagt i Drive' : 'Oppdatert i Drive', `«${navn}» ligger i Skjold Drive.`, { href: mappe, tekst: 'Åpne mappa i Drive' }, true);
    } catch (e) {
      const msg = e instanceof HttpError ? e.message : 'Noe gikk galt';
      if (!(e instanceof HttpError)) app.ctx.log.error(String((e as Error)?.stack ?? e));
      return side(reply, e instanceof HttpError ? e.status : 500, 'Kunne ikke legge i Drive', msg,
        tilbake && adresseTillatt(tilbake, alle) ? { href: tilbake, tekst: 'Tilbake til dokumentet' } : { href: '/', tekst: 'Åpne Drive' });
    }
  });

  // ---------- adressene (admin) ----------
  f.get('/api/admin/apper', async (req) => {
    requireAdmin(req);
    return appAdresser(app);
  });
  f.put('/api/admin/apper', async (req) => {
    requireAdmin(req);
    const b = (req.body ?? {}) as Q;
    const cur = db.getSetting<Partial<Record<SnarveiApp, string[] | null>>>(INNSTILLING) ?? {};
    for (const a of ['skriv', 'notat'] as const) {
      if (b[a] === undefined) continue;
      if (b[a] === null || b[a] === '') {
        cur[a] = null;
        continue;
      }
      const liste = adresseliste(b[a]);
      if (!liste.length) throw new HttpError(400, `Ugyldig adresse for ${SNARVEI_APPER[a].produkt}. Bruk f.eks. https://${a}.eksempel.no`);
      cur[a] = liste;
    }
    db.setSetting(INNSTILLING, cur);
    return appAdresser(app);
  });
}
