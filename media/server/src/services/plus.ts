import { admin, adult, clean } from './plusAccess.js';
import type { FastifyInstance } from 'fastify';
import { randomBytes, createHash } from 'node:crypto';
import { all, get, run, db, tx } from '../db.js';
import { createUser } from '../auth.js';
import { badRequest, forbidden, notFound, newId, now, HttpError } from '../util/misc.js';
import { shareShelf, resolveItems } from '../collections.js';
import { send } from './mail.js';
import { adresse } from './smtp.js';
import { recordAlert, alertCounts } from '../admin/alerts.js';
import { currentMbps } from '../admin/metrics.js';
import { listTasks } from '../tasks.js';
import { engineActive } from '../engine/state.js';
import { getSettings } from '../settings.js';
import { installCatalog } from './catalogTools.js';
import { installBooks } from './books.js';
import { nodeUrls } from './streamTicket.js';
import { jobKey } from './encode.js';
const digest = (s: string) => createHash('sha256').update(s).digest('hex');
const path = '/api/media-plus/';
const os = () => process.env.STUDIO_PRIVATE === '1';
function note(uid: string, action: string) {
  run('INSERT INTO plus_events(uid,action,at) VALUES(?,?,?)', uid, action, now());
  run('DELETE FROM plus_events WHERE id <= (SELECT MAX(id)-1000 FROM plus_events)');
}
function health() {
  return {
    at: now(),
    engine: engineActive() ? 'Jellyfin' : 'Media',
    mbps: currentMbps(),
    active: listTasks().filter((t) => t.status === 'running').length,
    alerts: alertCounts(),
    memoryMiB: Math.round(process.memoryUsage().rss / 1048576),
    uptime: Math.floor(process.uptime()),
  };
}
export function installPlus(app: FastifyInstance) {
  db.exec(`
 CREATE TABLE IF NOT EXISTS plus_events(id INTEGER PRIMARY KEY,uid TEXT,action TEXT,at TEXT);
 CREATE TABLE IF NOT EXISTS plus_keys(hash TEXT PRIMARY KEY,id TEXT UNIQUE,uid TEXT REFERENCES users(id) ON DELETE CASCADE,label TEXT,expires INTEGER);
 CREATE TABLE IF NOT EXISTS plus_invites(hash TEXT PRIMARY KEY,id TEXT UNIQUE,uid TEXT REFERENCES users(id) ON DELETE CASCADE,expires INTEGER);
 CREATE TABLE IF NOT EXISTS plus_issues(id TEXT PRIMARY KEY,uid TEXT REFERENCES users(id) ON DELETE CASCADE,item TEXT,title TEXT,category TEXT,message TEXT,status TEXT,answer TEXT,at TEXT);
 CREATE INDEX IF NOT EXISTS issue_user ON plus_issues(uid,at DESC);
 CREATE INDEX IF NOT EXISTS watched_latest ON user_data(user_id,last_played_at DESC) WHERE last_played_at IS NOT NULL;
 CREATE INDEX IF NOT EXISTS item_season_episode ON items(show_id,season_number,episode_number) WHERE type='episode';
 CREATE INDEX IF NOT EXISTS item_tmdb_type ON items(tmdb_id,type);
 CREATE INDEX IF NOT EXISTS item_title_lib ON items(library_id,type,sort_title COLLATE NOCASE);
 `);
  installCatalog(app);
  installBooks(app);
  app.get(path + 'health', async (r) => {
    const token = r.headers.authorization?.match(/^Bearer (sm_[a-f0-9]{64})$/)?.[1];
    if (
      r.user?.isKid ||
      (!r.user?.isAdmin &&
        (!token ||
          !get(
            'SELECT 1 FROM plus_keys k JOIN users u ON u.id=k.uid WHERE hash=? AND expires>? AND u.active=1 AND u.is_admin=1 AND u.is_kid=0',
            digest(token),
            Date.now()
          )))
    )
      throw forbidden('Krever statusnøkkel');
    return health();
  });
  app.get(path + 'admin', admin, async (r) => {
    const nodes = await Promise.all(
      nodeUrls()
        .slice(0, 16)
        .map(async (url) => {
          const start = Date.now();
          try {
            if (!jobKey()) throw Error();
            const resp = await fetch(url + '/capacity', {
              redirect: 'error',
              headers: { authorization: 'Bearer ' + jobKey() },
              signal: AbortSignal.timeout(1800),
            });
            if (!resp.ok) throw Error();
            const { busy, capacity } = (await resp.json()) as { busy: number; capacity: number };
            if (![busy, capacity].every(Number.isSafeInteger)) throw Error();
            return { url, busy, capacity, ms: Date.now() - start };
          } catch {
            return { url, ms: null };
          }
        })
    );
    return {
      health: health(),
      nodes,
      os: os(),
      keys: all('SELECT id,label,expires FROM plus_keys WHERE uid=? AND expires>?', r.user.id, Date.now()),
      invites: all('SELECT id,expires FROM plus_invites WHERE expires>?', Date.now()),
      events: all('SELECT action,at FROM plus_events ORDER BY id DESC LIMIT 60'),
    };
  });
  app.post<{ Body: { label: string } }>(path + 'keys', admin, async (r) => {
    const label = clean(r.body?.label, 60),
      token = 'sm_' + randomBytes(32).toString('hex');
    run('DELETE FROM plus_keys WHERE expires<=?', Date.now());
    run('INSERT INTO plus_keys VALUES(?,?,?,?,?)', digest(token), newId(), r.user.id, label, Date.now() + 90 * 86400000);
    note(r.user.id, 'Opprettet statusnøkkel');
    return { token };
  });
  app.delete<{ Params: { id: string } }>(path + 'keys/:id', admin, async (r) => {
    run('DELETE FROM plus_keys WHERE uid=? AND id=?', r.user.id, r.params.id);
    note(r.user.id, 'Tilbakekalte statusnøkkel');
    return { ok: true };
  });
  app.post<{ Body: { email: string } }>(path + 'invites', admin, async (r) => {
    if (os()) throw badRequest('Inviter via Skjold OS');
    const email = adresse(clean(r.body?.email, 254)),
      base = getSettings().remoteUrl?.trim();
    if (!base || !/^https:\/\//i.test(base)) throw badRequest('Angi offentlig HTTPS-adresse i serverinnstillingene først');
    const link = new URL(base);
    if (link.username || link.password || link.search || link.hash) throw badRequest('Ugyldig serveradresse');
    const code = randomBytes(32).toString('hex'),
      id = newId();
    run('DELETE FROM plus_invites WHERE expires<=?', Date.now());
    run('INSERT INTO plus_invites VALUES(?,?,?,?)', digest(code), id, r.user.id, Date.now() + 48 * 3600000);
    link.hash = 'invitasjon=' + code;
    try {
      await send(
        email,
        'Invitasjon',
        'Du er invitert til Skjold Media. Opprett konto innen 48 timer. Lenken kan brukes én gang.\n' + link.href
      );
    } catch (e) {
      run('DELETE FROM plus_invites WHERE id=?', id);
      throw e;
    }
    note(r.user.id, 'Sendte invitasjon');
    return { ok: true };
  });
  app.delete<{ Params: { id: string } }>(path + 'invites/:id', admin, async (r) => {
    run('DELETE FROM plus_invites WHERE id=?', r.params.id);
    note(r.user.id, 'Trakk tilbake invitasjon');
    return { ok: true };
  });
  app.post<{ Body: { code: string; username: string; password: string } }>(
    path + 'claim',
    { bodyLimit: 2048 },
    async (r) => {
      if (os()) throw forbidden('Bruk Skjold OS');
      const { code, username, password } = r.body ?? {};
      if (
        typeof code !== 'string' ||
        !/^[0-9a-f]{64}$/.test(code) ||
        typeof password !== 'string' ||
        password.length < 12 ||
        password.length > 200
      )
        throw badRequest('Velg et passord med minst 12 tegn');
      const name = clean(username, 60);
      if (/^os-/i.test(name)) throw badRequest('Velg et annet brukernavn');
      return tx(() => {
        const hash = digest(code);
        if (
          !get(
            'SELECT 1 FROM plus_invites i JOIN users u ON u.id=i.uid WHERE hash=? AND expires>? AND u.active=1 AND u.is_admin=1',
            hash,
            Date.now()
          )
        )
          throw badRequest('Invitasjonen er brukt eller utløpt');
        const uid = createUser(name, password, false);
        run('UPDATE users SET in_household=0 WHERE id=?', uid);
        run('DELETE FROM plus_invites WHERE hash=?', hash);
        note(uid, 'Opprettet konto fra invitasjon');
        return { ok: true };
      });
    }
  );
  app.get(path + 'desk', async (r) => {
    adult(r);
    const uid = r.user.id;
    return {
      reports: all(
        `SELECT id,item,title,category,message,status,answer,at FROM plus_issues WHERE uid=? OR ?=1 ORDER BY at DESC LIMIT 200`,
        uid,
        r.user.isAdmin ? 1 : 0
      ),
      shelves: all(
        'SELECT c.id,c.name,s.collection_id IS NOT NULL AS shared FROM user_collections c LEFT JOIN shared_shelves s ON c.id=s.collection_id WHERE c.user_id=? ORDER BY c.name',
        uid
      ),
    };
  });
  app.post<{ Body: { id: string; share: boolean } }>(path + 'share', async (r) => {
    adult(r);
    if (typeof r.body?.share !== 'boolean') throw badRequest('Velg deling');
    shareShelf(r.user.id, clean(r.body.id, 100), r.body.share);
    note(r.user.id, r.body.share ? 'Delte en samling' : 'Avsluttet deling');
    return { ok: true };
  });
  app.post<{ Body: { item: string; category: string; message: string } }>(path + 'issues', async (r) => {
    adult(r);
    const item = clean(r.body?.item, 100),
      category = clean(r.body?.category, 40),
      message = clean(r.body?.message, 1000);
    if (!['Bilde', 'Lyd', 'Undertekster', 'Feil utgave', 'Metadata', 'Annet'].includes(category))
      throw badRequest('Velg feiltype');
    if (
      get(
        'SELECT 1 FROM plus_issues WHERE uid=? AND at>? LIMIT 1 OFFSET 9',
        r.user.id,
        new Date(Date.now() - 3600000).toISOString()
      )
    )
      throw new HttpError(429, 'Vent før du sender flere meldinger');
    const [hit] = await resolveItems(r.user.id, [item]);
    if (!hit) throw notFound();
    run(
      "INSERT INTO plus_issues VALUES(?,?,?,?,?,?,'Åpen','',?)",
      newId(),
      r.user.id,
      item,
      hit.title,
      category,
      message,
      now()
    );
    recordAlert('warning', 'server', 'Ny feilrapport i Media · ' + category, { action: 'media-issue' });
    return { ok: true };
  });
  app.put<{ Params: { id: string }; Body: { status: string; answer: string } }>(path + 'issues/:id', admin, async (r) => {
    const status = clean(r.body?.status, 24),
      answer = clean(r.body?.answer, 1000);
    if (!['Åpen', 'Undersøkes', 'Løst'].includes(status)) throw badRequest('Ukjent status');
    if (!get('SELECT 1 FROM plus_issues WHERE id=?', r.params.id)) throw notFound();
    run('UPDATE plus_issues SET status=?,answer=?,at=? WHERE id=?', status, answer, now(), r.params.id);
    note(r.user.id, 'Feilrapport · ' + status);
    return { ok: true };
  });
  const sample = randomBytes(512 * 1024);
  app.get(path + 'speed', async (_r, reply) =>
    reply.header('Cache-Control', 'no-store, no-transform').type('video/mp2t').send(sample)
  );
}
