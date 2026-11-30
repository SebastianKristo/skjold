import { randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { App } from './app.js';
import { hashPassword, passwordProblem, safeEqual, sha256, validEmail, type Innloggingssperre, type UserRow } from './auth.js';
import type { CloudSetting } from './cloud.js';
import { HttpError, baseUrl, requireAdmin } from './http.js';

/**
 * «Glemt passordet?» (Skjold Post). Gjelder brukernes egne passord i Drive; Skjold-kontoen har ikke passord.
 *
 * - `POST /api/auth/glemt {bruker_eller_epost}` svarer alltid det samme, etter like lang tid, så ingen kan finne ut hvilke
 *   brukere som finnes. Har brukeren e-post og er serveren koblet til Skjold Cloud, lages en engangsnøkkel (32 tilfeldige
 *   byte, bare sha256 lagres, 30 minutter, eldre nøkler for brukeren slettes), og Skjold Cloud sender lenken
 *   `<server>/tilbakestill?t=…` (`POST /api/cloud/epost/tilbakestill`). Ellers sendes ingenting, og det står i loggen.
 * - `POST /api/auth/tilbakestill {t, passord}` setter nytt passord, logger ut alle øktene, nullstiller innloggingssperren
 *   sletter app-passordene (WebDAV, synk) og sender kvitteringen «Passordet ditt er endret».
 * - `POST /api/auth/tilbakestill/sjekk {t}` sier om lenken virker (for siden som spør etter nytt passord).
 * - `POST /api/admin/users/:id/tilbakestill` (admin): «Send lenke for nytt passord».
 * - `GET /api/auth/glemt` → `{tilgjengelig}`: om serveren kan sende e-post (koblet til Skjold Cloud).
 *
 * Brukere fra «Logg inn med Skjold» uten passord kan bruke den samme flyten for å lage et passord.
 */

export const GYLDIG_MIN = 30;
/** Svartiden for /glemt, uansett om brukeren finnes. Arbeidet (og e-posten) gjøres i bakgrunnen. */
const SVAR_MS = 350;

/** Bakgrunnsjobbene som ikke er ferdige ennå (testene venter på dem). */
export const ventende = new Set<Promise<unknown>>();
function bakgrunn(p: Promise<unknown>) {
  const q = p.catch(() => undefined).finally(() => ventende.delete(q));
  ventende.add(q);
}

/** Enkel teller per nøkkel i et tidsvindu (grenser per IP, per konto og per IP + konto). */
export class Teller {
  private m = new Map<string, number[]>();
  constructor(private maks: number, private vinduMs: number) {}
  /** Tell ett forsøk. Gir false hvis grensen er nådd (forsøket telles ikke da). */
  tell(nøkkel: string, nå = Date.now()): boolean {
    if (this.m.size > 20_000) for (const [k, v] of this.m) if (!v.some((t) => nå - t < this.vinduMs)) this.m.delete(k);
    const liste = (this.m.get(nøkkel) ?? []).filter((t) => nå - t < this.vinduMs);
    if (liste.length >= this.maks) {
      this.m.set(nøkkel, liste);
      return false;
    }
    liste.push(nå);
    this.m.set(nøkkel, liste);
    return true;
  }
  /** Er grensen nådd (uten å telle)? */
  full(nøkkel: string, nå = Date.now()): boolean {
    return (this.m.get(nøkkel) ?? []).filter((t) => nå - t < this.vinduMs).length >= this.maks;
  }
}

const vent = (ms: number) => new Promise((r) => setTimeout(r, ms));
const mask = (e: string) => {
  const [l, d] = e.split('@');
  return d ? `${(l ?? '').slice(0, 1)}***@${d}` : '***';
};

type Svar = { sent: true } | { sent: false; reason: string };

export function glemtRoutes(f: FastifyInstance, app: App, sperre: Innloggingssperre) {
  const { ctx } = app;
  const { db } = ctx;
  const perIp = new Teller(10, 3600_000);
  const perKonto = new Teller(5, 3600_000);
  const perIpKonto = new Teller(3, 15 * 60_000);
  const feilPerIp = new Teller(20, 3600_000);

  const cloud = () => {
    const s = db.getSetting<CloudSetting>('cloud');
    return s?.server_id && s.server_secret ? s : null;
  };
  /** Adressen i lenken: den offentlige (eller Skjold-adressen), ellers den brukeren åpnet Drive på. Skjold Cloud godtar bare adresser serveren har meldt inn. */
  const base = (req: FastifyRequest) => (ctx.config.publicUrl ?? app.cloud.publicUrl() ?? baseUrl(req)).replace(/\/+$/, '');

  async function tilCloud(body: Record<string, unknown>): Promise<Svar> {
    const s = cloud();
    if (!s) return { sent: false, reason: 'not_paired' };
    try {
      const r = await ctx.fetch(`${s.url}/api/cloud/epost/tilbakestill`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Basic ${Buffer.from(`${s.server_id}:${s.server_secret}`).toString('base64')}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      });
      const j = (await r.json().catch(() => ({}))) as { sendt?: boolean; grunn?: string; error?: string };
      if (r.ok && j.sendt) return { sent: true };
      return { sent: false, reason: j.grunn ?? (r.status === 429 ? 'rate_limited' : r.status === 401 ? 'not_paired' : r.status === 400 ? 'link_not_allowed' : j.error ?? `http_${r.status}`) };
    } catch (e) {
      return { sent: false, reason: `unreachable (${(e as Error).message})` };
    }
  }

  /** Ny engangsnøkkel for brukeren. Eldre nøkler slettes. Gir nøkkelen (vises bare i lenken). */
  function lagNøkkel(userId: string): string {
    const t = randomBytes(32).toString('base64url');
    const nå = Date.now();
    db.tx(() => {
      db.run('DELETE FROM password_resets WHERE user_id = ? OR expires_at < ?', userId, nå - 86400_000);
      db.run('INSERT INTO password_resets (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)', sha256(t), userId, nå + GYLDIG_MIN * 60_000, nå);
    });
    return t;
  }

  /** Send lenken til brukeren. `hvem` står i loggen. */
  async function sendLenke(u: UserRow, req: FastifyRequest, hvem: string): Promise<Svar> {
    if (!u.email || !validEmail(u.email)) {
      ctx.log.warn(`Glemt passord (${hvem}): «${u.username}» har ingen e-postadresse – ingenting sendt. Administratoren kan sette et nytt passord.`);
      return { sent: false, reason: 'no_email' };
    }
    if (!cloud()) {
      ctx.log.warn(`Glemt passord (${hvem}): serveren er ikke koblet til Skjold Cloud – ingen e-post til «${u.username}». Administratoren kan sette et nytt passord.`);
      return { sent: false, reason: 'not_paired' };
    }
    const t = lagNøkkel(u.id);
    const r = await tilCloud({ til: u.email, navn: u.name || u.username, lenke: `${base(req)}/tilbakestill?t=${t}`, utloper_min: GYLDIG_MIN });
    if (r.sent) ctx.log.info(`Glemt passord (${hvem}): lenke sendt til ${mask(u.email)} («${u.username}»)`);
    else ctx.log.warn(`Glemt passord (${hvem}): e-posten til «${u.username}» ble ikke sendt (${r.reason})`);
    return r;
  }

  /** Nøkkelen fra lenken, sjekket i konstant tid. Kaster med en forklaring hvis den ikke virker. */
  function finnNøkkel(req: FastifyRequest, t: unknown) {
    const ugyldig = (msg: string) => {
      feilPerIp.tell(req.ip);
      return new HttpError(400, msg);
    };
    if (feilPerIp.full(req.ip)) throw new HttpError(429, 'For mange forsøk. Prøv igjen senere.');
    if (typeof t !== 'string' || t.length < 20 || t.length > 100) throw ugyldig('Lenken er ugyldig. Be om en ny.');
    const h = sha256(t);
    const row = db.get<{ token_hash: string; user_id: string; expires_at: number; used_at: number | null }>('SELECT * FROM password_resets WHERE token_hash = ?', h);
    if (!row || !safeEqual(row.token_hash, h)) throw ugyldig('Lenken er ugyldig. Be om en ny.');
    if (row.used_at) throw ugyldig('Lenken er allerede brukt. Be om en ny hvis du trenger det.');
    if (row.expires_at < Date.now()) throw ugyldig('Lenken er utløpt. Be om en ny.');
    const u = db.get<UserRow>('SELECT * FROM users WHERE id = ?', row.user_id);
    if (!u || u.disabled) throw ugyldig('Lenken er ugyldig. Be om en ny.');
    return { row, u };
  }

  f.get('/api/auth/glemt', async () => ({ tilgjengelig: Boolean(cloud()) }));

  f.post('/api/auth/glemt', async (req) => {
    const t0 = Date.now();
    const b = (req.body ?? {}) as { bruker_eller_epost?: string; username?: string; email?: string };
    const login = String(b.bruker_eller_epost ?? b.username ?? b.email ?? '').trim().slice(0, 200);
    if (!login) throw new HttpError(400, 'Skriv brukernavnet eller e-postadressen');
    const k = login.toLowerCase();
    // Grensene gjelder det som ble skrevet inn, ikke brukeren, så de røper ikke om kontoen finnes.
    if (!perIp.tell(req.ip) || !perIpKonto.tell(`${req.ip}|${k}`) || !perKonto.tell(k)) {
      throw new HttpError(429, 'For mange forespørsler. Prøv igjen senere.');
    }
    bakgrunn((async () => {
      const u = db.get<UserRow>('SELECT * FROM users WHERE username = ? OR lower(email) = lower(?)', k, login);
      if (!u) return ctx.log.info('Glemt passord: ingen bruker med det navnet eller den e-postadressen – ingenting sendt');
      if (u.disabled) return ctx.log.warn(`Glemt passord: «${u.username}» er sperret – ingenting sendt`);
      await sendLenke(u, req, `fra ${req.ip}`);
    })());
    await vent(Math.max(0, SVAR_MS - (Date.now() - t0)) + Math.floor(Math.random() * 50));
    return { ok: true, melding: 'Hvis kontoen finnes, har vi sendt en e-post med en lenke for å lage nytt passord.' };
  });

  f.post('/api/auth/tilbakestill/sjekk', async (req) => {
    const { u, row } = finnNøkkel(req, (req.body as { t?: string } | undefined)?.t);
    return { ok: true, brukernavn: u.username, navn: u.name || u.username, har_passord: Boolean(u.password_hash), utloper: row.expires_at };
  });

  f.post('/api/auth/tilbakestill', async (req) => {
    const b = (req.body ?? {}) as { t?: string; passord?: string; password?: string };
    const passord = b.passord ?? b.password;
    const { u, row } = finnNøkkel(req, b.t);
    const pp = passwordProblem(passord);
    if (pp) throw new HttpError(400, pp);
    const hash = await hashPassword(passord!);
    const brukt = db.tx(() => {
      // Bare én forespørsel kan bruke nøkkelen (sjekken og merkingen i samme setning).
      const r = db.run('UPDATE password_resets SET used_at = ? WHERE token_hash = ? AND used_at IS NULL', Date.now(), row.token_hash);
      if (!r.changes) return false;
      db.run('DELETE FROM password_resets WHERE user_id = ? AND token_hash <> ?', u.id, row.token_hash);
      db.run('UPDATE users SET password_hash = ? WHERE id = ?', hash, u.id);
      db.run('DELETE FROM sessions WHERE user_id = ?', u.id);   // logger ut overalt (Godkjenn-nøklene følger med)
      // Ofte tilbakestilles passordet fordi noen andre kom inn: app-passordene (WebDAV, synk) og ventende
      // koder for nye disker slettes også. Diskene som alt er koblet (Lager), beholdes.
      db.run('DELETE FROM app_passwords WHERE user_id = ?', u.id);
      db.run('DELETE FROM disk_codes WHERE user_id = ?', u.id);
      return true;
    });
    if (!brukt) throw new HttpError(400, 'Lenken er allerede brukt. Be om en ny hvis du trenger det.');
    sperre.nullstill(u.username);
    if (u.email) sperre.nullstill(u.email);
    ctx.log.info(`Glemt passord: «${u.username}» har laget nytt passord. Alle øktene og app-passordene er slettet.`);
    if (u.email && validEmail(u.email) && cloud()) {
      bakgrunn(tilCloud({ til: u.email, navn: u.name || u.username, hva: 'endret', lenke: `${base(req)}/` }).then((r) => {
        if (!r.sent) ctx.log.warn(`Glemt passord: kvitteringen til «${u.username}» ble ikke sendt (${r.reason})`);
      }));
    }
    return { ok: true, brukernavn: u.username };
  });

  // ---------- administrasjon ----------
  f.post('/api/admin/users/:id/tilbakestill', async (req) => {
    const me = requireAdmin(req);
    const u = db.get<UserRow>('SELECT * FROM users WHERE id = ?', (req.params as { id: string }).id);
    if (!u) throw new HttpError(404, 'Brukeren finnes ikke');
    if (u.disabled) throw new HttpError(400, 'Brukeren er sperret');
    if (!u.email || !validEmail(u.email)) throw new HttpError(400, 'Brukeren har ingen e-postadresse');
    if (!cloud()) throw new HttpError(409, 'Serveren er ikke koblet til Skjold Cloud, så den kan ikke sende e-post');
    const email = await sendLenke(u, req, `administratoren «${me.username}»`);
    return { email };
  });
}
