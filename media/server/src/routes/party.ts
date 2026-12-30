// «Se sammen» – rooms, invitations and the shared timeline (docs/API.md › Se sammen). Signed-in Skjold users only.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { HttpError, badRequest } from '../util/misc.js';
import { playableForUser, type PartyItem } from '../party/access.js';
import {
  buffering, changeQueue, allRooms, closeRoom, control, createRoom, findRoom, joinRoom, leader, leaveRoom, partyClock, react, removeSuggestion, requireHost,
  requireMember, sendChat, setEveryoneControls, setHost, setItem, startRoom, startSweeper, suggest, view, vote, REACTIONS,
  type Member, type PartyMode, type Room,
} from '../party/rooms.js';

type CodeParams = { Params: { code: string } };

/** Everybody in the room (and `extra`, who is about to join) must be allowed to see the item. */
async function itemForAll(room: Room | null, req: FastifyRequest, itemId: unknown): Promise<PartyItem> {
  if (typeof itemId !== 'string' || !itemId) throw badRequest('Mangler itemId');
  const item = await playableForUser(req.user, itemId);
  if (!item) throw new HttpError(404, 'Fant ikke filmen eller episoden (eller du har ikke tilgang til den)');
  if (room) {
    const blocked: string[] = [];
    for (const m of room.members.values()) {
      if (m.id === req.user.id) continue;
      if (!(await playableForUser({ id: m.id, isKid: m.isKid, maxRating: m.maxRating }, itemId))) blocked.push(m.name);
    }
    if (blocked.length) {
      throw new HttpError(409, `${blocked.join(', ')} har ikke tilgang til «${item.showTitle ?? item.title}». Velg noe alle i rommet kan se.`);
    }
  }
  return item;
}

export default async function partyRoutes(app: FastifyInstance) {
  startSweeper();

  app.post<CodeParams & { Body: { itemId: string; action: string } }>('/api/party/:code/queue', async req => {
    const room = findRoom(req.params.code);
    requireHost(room, req.user.id);
    const { action, itemId } = req.body ?? {};
    const queued = room.queue.find(x => x.id === itemId);
    if (action === 'remove' && queued) changeQueue(room, req.user.id, queued, true);
    else if (action === 'add' || (action === 'play' && queued)) {
      const before = [...room.members.values()];
      const item = await itemForAll(room, req, itemId);
      requireHost(room, req.user.id);
      if ([...room.members.values()].some(m => !before.includes(m))) throw new HttpError(409, 'Nytt medlem. Prøv igjen.');
      if (action === 'play') {
        if (!room.queue.includes(queued!)) throw new HttpError(409, 'Køen ble endret');
        setItem(room, req.user.id, item, true);
      } else changeQueue(room, req.user.id, item);
    } else throw badRequest('Ugyldig køvalg');
    return view(room, req.user.id);
  });

  app.post<CodeParams & { Body: { itemId: string; buffering: boolean } }>('/api/party/:code/buffer', async req => {
    const room = findRoom(req.params.code);
    requireMember(room, req.user.id);
    if (!room.item || room.item.id !== req.body?.itemId || typeof req.body.buffering !== 'boolean') throw badRequest('Ugyldig avspillingsstatus');
    buffering(room, req.user.id, req.body.buffering);
    return { ok: true };
  });

  /** Rooms I am in (newest first). */
  app.get('/api/party', async (req) =>
    [...allRooms().values()]
      .filter((r) => r.members.has(req.user.id))
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((r) => view(r, req.user.id)),
  );

  app.post<{ Body: { mode?: PartyMode; itemId?: string | null } }>('/api/party', async (req) => {
    const b = req.body ?? {};
    const mode: PartyMode = b.mode === 'vote' ? 'vote' : b.mode === 'host' || b.mode == null ? 'host' : (() => {
      throw badRequest('mode må være «host» eller «vote»');
    })();
    const item = b.itemId ? await itemForAll(null, req, b.itemId) : null;
    return view(createRoom(req.user, mode, item), req.user.id);
  });

  app.get<CodeParams>('/api/party/:code', async (req) => {
    const room = findRoom(req.params.code);
    requireMember(room, req.user.id);
    return view(room, req.user.id);
  });

  app.post<CodeParams>('/api/party/:code/join', async (req) => {
    const room = findRoom(req.params.code);
    if (room.item && !room.members.has(req.user.id) && !(await playableForUser(req.user, room.item.id))) {
      throw new HttpError(403, 'Du har ikke tilgang til det som vises i dette rommet');
    }
    if (!room.members.has(req.user.id)) {
      const pending = [...room.queue];
      const current = room.item;
      for (const item of pending) {
        if (!await playableForUser(req.user, item.id)) throw new HttpError(403, 'Du har ikke tilgang til alt i køen');
      }
      if (current !== room.item || room.queue.some(x => !pending.includes(x))) throw new HttpError(409, 'Køen ble endret. Prøv igjen.');
    }
    joinRoom(room, req.user);
    return view(room, req.user.id);
  });

  app.post<CodeParams>('/api/party/:code/leave', async (req) => {
    const room = findRoom(req.params.code);
    leaveRoom(room, req.user.id);
    return { ok: true };
  });

  /** For clients without the event stream (and as a keep-alive): marks me as present. */
  app.post<CodeParams>('/api/party/:code/heartbeat', async (req) => {
    const room = findRoom(req.params.code);
    requireMember(room, req.user.id);
    return { serverTime: partyClock.now() };
  });

  /**
   * Server-Sent Events: `state` (RoomView) on every change and right away, `ping` ({ serverTime }) every 15 s,
   * `chat` (ChatMessage) and `reaction` (Reaction) as they happen, `closed` ({ reason }) when the room ends. EventSource can't send headers: use `?token=`.
   */
  app.get<CodeParams>('/api/party/:code/events', async (req, reply) => {
    const room = findRoom(req.params.code);
    const member: Member = requireMember(room, req.user.id);
    const userId = req.user.id;
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      'Access-Control-Allow-Origin': '*',
    });
    const send = (event: string, data: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    const listener = (event: string, data: unknown) => {
      if (event === 'state') {
        if (!room.members.has(userId)) {
          send('removed', { reason: 'Du er ikke lenger med i rommet' });
          return done();
        }
        send('state', view(room, userId));
      } else {
        send(event, data);
        if (event === 'closed') done();
      }
    };
    let closed = false;
    const ping = setInterval(() => {
      member.lastSeen = partyClock.now();
      send('ping', { serverTime: partyClock.now() });
    }, 15_000);
    function done() {
      if (closed) return;
      closed = true;
      clearInterval(ping);
      room.listeners.delete(listener);
      member.streams = Math.max(0, member.streams - 1);
      member.lastSeen = partyClock.now();
      res.end();
    }
    member.streams++;
    room.listeners.add(listener);
    res.on('close', done);
    res.write('retry: 3000\n\n');
    send('state', view(room, userId));
  });

  app.post<CodeParams & { Body: { itemId?: string } }>('/api/party/:code/item', async (req) => {
    const room = findRoom(req.params.code);
    requireHost(room, req.user.id);
    setItem(room, req.user.id, await itemForAll(room, req, req.body?.itemId));
    return view(room, req.user.id);
  });

  app.post<CodeParams & { Body: { position?: number } }>('/api/party/:code/start', async (req) => {
    const room = findRoom(req.params.code);
    requireHost(room, req.user.id);
    startRoom(room, req.user.id, req.body?.position);
    return view(room, req.user.id);
  });

  app.post<CodeParams & { Body: { action?: string; position?: number; playing?: boolean } }>('/api/party/:code/playback', async (req) => {
    const room = findRoom(req.params.code);
    requireMember(room, req.user.id);
    const a = req.body?.action;
    if (a !== 'play' && a !== 'pause' && a !== 'seek' && a !== 'sync') throw badRequest('action må være play, pause, seek eller sync');
    control(room, req.user.id, a, req.body?.position, req.body?.playing);
    return view(room, req.user.id);
  });

  app.post<CodeParams & { Body: { userId?: string } }>('/api/party/:code/host', async (req) => {
    const room = findRoom(req.params.code);
    setHost(room, req.user.id, String(req.body?.userId ?? ''));
    return view(room, req.user.id);
  });

  /** «Gi kontroll til alle»: `{ everyone: true }` lets every member play, pause and seek; `false` takes it back. */
  app.post<CodeParams & { Body: { everyone?: boolean } }>('/api/party/:code/control', async (req) => {
    const room = findRoom(req.params.code);
    if (typeof req.body?.everyone !== 'boolean') throw badRequest('everyone må være true eller false');
    setEveryoneControls(room, req.user.id, req.body.everyone);
    return view(room, req.user.id);
  });

  /** Chat: `{ text }` → the room (the message is in `chat` of the next state, and a `chat` event). */
  app.post<CodeParams & { Body: { text?: string } }>('/api/party/:code/chat', async (req) => {
    const room = findRoom(req.params.code);
    sendChat(room, req.user.id, req.body?.text);
    return view(room, req.user.id);
  });

  /** Reactions: `{ emoji }` (one of REACTIONS) → `reaction` event to everybody. */
  app.get('/api/party/reactions', async () => ({ reactions: REACTIONS }));
  app.post<CodeParams & { Body: { emoji?: string } }>('/api/party/:code/react', async (req) => {
    const room = findRoom(req.params.code);
    return react(room, req.user.id, req.body?.emoji);
  });

  app.post<CodeParams & { Body: { itemId?: string } }>('/api/party/:code/suggest', async (req) => {
    const room = findRoom(req.params.code);
    requireMember(room, req.user.id);
    if (room.mode !== 'vote') throw new HttpError(409, 'Forslag brukes bare når hele rommet stemmer');
    suggest(room, req.user.id, await itemForAll(room, req, req.body?.itemId));
    return view(room, req.user.id);
  });

  app.post<CodeParams & { Body: { itemId?: string | null } }>('/api/party/:code/vote', async (req) => {
    const room = findRoom(req.params.code);
    requireMember(room, req.user.id);
    const id = req.body?.itemId ?? null;
    vote(room, req.user.id, typeof id === 'string' && id ? id : null);
    return view(room, req.user.id);
  });

  app.delete<CodeParams & { Params: { itemId: string } }>('/api/party/:code/suggestions/:itemId', async (req) => {
    const room = findRoom(req.params.code);
    requireMember(room, req.user.id);
    removeSuggestion(room, req.user.id, (req.params as { itemId: string }).itemId);
    return view(room, req.user.id);
  });

  /** The host starts the suggestion with most votes (no majority needed). */
  app.post<CodeParams>('/api/party/:code/winner', async (req) => {
    const room = findRoom(req.params.code);
    requireHost(room, req.user.id);
    const top = leader(room);
    if (!top) throw new HttpError(409, 'Det er ingen forslag ennå');
    setItem(room, req.user.id, await itemForAll(room, req, top.item.id), true);
    return view(room, req.user.id);
  });

  app.post<CodeParams>('/api/party/:code/end', async (req) => {
    const room = findRoom(req.params.code);
    requireHost(room, req.user.id);
    closeRoom(room, 'Verten avsluttet visningen');
    return { ok: true };
  });
}
