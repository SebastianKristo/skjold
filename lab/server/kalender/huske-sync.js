// Synkroniser bare lokale enkeltavtaler. Ingen eksterne kall eller asynkrone steg mellom lesing og lagring.
import { createHash, randomBytes } from 'node:crypto';
const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const keyOf = (e) => e.huskeKey ?? e.id;
const eligible = (e, extra) =>
  e.calendar === 'privat' &&
  !e.allDay &&
  (!e.repeat || e.repeat === 'none') &&
  /^loc-[a-f0-9]{10}$/.test(e.id) &&
  !extra[e.id]?.attendees?.length &&
  !extra[e.id]?.organizer;
function check(value) {
  if (!value) throw Object.assign(new Error('Ugyldig synkronisering'), { status: 400 });
}
export function exchange({ events, extra, seen, changes, oslo, osloAt }) {
  check(Array.isArray(events) && Array.isArray(changes) && changes.length <= 100);
  const map = new Map(events.map((e) => [keyOf(e), e]));
  check(map.size === events.length);
  const history = { ...seen };
  const unique = new Set();
  const rejected = [];
  const changed = [];
  function row(e) {
    return {
      id: e.id,
      key: keyOf(e),
      title: e.title,
      at: osloAt(e.date, e.start),
      done: !!e.huskeDone,
      rev: hash([e, extra[e.id] ?? null]),
    };
  }
  for (const change of changes) {
    check(
      change &&
        typeof change.key === 'string' &&
        /^(loc-[a-f0-9]{10}|hk-[a-f0-9-]{36})$/.test(change.key) &&
        !unique.has(change.key)
    );
    const { key, rev, remove, title, at, done } = change;
    unique.add(key);
    const prev = map.get(key);
    if (prev && (!eligible(prev, extra) || rev !== row(prev).rev)) {
      rejected.push(key);
      continue;
    }
    if (remove === true) {
      // En avbrutt opprettelse kan komme etter at brukeren har slettet på telefonen.
      if (!prev) {
        if (key.startsWith('hk-') && rev === null) history[key] = true;
        continue;
      }
      // En enkel påminnelse gir ikke oversikt over andre data i Kalender.
      if (prev.note || prev.location || extra[prev.id]?.geo) {
        rejected.push(key);
        continue;
      }
      map.delete(key);
      changed.push(prev.id);
      continue;
    }
    if (!prev && (rev !== null || !key.startsWith('hk-') || history[key])) {
      rejected.push(key);
      continue;
    }
    check(
      typeof title === 'string' &&
        title.trim() &&
        title.length <= 200 &&
        !/[\r\n]/.test(title) &&
        typeof done === 'boolean' &&
        Number.isSafeInteger(at) &&
        Math.abs(at) < 8640000000000000 &&
        at % 60000 === 0
    );
    const start = oslo(at);
    check(/^\d{4}-\d{2}-\d{2}$/.test(start.date) && osloAt(start.date, start.hm) === at);
    const oldStart = prev && osloAt(prev.date, prev.start);
    const duration = prev
      ? Math.max(0, osloAt(prev.endDate || prev.date, prev.end || prev.start) - oldStart)
      : 1800000;
    const end = oslo(at + duration);
    const id = prev?.id ?? 'loc-' + randomBytes(5).toString('hex');
    if (!prev) {
      check(map.size < 2000 && ![...map.values()].some((e) => e.id === id));
      history[key] = true;
    }
    const time =
      prev && oldStart === at ? {} : { date: start.date, start: start.hm, endDate: end.date, end: end.hm };
    map.set(key, {
      ...(prev ?? {
        id,
        calendar: 'privat',
        origin: 'Huske',
        allDay: false,
        repeat: 'none',
        location: '',
        note: '',
        reminder: 'none',
        created: new Date().toISOString(),
      }),
      ...time,
      title: title.trim(),
      huskeKey: key,
      huskeDone: done,
      updated: new Date().toISOString(),
    });
    changed.push(id);
  }
  return {
    events: [...map.values()],
    seen: history,
    changed,
    reply: {
      version: 1,
      complete: true,
      rejected,
      rows: [...map.values()].filter((e) => eligible(e, extra)).map(row),
    },
  };
}

export function mountHuskeSync(api, { db, kv, oslo, osloAt, clearCalendarCache, broadcast }) {
  // Fullstendig oversikt uten datofilter. Vanlige kalendersvar kan være filtrert og betyr aldri sletting.
  async function huskeSync(c) {
    const user = c.get('user');
    const body = c.req.method === 'POST' ? await c.req.json().catch(() => null) : { changes: [] };
    if (!Array.isArray(body?.changes) || (c.req.method === 'POST' && body.account !== String(user))) {
      return c.json({ error: 'Kontroller konto og endringer.' }, 400);
    }
    try {
      const { reply, changed } = db.transaction(() => {
        const events = kv.get(user, 'kal_local_events', []);
        const extra = kv.get(user, 'kal44_ev', {}) ?? {};
        const seen = kv.get(user, 'kal_huske_seen', {});
        const result = exchange({ events, extra, seen, changes: body.changes, oslo, osloAt });
        if (result.changed.length) kv.set(user, 'kal_local_events', result.events);
        if (body.changes.length) kv.set(user, 'kal_huske_seen', result.seen);
        return result;
      })();
      if (changed.length) {
        clearCalendarCache(user);
        try {
          broadcast('kalender', { action: 'huske' }, [user]);
        } catch {
          /* Neste henting gir samme tilstand. */
        }
      }
      return c.json({ ...reply, account: String(user) }, 200, { 'Cache-Control': 'no-store' });
    } catch (error) {
      if (error.status === 400) return c.json({ error: 'Kontroller endringene i Huske.' }, 400);
      throw error;
    }
  }
  api.get('/huske-sync', huskeSync);
  api.post('/huske-sync', huskeSync);
}
