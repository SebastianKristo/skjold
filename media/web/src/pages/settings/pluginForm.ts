// Skjolds egne skjemaer for innstillingene til vanlige Jellyfin-plugins (Metadata og plugins › Konfigurer).
// Feltnavnene er sjekket mot kildekoden til pluginene for Jellyfin 10.11:
//   jellyfin/jellyfin › MediaBrowser.Providers/Plugins/{Tmdb,Omdb,MusicBrainz,AudioDb,StudioImages}/…/PluginConfiguration.cs
//   jellyfin-plugin-{tvdb,fanart,opensubtitles,anidb,anilist,kodisyncqueue}, intro-skipper/intro-skipper,
//   danieladov/jellyfin-plugin-mergeversions › …/Configuration/PluginConfiguration.cs
// Et felt vises bare når pluginen faktisk har det (andre versjoner kan ha flere eller færre). Resten av
// innstillingene vises i et generisk skjema bygget fra JSON-en. Ren data uten JSX (web/test/plugins.test.ts).
import type { PluginGlyph } from '../../components/pluginCatalog';

export type FieldKind = 'bool' | 'number' | 'text' | 'secret' | 'url' | 'select' | 'list' | 'json';

export interface FormField {
  key: string;
  kind: FieldKind;
  label: string;
  help?: string;
  options?: { value: string; label: string }[];
  min?: number;
  max?: number;
  unit?: string;
  placeholder?: string;
}

export interface FormSection {
  title: string;
  fields: FormField[];
}

export interface PluginForm {
  sections: FormSection[];
  /** Felt som ikke er brukerinnstillinger (tilstand pluginen lagrer selv) og ikke vises i det generiske skjemaet */
  hidden?: string[];
}

/** Samme regel som serveren (engine/jellyfin/plugins.ts): disse feltene maskeres med ••••••••. */
export const SECRET_MASK = '••••••••';
export const isSecretKey = (key: string) => /(password|apikey|api_key|token|secret|pin)$/i.test(key);

const b = (key: string, label: string, help?: string): FormField => ({ key, kind: 'bool', label, help });
const n = (key: string, label: string, help?: string, extra: Partial<FormField> = {}): FormField => ({ key, kind: 'number', label, help, min: 0, ...extra });
const t = (key: string, label: string, help?: string, extra: Partial<FormField> = {}): FormField => ({ key, kind: 'text', label, help, ...extra });
const sel = (key: string, label: string, options: [string, string][], help?: string): FormField => ({ key, kind: 'select', label, help, options: options.map(([value, l]) => ({ value, label: l })) });

const sizes = (list: string[]): [string, string][] => [['', 'Standard'], ...list.map((s): [string, string] => [s, s === 'original' ? 'Original' : s])];
const TITLE_PREF: [string, string][] = [['Localized', 'Lokalt språk'], ['Japanese', 'Japansk'], ['JapaneseRomaji', 'Japansk med latinske bokstaver']];
const DEFAULT_GENRE: [string, string][] = [['None', 'Ingen'], ['Anime', 'Anime'], ['Animation', 'Animasjon']];

export const PLUGIN_FORMS: Partial<Record<PluginGlyph, PluginForm>> = {
  tmdb: {
    sections: [
      {
        title: 'Innhold',
        fields: [
          b('ImportSeasonName', 'Hent sesongnavn', 'Bruk navnene TMDb har på sesongene i stedet for «Sesong 1», «Sesong 2» …'),
          b('ExcludeTagsMovies', 'Ikke hent stikkord for filmer', 'Stikkordene fra TMDb legges ikke på filmene.'),
          b('ExcludeTagsSeries', 'Ikke hent stikkord for serier', 'Stikkordene fra TMDb legges ikke på seriene.'),
          b('IncludeAdult', 'Ta med innhold for voksne i søk', 'Lar TMDb svare med titler merket for voksne når Jellyfin leter etter treff.'),
        ],
      },
      {
        title: 'Rolleliste',
        fields: [
          n('MaxCastMembers', 'Høyst antall skuespillere', 'Så mange skuespillere hentes per film eller episode.', { max: 1000, unit: 'personer' }),
          n('MaxCrewMembers', 'Høyst antall i staben', 'Regissør, manus, foto og resten av staben.', { max: 1000, unit: 'personer' }),
          b('HideMissingCastMembers', 'Skjul skuespillere uten bilde'),
          b('HideMissingCrewMembers', 'Skjul stab uten bilde'),
        ],
      },
      {
        title: 'Bildestørrelser',
        fields: [
          sel('PosterSize', 'Plakater', sizes(['w92', 'w154', 'w185', 'w342', 'w500', 'w780', 'original']), 'Større bilder ser bedre ut på TV, men tar mer plass.'),
          sel('BackdropSize', 'Bakgrunner', sizes(['w300', 'w780', 'w1280', 'original'])),
          sel('LogoSize', 'Logoer', sizes(['w45', 'w92', 'w154', 'w185', 'w300', 'w500', 'original'])),
          sel('ProfileSize', 'Portretter', sizes(['w45', 'w185', 'h632', 'original'])),
          sel('StillSize', 'Episodebilder', sizes(['w92', 'w185', 'w300', 'original'])),
        ],
      },
      {
        title: 'Nøkkel for Jellyfin',
        fields: [{ key: 'TmdbApiKey', kind: 'secret', label: 'Egen API-nøkkel (valgfritt)', help: 'La feltet stå tomt for å bruke nøkkelen som følger med Jellyfin.' }],
      },
    ],
  },
  omdb: {
    sections: [{ title: 'Innhold', fields: [b('CastAndCrew', 'Hent rolleliste fra OMDb', 'Skuespillere og stab fra OMDb, i tillegg til karakterer, priser og beskrivelser.')] }],
  },
  musicbrainz: {
    sections: [
      {
        title: 'Server',
        fields: [
          { key: 'Server', kind: 'url', label: 'Adresse', help: 'Bytt bare hvis du har et eget MusicBrainz-speil.', placeholder: 'https://musicbrainz.org' },
          n('RateLimit', 'Pause mellom forespørsler', 'Minst 1 sekund mot musicbrainz.org. Et eget speil kan gå fortere.', { unit: 's' }),
        ],
      },
      { title: 'Innhold', fields: [b('ReplaceArtistName', 'Bytt ut artistnavn', 'Bruk navnet fra MusicBrainz i stedet for navnet i filene.')] },
    ],
  },
  audiodb: {
    sections: [{ title: 'Innhold', fields: [b('ReplaceAlbumName', 'Bytt ut albumnavn', 'Bruk albumnavnet fra AudioDB i stedet for navnet i filene.')] }],
  },
  studio: {
    sections: [
      {
        title: 'Kilde',
        fields: [{ key: 'RepositoryUrl', kind: 'url', label: 'Bildearkiv', help: 'Mappen med logoer for studioer og TV-kanaler. Tomt felt gir Jellyfins standardarkiv.', placeholder: 'https://…/studios' }],
      },
    ],
  },
  tvdb: {
    sections: [
      {
        title: 'Konto',
        fields: [{ key: 'SubscriberPIN', kind: 'secret', label: 'Abonnent-PIN', help: 'PIN-koden fra TVDB-abonnementet ditt. TheTVDB krever den for å svare.' }],
      },
      {
        title: 'Innhold',
        fields: [
          t('FallbackLanguages', 'Reservespråk', 'Språkkoder skilt med komma, brukt når det ikke finnes tekst på bibliotekets språk.', { placeholder: 'en, sv' }),
          b('FallbackToOriginalLanguage', 'Bruk originalspråket som siste reserve'),
          b('OriginalTitle', 'Hent originaltittel'),
          b('ImportSeasonName', 'Hent sesongnavn'),
          b('IncludeMissingSpecials', 'Ta med manglende spesialepisoder', 'Gjelder visningen av episoder du mangler.'),
          b('RemoveAllMissingEpisodesOnRefresh', 'Fjern manglende episoder ved oppdatering'),
          b('IncludeOriginalCountryInTags', 'Legg opprinnelsesland til som stikkord'),
        ],
      },
      {
        title: 'Mellomlager og oppdatering',
        fields: [
          n('CacheDurationInHours', 'Hold svar i', 'For søk og enkeltoppslag.', { min: 1, unit: 'timer' }),
          n('CacheDurationInDays', 'Hold serier og episoder i', undefined, { min: 1, unit: 'dager' }),
          n('MetadataUpdateInHours', 'Se etter endringer hos TVDB hver', 'Gjelder den planlagte oppgaven «Se etter oppdateringer».', { min: 1, unit: 'time' }),
          b('UpdateSeriesScheduledTask', 'Oppdater serier'),
          b('UpdateSeasonScheduledTask', 'Oppdater sesonger'),
          b('UpdateEpisodeScheduledTask', 'Oppdater episoder'),
          b('UpdateMovieScheduledTask', 'Oppdater filmer'),
          b('UpdatePersonScheduledTask', 'Oppdater personer'),
        ],
      },
    ],
  },
  fanart: {
    sections: [
      {
        title: 'Konto',
        fields: [{ key: 'PersonalApiKey', kind: 'secret', label: 'Personlig API-nøkkel (valgfritt)', help: 'Med en egen nøkkel fra fanart.tv kommer nye bilder fram raskere.' }],
      },
    ],
  },
  opensubtitles: {
    hidden: ['CredentialsInvalid'],
    sections: [
      {
        title: 'Konto på OpenSubtitles.com',
        fields: [
          t('Username', 'Brukernavn'),
          { key: 'Password', kind: 'secret', label: 'Passord' },
        ],
      },
    ],
  },
  anidb: {
    hidden: ['AniDbBannedUntilUtc', 'AniDbBanBackoffMinutes'],
    sections: [
      {
        title: 'Titler',
        fields: [
          sel('TitlePreference', 'Tittelspråk', TITLE_PREF, 'Originaltittelen er alltid japansk med latinske bokstaver.'),
          n('TitleSimilarityThreshold', 'Krav til likhet ved søk', 'Hvor like titlene må være for å regnes som treff.', { max: 100, unit: '%' }),
          b('IgnoreSeason', 'Se bort fra sesongnummer'),
          b('UseAniDbSeasonNames', 'Gi sesonger navn fra AniDB'),
          b('AniDbReplaceGraves', 'Bytt ut ` med \' i titler'),
        ],
      },
      {
        title: 'Sjangre og stikkord',
        fields: [
          b('ImportGenres', 'Hent sjangre'),
          n('MaxGenres', 'Høyst antall sjangre', undefined, { max: 50 }),
          sel('AnimeDefaultGenre', 'Sjanger som alltid legges til', DEFAULT_GENRE),
          b('TidyGenreList', 'Rydd i sjangerlisten'),
          b('TitleCaseGenres', 'Stor forbokstav i sjangre'),
          b('ImportTags', 'Hent stikkord'),
          n('MinimumTagWeight', 'Minste vekt for stikkord', 'Høyere tall gir bare stikkordene som beskriver serien best.', { max: 600 }),
          b('InfoboxTagsOnly', 'Bare stikkordene i faktaboksen'),
          b('IncludeAdultTags', 'Ta med stikkord for voksne'),
          t('TagBlacklist', 'Stikkord som aldri hentes', 'Ett per linje eller skilt med komma.'),
        ],
      },
      {
        title: 'Innhold',
        fields: [
          b('ImportCommunityRating', 'Hent karakter fra AniDB'),
          b('CastShowsCharacters', 'Vis rollefigurene i rollelisten', 'Figurene står med navnet til stemmeskuespilleren.'),
          b('EnableSimilarItems', 'Foreslå lignende anime'),
          b('PublishMappedIds', 'Legg til TVDB- og TMDB-ID-er', 'Lar bildekildene (TMDb, TheTVDB, Fanart) finne bilder til serien.'),
          b('UseAniBridgeMappings', 'Bruk AniBridge-koblingene'),
        ],
      },
      {
        title: 'Forespørsler',
        fields: [
          n('MaxCacheAge', 'Bruk lagrede data i', 'Minst 7 dager.', { min: 7, unit: 'dager' }),
          n('RequestIntervalMs', 'Pause mellom forespørsler', 'Minst 2500 ms. AniDB stenger ute klienter som spør for ofte.', { min: 2500, unit: 'ms' }),
        ],
      },
    ],
  },
  anilist: {
    sections: [
      {
        title: 'Titler og personer',
        fields: [
          sel('TitlePreference', 'Tittelspråk', TITLE_PREF),
          sel('OriginalTitlePreference', 'Originaltittel', TITLE_PREF),
          sel('PersonLanguageFilterPreference', 'Stemmeskuespillere', [['Localized', 'Lokalt språk'], ['Japanese', 'Japansk'], ['All', 'Alle']]),
          sel('PersonRoleFilterPreference', 'Roller som tas med', [['Main', 'Hovedroller'], ['Supporting', 'Hoved- og biroller'], ['Background', 'Alle roller']]),
          n('MaxPeople', 'Høyst antall personer', '0 = ingen grense.'),
          sel('StudioFilterPreference', 'Studioer', [['MainOnly', 'Bare hovedstudioet'], ['AnimationStudioOnly', 'Bare animasjonsstudioer'], ['All', 'Alle']]),
        ],
      },
      {
        title: 'Innhold',
        fields: [
          b('AddOverview', 'Hent beskrivelse'),
          n('MaxGenres', 'Høyst antall sjangre', '0 = ingen grense.'),
          sel('AnimeDefaultGenre', 'Sjanger som alltid legges til', DEFAULT_GENRE),
          n('MaxTags', 'Høyst antall stikkord', '0 = ingen grense.'),
          n('MinTagRank', 'Minste rangering for stikkord', undefined, { max: 100, unit: '%' }),
          b('AniListShowSpoilerTags', 'Ta med stikkord som avslører handlingen'),
          b('AniDbReplaceGraves', 'Bytt ut ` med \' i titler'),
        ],
      },
      {
        title: 'Avansert',
        fields: [
          n('AniDbRateLimit', 'Forespørsler per minutt'),
          b('UseAnitomyLibrary', 'Tolk filnavn med Anitomy'),
        ],
      },
    ],
  },
  introskipper: {
    sections: [
      {
        title: 'Hva som letes etter',
        fields: [
          b('AutoDetectIntros', 'Analyser nye episoder automatisk'),
          b('ScanIntroduction', 'Intro'),
          b('ScanCredits', 'Rulletekst'),
          b('ScanRecap', '«Tidligere i serien»'),
          b('ScanPreview', 'Forhåndsvisning av neste episode'),
          b('ScanCommercial', 'Reklame'),
          b('AnalyzeSeasonZero', 'Analyser spesialepisoder (sesong 0)'),
          b('UpdateMediaSegments', 'Lagre som mediesegmenter i Jellyfin', 'Skjold leser segmentene og viser «Hopp over intro» i alle appene.'),
        ],
      },
      {
        title: 'Lengder',
        fields: [
          n('MinimumIntroDuration', 'Korteste intro', undefined, { unit: 's' }),
          n('MaximumIntroDuration', 'Lengste intro', undefined, { unit: 's' }),
          n('MinimumCreditsDuration', 'Korteste rulletekst', undefined, { unit: 's' }),
          n('MaximumCreditsDuration', 'Lengste rulletekst (episoder)', undefined, { unit: 's' }),
          n('MaximumMovieCreditsDuration', 'Lengste rulletekst (filmer)', undefined, { unit: 's' }),
        ],
      },
      {
        title: 'Lyd',
        fields: [
          t('PreferredAudioLanguage', 'Foretrukket lydspor', 'Språkkode, f.eks. jpn eller nor. Tomt felt gir standardsporet.', { placeholder: 'jpn' }),
          b('PreferAudioStreamWithMostChannels', 'Velg lydsporet med flest kanaler'),
        ],
      },
    ],
  },
  merge: {
    sections: [
      {
        title: 'Mapper',
        fields: [{ key: 'LocationsExcluded', kind: 'list', label: 'Mapper som ikke slås sammen', help: 'Utgaver i disse mappene står alltid hver for seg.', placeholder: '/media/Filmer/Samling' }],
      },
    ],
  },
  kodi: {
    sections: [
      {
        title: 'Synk',
        fields: [
          b('IsEnabled', 'Følg med på endringer'),
          t('RetDays', 'Hold endringer i', 'Antall dager. 0 = for alltid.', { unit: 'dager', placeholder: '0' }),
        ],
      },
      {
        title: 'Hva som følges',
        fields: [b('TkMovies', 'Filmer'), b('TkTvShows', 'Serier'), b('TkMusic', 'Musikk'), b('TkMusicVideos', 'Musikkvideoer'), b('TkBoxSets', 'Samlinger')],
      },
    ],
  },
};

/** «MaxCastMembers» → «Max cast members», «TMDbApiKey» → «TMDb api key». */
export function humanize(key: string): string {
  const words = key
    .replace(/_/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim()
    .split(/\s+/);
  return words.map((w, i) => (i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : /^[A-Z0-9]{2,}$/.test(w) || /^[A-Z][a-z]*[A-Z]/.test(w) ? w : w.toLowerCase())).join(' ');
}

/** Felt for verdier ingen skjema kjenner: bryter, tallfelt, tekstfelt, enkel liste eller JSON. */
export function genericField(key: string, value: unknown): FormField {
  const label = humanize(key);
  if (typeof value === 'boolean') return { key, kind: 'bool', label };
  if (typeof value === 'number') return { key, kind: 'number', label };
  if (Array.isArray(value) && value.every((x) => typeof x === 'string' || typeof x === 'number')) return { key, kind: 'list', label };
  if (value !== null && typeof value === 'object') return { key, kind: 'json', label, help: 'Sammensatt verdi – redigeres som JSON.' };
  if (isSecretKey(key)) return { key, kind: 'secret', label };
  return { key, kind: 'text', label };
}

export interface BuiltForm {
  /** Skjold-arkets seksjoner, bare med feltene pluginen har */
  sections: FormSection[];
  /** Felt Skjold ikke har eget oppsett for (vises generisk) */
  rest: FormField[];
  /** true når pluginen har et eget Skjold-skjema */
  custom: boolean;
}

export function buildForm(glyph: PluginGlyph | null | undefined, config: Record<string, unknown>): BuiltForm {
  const form = glyph ? PLUGIN_FORMS[glyph] : undefined;
  const used = new Set<string>(form?.hidden ?? []);
  const sections = (form?.sections ?? [])
    .map((s) => ({ ...s, fields: s.fields.filter((f) => f.key in config) }))
    .filter((s) => s.fields.length > 0);
  for (const s of sections) for (const f of s.fields) used.add(f.key);
  const rest = Object.keys(config)
    .filter((k) => !used.has(k))
    .map((k) => genericField(k, config[k]));
  return { sections, rest, custom: sections.length > 0 };
}

/** Verdien en liste-redigering skal lagre: tomme linjer bort, tall forblir tall når listen var tall. */
export function cleanList(items: string[], numeric: boolean): (string | number)[] {
  const out = items.map((x) => x.trim()).filter(Boolean);
  return numeric ? out.map(Number).filter((x) => Number.isFinite(x)) : out;
}

/** Felt som er endret, for «Lagre» (serveren legger dem oppå det som er lagret). */
export function changedFields(original: Record<string, unknown>, draft: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(draft)) if (JSON.stringify(v) !== JSON.stringify(original[k])) out[k] = v;
  return out;
}
