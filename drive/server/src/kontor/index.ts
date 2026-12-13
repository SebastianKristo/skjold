import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { App } from '../app.js';
import { eierAktiv, resolveTarget } from '../access.js';
import { safeEqual, shareAccess } from '../auth.js';
import { HttpError, baseUrl, requireAdmin, requireUser, str } from '../http.js';
import type { ShareRow } from '../routes/shares.js';
import { ROOT_ID, freeName, isHidden, joinPath, normPath, parentPath, type FileRow } from '../store.js';
import { MALER, type Slag } from './maler.js';
import { Nøkler, passordAvtrykk } from './nokkel.js';
import { KONTOR_TYPER, OppdagelseBuffer, handlingsUrl } from './oppdagelse.js';
import { INNSTILLING, kontorOppsett, sjekkAdresse, tømSkyBuffer, type KontorInnstilling } from './oppsett.js';
import { brukerModus, lenkeModus, minst, type Modus } from './tilgang.js';
import { LAST_OPP_TYPER, malFor, kontorStartRoutes } from './start.js';
import { Låser, wopiRoutes } from './wopi.js';
import { Lagring, lagringRoutes, MIDLERTIDIG_MAPPE } from './lagring.js';
import { markOpened } from '../routes/files.js';

/**
 * Skjold Kontor i Drive: Dokument, Regneark og Presentasjon redigeres i nettleseren av redigeringsmotoren
 * (Collabora Online, bygger på LibreOffice). Drive er WOPI-vert: motoren henter og lagrer filene her, og alle som
 * har tilgang til filen kan redigere samtidig.
 *
 *   GET  /api/kontor                 → {aktiv, typer, ny}            (er Kontor satt opp, og hvilke filtyper)
 *   POST /api/kontor/apne {id, modus?, tema?, start?}                 (adressen og skjemaet iframen poster)
 *   POST /api/kontor/ny {parent_id? | mappe?, slag, mal?, navn?, midlertidig?} → Entry   (fra en mal i galleriet,
 *        ellers tom; midlertidig: «Bare på denne enheten» i appene, se lagring.ts)
 *   GET/PUT /api/kontor/lagring/:id, DELETE /api/kontor/midlertidig/:id   («Lagre i Skjold Drive», se lagring.ts)
 *   Startvinduet (maler, nylige, last opp): se start.ts
 *   POST /api/kontor/lenke {id} → {url}                               (engangslenke for appen, 2 minutter)
 *   POST /api/public/:token/kontor {path?, navn?, tema?}              (delelenke: gjester uten konto)
 *   GET/PUT /api/admin/kontor                                         (adressen til motoren)
 *   /wopi/files/:id…                                                  (WOPI, se wopi.ts)
 */
export const KONTOR_SLAG: Slag[] = ['dokument', 'regneark', 'presentasjon'];
const START_MS = 2 * 60_000;

export const filtype = (navn: string) => (navn.lastIndexOf('.') > 0 ? navn.slice(navn.lastIndexOf('.') + 1).toLowerCase() : '');
export const erKontorFil = (navn: string) => (KONTOR_TYPER as readonly string[]).includes(filtype(navn));

/** Lenken til en delelenke som åpner redigeringen direkte (`?path=` for en fil i en delt mappe). */
export const kontorDeleLenke = (shareUrl: string, path?: string) =>
  path && path !== '/' ? `${shareUrl}/kontor?path=${encodeURIComponent(path)}` : `${shareUrl}/kontor`;

/**
 * Lenken i e-posten fra Skjold Post: for filer Kontor åpner (når Kontor er satt opp) går den rett til redigeringen.
 * Mottaker med konto: `/kontor/<id>`. Uten konto: delelenken + `/kontor`. Ellers lenken som den er.
 */
export async function kontorLenke(app: App, row: FileRow, lenke: string, opts: { bruker: boolean; driveBase: string }): Promise<string> {
  if (row.type !== 'file' || !erKontorFil(row.name) || !(await kontorOppsett(app.ctx))) return lenke;
  return opts.bruker ? `${opts.driveBase.replace(/\/+$/, '')}/kontor/${encodeURIComponent(row.id)}` : kontorDeleLenke(lenke);
}

export class Kontor {
  readonly nøkler: Nøkler;
  /** Engangsnøkler for appen (åpne redigeringen i en nettleser uten Drive-økt). */
  readonly start: Nøkler;
  readonly låser: Låser;
  readonly lagring: Lagring;
  readonly oppdagelse: OppdagelseBuffer;
  private brukt = new Map<string, number>();

  constructor(private app: App) {
    this.nøkler = new Nøkler(app.ctx.secret);
    this.start = new Nøkler(app.ctx.secret, 'skjold-kontor-start');
    this.låser = new Låser(app);
    this.lagring = new Lagring(app);
    this.oppdagelse = new OppdagelseBuffer(app.ctx);
  }

  levetid() {
    return (this.app.ctx.config.kontor?.nøkkelMinutter ?? 240) * 60_000;
  }

  /** Adressen til Drive i nettleseren (lenker tilbake til Drive). */
  driveBase(req: FastifyRequest) {
    return (this.app.ctx.config.publicUrl ?? this.app.cloud.publicUrl() ?? baseUrl(req)).replace(/\/+$/, '');
  }

  /**
   * Adressen motoren når Drive på (WOPISrc). Samme for alle brukere, så de havner i samme redigeringsøkt.
   * Rekkefølge (kontorOppsett): KONTOR_WOPI_URL, innstillingen i Drive, Drive sin interne adresse når Kontor svarer
   * internt (se intern.ts), og til slutt Drive-adressen nettleseren bruker.
   */
  async wopiBase(req: FastifyRequest) {
    const o = await kontorOppsett(this.app.ctx);
    return (o?.wopiUrl ?? this.driveBase(req)).replace(/\/+$/, '');
  }

  /** Nettleserens opprinnelse (PostMessageOrigin): Origin-hodet, ellers Drive-adressen. */
  opprinnelse(req: FastifyRequest) {
    const o = str(req.headers.origin);
    if (o && /^https?:\/\/[^/\s]+$/i.test(o)) return o;
    try {
      return new URL(this.driveBase(req)).origin;
    } catch {
      return this.driveBase(req);
    }
  }

  /** Bruk en engangsnøkkel (start=). Gir bruker-id og fil-id, eller kaster. */
  brukStart(token: string, id: string) {
    const n = this.start.les(token);
    if (!n || n.f !== id || !n.u) throw new HttpError(401, 'Lenken er utløpt. Åpne filen på nytt fra appen.');
    const nå = Date.now();
    for (const [k, e] of this.brukt) if (e < nå) this.brukt.delete(k);
    if (this.brukt.has(n.n)) throw new HttpError(401, 'Lenken er allerede brukt. Åpne filen på nytt fra appen.');
    this.brukt.set(n.n, n.e);
    return n;
  }

  /** Det iframen trenger: adressen den poster til, og feltene (tilgangsnøkkel, utseende). */
  async åpne(req: FastifyRequest, row: FileRow, maks: Modus, hvem: { u: string | null; s: string | null; g?: string; k?: string | null; h?: string; a?: 1 }, tema: unknown) {
    const o = await kontorOppsett(this.app.ctx);
    if (!o) throw new HttpError(404, 'Skjold Kontor er ikke satt opp på denne serveren');
    const ext = filtype(row.name);
    // Alle typene appene kan laste opp (også .txt for Skjold Dokument), så lenge motoren kan åpne dem (under).
    if (!LAST_OPP_TYPER.includes(ext)) throw new HttpError(415, 'Denne filtypen kan ikke åpnes i Skjold Kontor');
    const h = (await this.oppdagelse.hent(o)).get(ext);
    if (!h || (!h.edit && !h.view)) throw new HttpError(415, 'Skjold Kontor kan ikke åpne denne filtypen');
    let modus = maks;
    if (!h.edit) modus = 'se';
    const src = modus === 'se' ? h.view ?? h.edit! : h.edit!;
    const tok = this.nøkler.lag({ f: row.id, u: hvem.u, s: hvem.s, ...(hvem.g ? { g: hvem.g } : {}), ...(hvem.k ? { k: hvem.k } : {}), ...(hvem.h ? { h: hvem.h } : {}), ...(hvem.a ? { a: 1 as const } : {}), w: modus === 'se' ? 0 : 1, o: this.opprinnelse(req) }, this.levetid());
    const wopiSrc = `${await this.wopiBase(req)}/wopi/files/${encodeURIComponent(row.id)}`;
    const lys = tema === 'lys' || tema === 'light';
    return {
      id: row.id,
      navn: row.name,
      modus,
      action: handlingsUrl(src, o.url, wopiSrc),
      form: {
        access_token: tok.token,
        access_token_ttl: String(tok.ttl),
        // Båndet med faner (som i de nyeste kontorpakkene), Skjold-temaet og lys/mørk som i Drive.
        ui_defaults: `UIMode=tabbed;UITheme=${lys ? 'light' : 'dark'};TextRuler=false;TextSidebar=false;SpreadsheetSidebar=false;PresentationSidebar=true`,
        theme: 'skjold',
      },
      motor: new URL(o.url).origin,
    };
  }
}

export function kontorRoutes(f: FastifyInstance, app: App): Kontor {
  const { store, db, secret } = app.ctx;
  const kontor = new Kontor(app);
  wopiRoutes(f, app, kontor);
  kontorStartRoutes(f, app, kontor.lagring);
  lagringRoutes(f, app, kontor.lagring);
  if (app.ctx.config.background) {
    // Midlertidige filer som aldri ble lagret på enheten (se lagring.ts).
    const t = setInterval(() => void kontor.lagring.rydd().catch(() => 0), 6 * 3600_000);
    t.unref?.();
  }

  const typer = async () => {
    const o = await kontorOppsett(app.ctx);
    if (!o) return null;
    try {
      const d = await kontor.oppdagelse.hent(o);
      return { typer: KONTOR_TYPER.filter((t) => d.get(t)?.edit || d.get(t)?.view), feil: null as string | null };
    } catch (e) {
      // Standardadressen (kontor.<resten>) er bare en gjetning: svarer den ikke, er Kontor ikke satt opp.
      if (o.kilde === 'standard') return null;
      // Motoren svarer ikke akkurat nå: vis valgene likevel, så får brukeren feilen når filen åpnes.
      return { typer: [...KONTOR_TYPER], feil: e instanceof Error ? e.message : String(e) };
    }
  };

  f.get('/api/kontor', async (req) => {
    requireUser(req);
    const t = await typer();
    if (!t) return { aktiv: false, typer: [], ny: [] };
    // lagring: serveren har «Lagre i Skjold Drive» av/på og midlertidige filer (appene viser valgene bare da).
    return { aktiv: true, typer: t.typer, ny: KONTOR_SLAG.filter((s) => t.typer.includes(MALER[s].ext as never)), feil: t.feil, lagring: true };
  });

  f.post('/api/kontor/apne', async (req) => {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const id = str(b.id);
    if (!id) throw new HttpError(400, 'id mangler');
    let user = req.user;
    // Nøkkelen bindes til økten, så «Logg ut» og «Logg ut alle andre» også stopper redigeringen.
    let økt = req.user?.session_pub ?? null;
    let fraApp = false;
    if (!user && typeof b.start === 'string') {
      fraApp = true;
      const n = kontor.brukStart(b.start, id);
      user = db.get('SELECT * FROM users WHERE id = ? AND disabled = 0', n.u) ?? undefined;
      økt = n.k ?? null;
      if (økt && !db.get('SELECT 1 AS x FROM sessions WHERE pub_id = ?', økt)) throw new HttpError(401, 'Økten er logget ut. Logg inn i appen igjen.');
    }
    if (!user) throw new HttpError(401, 'Du må logge inn');
    const row = id === ROOT_ID ? undefined : store.byId(id);
    if (!row || row.trashed_at || row.type !== 'file') throw new HttpError(404, 'Filen finnes ikke');
    if (row.owner_id === user.id && store.laas?.mappeForRad(row)) {
      throw new HttpError(409, 'Filer i en låst mappe kan ikke åpnes i Skjold Kontor. Last den ned, eller flytt den ut av den låste mappa først.');
    }
    const m = brukerModus(store, user, row);
    if (!m) throw new HttpError(404, 'Finnes ikke');
    const ønsket: Modus = b.modus === 'se' ? 'se' : 'rediger';
    const svar = { ...(await kontor.åpne(req, row, minst(m, ønsket), { u: user.id, s: null, k: økt, ...(fraApp ? { a: 1 as const } : {}) }, b.tema)), rolle: m };
    markOpened(app, user.id, row.id); // «Sist åpnet av deg» i startvinduet
    return svar;
  });

  f.post('/api/kontor/lenke', async (req) => {
    const u = requireUser(req);
    const id = str((req.body as Record<string, unknown> | undefined)?.id);
    const row = id ? store.byId(id) : undefined;
    if (!row || row.trashed_at || row.type !== 'file' || !brukerModus(store, u, row)) throw new HttpError(404, 'Filen finnes ikke');
    if (!(await kontorOppsett(app.ctx))) throw new HttpError(404, 'Skjold Kontor er ikke satt opp på denne serveren');
    const t = kontor.start.lag({ f: row.id, u: u.id, s: null, w: 1, o: '', ...(u.session_pub ? { k: u.session_pub } : {}) }, START_MS);
    return { url: `${kontor.driveBase(req)}/kontor/${encodeURIComponent(row.id)}?start=${encodeURIComponent(t.token)}`, utloper: t.ttl };
  });

  f.post('/api/kontor/ny', async (req) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const slag = b.slag as Slag;
    if (!KONTOR_SLAG.includes(slag)) throw new HttpError(400, 'slag må være dokument, regneark eller presentasjon');
    const mal = malFor(slag, str(b.mal));
    const midlertidig = b.midlertidig === true;
    if (midlertidig) await store.ensureFolder(u.id, MIDLERTIDIG_MAPPE);
    const ønsket = (str(b.navn)?.trim() || mal.navn).replace(/\.(docx|xlsx|pptx|odt|ods|odp)$/i, '');
    // Mappa: parent_id (også delt med meg som redaktør), eller mappe = sti i eget tre (appene).
    const mål = midlertidig
      ? { ownerId: u.id, path: joinPath(MIDLERTIDIG_MAPPE, `${ønsket}.${mal.ext}`) }
      : typeof b.mappe === 'string'
      ? { ownerId: u.id, path: joinPath(normPath(b.mappe), `${ønsket}.${mal.ext}`) }
      : resolveTarget(store, u, { parent_id: str(b.parent_id) ?? ROOT_ID, name: `${ønsket}.${mal.ext}` });
    const mappe = parentPath(mål.path);
    if (mappe !== '/') {
      const m = store.byPath(mål.ownerId, mappe);
      if (!m || m.type !== 'folder') throw new HttpError(404, 'Mappa finnes ikke');
    }
    const navn = freeName(`${ønsket}.${mal.ext}`, (n) => Boolean(store.byPath(mål.ownerId, joinPath(mappe, n))));
    const data = mal.data;
    const tmp = store.tmpFile();
    await writeFile(tmp, data);
    const row = await store.commit(mål.ownerId, joinPath(mappe, navn), tmp, {
      size: data.length,
      etag: createHash('sha256').update(data).digest('hex'),
      ifNoneMatch: '*',
      device: 'Skjold Kontor',
    });
    if (midlertidig) kontor.lagring.merkMidlertidig(u.id, row.id);
    return store.entry(row, u.id);
  });

  // ---------- delelenker: gjester uten konto ----------
  // Deling på e-post (Skjold Post) går gjennom POST /api/shares/email (epost.ts), som bruker kontorLenke() under.
  // Er Kontor satt opp? (Delelenke-siden viser «Åpne i Skjold Kontor» bare da.) Lenken må finnes.
  f.get('/api/public/:token/kontor', async (req) => {
    const token = (req.params as { token: string }).token;
    const lenke = db.get<ShareRow>(`SELECT * FROM shares WHERE token = ? AND kind = 'link'`, token);
    if (!lenke || !eierAktiv(store, lenke.owner_id)) throw new HttpError(404, 'Lenken finnes ikke');
    app.gjester.krev(req, lenke);
    const t = await typer();
    return t ? { aktiv: true, typer: t.typer } : { aktiv: false, typer: [] };
  });

  f.post('/api/public/:token/kontor', async (req) => {
    const token = (req.params as { token: string }).token;
    const s = db.get<ShareRow>(`SELECT * FROM shares WHERE token = ? AND kind = 'link'`, token);
    const rot = s ? store.byId(s.file_id) : undefined;
    if (!s || !rot || rot.trashed_at || !eierAktiv(store, s.owner_id)) throw new HttpError(404, 'Lenken finnes ikke, eller delingen er stoppet');
    if (s.expires_at && s.expires_at < Date.now()) throw new HttpError(410, 'Lenken er utløpt');
    // Invitasjon på e-post: gjesten må ha økt, og navnet i samredigeringen er navnet gjesten skrev inn.
    const invitert = app.gjester.krev(req, s);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const access = str(b.access) ?? str(req.headers['x-share-access']);
    if (s.password_hash && !(access && safeEqual(access, shareAccess(secret, token, s.password_hash)))) {
      throw new HttpError(401, 'Lenken er beskyttet med passord', { needs_password: true });
    }
    let row = rot;
    const rel = normPath(b.path ?? '/');
    if (rel !== '/') {
      if (rot.type !== 'folder') throw new HttpError(404, 'Finnes ikke');
      const r = store.byPath(rot.owner_id, rot.path + rel);
      if (!r || isHidden(r.name)) throw new HttpError(404, 'Finnes ikke');
      row = r;
    }
    if (row.type !== 'file') throw new HttpError(400, 'Dette er en mappe');
    const gjest = invitert ? invitert.navn : (str(b.navn) ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40);
    if (invitert) app.gjester.logg(invitert.inv.id, 'kontor', req);
    const ønsket: Modus = b.modus === 'se' ? 'se' : 'rediger';
    return { ...(await kontor.åpne(req, row, minst(lenkeModus(s), ønsket), { u: null, s: s.id, g: gjest || undefined, h: passordAvtrykk(s.password_hash) || undefined }, b.tema)), rolle: lenkeModus(s) };
  });

  // ---------- administrasjon ----------
  const status = async () => {
    const m = app.ctx.config.kontor;
    const s = db.getSetting<KontorInnstilling>(INNSTILLING);
    const o = await kontorOppsett(app.ctx);
    let ok = false;
    let melding: string | null = null;
    if (o) {
      try {
        await kontor.oppdagelse.hent(o);
        ok = true;
      } catch (e) {
        melding = e instanceof Error ? e.message : String(e);
      }
    }
    return {
      url: o?.url ?? s?.url ?? null,
      intern_url: s?.intern_url ?? m?.internUrl ?? null,
      wopi_url: s?.wopi_url ?? m?.wopiUrl ?? null,
      kilde: o?.kilde ?? null,
      // Det Drive fant selv (vises i Administrasjon → Skjold Kontor). Feltene over er bare overstyringer.
      auto: { url: o && (o.kilde === 'skjold-cloud' || o.kilde === 'standard') ? o.url : null, intern_url: o?.auto?.intern ?? null, wopi_url: o?.auto?.wopi ?? null },
      miljo: Boolean(m?.url),
      ok,
      melding,
    };
  };

  f.get('/api/admin/kontor', async (req) => {
    requireAdmin(req);
    return status();
  });

  f.put('/api/admin/kontor', async (req) => {
    requireAdmin(req);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const ny: KontorInnstilling = {
      url: sjekkAdresse(b.url, 'Adressen'),
      intern_url: sjekkAdresse(b.intern_url, 'Den interne adressen'),
      wopi_url: sjekkAdresse(b.wopi_url, 'Adressen motoren når Drive på'),
    };
    if (!ny.url && !ny.intern_url && !ny.wopi_url) db.deleteSetting(INNSTILLING);
    else db.setSetting(INNSTILLING, ny);
    kontor.oppdagelse.tøm();
    tømSkyBuffer(app.ctx);
    return status();
  });

  return kontor;
}
