// /settings navigation (Plex-struktur, ryddet 1.12.2026): «<brukernavn>» (kontoen), «Denne nettleseren», «<servernavn> ▾»
// med fem underoverskrifter og «Status». Hver innstilling bor på én side. Nøkkelordene brukes av søket øverst i menyen.
// Gamle adresser sendes videre (LEGACY_* nederst og MOVED_ANCHORS).

export type GroupId = 'user' | 'web' | 'server' | 'status';

/** Underoverskriftene i servergruppen, i rekkefølge. */
export const SERVER_SECTIONS = ['Bibliotek og innhold', 'Avspilling og omkoding', 'Tilgang og deling', 'Tillegg', 'Vedlikehold'] as const;
export type ServerSection = (typeof SERVER_SECTIONS)[number];

export interface SettingsPageDef {
  /** Path under /settings/ */
  path: string;
  label: string;
  group: GroupId;
  /** Underoverskrift i servergruppen (Generelt står øverst uten). */
  section?: ServerSection;
  admin?: boolean;
  /** Setting labels on the page; the search jumps there with ?finn= */
  keywords?: string[];
  /** Icon (AIcon name) and colour of the tile in the sidebar and the page header. */
  icon: string;
  tint: string;
}

export const GROUP_LABEL: Record<GroupId, string> = { user: 'Konto', web: 'Denne nettleseren', server: 'Server', status: 'Status' };

export const PAGES: SettingsPageDef[] = [
  {path:'meldinger', icon:'users', tint:'#e4ad43', label:'Meldinger og samlinger',group:'user',keywords:['Invitasjoner','Statusnøkler','Feilrapporter','Sikkerhetskopi','Diagnostikk','Bibliotekskontroll','Filmtips']},
  {path:'boker',icon:'list',tint:'#67adbb',label:'Bøker',group:'user',keywords:['Lydbøker','Manga','EPUB','CBZ']},
  { path: 'konto', icon: 'user', tint: '#5E8BFF', label: 'Konto', group: 'user', keywords: ['Navn', 'Profilbilde', 'Passord', 'Skjold-konto', 'Logg ut'] },
  {path:'epost',label:'E-postvarsler',group:'user',icon:'globe',tint:'#56A3D6'},
  {path:'server/utseende', label:'Utseende på serveren', group:'server', icon:'globe', section:'Bibliotek og innhold', tint:'#B293E7',admin:true,keywords:['Logo', 'Faneikon', 'Innlogging', 'Kvalitetsmerker']},
  {path:'server/sprak', label:'Språk og undertekster', group:'server', icon:'globe', section:'Avspilling og omkoding', tint:'#B293E7',admin:true,keywords:['Nye profiler', 'Reservespråk']},
  {path:'server/nedlastinger', label:'Nedlastinger', group:'server', icon:'downloadCloud', section:'Avspilling og omkoding', tint:'#B293E7',admin:true,keywords:['Omkoding', 'Plassgrense', 'Båndbredde']},
  {path:'server/noder', label:'Strømmingsnoder', group:'server', icon:'tv', section:'Avspilling og omkoding', tint:'#B293E7',admin:true,keywords:['Videresending', 'Proxy']},
  {path:'server/tv-guide', label:'TV-guide', group:'server', icon:'tv', section:'Bibliotek og innhold', tint:'#B293E7',admin:true,keywords:['Sist sett', 'Kanaler']},
  {path:'server/ki', label:'KI-tjenester', group:'server', icon:'sliders', section:'Tillegg', tint:'#B293E7',admin:true,keywords:['Modeller', 'Tilbakeblikk', 'Oversettelse']},
  {path:'server/epost', label:'E-post', group:'server', icon:'globe', section:'Tillegg', tint:'#B293E7',admin:true,keywords:['SMTP', 'Varsler']},
  { path: 'innlogging', icon: 'key', tint: '#D9A441', label: 'Innlogging og sikkerhet', group: 'user', keywords: ['Passkeys', 'Koble til en enhet', 'Logg inn med Skjold'] },
  { path: 'enheter', icon: 'monitor', tint: '#8E7CFF', label: 'Enheter', group: 'user', keywords: ['Del enheten med husstanden', 'Logg ut enhet', 'IP-adresse'] },
  { path: 'profiler', icon: 'users', tint: '#F472B6', label: 'Profiler', group: 'user', keywords: ['Husstand', 'Barneprofil', 'Aldersgrense', 'PIN-kode', 'Ny profil'] },

  { path: 'web/generelt', icon: 'globe', tint: '#64748B', label: 'Utseende', group: 'web', keywords: ['Fargetema', 'Aksentfarge', 'Tidsformat', 'Husk valgt fane', 'Versjon', 'Loggnivå', 'Skjold Web'] },
  { path: 'web/avspilling', icon: 'play', tint: '#22C55E', label: 'Avspilling', group: 'web', keywords: ['Kvalitet hjemme', 'Kvalitet utenfra', 'Juster automatisk på tregt nett', 'Spill av neste episode automatisk', 'Hopp over', 'Intro', 'Sammendrag', 'Rulletekst', 'Reklamepauser', 'Spol tilbake når du fortsetter', 'Er du fortsatt der?', 'Lydspråk', 'Vis avspillingsstatistikk', 'Spill av temamusikk på detaljsider'] },
  { path: 'web/undertekster', icon: 'subtitles', tint: '#F59E0B', label: 'Undertekster', group: 'web', keywords: ['Vis undertekster', 'Undertekstspråk', 'Størrelse', 'Bakgrunn', 'Posisjon'] },

  { path: 'server/generelt', icon: 'server', tint: '#64748B', label: 'Generelt', group: 'server', admin: true, keywords: ['Servernavn', 'Oppsettveiviseren', 'Metadataspråk', 'Versjon', 'Se etter oppdateringer', 'Medie-motor', 'Systeminformasjon', 'Plattform', 'ffmpeg', 'Grafikkenheter', 'Datamappe'] },

  { path: 'server/biblioteker', icon: 'library', tint: '#D9A441', label: 'Biblioteker', group: 'server', section: 'Bibliotek og innhold', admin: true, keywords: ['Legg til bibliotek', 'Skann alle', 'Skann biblioteker automatisk', 'Skann bare mappen som endret seg', 'Skann jevnlig', 'Forsinkelse før skanning', 'Papirkurv', 'Tøm papirkurven etter skanning', 'Tillat sletting av media', 'Rydd i katalogen', 'Uten treff', 'Venter på metadata', 'Mapper å se på'] },
  { path: 'server/visning', icon: 'home', tint: '#F97316', label: 'Forside og visning', group: 'server', section: 'Bibliotek og innhold', admin: true, keywords: ['Forsiden', 'Fortsett å se', 'Hvor lenge', 'Maks antall', 'Ta med sesongpremierer', 'Regnes som sett etter', 'Sett-terskel', 'Merk som sett', 'Samlinger', 'Lag samlinger automatisk', 'Temamusikk på detaljsider', 'Theme Songs', 'Hent temasanger automatisk'] },
  { path: 'server/metadata', icon: 'puzzle', tint: '#EC4899', label: 'Metadata og plugins', group: 'server', section: 'Bibliotek og innhold', admin: true, keywords: ['Motor', 'Jellyfin', 'Plugins', 'OpenSubtitles', 'TMDB', 'Undertekstfiler', 'Plugin-kilder', 'Flere metadatakilder'] },

  { path: 'server/transkoding', icon: 'cpu', tint: '#EF4444', label: 'Transkoding', group: 'server', section: 'Avspilling og omkoding', admin: true, keywords: ['Transkoderkvalitet', 'Slå av videotranskoding', 'Maskinvareakselerasjon', 'HDR-tonemapping', 'Maskinvare-tonemapping', 'Programvare-tonemapping', 'Maks samtidige transkodinger', 'Strupebuffer', 'Midlertidig mappe', 'Nedlasting til enheter', 'Mappe for nedlastinger', 'Forberedte filer'] },
  { path: 'server/intro', icon: 'film', tint: '#8B80F5', label: 'Intro og forhåndsbilder', group: 'server', section: 'Avspilling og omkoding', admin: true, keywords: ['Hopp over intro', 'Intromarkører', 'Rulletekstmarkører', 'Hopp-over-markører', 'Forhåndsvisninger i tidslinjen', 'Trickplay', 'Forhåndsbilder', 'Finn intro og rulletekst', 'Lag forhåndsbilder', 'Analyser'] },

  { path: 'server/fjerntilgang', icon: 'cloud', tint: '#38BDF8', label: 'Fjerntilgang', group: 'server', section: 'Tilgang og deling', admin: true, keywords: ['Skjold Cloud', 'Fjerntilgang', 'Ekstern adresse', 'Egen adresse', 'Cloudflare', 'Lokal adresse', 'Casting', 'Bruk automatisk', 'Lokale nettverk', 'Begrens strømming utenfra'] },
  { path: 'server/brukere', icon: 'users', tint: '#A78BFA', label: 'Brukere og deling', group: 'server', section: 'Tilgang og deling', admin: true, keywords: ['Legg til bruker', 'Administrator', 'Nytt passord', 'Brukere fra Skjold Cloud', 'Del serveren med familie og venner', 'Gi tilgang'] },

  { path: 'server/direkte-tv', icon: 'tv', tint: '#E53935', label: 'Direkte-TV', group: 'server', section: 'Tillegg', admin: true, keywords: ['TV-kanaler', 'TV-guide', 'NRK', 'SVT', 'DR', 'M3U', 'XMLTV', 'Programoversikt', 'Oppdater tablå nå', 'Egen kilde', 'Kanalnummer'] },
  { path: 'server/gratis-filmer', icon: 'film', tint: '#10B981', label: 'Gratis filmer', group: 'server', section: 'Tillegg', admin: true, keywords: ['Internet Archive', 'YouTube', 'Blender', 'Wikimedia Commons', 'Offentlig eiendom', 'Creative Commons', 'Hvem ser Gratis filmer', 'YouTube Data API-nøkkel', 'Test kildene'] },
  { path: 'server/plex-synk', icon: 'sync', tint: '#22B8CF', label: 'Plex- og Jellyfin-synk', group: 'server', section: 'Tillegg', admin: true, keywords: ['Plex', 'Jellyfin-synk', 'Plex-synk', 'Logg inn med Plex', 'Plex-adresse', 'Plex-token', 'Synk nå', 'Retning', 'Begge veier', 'Webhook', 'Plex Home', 'Sett og fremdrift'] },
  { path: 'server/nedlastere', icon: 'downloadCloud', tint: '#14B8A6', label: 'Sonarr og Radarr', group: 'server', section: 'Tillegg', admin: true, keywords: ['Nedlastere', 'Sonarr', 'Radarr', 'Test tilkobling', 'Kvalitetsprofil', 'Rotmappe', 'Brukere kan be om innhold', 'Godkjenn automatisk'] },

  { path: 'server/automatikk', icon: 'sync', tint: '#D9A441', label: 'Automatisk vedlikehold', group: 'server', section: 'Vedlikehold', admin: true, keywords: ['Automatikk', 'Kontroller mediefiler', '720p', 'Sikkerhetskopi', 'Undertekster ved import', 'Bibliotekhelse'] },
  { path: 'server/oppgaver', icon: 'clock', tint: '#F97316', label: 'Planlagte oppgaver', group: 'server', section: 'Vedlikehold', admin: true, keywords: ['Vedlikeholdsvindu', 'Sikkerhetskopier databasen', 'Optimaliser databasen', 'Fjern gammel buffer', 'Oppdater metadata', 'Analyser media'] },
  { path: 'server/avansert', icon: 'sliders', tint: '#94A3B8', label: 'Avansert', group: 'server', section: 'Vedlikehold', admin: true, keywords: ['Databasebuffer', 'Logg inn med Skjold – manuelt oppsett', 'OIDC'] },

  { path: 'status/dashbord', icon: 'gauge', tint: '#22C55E', label: 'Dashbord', group: 'status', admin: true, keywords: ['Trenger oppmerksomhet', 'Aktive strømmer', 'Utgående trafikk', 'Lagring'] },
  { path: 'status/avspilling', icon: 'cpu', tint: '#D9A441', label: 'Avspillingsstatus', group: 'status', admin: true, keywords: ['GPU', 'Grafikkort', 'Temperatur', 'Omkoding', 'Diagnostikk'] },
  { path: 'status/aktivitet', icon: 'pulse', tint: '#0EA5E9', label: 'Aktivitet', group: 'status', admin: true, keywords: ['Spilles nå', 'Stopp avspilling', 'Bakgrunnsoppgaver'] },
  { path: 'status/foresporsler', icon: 'inbox', tint: '#FB923C', label: 'Forespørsler', group: 'status', admin: true, keywords: ['Godkjenn', 'Avslå', 'Ventende'] },
  { path: 'status/historikk', icon: 'calendar', tint: '#6366F1', label: 'Historikk', group: 'status', admin: true, keywords: ['FFmpeg-logg', 'Fullført', 'Delvis', 'Avspillingshistorikk'] },
  { path: 'status/statistikk', icon: 'chart', tint: '#D9A441', label: 'Statistikk', group: 'status', admin: true, keywords: ['Sett tid', 'Mest sette filmer', 'Mest sette serier', 'Ser nå', 'Per bruker', 'Enheter', 'Direkte eller transkodet'] },
  { path: 'status/logger', icon: 'log', tint: '#F43F5E', label: 'Logger og varsler', group: 'status', admin: true, keywords: ['Serverlogg', 'Varsler', 'Feil', 'Advarsler'] },
];

export const pageFor = (path: string) => PAGES.find((p) => p.path === path);

export function searchPages(q: string, isAdmin: boolean): { page: SettingsPageDef; match: string | null }[] {
  const n = q.trim().toLowerCase();
  if (!n) return [];
  const out: { page: SettingsPageDef; match: string | null }[] = [];
  for (const p of PAGES) {
    if (p.admin && !isAdmin) continue;
    const inTitle = p.label.toLowerCase().includes(n);
    const kw = p.keywords?.find((k) => k.toLowerCase().includes(n)) ?? null;
    if (inTitle || kw) out.push({ page: p, match: inTitle ? null : kw });
  }
  return out.slice(0, 10);
}

/**
 * Innstillinger som er flyttet til en annen side (1.12.2026): /settings/<side>#<anker> eller ?vis=<skuff> på den gamle
 * siden sendes videre til den nye.
 */
export const MOVED_ANCHORS: Record<string, Record<string, string>> = {
  'server/biblioteker': {
    '#forsiden': 'server/visning#forsiden',
    '#samlinger': 'server/visning#samlinger',
    '#temamusikk': 'server/visning#temamusikk',
    '#fortsett': 'server/visning#fortsett',
    '#sett': 'server/visning#sett',
    '#markorer': 'server/intro#markorer',
    '?vis=samlinger': 'server/visning?vis=samlinger',
    '?vis=markorer': 'server/intro?vis=markorer',
  },
  'server/avansert': { '#system': 'server/generelt#system' },
};

export function movedTarget(path: string, search: string, hash: string): string | null {
  const m = MOVED_ANCHORS[path];
  if (!m) return null;
  if (hash && m[hash]) return `/settings/${m[hash]}`;
  const vis = new URLSearchParams(search).get('vis');
  if (vis && m[`?vis=${vis}`]) return `/settings/${m[`?vis=${vis}`]}`;
  return null;
}

/** Old /settings/<a>/<b> paths from the previous layout. */
export const LEGACY_SETTINGS: Record<string, string> = {
  'konto/konto': 'konto',
  'konto/enheter': 'enheter',
  'web/kvalitet': 'web/avspilling',
  'web/spiller': 'web/avspilling',
  'web/feilsoking': 'web/generelt',
  'web/utseende': 'web/generelt',
  'server/forside': 'server/visning',
  'server/sonarr-radarr': 'server/nedlastere',
};

/** Old /settings?tab= links (apps, the Skjold-ID return «/settings?tab=account», banners). */
export const LEGACY_TABS: Record<string, string> = {
  account: 'konto',
  playback: 'web/avspilling',
  libraries: 'server/biblioteker',
  users: 'server/brukere',
  server: 'server/generelt',
  engine: 'server/metadata',
  plugins: 'server/metadata#plugins',
  tasks: 'status/aktivitet',
};

/** /admin/<path> → /settings/<path>[?query][#hash]. Query/hash already on the old URL are kept. */
export const LEGACY_ADMIN: Record<string, string> = {
  '': 'status/dashbord',
  dashbord: 'status/dashbord',
  aktivitet: 'status/aktivitet',
  logger: 'status/logger',
  'logger/serverlogg': 'status/logger?vis=serverlogg',
  'logger/varsler': 'status/logger',
  'logger/oppgaver': 'status/aktivitet#oppgaver',
  biblioteker: 'server/biblioteker',
  'biblioteker/biblioteker': 'server/biblioteker',
  'biblioteker/samlinger': 'server/visning#samlinger',
  'biblioteker/hjem-seksjoner': 'server/visning#forsiden',
  'biblioteker/undertekstfiler': 'server/metadata?vis=undertekstfiler',
  'biblioteker/innstillinger': 'server/biblioteker#skanning',
  brukere: 'server/brukere',
  foresporsler: 'status/foresporsler',
  avspilling: 'server/transkoding',
  'avspilling/historikk': 'status/historikk',
  'avspilling/hopp-over-markorer': 'server/intro?vis=markorer',
  'avspilling/innstillinger': 'server/transkoding',
  nedlastinger: 'server/transkoding#nedlasting',
  'nedlastinger/forberedte-filer': 'server/transkoding?vis=nedlastinger',
  'nedlastinger/innstillinger': 'server/transkoding#nedlasting',
  server: 'server/generelt',
  'server/generelt': 'server/generelt',
  'server/nettverk': 'server/fjerntilgang#nettverk',
  'server/planlagte-oppgaver': 'server/oppgaver',
  'server/skjold-cloud': 'server/fjerntilgang',
  sikkerhet: 'innlogging',
  'sikkerhet/innlogging': 'innlogging',
  'sikkerhet/enheter': 'enheter?vis=alle',
  integrasjoner: 'server/metadata',
  'integrasjoner/plugins': 'server/metadata#plugins',
  'integrasjoner/leverandorer': 'server/metadata#kilder',
  'integrasjoner/motor': 'server/metadata',
  'integrasjoner/nedlastere': 'server/nedlastere',
};

/** Merge a target like «a/b?x=1#h» with the query/hash of the old URL. */
export function joinTarget(target: string, search: string, hash: string): string {
  const [pathAndQuery, targetHash] = target.split('#') as [string, string | undefined];
  const [path, targetQuery] = pathAndQuery.split('?') as [string, string | undefined];
  const q = new URLSearchParams(targetQuery ?? '');
  new URLSearchParams(search).forEach((v, k) => {
    if (k !== 'tab') q.set(k, v);
  });
  const qs = q.toString();
  const h = hash || (targetHash ? `#${targetHash}` : '');
  return `/settings/${path}${qs ? `?${qs}` : ''}${h}`;
}

/** Shortcuts used elsewhere in the app. */
export const SETTINGS_HREF = {
  account: '/settings/konto',
  serverGeneral: '/settings/server/generelt',
  dashboard: '/settings/status/dashbord',
  stats: '/settings/status/statistikk',
  libraries: '/settings/server/biblioteker',
  display: '/settings/server/visning',
  intro: '/settings/server/intro',
  providers: '/settings/server/metadata#kilder',
  downloaders: '/settings/server/nedlastere',
  profiles: '/settings/profiler',
  users: '/settings/server/brukere',
  tasks: '/settings/status/aktivitet#oppgaver',
};
