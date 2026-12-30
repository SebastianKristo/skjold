/**
 * «Se sammen» (docs/API.md › Se sammen): rooms where everybody plays the same title at the same time.
 * Rooms live in memory only – they disappear when the server restarts. Every member streams with their own normal
 * playback session and quality (POST /api/items/:id/playback); only the timeline (item, playing, position) is shared.
 *
 * Timeline: `playback = { playing, position, at, rate }` means «at server time `at` (ms) the position was `position`
 * (s)»; while playing the position grows with `rate`. Clients compute the expected position from the server time sent
 * with every state and nudge / seek their own video towards it.
 */
import crypto from 'node:crypto';
import type { AuthUser } from '../auth.js';
import { HttpError } from '../util/misc.js';
import type { PartyItem } from './access.js';

export type PartyMode = 'host' | 'vote';

/** No 0/O, 1/I/L: easy to read aloud and type. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 8;
export const CODE_RE = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);

/** A member without an open event stream and without requests for this long is removed. */
export const MEMBER_TIMEOUT_MS = 45_000;
/** An empty room is kept this long (a page reload, the player opening) before it is removed. */
export const EMPTY_ROOM_MS = 2 * 60_000;
/** A room nobody has done anything in for this long is removed. */
export const IDLE_ROOM_MS = 12 * 60 * 60_000;
export const MAX_ROOMS = 200;
export const MAX_ROOMS_PER_USER = 3;
export const MAX_MEMBERS = 50;
export const MAX_SUGGESTIONS = 20;
/** Chat: messages kept per room (the view sends the newest CHAT_IN_VIEW), max length of one message. */
export const CHAT_KEEP = 100;
export const CHAT_IN_VIEW = 50;
export const CHAT_MAX_LENGTH = 500;
/** At most this many chat messages per member within CHAT_WINDOW_MS. */
export const CHAT_BURST = 5;
export const CHAT_WINDOW_MS = 5_000;
/** Reactions: the allowed emoji, how long they stay in the view (for clients without the event stream), spacing per member. */
export const REACTIONS = ['❤️', '😂', '😮', '😢', '👏', '🔥', '🍿', '👀'] as const;
export const REACTION_SHOW_MS = 8_000;
export const REACTION_GAP_MS = 400;

/** Replaceable in tests. */
export const partyClock = { now: () => Date.now() };

export interface Member {
  id: string;
  name: string;
  avatarUrl: string | null;
  avatar: unknown;
  isKid: boolean;
  maxRating: string | null;
  joinedAt: number;
  lastSeen: number;
  /** open event streams */
  buffering?: boolean;
  streams: number;
}

export interface Playback {
  playing: boolean;
  position: number;
  at: number;
  rate: number;
  /** grows on every change – clients apply each change once */
  seq: number;
  by: string | null;
  action: 'start' | 'play' | 'pause' | 'seek' | 'sync' | 'item' | null;
}

export interface Suggestion {
  item: PartyItem;
  by: string;
  at: number;
  votes: Set<string>;
}

export interface ChatMessage {
  id: string;
  by: string;
  name: string;
  text: string;
  /** server ms */
  at: number;
}

export interface Reaction {
  id: string;
  by: string;
  name: string;
  emoji: string;
  /** server ms */
  at: number;
}

export interface Room {
  code: string;
  mode: PartyMode;
  hostId: string;
  createdAt: number;
  activeAt: number;
  emptySince: number | null;
  members: Map<string, Member>;
  item: PartyItem | null;
  started: boolean;
  playback: Playback;
  suggestions: Suggestion[];
  /** «Gi kontroll til alle»: in a «Verten velger» room the host lets everybody play, pause and seek. */
  everyoneControls: boolean;
  queue: PartyItem[];
  chat: ChatMessage[];
  reactions: Reaction[];
  /** per member: recent chat times / last reaction (rate limits) */
  chatTimes: Map<string, number[]>;
  lastReaction: Map<string, number>;
  listeners: Set<(event: string, data: unknown) => void>;
}

const rooms = new Map<string, Room>();

export const allRooms = () => rooms;

export function newCode(): string {
  for (let tries = 0; tries < 50; tries++) {
    let s = '';
    for (let i = 0; i < CODE_LENGTH; i++) s += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
    if (!rooms.has(s)) return s;
  }
  throw new HttpError(503, 'Fant ingen ledig romkode – prøv igjen');
}

/** «abcd-1234 » → «ABCD1234». */
export const normalizeCode = (raw: unknown) => String(raw ?? '').toUpperCase().replace(/[\s-]/g, '');

export function findRoom(raw: unknown): Room {
  const code = normalizeCode(raw);
  const room = CODE_RE.test(code) ? rooms.get(code) : undefined;
  if (!room) throw new HttpError(404, 'Fant ikke rommet. Sjekk koden, eller be verten om en ny.');
  return room;
}

function memberFrom(user: AuthUser & { displayName?: string | null; avatarUrl?: string | null; avatar?: unknown }): Member {
  const t = partyClock.now();
  return {
    id: user.id,
    name: user.displayName || user.username,
    avatarUrl: user.avatarUrl ?? null,
    avatar: user.avatar ?? null,
    isKid: !!user.isKid,
    maxRating: user.maxRating ?? null,
    joinedAt: t,
    lastSeen: t,
    streams: 0,
  };
}

/** Expected position now (seconds). */
export function positionNow(p: Playback, t = partyClock.now()): number {
  return p.playing ? p.position + ((t - p.at) / 1000) * p.rate : p.position;
}

function emit(room: Room, event = 'state', data: unknown = null) {
  for (const l of room.listeners) {
    try {
      l(event, data);
    } catch {
      /* a broken stream is cleaned up by its own close handler */
    }
  }
}

function touch(room: Room) {
  room.activeAt = partyClock.now();
}

export function createRoom(user: AuthUser, mode: PartyMode, item: PartyItem | null): Room {
  if (rooms.size >= MAX_ROOMS) throw new HttpError(503, 'Det er for mange åpne rom på serveren akkurat nå');
  const mine = [...rooms.values()].filter((r) => r.hostId === user.id);
  if (mine.length >= MAX_ROOMS_PER_USER) throw new HttpError(429, `Du har allerede ${mine.length} åpne rom. Avslutt et før du lager et nytt.`);
  const t = partyClock.now();
  const room: Room = {
    code: newCode(),
    mode,
    hostId: user.id,
    createdAt: t,
    activeAt: t,
    emptySince: null,
    members: new Map([[user.id, memberFrom(user)]]),
    item,
    started: false,
    playback: { playing: false, position: 0, at: t, rate: 1, seq: 0, by: null, action: null },
    suggestions: [],
    everyoneControls: false,
    queue: [],
    chat: [],
    reactions: [],
    chatTimes: new Map(),
    lastReaction: new Map(),
    listeners: new Set(),
  };
  rooms.set(room.code, room);
  return room;
}

export function joinRoom(room: Room, user: AuthUser) {
  const existing = room.members.get(user.id);
  if (existing) {
    existing.lastSeen = partyClock.now();
    return;
  }
  if (room.members.size >= MAX_MEMBERS) throw new HttpError(409, 'Rommet er fullt');
  room.members.set(user.id, memberFrom(user));
  room.emptySince = null;
  touch(room);
  emit(room);
}

/** Pick the next host: the member who has been in the room longest. */
function handOverIfHostGone(room: Room) {
  if (room.members.has(room.hostId)) return;
  const next = [...room.members.values()].sort((a, b) => a.joinedAt - b.joinedAt)[0];
  if (next) room.hostId = next.id;
}

function removeMember(room: Room, userId: string) {
  if (!room.members.delete(userId)) return;
  room.chatTimes.delete(userId);
  room.lastReaction.delete(userId);
  for (const s of room.suggestions) s.votes.delete(userId);
  handOverIfHostGone(room);
  if (room.members.size === 0) room.emptySince = partyClock.now();
}

export function leaveRoom(room: Room, userId: string) {
  removeMember(room, userId);
  touch(room);
  emit(room);
}

export function closeRoom(room: Room, reason: string) {
  rooms.delete(room.code);
  for (const l of room.listeners) {
    try {
      l('closed', { reason });
    } catch {
      /* ignore */
    }
  }
  room.listeners.clear();
}

export function requireMember(room: Room, userId: string): Member {
  const m = room.members.get(userId);
  if (!m) throw new HttpError(403, 'Du er ikke med i dette rommet. Bli med med koden først.');
  m.lastSeen = partyClock.now();
  return m;
}

export function requireHost(room: Room, userId: string) {
  requireMember(room, userId);
  if (room.hostId !== userId) throw new HttpError(403, 'Bare verten kan gjøre dette');
}

/** play / pause / seek: the host, anyone in a vote room, or anyone when the host gave control to everybody. */
export function canControl(room: Room, userId: string) {
  return room.hostId === userId || room.mode === 'vote' || room.everyoneControls;
}

/** «Gi kontroll til alle» / «Bare verten styrer» (host only). */
export function setEveryoneControls(room: Room, userId: string, on: boolean) {
  requireHost(room, userId);
  room.everyoneControls = on;
  touch(room);
  emit(room);
}

/** Chat: trimmed, 1–CHAT_MAX_LENGTH characters, at most CHAT_BURST per CHAT_WINDOW_MS per member. */
export function sendChat(room: Room, userId: string, raw: unknown): ChatMessage {
  const m = requireMember(room, userId);
  const text = String(raw ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim();
  if (!text) throw new HttpError(400, 'Skriv en melding først');
  if (text.length > CHAT_MAX_LENGTH) throw new HttpError(400, `Meldingen er for lang (høyst ${CHAT_MAX_LENGTH} tegn)`);
  const t = partyClock.now();
  const recent = (room.chatTimes.get(userId) ?? []).filter((x) => t - x < CHAT_WINDOW_MS);
  if (recent.length >= CHAT_BURST) throw new HttpError(429, 'Rolig nå – vent litt før du skriver igjen');
  recent.push(t);
  room.chatTimes.set(userId, recent);
  const msg: ChatMessage = { id: crypto.randomUUID(), by: userId, name: m.name, text, at: t };
  room.chat.push(msg);
  if (room.chat.length > CHAT_KEEP) room.chat.splice(0, room.chat.length - CHAT_KEEP);
  touch(room);
  emit(room, 'chat', msg);
  emit(room);
  return msg;
}

/** A reaction floats over everybody's video. Only REACTIONS; a member can send one every REACTION_GAP_MS. */
export function react(room: Room, userId: string, emoji: unknown): Reaction {
  const m = requireMember(room, userId);
  if (typeof emoji !== 'string' || !(REACTIONS as readonly string[]).includes(emoji)) {
    throw new HttpError(400, `Ukjent reaksjon – bruk en av ${REACTIONS.join(' ')}`);
  }
  const t = partyClock.now();
  if (t - (room.lastReaction.get(userId) ?? -Infinity) < REACTION_GAP_MS) throw new HttpError(429, 'Rolig nå – én reaksjon om gangen');
  room.lastReaction.set(userId, t);
  const r: Reaction = { id: crypto.randomUUID(), by: userId, name: m.name, emoji, at: t };
  room.reactions = [...room.reactions.filter((x) => t - x.at < REACTION_SHOW_MS), r];
  touch(room);
  emit(room, 'reaction', r);
  return r;
}

function setPlayback(room: Room, userId: string, patch: Partial<Pick<Playback, 'playing' | 'position'>>, action: Playback['action']) {
  const t = partyClock.now();
  const p = room.playback;
  const position = patch.position ?? positionNow(p, t);
  const limit = room.item?.runtime ? room.item.runtime : Infinity;
  room.playback = {
    playing: patch.playing ?? p.playing,
    position: Math.max(0, Math.min(position, limit)),
    at: t,
    rate: 1,
    seq: p.seq + 1,
    by: userId,
    action,
  };
  touch(room);
  emit(room);
}

export function setItem(room: Room, userId: string, item: PartyItem, start = false) {
  room.queue = room.queue.filter(x => x.id !== item.id);
  for (const member of room.members.values()) member.buffering = false;
  room.item = item;
  room.started = start;
  room.suggestions = room.suggestions.filter((s) => s.item.id !== item.id);
  setPlayback(room, userId, { playing: start, position: 0 }, start ? 'start' : 'item');
}

export function changeQueue(room: Room, userId: string, item: PartyItem, remove = false) {
  requireHost(room, userId);
  if (remove) room.queue = room.queue.filter(x => x.id !== item.id);
  else if (!room.queue.some(x => x.id === item.id)) {
    if (room.queue.length >= 20) throw new HttpError(409, 'Køen er full');
    room.queue.push(item);
  }
  touch(room);
  emit(room);
}

export function buffering(room: Room, userId: string, value: boolean) {
  const member = requireMember(room, userId);
  if (!!member.buffering === value) return;
  member.buffering = value;
  emit(room);
}

export function startRoom(room: Room, userId: string, position?: number) {
  if (!room.item) throw new HttpError(409, 'Velg hva dere skal se først');
  room.started = true;
  setPlayback(room, userId, { playing: true, position: typeof position === 'number' && isFinite(position) ? position : room.playback.position }, 'start');
}

export function control(room: Room, userId: string, action: 'play' | 'pause' | 'seek' | 'sync', position?: number, playing?: boolean) {
  if (!room.item) throw new HttpError(409, 'Det er ikke valgt noe å se ennå');
  if (action === 'sync') {
    if (room.hostId !== userId) throw new HttpError(403, 'Bare verten kan justere tidslinjen');
  } else if (!canControl(room, userId)) {
    throw new HttpError(403, 'Verten styrer avspillingen i dette rommet');
  }
  const pos = typeof position === 'number' && isFinite(position) ? position : undefined;
  if (action === 'play') setPlayback(room, userId, { playing: true, position: pos }, 'play');
  else if (action === 'pause') setPlayback(room, userId, { playing: false, position: pos }, 'pause');
  else if (action === 'seek') {
    if (pos === undefined) throw new HttpError(400, 'Mangler posisjon');
    setPlayback(room, userId, { position: pos }, 'seek');
  } else setPlayback(room, userId, { position: pos, playing: typeof playing === 'boolean' ? playing : undefined }, 'sync');
  if (action !== 'sync') room.started = true;
}

export function setHost(room: Room, userId: string, nextHost: string) {
  requireHost(room, userId);
  if (!room.members.has(nextHost)) throw new HttpError(404, 'Personen er ikke i rommet');
  room.hostId = nextHost;
  touch(room);
  emit(room);
}

/** Strict majority of the members, and at least two people – one person alone never auto-starts. */
export function majority(room: Room, votes: number) {
  return room.members.size >= 2 && votes > room.members.size / 2;
}

export function suggest(room: Room, userId: string, item: PartyItem) {
  if (room.mode !== 'vote') throw new HttpError(409, 'Forslag brukes bare når hele rommet stemmer');
  let s = room.suggestions.find((x) => x.item.id === item.id);
  if (!s) {
    if (room.suggestions.length >= MAX_SUGGESTIONS) throw new HttpError(409, `Rommet har allerede ${MAX_SUGGESTIONS} forslag`);
    s = { item, by: userId, at: partyClock.now(), votes: new Set() };
    room.suggestions.push(s);
  }
  return vote(room, userId, item.id);
}

/**
 * One vote per member: voting moves the vote, `null` takes it back. A strict majority picks the title and starts it.
 * Returns the started item, if any.
 */
export function vote(room: Room, userId: string, itemId: string | null): PartyItem | null {
  if (room.mode !== 'vote') throw new HttpError(409, 'Avstemning brukes bare når hele rommet stemmer');
  const target = itemId ? room.suggestions.find((x) => x.item.id === itemId) : null;
  if (itemId && !target) throw new HttpError(404, 'Fant ikke forslaget');
  for (const s of room.suggestions) s.votes.delete(userId);
  target?.votes.add(userId);
  touch(room);
  if (target && majority(room, target.votes.size)) {
    setItem(room, userId, target.item, true);
    return target.item;
  }
  emit(room);
  return null;
}

/** The suggestion with most votes (oldest first on a tie). */
export function leader(room: Room): Suggestion | null {
  return [...room.suggestions].sort((a, b) => b.votes.size - a.votes.size || a.at - b.at)[0] ?? null;
}

export function removeSuggestion(room: Room, userId: string, itemId: string) {
  const s = room.suggestions.find((x) => x.item.id === itemId);
  if (!s) throw new HttpError(404, 'Fant ikke forslaget');
  if (s.by !== userId && room.hostId !== userId) throw new HttpError(403, 'Bare verten eller den som foreslo kan fjerne forslaget');
  room.suggestions = room.suggestions.filter((x) => x !== s);
  touch(room);
  emit(room);
}

/** Remove members who are gone, empty and idle rooms. Runs every 15 s. */
export function sweep(t = partyClock.now()) {
  for (const room of [...rooms.values()]) {
    let changed = false;
    for (const m of [...room.members.values()]) {
      if (m.streams === 0 && t - m.lastSeen > MEMBER_TIMEOUT_MS) {
        removeMember(room, m.id);
        changed = true;
      }
    }
    if (room.members.size === 0 && room.emptySince != null && t - room.emptySince > EMPTY_ROOM_MS) closeRoom(room, 'Rommet ble stengt fordi alle hadde gått');
    else if (t - room.activeAt > IDLE_ROOM_MS && ![...room.members.values()].some((m) => m.streams > 0)) closeRoom(room, 'Rommet ble stengt etter lang tid uten aktivitet');
    else if (changed) emit(room);
  }
}

let timer: NodeJS.Timeout | null = null;
export function startSweeper() {
  if (timer) return;
  timer = setInterval(() => sweep(), 15_000);
  timer.unref();
}

/** The room as one member sees it (JSON for the API and the event stream). */
export function view(room: Room, userId: string) {
  const t = partyClock.now();
  return {
    code: room.code,
    mode: room.mode,
    hostId: room.hostId,
    you: userId,
    /** the host let everybody play, pause and seek */
    everyoneControls: room.everyoneControls,
    isHost: room.hostId === userId,
    canControl: canControl(room, userId),
    createdAt: new Date(room.createdAt).toISOString(),
    members: [...room.members.values()]
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map((m) => ({
        buffering: !!m.buffering,
        id: m.id,
        name: m.name,
        avatarUrl: m.avatarUrl,
        avatar: m.avatar,
        isHost: m.id === room.hostId,
        online: m.streams > 0 || t - m.lastSeen < 20_000,
      })),
    item: room.item,
    started: room.started,
    playback: { ...room.playback },
    suggestions: [...room.suggestions]
      .sort((a, b) => b.votes.size - a.votes.size || a.at - b.at)
      .map((s) => ({ item: s.item, by: s.by, votes: [...s.votes], mine: s.votes.has(userId) })),
    /** votes needed for a majority (start without the host) */
    majority: Math.max(2, Math.floor(room.members.size / 2) + 1),
    /** newest CHAT_IN_VIEW messages, oldest first */
    queue: room.queue,
    chat: room.chat.slice(-CHAT_IN_VIEW).map((c) => ({ ...c, mine: c.by === userId })),
    /** reactions from the last REACTION_SHOW_MS (clients without the event stream show these) */
    reactions: room.reactions.filter((r) => t - r.at < REACTION_SHOW_MS),
    serverTime: t,
  };
}
export type RoomView = ReturnType<typeof view>;
