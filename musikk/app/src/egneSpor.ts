import type { Track, SearchResponse } from './types';

type Sang = Pick<Track, 'title' | 'artist'> & { durationMs?: number | null };
const normal = (s: string) => s.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

export function sammeSang(a: Sang, b: Sang) {
  if (!a.artist.trim() || !a.title.trim()) return false;
  if (normal(a.title) !== normal(b.title) || normal(a.artist) !== normal(b.artist)) return false;
  // Behold versjonsnavn som «live». Lengden kan variere litt med stillhet i opptaket.
  return !a.durationMs || !b.durationMs || Math.abs(a.durationMs - b.durationMs) <= 3000;
}

export function egneSpor(sok: string, nedlastet: Track[], svar?: SearchResponse) {
  const ord = normal(sok).split(' ');
  const resultat = new Map<string, Track>();
  const leggTil = (t: Track) => {
    if (t.podcast || t.book || t.radio || t.url || t.id.startsWith('youtube:') || t.sourceId === 'youtube') return;
    if (!resultat.has(t.id)) resultat.set(t.id, t);
  };
  if (!sok.trim()) return [];
  for (const t of nedlastet) {
    const tekst = normal([t.artist, t.title, t.album].join(' '));
    if (ord.every(del => tekst.includes(del))) leggTil(t);
  }
  for (const t of svar?.tracks ?? []) leggTil(t);
  for (const sang of svar?.artist?.songs ?? []) {
    if (sang.track && sammeSang(sang, sang.track)) leggTil(sang.track);
  }
  return [...resultat.values()];
}
