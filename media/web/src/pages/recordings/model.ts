// Opptaksmaskinen (docs/DIREKTE-TV.md § Opptak): rene hjelpere for oversikten – dagene i tidslinjen («I dag»,
// «I morgen», «Fredag 5. des.»), varighet, størrelse og tidsrom. Ingen avhengigheter, så de kan testes med `npm test`.

/** Bare det tidslinjen trenger fra et opptak */
export interface Timed {
  start: string;
}

const startOfDay = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};
const weekdayFmt = new Intl.DateTimeFormat('nb-NO', { weekday: 'long' });
const dateFmt = new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'short' });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** «I dag», «I morgen», «Fredag 5. des.» (lokal tid). */
export function dayLabel(at: number, now = Date.now()): string {
  const diff = Math.round((startOfDay(at) - startOfDay(now)) / 86_400_000);
  if (diff === 0) return 'I dag';
  if (diff === 1) return 'I morgen';
  if (diff === -1) return 'I går';
  const month = dateFmt.format(new Date(at)).replace(/\.$/, '');
  return `${cap(weekdayFmt.format(new Date(at)))} ${month}.`;
}

/** Grupperer etter dag (i rekkefølge), med overskrift. */
export function groupByDay<T extends Timed>(list: T[], now = Date.now()): { key: number; label: string; items: T[] }[] {
  const out: { key: number; label: string; items: T[] }[] = [];
  for (const r of [...list].sort((a, b) => Date.parse(a.start) - Date.parse(b.start))) {
    const key = startOfDay(Date.parse(r.start));
    let g = out[out.length - 1];
    if (!g || g.key !== key) {
      g = { key, label: dayLabel(Date.parse(r.start), now), items: [] };
      out.push(g);
    }
    g.items.push(r);
  }
  return out;
}

/** «45 min», «1 t», «1 t 30 min». */
export function durationText(seconds: number): string {
  const m = Math.max(1, Math.round(seconds / 60));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} t ${r} min` : `${h} t`;
}

/** «1,6 GB», «850 MB» (desimalt, som diskene). */
export function sizeText(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes)) return '–';
  if (bytes >= 1e12) return `${(bytes / 1e12).toLocaleString('nb-NO', { maximumFractionDigits: 1 })} TB`;
  if (bytes >= 1e9) return `${(bytes / 1e9).toLocaleString('nb-NO', { maximumFractionDigits: bytes < 1e10 ? 1 : 0 })} GB`;
  return `${Math.max(1, Math.round(bytes / 1e6)).toLocaleString('nb-NO')} MB`;
}

/** «≈ 1,6 GB/t» */
export const perHourText = (bytesPerHour: number | null | undefined) => (bytesPerHour ? `≈ ${sizeText(bytesPerHour)}/t` : '');

/** «Plass til ca. 42 timer i 720p» (null når det ikke er kjent). */
export function spaceText(hours: number | null | undefined, qualityLabel: string): string | null {
  if (hours == null) return null;
  if (hours < 1) return `Plass til under én time i ${qualityLabel}`;
  const h = hours < 10 ? Math.floor(hours) : hours;
  return `Plass til ca. ${h.toLocaleString('nb-NO')} ${h === 1 ? 'time' : 'timer'} i ${qualityLabel}`;
}

/** Ferdige tidsrom for serier */
export const TIME_WINDOWS: { id: string; label: string; from: string | null; to: string | null }[] = [
  { id: 'all', label: 'Hele døgnet', from: null, to: null },
  { id: 'evening', label: 'Kvelder', from: '18:00', to: '23:59' },
  { id: 'day', label: 'Dagtid', from: '06:00', to: '17:59' },
  { id: 'night', label: 'Natt', from: '00:00', to: '05:59' },
];

/** «Kvelder (18:00–23:59)», «Hele døgnet», «22:00–02:00». */
export function windowText(from: string | null | undefined, to: string | null | undefined): string {
  if (!from || !to) return 'Hele døgnet';
  const known = TIME_WINDOWS.find((w) => w.from === from && w.to === to);
  return known ? `${known.label} (${from}–${to})` : `${from}–${to}`;
}

/** Hvor langt opptaket har kommet (0–1). */
export function progress(from: string, to: string, now = Date.now()): number {
  const a = Date.parse(from);
  const b = Date.parse(to);
  return b > a ? Math.min(1, Math.max(0, (now - a) / (b - a))) : 0;
}

/** «12 min igjen», «1 t 5 min igjen» */
export const leftText = (to: string, now = Date.now()) => `${durationText(Math.max(60, (Date.parse(to) - now) / 1000))} igjen`;

/** «om 2 t 14 min», «om 5 min», «nå» */
export function untilText(at: string, now = Date.now()): string {
  const s = (Date.parse(at) - now) / 1000;
  if (s <= 60) return 'nå';
  if (s >= 86_400 * 2) return `om ${Math.round(s / 86_400)} dager`;
  return `om ${durationText(s)}`;
}

/** Lokal dato og klokkeslett → ISO («2026-12-02», «19:00»). */
export function localIso(date: string, hm: string): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const [h, mi] = hm.split(':').map(Number) as [number, number];
  return new Date(y, m - 1, d, h, mi).toISOString();
}

/** Slutt før start (over midnatt): neste dag. */
export function manualWindow(date: string, from: string, to: string): { start: string; end: string } {
  const start = localIso(date, from);
  let end = localIso(date, to);
  if (Date.parse(end) <= Date.parse(start)) end = new Date(Date.parse(end) + 86_400_000).toISOString();
  return { start, end };
}

/** «Reklame merket: 4 pauser», «Ingen reklame funnet», «Leter etter reklame …» */
export function commercialsText(c: { status: string | null; count: number } | null | undefined): string | null {
  if (!c?.status || c.status === 'off') return null;
  if (c.status === 'pending' || c.status === 'running') return 'Leter etter reklame …';
  if (c.status === 'failed') return 'Reklamesøket feilet';
  return c.count ? `Reklame merket: ${c.count} ${c.count === 1 ? 'pause' : 'pauser'}` : 'Ingen reklame funnet';
}

/** Starter sendingen i tidsrommet (lokal tid)? Også over midnatt. Uten tidsrom: ja. */
export function inWindow(startIso: string, from: string | null, to: string | null): boolean {
  if (!from || !to) return true;
  const mins = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
  const d = new Date(startIso);
  const m = d.getHours() * 60 + d.getMinutes();
  const f = mins(from);
  const t = mins(to);
  return f <= t ? m >= f && m <= t : m >= f || m <= t;
}

/** «≈ 560 MB for 40 min» (tom når størrelsen per time ikke er kjent). */
export function expectText(bytesPerHour: number | null | undefined, seconds: number): string {
  if (!bytesPerHour || !(seconds > 0)) return '';
  return `≈ ${sizeText((bytesPerHour * seconds) / 3600)} for ${durationText(seconds)}`;
}

/** Komprimeringen på et opptak (bare feltene teksten trenger) */
export interface CompressInfo {
  status: 'pending' | 'running' | 'done' | 'failed' | 'skipped' | null;
  progress: number | null;
  originalSize: number | null;
  size: number | null;
  error?: string | null;
}

/** «Komprimerer … 42 %», «Venter på komprimering», «2,1 GB → 540 MB», «Komprimeringen feilet», «Ble ikke mindre» (null = ingenting å vise). */
export function compressText(c: CompressInfo | null | undefined): string | null {
  if (!c?.status) return null;
  if (c.status === 'pending') return 'Venter på komprimering';
  if (c.status === 'running') return `Komprimerer … ${Math.round((c.progress ?? 0) * 100)} %`;
  if (c.status === 'failed') return 'Komprimeringen feilet – originalen er beholdt';
  if (c.status === 'skipped') return 'Ble ikke mindre – originalen er beholdt';
  return c.originalSize && c.size ? `${sizeText(c.originalSize)} → ${sizeText(c.size)}` : 'Komprimert';
}
