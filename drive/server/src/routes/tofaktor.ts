import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { App } from '../app.js';
import {
  Innloggingssperre, hashRecovery, meUser, newRecoveryCodes, newTotpSecret, reserveIgjen, sjekkAndreFaktor, sperretMelding, totpUri,
  verifyPassword, verifyTotp, type UserRow,
} from '../auth.js';
import { HttpError, requireUser } from '../http.js';

/**
 * Tofaktor med kode (TOTP) for innlogging med passord. Se drive/docs/KONTRAKT.md («Tofaktor»).
 *
 * 1. `POST /api/me/2fa/setup` lager en ventende hemmelighet og gir den (og otpauth-adressen til QR-koden) én gang.
 * 2. `POST /api/me/2fa/enable {code, password}` slår det på og gir reservekodene (vises bare her).
 * Etterpå trenger `POST /api/auth/login` også `code`. Passkey, «Logg inn med Skjold» og app-passord (WebDAV) er
 * egne innlogginger og påvirkes ikke. Hemmeligheten er aldri med i andre svar.
 */
export function tofaktorRoutes(f: FastifyInstance, app: App) {
  const { db } = app.ctx;
  const sperre = new Innloggingssperre({ hva: 'Drive tofaktor', logg: (m) => app.ctx.log.warn(m) });
  const fersk = (id: string) => db.get<UserRow>('SELECT * FROM users WHERE id = ?', id)!;

  /** Bare med en ekte økt (ikke tjenestetoken), og med en fersk rad fra databasen. */
  const meg = (req: FastifyRequest) => {
    const u = requireUser(req);
    if (!req.token || !u.session_pub) throw new HttpError(401, 'Du må logge inn');
    return { ...fersk(u.id), session_skjold: u.session_skjold, session_device: u.session_device, session_pub: u.session_pub };
  };

  /** Gjetting av koder (og passord) her har sin egen sperre per bruker. */
  const sjekkSperre = (req: FastifyRequest, u: UserRow) => {
    const vent = sperre.vent(req.ip, u.id);
    if (vent > 0) throw new HttpError(429, sperretMelding(vent), { retry_after: Math.ceil(vent / 1000) });
  };
  const passordOk = async (req: FastifyRequest, u: UserRow, password: unknown) => {
    if (await verifyPassword(u.password_hash, String(password ?? ''))) return;
    sperre.feilet(req.ip, u.id);
    throw new HttpError(403, 'Feil passord');
  };
  const kodeOk = (req: FastifyRequest, u: UserRow, code: unknown) => {
    if (sjekkAndreFaktor(db, u.id, String(code ?? ''))) return;
    sperre.feilet(req.ip, u.id);
    throw new HttpError(403, 'Feil kode. Bruk koden som står i appen nå, eller en reservekode.');
  };

  f.get('/api/me/2fa', async (req) => {
    const u = meg(req);
    return { enabled: Boolean(u.totp_secret), recovery_left: u.totp_secret ? reserveIgjen(u) : 0, has_password: Boolean(u.password_hash) };
  });

  f.post('/api/me/2fa/setup', async (req) => {
    const u = meg(req);
    if (u.totp_secret) throw new HttpError(409, 'Tofaktor er allerede på');
    if (!u.password_hash) throw new HttpError(400, 'Tofaktor gjelder innlogging med passord. Lag et passord først.');
    const secret = newTotpSecret();
    db.run('UPDATE users SET totp_pending = ? WHERE id = ?', secret, u.id);
    // Hemmeligheten vises bare her, så den kan legges inn i autentiseringsappen (QR-kode eller for hånd).
    return { secret, uri: totpUri(secret, u.email || u.username) };
  });

  f.post('/api/me/2fa/enable', async (req) => {
    const u = meg(req);
    const b = (req.body ?? {}) as { code?: string; password?: string };
    if (u.totp_secret) throw new HttpError(409, 'Tofaktor er allerede på');
    if (!u.totp_pending) throw new HttpError(400, 'Start oppsettet på nytt');
    sjekkSperre(req, u);
    await passordOk(req, u, b.password);
    const step = verifyTotp(u.totp_pending, String(b.code ?? ''));
    if (step === null) {
      sperre.feilet(req.ip, u.id);
      throw new HttpError(400, 'Koden stemmer ikke. Sjekk at klokka på telefonen går riktig, og prøv den nyeste koden.');
    }
    sperre.lyktes(req.ip, u.id);
    const codes = newRecoveryCodes();
    const r = db.run(
      'UPDATE users SET totp_secret = totp_pending, totp_pending = NULL, totp_last = ?, totp_recovery = ? WHERE id = ? AND totp_pending = ?',
      step, JSON.stringify(codes.map(hashRecovery)), u.id, u.totp_pending,
    );
    if (!r.changes) throw new HttpError(409, 'Start oppsettet på nytt');
    app.ctx.log.info(`Tofaktor: ${u.username} slo på tofaktor`);
    return { recovery_codes: codes, user: meUser(db, { ...fersk(u.id), session_skjold: u.session_skjold }) };
  });

  f.post('/api/me/2fa/disable', async (req) => {
    const u = meg(req);
    const b = (req.body ?? {}) as { code?: string; password?: string };
    if (!u.totp_secret) return { ok: true, user: meUser(db, u) };
    sjekkSperre(req, u);
    await passordOk(req, u, b.password);
    kodeOk(req, u, b.code);
    sperre.lyktes(req.ip, u.id);
    db.run('UPDATE users SET totp_secret = NULL, totp_pending = NULL, totp_last = 0, totp_recovery = NULL WHERE id = ?', u.id);
    app.ctx.log.info(`Tofaktor: ${u.username} slo av tofaktor`);
    return { ok: true, user: meUser(db, { ...fersk(u.id), session_skjold: u.session_skjold }) };
  });

  f.post('/api/me/2fa/recovery', async (req) => {
    const u = meg(req);
    const b = (req.body ?? {}) as { code?: string; password?: string };
    if (!u.totp_secret) throw new HttpError(400, 'Tofaktor er ikke på');
    sjekkSperre(req, u);
    await passordOk(req, u, b.password);
    kodeOk(req, u, b.code);
    sperre.lyktes(req.ip, u.id);
    const codes = newRecoveryCodes();
    db.run('UPDATE users SET totp_recovery = ? WHERE id = ?', JSON.stringify(codes.map(hashRecovery)), u.id);
    return { recovery_codes: codes };
  });
}
