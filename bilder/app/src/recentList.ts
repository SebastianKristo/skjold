// «Nylige søk» i Søk-fanen: hva som ble søkt på, med et ikon etter hva slags søk det var. Ren logikk (testes i test/).

export type RecentSearchKind = 'text' | 'screenshot' | 'person' | 'place' | 'camera' | 'date';

export interface RecentSearch {
  kind: RecentSearchKind;
  label: string;
  /** Søket i adressen (paramsFromFilters). */
  params: Record<string, string>;
}

export const MAX_RECENT = 8;

/** Lag en oppføring av søket. `personName` slår opp navnet til en person-ID. */
export function describeSearch(params: Record<string, string>, personName: (id: string) => string = () => 'Person'): RecentSearch | null {
  if (!Object.keys(params).length) return null;
  const q = params.q?.trim();
  if (q) return { kind: /skjermbild|screenshot/i.test(q) ? 'screenshot' : 'text', label: q, params };
  if (params.person) return { kind: 'person', label: params.person.split(',').filter(Boolean).map(personName).join(' og '), params };
  if (params.place) return { kind: 'place', label: params.place, params };
  if (params.kamera) return { kind: 'camera', label: params.kamera, params };
  if (params.from || params.to) return { kind: 'date', label: dateRangeLabel(params.from, params.to), params };
  if (params.type === 'video') return { kind: 'text', label: 'Videoer', params };
  if (params.type === 'live') return { kind: 'text', label: 'Levende bilder', params };
  if (params.fav) return { kind: 'text', label: 'Favoritter', params };
  return { kind: 'text', label: Object.values(params).join(' '), params };
}

const MONTHS = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];

/** «2022-11-01» – «2022-11-30» → «november 2022»; hele år → «2022»; ellers «1.11.2022 – 30.11.2022». */
export function dateRangeLabel(from?: string, to?: string): string {
  const f = from?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const t = to?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (f && t && f[1] === t[1] && f[2] === '01' && f[3] === '01' && t[2] === '12' && t[3] === '31') return f[1];
  if (f && t && f[1] === t[1] && f[2] === t[2] && f[3] === '01') {
    const last = new Date(Number(t[1]), Number(t[2]), 0).getDate();
    if (Number(t[3]) === last) return `${MONTHS[Number(f[2]) - 1]} ${f[1]}`;
  }
  const short = (m: RegExpMatchArray | null) => (m ? `${Number(m[3])}.${Number(m[2])}.${m[1]}` : '…');
  return `${short(f ?? null)} – ${short(t ?? null)}`;
}

/** Legg søket først. Samme søk flyttes opp i stedet for å stå to ganger. */
export function pushRecent(list: RecentSearch[], item: RecentSearch, max = MAX_RECENT): RecentSearch[] {
  const key = (r: RecentSearch) => JSON.stringify(Object.entries(r.params).sort());
  const k = key(item);
  return [item, ...list.filter((r) => key(r) !== k)].slice(0, max);
}
