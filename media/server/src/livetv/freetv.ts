/**
 * Gratis kanaler fra Free-TV-listen (github.com/Free-TV/IPTV): et åpent prosjekt som bare tar med kanaler som
 * sendes gratis i hjemlandet (bakkenett, satellitt eller kringkasterens egen nettstrøm) – ingen betalingskanaler.
 * Én kilde per land, med programoversikt fra epgshare01 der den finnes. Mange kanaler er sperret utenfor landet.
 */
const BASE = 'https://raw.githubusercontent.com/Free-TV/IPTV/master/playlists';
const EPG = (code: string) => `https://epgshare01.online/epgshare01/epg_ripper_${code}.xml.gz`;

export interface FreeTvCountry {
  id: string;
  /** Navn på norsk */
  name: string;
  /** Filnavnet hos Free-TV (playlist_<file>.m3u8) */
  file: string;
  /** Landkoden hos epgshare01 (programoversikt), null = ingen */
  epg: string | null;
  /** Pluto TV-listen hos iptv-org (streams/<kode>_pluto.m3u) i stedet for Free-TV; Skjold lager programoversikten */
  pluto?: string;
}

export const FREE_TV_COUNTRIES: FreeTvCountry[] = [
  { id: 'no', name: 'Norge', file: 'norway', epg: 'NO1' },
  { id: 'se', name: 'Sverige', file: 'sweden', epg: 'SE1' },
  { id: 'dk', name: 'Danmark', file: 'denmark', epg: 'DK1' },
  { id: 'fi', name: 'Finland', file: 'finland', epg: 'FI1' },
  { id: 'is', name: 'Island', file: 'iceland', epg: null },
  { id: 'gb', name: 'Storbritannia', file: 'uk', epg: 'UK1' },
  { id: 'ie', name: 'Irland', file: 'ireland', epg: 'IE1' },
  { id: 'us', name: 'USA', file: 'usa', epg: 'US1' },
  { id: 'ca', name: 'Canada', file: 'canada', epg: 'CA1' },
  { id: 'au', name: 'Australia', file: 'australia', epg: 'AU1' },
  { id: 'de', name: 'Tyskland', file: 'germany', epg: 'DE1' },
  { id: 'nl', name: 'Nederland', file: 'netherlands', epg: 'NL1' },
  { id: 'fr', name: 'Frankrike', file: 'france', epg: 'FR1' },
  { id: 'es', name: 'Spania', file: 'spain', epg: 'ES1' },
  { id: 'it', name: 'Italia', file: 'italy', epg: 'IT1' },
];

/**
 * Alle Pluto TV-kanalene i et land, fra iptv-org (github.com/iptv-org/iptv, streams/<land>_pluto.m3u). Kanal-id-ene er
 * ulike fra land til land, og Pluto gir bare strømmen til landet serveren (eller noden) står i. Skjold spiller dem med
 * sin egen Pluto-økt (pluto.ts) og lager programoversikten fra Plutos guide.
 */
export const PLUTO_COUNTRIES: FreeTvCountry[] = [
  { id: 'pluto-no', name: 'Norge', file: '', epg: null, pluto: 'no' },
  { id: 'pluto-se', name: 'Sverige', file: '', epg: null, pluto: 'se' },
  { id: 'pluto-dk', name: 'Danmark', file: '', epg: null, pluto: 'dk' },
  { id: 'pluto-uk', name: 'Storbritannia', file: '', epg: null, pluto: 'uk' },
  { id: 'pluto-us', name: 'USA', file: '', epg: null, pluto: 'us' },
  { id: 'pluto-de', name: 'Tyskland', file: '', epg: null, pluto: 'de' },
];

export const freeTvCountry = (id: unknown) => FREE_TV_COUNTRIES.find((c) => c.id === id) ?? PLUTO_COUNTRIES.find((c) => c.id === id);

export function freeTvSource(c: FreeTvCountry) {
  if (c.pluto) return { name: `Pluto TV – ${c.name}`, m3uUrl: `https://raw.githubusercontent.com/iptv-org/iptv/master/streams/${c.pluto}_pluto.m3u`, xmltvUrl: null };
  return { name: `Free-TV – ${c.name}`, m3uUrl: `${BASE}/playlist_${c.file}.m3u8`, xmltvUrl: c.epg ? EPG(c.epg) : null };
}

/**
 * Navn uten Free-TV-merkene (Ⓖ sperret utenfor landet, Ⓨ YouTube, Ⓢ …), og kanaler som bare er en YouTube-side
 * tas ikke med: Jellyfin kan ikke spille dem (ren – testet).
 */
export function cleanChannel<T extends { name: string; url: string }>(c: T): T | null {
  if (/^https?:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(c.url)) return null;
  const name = c.name.replace(/[Ⓐ-ⓩ]/g, '').replace(/\s{2,}/g, ' ').trim();
  return { ...c, name: name || c.name };
}
