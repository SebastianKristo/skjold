import type { FastifyInstance } from 'fastify';
import type { App } from '../app.js';
import { one } from '../db.js';
import { Innloggingssperre, sha256, sperretMelding, verifyPassword, type UserRow } from '../auth.js';
import { HttpError, requireUser } from '../http.js';
import { hashReservekode, nyeReservekoder, nyTotpHemmelighet, sjekkAndreFaktor, sjekkTotp, totpUri } from '../tofaktor.js';

/**
 * Tofaktor med kode (TOTP) for brukeren selv: `GET /api/me/2fa`, oppsett (`setup` → `enable`), `disable` og nye
 * reservekoder. Innloggingen (`POST /api/auth/login`) ber om koden når den er på. Se bilder/docs/KONTRAKT.md.
 */
export function tofaktorRoutes(f: FastifyInstance, app: App) {
  const { ctx, totp } = app;
  const { sql } = ctx;
  const sperre = new Innloggingssperre({ hva: 'tofaktor', logg: (m) => ctx.log.warn(m) });
  const hent = async (id: string) => (await one<UserRow>(sql, 'SELECT * FROM users WHERE id = $1', [id]))!;

  /** Bekreft med en kode (fra appen eller en reservekode) eller passordet. Sperre mot gjetting. */
  async function bekreft(ip: string, u: UserRow, b: { code?: unknown; password?: unknown }) {
    const key = `2fa:${u.id}`;
    const vent = sperre.vent(ip, key);
    if (vent > 0) throw new HttpError(429, sperretMelding(vent), { retry_after: Math.ceil(vent / 1000) });
    let ok = false;
    if (typeof b.code === 'string' && b.code.trim()) ok = (await sjekkAndreFaktor(sql, totp, u, b.code)) !== null;
    else if (typeof b.password === 'string' && b.password && u.password_hash) ok = await verifyPassword(u.password_hash, b.password);
    else throw new HttpError(400, 'Skriv koden fra autentiseringsappen eller passordet ditt');
    if (!ok) {
      sperre.feilet(ip, key);
      throw new HttpError(401, typeof b.code === 'string' && b.code.trim() ? 'Feil kode' : 'Feil passord');
    }
    sperre.lyktes(ip, key);
  }

  f.get('/api/me/2fa', async (req) => {
    const u = await hent(requireUser(req).id);
    return { enabled: Boolean(u.totp_secret), recovery_left: (u.totp_recovery ?? []).length, has_password: Boolean(u.password_hash) };
  });

  /**
   * Start oppsettet: ny hemmelighet (vises én gang, som tekst og `otpauth://`-adresse til QR-koden). Den gjelder først
   * når `enable` har fått en riktig kode. Krever passordet når kontoen har et.
   */
  f.post('/api/me/2fa/setup', async (req) => {
    const u = await hent(requireUser(req).id);
    if (!u.password_hash) throw new HttpError(400, 'Tofaktor gjelder innlogging med passord. Kontoen din logger inn med Skjold, som har sin egen tofaktor.');
    if (u.totp_secret) throw new HttpError(400, 'Tofaktor er allerede på');
    const b = (req.body ?? {}) as { password?: unknown };
    await bekreft(req.ip, u, { password: b.password ?? '' });
    const secret = nyTotpHemmelighet();
    await sql.query('UPDATE users SET totp_pending = $2 WHERE id = $1', [u.id, totp.krypter(secret)]);
    return { secret, uri: totpUri(secret, u.email) };
  });

  /** Slå på: {code} fra autentiseringsappen. Gir reservekodene (vises bare nå). */
  f.post('/api/me/2fa/enable', async (req) => {
    const u = await hent(requireUser(req).id);
    if (u.totp_secret) throw new HttpError(400, 'Tofaktor er allerede på');
    const pending = totp.dekrypter(u.totp_pending);
    if (!pending) throw new HttpError(400, 'Start oppsettet på nytt');
    const vent = sperre.vent(req.ip, `2fa:${u.id}`);
    if (vent > 0) throw new HttpError(429, sperretMelding(vent), { retry_after: Math.ceil(vent / 1000) });
    const step = sjekkTotp(pending, String(((req.body ?? {}) as { code?: unknown }).code ?? ''));
    if (step === null) {
      sperre.feilet(req.ip, `2fa:${u.id}`);
      throw new HttpError(401, 'Feil kode. Sjekk at klokka på telefonen stemmer, og prøv neste kode.');
    }
    sperre.lyktes(req.ip, `2fa:${u.id}`);
    const koder = nyeReservekoder();
    await sql.query(
      'UPDATE users SET totp_secret = totp_pending, totp_pending = NULL, totp_last = $2, totp_recovery = $3 WHERE id = $1',
      [u.id, step, koder.map(hashReservekode)],
    );
    // Andre økter (de som ikke har vist koden) logges ut.
    if (req.token) await sql.query('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [u.id, sha256(req.token)]);
    return { enabled: true, recovery_codes: koder };
  });

  /** Slå av: {code} (eller en reservekode) eller {password}. */
  f.post('/api/me/2fa/disable', async (req) => {
    const u = await hent(requireUser(req).id);
    if (!u.totp_secret) return { enabled: false };
    await bekreft(req.ip, u, (req.body ?? {}) as { code?: unknown; password?: unknown });
    await sql.query(`UPDATE users SET totp_secret = NULL, totp_pending = NULL, totp_last = 0, totp_recovery = '{}' WHERE id = $1`, [u.id]);
    return { enabled: false };
  });

  /** Nye reservekoder (de gamle slutter å virke): {code} eller {password}. */
  f.post('/api/me/2fa/recovery', async (req) => {
    const u = await hent(requireUser(req).id);
    if (!u.totp_secret) throw new HttpError(400, 'Tofaktor er ikke på');
    await bekreft(req.ip, u, (req.body ?? {}) as { code?: unknown; password?: unknown });
    const koder = nyeReservekoder();
    await sql.query('UPDATE users SET totp_recovery = $2 WHERE id = $1', [u.id, koder.map(hashReservekode)]);
    return { recovery_codes: koder };
  });
}
