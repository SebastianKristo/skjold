import { useSyncExternalStore } from 'react';
import { router } from 'expo-router';
import type { AssetType, SearchFilters, SearchType } from './types';

// Søkepanelet (som åpnes fra søkefeltet) og søket i adressen, så et søk kan deles og gå tilbake til.
// /utforsk?q=hytta&st=filename&person=a,b&place=Bergen&kamera=X100V&from=2024-01-01&to=2024-12-31&type=video&fav=1&arkiv=1

export const SEARCH_TYPES: { value: SearchType; label: string; hint: string }[] = [
  { value: 'smart', label: 'Innhold', hint: 'Prøv «sort bil», «hund på stranda» eller et navn og et motiv.' },
  { value: 'filename', label: 'Filnavn', hint: 'IMG_1234, hytta.jpg …' },
  { value: 'description', label: 'Beskrivelse', hint: 'Teksten du har skrevet til bildet' },
  { value: 'path', label: 'Sti/mappe', hint: 'Mappen bildet ligger i' },
];

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

export function filtersFromParams(p: Params): SearchFilters {
  const st = one(p.st);
  const type = one(p.type);
  return {
    q: one(p.q),
    searchType: SEARCH_TYPES.some((x) => x.value === st) ? (st as SearchType) : 'smart',
    person: one(p.person),
    place: one(p.place),
    from: one(p.from),
    to: one(p.to),
    type: type === 'image' || type === 'video' ? (type as AssetType) : type === 'live' ? 'live' : '',
    tag: one(p.tag),
    camera: one(p.kamera),
    favorite: one(p.fav) === '1',
    archived: one(p.arkiv) === '1',
  };
}

export function paramsFromFilters(f: SearchFilters): Record<string, string> {
  const out: Record<string, string> = {};
  if (f.q?.trim()) out.q = f.q.trim();
  if (f.searchType && f.searchType !== 'smart') out.st = f.searchType;
  if (f.person) out.person = f.person;
  if (f.place) out.place = f.place;
  if (f.from) out.from = f.from;
  if (f.to) out.to = f.to;
  if (f.type) out.type = f.type;
  if (f.tag) out.tag = f.tag;
  if (f.camera) out.kamera = f.camera;
  if (f.favorite) out.fav = '1';
  if (f.archived) out.arkiv = '1';
  return out;
}

/** Er det noe å søke etter? */
export const hasSearch = (f: SearchFilters) => Object.keys(paramsFromFilters(f)).length > 0;

export function runSearch(f: SearchFilters) {
  closeSearch();
  router.navigate({ pathname: '/utforsk', params: paramsFromFilters(f) } as never);
}

// ---------- panelet ----------
let state: { open: boolean; initial: SearchFilters } = { open: false, initial: {} };
const ls = new Set<() => void>();
const emit = () => ls.forEach((l) => l());

export function openSearch(initial: SearchFilters = {}) {
  state = { open: true, initial };
  emit();
}

export function closeSearch() {
  if (!state.open) return;
  state = { ...state, open: false };
  emit();
}

// ---------- søkefeltet i Søk-fanen ----------
const focusLs = new Set<() => void>();
/** Søkeknappen i fanekapselen: står du allerede i Søk, settes markøren i feltet. */
export function focusSearchField() { focusLs.forEach((l) => l()); }
export function onFocusSearchField(fn: () => void) { focusLs.add(fn); return () => { focusLs.delete(fn); }; }

export function useSearchPanel() {
  return useSyncExternalStore((l) => { ls.add(l); return () => { ls.delete(l); }; }, () => state);
}
