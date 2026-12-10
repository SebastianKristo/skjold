import type { Sql } from './db.js';
import { VISIBLE } from './assets.js';
import { LOCAL } from './routes/assets.js';

/**
 * «På denne dagen» som skjermsparer på Skjold-enhetene og TV-en.
 *
 * Hver enhet har en rad i `skjermsparere` med sin egen nøkkel og sine egne valg. Lista bygges slik:
 *
 * 1. Bilder tatt på samme dag (±1 dag) tidligere år, nyeste år først, favorittene først innen året.
 * 2. Er det for få (under `MIN_DAGEN`), fylles lista opp med favoritter, og så med nylige bilder (blandet, men likt
 *    hele dagen, så enhetene ikke hopper fram og tilbake).
 *
 * Valgene: `album_ids` og `person_ids` begrenser til bilder i de albumene eller med de personene (ett av dem holder).
 * Tomme lister betyr hele biblioteket. `skjul_private`: bilder i et privat album (`albums.is_private`) vises aldri.
 * Arkiverte bilder, videoer, papirkurven og avlukkede mapper er aldri med.
 */
export interface SkjermsparerValg {
  owner_id: string;
  album_ids: string[];
  person_ids: string[];
  skjul_private: boolean;
}

export type Kilde = 'dagen' | 'favoritt' | 'nylig';

export interface SkjermsparerBilde {
  id: string;
  kilde: Kilde;
  /** «For 3 år siden · Hytta» eller «Juli 2021 · Oslo». */
  tekst: string;
  years_ago: number | null;
  taken_at: string | null;
  width: number | null;
  height: number | null;
  sted: string | null;
}

/** Færre enn dette fra «på denne dagen», så fylles lista opp. */
export const MIN_DAGEN = 8;
/** Lengden på lista enheten får. */
export const MAKS = 60;

const MANEDER = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];

/** Teksten under bildet. */
export function skjermsparerTekst(b: { kilde: Kilde; years_ago: number | null; taken_at: string | null; sted: string | null }): string {
  let hva = '';
  if (b.kilde === 'dagen' && b.years_ago && b.years_ago > 0) {
    hva = `For ${b.years_ago === 1 ? 'ett' : b.years_ago} år siden`;
  } else if (b.taken_at) {
    const m = String(b.taken_at).match(/^(\d{4})-(\d{2})/);
    if (m) {
      const mnd = MANEDER[Number(m[2]) - 1] ?? '';
      hva = `${mnd.charAt(0).toUpperCase()}${mnd.slice(1)} ${m[1]}`;
    }
  }
  return [hva, b.sted?.trim() || null].filter(Boolean).join(' · ');
}

/** Gyldig dato (YYYY-MM-DD), ellers i dag (UTC, som minnene). */
export function dagensDato(v?: unknown): string {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) ? v : new Date().toISOString().slice(0, 10);
}

/** Hva som kan vises i det hele tatt. Parametrene: $1 eier, $4 skjul private. */
const GRUNN = `a.owner_id = $1 AND ${VISIBLE} AND NOT a.is_archived AND a.type = 'image'
  AND NOT ($4 AND EXISTS (SELECT 1 FROM album_assets aa JOIN albums al ON al.id = aa.album_id WHERE aa.asset_id = a.id AND al.is_private))`;

/** Album- og personvalgene: $2 album, $3 personer. Ett av dem holder; begge tomme = alt. */
const VALG = `((cardinality($2::uuid[]) = 0 AND cardinality($3::uuid[]) = 0)
  OR EXISTS (SELECT 1 FROM album_assets aa WHERE aa.asset_id = a.id AND aa.album_id = ANY($2::uuid[]))
  OR EXISTS (SELECT 1 FROM faces f WHERE f.asset_id = a.id AND f.person_id = ANY($3::uuid[])))`;

const FILTER = `${GRUNN} AND ${VALG}`;

/** Stedet i teksten: et (ikke privat) album bildet er i, ellers byen. Automatiske album for personer teller ikke. */
const STED = `COALESCE(
  (SELECT al.name FROM album_assets aa JOIN albums al ON al.id = aa.album_id
    WHERE aa.asset_id = a.id AND al.owner_id = a.owner_id AND NOT al.is_private AND al.person_id IS NULL
    ORDER BY al.created_at LIMIT 1),
  a.city)`;

const KOLONNER = `a.id, a.width, a.height, ${LOCAL}::text AS taken_at, ${STED} AS sted`;

/** Er bildet lov å vise på denne skjermspareren? (Samme regler som lista, uten album/person-valgene.) */
export async function kanVises(sql: Sql, v: SkjermsparerValg, assetId: string): Promise<boolean> {
  const rows = await sql.query(
    `SELECT 1 FROM assets a WHERE a.id = $2 AND ${GRUNN.replace('$4', '$3')}`,
    [v.owner_id, assetId, v.skjul_private],
  );
  return rows.length > 0;
}

/** Lista til skjermspareren for dagen `dato` (YYYY-MM-DD). */
export async function skjermsparerBilder(sql: Sql, v: SkjermsparerValg, dato: string): Promise<SkjermsparerBilde[]> {
  const p = [v.owner_id, v.album_ids, v.person_ids, v.skjul_private, dato];
  const dagen = await sql.query<{ id: string; width: number | null; height: number | null; taken_at: string | null; sted: string | null; years_ago: number }>(
    `SELECT ${KOLONNER}, (extract(year from $5::date) - extract(year from ${LOCAL}))::int AS years_ago
       FROM assets a
      WHERE ${FILTER}
        AND extract(year from ${LOCAL}) < extract(year from $5::date)
        AND abs((${LOCAL} + make_interval(years => (extract(year from $5::date) - extract(year from ${LOCAL}))::int))::date - $5::date) <= 1
      ORDER BY years_ago, a.is_favorite DESC, ${LOCAL}
      LIMIT ${MAKS}`,
    p,
  );
  const ut: SkjermsparerBilde[] = dagen.map((r) => lag(r, 'dagen', r.years_ago));
  if (ut.length >= MIN_DAGEN) return ut;
  const har = new Set(ut.map((b) => b.id));
  // Blandet, men likt hele dagen: rekkefølgen er en hash av id og dato.
  for (const [kilde, hvor] of [['favoritt', 'a.is_favorite'], ['nylig', 'true']] as const) {
    if (ut.length >= MAKS) break;
    const rows = await sql.query<{ id: string; width: number | null; height: number | null; taken_at: string | null; sted: string | null }>(
      `SELECT * FROM (SELECT ${KOLONNER}, ${LOCAL} AS t FROM assets a WHERE ${FILTER} AND ${hvor} AND NOT (a.id = ANY($6::uuid[]))
                       ORDER BY ${LOCAL} DESC LIMIT 400) x
        ORDER BY md5(x.id::text || $5::text) LIMIT ${MAKS}`,
      [...p, [...har]],
    );
    for (const r of rows) {
      if (ut.length >= MAKS) break;
      if (har.has(r.id)) continue;
      har.add(r.id);
      ut.push(lag(r, kilde, null));
    }
  }
  return ut;
}

function lag(r: { id: string; width: number | null; height: number | null; taken_at: string | null; sted: string | null }, kilde: Kilde, years: number | null): SkjermsparerBilde {
  const taken = r.taken_at ? String(r.taken_at).replace(' ', 'T') : null;
  const b = { id: r.id, kilde, years_ago: years, taken_at: taken, width: r.width, height: r.height, sted: r.sted ?? null };
  return { ...b, tekst: skjermsparerTekst(b) };
}
