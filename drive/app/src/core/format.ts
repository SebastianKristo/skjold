// Tall og datoer på norsk.

const UNITS = ['B', 'kB', 'MB', 'GB', 'TB'];

/** 1536 → «1,5 kB». Desimalkomma, én desimal under 10. */
export function formatBytes(n: number | null | undefined): string {
  let v = Math.max(0, Number(n) || 0);
  let i = 0;
  while (v >= 1000 && i < UNITS.length - 1) { v /= 1000; i += 1; }
  const s = i === 0 ? String(Math.round(v)) : v < 10 ? v.toFixed(1) : String(Math.round(v));
  return `${s.replace('.', ',')} ${UNITS[i]}`;
}

const MONTHS = ['jan.', 'feb.', 'mars', 'apr.', 'mai', 'juni', 'juli', 'aug.', 'sep.', 'okt.', 'nov.', 'des.'];

function toDate(t: number | string | Date): Date {
  return t instanceof Date ? t : new Date(typeof t === 'string' && /^\d+$/.test(t) ? Number(t) : t);
}

/** «i dag 14:05», «i går», «3. mars» eller «3. mars 2024». */
export function formatDate(t: number | string | Date | null | undefined, now: Date = new Date()): string {
  if (t === null || t === undefined || t === '') return '';
  const d = toDate(t);
  if (Number.isNaN(d.getTime())) return '';
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (diff === 0) return `i dag ${hm}`;
  if (diff === 1) return `i går ${hm}`;
  const base = `${d.getDate()}. ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base} ${d.getFullYear()}`;
}

/** «3 filer», «1 mappe». */
export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Andel brukt, 0–1. Uten kvote: null. */
export function usageFraction(used: number, quota: number | null | undefined): number | null {
  if (!quota || quota <= 0) return null;
  return Math.max(0, Math.min(1, used / quota));
}
