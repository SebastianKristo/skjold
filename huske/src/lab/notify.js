// Skjold Huske · varslene, med samme kontrakt som i Skjoldlab (server/notify.js), men bare det Huske trenger:
//   notifyUser(user, {title, body, url, tag, category, data}, {now, realtime, queue, push})
//     1. sanntid «notify» over /api/ws
//     2. køen appene henter: GET /api/notify/pending?since=<id>
//     3. Web Push til nettleserne (ikke når en fane er synlig, og ikke i stille timer)
//   GET/PUT /api/me/notify {on, quietOn, quietFrom, quietTo}   (hovedbryteren og stille timer, per bruker)
//   GET /api/push/vapid · POST/DELETE /api/push/subscribe · POST /api/push/presence
import { Hono } from '../hono.js';
import { db, kv } from './db.js';
import { authOrToken } from './mobile.js';
import { broadcast } from './realtime.js';
import { vapidPublicKey, sendPush, validEndpoint } from './webpush.js';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DEFAULT_NOTIFY = { on: true, quietOn: true, quietFrom: '22:00', quietTo: '07:00' };

export function notifyOf(id) {
  const s = kv.get(id, 'notify', {}) ?? {};
  return {
    on: typeof s.on === 'boolean' ? s.on : DEFAULT_NOTIFY.on,
    quietOn: typeof s.quietOn === 'boolean' ? s.quietOn : DEFAULT_NOTIFY.quietOn,
    quietFrom: TIME.test(s.quietFrom) ? s.quietFrom : DEFAULT_NOTIFY.quietFrom,
    quietTo: TIME.test(s.quietTo) ? s.quietTo : DEFAULT_NOTIFY.quietTo,
  };
}

db.exec(`CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL,
  ua TEXT, created INTEGER NOT NULL, last_ok INTEGER, fails INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS push_subscriptions_user ON push_subscriptions(user_id);
CREATE TABLE IF NOT EXISTS notify_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, ts INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '',
  url TEXT, tag TEXT, category TEXT, data TEXT);
CREATE INDEX IF NOT EXISTS notify_queue_user ON notify_queue(user_id, id);`);

const PRESENCE_HOLD_MS = 30_000;
const presence = new Map();
export const isForeground = (user, now = Date.now()) => now - (presence.get(user) ?? 0) < PRESENCE_HOLD_MS;
export function setPresence(user, visible, now = Date.now()) { if (visible) presence.set(user, now); else presence.delete(user); }

const OSLO = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Oslo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const hmMin = (hm) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
function inQuiet(n, now = Date.now()) {
  if (!n.quietOn) return false;
  const p = Object.fromEntries(OSLO.formatToParts(new Date(now)).map((x) => [x.type, x.value]));
  const t = Number(p.hour) * 60 + Number(p.minute), a = hmMin(n.quietFrom), b = hmMin(n.quietTo);
  return a === b ? false : a < b ? t >= a && t < b : t >= a || t < b;
}
const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** Varsler én bruker. → {id (kø-id eller null), realtime, pushed, skipped?} */
export async function notifyUser(user, { title, body = '', url = null, tag = null, category = 'huske', data = null } = {}, { now = Date.now(), realtime: sendRealtime = true, queue = true, push = true } = {}) {
  if (!user || !title) return { id: null, realtime: 0, pushed: 0, skipped: 'mangler' };
  const n = notifyOf(user);
  const item = { title: clip(title, 120), body: clip(body, 600), url: url ? String(url).slice(0, 500) : null, tag: tag ? String(tag).slice(0, 80) : null,
    category: String(category ?? 'huske').slice(0, 30), data: data ?? null };
  const off = !n.on ? 'varsler av' : null;
  let id = null;
  if (!off && queue) {
    id = db.prepare('INSERT INTO notify_queue(user_id, ts, title, body, url, tag, category, data) VALUES(?,?,?,?,?,?,?,?)')
      .run(user, now, item.title, item.body, item.url, item.tag, item.category, item.data ? JSON.stringify(item.data) : null).lastInsertRowid;
    db.prepare('DELETE FROM notify_queue WHERE user_id=? AND (ts < ? OR id NOT IN (SELECT id FROM notify_queue WHERE user_id=? ORDER BY id DESC LIMIT 200))').run(user, now - 7 * 86400_000, user);
  }
  const realtime = sendRealtime ? broadcast('notify', { id, ...item, silent: !!off }, [user]) : 0;
  if (off) return { id, realtime, pushed: 0, skipped: off };
  if (isForeground(user, now)) return { id, realtime, pushed: 0, skipped: 'i forgrunnen' };
  if (inQuiet(n, now)) return { id, realtime, pushed: 0, skipped: 'stille timer' };
  if (!push) return { id, realtime, pushed: 0, skipped: 'push av' };
  const subs = db.prepare('SELECT * FROM push_subscriptions WHERE user_id=?').all(user);
  let pushed = 0;
  for (const s of subs) {
    const r = await sendPush(s, { id, ...item }, { urgency: 'normal', topic: item.tag });
    if (r.ok) { pushed++; db.prepare('UPDATE push_subscriptions SET last_ok=?, fails=0 WHERE id=?').run(now, s.id); }
    else if (r.gone || s.fails >= 9) db.prepare('DELETE FROM push_subscriptions WHERE id=?').run(s.id);
    else db.prepare('UPDATE push_subscriptions SET fails=fails+1 WHERE id=?').run(s.id);
  }
  return { id, realtime, pushed, ...(subs.length ? {} : { skipped: 'ingen abonnement' }) };
}

const pendingOut = (r) => ({ id: r.id, ts: r.ts, title: r.title, body: r.body, url: r.url, tag: r.tag, category: r.category, data: r.data ? JSON.parse(r.data) : null });
export const pendingFor = (user, since = 0, limit = 50) => db.prepare('SELECT * FROM notify_queue WHERE user_id=? AND id>? ORDER BY id LIMIT ?').all(user, since, limit).map(pendingOut);

const bad = (c, msg, status = 400) => c.json({ error: msg }, status);
const B64U = /^[A-Za-z0-9_-]+=*$/;
export const notifyApi = new Hono();
notifyApi.get('/me/notify', authOrToken, (c) => c.json(notifyOf(c.get('user'))));
notifyApi.put('/me/notify', authOrToken, async (c) => {
  const id = c.get('user'), b = await c.req.json().catch(() => ({})), next = { ...(kv.get(id, 'notify', {}) ?? {}) };
  for (const k of ['on', 'quietOn']) if (k in b) { if (typeof b[k] !== 'boolean') return bad(c, `${k} må være true/false`); next[k] = b[k]; }
  for (const k of ['quietFrom', 'quietTo']) if (k in b) { if (!TIME.test(b[k])) return bad(c, `${k} må være TT:MM`); next[k] = b[k]; }
  kv.set(id, 'notify', next);
  return c.json(notifyOf(id));
});
notifyApi.get('/push/vapid', authOrToken, (c) => c.json({ publicKey: vapidPublicKey() }));
notifyApi.post('/push/subscribe', authOrToken, async (c) => {
  const b = await c.req.json().catch(() => null);
  const endpoint = String(b?.endpoint ?? ''), p256dh = String(b?.keys?.p256dh ?? b?.p256dh ?? ''), auth = String(b?.keys?.auth ?? b?.auth ?? '');
  if (!validEndpoint(endpoint)) return bad(c, 'Ukjent push-tjeneste (bare https-endepunkt fra nettleserens push-tjeneste)');
  if (!B64U.test(p256dh) || Buffer.from(p256dh, 'base64url').length !== 65 || !B64U.test(auth) || Buffer.from(auth, 'base64url').length < 16) return bad(c, 'Ugyldige nøkler i abonnementet');
  const u = c.get('user');
  db.prepare('INSERT INTO push_subscriptions(user_id, endpoint, p256dh, auth, ua, created) VALUES(?,?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id, p256dh=excluded.p256dh, auth=excluded.auth, ua=excluded.ua, fails=0')
    .run(u, endpoint, p256dh, auth, String(c.req.header('user-agent') ?? '').slice(0, 200), Date.now());
  const n = db.prepare('SELECT count(*) FROM push_subscriptions WHERE user_id=?').pluck().get(u);
  if (n > 20) db.prepare('DELETE FROM push_subscriptions WHERE user_id=? AND id NOT IN (SELECT id FROM push_subscriptions WHERE user_id=? ORDER BY created DESC LIMIT 20)').run(u, u);
  return c.json({ ok: true, id: db.prepare('SELECT id FROM push_subscriptions WHERE endpoint=?').pluck().get(endpoint) });
});
notifyApi.delete('/push/subscribe', authOrToken, async (c) => {
  const b = await c.req.json().catch(() => null);
  const removed = db.prepare('DELETE FROM push_subscriptions WHERE endpoint=? AND user_id=?').run(String(b?.endpoint ?? ''), c.get('user')).changes;
  return c.json({ ok: true, removed });
});
notifyApi.post('/push/presence', authOrToken, async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const visible = b?.visible !== false;
  setPresence(c.get('user'), visible);
  return c.json({ ok: true, visible, holdSeconds: PRESENCE_HOLD_MS / 1000 });
});
notifyApi.get('/notify/pending', authOrToken, (c) => {
  const since = Math.max(0, parseInt(c.req.query('since') ?? '0', 10) || 0);
  const items = pendingFor(c.get('user'), since);
  const last = db.prepare('SELECT max(id) FROM notify_queue WHERE user_id=?').pluck().get(c.get('user')) ?? 0;
  return c.json({ items, cursor: items.length ? items[items.length - 1].id : Math.min(since, last), serverTime: new Date().toISOString() });
});
