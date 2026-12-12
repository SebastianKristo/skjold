import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Readable } from 'node:stream';
import type { App } from '../app.js';
import { need } from '../access.js';
import { HttpError, sendFile, str } from '../http.js';
import { rawBody } from '../routes/files.js';
import { checkName, freeName, joinPath, parentPath, receive, type FileRow } from '../store.js';
import type { Kontor } from './index.js';
import { sjekkTilgang, type Tilgang } from './tilgang.js';
import { automatiskLagring } from './lagring.js';

/**
 * WOPI-verten: motoren (Skjold Kontor) henter og lagrer filene i Drive her.
 *   GET  /wopi/files/:id              CheckFileInfo
 *   GET  /wopi/files/:id/contents     GetFile
 *   POST /wopi/files/:id/contents     PutFile (X-WOPI-Override: PUT)
 *   POST /wopi/files/:id              LOCK, GET_LOCK, REFRESH_LOCK, UNLOCK, PUT_RELATIVE, RENAME_FILE
 * Alle kall har ?access_token=. Tilgangen sjekkes på nytt ved hvert kall (se tilgang.ts).
 */

/** En lås varer i 30 minutter (WOPI). Motoren fornyer hvert kvarter. */
export const LÅS_MS = 30 * 60_000;

export interface Lås {
  lock: string;
  expires_at: number;
}

/** Låsene ligger i databasen, så de overlever en omstart. Egen tabell som lages her (ingen migrering i db.ts). */
export class Låser {
  constructor(private app: App) {
    app.ctx.db.raw.exec('CREATE TABLE IF NOT EXISTS kontor_locks (file_id TEXT PRIMARY KEY, lock TEXT NOT NULL, expires_at INTEGER NOT NULL)');
  }
  hent(fileId: string, nå = Date.now()): Lås | null {
    const l = this.app.ctx.db.get<Lås>('SELECT lock, expires_at FROM kontor_locks WHERE file_id = ?', fileId);
    if (!l) return null;
    if (l.expires_at <= nå) {
      this.app.ctx.db.run('DELETE FROM kontor_locks WHERE file_id = ?', fileId);
      return null;
    }
    return l;
  }
  sett(fileId: string, lock: string, nå = Date.now()) {
    this.app.ctx.db.run(
      'INSERT INTO kontor_locks (file_id, lock, expires_at) VALUES (?, ?, ?) ON CONFLICT (file_id) DO UPDATE SET lock = excluded.lock, expires_at = excluded.expires_at',
      fileId, lock, nå + LÅS_MS,
    );
  }
  fjern(fileId: string) {
    this.app.ctx.db.run('DELETE FROM kontor_locks WHERE file_id = ?', fileId);
  }
}

/**
 * Filnavn i WOPI-hoder er UTF-7 etter standarden. Noen motorer sender UTF-8; da kommer bytene hit som latin1.
 */
export function fraWopiNavn(s: string): string {
  if (/[^\x00-\x7f]/.test(s)) return Buffer.from(s, 'latin1').toString('utf8');
  return s.replace(/\+([A-Za-z0-9+/]*)-?/g, (_m, b: string) => {
    if (!b) return '+';
    const buf = Buffer.from(b, 'base64');
    let ut = '';
    for (let i = 0; i + 1 < buf.length; i += 2) ut += String.fromCharCode(buf.readUInt16BE(i));
    return ut;
  });
}

/** Navn i svar-hoder: HTTP-hoder tåler bare ASCII, så resten kodes som UTF-7. */
export function tilWopiNavn(s: string): string {
  return s.replace(/\+/g, '+-').replace(/[^\x20-\x7e]+/g, (m) => {
    const buf = Buffer.alloc(m.length * 2);
    for (let i = 0; i < m.length; i++) buf.writeUInt16BE(m.charCodeAt(i), i * 2);
    return `+${buf.toString('base64').replace(/=+$/, '')}-`;
  });
}

const iso = (ms: number) => new Date(ms).toISOString();

export function wopiRoutes(f: FastifyInstance, app: App, kontor: Kontor) {
  const { store, db } = app.ctx;

  const tilgang = (req: FastifyRequest): Tilgang => {
    const id = (req.params as { id: string }).id;
    return sjekkTilgang(store, kontor.nøkler.les((req.query as Record<string, unknown>).access_token), id);
  };

  const konflikt = (reply: FastifyReply, lås: string, grunn: string) =>
    reply.code(409).header('x-wopi-lock', lås).header('x-wopi-lockfailurereason', grunn).send();

  // Egen kontekst med rå body: PutFile og PutRelativeFile sender filen som den er.
  void f.register(async (s) => {
    rawBody(s);
    s.addHook('onSend', async (_req, reply, payload) => {
      reply.header('cache-control', 'no-store');
      return payload;
    });

    // ---------- CheckFileInfo ----------
    s.get('/wopi/files/:id', async (req) => {
      const t = tilgang(req);
      const n = kontor.nøkler.les((req.query as Record<string, unknown>).access_token)!;
      const r = t.row;
      const skriv = t.modus !== 'se';
      const kanNy = t.modus === 'rediger' && kanSkriveIMappa(t);
      const avatar = t.user?.avatar_url && /^https?:\/\//.test(t.user.avatar_url) ? t.user.avatar_url : undefined;
      return {
        BaseFileName: r.name,
        OwnerId: r.owner_id,
        Size: r.size,
        UserId: t.brukerId,
        UserFriendlyName: t.navn,
        Version: r.etag,
        LastModifiedTime: iso(r.mtime),
        UserCanWrite: skriv,
        ReadOnly: !skriv,
        UserCanOnlyComment: t.modus === 'kommentar',
        UserCanNotWriteRelative: !kanNy,
        UserCanRename: t.modus === 'rediger' && Boolean(t.user),
        SupportsRename: true,
        SupportsLocks: true,
        SupportsGetLock: true,
        SupportsExtendedLockLength: true,
        SupportsUpdate: true,
        IsOwner: t.eier,
        IsAnonymousUser: !t.user,
        IsAdminUser: false,
        // «Del» i motoren sender UI_Share til Drive, som åpner sin egen del-dialog (bare eieren kan dele).
        EnableShare: t.eier,
        PostMessageOrigin: n.o,
        EnableInsertRemoteImage: false,
        UserExtraInfo: avatar ? { avatar } : {},
      };
    });

    // ---------- GetFile ----------
    s.get('/wopi/files/:id/contents', async (req, reply) => {
      const t = tilgang(req);
      reply.header('x-wopi-itemversion', t.row.etag);
      return sendFile(req, reply, store.abs(t.row.owner_id, t.row.path), t.row.mime ?? 'application/octet-stream', { etag: t.row.etag, mtime: t.row.mtime });
    });

    // ---------- PutFile ----------
    s.post('/wopi/files/:id/contents', async (req, reply) => {
      const override = str(req.headers['x-wopi-override'])?.toUpperCase();
      if (override && override !== 'PUT') throw new HttpError(400, 'Ukjent X-WOPI-Override');
      const t = tilgang(req);
      if (t.modus === 'se') throw new HttpError(403, 'Du kan bare se denne filen');
      const r = t.row;
      const ønsket = str(req.headers['x-wopi-lock']) ?? '';
      const lås = kontor.låser.hent(r.id);
      // Låst av en annen: konflikt. Ikke låst, men klienten trodde den hadde låsen: låsen er tapt, og noen kan ha
      // endret filen i mellomtiden. Uten lås-hode (motor uten låsing) godtas lagringen, med tidssjekken under.
      if (lås && lås.lock !== ønsket) return konflikt(reply, lås.lock, 'Filen er låst av en annen økt');
      if (!lås && ønsket && r.size > 0) return konflikt(reply, '', 'Filen er ikke låst');
      // Collabora: X-COOL-WOPI-Timestamp er LastModifiedTime motoren kjenner. Er filen endret siden, svar 1010
      // (motoren spør da brukeren om å overskrive eller laste inn på nytt).
      const ts = str(req.headers['x-cool-wopi-timestamp']) ?? str(req.headers['x-lool-wopi-timestamp']);
      if (ts && Date.parse(ts) !== r.mtime) {
        return reply.code(409).send({ COOLStatusCode: 1010, LOOLStatusCode: 1010 });
      }
      // «Lagre i Skjold Drive» er av (Kontor-appene): motorens egne lagringer legges ikke i Drive. Svaret er det samme
      // som for en vellykket lagring uten endring, så motoren ikke viser feil. Bare «Lagre» fra appen skriver filen.
      const n = kontor.nøkler.les((req.query as Record<string, unknown>).access_token);
      if (n?.a && n.u && automatiskLagring(req.headers) && !kontor.lagring.autolagre(n.u, r.id)) {
        (req.body as Readable | undefined)?.resume?.();
        reply.header('x-wopi-itemversion', r.etag);
        return { LastModifiedTime: iso(r.mtime) };
      }
      const row = await lagre(req, r, r.path, r.etag);
      if (!row) return reply.code(409).send({ COOLStatusCode: 1010, LOOLStatusCode: 1010 });
      reply.header('x-wopi-itemversion', row.etag);
      return { LastModifiedTime: iso(row.mtime) };
    });

    // ---------- lås, ny fil og nytt navn ----------
    s.post('/wopi/files/:id', async (req, reply) => {
      const override = str(req.headers['x-wopi-override'])?.toUpperCase() ?? '';
      const t = tilgang(req);
      const r = t.row;
      const ønsket = str(req.headers['x-wopi-lock']) ?? '';
      const gammel = str(req.headers['x-wopi-oldlock']);
      const lås = kontor.låser.hent(r.id);
      reply.header('x-wopi-itemversion', r.etag);
      switch (override) {
        case 'GET_LOCK':
          return reply.code(200).header('x-wopi-lock', lås?.lock ?? '').send();
        case 'LOCK': {
          if (t.modus === 'se') throw new HttpError(403, 'Du kan bare se denne filen');
          if (!ønsket || ønsket.length > 1024) throw new HttpError(400, 'Mangler X-WOPI-Lock');
          if (gammel !== undefined) {
            // UnlockAndRelock
            if (!lås || lås.lock !== gammel) return konflikt(reply, lås?.lock ?? '', 'Låsen stemmer ikke');
            kontor.låser.sett(r.id, ønsket);
            return reply.code(200).send();
          }
          if (lås && lås.lock !== ønsket) return konflikt(reply, lås.lock, 'Filen er låst av en annen økt');
          kontor.låser.sett(r.id, ønsket);
          return reply.code(200).send();
        }
        case 'REFRESH_LOCK': {
          if (t.modus === 'se') throw new HttpError(403, 'Du kan bare se denne filen');
          if (!lås || lås.lock !== ønsket) return konflikt(reply, lås?.lock ?? '', 'Låsen stemmer ikke');
          kontor.låser.sett(r.id, ønsket);
          return reply.code(200).send();
        }
        case 'UNLOCK': {
          if (t.modus === 'se') throw new HttpError(403, 'Du kan bare se denne filen');
          if (!lås || lås.lock !== ønsket) return konflikt(reply, lås?.lock ?? '', 'Låsen stemmer ikke');
          kontor.låser.fjern(r.id);
          return reply.code(200).send();
        }
        case 'PUT_RELATIVE':
          return putRelative(req, reply, t);
        case 'RENAME_FILE': {
          if (t.modus !== 'rediger' || !t.user) throw new HttpError(403, 'Du kan ikke gi filen nytt navn');
          if (lås && lås.lock !== ønsket) return konflikt(reply, lås.lock, 'Filen er låst av en annen økt');
          const ønsketNavn = fraWopiNavn(str(req.headers['x-wopi-requestedname']) ?? '').trim();
          const ext = r.name.lastIndexOf('.') > 0 ? r.name.slice(r.name.lastIndexOf('.')) : '';
          let navn: string;
          try {
            navn = checkName(`${ønsketNavn}${ext}`);
            if (!ønsketNavn) throw new Error();
          } catch {
            return reply.code(400).header('x-wopi-invalidfilenameerror', 'Ugyldig navn').send();
          }
          const til = joinPath(parentPath(r.path), navn);
          if (til !== r.path && store.byPath(r.owner_id, til)) {
            return reply.code(400).header('x-wopi-invalidfilenameerror', 'Navnet er i bruk').send();
          }
          const ny = til === r.path ? r : await store.move(r.owner_id, r, til);
          return { Name: ny.name.slice(0, ny.name.length - ext.length) };
        }
        default:
          return reply.code(501).send({ error: `Ikke støttet: ${override || 'mangler X-WOPI-Override'}` });
      }
    });
  });

  /** Kan brukeren lage nye filer i mappa filen ligger i? (Lagre som / PutRelativeFile.) */
  function kanSkriveIMappa(t: Tilgang): boolean {
    if (!t.user) return false;
    if (t.eier) return true;
    const mappe = t.row.parent_id ? store.byId(t.row.parent_id) : undefined;
    if (!mappe) return false;
    try {
      need(store, t.user, mappe, 'editor');
      return true;
    } catch {
      return false;
    }
  }

  /** Motta body og legg den på plass. Gir null hvis filen ble endret av noen andre underveis (etag). */
  async function lagre(req: FastifyRequest, r: FileRow | null, path: string, ifMatch: string | undefined, ownerId = r?.owner_id): Promise<FileRow | null> {
    const eier = ownerId!;
    const quota = db.get<{ quota_bytes: number | null }>('SELECT quota_bytes FROM users WHERE id = ?', eier)?.quota_bytes;
    let max = Infinity;
    if (quota != null) {
      const brukt = db.get<{ n: number }>(`SELECT COALESCE(sum(size), 0) AS n FROM files WHERE owner_id = ? AND type = 'file'`, eier)!.n;
      max = Math.max(0, quota - brukt + (r?.size ?? 0));
    }
    const got = await receive(store, req.body as Readable, max);
    try {
      return await store.commit(eier, path, got.tmp, { size: got.size, etag: got.etag, ifMatch, ifNoneMatch: ifMatch ? undefined : '*', device: 'Skjold Kontor' });
    } catch (e) {
      if (e instanceof HttpError && e.status === 412 && ifMatch) return null;
      throw e;
    }
  }

  async function putRelative(req: FastifyRequest, reply: FastifyReply, t: Tilgang) {
    if (t.modus !== 'rediger' || !kanSkriveIMappa(t)) return reply.code(501).send({ error: 'Du kan ikke lage nye filer her' });
    const r = t.row;
    const foreslått = str(req.headers['x-wopi-suggestedtarget']);
    const relativ = str(req.headers['x-wopi-relativetarget']);
    if ((foreslått === undefined) === (relativ === undefined)) throw new HttpError(400, 'Send enten X-WOPI-SuggestedTarget eller X-WOPI-RelativeTarget');
    const mappe = parentPath(r.path);
    const finnes = (n: string) => Boolean(store.byPath(r.owner_id, joinPath(mappe, n)));
    let navn: string;
    if (foreslått !== undefined) {
      const v = fraWopiNavn(foreslått).trim();
      const stamme = r.name.lastIndexOf('.') > 0 ? r.name.slice(0, r.name.lastIndexOf('.')) : r.name;
      // «.pdf» betyr samme navn med ny filtype.
      navn = v.startsWith('.') ? `${stamme}${v}` : v;
      try {
        navn = checkName(navn);
      } catch {
        throw new HttpError(400, 'Ugyldig filnavn');
      }
      navn = freeName(navn, finnes);
    } else {
      try {
        navn = checkName(fraWopiNavn(relativ!).trim());
      } catch {
        throw new HttpError(400, 'Ugyldig filnavn');
      }
      const overskriv = str(req.headers['x-wopi-overwriterelativetarget'])?.toLowerCase() === 'true';
      const der = store.byPath(r.owner_id, joinPath(mappe, navn));
      if (der && (!overskriv || kontor.låser.hent(der.id))) {
        return reply
          .code(409)
          .header('x-wopi-validrelativetarget', tilWopiNavn(freeName(navn, finnes)))
          .header('x-wopi-lock', (der && kontor.låser.hent(der.id)?.lock) ?? '')
          .send();
      }
    }
    const der = store.byPath(r.owner_id, joinPath(mappe, navn));
    const ny = await lagre(req, der ?? null, joinPath(mappe, navn), der?.etag, r.owner_id);
    if (!ny) return reply.code(409).header('x-wopi-validrelativetarget', tilWopiNavn(freeName(navn, finnes))).send();
    const n = kontor.nøkler.les((req.query as Record<string, unknown>).access_token)!;
    const tok = kontor.nøkler.lag({ f: ny.id, u: n.u, s: null, w: 1, o: n.o, ...(n.k ? { k: n.k } : {}) }, kontor.levetid());
    const src = `${await kontor.wopiBase(req)}/wopi/files/${encodeURIComponent(ny.id)}`;
    return {
      Name: ny.name,
      Url: `${src}?access_token=${encodeURIComponent(tok.token)}`,
      HostEditUrl: `${kontor.driveBase(req)}/kontor/${encodeURIComponent(ny.id)}`,
      HostViewUrl: `${kontor.driveBase(req)}/kontor/${encodeURIComponent(ny.id)}?se=1`,
    };
  }
}

