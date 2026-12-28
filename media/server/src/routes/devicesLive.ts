import type { FastifyInstance } from 'fastify';
import { badRequest, notFound } from '../util/misc.js';
import { playableForUser } from '../party/access.js';

type Command = { action: string; itemId: string; position: number };
type Device = { id: string; name: string; itemId: string; title: string; position: number; paused: boolean };
type Peer = Device & { at: number; command?: Command; move?: { source: Peer; item: string; until: number } };
const sessions = new Map<string, Map<string, Peer>>();
function devices(uid: string) {
  const now = Date.now();
  for (const [key, list] of sessions) {
    for (const [id, p] of list) if (now - p.at > 20000) list.delete(id);
    if (!list.size) sessions.delete(key);
  }
  const peers = sessions.get(uid) ?? new Map<string, Peer>();
  sessions.set(uid, peers);
  return peers;
}
export default async function deviceRoutes(app: FastifyInstance) {
  app.post<{ Body: Device }>('/api/me/remote', async (req) => {
    const b = req.body,
      peers = devices(req.user.id);
    if (
      !b ||
      typeof b.id !== 'string' ||
      !/^[a-zA-Z0-9-]{16,80}$/.test(b.id) ||
      typeof b.name !== 'string' ||
      typeof b.title !== 'string' ||
      typeof b.itemId !== 'string' ||
      b.itemId.length > 150 ||
      !Number.isFinite(b.position) ||
      b.position < 0 ||
      typeof b.paused !== 'boolean'
    )
      throw badRequest('Ugyldig spiller');
    if (!peers.has(b.id) && peers.size >= 32) throw badRequest('For mange spillere');
    const state = {
      id: b.id,
      name: b.name.slice(0, 60),
      itemId: b.itemId,
      title: b.title.slice(0, 160),
      position: b.position,
      paused: b.paused,
      at: Date.now(),
    };
    const peer = peers.get(b.id) ?? (state as Peer);
    Object.assign(peer, state);
    peers.set(b.id, peer);
    const m = peer.move;
    if (m && m.until < Date.now()) {
      delete peer.move;
      if (peer.command?.action === 'open') delete peer.command;
    } else if (m && m.item === peer.itemId && !peer.paused) {
      if (peers.get(m.source.id) === m.source && m.source.itemId === m.item)
        m.source.command = { action: 'pause', itemId: m.item, position: 0 };
      delete peer.move;
    }
    const command = peer.command ?? null;
    delete peer.command;
    return {
      command,
      devices: [...peers.values()].map(({ id, name, itemId, title, position, paused }) => ({
        id,
        name,
        itemId,
        title,
        position,
        paused,
      })),
    };
  });
  app.post<{ Body: { target: string; source?: string; action: string; position?: number } }>(
    '/api/me/remote/control',
    async (req) => {
      const { target, action, source, position } = req.body ?? {};
      const peers = devices(req.user.id),
        p = peers.get(target);
      if (!p) throw notFound('Enheten er frakoblet');
      if (action === 'move') {
        const from = peers.get(source ?? '');
        if (!from || from === p || !from.itemId) throw badRequest('Start avspillingen først');
        const id = from.itemId;
        if (!(await playableForUser(req.user, id)) || from.itemId !== id)
          throw notFound('Tittelen er ikke tilgjengelig');
        p.move = { source: from, item: id, until: Date.now() + 30000 };
        p.command = { action: 'open', itemId: id, position: from.position };
      } else {
        if (
          !p.itemId ||
          !['pause', 'play', 'seek'].includes(action) ||
          (action === 'seek' && (!Number.isFinite(position) || (position ?? -1) < 0))
        )
          throw badRequest('Ugyldig valg');
        p.command = { action, itemId: p.itemId, position: action === 'seek' ? position! : 0 };
      }
      return { ok: true };
    },
  );
}
