// «Fjern fra Nylig sett» (docs/API.md): titler brukeren har tatt ut av radene «Nylig sett» og «Nylig sette episoder».
// Bare radene endres; sett-merket og historikken står som før. En tittel kommer tilbake av seg selv når den (eller en
// episode i serien) blir sett igjen etter at den ble fjernet.
import { all, db, run } from './db.js';

db.exec(`CREATE TABLE IF NOT EXISTS hidden_watched (
  user_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  hidden_at TEXT NOT NULL,
  PRIMARY KEY (user_id, item_id)
)`);

/** Radene i «Anbefalt» som viser det brukeren har sett. */
export const WATCHED_ROW_KEYS: ReadonlySet<string> = new Set(['watched', 'watched-episodes']);

/** Skjuler titlene (film, episode og serien til episoden) fra «Nylig sett» fra nå av. */
export function hideWatched(userId: string, ids: (string | null | undefined)[], at = new Date()) {
  const when = at.toISOString();
  for (const id of new Set(ids.filter((x): x is string => !!x))) {
    run(
      `INSERT INTO hidden_watched (user_id, item_id, hidden_at) VALUES (?, ?, ?)
       ON CONFLICT (user_id, item_id) DO UPDATE SET hidden_at = excluded.hidden_at`,
      userId, id, when,
    );
  }
}

/** Sett igjen: tittelen (og serien) skal vises i «Nylig sett» igjen. */
export function unhideWatched(userId: string, ids: (string | null | undefined)[]) {
  for (const id of new Set(ids.filter((x): x is string => !!x))) run('DELETE FROM hidden_watched WHERE user_id = ? AND item_id = ?', userId, id);
}

/** Har brukeren fjernet noe fra «Nylig sett»? (Billig sjekk før motoren slår opp serien.) */
export function hasHiddenWatched(userId: string): boolean {
  return all('SELECT 1 FROM hidden_watched WHERE user_id = ? LIMIT 1', userId).length > 0;
}

function hiddenFor(userId: string): Map<string, number> {
  const rows = all<{ item_id: string; hidden_at: string }>('SELECT item_id, hidden_at FROM hidden_watched WHERE user_id = ?', userId);
  return new Map(rows.map((r) => [r.item_id, Date.parse(r.hidden_at)]));
}

interface Card {
  id: string;
  showId?: string | null;
  userData?: { lastPlayedAt?: string | null } | null;
}

/** Skjult når filmen, episoden eller serien er fjernet, og den ikke er sett etter det. */
function isHidden(hidden: Map<string, number>, item: Card): boolean {
  const last = item.userData?.lastPlayedAt ? Date.parse(item.userData.lastPlayedAt) : NaN;
  for (const key of [item.id, item.showId]) {
    const at = key ? hidden.get(key) : undefined;
    if (at === undefined) continue;
    if (Number.isNaN(last) || last <= at) return true;
  }
  return false;
}

/** Tar de fjernede titlene ut av «Nylig sett»-radene; en rad som blir tom, faller bort. Andre rader er urørt. */
export function filterHiddenWatched<R extends { key: string; items: Card[] }>(userId: string, rows: R[]): R[] {
  if (!rows.some((r) => WATCHED_ROW_KEYS.has(r.key))) return rows;
  const hidden = hiddenFor(userId);
  if (!hidden.size) return rows;
  return rows
    .map((r) => (WATCHED_ROW_KEYS.has(r.key) ? { ...r, items: r.items.filter((it) => !isHidden(hidden, it)) } : r))
    .filter((r) => !WATCHED_ROW_KEYS.has(r.key) || r.items.length > 0);
}
