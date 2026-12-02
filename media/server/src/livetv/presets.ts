/**
 * Ferdige kanaler for Direkte-TV (docs/DIREKTE-TV.md). Bare strømmer som rettighetshaveren SELV tilbyr gratis og åpent:
 * de offentlige kringkasternes egne direktestrømmer (NRK, SVT, DR – sperret til hjemlandet), internasjonale
 * nyhetskanaler som sender gratis på egen nettside, og Pluto TV (gratis, reklamefinansiert FAST-tjeneste fra Paramount).
 * Ingen innsamlede spillelister og ingen betal-/kabelkanaler.
 *
 * NRK og SVT slås opp gjennom kringkasterens eget API når kanalen åpnes (adressene inneholder tidsbegrensede nøkler).
 * Pluto-kanalene slås opp i Plutos egen kanalliste (på navn – id-ene er ulike fra land til land) og spilles med en
 * Pluto-økt slik Plutos nettspiller gjør det. Reklamen ligger i strømmen og spilles som hos Pluto; Skjold fjerner den
 * ikke. De andre er kanalens egen, faste HLS-adresse.
 */

export type PresetGroupId = 'no' | 'se' | 'dk' | 'int' | 'pluto';
export type Geo = 'NO' | 'SE' | 'DK';

export type StreamSpec =
  /** psapi.nrk.no/playback/manifest/channel/<id> – første id som gir en spillbar strøm brukes */
  | { kind: 'nrk'; ids: string[]; /** NRKs egen «muxed»-strøm (bilde og lyd i samme spor) – prøves først */ muxed?: string }
  /** api.svt.se/video/ch-<id> */
  | { kind: 'svt'; id: string }
  /** Kanalens egen, faste HLS-adresse */
  | { kind: 'hls'; url: string }
  /** Pluto TV: første kanal i Plutos kanalliste (landet serveren eller noden står i) med et av navnene */
  | { kind: 'pluto'; names: string[] };

export type EpgSpec =
  /** psapi.nrk.no/epg/<id>?date=ÅÅÅÅ-MM-DD */
  | { kind: 'nrk'; id: string }
  /** SVTs Tablåtjänsten (api.svt.se/tablatjansten) – krever en gratis nøkkel fra SVT */
  | { kind: 'svt'; id: string }
  /** Plutos egen programoversikt for kanalen (samme oppslag som strømmen) */
  | { kind: 'pluto' };

export interface PresetChannel {
  id: string;
  name: string;
  group: PresetGroupId;
  /** Foreslått kanalnummer */
  number: number;
  geo: Geo | null;
  /** ISO 639-2/B */
  language: string;
  /** Vises også for barneprofiler */
  kids?: boolean;
  /** Fargen på kanalbrikken uten logo, og bak lyse logoer (logoene hentes når serveren kjører – livetv/logos.ts) */
  color: string;
  stream: StreamSpec;
  /** null = kanalen har ingen offentlig programoversikt vi kan hente */
  epg: EpgSpec | null;
  /** Kringkasterens egen side der strømmen tilbys gratis */
  sourceUrl: string;
  /** Kringkasterens API-dokumentasjon, eller nettstedet der vilkårene står */
  termsUrl: string;
  /** Kort juridisk merknad (norsk) */
  termsNote: string;
}

export interface PresetGroup {
  id: PresetGroupId;
  label: string;
  note: string;
  /** Domener kildene i gruppen skal ligge på (sjekkes i testene) */
  domains: string[];
}

export const PRESET_GROUPS: PresetGroup[] = [
  {
    id: 'no',
    label: 'Norge – NRK',
    note: 'NRKs egne direktestrømmer, slått opp i NRKs offentlige API (psapi.nrk.no). Bare i Norge – mye er sperret utenfor Norge.',
    domains: ['nrk.no'],
  },
  {
    id: 'se',
    label: 'Sverige – SVT',
    note: 'SVTs egne direktestrømmer (api.svt.se). Bare i Sverige. Programoversikten krever en gratis API-nøkkel fra SVT (Tablåtjänsten).',
    domains: ['svt.se', 'svtplay.se'],
  },
  {
    id: 'dk',
    label: 'Danmark – DR',
    note: 'DRs egne direktestrømmer fra DRTV. Bare i Danmark (DR åpner noe for EU/EØS). DR har ingen offentlig tablå-API, så kanalene vises uten programoversikt.',
    domains: ['dr.dk'],
  },
  {
    id: 'int',
    label: 'Internasjonalt – gratis nyhetskanaler',
    note: 'Kanalenes egne, gratis nettstrømmer – den samme strømmen som kanalen viser på sin egen nettside.',
    domains: ['dw.com', 'france24.com', 'aljazeera.com', 'nhk.or.jp'],
  },
  {
    id: 'pluto',
    label: 'Pluto TV – gratis med reklame',
    note:
      'Plutos egne, gratis kanaler (reklamefinansiert – reklamen ligger i strømmen og vises som i Pluto-appen). Hvilke kanaler som finnes, avhenger av landet serveren står i; med «Utgang via en annen Skjold-node» kan du hente Plutos utvalg fra et annet land du har en node i. Programoversikt fra Pluto.',
    domains: ['pluto.tv'],
  },
];

const NRK_NOTE = 'NRK tilbyr kanalen gratis på tv.nrk.no. Strømmen hentes fra NRKs offentlige API ved avspilling. Bare til privat bruk; NRK sperrer mange sendinger utenfor Norge.';
const SVT_NOTE = 'SVT tilbyr kanalen gratis på SVT Play. Bare til privat bruk i Sverige (geosperret).';
const DR_NOTE = 'DR tilbyr kanalen gratis på DRTV. Bare til privat bruk; sperret utenfor Danmark (DR åpner noe for EU/EØS).';

/** Kanalene NRK også sender som én «muxed» HLS-strøm på sitt eget CDN (samme adresse som Free-TV-listen bruker). */
const NRK_MUXED = new Set(['nrk1', 'nrk2', 'nrk3', 'nrksuper']);

const nrk = (id: string, name: string, number: number, color: string, extra: Partial<PresetChannel> = {}): PresetChannel => ({
  id,
  name,
  group: 'no',
  number,
  geo: 'NO',
  language: 'nor',
  color,
  stream: { kind: 'nrk', ids: [id], ...(NRK_MUXED.has(id) ? { muxed: `https://nrk-live-no.akamaized.net/${id}/muxed.m3u8` } : {}) },
  epg: { kind: 'nrk', id },
  sourceUrl: `https://tv.nrk.no/direkte/${id}`,
  termsUrl: 'https://psapi.nrk.no/documentation',
  termsNote: NRK_NOTE,
  ...extra,
});

const svt = (id: string, name: string, number: number, color: string, epgId: string, extra: Partial<PresetChannel> = {}): PresetChannel => ({
  id,
  name,
  group: 'se',
  number,
  geo: 'SE',
  language: 'swe',
  color,
  stream: { kind: 'svt', id },
  epg: { kind: 'svt', id: epgId },
  sourceUrl: `https://www.svtplay.se/kanaler/${id}`,
  termsUrl: 'https://api.svt.se/tablatjansten/docs',
  termsNote: SVT_NOTE,
  ...extra,
});

const dr = (id: string, name: string, number: number, color: string, n: string, path: string, extra: Partial<PresetChannel> = {}): PresetChannel => ({
  id,
  name,
  group: 'dk',
  number,
  geo: 'DK',
  language: 'dan',
  color,
  stream: { kind: 'hls', url: `https://drlive${n}hls.akamaized.net/hls/live/${path}/drlive${n}/master.m3u8` },
  epg: null,
  sourceUrl: 'https://www.dr.dk/drtv/',
  termsUrl: 'https://www.dr.dk/',
  termsNote: DR_NOTE,
  ...extra,
});

const PLUTO_NOTE =
  'Pluto TV (Paramount) sender kanalen gratis med reklame på pluto.tv og i Pluto-appene. Skjold spiller den slik Plutos nettspiller gjør, med reklamen. Hvilke kanaler som finnes, avhenger av landet. Bare til privat bruk; Plutos vilkår gjelder.';

const pluto = (id: string, name: string, number: number, color: string, names: string[], extra: Partial<PresetChannel> = {}): PresetChannel => ({
  id: `pluto-${id}`,
  name,
  group: 'pluto',
  number,
  geo: null,
  language: 'eng',
  color,
  stream: { kind: 'pluto', names },
  epg: { kind: 'pluto' },
  sourceUrl: 'https://pluto.tv/',
  termsUrl: 'https://pluto.tv/',
  termsNote: PLUTO_NOTE,
  ...extra,
});

export const PRESETS: PresetChannel[] = [
  nrk('nrk1', 'NRK1', 1, '#C8102E'),
  nrk('nrk2', 'NRK2', 2, '#1F5FAD'),
  nrk('nrk3', 'NRK3', 3, '#6A2C91'),
  nrk('nrksuper', 'NRK Super', 4, '#F5A300', { kids: true }),
  // Tegnspråk-kanalen har ingen egen tablå (den sender tegnspråktolkede programmer fra de andre kanalene). Id-en i
  // psapi er ikke dokumentert – vi prøver de kjente variantene i rekkefølge.
  nrk('nrk1_tegnspraak', 'NRK Tegnspråk', 5, '#2E7D6B', {
    stream: { kind: 'nrk', ids: ['nrk1_tegnspraak', 'nrktegnspraak', 'tegnspraak'] },
    epg: null,
    sourceUrl: 'https://tv.nrk.no/direkte',
  }),

  svt('svt1', 'SVT1', 11, '#0E7C3A', 'SVT1'),
  svt('svt2', 'SVT2', 12, '#3A4BB8', 'SVT2'),
  svt('svtbarn', 'SVT Barn', 13, '#E5007D', 'SVTB', { kids: true }),
  svt('kunskapskanalen', 'Kunskapskanalen', 14, '#00848E', 'KUNSKAPSKANALEN'),
  svt('svt24', 'SVT24', 15, '#5B5B66', 'SVT24'),

  dr('dr1', 'DR1', 21, '#B0002F', '01', '2014185'),
  dr('dr2', 'DR2', 22, '#2F3D99', '02', '2014187'),
  dr('drramasjang', 'DR Ramasjang', 23, '#F28C00', '03', '2014190', { kids: true }),

  {
    id: 'dw-en',
    name: 'DW English',
    group: 'int',
    number: 31,
    geo: null,
    language: 'eng',
    color: '#0C4DA2',
    stream: { kind: 'hls', url: 'https://dwamdstream102.akamaized.net/hls/live/2015525/dwstream102/index.m3u8' },
    epg: null,
    sourceUrl: 'https://www.dw.com/en/live-tv/channel-english',
    termsUrl: 'https://www.dw.com/en/',
    termsNote: 'Deutsche Welle (Tysklands offentlige utenlandskringkaster) sender DW English gratis på dw.com over hele verden.',
  },
  {
    id: 'france24-en',
    name: 'France 24 English',
    group: 'int',
    number: 32,
    geo: null,
    language: 'eng',
    color: '#1B9AD6',
    stream: { kind: 'hls', url: 'https://static.france24.com/live/F24_EN_HI_HLS/live_web.m3u8' },
    epg: null,
    sourceUrl: 'https://www.france24.com/en/live',
    termsUrl: 'https://www.france24.com/en/',
    termsNote: 'France 24 (France Médias Monde, offentlig eid) sender kanalen gratis på france24.com og på sin egen YouTube-kanal.',
  },
  {
    id: 'france24-fr',
    name: 'France 24 Français',
    group: 'int',
    number: 33,
    geo: null,
    language: 'fre',
    color: '#1B9AD6',
    stream: { kind: 'hls', url: 'https://static.france24.com/live/F24_FR_HI_HLS/live_web.m3u8' },
    epg: null,
    sourceUrl: 'https://www.france24.com/fr/direct',
    termsUrl: 'https://www.france24.com/fr/',
    termsNote: 'France 24 (France Médias Monde, offentlig eid) sender kanalen gratis på france24.com.',
  },
  {
    id: 'aljazeera-en',
    name: 'Al Jazeera English',
    group: 'int',
    number: 34,
    geo: null,
    language: 'eng',
    color: '#C69214',
    stream: { kind: 'hls', url: 'https://live-hls-web-aje.getaj.net/AJE/index.m3u8' },
    epg: null,
    sourceUrl: 'https://www.aljazeera.com/live',
    termsUrl: 'https://www.aljazeera.com/',
    termsNote: 'Al Jazeera sender Al Jazeera English gratis på aljazeera.com/live over hele verden.',
  },
  {
    id: 'nhkworld',
    name: 'NHK WORLD-JAPAN',
    group: 'int',
    number: 35,
    geo: null,
    language: 'eng',
    color: '#4A4A52',
    stream: { kind: 'hls', url: 'https://nhkwlive-ojp.akamaized.net/hls/live/2003459/nhkwlive-ojp-en/index.m3u8' },
    epg: null,
    sourceUrl: 'https://www3.nhk.or.jp/nhkworld/en/live/',
    termsUrl: 'https://www3.nhk.or.jp/nhkworld/',
    termsNote: 'NHK (Japans offentlige kringkaster) sender NHK WORLD-JAPAN gratis på nhk.or.jp over hele verden.',
  },

  // Pluto TV. Navnene er slik de står i Plutos kanalliste i Norge og Sverige (iptv-org/streams/no_pluto.m3u, 2.12.2026);
  // de andre navnene er det samme programmet i andre land. Finnes ikke kanalen i landet, sier «Test» fra.
  pluto('topgear', 'Top Gear', 41, '#3D6B35', ['Top Gear']),
  pluto('startrek', 'Star Trek', 42, '#1F4E8C', ['Star Trek: The Original Series', 'Star Trek', 'Pluto TV Star Trek']),
  pluto('startrek-film', 'Star Trek Movies', 43, '#16365F', ['Star Trek Movies']),
  pluto('comedine', 'Come Dine with Me', 44, '#B5552B', ['Come Dine with Me']),
  pluto('escape', 'Escape to the Country', 45, '#5E7F3A', ['Escape to the Country']),
  pluto('grahamnorton', 'The Graham Norton Show', 46, '#7A2E6E', ['The Graham Norton Show']),
  pluto('scifi', 'Pluto TV Sci-Fi', 47, '#2C2C6E', ['Pluto TV Sci-Fi']),
];

export const presetById = (id: string | null | undefined) => (id ? PRESETS.find((p) => p.id === id) ?? null : null);

export const GEO_LABEL: Record<Geo, string> = { NO: 'bare i Norge', SE: 'bare i Sverige', DK: 'bare i Danmark' };

/** Kanaler eieren ba om som IKKE kan tilbys lovlig gratis her (vises i innstillingene og i docs/DIREKTE-TV.md). */
export const NOT_AVAILABLE: { name: string; reason: string; alternative: string }[] = [
  { name: 'TV 2 (Danmark)', reason: 'Kommersiell kanal; direktestrømmen krever abonnement på TV 2 Play.', alternative: 'TV 2 Play-appen (abonnement) eller antenne-TV i Danmark.' },
  { name: 'CNN', reason: 'Betal-TV. CNN tilbyr ikke en åpen direktestrøm; CNN International ligger i TV-pakkene.', alternative: 'CNN-appen/cnn.com (klipp, direkte krever TV-abonnement) eller CNN i TV-pakken din.' },
  { name: 'ABC', reason: 'Amerikansk nettverkskanal, bare via amerikanske TV-leverandører og sperret utenfor USA.', alternative: 'ABC News Live er gratis i ABC News-appen og på abcnews.go.com (i USA).' },
  { name: 'Fox', reason: 'Amerikansk betal-/nettverkskanal, sperret utenfor USA.', alternative: 'FOX Weather og LiveNOW from FOX i sine egne apper (gratis, med reklame, der de er tilgjengelige).' },
  { name: 'BBC One', reason: 'Bare i Storbritannia med TV-lisens (BBC iPlayer).', alternative: 'BBC iPlayer i Storbritannia; BBC-programmer i Norge via NRK eller strømmetjenester.' },
  {
    name: 'BBC Food / BBC Home & Garden',
    reason:
      'BBC Food ble lagt ned i 2008, og BBC-kanalene i Norden er betal-TV. Pluto TV har ingen BBC Food- eller Home & Garden-kanal i Norge eller Sverige (2.12.2026), men har BBC-programmer som egne kanaler.',
    alternative: 'Pluto TV-kanalene Top Gear, Come Dine with Me, Escape to the Country og The Graham Norton Show (Legg til kanaler › Pluto TV), eller matprogrammer i NRK TV.',
  },
  { name: 'NASA TV', reason: 'NASA la ned NASA TV-kanalen; NASA+ har ingen offentlig HLS-adresse.', alternative: 'NASA+ på plus.nasa.gov eller i NASA-appen (gratis).' },
];
