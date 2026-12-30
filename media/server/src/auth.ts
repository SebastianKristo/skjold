import { languageDefaults } from './services/options.js';
import crypto from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import { get, run, json } from './db.js';
import { HttpError, newId, now } from './util/misc.js';
import { avatarUrlFor } from './avatars.js'; // also adds the active/source/display_name/avatar_* columns
import { profileFields, type ProfileColumns } from './profiles/schema.js'; // also adds the profile columns (docs/PROFILES.md)
import { defaultPreferences, readPreferences, type Preferences } from './preferences.js';

// Innstillingene (og flyttingen av den gamle «Hopp over intro automatisk») ligger i preferences.ts.
export { defaultPreferences, type Preferences } from './preferences.js';
export { ACCENT_THEMES, validatePreferences, type AccentTheme } from './preferences.js';

export interface UserRow extends ProfileColumns {
  id: string;
  username: string;
  password_hash: string;
  is_admin: number;
  preferences: string;
  active?: number | null;
  source?: string | null;
  display_name?: string | null;
  avatar_etag?: string | null;
}

export interface AuthUser {
  id: string;
  username: string;
  isAdmin: boolean;
  isKid?: boolean;
  maxRating?: string | null;
  preferences: Preferences;
  token: string;
  /** true when this token came from «Logg inn med Skjold» / Skjold Cloud (tokens.via = 'skjold') */
  skjoldSession: boolean;
}

/** tokens.via / exchange_codes.via for sign-ins with the Skjold account. */
export const VIA_SKJOLD = 'skjold';

const SCRYPT = { N: 16384, r: 8, p: 1 };

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64, SCRYPT);
  return ['scrypt', salt.toString('base64'), hash.toString('base64')].join(':');
}

export function verifyPassword(password: string, stored: string): boolean {
  const [alg, saltB64, hashB64] = stored.split(':');
  if (alg !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = crypto.scryptSync(password, Buffer.from(saltB64, 'base64'), expected.length, SCRYPT);
  return crypto.timingSafeEqual(expected, actual);
}

/** Marker hash for accounts without a password (created from a Skjold account) – verifyPassword() always fails. */
export const NO_PASSWORD = '!nopassword';
export const hasPassword = (stored: string) => !stored.startsWith('!');

export function createUser(username: string, password: string, isAdmin: boolean) {
  if (!username?.trim() || !password || password.length < 4)
    throw new HttpError(400, 'Brukernavn og passord (minst 4 tegn) kreves');
  if (get('SELECT id FROM users WHERE username = ?', username.trim())) throw new HttpError(409, 'Brukernavnet er tatt');
  const id = newId();
  run(
    'INSERT INTO users (id, username, password_hash, is_admin, preferences, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    id,
    username.trim(),
    hashPassword(password),
    isAdmin ? 1 : 0,
    JSON.stringify({...defaultPreferences,...languageDefaults()}),
    now(),
  );
  return id;
}

/** `via` = how the user signed in ('skjold' for the Skjold account, else null). */
/** `skjoldSid`: Skjold-økten (sid i id_token), så felles utlogging fra Skjold Cloud finner tokenet. */
export function issueToken(userId: string, deviceName?: string, deviceType?: string, via?: string | null, skjoldSid?: string | null) {
  const token = crypto.randomBytes(32).toString('base64url');
  run(
    'INSERT INTO tokens (token, user_id, device_name, device_type, via, created_at, last_seen_at, skjold_sid) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    token,
    userId,
    deviceName ?? null,
    deviceType ?? null,
    via ?? null,
    now(),
    now(),
    skjoldSid ?? null,
  );
  return token;
}

export function publicUser(row: UserRow) {
  return {
    id: row.id,
    username: row.username,
    isAdmin: !!row.is_admin,
    /** false for accounts created from a Skjold account (Skjold Cloud setup) until a password is chosen */
    hasPassword: hasPassword(row.password_hash),
    /** name from Skjold (null for local users) – clients show it instead of the username when set */
    displayName: row.display_name ?? null,
    /** `/api/users/:id/avatar?v=…` or null */
    avatarUrl: avatarUrlFor(row),
    /** 'skjold' = created from a Skjold account (Skjold Cloud) */
    source: row.source ?? null,
    active: row.active !== 0,
    // household profiles: avatar, isKid, maxRating, hasPin, inHousehold
    ...profileFields(row),
    preferences: readPreferences(json<Record<string, unknown>>(row.preferences, {})),
  };
}

/** publicUser() for the signed-in user, with `skjoldSession` (the web shows the Skjold ring when true). */
/** The user is tied to a Skjold account (created from Skjold Cloud, or linked under Innlogging) – clients show the ring. */
export function skjoldLinkedFor(row: Pick<UserRow, 'id'> & { source?: string | null }): boolean {
  if (row.source === 'skjold') return true;
  try {
    return !!get('SELECT 1 AS x FROM skjold_id_links WHERE user_id = ? LIMIT 1', row.id);
  } catch {
    return false; // table not created yet (no Skjold sign-in set up)
  }
}

export function selfUser(row: UserRow, skjoldSession: boolean) {
  return { ...publicUser(row), skjoldSession, skjoldLinked: skjoldLinkedFor(row) };
}

const touchCache = new Map<string, number>();

export function userFromToken(token: string | undefined): AuthUser | null {
  if (!token) return null;
  const row = get<UserRow & { token: string; via: string | null }>(
    'SELECT u.*, t.token, t.via FROM tokens t JOIN users u ON u.id = t.user_id WHERE t.token = ? AND u.active != 0',
    token,
  );
  if (!row) return null;
  const last = touchCache.get(token) ?? 0;
  if (Date.now() - last > 60_000) {
    touchCache.set(token, Date.now());
    run('UPDATE tokens SET last_seen_at = ? WHERE token = ?', now(), token);
  }
  return { ...publicUser(row), token, skjoldSession: row.via === VIA_SKJOLD };
}

export function tokenFromRequest(req: FastifyRequest): string | undefined {
  const h = req.headers.authorization;
  if (h?.startsWith('Bearer ')) return h.slice(7).trim();
  // ?token= er for spillere og bildelastere (de kan ikke sette headere): bare for GET og HEAD. Endringer krever
  // Authorization eller X-Skjold-Token, så en adresse som har lekket (logg, Referer, delt lenke) ikke kan endre noe.
  const q = req.method === 'GET' || req.method === 'HEAD' ? (req.query as Record<string, string> | undefined)?.token : undefined;
  if (q) return q;
  const xt = req.headers['x-skjold-token'];
  if (typeof xt === 'string') return xt;
  return undefined;
}

declare module 'fastify' {
  interface FastifyRequest {
    user: AuthUser;
  }
}

export function requireAdmin(req: FastifyRequest) {
  if (!req.user?.isAdmin) throw new HttpError(403, 'Krever administrator');
}
