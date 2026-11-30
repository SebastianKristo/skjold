import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { App } from '../app.js';
import type { UserRow } from '../auth.js';
import { HttpError, requireAdmin, requireUser } from '../http.js';
import { resolveRow } from '../access.js';
import { checkName, joinPath, ROOT_ID, type FileRow } from '../store.js';
import { AdresseFeil, SmbFeil, gyldigNavn, lesAdresse, renSti, type SmbMål } from '../smb/klient.js';
import type { JobbVisning } from '../smb/import.js';

/*
 * Import fra nettverksdeling (SMB): Windows-deling, Unraid, TrueNAS eller en annen NAS.
 *
 * - `GET  /api/smb`                     er funksjonen på, og grensene
 * - `POST /api/smb/test`                test tilkoblingen
 * - `POST /api/smb/bla`                 innholdet i en mappe i delingen
 * - `POST /api/smb/import`              start en import (bakgrunnsjobb)
 * - `GET  /api/smb/jobber[/:id]`        fremdrift
 * - `DELETE /api/smb/jobber/:id`        avbryt (eller glem en ferdig jobb)
 * - `GET/POST /api/smb/delinger`, `PATCH/DELETE /api/smb/delinger/:id`, `POST /api/smb/delinger/:id/import`
 * - `GET/PUT /api/admin/smb`            hvem som får bruke funksjonen
 *
 * Tilkoblingen sendes i body: `{adresse, brukernavn?, passord?, domene?}`, eller `{deling_id}` for en lagret deling.
 * Private adresser (hjemmenettet) er lov; dette er et verktøy for hjemmet. Bare SMB (ingen andre protokoller).
 */

type Q = Record<string, unknown>;
const INNSTILLING = 'smb_tilgang';
type Tilgang = 'alle' | 'admin' | 'av';

interface DelingRad {
  id: string;
  user_id: string;
  navn: string;
  adresse: string;
  brukernavn: string;
  domene: string;
  passord: string | null;
  mal_id: string | null;
  utvalg: string;
  erstatt: number;
  sist_importert: number | null;
  sist_status: string | null;
  sist_melding: string | null;
  created_at: number;
  updated_at: number;
}

/** Passordene til lagrede delinger: AES-256-GCM med en nøkkel laget av SMB_NOKKEL, ellers serverens hemmelighet. */
export class SmbKrypto {
  private readonly key: Buffer;
  constructor(hemmelighet: string) {
    this.key = createHash('sha256').update(`skjold-smb-passord|${hemmelighet}`).digest();
  }
  krypter(s: string): string {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.key, iv);
    const data = Buffer.concat([c.update(s, 'utf8'), c.final()]);
    return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), data.toString('base64url')].join('.');
  }
  dekrypter(s: string): string | null {
    const [v, iv, tag, data] = s.split('.');
    if (v !== 'v1' || !iv || !tag || !data) return null;
    try {
      const d = createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'base64url'));
      d.setAuthTag(Buffer.from(tag, 'base64url'));
      return Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8');
    } catch {
      return null;
    }
  }
}

/** Brukernavn, passord og domene: korte, og uten linjeskift (de skrives i authfilen til smbclient). */
function felt(v: unknown, navn: string, maks = 256): string {
  if (v === undefined || v === null) return '';
  if (typeof v !== 'string' || v.length > maks || /[\r\n\0]/.test(v)) throw new HttpError(400, `Ugyldig ${navn}`);
  return v;
}

export function smbRoutes(f: FastifyInstance, app: App) {
  const { db, store, config } = app.ctx;
  const krypto = new SmbKrypto(config.smb.nøkkel ?? app.ctx.secret);
  const jobber = app.smb;

  const tilgang = (): Tilgang => db.getSetting<Tilgang>(INNSTILLING) ?? config.smb.tilgang;
  const sjekkTilgang = (req: FastifyRequest): UserRow => {
    const u = requireUser(req);
    const t = tilgang();
    if (t === 'av') throw new HttpError(403, 'Import fra nettverksdeling er slått av på denne serveren');
    if (t === 'admin' && u.role !== 'admin') throw new HttpError(403, 'Bare administratorer kan importere fra nettverksdeling på denne serveren');
    return u;
  };

  const mine = (u: UserRow, id: string): DelingRad => {
    const r = db.get<DelingRad>('SELECT * FROM smb_delinger WHERE id = ? AND user_id = ?', id, u.id);
    if (!r) throw new HttpError(404, 'Den lagrede delingen finnes ikke');
    return r;
  };

  const adresse = (v: unknown) => {
    try {
      return lesAdresse(v);
    } catch (e) {
      if (e instanceof AdresseFeil) throw new HttpError(400, e.message);
      throw e;
    }
  };
  const sti = (v: unknown) => {
    try {
      return renSti(v);
    } catch (e) {
      if (e instanceof AdresseFeil) throw new HttpError(400, e.message);
      throw e;
    }
  };

  /** Tilkoblingen fra body (eller fra en lagret deling). */
  const kobling = (u: UserRow, b: Q): { mål: SmbMål; rot: string; visning: string; deling: string; rad?: DelingRad } => {
    if (typeof b.deling_id === 'string' && b.deling_id) {
      const rad = mine(u, b.deling_id);
      const a = adresse(rad.adresse);
      const passord = rad.passord ? krypto.dekrypter(rad.passord) : '';
      if (passord === null) throw new HttpError(409, 'Passordet til delingen kan ikke leses lenger (nøkkelen er endret). Skriv det inn på nytt.');
      return { mål: { vert: a.vert, port: a.port, deling: a.deling, brukernavn: rad.brukernavn, passord, domene: rad.domene }, rot: a.rot, visning: a.visning, deling: a.deling, rad };
    }
    const a = adresse(b.adresse);
    return {
      mål: { vert: a.vert, port: a.port, deling: a.deling, brukernavn: felt(b.brukernavn, 'brukernavn').trim(), passord: felt(b.passord, 'passord'), domene: felt(b.domene, 'domene').trim() },
      rot: a.rot, visning: a.visning, deling: a.deling,
    };
  };

  const smbFeil = (e: unknown): never => {
    if (e instanceof SmbFeil) throw new HttpError(e.kode === 'MANGLER' ? 501 : 502, e.message, { kode: e.kode ?? null });
    throw e;
  };

  const klar = async () => {
    if (!(await jobber.klient.tilgjengelig())) throw new HttpError(501, 'smbclient er ikke installert på serveren. Oppdater Skjold Drive til et nyere bilde.');
  };

  const visDeling = (r: DelingRad) => {
    const mål = r.mal_id ? (r.mal_id === ROOT_ID ? { id: ROOT_ID, path: '/' } : (() => {
      const row = store.byId(r.mal_id!);
      return row && !row.trashed_at ? { id: row.id, path: row.path } : null;
    })()) : null;
    let utvalg: string[] = ['/'];
    try {
      utvalg = JSON.parse(r.utvalg);
    } catch {
      /* standard */
    }
    return {
      id: r.id, navn: r.navn, adresse: r.adresse, brukernavn: r.brukernavn, domene: r.domene, har_passord: Boolean(r.passord),
      mål, utvalg, erstatt: Boolean(r.erstatt), sist_importert: r.sist_importert, sist_status: r.sist_status, sist_melding: r.sist_melding,
      created_at: r.created_at, updated_at: r.updated_at,
    };
  };

  const utvalgFra = (v: unknown): string[] => {
    if (v === undefined || v === null) return ['/'];
    if (!Array.isArray(v) || v.length > 1000) throw new HttpError(400, 'utvalg må være en liste med stier');
    const liste = v.map((s) => sti(s));
    return liste.length ? liste : ['/'];
  };

  /** Mappa i Drive: `mal_id` (en mappe jeg eier eller kan redigere), ellers en ny mappe i Min Drive med delingens navn. */
  const målMappe = async (u: UserRow, malId: unknown, navn: unknown, deling: string): Promise<FileRow> => {
    if (typeof malId === 'string' && malId) {
      const row = resolveRow(store, u, { id: malId }, 'editor');
      if (row.type !== 'folder') throw new HttpError(400, 'Målet må være en mappe');
      return row;
    }
    let mappenavn: string;
    try {
      mappenavn = checkName(typeof navn === 'string' && navn.trim() ? navn.trim() : deling);
    } catch {
      mappenavn = 'Import fra nettverksdeling';
    }
    return store.lock(u.id, async () => {
      let kandidat = mappenavn;
      for (let n = 2; store.byPath(u.id, `/${kandidat}`)?.type === 'file'; n++) kandidat = `${mappenavn} (${n})`;
      const id = await store.ensureFolder(u.id, joinPath('/', kandidat));
      return store.byId(id!)!;
    });
  };

  const startImport = async (u: UserRow, b: Q, k: ReturnType<typeof kobling>, lagre?: (mål: FileRow) => string | null) => {
    await klar();
    const utvalg = utvalgFra(b.utvalg);
    const målRad = await målMappe(u, b.mal_id, b.mappe_navn, k.deling);
    const erstatt = b.erstatt === true;
    const delingId = lagre ? lagre(målRad) : (k.rad?.id ?? null);
    let jobb: JobbVisning;
    try {
      jobb = jobber.start({
      bruker: u.id, mål: k.mål, rot: k.rot, adresse: k.visning, utvalg, målRad, erstatt, deling_id: delingId,
      ferdig: (j: JobbVisning) => {
        if (!j.deling_id) return;
        db.run('UPDATE smb_delinger SET sist_importert = ?, sist_status = ?, sist_melding = ? WHERE id = ?', j.ferdig_at, j.status, j.melding, j.deling_id);
      },
      });
    } catch (e) {
      // Kunne ikke starte (en annen import går): ikke lagre delingen heller.
      if (lagre && delingId) db.run('DELETE FROM smb_delinger WHERE id = ?', delingId);
      throw e;
    }
    return jobb;
  };

  const nyDeling = (u: UserRow, b: Q, o: { malId?: string | null; utvalg?: string[]; erstatt?: boolean } = {}): string => {
    const a = adresse(b.adresse);
    const navn = (typeof b.navn === 'string' && b.navn.trim() ? b.navn.trim() : a.deling).slice(0, 120);
    const passord = felt(b.passord, 'passord');
    const id = randomUUID();
    const nå = Date.now();
    db.run(
      `INSERT INTO smb_delinger (id, user_id, navn, adresse, brukernavn, domene, passord, mal_id, utvalg, erstatt, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, u.id, navn, a.visning, felt(b.brukernavn, 'brukernavn').trim(), felt(b.domene, 'domene').trim(), passord ? krypto.krypter(passord) : null,
      o.malId ?? null, JSON.stringify(o.utvalg ?? ['/']), o.erstatt ? 1 : 0, nå, nå,
    );
    return id;
  };

  // ---------- status ----------
  f.get('/api/smb', async (req) => {
    const u = requireUser(req);
    const t = tilgang();
    return {
      tilgjengelig: await jobber.klient.tilgjengelig(),
      tillatt: t === 'alle' || (t === 'admin' && u.role === 'admin'),
      tilgang: t,
      grenser: { maks_filer: jobber.grenser.maksFiler, maks_byte: jobber.grenser.maksByte },
    };
  });

  // ---------- tilkobling og bla ----------
  f.post('/api/smb/test', async (req) => {
    const u = sjekkTilgang(req);
    await klar();
    const k = kobling(u, (req.body ?? {}) as Q);
    const innhold = await jobber.klient.liste(k.mål, k.rot).catch(smbFeil);
    return { ok: true, adresse: k.visning, deling: k.deling, antall: innhold.length };
  });

  f.post('/api/smb/bla', async (req) => {
    const u = sjekkTilgang(req);
    await klar();
    const b = (req.body ?? {}) as Q;
    const k = kobling(u, b);
    const rel = sti(b.sti);
    const full = rel === '/' ? k.rot : k.rot === '/' ? rel : k.rot + rel;
    const innhold = await jobber.klient.liste(k.mål, full).catch(smbFeil);
    const MAKS = 5000;
    const synlige = innhold.filter((e) => gyldigNavn(e.navn));
    synlige.sort((a, b) => (a.type === b.type ? a.navn.localeCompare(b.navn, 'nb', { numeric: true }) : a.type === 'folder' ? -1 : 1));
    return {
      adresse: k.visning,
      deling: k.deling,
      sti: rel,
      oppføringer: synlige.slice(0, MAKS).map((e) => ({ navn: e.navn, sti: rel === '/' ? `/${e.navn}` : `${rel}/${e.navn}`, type: e.type, size: e.size, mtime: e.mtime })),
      avkortet: synlige.length > MAKS,
    };
  });

  // ---------- import ----------
  f.post('/api/smb/import', async (req, reply) => {
    const u = sjekkTilgang(req);
    const b = (req.body ?? {}) as Q;
    const k = kobling(u, b);
    const lagre = b.lagre && typeof b.lagre === 'object' && !k.rad ? (b.lagre as Q) : null;
    const jobb = await startImport(u, b, k, lagre ? (mål) => nyDeling(u, { ...b, navn: lagre.navn }, { malId: mål.id, utvalg: utvalgFra(b.utvalg), erstatt: b.erstatt === true }) : undefined);
    const deling = jobb.deling_id ? visDeling(mine(u, jobb.deling_id)) : null;
    return reply.code(202).send({ jobb, deling });
  });

  f.get('/api/smb/jobber', async (req) => {
    const u = requireUser(req);
    return { jobber: jobber.liste(u.id) };
  });
  f.get('/api/smb/jobber/:id', async (req) => {
    const u = requireUser(req);
    return jobber.vis(jobber.hent(u.id, (req.params as { id: string }).id));
  });
  f.delete('/api/smb/jobber/:id', async (req) => {
    const u = requireUser(req);
    return jobber.avbryt(u.id, (req.params as { id: string }).id);
  });

  // ---------- lagrede delinger ----------
  f.get('/api/smb/delinger', async (req) => {
    const u = requireUser(req);
    return { delinger: db.all<DelingRad>('SELECT * FROM smb_delinger WHERE user_id = ? ORDER BY navn COLLATE NOCASE', u.id).map(visDeling) };
  });

  f.post('/api/smb/delinger', async (req) => {
    const u = sjekkTilgang(req);
    const b = (req.body ?? {}) as Q;
    if (db.get<{ n: number }>('SELECT count(*) AS n FROM smb_delinger WHERE user_id = ?', u.id)!.n >= 50) throw new HttpError(400, 'Du kan ha høyst 50 lagrede delinger');
    let malId: string | null = null;
    if (typeof b.mal_id === 'string' && b.mal_id) {
      const row = resolveRow(store, u, { id: b.mal_id }, 'editor');
      if (row.type !== 'folder') throw new HttpError(400, 'Målet må være en mappe');
      malId = row.id;
    }
    const id = nyDeling(u, b, { malId, utvalg: utvalgFra(b.utvalg), erstatt: b.erstatt === true });
    return visDeling(mine(u, id));
  });

  f.patch('/api/smb/delinger/:id', async (req) => {
    const u = sjekkTilgang(req);
    const r = mine(u, (req.params as { id: string }).id);
    const b = (req.body ?? {}) as Q;
    const sett: string[] = [];
    const verdier: (string | number | null)[] = [];
    const s = (k: string, v: string | number | null) => {
      sett.push(`${k} = ?`);
      verdier.push(v);
    };
    if (b.navn !== undefined) {
      const n = felt(b.navn, 'navn', 120).trim();
      if (!n) throw new HttpError(400, 'Navnet kan ikke være tomt');
      s('navn', n);
    }
    if (b.adresse !== undefined) s('adresse', adresse(b.adresse).visning);
    if (b.brukernavn !== undefined) s('brukernavn', felt(b.brukernavn, 'brukernavn').trim());
    if (b.domene !== undefined) s('domene', felt(b.domene, 'domene').trim());
    // Passord: utelatt = behold, '' eller null = fjern, ellers nytt.
    if (b.passord !== undefined) {
      const p = felt(b.passord, 'passord');
      s('passord', p ? krypto.krypter(p) : null);
    }
    if (b.utvalg !== undefined) s('utvalg', JSON.stringify(utvalgFra(b.utvalg)));
    if (b.erstatt !== undefined) s('erstatt', b.erstatt === true ? 1 : 0);
    if (b.mal_id !== undefined) {
      if (b.mal_id === null || b.mal_id === '') s('mal_id', null);
      else {
        const row = resolveRow(store, u, { id: b.mal_id }, 'editor');
        if (row.type !== 'folder') throw new HttpError(400, 'Målet må være en mappe');
        s('mal_id', row.id);
      }
    }
    if (sett.length) {
      s('updated_at', Date.now());
      db.run(`UPDATE smb_delinger SET ${sett.join(', ')} WHERE id = ?`, ...verdier, r.id);
    }
    return visDeling(mine(u, r.id));
  });

  f.delete('/api/smb/delinger/:id', async (req) => {
    const u = requireUser(req);
    const r = mine(u, (req.params as { id: string }).id);
    db.run('DELETE FROM smb_delinger WHERE id = ?', r.id);
    return { ok: true };
  });

  /** Importer en lagret deling på nytt: samme utvalg og mål. Bare nye og endrede filer hentes. */
  f.post('/api/smb/delinger/:id/import', async (req, reply) => {
    const u = sjekkTilgang(req);
    const r = mine(u, (req.params as { id: string }).id);
    const b = (req.body ?? {}) as Q;
    const k = kobling(u, { deling_id: r.id });
    const v = visDeling(r);
    // Er mappa borte, lages en ny med delingens navn, og den lagrede delingen peker dit.
    const jobb = await startImport(u, {
      utvalg: b.utvalg ?? v.utvalg,
      mal_id: v.mål?.id,
      erstatt: b.erstatt === undefined ? v.erstatt : b.erstatt,
    }, k);
    if (jobb.mål.id !== r.mal_id) db.run('UPDATE smb_delinger SET mal_id = ? WHERE id = ?', jobb.mål.id, r.id);
    return reply.code(202).send({ jobb, deling: visDeling(mine(u, r.id)) });
  });

  // ---------- administrasjon ----------
  f.get('/api/admin/smb', async (req) => {
    requireAdmin(req);
    return { tilgang: tilgang(), fra: db.getSetting(INNSTILLING) ? 'innstilling' : 'miljo', tilgjengelig: await jobber.klient.tilgjengelig() };
  });
  f.put('/api/admin/smb', async (req) => {
    requireAdmin(req);
    const t = ((req.body ?? {}) as Q).tilgang;
    if (t === null || t === '') db.deleteSetting(INNSTILLING);
    else if (t === 'alle' || t === 'admin' || t === 'av') db.setSetting(INNSTILLING, t);
    else throw new HttpError(400, 'tilgang må være alle, admin eller av');
    return { tilgang: tilgang(), fra: db.getSetting(INNSTILLING) ? 'innstilling' : 'miljo', tilgjengelig: await jobber.klient.tilgjengelig() };
  });
}
