// Søk i YouTube Music rett fra telefonen, som nødløsning når serveren er nede.
// Samme åpne søk som serveren bruker (server/src/ytmusic.ts), uten innlogging. YouTube ser søkeordet og adressen
// til nettet telefonen er på. Ingenting herfra logges.
// Ren logikk uten React Native, så den kan testes i Node (test/ytSok.test.ts).
import type { RemoteItem } from './types';

const ADRESSE = 'https://youtubei.googleapis.com/youtubei/v1/search?prettyPrint=false';
/** Bare sanger. */
const FILTER = 'Eg-KAQwIARAAGAAgACgAMABqChAEEAMQCRAFEAo%3D';
const FRIST_MS = 8000;

type Runs = { text?: string; navigationEndpoint?: { browseEndpoint?: { browseEndpointContextSupportedConfigs?: { browseEndpointContextMusicConfig?: { pageType?: string } } } } }[];
type Rad = {
  playlistItemData?: { videoId?: string };
  flexColumns?: { musicResponsiveListItemFlexColumnRenderer?: { text?: { runs?: Runs } } }[];
  thumbnail?: { musicThumbnailRenderer?: { thumbnail?: { thumbnails?: { url?: string; width?: number }[] } } };
};

function rader(o: unknown, ut: Rad[] = []): Rad[] {
  if (Array.isArray(o)) for (const x of o) rader(x, ut);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) {
    if (k === 'musicResponsiveListItemRenderer') ut.push(v as Rad);
    else rader(v, ut);
  }
  return ut;
}

const lengde = (t: string) => (/^(\d+:)?\d{1,2}:\d{2}$/.test(t) ? t.split(':').reduce((s, d) => s * 60 + Number(d), 0) * 1000 : null);
const side = (r: Runs[number]) => r.navigationEndpoint?.browseEndpoint?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType;

/** Uten sangfilteret kommer også videoer og podkaster. Da tas bare rader med en ordentlig artist med. */
export function lesYtSok(svar: unknown, blandet = false): RemoteItem[] {
  const ut = new Map<string, RemoteItem>();
  for (const r of rader(svar)) {
    const id = r.playlistItemData?.videoId;
    const kolonne = (i: number) => r.flexColumns?.[i]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? [];
    const title = kolonne(0).map((x) => x.text ?? '').join('').trim();
    if (!id || !/^[\w-]{11}$/.test(id) || !title || ut.has(id)) continue;
    const info = kolonne(1);
    const artister = info.filter((x) => side(x) === 'MUSIC_PAGE_TYPE_ARTIST').map((x) => x.text ?? '');
    if (blandet && !artister.length) continue;
    const bilder = [...(r.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails ?? [])].sort((a, b) => (b.width ?? 0) - (a.width ?? 0));
    const bilde = bilder[0]?.url?.replace(/^\/\//, 'https://').replace(/=w\d+-h\d+/, '=w544-h544');
    ut.set(id, {
      kind: 'song', title,
      artist: artister.join(', ') || (info[0]?.text ?? '').trim(),
      durationMs: lengde(info.at(-1)?.text?.trim() ?? ''),
      thumbnail: bilde?.startsWith('https://') ? bilde : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      url: `https://music.youtube.com/watch?v=${id}`,
    });
  }
  return [...ut.values()];
}

export async function sokYouTube(q: string, hent: typeof fetch = fetch): Promise<RemoteItem[]> {
  const stopp = new AbortController();
  const vakt = setTimeout(() => stopp.abort(), FRIST_MS);
  const spor = async (params?: string) => {
    const r = await hent(ADRESSE, {
      method: 'POST', signal: stopp.signal, credentials: 'omit',
      headers: { 'Content-Type': 'application/json', Origin: 'https://music.youtube.com' },
      body: JSON.stringify({ query: q, params, context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20261201.01.00', hl: 'no', gl: 'NO' } } }),
    });
    if (!r.ok) throw new Error(`YouTube svarte ${r.status}`);
    return lesYtSok(await r.json(), !params);
  };
  try {
    const sanger = await spor(FILTER);
    // YouTube svarer iblant «ingen treff» på sangsøket for ord som har mange. Søket uten filter virker da likevel.
    return sanger.length ? sanger : await spor();
  } finally { clearTimeout(vakt); }
}

/**
 * Spør serveren først. Er den nede, eller bruker den for lang tid, søker telefonen selv.
 * Serverens svar brukes alltid når det rekker fram: bare den kjenner biblioteket.
 */
export function medReserve<T>(o: { server: () => Promise<T>; reserve: () => Promise<T>; nede: (feil: unknown) => boolean; vent: number }): Promise<T> {
  return new Promise<T>((ok, nei) => {
    let ferdig = false, reserve: Promise<void> | undefined, serverFeil: unknown, reserveFeilet = false;
    const slutt = (f: () => void) => { if (!ferdig) { ferdig = true; clearTimeout(vakt); f(); } };
    const start = () => {
      reserve ??= o.reserve().then((v) => slutt(() => ok(v)), () => {
        reserveFeilet = true;
        if (serverFeil !== undefined) slutt(() => nei(serverFeil));
      });
    };
    const vakt = setTimeout(start, o.vent);
    o.server().then((v) => slutt(() => ok(v)), (e: unknown) => {
      serverFeil = e ?? new Error('Ukjent feil');
      if (!o.nede(e) || reserveFeilet) return slutt(() => nei(serverFeil));
      start();
    });
  });
}
