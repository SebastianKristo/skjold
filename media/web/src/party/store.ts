// «Se sammen»: one event stream per room for the whole tab, shared by the room page, the player and the mini player.
// The stream stays open a few seconds after the last user lets go, so moving between the room and the player does
// not reconnect. REST answers (pick, vote, pause …) are applied right away; the stream catches up after.
import { useCallback, useSyncExternalStore } from 'react';
import { party, type PartyReaction, type PartyRoom } from '../api/party';

export interface PartySnapshot {
  room: PartyRoom | null;
  /** the stream could not be opened / we are not in the room (Norwegian text) */
  error: string | null;
  /** the room ended (Norwegian reason) */
  closed: string | null;
  connected: boolean;
}

interface Conn {
  es: EventSource | null;
  snap: PartySnapshot;
  listeners: Set<() => void>;
  refs: number;
  closeTimer?: number;
}

const EMPTY: PartySnapshot = { room: null, error: null, closed: null, connected: false };
const conns = new Map<string, Conn>();

/** Server clock minus ours (ms): the largest of the recent samples (the one with the least network delay). */
let clockOffset = 0;
const samples: number[] = [];
function sample(serverTime: number) {
  samples.push(serverTime - Date.now());
  if (samples.length > 12) samples.shift();
  clockOffset = Math.max(...samples);
}
export const serverNow = () => Date.now() + clockOffset;

/** Position the room expects right now (seconds). */
export function expectedPosition(room: Pick<PartyRoom, 'playback'>): number {
  const p = room.playback;
  return p.playing ? p.position + ((serverNow() - p.at) / 1000) * p.rate : p.position;
}

function set(conn: Conn, patch: Partial<PartySnapshot>) {
  conn.snap = { ...conn.snap, ...patch };
  conn.listeners.forEach((l) => l());
}

function open(code: string, conn: Conn) {
  if (conn.es || conn.snap.closed) return;
  const es = new EventSource(party.eventsUrl(code));
  conn.es = es;
  es.addEventListener('state', (e) => {
    const room = JSON.parse((e as MessageEvent).data) as PartyRoom;
    sample(room.serverTime);
    set(conn, { room, error: null, connected: true });
  });
  es.addEventListener('reaction', (e) => emitReaction(code, JSON.parse((e as MessageEvent).data) as PartyReaction));
  es.addEventListener('ping', (e) => sample((JSON.parse((e as MessageEvent).data) as { serverTime: number }).serverTime));
  const stop = (patch: Partial<PartySnapshot>) => {
    es.close();
    conn.es = null;
    set(conn, { ...patch, connected: false });
  };
  es.addEventListener('closed', (e) => {
    if (getActiveParty() === code) setActiveParty(null);
    stop({ closed: (JSON.parse((e as MessageEvent).data) as { reason: string }).reason });
  });
  es.addEventListener('removed', (e) => {
    if (getActiveParty() === code) setActiveParty(null);
    stop({ error: (JSON.parse((e as MessageEvent).data) as { reason: string }).reason });
  });
  es.onerror = () => {
    if (es.readyState === EventSource.CLOSED) {
      // Refused (not a member / no such room): ask the API why.
      conn.es = null;
      set(conn, { connected: false });
      party.get(code).then(
        (room) => {
          // We are a member after all (e.g. joined meanwhile) – try again shortly.
          applyRoom(code, room);
          window.setTimeout(() => conn.refs > 0 && open(code, conn), 2000);
        },
        (err: Error) => {
          if (getActiveParty() === code) setActiveParty(null);
          set(conn, { error: err.message });
        },
      );
    } else set(conn, { connected: false }); // reconnecting by itself
  };
}

// ---------------------------------------------------------------- reactions (they float over the video, then they are gone)
const reactionListeners = new Map<string, Set<(r: PartyReaction) => void>>();
const seenReactions = new Set<string>();
function emitReaction(code: string, r: PartyReaction) {
  if (seenReactions.has(r.id)) return;
  seenReactions.add(r.id);
  if (seenReactions.size > 200) seenReactions.delete(seenReactions.values().next().value as string);
  reactionListeners.get(code)?.forEach((l) => l(r));
}
/** Listen for reactions in a room (from the event stream, and my own right away). */
export function onPartyReaction(code: string, cb: (r: PartyReaction) => void) {
  let set = reactionListeners.get(code);
  if (!set) reactionListeners.set(code, (set = new Set()));
  set.add(cb);
  return () => {
    set!.delete(cb);
  };
}
/** Send a reaction; it shows here at once (the stream's copy is skipped). */
export async function sendPartyReaction(code: string, emoji: string) {
  const r = await party.react(code, emoji);
  emitReaction(code, r);
  return r;
}

function connFor(code: string): Conn {
  let conn = conns.get(code);
  if (!conn) {
    conn = { es: null, snap: EMPTY, listeners: new Set(), refs: 0 };
    conns.set(code, conn);
  }
  return conn;
}

/** A REST answer: newer than what we have → show it now. */
export function applyRoom(code: string, room: PartyRoom) {
  const conn = connFor(code);
  sample(room.serverTime);
  const cur = conn.snap.room;
  if (cur && cur.serverTime > room.serverTime && cur.playback.seq >= room.playback.seq) return;
  set(conn, { room, error: null });
}

/** Forget a room locally (left / ended). */
export function dropRoom(code: string) {
  const conn = conns.get(code);
  if (!conn) return;
  conn.es?.close();
  conn.es = null;
  set(conn, { closed: conn.snap.closed ?? 'Du har forlatt rommet' });
  conns.delete(code);
}

/** Live room state; null code = not in a room. */
export function useParty(code: string | null): PartySnapshot {
  const subscribe = useCallback(
    (cb: () => void) => {
      if (!code) return () => undefined;
      const conn = connFor(code);
      conn.listeners.add(cb);
      conn.refs++;
      window.clearTimeout(conn.closeTimer);
      open(code, conn);
      return () => {
        conn.listeners.delete(cb);
        conn.refs--;
        if (conn.refs <= 0) {
          conn.closeTimer = window.setTimeout(() => {
            if (conn.refs > 0) return;
            conn.es?.close();
            conn.es = null;
            conns.delete(code);
          }, 8000);
        }
      };
    },
    [code],
  );
  const get = useCallback(() => (code ? connFor(code).snap : EMPTY), [code]);
  return useSyncExternalStore(subscribe, get, get);
}

// ---------------------------------------------------------------- the room this tab is in
// Joining or creating a room makes it «active» for the tab: the stream stays open while you browse, so you stay in the
// room after closing the player. «Forlat rommet», the room ending or being removed clears it.
const ACTIVE_KEY = 'skjold.party';
let active: string | null = (() => {
  try {
    return sessionStorage.getItem(ACTIVE_KEY);
  } catch {
    return null;
  }
})();
const activeListeners = new Set<() => void>();
export const getActiveParty = () => active;
export function setActiveParty(code: string | null) {
  if (active === code) return;
  active = code;
  try {
    if (code) sessionStorage.setItem(ACTIVE_KEY, code);
    else sessionStorage.removeItem(ACTIVE_KEY);
  } catch {
    /* private mode */
  }
  activeListeners.forEach((l) => l());
}
const subscribeActive = (cb: () => void) => {
  activeListeners.add(cb);
  return () => activeListeners.delete(cb);
};
export const useActiveParty = () => useSyncExternalStore(subscribeActive, getActiveParty, getActiveParty);

/** Keeps the active room's stream open (rendered once at app level). */
export function PartyPresence() {
  useParty(useActiveParty());
  return null;
}
