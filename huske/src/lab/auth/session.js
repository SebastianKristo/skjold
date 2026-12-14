// Skjold Huske · brukerne, med samme form som server/auth/session.js i Skjoldlab (det Gjøremål- og Huske-koden bruker):
// userInfo(id), listUsers(), isAdmin(id) og sessionUser(c). Innloggingen selv (økter, app-token, Skjold) står i src/app.js.
import { db } from '../db.js';

const cap = (s) => String(s ?? '').charAt(0).toUpperCase() + String(s ?? '').slice(1);
/** Profilbildet: Skjold-bildet (https) når brukeren har logget inn med Skjold, ellers ingen (klientene viser initialer). */
const bilde = (u) => (/^https:\/\//i.test(u.avatar ?? '') ? u.avatar : null);
export const publicUser = (u) => u && { id: u.id, username: u.username, role: u.role, name: u.name || cap(u.username), displayName: u.name || cap(u.username),
  totp: false, isMainAdmin: !!u.is_main_admin, avatarUrl: bilde(u), skjold: !!u.skjold_sub, hasPassword: !!u.pw_hash };
const userRow = (id) => (id ? db.prepare('SELECT * FROM users WHERE id=?').get(String(id)) : null);

/** {id, username, role, name, displayName, avatarUrl} eller null. */
export const userInfo = (id) => publicUser(userRow(id)) ?? null;
export const listUsers = () => db.prepare("SELECT * FROM users ORDER BY role='admin' DESC, created").all().map(publicUser);
export const isAdmin = (id) => userRow(id)?.role === 'admin';
/** Brukeren fra økt-informasjonskapselen (src/app.js setter den før rutene kjøres). */
export const sessionUser = (c) => c.get?.('okt') ?? null;
