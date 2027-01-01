// Søk i YouTube Music rett fra telefonen, som nødløsning når serveren er nede.
// Samme åpne søk som serveren bruker (server/src/ytmusic.ts), uten innlogging. YouTube ser søkeordet og adressen
// til nettet telefonen er på. Ingenting herfra logges.
// Ren logikk uten React Native, så den kan testes i Node (test/ytSok.test.ts).
import type { RemoteItem } from './types';

/** Bare sanger. */
const FILTER = 'Eg-KAQwIARAAGAAgACgAMABqChAEEAMQCRAFEAo%3D';
/** Bare spillelister. */
const LISTEFILTER = 'Eg-KAQwIABAAGAAgACgBMABqChAEEAMQCRAFEAo%3D';
const FRIST_MS = 8000;

type Runs = { text?: string; navigationEndpoint?: { browseEndpoint?: { browseEndpointContextSupportedConfigs?: { browseEndpointContextMusicConfig?: { pageType?: string } } } } }[];
type Rad = {
  playlistItemData?: { videoId?: string };
  flexColumns?: { musicResponsiveListItemFlexColumnRenderer?: { text?: { runs?: Runs } } }[];
  /** I spillelister står lengden her, ikke sammen med artisten. */
  fixedColumns?: { musicResponsiveListItemFixedColumnRenderer?: { text?: { runs?: Runs; simpleText?: string } } }[];
  navigationEndpoint?: { browseEndpoint?: { browseId?: string } };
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

const fast = (r: Rad) => { const t = r.fixedColumns?.[0]?.musicResponsiveListItemFixedColumnRenderer?.text; return (t?.runs?.[0]?.text ?? t?.simpleText ?? '').trim(); };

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
      durationMs: lengde(info.at(-1)?.text?.trim() ?? '') ?? lengde(fast(r)),
      thumbnail: bilde?.startsWith('https://') ? bilde : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      url: `https://music.youtube.com/watch?v=${id}`,
    });
  }
  return [...ut.values()];
}

async function spor(sti: 'search' | 'browse', felt: Record<string, unknown>, hent: typeof fetch, signal: AbortSignal): Promise<unknown> {
  const r = await hent(`https://youtubei.googleapis.com/youtubei/v1/${sti}?prettyPrint=false`, {
    method: 'POST', signal, credentials: 'omit',
    headers: { 'Content-Type': 'application/json', Origin: 'https://music.youtube.com' },
    body: JSON.stringify({ ...felt, context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20261201.01.00', hl: 'no', gl: 'NO' } } }),
  });
  if (!r.ok) throw new Error(`YouTube svarte ${r.status}`);
  return r.json();
}
async function medFrist<T>(jobb: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const stopp = new AbortController();
  const vakt = setTimeout(() => stopp.abort(), FRIST_MS);
  try { return await jobb(stopp.signal); } finally { clearTimeout(vakt); }
}

export const sokYouTube = (q: string, hent: typeof fetch = fetch): Promise<RemoteItem[]> => medFrist(async (signal) => {
  const sanger = lesYtSok(await spor('search', { query: q, params: FILTER }, hent, signal));
  // YouTube svarer iblant «ingen treff» på sangsøket for ord som har mange. Søket uten filter virker da likevel.
  return sanger.length ? sanger : lesYtSok(await spor('search', { query: q }, hent, signal), true);
});

export type YtListe = { id: string; title: string; author: string };
/** Spillelistene i et søkesvar. */
export function lesYtLister(svar: unknown): YtListe[] {
  return rader(svar).flatMap((r) => {
    const id = /^VL([\w-]{10,64})$/.exec(r.navigationEndpoint?.browseEndpoint?.browseId ?? '')?.[1];
    const kolonne = (i: number) => (r.flexColumns?.[i]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? []).map((x) => x.text ?? '').join('').trim();
    return id && kolonne(0) ? [{ id, title: kolonne(0), author: kolonne(1) }] : [];
  });
}
export const sokYtLister = (q: string, hent: typeof fetch = fetch) => medFrist(async (signal) => lesYtLister(await spor('search', { query: q, params: LISTEFILTER }, hent, signal)));

/** Det første feltet med navnet, uansett hvor dypt det ligger. */
function finn(o: unknown, navn: string): unknown {
  if (!o || typeof o !== 'object') return undefined;
  if (!Array.isArray(o) && navn in o) return (o as Record<string, unknown>)[navn];
  for (const v of Object.values(o)) { const t = finn(v, navn); if (t !== undefined) return t; }
  return undefined;
}
/** Sangene i en spilleliste (de første hundre). Forslagene under lista tas ikke med. */
export const hentYtListe = (id: string, hent: typeof fetch = fetch): Promise<YtListe & { items: RemoteItem[]; thumbnail?: string }> => medFrist(async (signal) => {
  const svar = await spor('browse', { browseId: `VL${id.replace(/^VL/, '')}` }, hent, signal);
  const hode = finn(svar, 'musicResponsiveHeaderRenderer') ?? finn(svar, 'musicDetailHeaderRenderer');
  const runs = (navn: string) => ((finn(hode, navn) as { runs?: Runs } | undefined)?.runs ?? []).map((x) => x.text ?? '').join('').trim();
  const items = lesYtSok(finn(svar, 'musicPlaylistShelfRenderer'));
  return { id, title: runs('title') || 'Spilleliste', author: runs('straplineTextOne') || 'YouTube Music', items, thumbnail: items[0]?.thumbnail ?? undefined };
});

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
