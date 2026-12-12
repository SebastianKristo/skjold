import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { App } from './app.js';
import { resolveRow } from './access.js';
import { hashPassword, validEmail, type UserRow } from './auth.js';
import type { CloudSetting } from './cloud.js';
import { HttpError, requireUser, str } from './http.js';
import { ROOT_ID } from './store.js';
import type { ShareRow } from './routes/shares.js';
import { kontorLenke } from './kontor/index.js';

/**
 * Del med en e-postadresse (Skjold Post). Skjold Cloud sender e-posten fra skjold-lab.com via Proton Mail; Drive sender
 * bare navn, tittel, lenke og en kort melding til `POST /api/cloud/epost/del` (se pult-forsterker skjold/sky/README.md).
 *
 * - Har adressen en bruker på serveren: vanlig deling med brukeren, og lenken går til «Delt med meg».
 * - Ellers: en ny delelenke for denne mottakeren (valgfritt passord og utløp), som sendes på e-post. Hver mottaker får sin
 *   egen lenke, så den kan stoppes alene.
 *
 * Svar: `{share, email: {sent, reason?}}`. Delingen lages selv om e-posten ikke går (ikke koblet til Skjold Cloud, Skjold
 * Post ikke satt opp, avmeldt …); da viser appen lenken så brukeren kan sende den selv.
 */
export type EmailResult = { sent: true } | { sent: false; reason: string };

/** Koblingen til Skjold Cloud, lest rett fra innstillingene (samme nøkkel som `Cloud`, «cloud»). */
const cloudSetting = (app: App) => {
  const s = app.ctx.db.getSetting<CloudSetting>('cloud');
  return s?.server_id && s.server_secret ? s : null;
};

export async function sendShareEmail(
  app: App,
  body: { til: string; fra_navn: string; tittel: string; lenke: string; melding?: string; har_passord?: boolean; utloper?: number | null },
): Promise<EmailResult> {
  const s = cloudSetting(app);
  if (!s) return { sent: false, reason: 'not_paired' };
  try {
    const r = await app.ctx.fetch(`${s.url}/api/cloud/epost/del`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Basic ${Buffer.from(`${s.server_id}:${s.server_secret}`).toString('base64')}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    const j = (await r.json().catch(() => ({}))) as { sendt?: boolean; grunn?: string; error?: string; error_description?: string };
    if (r.ok && j.sendt) return { sent: true };
    const reason = j.grunn ?? (r.status === 429 ? 'rate_limited' : r.status === 401 ? 'not_paired' : r.status === 400 ? 'link_not_allowed' : j.error ?? `http_${r.status}`);
    app.ctx.log.warn(`Skjold Post: e-posten om delingen ble ikke sendt (${reason})`);
    return { sent: false, reason };
  } catch (e) {
    app.ctx.log.warn(`Skjold Post: fikk ikke kontakt med Skjold Cloud (${(e as Error).message})`);
    return { sent: false, reason: 'unreachable' };
  }
}

function parseExpiry(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Date.parse(String(v));
  if (!Number.isFinite(n)) throw new HttpError(400, 'Ugyldig utløpsdato');
  return n;
}

export function epostRoutes(f: FastifyInstance, app: App) {
  const { db, store } = app.ctx;

  /**
   * `POST /api/shares/email {path|id, email, role?, message?, dager?, expires_at?, password?, allow_upload?}`
   * → `{share, invitasjon?, url, email: {sent, via?} | {sent: false, reason}}`. Se docs/epost.md.
   */
  f.post('/api/shares/email', async (req: FastifyRequest) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const email = str(b.email)?.trim().toLowerCase();
    if (!validEmail(email)) throw new HttpError(400, 'Skriv en gyldig e-postadresse');
    const row = resolveRow(store, u, b);
    if (row.id === ROOT_ID) throw new HttpError(400, 'Du kan ikke dele hele Min Drive. Del en mappe.');
    if (row.owner_id !== u.id) throw new HttpError(403, 'Bare eieren kan dele');
    // «Kan kommentere» gjelder i Skjold Kontor (i Drive er det som «Kan se»).
    const role = b.role === 'editor' ? 'editor' : b.role === 'commenter' ? 'commenter' : 'viewer';
    const message = str(b.message)?.trim().slice(0, 500) || undefined;
    const expires = parseExpiry(b.expires_at);
    const now = Date.now();
    const other = db.get<UserRow>('SELECT * FROM users WHERE lower(email) = ? AND disabled = 0', email);
    if (other?.id === u.id) throw new HttpError(400, 'Du eier allerede filen');

    if (other) {
      // En bruker på serveren: vanlig deling, og lenken går til «Delt med meg» (eller rett til Kontor).
      let share: ShareRow;
      const existing = db.get<ShareRow>(`SELECT * FROM shares WHERE file_id = ? AND kind = 'user' AND user_id = ?`, row.id, other.id);
      if (existing) {
        db.run('UPDATE shares SET role = ? WHERE id = ?', role, existing.id);
        share = { ...existing, role };
      } else {
        const id = randomUUID();
        db.run(`INSERT INTO shares (id, file_id, owner_id, kind, user_id, role, expires_at, created_at) VALUES (?, ?, ?, 'user', ?, ?, ?, ?)`,
          id, row.id, u.id, other.id, role, expires, now);
        share = db.get<ShareRow>('SELECT * FROM shares WHERE id = ?', id)!;
      }
      const base = app.gjester.base(req);
      const link = await kontorLenke(app, row, `${base}/delt-med-meg`, { bruker: true, driveBase: base });
      store.events.emit('change', u.id);
      const result = await app.gjester.epost(u, { til: email, row, role, melding: message, lenke: link, utloper: expires });
      return { share: app.shares.view(share, req), email: result, url: link };
    }

    // En gjest uten konto: en invitasjon med egen lenke (/g/<nøkkel>), navnet skrives inn når lenken åpnes.
    const pw = str(b.password);
    const { inv, share } = await app.gjester.lag(req, u, row, {
      email, role, melding: message, dager: b.dager, expires_at: expires,
      allow_upload: b.allow_upload === true, password_hash: pw ? await hashPassword(pw) : null,
    });
    const link = app.gjester.lenke(req, inv);
    store.events.emit('change', u.id);
    const result = await app.gjester.send(req, u, inv, row, link);
    return { share: app.shares.view(share, req), invitasjon: app.gjester.view(db.get('SELECT * FROM invitasjoner WHERE id = ?', inv.id)!), email: result, url: link };
  });
}
