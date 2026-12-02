// Kjente Jellyfin-plugins: Skjolds egne ikoner, fargene bak dem og norske beskrivelser (Metadata og plugins).
// Oppslag på GUID først, så på navn. Ukjente plugins får et ikon etter kategori. Ren data uten JSX, så testene
// (web/test/plugins.test.ts) kan lese den direkte.

export type PluginCategory = 'metadata' | 'bilder' | 'undertekster' | 'musikk' | 'statistikk' | 'verktoy';

/** Glyfene i pluginIcons.tsx. Én per kjent plugin, pluss én per kategori. */
export type PluginGlyph =
  | 'tmdb' | 'omdb' | 'tvdb' | 'anidb' | 'anilist' | 'musicbrainz' | 'audiodb' | 'studio' | 'fanart' | 'opensubtitles'
  | 'trakt' | 'introskipper' | 'playback' | 'merge' | 'kodi' | 'themesongs'
  | `cat-${PluginCategory}`;

/** Dempede flater som passer Skjold-merket (mørk bakgrunn, lys glyf i samme fargetone). */
export type PluginTone = 'gold' | 'teal' | 'blue' | 'indigo' | 'rose' | 'green' | 'khaki' | 'red' | 'slate' | 'violet';
export const TONES: Record<PluginTone, { bg: string; fg: string }> = {
  gold: { bg: '#3a2e17', fg: '#F0C46A' },
  teal: { bg: '#15332f', fg: '#7fd6c4' },
  blue: { bg: '#1a2940', fg: '#93b6ff' },
  indigo: { bg: '#24223f', fg: '#b3a8ff' },
  rose: { bg: '#3a1f2a', fg: '#f2a3ba' },
  green: { bg: '#1d3222', fg: '#8fdc9c' },
  khaki: { bg: '#2e2b22', fg: '#D8CFB4' },
  red: { bg: '#3a1f1c', fg: '#f0938a' },
  slate: { bg: '#252a31', fg: '#b9c3d0' },
  violet: { bg: '#30203d', fg: '#d3a6f5' },
};

export interface KnownPlugin {
  key: PluginGlyph;
  name: string;
  /** Navn pluginen kan ha i Jellyfin eller katalogen (sammenlignes uten mellomrom og tegn) */
  aliases: string[];
  /** GUID-er uten bindestreker, små bokstaver */
  guids: string[];
  category: PluginCategory;
  tone: PluginTone;
  description: string;
}

export const KNOWN_PLUGINS: KnownPlugin[] = [
  { key: 'tmdb', name: 'TMDb', aliases: ['tmdb', 'themoviedb', 'themoviedatabase'], guids: ['b8715ed16c4745289ad3f72deb539cd4'], category: 'metadata', tone: 'teal',
    description: 'Henter beskrivelser, omslag, rollelister og bilder for filmer og serier fra The Movie Database.' },
  { key: 'omdb', name: 'OMDb', aliases: ['omdb', 'openmoviedatabase'], guids: ['a628c0dafac54c7e9d1a7134223f14c8'], category: 'metadata', tone: 'gold',
    description: 'Henter karakterer, priser og beskrivelser for filmer og serier fra OMDb.' },
  { key: 'tvdb', name: 'TheTVDB', aliases: ['thetvdb', 'tvdb'], guids: ['a677c0dafac54cde941a7134223f14c8'], category: 'metadata', tone: 'green',
    description: 'Henter episodelister, sesonger, spesialepisoder og bilder for serier fra TheTVDB.' },
  { key: 'anidb', name: 'AniDB', aliases: ['anidb'], guids: ['a2b2a7edaa284521a64a63d86901f246'], category: 'metadata', tone: 'indigo',
    description: 'Henter titler, episoder, sjangre og stikkord for anime fra AniDB.' },
  { key: 'anilist', name: 'AniList', aliases: ['anilist'], guids: [], category: 'metadata', tone: 'blue',
    description: 'Henter beskrivelser, personer og bilder for anime fra AniList.' },
  { key: 'musicbrainz', name: 'MusicBrainz', aliases: ['musicbrainz'], guids: ['8c95c4d2e50c4fb0a4f36c06ff0f9a1a'], category: 'musikk', tone: 'violet',
    description: 'Henter artister, album og utgivelser fra MusicBrainz.' },
  { key: 'audiodb', name: 'AudioDB', aliases: ['audiodb', 'theaudiodb'], guids: ['a629c0dafac54c7e931a7174223f14c8'], category: 'musikk', tone: 'rose',
    description: 'Henter biografier, albuminformasjon og bilder for musikk fra AudioDB.' },
  { key: 'studio', name: 'Studio Images', aliases: ['studioimages'], guids: ['872a78491171458da6fb3de3d442ad30'], category: 'bilder', tone: 'khaki',
    description: 'Henter logoer for filmstudioer og TV-kanaler fra et bildearkiv.' },
  { key: 'fanart', name: 'Fanart', aliases: ['fanart', 'fanarttv'], guids: ['170a157fac6c437aabddca9c25cebd39'], category: 'bilder', tone: 'rose',
    description: 'Henter logoer, bakgrunner, plateomslag og bannere fra fanart.tv.' },
  { key: 'opensubtitles', name: 'Open Subtitles', aliases: ['opensubtitles', 'opensubtitlescom'], guids: [], category: 'undertekster', tone: 'blue',
    description: 'Laster ned undertekster fra OpenSubtitles.com.' },
  { key: 'trakt', name: 'Trakt', aliases: ['trakt', 'trakttv'], guids: ['4fe3201ed6ae4f2e8917e12bda571281'], category: 'statistikk', tone: 'red',
    description: 'Synkroniserer biblioteket og det du har sett med trakt.tv.' },
  { key: 'introskipper', name: 'Intro Skipper', aliases: ['introskipper', 'introskip'], guids: ['c83d86bba1e04c35a113e2101cf4ee6b'], category: 'verktoy', tone: 'gold',
    description: 'Finner intro, rulletekst og «Tidligere i serien» med lydavtrykk, så du kan hoppe over dem.' },
  { key: 'playback', name: 'Playback Reporting', aliases: ['playbackreporting'], guids: ['5c53438191a343cb907a35aa02eb9d2c'], category: 'statistikk', tone: 'teal',
    description: 'Lagrer hva som spilles, av hvem og på hvilken enhet, til statistikk og rapporter.' },
  { key: 'merge', name: 'Merge Versions', aliases: ['mergeversions'], guids: ['f21bbed83a974d8b88b248aaa65427cb'], category: 'verktoy', tone: 'slate',
    description: 'Slår sammen flere utgaver av samme film eller episode til én tittel.' },
  { key: 'kodi', name: 'Kodi Sync Queue', aliases: ['kodisyncqueue', 'kodisync'], guids: [], category: 'verktoy', tone: 'indigo',
    description: 'Holder Kodi med Jellyfin-tillegget oppdatert med endringene i biblioteket.' },
  { key: 'themesongs', name: 'Theme Songs', aliases: ['themesongs'], guids: ['afe1de9c63e446928d8c7c964df19eb2'], category: 'musikk', tone: 'gold',
    description: 'Henter temasanger til serier og filmer, så Temamusikk virker uten egne filer.' },
];

export const CATEGORY_LABEL: Record<PluginCategory, string> = {
  metadata: 'Metadata', bilder: 'Bilder', undertekster: 'Undertekster', musikk: 'Musikk', statistikk: 'Statistikk', verktoy: 'Verktøy',
};
const CATEGORY_TONE: Record<PluginCategory, PluginTone> = {
  metadata: 'teal', bilder: 'khaki', undertekster: 'blue', musikk: 'violet', statistikk: 'green', verktoy: 'slate',
};

const squash = (s: string | null | undefined) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
export const normGuid = (g: string | null | undefined) => String(g ?? '').replace(/-/g, '').toLowerCase();

export function findKnownPlugin(name?: string | null, id?: string | null): KnownPlugin | null {
  const g = normGuid(id);
  if (g) {
    const byId = KNOWN_PLUGINS.find((p) => p.guids.includes(g));
    if (byId) return byId;
  }
  const n = squash(name);
  if (!n) return null;
  return KNOWN_PLUGINS.find((p) => p.aliases.includes(n)) ?? KNOWN_PLUGINS.find((p) => p.aliases.some((a) => a.length >= 5 && n.startsWith(a))) ?? null;
}

/** Kategori for en ukjent plugin: katalogens kategori først, ellers ord i navnet og beskrivelsen. */
export function guessCategory(name?: string | null, description?: string | null, catalogCategory?: string | null): PluginCategory {
  const c = String(catalogCategory ?? '').toLowerCase();
  if (/subtit/.test(c)) return 'undertekster';
  if (/music|audio/.test(c)) return 'musikk';
  if (/metadata|anime/.test(c)) return 'metadata';
  if (/notif|report|stat/.test(c)) return 'statistikk';
  const t = `${name ?? ''} ${description ?? ''}`.toLowerCase();
  if (/subtit|undertekst|caption/.test(t)) return 'undertekster';
  if (/music|musikk|audio|lyric|song|artist|album/.test(t)) return 'musikk';
  if (/image|artwork|poster|fanart|logo|banner|backdrop|cover|bilde/.test(t)) return 'bilder';
  if (/report|statistic|stats|playback|activity|scrobbl|history/.test(t)) return 'statistikk';
  if (/metadata|provider|database|\bdb\b|movie|series|tv|anime|film/.test(t)) return 'metadata';
  return 'verktoy';
}

export interface PluginVisual {
  glyph: PluginGlyph;
  bg: string;
  fg: string;
  category: PluginCategory;
  known: KnownPlugin | null;
}

export function pluginVisual(p: { name?: string | null; id?: string | null; description?: string | null; category?: string | null }): PluginVisual {
  const known = findKnownPlugin(p.name, p.id);
  if (known) return { glyph: known.key, ...TONES[known.tone], category: known.category, known };
  const category = guessCategory(p.name, p.description, p.category);
  return { glyph: `cat-${category}`, ...TONES[CATEGORY_TONE[category]], category, known: null };
}

/** Norsk beskrivelse for kjente plugins; ellers Jellyfins egen (engelske) tekst. */
export function pluginDescription(p: { name?: string | null; id?: string | null; description?: string | null }): string {
  return findKnownPlugin(p.name, p.id)?.description ?? (p.description || '');
}
