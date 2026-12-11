// Hvem Skjold Glimt snakker på vegne av: samtykket per bruker, koblingskodene og lenkene.
//
// - Samtykket «La Skjold Glimt bruke Glimt-minnet og samtalene mine» er per bruker og av som standard (kv: glimt_tjeneste_samtykke).
// - En lenke kobler én bruker i Skjold Glimt til én bruker i Skjoldlab. Den lages på to måter:
//     via 'skjold': Skjold Glimt sender brukerens Skjold-konto (`sub`). Den må være koblet til nøyaktig én Skjoldlab-bruker
//                   (server/cloud/konto.js). Lenken virker bare så lenge den samme Skjold-kontoen fortsatt er koblet.
//     via 'kode':   brukeren lager en engangskode i Skjoldlab (8 tegn, 10 minutter) og skriver den inn i Skjold Glimt.
// - Lenken er et tilfeldig token (sgl_…) som Skjold Glimt sender i X-Skjold-Glimt-Lenke. Bare SHA-256 av det lagres.
//   Lenken er bundet til tjenestenøkkelen den ble laget med. En annen nøkkel kan ikke bruke den.
// - Brukeren ser lenkene i Konto og sikkerhet og kan fjerne dem. Slår brukeren av samtykket, avvises alle kall straks.
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { db, q, kv } from '../../db.js';
import { userInfo } from '../../auth/session.js';
import { brukerForSub } from '../../cloud/konto.js';

db.exec(`CREATE TABLE IF NOT EXISTS glimt_tjeneste_lenker (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, nokkel_id TEXT NOT NULL, hash TEXT NOT NULL UNIQUE,
  via TEXT NOT NULL, sub TEXT, glimt_navn TEXT NOT NULL DEFAULT '', laget INTEGER NOT NULL, sist_brukt INTEGER);
CREATE INDEX IF NOT EXISTS glimt_tjeneste_lenker_user ON glimt_tjeneste_lenker(user_id);
CREATE TABLE IF NOT EXISTS glimt_tjeneste_koder (user_id TEXT PRIMARY KEY, hash TEXT NOT NULL UNIQUE, utloper INTEGER NOT NULL);`);

const SAMTYKKE = 'glimt_tjeneste_samtykke';
export const LENKE_PREFIKS = 'sgl_';
export const KODE_MS = 10 * 60_000;
const MAKS_LENKER = 10;
const ALFABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // uten 0/O og 1/I
const hash = (s) => createHash('sha256').update(String(s)).digest('hex');

/** Har brukeren slått på «La Skjold Glimt bruke Glimt-minnet og samtalene mine»? Av som standard. */
export const samtykkeFor = (u) => kv.get(u, SAMTYKKE, false) === true;
export const settSamtykke = (u, pa) => kv.set(u, SAMTYKKE, pa === true);

/** Lager en ny engangskode for brukeren (den gamle slutter å virke). → {kode, utloper} */
export function lagKode(u, now = Date.now()) {
  const kode = Array.from({ length: 8 }, () => ALFABET[randomInt(ALFABET.length)]).join('');
  q('INSERT INTO glimt_tjeneste_koder(user_id, hash, utloper) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET hash=excluded.hash, utloper=excluded.utloper').run(u, hash(kode), now + KODE_MS);
  return { kode: `${kode.slice(0, 4)}-${kode.slice(4)}`, utloper: new Date(now + KODE_MS).toISOString() };
}
const normKode = (k) => String(k ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
/** Finner brukeren som eier koden og bruker den opp (engangskode). → bruker-id | null */
export function brukKode(kode, now = Date.now()) {
  const k = normKode(kode);
  if (k.length !== 8) return null;
  const r = q('SELECT * FROM glimt_tjeneste_koder WHERE hash=?').get(hash(k));
  if (!r) return null;
  q('DELETE FROM glimt_tjeneste_koder WHERE user_id=?').run(r.user_id);
  return r.utloper > now ? r.user_id : null;
}

/** Lager en lenke. → {token, lenke} | {error, status} */
export function lagLenke({ nokkel, kode, sub, glimtNavn = '' }) {
  let user = null, via;
  if (kode) { via = 'kode'; user = brukKode(kode); if (!user) return { error: 'Koden er feil eller gått ut. Lag en ny i Skjoldlab: Innstillinger → Konto og sikkerhet → Skjold Glimt.', status: 403 }; }
  else if (sub) { via = 'skjold'; user = brukerForSub(sub); if (!user) return { error: 'Ingen bruker i Skjoldlab har koblet denne Skjold-kontoen. Koble den i Skjoldlab: Innstillinger → Konto og sikkerhet → Skjold-konto, eller bruk en kode.', status: 404 }; }
  else return { error: 'Send sub (Skjold-kontoen) eller kode', status: 400 };
  if (!userInfo(user)) return { error: 'Brukeren finnes ikke', status: 404 };
  if (!samtykkeFor(user)) return { error: 'Brukeren har ikke slått på «La Skjold Glimt bruke Glimt-minnet og samtalene mine» i Skjoldlab.', status: 403, samtykke: false };
  const l = q('SELECT id FROM glimt_tjeneste_lenker WHERE user_id=? ORDER BY laget').pluck().all(user);
  for (const id of l.slice(0, Math.max(0, l.length - MAKS_LENKER + 1))) q('DELETE FROM glimt_tjeneste_lenker WHERE id=?').run(id);
  const token = LENKE_PREFIKS + randomBytes(32).toString('base64url');
  const id = randomBytes(6).toString('hex');
  q('INSERT INTO glimt_tjeneste_lenker(id, user_id, nokkel_id, hash, via, sub, glimt_navn, laget) VALUES(?,?,?,?,?,?,?,?)')
    .run(id, user, nokkel.id, hash(token), via, via === 'skjold' ? String(sub) : null, String(glimtNavn ?? '').replace(/[\u0000-\u001f]/g, '').slice(0, 80), Date.now());
  return { token, lenke: { id, user, via } };
}

/**
 * Lenken i forespørselen, sjekket på nytt hver gang. → {lenke, user} | {error, status, samtykke?}
 * Krav: samme tjenestenøkkel, brukeren finnes, samtykket er på, og for via 'skjold': Skjold-kontoen er fortsatt koblet til brukeren.
 */
export function lenkeFra(token, nokkel) {
  const t = String(token ?? '');
  if (!t.startsWith(LENKE_PREFIKS)) return { error: 'Lenken mangler (X-Skjold-Glimt-Lenke). Koble brukeren med POST /koble først.', status: 401 };
  const r = q('SELECT * FROM glimt_tjeneste_lenker WHERE hash=?').get(hash(t));
  if (!r || r.nokkel_id !== nokkel.id) return { error: 'Ukjent lenke. Brukeren må kobles på nytt.', status: 401 };
  if (!userInfo(r.user_id)) return { error: 'Brukeren finnes ikke lenger', status: 401 };
  if (r.via === 'skjold' && brukerForSub(r.sub) !== r.user_id) return { error: 'Skjold-kontoen er ikke lenger koblet til brukeren i Skjoldlab. Koble på nytt.', status: 401 };
  if (!samtykkeFor(r.user_id)) return { error: 'Brukeren har slått av «La Skjold Glimt bruke Glimt-minnet og samtalene mine» i Skjoldlab.', status: 403, samtykke: false };
  if (!r.sist_brukt || Date.now() - r.sist_brukt > 60_000) q('UPDATE glimt_tjeneste_lenker SET sist_brukt=? WHERE id=?').run(Date.now(), r.id);
  return { lenke: r, user: r.user_id };
}
export const fjernLenkeMedToken = (token) => q('DELETE FROM glimt_tjeneste_lenker WHERE hash=?').run(hash(token)).changes > 0;

/** Brukerens lenker (til Konto og sikkerhet). */
export const lenkerFor = (u) => q('SELECT id, via, glimt_navn, laget, sist_brukt FROM glimt_tjeneste_lenker WHERE user_id=? ORDER BY laget DESC').all(u)
  .map((r) => ({ id: r.id, via: r.via, glimtNavn: r.glimt_navn || null, laget: new Date(r.laget).toISOString(), sistBrukt: r.sist_brukt ? new Date(r.sist_brukt).toISOString() : null }));
export const fjernLenke = (u, id) => q('DELETE FROM glimt_tjeneste_lenker WHERE id=? AND user_id=?').run(String(id), u).changes > 0;
