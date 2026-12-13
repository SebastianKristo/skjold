import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { App } from './app.js';
import { resolveRow, eierAktiv } from './access.js';
import { ikkeLaastDeling } from './laast/index.js';
import { HttpError, baseUrl, parseCookies, requireUser } from './http.js';
import type { ShareRow } from './routes/shares.js';
import type { FileRow } from './store.js';
import type { UserRow } from './auth.js';
import { erKontorFil } from './kontor/index.js';
import { kontorOppsett } from './kontor/oppsett.js';
import { sendShareEmail } from './epost.js';
import {
  Teller, gyldigeDager, invitasjonMal, lagNokkel, lesNokkel, maskerIp, rensNavn, sendMedSmtp,
  type EpostResultat, type Rettighet,
} from './epost/index.js';

/**
 * Deling med e-post til gjester uten konto (docs/epost.md, drive/docs/KONTRAKT.md «Gjester»).
 *
 * - En invitasjon er en delelenke (`shares.kind = 'link'`, `shares.invitasjon_id`) for én e-postadresse. Lenken i
 *   e-posten er `/g/<nøkkel>`: signert, bundet til invitasjonen, filen og e-posten, med utløp.
 * - Gjesten skriver navnet sitt og får en gjesteøkt (informasjonskapselen `skjold_gjest`). Delelenken virker bare med
 *   økten (`krevGjest`), så lenken alene gir ingen tilgang.
 * - «Fjern tilgang» sletter delingen og øktene. Utløpet gjelder både lenken og økten.
 */

export const GJEST_COOKIE = 'skjold_gjest';
const UGYLDIG = 'Lenken virker ikke lenger. Be avsenderen om en ny.';

export interface InvitasjonRow {
  id: string;
  share_id: string | null;
  file_id: string;
  owner_id: string;
  email: string;
  role: ShareRow['role'];
  melding: string | null;
  navn: string | null;
  expires_at: number;
  created_at: number;
  sendt_at: number | null;
  sendt_antall: number;
  apnet_at: number | null;
  sist_sett: number | null;
  fjernet_at: number | null;
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export function invitasjonStatus(i: Pick<InvitasjonRow, 'expires_at' | 'apnet_at'>, naa = Date.now()) {
  if (i.expires_at <= naa) return 'utlopt' as const;
  return i.apnet_at ? ('apnet' as const) : ('invitert' as const);
}

export class Gjester {
  /** Åpne (skrive navnet): 10 per invitasjon og 20 per IP i timen. */
  private apnePerInv = new Teller(10, 3600_000);
  private apnePerIp = new Teller(20, 3600_000);
  /** Feil eller utløpte nøkler: 20 per IP i timen. */
  private feilPerIp = new Teller(20, 3600_000);
  /** Bruk av delingen (alle kall): 3000 per invitasjon i timen. */
  private bruk = new Teller(3000, 3600_000);
  /** Sende på nytt: 5 per invitasjon i døgnet. */
  private nyttPerInv = new Teller(5, 24 * 3600_000);
  /** E-poster: 30 per bruker og 5 per mottaker i timen. */
  private sendPerBruker = new Teller(30, 3600_000);
  private sendPerMottaker = new Teller(5, 3600_000);

  constructor(private app: App) {}

  private get db() {
    return this.app.ctx.db;
  }

  base(req: FastifyRequest) {
    return (this.app.ctx.config.publicUrl ?? this.app.cloud.publicUrl() ?? baseUrl(req)).replace(/\/+$/, '');
  }

  nokkel(i: InvitasjonRow) {
    return lagNokkel(this.app.ctx.secret, { tjeneste: 'drive', id: i.id, ressurs: i.file_id, epost: i.email, utloper: i.expires_at });
  }

  lenke(req: FastifyRequest, i: InvitasjonRow) {
    return `${this.base(req)}/g/${this.nokkel(i)}`;
  }

  logg(id: string, hva: string, req?: FastifyRequest) {
    this.db.run('INSERT INTO invitasjon_logg (invitasjon_id, at, hva, ip) VALUES (?, ?, ?, ?)', id, Date.now(), hva, maskerIp(req?.ip));
  }

  sikker(req: FastifyRequest) {
    return (this.app.ctx.config.publicUrl ?? '').startsWith('https:') || String(req.headers['x-forwarded-proto'] ?? req.protocol) === 'https';
  }

  view(i: InvitasjonRow & { share_role?: string | null }) {
    return {
      id: i.id,
      email: i.email,
      navn: i.navn,
      rolle: (i.share_role ?? i.role) as ShareRow['role'],
      status: invitasjonStatus(i),
      melding: i.melding,
      sendt_at: i.sendt_at,
      sendt_antall: i.sendt_antall,
      apnet_at: i.apnet_at,
      sist_sett: i.sist_sett,
      utloper: i.expires_at,
      created_at: i.created_at,
    };
  }

  /** Invitasjonen bak en nøkkel, eller null (feil signatur, utløpt, fjernet, filen borte, eieren deaktivert). */
  fraNokkel(nokkel: unknown): { inv: InvitasjonRow; share: ShareRow; row: FileRow } | null {
    const d = lesNokkel(this.app.ctx.secret, nokkel, 'drive');
    if (!d) return null;
    const inv = this.db.get<InvitasjonRow>('SELECT * FROM invitasjoner WHERE id = ? AND fjernet_at IS NULL', d.i);
    if (!inv || inv.file_id !== d.r || inv.expires_at <= Date.now() || this.nokkel(inv) !== nokkel) return null;
    const share = inv.share_id ? this.db.get<ShareRow>('SELECT * FROM shares WHERE id = ?', inv.share_id) : undefined;
    const row = this.app.ctx.store.byId(inv.file_id);
    if (!share || !row || row.trashed_at || !eierAktiv(this.app.ctx.store, inv.owner_id)) return null;
    return { inv, share, row };
  }

  /** Gjestens nøkkel fra informasjonskapselen (32 byte base64url), eller undefined. */
  private cookieNokkel(req: FastifyRequest) {
    const k = parseCookies(req.headers.cookie)[GJEST_COOKIE];
    return k && /^[A-Za-z0-9_-]{43}$/.test(k) ? k : undefined;
  }

  /** Gjesten for en deling med invitasjon. Uten gyldig økt: 401 `{needs_guest}`. Deling uten invitasjon: null. */
  krev(req: FastifyRequest, s: Pick<ShareRow, 'id'> & { invitasjon_id?: string | null }): { navn: string; inv: InvitasjonRow } | null {
    if (!s.invitasjon_id) return null;
    const k = this.cookieNokkel(req);
    const naa = Date.now();
    const rad = k
      ? this.db.get<InvitasjonRow & { gjest_navn: string; gjest_sett: number }>(
          `SELECT i.*, g.navn AS gjest_navn, g.sist_sett AS gjest_sett FROM gjest_okter g JOIN invitasjoner i ON i.id = g.invitasjon_id
            WHERE g.key_hash = ? AND g.invitasjon_id = ? AND i.fjernet_at IS NULL AND i.expires_at > ?`,
          sha(k), s.invitasjon_id, naa,
        )
      : undefined;
    if (!rad) throw new HttpError(401, 'Åpne lenken i invitasjonen og skriv inn navnet ditt', { needs_guest: true });
    if (!this.bruk.ok(rad.id)) throw new HttpError(429, 'Lenken er brukt veldig mye den siste timen. Prøv igjen senere.');
    if (naa - (rad.gjest_sett ?? 0) > 60_000) {
      this.db.run('UPDATE gjest_okter SET sist_sett = ? WHERE key_hash = ? AND invitasjon_id = ?', naa, sha(k!), rad.id);
      this.db.run('UPDATE invitasjoner SET sist_sett = ? WHERE id = ?', naa, rad.id);
    }
    return { navn: rad.gjest_navn, inv: rad };
  }

  /** Fjern tilgang: delingen, øktene og lenken slutter å virke. */
  fjern(inv: InvitasjonRow, req?: FastifyRequest) {
    this.db.tx(() => {
      this.db.run('UPDATE invitasjoner SET fjernet_at = ? WHERE id = ?', Date.now(), inv.id);
      this.db.run('DELETE FROM gjest_okter WHERE invitasjon_id = ?', inv.id);
      if (inv.share_id) this.db.run('DELETE FROM shares WHERE id = ?', inv.share_id);
    });
    this.logg(inv.id, 'fjernet', req);
  }

  /** Sender invitasjonen: egen SMTP, ellers Skjold Post, ellers ingenting (eieren kopierer lenken). */
  async send(req: FastifyRequest, u: UserRow, inv: InvitasjonRow, row: FileRow, lenke: string): Promise<EpostResultat> {
    const harPassord = Boolean(inv.share_id && this.db.get<{ p: string | null }>('SELECT password_hash AS p FROM shares WHERE id = ?', inv.share_id)?.p);
    const res = await this.epost(u, { til: inv.email, row, role: inv.role, melding: inv.melding, lenke, utloper: inv.expires_at, harPassord });
    if (res.sent) {
      this.db.run('UPDATE invitasjoner SET sendt_at = ?, sendt_antall = sendt_antall + 1 WHERE id = ?', Date.now(), inv.id);
      this.logg(inv.id, 'sendt', req);
    }
    return res;
  }

  /** E-posten om en deling (også til brukere med konto). */
  async epost(u: UserRow, d: { til: string; row: FileRow; role: ShareRow['role']; melding?: string | null; lenke: string; utloper?: number | null; harPassord?: boolean }): Promise<EpostResultat> {
    const avsender = u.name || u.username;
    const { row, lenke } = d;
    if (!/^https:\/\//.test(lenke) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(lenke)) {
      return { sent: false, reason: 'link_not_https' };
    }
    const o = this.app.ctx.config.epost;
    const koblet = Boolean(this.app.ctx.db.getSetting<{ server_id?: string }>('cloud')?.server_id);
    if (!o && !koblet) return { sent: false, reason: 'ikke_satt_opp' };
    if (!this.sendPerBruker.ok(u.id, false) || !this.sendPerMottaker.ok(d.til, false)) return { sent: false, reason: 'rate_limited' };
    this.sendPerBruker.ok(u.id);
    this.sendPerMottaker.ok(d.til);
    if (!o) {
      const r = await sendShareEmail(this.app, { til: d.til, fra_navn: avsender, tittel: row.name, lenke, melding: d.melding ?? undefined, har_passord: d.harPassord, utloper: d.utloper ?? null });
      return r.sent ? { sent: true, via: 'skjold-post' } : r;
    }
    const kontor = row.type === 'file' && erKontorFil(row.name);
    const rettighet: Rettighet = d.role === 'editor' ? (kontor ? 'redigere' : 'se') : d.role === 'commenter' && kontor ? 'kommentere' : 'se';
    const mal = invitasjonMal({
      tjeneste: kontor ? 'Skjold Kontor' : 'Skjold Drive',
      avsender,
      tittel: row.name,
      hva: row.type === 'folder' ? 'en mappe' : kontor ? 'et dokument' : 'en fil',
      rettighet,
      rettighetTekst: d.role === 'editor' && row.type === 'folder' ? 'Du kan se, laste ned og laste opp filer.' : undefined,
      melding: d.melding ?? undefined,
      url: lenke,
      utloper: d.utloper ?? null,
    });
    return sendMedSmtp(o, { til: d.til, emne: mal.emne, tekst: mal.tekst, html: mal.html, fraNavn: avsender }, (m) => this.app.ctx.log.warn(m));
  }

  /** Lager en invitasjon (delelenke + rad). */
  async lag(req: FastifyRequest, u: UserRow, row: FileRow, b: { email: string; role: ShareRow['role']; melding?: string; dager?: unknown; expires_at?: number | null; allow_upload?: boolean; password_hash?: string | null }) {
    // Låste mapper deles aldri (laast/).
    ikkeLaastDeling(this.app.ctx.store, row);
    const naa = Date.now();
    const utloper = b.expires_at && b.expires_at > naa ? Math.min(b.expires_at, naa + 365 * 86_400_000) : naa + gyldigeDager(b.dager) * 86_400_000;
    const id = randomUUID();
    const shareId = randomUUID();
    this.db.tx(() => {
      this.db.run(
        `INSERT INTO invitasjoner (id, share_id, file_id, owner_id, email, role, melding, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, shareId, row.id, u.id, b.email, b.role, b.melding ?? null, utloper, naa,
      );
      this.db.run(
        `INSERT INTO shares (id, file_id, owner_id, kind, token, role, password_hash, expires_at, allow_upload, created_at, invitasjon_id) VALUES (?, ?, ?, 'link', ?, ?, ?, ?, ?, ?, ?)`,
        shareId, row.id, u.id, randomBytes(18).toString('base64url'), b.role, b.password_hash ?? null, utloper,
        row.type === 'folder' && (b.allow_upload === true || b.role === 'editor') ? 1 : 0, naa, id,
      );
    });
    return {
      inv: this.db.get<InvitasjonRow>('SELECT * FROM invitasjoner WHERE id = ?', id)!,
      share: this.db.get<ShareRow>('SELECT * FROM shares WHERE id = ?', shareId)!,
    };
  }

  // ---------- grenser for gjestesiden ----------
  feilNokkel(req: FastifyRequest): never {
    if (!this.feilPerIp.ok(req.ip)) throw new HttpError(429, 'For mange forsøk. Prøv igjen om en time.');
    throw new HttpError(404, UGYLDIG, { ugyldig: true });
  }

  kanApne(req: FastifyRequest, invId: string) {
    if (!this.apnePerIp.ok(req.ip) || !this.apnePerInv.ok(invId)) throw new HttpError(429, 'For mange forsøk. Prøv igjen om en time.');
  }

  kanSendeNytt(invId: string) {
    if (!this.nyttPerInv.ok(invId)) throw new HttpError(429, 'Invitasjonen er sendt mange ganger i dag. Prøv igjen i morgen.');
  }

  settCookie(reply: FastifyReply, req: FastifyRequest, k: string, maksAlder: number) {
    reply.header('set-cookie', `${GJEST_COOKIE}=${k}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.max(60, Math.floor(maksAlder / 1000))}${this.sikker(req) ? '; Secure' : ''}`);
  }

  slettCookie(reply: FastifyReply, req: FastifyRequest) {
    reply.header('set-cookie', `${GJEST_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${this.sikker(req) ? '; Secure' : ''}`);
  }

  nyEllerGammelNokkel(req: FastifyRequest) {
    return this.cookieNokkel(req) ?? randomBytes(32).toString('base64url');
  }

  cookieHash(req: FastifyRequest) {
    const k = this.cookieNokkel(req);
    return k ? sha(k) : undefined;
  }

  hash(k: string) {
    return sha(k);
  }
}

export function gjestRoutes(f: FastifyInstance, app: App) {
  const { db, store } = app.ctx;
  const g = app.gjester;

  // ---------- eieren ----------

  /** `GET /api/epost` → hvordan e-post sendes her: `smtp`, `skjold-post` eller `null` (kopier lenken). */
  f.get('/api/epost', async (req) => {
    requireUser(req);
    const o = app.ctx.config.epost;
    if (o) return { oppsett: 'smtp', fra: o.fra };
    return { oppsett: db.getSetting<{ server_id?: string }>('cloud')?.server_id ? 'skjold-post' : null };
  });

  const egen = (u: UserRow, id: string) => {
    const inv = db.get<InvitasjonRow>('SELECT * FROM invitasjoner WHERE id = ? AND owner_id = ? AND fjernet_at IS NULL', id, u.id);
    if (!inv) throw new HttpError(404, 'Invitasjonen finnes ikke');
    return inv;
  };

  /** `GET /api/invitasjoner?path=|id=` → «Delt med» for en fil eller mappe (bare eieren). */
  f.get('/api/invitasjoner', async (req) => {
    const u = requireUser(req);
    const row = resolveRow(store, u, req.query as Record<string, unknown>);
    if (row.owner_id !== u.id) return { invitasjoner: [] };
    const rader = db.all<InvitasjonRow & { share_role: string | null }>(
      `SELECT i.*, s.role AS share_role FROM invitasjoner i LEFT JOIN shares s ON s.id = i.share_id
        WHERE i.file_id = ? AND i.owner_id = ? AND i.fjernet_at IS NULL ORDER BY i.created_at DESC`,
      row.id, u.id,
    );
    return { invitasjoner: rader.map((i) => g.view(i)) };
  });

  /** `POST /api/invitasjoner/:id/send {message?}` → send på nytt (eventuelt med ny melding). */
  f.post('/api/invitasjoner/:id/send', async (req) => {
    const u = requireUser(req);
    let inv = egen(u, (req.params as { id: string }).id);
    if (inv.expires_at <= Date.now()) throw new HttpError(410, 'Invitasjonen er utløpt. Fjern den og inviter på nytt.');
    const row = store.byId(inv.file_id);
    if (!row || row.trashed_at) throw new HttpError(404, 'Filen finnes ikke lenger');
    const b = (req.body ?? {}) as Record<string, unknown>;
    if (typeof b.message === 'string') {
      db.run('UPDATE invitasjoner SET melding = ? WHERE id = ?', b.message.trim().slice(0, 500) || null, inv.id);
      inv = db.get<InvitasjonRow>('SELECT * FROM invitasjoner WHERE id = ?', inv.id)!;
    }
    g.kanSendeNytt(inv.id);
    const url = g.lenke(req, inv);
    const email = await g.send(req, u, inv, row, url);
    return { invitasjon: g.view(db.get<InvitasjonRow>('SELECT * FROM invitasjoner WHERE id = ?', inv.id)!), url, email };
  });

  /** `DELETE /api/invitasjoner/:id` → «Fjern tilgang». */
  f.delete('/api/invitasjoner/:id', async (req) => {
    const u = requireUser(req);
    g.fjern(egen(u, (req.params as { id: string }).id), req);
    store.events.emit('change', u.id);
    return { ok: true };
  });

  // ---------- gjesten ----------

  // Nøkkelen står i JSON-kroppen, ikke i adressen (den er for lang for en rute, og havner ikke i loggene).
  const nokkelFra = (req: FastifyRequest) => (req.body as { nokkel?: unknown } | undefined)?.nokkel;

  /** `POST /api/gjest/info {nokkel}` → hva som er delt, og navnet når gjesten alt har åpnet her. */
  f.post('/api/gjest/info', async (req) => {
    const t = g.fraNokkel(nokkelFra(req));
    if (!t) return g.feilNokkel(req);
    const { inv, share, row } = t;
    const eier = db.get<UserRow>('SELECT * FROM users WHERE id = ?', inv.owner_id)!;
    const kh = g.cookieHash(req);
    const økt = kh ? db.get<{ navn: string }>('SELECT navn FROM gjest_okter WHERE key_hash = ? AND invitasjon_id = ?', kh, inv.id) : undefined;
    return {
      tjeneste: row.type === 'file' && erKontorFil(row.name) ? 'Skjold Kontor' : 'Skjold Drive',
      tittel: row.name,
      type: row.type,
      eier: { name: eier.name || eier.username, avatar_url: eier.avatar_url },
      rolle: share.role,
      utloper: inv.expires_at,
      navn: økt?.navn ?? null,
    };
  });

  /** `POST /api/gjest/apne {nokkel, navn}` → gjesteøkt (informasjonskapsel) og `{til}`: siden å gå til (alltid her). */
  f.post('/api/gjest/apne', async (req, reply) => {
    const t = g.fraNokkel(nokkelFra(req));
    if (!t) return g.feilNokkel(req);
    const { inv, share, row } = t;
    const navn = rensNavn((req.body as { navn?: unknown } | undefined)?.navn);
    if (!navn) throw new HttpError(400, 'Skriv inn navnet ditt');
    g.kanApne(req, inv.id);
    const k = g.nyEllerGammelNokkel(req);
    const naa = Date.now();
    db.tx(() => {
      db.run(
        `INSERT INTO gjest_okter (key_hash, invitasjon_id, navn, created_at, sist_sett) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT (key_hash, invitasjon_id) DO UPDATE SET navn = excluded.navn, sist_sett = excluded.sist_sett`,
        g.hash(k), inv.id, navn, naa, naa,
      );
      db.run('UPDATE invitasjoner SET navn = ?, apnet_at = coalesce(apnet_at, ?), sist_sett = ? WHERE id = ?', navn, naa, naa, inv.id);
    });
    g.logg(inv.id, 'apnet', req);
    // Økten varer til invitasjonen utløper (høyst 365 dager).
    g.settCookie(reply, req, k, inv.expires_at - naa);
    const kontor = row.type === 'file' && erKontorFil(row.name) && Boolean(await kontorOppsett(app.ctx));
    return { til: `/s/${share.token}${kontor ? '/kontor' : ''}`, navn };
  });

  /** `POST /api/gjest/glem` → «Glem meg på denne enheten»: sletter gjesteøkten og informasjonskapselen. */
  f.post('/api/gjest/glem', async (req, reply) => {
    const kh = g.cookieHash(req);
    if (kh) {
      for (const r of db.all<{ invitasjon_id: string }>('SELECT invitasjon_id FROM gjest_okter WHERE key_hash = ?', kh)) g.logg(r.invitasjon_id, 'glemt', req);
      db.run('DELETE FROM gjest_okter WHERE key_hash = ?', kh);
    }
    g.slettCookie(reply, req);
    return { ok: true };
  });

  // Utløpte økter og gamle logglinjer ryddes en gang i timen.
  const rydd = setInterval(() => {
    try {
      const naa = Date.now();
      db.run('DELETE FROM gjest_okter WHERE invitasjon_id IN (SELECT id FROM invitasjoner WHERE expires_at <= ? OR fjernet_at IS NOT NULL)', naa);
      db.run('DELETE FROM invitasjon_logg WHERE at < ?', naa - 400 * 86_400_000);
    } catch {
      /* databasen er stengt */
    }
  }, 3600_000);
  rydd.unref?.();
  f.addHook('onClose', async () => clearInterval(rydd));
}
