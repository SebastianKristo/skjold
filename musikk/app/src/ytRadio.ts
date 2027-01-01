// Radio fra en sang, rett fra YouTube Music. Brukes når serveren mangler eller er nede.
// Eget arbeid. Ren logikk uten React Native, så den kan testes i Node (test/ytRadio.test.ts).
import type { Track } from './types';

const ADRESSE = 'https://youtubei.googleapis.com/youtubei/v1/next?prettyPrint=false';
const FRIST_MS = 8000;

type Runs = { text?: string }[];
type Rad = {
  videoId?: string;
  title?: { runs?: Runs };
  longBylineText?: { runs?: Runs };
  shortBylineText?: { runs?: Runs };
  lengthText?: { runs?: Runs };
  thumbnail?: { thumbnails?: { url?: string; width?: number }[] };
};

function rader(o: unknown, ut: Rad[] = []): Rad[] {
  if (Array.isArray(o)) for (const x of o) rader(x, ut);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) {
    if (k === 'playlistPanelVideoRenderer') ut.push(v as Rad);
    else rader(v, ut);
  }
  return ut;
}

const tekst = (r?: Runs) => (r ?? []).map((x) => x.text ?? '').join('').trim();
const lengde = (t: string) => (/^(\d+:)?\d{1,2}:\d{2}$/.test(t) ? t.split(':').reduce((s, d) => s * 60 + Number(d), 0) * 1000 : undefined);

/** Sangene i radiokøen, uten sangen den startet fra. */
export function lesYtRadio(svar: unknown, fra = ''): Track[] {
  const ut = new Map<string, Track>();
  for (const r of rader(svar)) {
    const id = r.videoId;
    const title = tekst(r.title?.runs);
    if (!id || id === fra || !/^[\w-]{11}$/.test(id) || !title || ut.has(id)) continue;
    const bilde = [...(r.thumbnail?.thumbnails ?? [])].sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]?.url
      ?.replace(/^\/\//, 'https://').replace(/=w\d+-h\d+/, '=w544-h544');
    ut.set(id, {
      id: `youtube:${id}`, sourceId: 'youtube', title,
      // «Artist • Album • 2019»
      artist: (tekst(r.longBylineText?.runs) || tekst(r.shortBylineText?.runs)).split(' • ')[0]!.trim(),
      durationMs: lengde(tekst(r.lengthText?.runs)),
      coverId: bilde?.startsWith('https://') ? bilde : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    });
  }
  return [...ut.values()];
}

export async function hentYtRadio(id: string, hent: typeof fetch = fetch): Promise<Track[]> {
  const stopp = new AbortController();
  const vakt = setTimeout(() => stopp.abort(), FRIST_MS);
  try {
    const r = await hent(ADRESSE, {
      method: 'POST', signal: stopp.signal, credentials: 'omit',
      headers: { 'Content-Type': 'application/json', Origin: 'https://music.youtube.com' },
      body: JSON.stringify({ videoId: id, playlistId: `RDAMVM${id}`, isAudioOnly: true, context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20261201.01.00', hl: 'no', gl: 'NO' } } }),
    });
    if (!r.ok) throw new Error(`YouTube svarte ${r.status}`);
    return lesYtRadio(await r.json(), id);
  } finally { clearTimeout(vakt); }
}
