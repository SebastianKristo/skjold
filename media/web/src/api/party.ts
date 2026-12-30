// «Se sammen» (docs/API.md › Se sammen): rooms, codes and the shared timeline.
import { mediaUrl, request } from './client';
import type { ItemType, User } from './types';

export type PartyMode = 'host' | 'vote';

export interface PartyItem {
  id: string;
  type: Extract<ItemType, 'movie' | 'episode'>;
  title: string;
  year: number | null;
  showId: string | null;
  showTitle: string | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
  runtime: number | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  thumbUrl: string | null;
}

export interface PartyMember {
  id: string;
  name: string;
  avatarUrl: string | null;
  avatar: User['avatar'] | null;
  isHost: boolean;
  buffering?: boolean;
  online: boolean;
}

export interface PartyPlayback {
  playing: boolean;
  /** seconds, true at server time `at` (ms) */
  position: number;
  at: number;
  rate: number;
  seq: number;
  by: string | null;
  action: 'start' | 'play' | 'pause' | 'seek' | 'sync' | 'item' | null;
}

export interface PartySuggestion {
  item: PartyItem;
  by: string;
  votes: string[];
  mine: boolean;
}

export interface PartyChatMessage {
  id: string;
  by: string;
  name: string;
  text: string;
  /** server ms */
  at: number;
  mine: boolean;
}

export interface PartyReaction {
  id: string;
  by: string;
  name: string;
  emoji: string;
  /** server ms */
  at: number;
}

/** The reactions the server accepts (server/src/party/rooms.ts REACTIONS). */
export const PARTY_REACTIONS = ['❤️', '😂', '😮', '😢', '👏', '🔥', '🍿', '👀'] as const;

export interface PartyRoom {
  code: string;
  mode: PartyMode;
  hostId: string;
  you: string;
  isHost: boolean;
  canControl: boolean;
  /** «Gi kontroll til alle»: the host let everybody play, pause and seek */
  everyoneControls?: boolean;
  /** newest messages, oldest first (older servers: missing) */
  queue?: PartyItem[];
  chat?: PartyChatMessage[];
  /** reactions from the last few seconds */
  reactions?: PartyReaction[];
  createdAt: string;
  members: PartyMember[];
  item: PartyItem | null;
  started: boolean;
  playback: PartyPlayback;
  suggestions: PartySuggestion[];
  majority: number;
  serverTime: number;
}

const c = (code: string) => `/api/party/${encodeURIComponent(code)}`;

export const party = {
  queue: (code: string, action: 'add'|'remove'|'play', itemId: string) => request<PartyRoom>(c(code)+'/queue', {method:'POST',body:{action,itemId}}),
  buffer: (code: string, itemId: string, buffering: boolean) => request(c(code)+'/buffer', {method:'POST',body:{itemId,buffering}}),
  mine: () => request<PartyRoom[]>('/api/party'),
  create: (mode: PartyMode, itemId?: string | null) => request<PartyRoom>('/api/party', { method: 'POST', body: { mode, itemId: itemId ?? null } }),
  get: (code: string) => request<PartyRoom>(c(code)),
  join: (code: string) => request<PartyRoom>(`${c(code)}/join`, { method: 'POST', body: {} }),
  leave: (code: string) => request<{ ok: true }>(`${c(code)}/leave`, { method: 'POST', body: {} }),
  setItem: (code: string, itemId: string) => request<PartyRoom>(`${c(code)}/item`, { method: 'POST', body: { itemId } }),
  start: (code: string, position?: number) => request<PartyRoom>(`${c(code)}/start`, { method: 'POST', body: { position } }),
  playback: (code: string, action: 'play' | 'pause' | 'seek' | 'sync', position: number, playing?: boolean) =>
    request<PartyRoom>(`${c(code)}/playback`, { method: 'POST', body: { action, position, playing } }),
  setHost: (code: string, userId: string) => request<PartyRoom>(`${c(code)}/host`, { method: 'POST', body: { userId } }),
  suggest: (code: string, itemId: string) => request<PartyRoom>(`${c(code)}/suggest`, { method: 'POST', body: { itemId } }),
  vote: (code: string, itemId: string | null) => request<PartyRoom>(`${c(code)}/vote`, { method: 'POST', body: { itemId } }),
  removeSuggestion: (code: string, itemId: string) => request<PartyRoom>(`${c(code)}/suggestions/${encodeURIComponent(itemId)}`, { method: 'DELETE' }),
  setEveryoneControls: (code: string, everyone: boolean) => request<PartyRoom>(`${c(code)}/control`, { method: 'POST', body: { everyone } }),
  chat: (code: string, text: string) => request<PartyRoom>(`${c(code)}/chat`, { method: 'POST', body: { text } }),
  react: (code: string, emoji: string) => request<PartyReaction>(`${c(code)}/react`, { method: 'POST', body: { emoji } }),
  winner: (code: string) => request<PartyRoom>(`${c(code)}/winner`, { method: 'POST', body: {} }),
  end: (code: string) => request<{ ok: true }>(`${c(code)}/end`, { method: 'POST', body: {} }),
  eventsUrl: (code: string) => mediaUrl(`${c(code)}/events`)!,
};

/** «ABCD1234» – the code characters (no 0/O, 1/I/L). */
export const PARTY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const cleanPartyCode = (v: string) => [...v.toUpperCase()].filter((ch) => PARTY_ALPHABET.includes(ch)).join('').slice(0, 8);
export const partyInviteUrl = (code: string) => `${window.location.origin}/se-sammen/${code}`;
