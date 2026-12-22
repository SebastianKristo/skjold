import { createSocket } from 'node:dgram';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Db } from './db.js';
import { createSource, type Library } from './library.js';
import { HttpError, type SourceConfig, type SourceKind } from './types.js';

const ports = { navidrome: 4533, jellyfin: 8096, plex: 32400 };
const names = { navidrome: 'Navidrome', jellyfin: 'Jellyfin', plex: 'Plex' };
function local(host: string) {
  return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) && /^\d+\.\d+\.\d+\.\d+$/.test(host)
    || host.endsWith('.local') || /^[a-z\d-]+$/i.test(host) || /^\[f[cd]/i.test(host);
}
export function sourceAddress(input: string, kind: SourceKind) {
  const value = input.trim();
  const explicit = /^https?:\/\//i.test(value);
  try {
    if (!value || value.length > 512 || /[\\?#@\s]/.test(value) || (!explicit && value.includes('://'))) throw Error();
    const url = new URL(explicit ? value : 'https://' + value);
    if (!explicit && local(url.hostname)) {
      url.protocol = 'http:';
      url.port = value.split('/')[0].match(/:(\d+)$/)?.[1] ?? String(ports[kind]);
    }
    if (!url.hostname || url.port === '0' || (url.protocol === 'http:' && !local(url.hostname))) throw Error();
    return url.href.replace(/\/+$/, '');
  } catch {
    throw new HttpError(400, 'Kontroller adressen. Bruk HTTPS utenfor hjemmenettet og utelat innloggingsinformasjon.');
  }
}

// Bare enhetsannonser. Bruk avsenderens IP, aldri en vilkårlig URL fra svaret.
function findJellyfin(): Promise<string[]> {
  return new Promise(resolve => {
    const socket = createSocket('udp4');
    const found = new Set<string>();
    const stop = () => { clearTimeout(timer); socket.close(); resolve([...found]); };
    const timer = setTimeout(stop, 1500);
    socket.once('error', stop);
    socket.on('message', (data, peer) => {
      if (!local(peer.address) || data.length > 4096 || found.size >= 12) return;
      try {
        const info = JSON.parse(data.toString());
        const url = new URL(info.Address);
        if (info.Id && url.hostname === peer.address && ['http:', 'https:'].includes(url.protocol)) found.add(url.origin);
      } catch { /* ukjent enhet */ }
    });
    socket.bind(0, () => {
      try {
        socket.setBroadcast(true);
        socket.send('who is JellyfinServer?', 7359, '255.255.255.255');
      } catch { stop(); }
    });
  });
}

type Request = { id: string; note: string; kind?: SourceKind; url?: string };
const text = (v: unknown) => typeof v === 'string' ? v.trim() : '';
export function setupRoutes(app: FastifyInstance, db: Db, library: Library) {
  const requestFor = (uid: number): Request | null => JSON.parse(db.getSetting('musicRequest.' + uid) || 'null');
  const addresses = (uid: number): string[] => JSON.parse(db.getSetting('musicHosts.' + uid) || '[]');
  const shared = (uid: number) => {
    const acl = library.sourceUsers();
    return db.listSources().filter(s => s.enabled && (!acl[s.id]?.length || acl[s.id].includes(uid)));
  };
  app.get('/api/music-setup', async req => {
    const u = req.user!;
    const sources = shared(u.id);
    const pref = db.getSetting('musicChoice.' + u.id);
    const fallback = sources.find(s => s.id === db.getSetting('musicDefault')) ?? (sources.length > 1 ? { name: 'Alle tilgjengelige biblioteker' } : sources[0]);
    return {
      show: Boolean(req.skjoldSession && pref === 'new'),
      selected: pref, standard: fallback?.name,
      sources: sources.map(({ id, name, kind }) => ({ id, name, kind, personal: db.getSetting('musicOwner.' + id) === String(u.id) })),
      pending: requestFor(u.id)?.note,
      approved: addresses(u.id),
    };
  });

  let discovery: { until: number; results: Promise<string[]> } | undefined;
  app.get('/api/music-setup/local', async req => {
    const u = req.user!;
    const list = shared(u.id).filter(s => { try { return local(new URL(s.url).hostname); } catch { return false; } })
      .map(s => ({ kind: s.kind, url: new URL(s.url).origin + new URL(s.url).pathname.replace(/\/+$/, '') }));
    if (u.role === 'admin') {
      if (!discovery || discovery.until < Date.now()) discovery = { until: Date.now() + 30000, results: findJellyfin() };
      for (const url of await discovery.results) list.push({ kind: 'jellyfin', url });
    }
    return { list: [...new Map(list.map(s => [s.kind + s.url, s])).values()] };
  });

  app.post('/api/music-setup', async req => {
    const u = req.user!;
    const b = (req.body ?? {}) as Record<string, unknown>;
    const key = 'musicChoice.' + u.id;
    if (b.action === 'seen') {
      if (req.skjoldSession && db.getSetting(key) === 'new') db.setSetting(key, 'standard');
      return { ok: true };
    }
    if (b.action === 'disconnect') {
      const id = text(b.id);
      if (db.getSetting('musicOwner.' + id) !== String(u.id)) throw new HttpError(403, 'Dette er ikke din tilkobling.');
      db.deleteSource(id);
      db.setSetting('musicOwner.' + id, '');
      if (db.getSetting(key) === id) db.setSetting(key, 'standard');
      library.reload();
      return { ok: true };
    }
    if (b.action === 'choose') {
      const id = text(b.id);
      if (!['standard', 'all'].includes(id) && !shared(u.id).some(s => s.id === id)) throw new HttpError(403, 'Biblioteket er ikke tilgjengelig.');
      db.setSetting(key, id);
      return { ok: true };
    }
    const ask = (note: string, kind?: SourceKind, url?: string) => {
      if (!note || note.length > 120 && !url) throw new HttpError(400, 'Skriv navnet på biblioteket.');
      db.setSetting('musicRequest.' + u.id, JSON.stringify({ id: randomUUID(), note, kind, url }));
      return { ok: true, requested: true };
    };
    if (b.action === 'request') return ask(text(b.note));
    const kind = text(b.kind) as SourceKind;
    if (!Object.hasOwn(ports, kind)) throw new HttpError(400, 'Velg en musikktjeneste.');
    const url = sourceAddress(text(b.url), kind);
    const permitted = () => db.getUser(u.id)?.role === 'admin' || addresses(u.id).includes(kind + '|' + url)
      || shared(u.id).some(s => s.kind === kind && s.url === url && !db.getSetting('musicOwner.' + s.id));
    if (b.action === 'address') return { url, allowed: permitted() };
    if (b.action === 'approveHost') return ask(names[kind] + ' · ' + url, kind, url);
    if (b.action !== 'connect' || !permitted()) throw new HttpError(403, 'Be administratoren godkjenne adressen først.');
    const username = text(b.username);
    const secret = typeof b.secret === 'string' ? b.secret : '';
    if (!secret.trim() || (!username && kind !== 'plex')) throw new HttpError(400, 'Fyll inn innloggingsinformasjonen.');
    const source: SourceConfig = {
      id: kind + '-' + randomUUID(), name: names[kind] + ' · ' + u.username, kind, url, enabled: true, priority: 10,
      username: username || undefined, ...(kind === 'plex' ? { token: secret.trim() } : { password: secret }),
    };
    try {
      if (!(await createSource(source).ping()).ok) throw Error();
    } catch {
      throw new HttpError(422, 'Fikk ikke tilgang. Sjekk at Musikk-serveren når adressen, og at innloggingen har tilgang til musikk.');
    }
    if (!db.getUser(u.id) || !permitted()) throw new HttpError(403, 'Tilgangen er endret.');
    // Tildel tilgang før kilden blir synlig. Gjentatt innsending bruker samme private kilde.
    const existing = db.listSources().find(s => s.kind === kind && s.url === url && s.username === source.username &&
      db.getSetting('musicOwner.' + s.id) === String(u.id));
    if (existing) source.id = existing.id;
    else {
      db.setSetting('musicOwner.' + source.id, String(u.id));
    }
    db.upsertSource(source);
    db.setSetting(key, source.id);
    library.reload();
    return { ok: true, name: source.name };
  });

  app.get('/api/music-setup/admin', async req => {
    if (req.user!.role !== 'admin') throw new HttpError(403, 'Bare admin kan gjøre dette');
    return { standard: db.getSetting('musicDefault') || '', requests: db.listUsers().flatMap(u => {
      const request = requestFor(u.id);
      return request ? [{ ...request, uid: u.id, user: u.username }] : [];
    }) };
  });
  app.post('/api/music-setup/admin', async req => {
    if (req.user!.role !== 'admin') throw new HttpError(403, 'Bare admin kan gjøre dette');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const id = text(b.source);
    const acl = library.sourceUsers();
    if (b.action === 'default') {
      if (id && (!db.getSource(id)?.enabled || acl[id]?.length)) throw new HttpError(400, 'Velg en aktiv kilde som deles med alle.');
      db.setSetting('musicDefault', id);
      return { ok: true };
    }
    const uid = Number(b.uid);
    const r = requestFor(uid);
    if (!r || r.id !== b.id || !db.getUser(uid)) throw new HttpError(409, 'Forespørselen er endret.');
    if (b.action === 'accept') {
      if (r.url && r.kind) {
        db.setSetting('musicHosts.' + uid, JSON.stringify([...new Set([...addresses(uid), r.kind + '|' + r.url])]));
      } else {
        if (!db.getSource(id)?.enabled || db.getSetting('musicOwner.' + id)) throw new HttpError(400, 'Velg en delt kilde.');
        if (acl[id]?.length && !acl[id].includes(uid)) {
          acl[id].push(uid);
          db.setSetting('sourceUsers', JSON.stringify(acl));
        }
        db.setSetting('musicChoice.' + uid, id);
      }
    } else if (b.action !== 'reject') throw new HttpError(400, 'Ukjent valg.');
    db.setSetting('musicRequest.' + uid, '');
    return { ok: true };
  });
}
