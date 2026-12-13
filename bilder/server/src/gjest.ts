import { createHash, randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { App } from './app.js';
import { one } from './db.js';
import { getSetting } from './context.js';
import { IN_LIBRARY, LIST_COLUMNS, NOT_LIVE_PART, serializeAsset } from './assets.js';
import { validEmail } from './auth.js';
import type { CloudSetting } from './cloud.js';
import { HttpError, baseUrl, isUuid, parseCookies, requireUser, sendFile } from './http.js';
import { mimeFor } from './media/images.js';
import { LOCAL, mottaOpplasting } from './routes/assets.js';
import {
  Teller, gyldigeDager, invitasjonMal, lagNokkel, lesNokkel, maskerIp, rensNavn, sendMedSmtp, type EpostResultat,
} from './epost/index.js';

/**
 * Album delt på e-post med gjester uten konto (docs/epost.md, bilder/docs/KONTRAKT.md «Gjester»).
 *
 * - Eieren inviterer en e-postadresse til et album: se (`viewer`) eller se og legge til bilder (`contributor`), og
 *   velger om gjesten kan laste ned originalene.
 * - Lenken i e-posten er `/g/<nøkkel>`: signert, bundet til invitasjonen, albumet og e-posten, med utløp.
 * - Gjesten skriver navnet sitt og får en gjesteøkt (`skjold_gjest`). Album-rutene for gjester krever økten.
 * - Bare bilder i biblioteket vises: aldri bilder i avlukkede (låste) mapper, papirkurven eller videodelen av levende
 *   bilder (`IN_LIBRARY`). Mappe-bilder kan ikke legges i album, så låste mapper kan aldri deles slik.
 */

export const GJEST_COOKIE = 'skjold_gjest';
const UGYLDIG = 'Lenken virker ikke lenger. Be avsenderen om en ny.';

export interface InvitasjonRow {
  id: string;
  album_id: string;
  owner_id: string;
  email: string;
  role: 'viewer' | 'contributor';
  allow_download: boolean;
  melding: string | null;
  navn: string | null;
  expires_at: Date;
  created_at: Date;
  sendt_at: Date | null;
  sendt_antall: number;
  apnet_at: Date | null;
  sist_sett: Date | null;
  fjernet_at: Date | null;
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const ms = (d: Date | string | null | undefined) => (d ? new Date(d).getTime() : null);

export function invitasjonStatus(i: Pick<InvitasjonRow, 'expires_at' | 'apnet_at'>, naa = Date.now()) {
  if (ms(i.expires_at)! <= naa) return 'utlopt' as const;
  return i.apnet_at ? ('apnet' as const) : ('invitert' as const);
}

export function gjestRoutes(f: FastifyInstance, app: App) {
  const { ctx } = app;
  const { sql } = ctx;

  const apnePerInv = new Teller(10, 3600_000);
  const apnePerIp = new Teller(20, 3600_000);
  const feilPerIp = new Teller(20, 3600_000);
  const bruk = new Teller(3000, 3600_000);
  const nyttPerInv = new Teller(5, 24 * 3600_000);
  const sendPerBruker = new Teller(30, 3600_000);
  const sendPerMottaker = new Teller(5, 3600_000);
  const opplastPerInv = new Teller(200, 3600_000);

  const base = (req: FastifyRequest) => (ctx.config.publicUrl ?? app.cloud.publicUrl() ?? baseUrl(req)).replace(/\/+$/, '');
  const nokkel = (i: InvitasjonRow) => lagNokkel(ctx.secret, { tjeneste: 'bilder', id: i.id, ressurs: i.album_id, epost: i.email, utloper: ms(i.expires_at)! });
  const lenke = (req: FastifyRequest, i: InvitasjonRow) => `${base(req)}/g/${nokkel(i)}`;
  const logg = (id: string, hva: string, req?: FastifyRequest) =>
    sql.query('INSERT INTO invitasjon_logg (invitasjon_id, hva, ip) VALUES ($1, $2, $3)', [id, hva, maskerIp(req?.ip)]);
  const sikker = (req: FastifyRequest) => (ctx.config.publicUrl ?? '').startsWith('https:') || String(req.headers['x-forwarded-proto'] ?? req.protocol) === 'https';
  const cookieNokkel = (req: FastifyRequest) => {
    const k = parseCookies(req.headers.cookie)[GJEST_COOKIE];
    return k && /^[A-Za-z0-9_-]{43}$/.test(k) ? k : undefined;
  };

  const view = (i: InvitasjonRow) => ({
    id: i.id,
    album_id: i.album_id,
    email: i.email,
    navn: i.navn,
    rolle: i.role,
    allow_download: i.allow_download,
    status: invitasjonStatus(i),
    melding: i.melding,
    sendt_at: i.sendt_at,
    sendt_antall: i.sendt_antall,
    apnet_at: i.apnet_at,
    sist_sett: i.sist_sett,
    utloper: i.expires_at,
    created_at: i.created_at,
  });

  /** Invitasjonen bak en nøkkel, eller null (feil signatur, utløpt, fjernet, albumet borte, eieren deaktivert). */
  async function fraNokkel(n: unknown): Promise<{ inv: InvitasjonRow; album: { id: string; name: string; description: string } } | null> {
    const d = lesNokkel(ctx.secret, n, 'bilder');
    if (!d || !isUuid(d.i)) return null;
    const inv = await one<InvitasjonRow>(sql, `SELECT * FROM album_invitasjoner WHERE id = $1 AND fjernet_at IS NULL AND expires_at > now()`, [d.i]);
    if (!inv || inv.album_id !== d.r || nokkel(inv) !== n) return null;
    const album = await one<{ id: string; name: string; description: string }>(
      sql, 'SELECT al.id, al.name, al.description FROM albums al JOIN users u ON u.id = al.owner_id WHERE al.id = $1 AND al.owner_id = $2 AND NOT u.is_disabled', [inv.album_id, inv.owner_id],
    );
    return album ? { inv, album } : null;
  }

  const feilNokkel = (req: FastifyRequest): never => {
    if (!feilPerIp.ok(req.ip)) throw new HttpError(429, 'For mange forsøk. Prøv igjen om en time.');
    throw new HttpError(404, UGYLDIG, { ugyldig: true });
  };

  /** Gjesten for en invitasjon (fra informasjonskapselen). Uten gyldig økt: 401 `{needs_guest}`. */
  async function krev(req: FastifyRequest, invId: string): Promise<{ navn: string; inv: InvitasjonRow }> {
    const k = cookieNokkel(req);
    const rad = k && isUuid(invId)
      ? await one<InvitasjonRow & { gjest_navn: string; gjest_sett: Date }>(
          sql,
          `SELECT i.*, g.navn AS gjest_navn, g.sist_sett AS gjest_sett FROM gjest_okter g JOIN album_invitasjoner i ON i.id = g.invitasjon_id
             JOIN users u ON u.id = i.owner_id
            WHERE g.key_hash = $1 AND g.invitasjon_id = $2 AND i.fjernet_at IS NULL AND i.expires_at > now() AND NOT u.is_disabled`,
          [sha(k), invId],
        )
      : undefined;
    if (!rad) throw new HttpError(401, 'Åpne lenken i invitasjonen og skriv inn navnet ditt', { needs_guest: true });
    if (!bruk.ok(rad.id)) throw new HttpError(429, 'Lenken er brukt veldig mye den siste timen. Prøv igjen senere.');
    if (Date.now() - ms(rad.gjest_sett)! > 60_000) {
      await sql.query('UPDATE gjest_okter SET sist_sett = now() WHERE key_hash = $1 AND invitasjon_id = $2', [sha(k!), rad.id]);
      await sql.query('UPDATE album_invitasjoner SET sist_sett = now() WHERE id = $1', [rad.id]);
    }
    return { navn: rad.gjest_navn, inv: rad };
  }

  /** Bildene gjesten ser: albumets bilder i biblioteket (aldri mapper, papirkurv eller videodelen av levende bilder). */
  const albumAssetIds = async (albumId: string) =>
    (await sql.query<{ asset_id: string }>(
      `SELECT aa.asset_id FROM album_assets aa JOIN assets a ON a.id = aa.asset_id WHERE aa.album_id = $1 AND NOT a.is_trashed AND ${IN_LIBRARY}`,
      [albumId],
    )).map((r) => r.asset_id);

  async function sendInvitasjon(req: FastifyRequest, avsender: { id: string; name: string }, inv: InvitasjonRow, tittel: string, url: string): Promise<EpostResultat> {
    if (!/^https:\/\//.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(url)) return { sent: false, reason: 'link_not_https' };
    const o = ctx.config.epost;
    const cloud = await getSetting<CloudSetting>(sql, 'cloud');
    const koblet = Boolean(cloud?.server_id && cloud.server_secret);
    if (!o && !koblet) return { sent: false, reason: 'ikke_satt_opp' };
    if (!sendPerBruker.ok(avsender.id, false) || !sendPerMottaker.ok(inv.email, false)) return { sent: false, reason: 'rate_limited' };
    sendPerBruker.ok(avsender.id);
    sendPerMottaker.ok(inv.email);
    let res: EpostResultat;
    if (o) {
      const mal = invitasjonMal({
        tjeneste: 'Skjold Bilder',
        avsender: avsender.name,
        tittel,
        hva: 'et album',
        rettighet: inv.role === 'contributor' ? 'legge_til' : 'se',
        nedlasting: inv.allow_download,
        melding: inv.melding ?? undefined,
        url,
        utloper: ms(inv.expires_at),
      });
      res = await sendMedSmtp(o, { til: inv.email, emne: mal.emne, tekst: mal.tekst, html: mal.html, fraNavn: avsender.name }, (m) => ctx.log.warn(m));
    } else {
      // Skjold Post (Skjold Cloud) bygger e-posten selv.
      try {
        const r = await ctx.fetch(`${cloud!.url}/api/cloud/epost/del`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Basic ${Buffer.from(`${cloud!.server_id}:${cloud!.server_secret}`).toString('base64')}` },
          body: JSON.stringify({ til: inv.email, fra_navn: avsender.name, tittel, lenke: url, melding: inv.melding ?? undefined, utloper: ms(inv.expires_at) }),
          signal: AbortSignal.timeout(30_000),
        });
        const j = (await r.json().catch(() => ({}))) as { sendt?: boolean; grunn?: string; error?: string };
        res = r.ok && j.sendt
          ? { sent: true, via: 'skjold-post' }
          : { sent: false, reason: j.grunn ?? (r.status === 429 ? 'rate_limited' : r.status === 401 ? 'not_paired' : r.status === 400 ? 'link_not_allowed' : j.error ?? `http_${r.status}`) };
      } catch (e) {
        ctx.log.warn(`Skjold Post: fikk ikke kontakt med Skjold Cloud (${(e as Error).message})`);
        res = { sent: false, reason: 'unreachable' };
      }
    }
    if (res.sent) {
      await sql.query('UPDATE album_invitasjoner SET sendt_at = now(), sendt_antall = sendt_antall + 1 WHERE id = $1', [inv.id]);
      await logg(inv.id, 'sendt', req);
    }
    return res;
  }

  // ---------- eieren ----------

  f.get('/api/epost', async (req) => {
    requireUser(req);
    if (ctx.config.epost) return { oppsett: 'smtp', fra: ctx.config.epost.fra };
    const c = await getSetting<CloudSetting>(sql, 'cloud');
    return { oppsett: c?.server_id ? 'skjold-post' : null };
  });

  const eget = async (userId: string, albumId: string) => {
    const al = isUuid(albumId) ? await one<{ id: string; name: string; owner_id: string }>(sql, 'SELECT id, name, owner_id FROM albums WHERE id = $1', [albumId]) : undefined;
    if (!al || al.owner_id !== userId) throw new HttpError(404, 'Finner ikke albumet');
    return al;
  };

  /** `POST /api/albums/:id/invitasjoner {email, role?, message?, dager?, allow_download?}` → `{invitasjon, url, email}`. */
  f.post('/api/albums/:id/invitasjoner', async (req) => {
    const u = requireUser(req);
    const al = await eget(u.id, (req.params as { id: string }).id);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const email = String(b.email ?? '').trim().toLowerCase();
    if (!validEmail(email)) throw new HttpError(400, 'Skriv en gyldig e-postadresse');
    if (email === String(u.email ?? '').toLowerCase()) throw new HttpError(400, 'Du eier allerede albumet');
    const role = b.role === 'contributor' ? 'contributor' : 'viewer';
    const melding = typeof b.message === 'string' ? b.message.trim().slice(0, 500) || null : null;
    const dager = gyldigeDager(b.dager);
    const [inv] = await sql.query<InvitasjonRow>(
      `INSERT INTO album_invitasjoner (album_id, owner_id, email, role, allow_download, melding, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, now() + make_interval(days => $7::int)) RETURNING *`,
      [al.id, u.id, email, role, b.allow_download !== false, melding, dager],
    );
    const url = lenke(req, inv);
    const email_ = await sendInvitasjon(req, { id: u.id, name: u.name || u.email }, inv, al.name, url);
    const ny = (await one<InvitasjonRow>(sql, 'SELECT * FROM album_invitasjoner WHERE id = $1', [inv.id]))!;
    return { invitasjon: view(ny), url, email: email_ };
  });

  /** `GET /api/albums/:id/invitasjoner` → «Delt med» (bare eieren). */
  f.get('/api/albums/:id/invitasjoner', async (req) => {
    const u = requireUser(req);
    const al = await eget(u.id, (req.params as { id: string }).id);
    const rows = await sql.query<InvitasjonRow>('SELECT * FROM album_invitasjoner WHERE album_id = $1 AND fjernet_at IS NULL ORDER BY created_at DESC', [al.id]);
    return { invitasjoner: rows.map(view) };
  });

  const egenInv = async (userId: string, id: string) => {
    const inv = isUuid(id) ? await one<InvitasjonRow>(sql, 'SELECT * FROM album_invitasjoner WHERE id = $1 AND owner_id = $2 AND fjernet_at IS NULL', [id, userId]) : undefined;
    if (!inv) throw new HttpError(404, 'Invitasjonen finnes ikke');
    return inv;
  };

  /** `POST /api/invitasjoner/:id/send {message?}` → send på nytt. */
  f.post('/api/invitasjoner/:id/send', async (req) => {
    const u = requireUser(req);
    let inv = await egenInv(u.id, (req.params as { id: string }).id);
    if (ms(inv.expires_at)! <= Date.now()) throw new HttpError(410, 'Invitasjonen er utløpt. Fjern den og inviter på nytt.');
    const b = (req.body ?? {}) as Record<string, unknown>;
    if (typeof b.message === 'string') {
      [inv] = await sql.query<InvitasjonRow>('UPDATE album_invitasjoner SET melding = $2 WHERE id = $1 RETURNING *', [inv.id, b.message.trim().slice(0, 500) || null]);
    }
    if (!nyttPerInv.ok(inv.id)) throw new HttpError(429, 'Invitasjonen er sendt mange ganger i dag. Prøv igjen i morgen.');
    const al = (await one<{ name: string }>(sql, 'SELECT name FROM albums WHERE id = $1', [inv.album_id]))!;
    const url = lenke(req, inv);
    const email = await sendInvitasjon(req, { id: u.id, name: u.name || u.email }, inv, al.name, url);
    return { invitasjon: view((await one<InvitasjonRow>(sql, 'SELECT * FROM album_invitasjoner WHERE id = $1', [inv.id]))!), url, email };
  });

  /** `DELETE /api/invitasjoner/:id` → «Fjern tilgang»: lenken og øktene slutter å virke med en gang. */
  f.delete('/api/invitasjoner/:id', async (req) => {
    const u = requireUser(req);
    const inv = await egenInv(u.id, (req.params as { id: string }).id);
    await sql.tx(async (q) => {
      await q.query('UPDATE album_invitasjoner SET fjernet_at = now() WHERE id = $1', [inv.id]);
      await q.query('DELETE FROM gjest_okter WHERE invitasjon_id = $1', [inv.id]);
    });
    await logg(inv.id, 'fjernet', req);
    return { ok: true };
  });

  // ---------- gjesten ----------
  const nokkelFra = (req: FastifyRequest) => (req.body as { nokkel?: unknown } | undefined)?.nokkel;

  /** `POST /api/gjest/info {nokkel}` → hva som er delt, og navnet/invitasjonen når gjesten alt har åpnet her. */
  f.post('/api/gjest/info', async (req) => {
    const t = await fraNokkel(nokkelFra(req));
    if (!t) return feilNokkel(req);
    const { inv, album } = t;
    const eier = await one<{ name: string; email: string }>(sql, 'SELECT name, email FROM users WHERE id = $1', [inv.owner_id]);
    const k = cookieNokkel(req);
    const økt = k ? await one<{ navn: string }>(sql, 'SELECT navn FROM gjest_okter WHERE key_hash = $1 AND invitasjon_id = $2', [sha(k), inv.id]) : undefined;
    return {
      tjeneste: 'Skjold Bilder',
      tittel: album.name,
      type: 'album',
      eier: { name: eier?.name || 'Noen' },
      rolle: inv.role,
      allow_download: inv.allow_download,
      utloper: inv.expires_at,
      antall: (await albumAssetIds(album.id)).length,
      navn: økt?.navn ?? null,
      invitasjon: økt ? inv.id : null,
    };
  });

  /** `POST /api/gjest/apne {nokkel, navn}` → gjesteøkt (informasjonskapsel) og `{invitasjon, navn}`. */
  f.post('/api/gjest/apne', async (req, reply: FastifyReply) => {
    const t = await fraNokkel(nokkelFra(req));
    if (!t) return feilNokkel(req);
    const { inv } = t;
    const navn = rensNavn((req.body as { navn?: unknown } | undefined)?.navn);
    if (!navn) throw new HttpError(400, 'Skriv inn navnet ditt');
    if (!apnePerIp.ok(req.ip) || !apnePerInv.ok(inv.id)) throw new HttpError(429, 'For mange forsøk. Prøv igjen om en time.');
    const k = cookieNokkel(req) ?? randomBytes(32).toString('base64url');
    await sql.tx(async (q) => {
      await q.query(
        `INSERT INTO gjest_okter (key_hash, invitasjon_id, navn) VALUES ($1, $2, $3)
         ON CONFLICT (key_hash, invitasjon_id) DO UPDATE SET navn = excluded.navn, sist_sett = now()`,
        [sha(k), inv.id, navn],
      );
      await q.query('UPDATE album_invitasjoner SET navn = $2, apnet_at = coalesce(apnet_at, now()), sist_sett = now() WHERE id = $1', [inv.id, navn]);
    });
    await logg(inv.id, 'apnet', req);
    const maks = Math.max(60, Math.floor((ms(inv.expires_at)! - Date.now()) / 1000));
    reply.header('set-cookie', `${GJEST_COOKIE}=${k}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maks}${sikker(req) ? '; Secure' : ''}`);
    return { invitasjon: inv.id, navn };
  });

  /** `POST /api/gjest/glem` → «Glem meg på denne enheten». */
  f.post('/api/gjest/glem', async (req, reply: FastifyReply) => {
    const k = cookieNokkel(req);
    if (k) {
      const rader = await sql.query<{ invitasjon_id: string }>('DELETE FROM gjest_okter WHERE key_hash = $1 RETURNING invitasjon_id', [sha(k)]);
      for (const r of rader) await logg(r.invitasjon_id, 'glemt', req);
    }
    reply.header('set-cookie', `${GJEST_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${sikker(req) ? '; Secure' : ''}`);
    return { ok: true };
  });

  /** `GET /api/gjest/album/:inv` → albumet for gjesten: navn, eier, rettigheter og bildene. */
  f.get('/api/gjest/album/:inv', async (req) => {
    const { navn, inv } = await krev(req, (req.params as { inv: string }).inv);
    const ids = await albumAssetIds(inv.album_id);
    const assets = await sql.query<Record<string, any>>(
      `SELECT ${LIST_COLUMNS}, gb.navn AS lagt_til_av FROM assets a LEFT JOIN gjest_bidrag gb ON gb.asset_id = a.id
        WHERE a.id = ANY($1::uuid[]) AND NOT a.is_trashed AND ${IN_LIBRARY} AND ${NOT_LIVE_PART} ORDER BY ${LOCAL} DESC`,
      [ids],
    );
    const album = await one(sql, 'SELECT id, name, description FROM albums WHERE id = $1', [inv.album_id]);
    const eier = await one<{ name: string }>(sql, 'SELECT name FROM users WHERE id = $1', [inv.owner_id]);
    return {
      album,
      eier: { name: eier?.name ?? '' },
      rolle: inv.role,
      allow_download: inv.allow_download,
      utloper: inv.expires_at,
      navn,
      assets: assets.map((a) => {
        const s = serializeAsset(a) as Record<string, unknown>;
        delete s.owner_id;
        return { ...s, lagt_til_av: a.lagt_til_av ?? null };
      }),
    };
  });

  /** `GET /api/gjest/album/:inv/assets/:id/thumb|preview|video|original` (informasjonskapselen, så `<img>` virker). */
  f.get('/api/gjest/album/:inv/assets/:id/:kind', async (req, reply) => {
    const p = req.params as { inv: string; id: string; kind: string };
    const { inv } = await krev(req, p.inv);
    if (!isUuid(p.id) || !(await albumAssetIds(inv.album_id)).includes(p.id)) throw new HttpError(404, 'Finner ikke bildet');
    const fileOf = async (assetId: string, k: string) => (await one<{ path: string }>(sql, 'SELECT path FROM asset_files WHERE asset_id = $1 AND kind = $2', [assetId, k]))?.path;
    if (p.kind === 'thumb' || p.kind === 'preview') {
      const fil = (await fileOf(p.id, p.kind)) ?? (await fileOf(p.id, 'thumb'));
      if (!fil) throw new HttpError(404, 'Ikke klar ennå');
      return sendFile(req, reply, fil, 'image/webp');
    }
    if (p.kind === 'video') {
      const a = await one<{ type: string; live_photo_video_id: string | null }>(sql, 'SELECT type, live_photo_video_id FROM assets WHERE id = $1', [p.id]);
      const fil = await fileOf(a?.type === 'image' && a.live_photo_video_id ? a.live_photo_video_id : p.id, 'video_web');
      if (!fil) throw new HttpError(404, 'Ikke klar ennå');
      return sendFile(req, reply, fil, 'video/mp4');
    }
    if (p.kind === 'original') {
      if (!inv.allow_download) throw new HttpError(403, 'Eieren har ikke tillatt nedlasting');
      const a = (await one<{ original_path: string; original_name: string; mime_type: string | null }>(sql, 'SELECT original_path, original_name, mime_type FROM assets WHERE id = $1', [p.id]))!;
      await logg(inv.id, 'lastet_ned', req);
      return sendFile(req, reply, a.original_path, a.mime_type ?? mimeFor(a.original_name), { download: a.original_name });
    }
    throw new HttpError(404, 'Ukjent filtype');
  });

  /** `POST /api/gjest/album/:inv/upload` (multipart) → gjesten legger til et bilde (bare `contributor`). */
  f.post('/api/gjest/album/:inv/upload', async (req) => {
    const { navn, inv } = await krev(req, (req.params as { inv: string }).inv);
    if (inv.role !== 'contributor') throw new HttpError(403, 'Du kan bare se dette albumet');
    if (!opplastPerInv.ok(inv.id)) throw new HttpError(429, 'For mange bilder på kort tid. Prøv igjen senere.');
    // Bildet lagres hos eieren av albumet (eierens lagringsgrense gjelder) og legges i albumet.
    const r = await mottaOpplasting(app, req, inv.owner_id);
    // Fantes bildet fra før (kanskje i en avlukket mappe), legges det ikke i albumet, og gjesten får ikke vite det.
    if (r.duplicate) return { ok: true };
    await sql.query('INSERT INTO album_assets (album_id, asset_id, added_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [inv.album_id, r.id, inv.owner_id]);
    await sql.query('INSERT INTO gjest_bidrag (asset_id, invitasjon_id, navn) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [r.id, inv.id, navn]);
    await sql.query('UPDATE albums SET updated_at = now() WHERE id = $1', [inv.album_id]);
    await logg(inv.id, 'lagt_til', req);
    return { ok: true, id: r.id };
  });

}
