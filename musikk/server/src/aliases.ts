import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Oversettelse av Navidrome-id-er mellom stedene i klyngen.
 *
 * Navidrome hjemme og på hytta leser de samme musikkfilene, men gir dem ikke alltid samme id (og omslags-id-ene
 * har et tidsstempel som er forskjellig). Spillelister, favoritter og avspillinger i databasen peker på id-ene fra
 * stedet som ledet da de ble lagret. Her ligger en tabell «id fra et annet sted → id her», laget ved å finne
 * samme fil (samme sti) i begge. Navidrome-kilden slår opp her før den spør Navidrome.
 */
let file: string | null = null;
let map: Record<string, string> = {};
let loadedAt = 0;
let mtime = 0;

export function initAliases(dataDir: string) {
  file = join(dataDir, 'cluster', 'id-aliases.json');
  loadedAt = 0;
}

function current(): Record<string, string> {
  if (!file) return map;
  // Les fila på nytt når den endres (sjekkes høyst hvert 5. sekund).
  if (Date.now() - loadedAt > 5000) {
    loadedAt = Date.now();
    try {
      const m = existsSync(file) ? statSync(file).mtimeMs : 0;
      if (m !== mtime) { mtime = m; map = m ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>) : {}; }
    } catch { /* behold forrige */ }
  }
  return map;
}

/** Id for sang, album eller artist her. Ukjente id-er returneres uendret. */
export function aliasId(id: string): string {
  return current()[id] ?? id;
}

/** Omslags-id-er («al-<id>_<tid>», «mf-<id>_<tid>», «ar-<id>_<tid>»): oversett id-en inni. */
export function aliasCover(id: string): string {
  const m = /^(al|mf|ar)-(.+?)(_[0-9a-f]+)?$/.exec(id);
  if (!m) return aliasId(id);
  const to = current()[m[2]!];
  return to ? `${m[1]}-${to}` : id;
}

/** Legg til nye oversettelser (eldre beholdes, så id-er fra alle tidligere ledere virker). */
export function saveAliases(dataDir: string, add: Record<string, string>): number {
  const f = join(dataDir, 'cluster', 'id-aliases.json');
  let old: Record<string, string> = {};
  try { old = JSON.parse(readFileSync(f, 'utf8')) as Record<string, string>; } catch { /* ny */ }
  const next = { ...old, ...add };
  // En id som er «her» skal aldri oversettes videre (kan skje etter flere bytter fram og tilbake).
  for (const v of Object.values(add)) delete next[v];
  writeFileSync(f, JSON.stringify(next));
  if (file === f) loadedAt = 0;
  return Object.keys(add).length;
}
