import { randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { App } from './app.js';
import { hashPassword, passwordProblem, safeEqual, sha256, validEmail, type Innloggingssperre, type UserRow } from './auth.js';
import type { CloudSetting } from './cloud.js';
import { getSetting } from './context.js';
import { one } from './db.js';
import { HttpError, baseUrl, needUuid, requireAdmin } from './http.js';

/**
 * «Glemt passordet?» (Skjold Post). Gjelder brukernes egne passord i Bilder; Skjold-kontoen har ikke passord.
 * Samme flyt som Drive (`drive/server/src/glemt.ts`) og spesifikasjonen i `docs/SKJOLD_POST.md`:
 *
 * - `GET /api/auth/glemt` → `{tilgjengelig}`: serveren er koblet til Skjold Cloud og kan sende e-post.
 * - `POST /api/auth/glemt {bruker_eller_epost}`: alltid samme svar etter like lang tid. Har brukeren en ekte e-post og
 *   serveren er koblet, lages en engangsnøkkel (32 tilfeldige byte, bare sha256 lagres, 30 minutter, eldre slettes), og
 *   Skjold Cloud sender lenken `<server>/tilbakestill?t=…`. Ellers sendes ingenting, og det står i loggen.
 * - `POST /api/auth/tilbakestill/sjekk {t}` og `POST /api/auth/tilbakestill {t, passord}`: nytt passord, alle øktene
 *   logges ut, innloggingssperren nullstilles, og kvitteringen «Passordet ditt er endret» sendes.
 * - `POST /api/admin/users/:id/tilbakestill` (admin): «Send lenke for nytt passord».
 */

export const GYLDIG_MIN = 30;
const SVAR_MS = 350;

/** Bakgrunnsjobbene som ikke er ferdige ennå (testene venter på dem). */
export const ventende = new Set<Promise<unknown>>();
function bakgrunn(p: Promise<unknown>) {
  const q = p.catch(() => undefined).finally(() => ventende.delete(q));
  ventende.add(q);
}

/** Enkel teller per nøkkel i et tidsvindu. */
export class Teller {
  private m = new Map<string, number[]>();
  constructor(private maks: number, private vinduMs: number) {}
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
  full(nøkkel: string, nå = Date.now()): boolean {
    return (this.m.get(nøkkel) ?? []).filter((t) => nå - t < this.vinduMs).length >= this.maks;
  }
}

const vent = (ms: number) => new Promise((r) => setTimeout(r, ms));
const mask = (e: string) => {
  const [l, d] = e.split('@');
  return d ? `${(l ?? '').slice(0, 1)}***@${d}` : '***';
};
/** Brukere fra «Logg inn med Skjold» uten e-post får en plassholder (`<sub>@skjold`). Den kan ikke få e-post. */
const ekteEpost = (e: string | null | undefined): e is string => validEmail(e) && /@[^@]+\.[^@]+$/.test(e) && !/@skjold$/i.test(e);

type Svar = { sent: true } | { sent: false; reason: string };
type Rad = { token_hash: string; user_id: string; expires_at: Date; used_at: Date | null };

export function glemtRoutes(f: FastifyInstance, app: App, sperre: Innloggingssperre) {
  const { ctx } = app;
  const { sql } = ctx;
  const perIp = new Teller(10, 3600_000);
  const perKonto = new Teller(5, 3600_000);
  const perIpKonto = new Teller(3, 15 * 60_000);
  const feilPerIp = new Teller(20, 3600_000);

  const cloud = async () => {
    const s = await getSetting<CloudSetting>(sql, 'cloud');
    return s?.server_id && s.server_secret ? s : null;
  };
  const base = (req: FastifyRequest) => (ctx.config.publicUrl ?? app.cloud.publicUrl() ?? baseUrl(req)).replace(/\/+$/, '');

  async function tilCloud(body: Record<string, unknown>): Promise<Svar> {
    const s = await cloud();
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

  async function lagNøkkel(userId: string): Promise<string> {
    const t = randomBytes(32).toString('base64url');
    await sql.tx(async (q) => {
      await q.query(`DELETE FROM password_resets WHERE user_id = $1 OR expires_at < now() - interval '1 day'`, [userId]);
      await q.query(`INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(mins => $3::int))`, [sha256(t), userId, GYLDIG_MIN]);
    });
    return t;
  }

  async function sendLenke(u: UserRow, req: FastifyRequest, hvem: string): Promise<Svar> {
    if (!ekteEpost(u.email)) {
      ctx.log.warn(`Glemt passord (${hvem}): brukeren ${u.id} har ingen e-postadresse – ingenting sendt. Administratoren kan sette et nytt passord.`);
      return { sent: false, reason: 'no_email' };
    }
    if (!(await cloud())) {
      ctx.log.warn(`Glemt passord (${hvem}): serveren er ikke koblet til Skjold Cloud – ingen e-post til ${mask(u.email)}. Administratoren kan sette et nytt passord.`);
      return { sent: false, reason: 'not_paired' };
    }
    const t = await lagNøkkel(u.id);
    const r = await tilCloud({ til: u.email, navn: u.name || undefined, lenke: `${base(req)}/tilbakestill?t=${t}`, utloper_min: GYLDIG_MIN });
    if (r.sent) ctx.log.info(`Glemt passord (${hvem}): lenke sendt til ${mask(u.email)}`);
    else ctx.log.warn(`Glemt passord (${hvem}): e-posten til ${mask(u.email)} ble ikke sendt (${r.reason})`);
    return r;
  }

  async function finnNøkkel(req: FastifyRequest, t: unknown) {
    const ugyldig = (msg: string) => {
      feilPerIp.tell(req.ip);
      return new HttpError(400, msg);
    };
    if (feilPerIp.full(req.ip)) throw new HttpError(429, 'For mange forsøk. Prøv igjen senere.');
    if (typeof t !== 'string' || t.length < 20 || t.length > 100) throw ugyldig('Lenken er ugyldig. Be om en ny.');
    const h = sha256(t);
    const row = await one<Rad>(sql, 'SELECT * FROM password_resets WHERE token_hash = $1', [h]);
    if (!row || !safeEqual(row.token_hash, h)) throw ugyldig('Lenken er ugyldig. Be om en ny.');
    if (row.used_at) throw ugyldig('Lenken er allerede brukt. Be om en ny hvis du trenger det.');
    if (new Date(row.expires_at).getTime() < Date.now()) throw ugyldig('Lenken er utløpt. Be om en ny.');
    const u = await one<UserRow>(sql, 'SELECT * FROM users WHERE id = $1', [row.user_id]);
    if (!u || u.is_disabled) throw ugyldig('Lenken er ugyldig. Be om en ny.');
    return { row, u };
  }

  f.get('/api/auth/glemt', async () => ({ tilgjengelig: Boolean(await cloud()) }));

  f.post('/api/auth/glemt', async (req) => {
    const t0 = Date.now();
    const b = (req.body ?? {}) as { bruker_eller_epost?: string; email?: string };
    const login = String(b.bruker_eller_epost ?? b.email ?? '').trim().slice(0, 200);
    if (!login) throw new HttpError(400, 'Skriv e-postadressen');
    const k = login.toLowerCase();
    if (!perIp.tell(req.ip) || !perIpKonto.tell(`${req.ip}|${k}`) || !perKonto.tell(k)) {
      throw new HttpError(429, 'For mange forespørsler. Prøv igjen senere.');
    }
    bakgrunn((async () => {
      const u = await one<UserRow>(sql, 'SELECT * FROM users WHERE lower(email) = lower($1)', [login]);
      if (!u) return ctx.log.info('Glemt passord: ingen bruker med den e-postadressen – ingenting sendt');
      if (u.is_disabled) return ctx.log.warn(`Glemt passord: brukeren ${u.id} er sperret – ingenting sendt`);
      await sendLenke(u, req, `fra ${req.ip}`);
    })());
    await vent(Math.max(0, SVAR_MS - (Date.now() - t0)) + Math.floor(Math.random() * 50));
    return { ok: true, melding: 'Hvis kontoen finnes, har vi sendt en e-post med en lenke for å lage nytt passord.' };
  });

  f.post('/api/auth/tilbakestill/sjekk', async (req) => {
    const { u, row } = await finnNøkkel(req, (req.body as { t?: string } | undefined)?.t);
    return { ok: true, epost: u.email, navn: u.name || u.email, har_passord: Boolean(u.password_hash), utloper: new Date(row.expires_at).getTime() };
  });

  f.post('/api/auth/tilbakestill', async (req) => {
    const b = (req.body ?? {}) as { t?: string; passord?: string; password?: string };
    const passord = b.passord ?? b.password;
    const { u, row } = await finnNøkkel(req, b.t);
    const pp = passwordProblem(passord);
    if (pp) throw new HttpError(400, pp);
    const hash = await hashPassword(passord!);
    const brukt = await sql.tx(async (q) => {
      // Bare én forespørsel kan bruke nøkkelen.
      const r = await q.query('UPDATE password_resets SET used_at = now() WHERE token_hash = $1 AND used_at IS NULL RETURNING token_hash', [row.token_hash]);
      if (!r.length) return false;
      await q.query('DELETE FROM password_resets WHERE user_id = $1 AND token_hash <> $2', [u.id, row.token_hash]);
      await q.query('UPDATE users SET password_hash = $2 WHERE id = $1', [u.id, hash]);
      await q.query('DELETE FROM sessions WHERE user_id = $1', [u.id]);   // logger ut overalt (Godkjenn-nøklene følger med)
      return true;
    });
    if (!brukt) throw new HttpError(400, 'Lenken er allerede brukt. Be om en ny hvis du trenger det.');
    sperre.nullstill(u.email);
    ctx.log.info(`Glemt passord: brukeren ${u.id} har laget nytt passord. Alle øktene er logget ut.`);
    if (ekteEpost(u.email) && (await cloud())) {
      bakgrunn(tilCloud({ til: u.email, navn: u.name || undefined, hva: 'endret', lenke: `${base(req)}/` }).then((r) => {
        if (!r.sent) ctx.log.warn(`Glemt passord: kvitteringen til ${mask(u.email)} ble ikke sendt (${r.reason})`);
      }));
    }
    return { ok: true, epost: u.email };
  });

  f.post('/api/admin/users/:id/tilbakestill', async (req) => {
    const me = requireAdmin(req);
    const u = await one<UserRow>(sql, 'SELECT * FROM users WHERE id = $1', [needUuid((req.params as { id: string }).id)]);
    if (!u) throw new HttpError(404, 'Brukeren finnes ikke');
    if (u.is_disabled) throw new HttpError(400, 'Brukeren er sperret');
    if (!ekteEpost(u.email)) throw new HttpError(400, 'Brukeren har ingen e-postadresse');
    if (!(await cloud())) throw new HttpError(409, 'Serveren er ikke koblet til Skjold Cloud, så den kan ikke sende e-post');
    return { email: await sendLenke(u, req, `administratoren ${mask(me.email)}`) };
  });
}
