// Søkeforslag fra YouTube Music mens du skriver: ferdige søk, og artister, album og sanger som passer.
// Samme åpne kall som YouTube Music bruker, uten innlogging. YouTube ser det du skriver. Ingenting herfra logges.
// Eget arbeid. Ren logikk uten React Native, så den kan testes i Node (test/ytForslag.test.ts).

const ADRESSE = 'https://youtubei.googleapis.com/youtubei/v1/music/get_search_suggestions?prettyPrint=false';
const FRIST_MS = 4000;

export type Forslagstreff = {
  slag: 'artist' | 'album' | 'sang';
  /** Videoens nummer for sanger, ellers sidens nummer hos YouTube Music. */
  id: string;
  tittel: string;
  /** «Michael Bublé • 2011», «425 mill. avspillinger». */
  under: string;
  artist: string;
  bilde?: string;
};
export type Forslag = { sok: string[]; treff: Forslagstreff[] };

type Runs = { text?: string }[];
type Rad = {
  flexColumns?: { musicResponsiveListItemFlexColumnRenderer?: { text?: { runs?: Runs } } }[];
  thumbnail?: { musicThumbnailRenderer?: { thumbnail?: { thumbnails?: { url?: string; width?: number }[] } } };
  navigationEndpoint?: {
    browseEndpoint?: { browseId?: string; browseEndpointContextSupportedConfigs?: { browseEndpointContextMusicConfig?: { pageType?: string } } };
    watchEndpoint?: { videoId?: string; watchEndpointMusicSupportedConfigs?: { watchEndpointMusicConfig?: { musicVideoType?: string } } };
  };
};
type Innhold = { searchSuggestionRenderer?: { navigationEndpoint?: { searchEndpoint?: { query?: string } } }; musicResponsiveListItemRenderer?: Rad };

const tekst = (r: Rad, i: number) => (r.flexColumns?.[i]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? []).map((x) => x.text ?? '').join('').trim();

export function lesForslag(svar: unknown): Forslag {
  const ut: Forslag = { sok: [], treff: [] };
  const deler = (svar as { contents?: { searchSuggestionsSectionRenderer?: { contents?: Innhold[] } }[] } | null)?.contents;
  if (!Array.isArray(deler)) return ut;
  for (const del of deler) for (const c of del?.searchSuggestionsSectionRenderer?.contents ?? []) {
    const q = c.searchSuggestionRenderer?.navigationEndpoint?.searchEndpoint?.query?.trim();
    if (q && q.length <= 120 && !ut.sok.includes(q)) { ut.sok.push(q); continue; }
    const r = c.musicResponsiveListItemRenderer;
    const tittel = r ? tekst(r, 0) : '';
    if (!r || !tittel) continue;
    const side = r.navigationEndpoint?.browseEndpoint;
    const slag = side?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType;
    const video = r.navigationEndpoint?.watchEndpoint;
    const bilder = [...(r.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails ?? [])].sort((a, b) => (b.width ?? 0) - (a.width ?? 0));
    const bilde = bilder[0]?.url?.replace(/^\/\//, 'https://').replace(/=w\d+-h\d+/, '=w226-h226');
    // «Sang • Michael Jackson • 425 mill. avspillinger» og «Album • Michael Bublé • 2011»: første ledd er typen.
    const ledd = tekst(r, 1).split(' • ').map((x) => x.trim()).filter(Boolean);
    if (slag === 'MUSIC_PAGE_TYPE_ARTIST' && side?.browseId) {
      ut.treff.push({ slag: 'artist', id: side.browseId, tittel, under: ledd.join(' • '), artist: tittel, bilde });
    } else if (slag === 'MUSIC_PAGE_TYPE_ALBUM' && side?.browseId) {
      ut.treff.push({ slag: 'album', id: side.browseId, tittel, under: ledd.slice(1).join(' • '), artist: ledd[1] ?? '', bilde });
    } else if (video?.videoId && /^[\w-]{11}$/.test(video.videoId)) {
      // Bare ordentlige lydspor og offisielle videoer. Opplastinger fra andre har ingen artist å vise.
      const type = video.watchEndpointMusicSupportedConfigs?.watchEndpointMusicConfig?.musicVideoType ?? '';
      if (!/_(ATV|OMV)$/.test(type) || ledd.length < 2) continue;
      ut.treff.push({ slag: 'sang', id: video.videoId, tittel, under: ledd.slice(1).join(' • '), artist: ledd[1]!, bilde });
    }
  }
  ut.sok = ut.sok.slice(0, 8);
  ut.treff = ut.treff.slice(0, 6);
  return ut;
}

/** Forslag for teksten. Svarene huskes, så visking og ny skriving av samme ord ikke spør på nytt. */
export function lagYtForslag(hent: typeof fetch = fetch) {
  const lager = new Map<string, Forslag>();
  return async function forslag(tekstInn: string, signal?: AbortSignal): Promise<Forslag> {
    const q = tekstInn.trim().toLocaleLowerCase('nb').slice(0, 100);
    if (!q) return { sok: [], treff: [] };
    const fra = lager.get(q);
    if (fra) return fra;
    const stopp = new AbortController();
    const vakt = setTimeout(() => stopp.abort(), FRIST_MS);
    const avbryt = () => stopp.abort();
    signal?.addEventListener('abort', avbryt);
    try {
      const r = await hent(ADRESSE, {
        method: 'POST', signal: stopp.signal, credentials: 'omit',
        headers: { 'Content-Type': 'application/json', Origin: 'https://music.youtube.com' },
        body: JSON.stringify({ input: q, context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20261201.01.00', hl: 'no', gl: 'NO' } } }),
      });
      if (!r.ok) throw new Error(`YouTube svarte ${r.status}`);
      const svar = lesForslag(await r.json());
      lager.set(q, svar);
      if (lager.size > 150) lager.delete(lager.keys().next().value!);
      return svar;
    } finally { clearTimeout(vakt); signal?.removeEventListener('abort', avbryt); }
  };
}
