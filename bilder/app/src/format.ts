// Datoer og tall på norsk. Skrevet for hånd, så det blir likt på alle plattformer (Hermes har ikke alltid nb-NO).

export const MONTHS = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
export const MONTHS_SHORT = ['jan.', 'feb.', 'mars', 'apr.', 'mai', 'juni', 'juli', 'aug.', 'sep.', 'okt.', 'nov.', 'des.'];
const DAYS = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];
const DAYS_SHORT = ['søn.', 'man.', 'tir.', 'ons.', 'tor.', 'fre.', 'lør.'];

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Lokal dato (åååå-mm-dd) for en ISO-tid. Bildene grupperes på dagen de ble tatt der du er. */
export function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** «2026-11» → «November 2026». */
export function bucketLabel(bucket: string): string {
  const [y, m] = bucket.split('-').map(Number);
  return `${cap(MONTHS[(m || 1) - 1])} ${y}`;
}

/** «2026-11» → «nov. 2026» (rullefeltet). */
export function bucketShort(bucket: string): string {
  const [y, m] = bucket.split('-').map(Number);
  return `${MONTHS_SHORT[(m || 1) - 1]} ${y}`;
}

/** Overskrift for en dag i tidslinjen: «I dag», «I går», «Lør. 28. nov.» (med år hvis det ikke er i år). */
export function dayLabel(key: string, now = new Date()): string {
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((today.getTime() - date.getTime()) / 86400000);
  if (diff === 0) return 'I dag';
  if (diff === 1) return 'I går';
  // «søn. 8. nov.», som i Immich, men på norsk.
  const base = `${DAYS_SHORT[date.getDay()]} ${d}. ${MONTHS_SHORT[m - 1]}`;
  return y === now.getFullYear() ? base : `${base} ${y}`;
}

/** «Lørdag 28. november 2026 kl. 14.05». */
export function longDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${cap(DAYS[d.getDay()])} ${d.getDate()}. ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function time(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`;
}

export function shortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getDate()}. ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

export function duration(ms?: number | null): string {
  if (!ms) return '';
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

export function bytes(n?: number | null): string {
  if (!n) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} kB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1).replace('.', ',')} MB`;
  return `${(n / 1024 ** 3).toFixed(2).replace('.', ',')} GB`;
}

/** 12345 → «12 345». */
export function count(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function plural(n: number, one: string, many: string): string {
  return `${count(n)} ${n === 1 ? one : many}`;
}

export function ago(iso?: string | number | null): string {
  if (!iso) return 'aldri';
  const t = typeof iso === 'number' ? iso : new Date(iso).getTime();
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'akkurat nå';
  if (s < 3600) return `for ${Math.round(s / 60)} min siden`;
  if (s < 86400) return `for ${Math.round(s / 3600)} t siden`;
  return `for ${Math.round(s / 86400)} d siden`;
}
