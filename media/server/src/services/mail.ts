import { randomInt, createHash } from 'node:crypto';
import { lesSmtpUrl, sendSmtp, adresse, type SmtpOppsett } from './smtp.js';
import { get, run, db, all } from '../db.js';
import { badRequest } from '../util/misc.js';
import { onAlert } from '../admin/alerts.js';
import { onLibraryChanged } from '../libraryChanges.js';
import { options } from './options.js';
import type { FastifyInstance } from 'fastify';
export interface EpostOppsett {
  smtp: SmtpOppsett;
  fra: string;
  svarTil?: string;
}

/** `SKJOLD_EPOST_SMTP_URL`, `SKJOLD_EPOST_FRA` og `SKJOLD_EPOST_SVAR_TIL`. Uten gyldig oppsett: null. */
export function lesEpostOppsett(env: Record<string, string | undefined> = process.env): EpostOppsett | null {
  const host = env.SMTP_HOST?.trim(),
    port = Number(env.SMTP_PORT || 587);
  const legacy =
    env.STUDIO_PRIVATE === '1' &&
    host &&
    /^[a-z0-9.-]+$/i.test(host) &&
    Number.isInteger(port) &&
    port > 0 &&
    port <= 65535 &&
    env.SMTP_USER &&
    env.SMTP_PASS
      ? (port === 465 ? 'smtps' : 'smtp') +
        '://' +
        encodeURIComponent(env.SMTP_USER) +
        ':' +
        encodeURIComponent(env.SMTP_PASS) +
        '@' +
        host +
        ':' +
        port
      : undefined;
  const smtp = lesSmtpUrl(env.SKJOLD_EPOST_SMTP_URL || legacy);
  if (!smtp) return null;
  const fraEnv = env.SKJOLD_EPOST_FRA?.trim();
  const fra = fraEnv || (smtp.bruker && /@/.test(smtp.bruker) ? `Skjold <${smtp.bruker}>` : '');
  if (!fra || /[\r\n]/.test(fra) || !/^[^\s@<>]+@[^\s@<>]+$/.test(adresse(fra))) return null;
  const svarTil = env.SKJOLD_EPOST_SVAR_TIL?.trim() || undefined;
  return { smtp, fra, svarTil: svarTil && !/[\r\n]/.test(svarTil) ? svarTil : undefined };
}

export async function send(til: string, emne: string, tekst: string) {
  const conf = lesEpostOppsett();
  if (!conf || !options().email) throw badRequest('E-post er ikke aktivert på serveren');
  const safe = tekst.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  try {
    await sendSmtp(conf.smtp, {
      fra: conf.fra,
      svarTil: conf.svarTil,
      til,
      emne: 'Skjold Media – ' + emne,
      tekst,
      html: '<h2>Skjold Media</h2><p>' + safe + '</p>',
    });
  } catch {
    throw badRequest('Sending mislyktes. Kontroller avsender og SMTP-oppsett.');
  }
}

type Recipient = { user_id: string; email: string; news: number; errors: number };
const pending = new Map<string, { email: string; hash: string; time: number; tries: number }>();
const digest = (code: string) => createHash('sha256').update(code).digest('hex');
export function registerMail(app: FastifyInstance) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS media_mail(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,email TEXT NOT NULL,news INTEGER DEFAULT 0,errors INTEGER DEFAULT 0)'
  );
  const current = (id: string) => get<Recipient>('SELECT * FROM media_mail WHERE user_id=?', id);
  app.get('/api/me/media-mail', async (req) => {
    const row = current(req.user.id);
    return {
      available: !!lesEpostOppsett() && options().email,
      email: row?.email ?? '',
      news: !!row?.news,
      errors: !!row?.errors,
      admin: req.user.isAdmin,
    };
  });
  app.post<{ Body: { email: string } }>('/api/me/media-mail/code', async (req) => {
    const id = req.user.id,
      email = req.body?.email;
    if (
      req.user.isKid ||
      typeof email !== 'string' ||
      email.length > 254 ||
      !/^[a-z0-9_.+%-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)
    )
      throw badRequest('Sjekk e-postadressen');
    if (Date.now() - (pending.get(id)?.time ?? 0) < 60000) throw badRequest('Vent ett minutt før neste kode');
    const code = String(randomInt(100000, 1000000));
    pending.set(id, { email, hash: digest(code), time: Date.now(), tries: 0 });
    await send(
      email,
      'Bekreft e-postadressen',
      'Koden er ' + code + '. Den er gyldig i ti minutter. Hvis du ikke ba om en kode, kan du se bort fra meldingen.'
    );
    return { ok: true };
  });
  app.put<{ Body: { code?: string; news: boolean; errors: boolean; remove?: boolean } }>(
    '/api/me/media-mail',
    async (req) => {
      const id = req.user.id,
        b = req.body;
      if (b?.remove === true) {
        pending.delete(id);
        run('DELETE FROM media_mail WHERE user_id=?', id);
        return { ok: true };
      }
      if (req.user.isKid || typeof b?.news !== 'boolean' || typeof b.errors !== 'boolean') throw badRequest('Ugyldig valg');
      let email = current(id)?.email;
      if (b.code || !email) {
        const p = pending.get(id);
        if (!p || Date.now() - p.time > 600000 || ++p.tries > 5 || typeof b.code !== 'string' || p.hash !== digest(b.code))
          throw badRequest('Feil eller utløpt kode');
        email = p.email;
      }
      pending.delete(id);
      run(
        'INSERT OR REPLACE INTO media_mail(user_id,email,news,errors) VALUES(?,?,?,?)',
        id,
        email,
        +b.news,
        +(b.errors && !!req.user.isAdmin)
      );
      return { ok: true };
    }
  );
  const last = new Map<string, number>();
  async function broadcast(kind: 'errors' | 'additions') {
    const cfg = options();
    if (!cfg.email || !cfg[kind] || Date.now() - (last.get(kind) ?? 0) < 3600000) return;
    last.set(kind, Date.now());
    const err = kind === 'errors';
    const rows = all<Recipient>(
      'SELECT DISTINCT email FROM media_mail JOIN users ON users.id=media_mail.user_id WHERE users.active=1 AND users.is_kid=0 AND ' +
        (err ? 'errors=1 AND is_admin=1' : 'news=1')
    );
    for (const row of rows)
      await send(
        row.email,
        err ? 'Servervarsel' : 'Biblioteket er oppdatert',
        err ? 'En feil er registrert. Se Varsler i administratorpanelet.' : 'Åpne Media for å se hva som er nytt.'
      ).catch(() => app.log.warn('E-postvarsel ble ikke sendt'));
  }
  const off = onAlert((level) => {
    if (level === 'error') void broadcast('errors');
  });
  const stop = onLibraryChanged(({summary}) => {
    if (!summary || / nye?\b/.test(summary)) void broadcast('additions');
  });
  app.addHook('onClose', async () => {
    off();
    stop();
  });
}
