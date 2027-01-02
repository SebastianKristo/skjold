// Musikkvideoen til en sang, funnet med et videosøk i YouTube Music. Bare offisielle musikkvideoer godtas.
// Eget arbeid. Ren logikk uten React Native, så den kan testes i Node (test/ytVideo.test.ts).
import { renTittel, utgave } from './ordtekst.ts';

const ADRESSE = 'https://youtubei.googleapis.com/youtubei/v1/search?prettyPrint=false';
/** Filteret «Videoer» i YouTube Music. */
const BARE_VIDEOER = 'EgWKAQIQAWoMEA4QChADEAQQCRAF';
const FRIST_MS = 6000;

export type Videotreff = { id: string; type: string; tittel: string; kanal: string; sek?: number };
type Sang = { title: string; artist: string; durationMs?: number };
type Runs = { text?: string; navigationEndpoint?: { watchEndpoint?: { videoId?: string; watchEndpointMusicSupportedConfigs?: { watchEndpointMusicConfig?: { musicVideoType?: string } } } } }[];
type Rad = { playlistItemData?: { videoId?: string }; flexColumns?: { musicResponsiveListItemFlexColumnRenderer?: { text?: { runs?: Runs } } }[] };

function rader(o: unknown, ut: Rad[] = []): Rad[] {
  if (Array.isArray(o)) for (const x of o) rader(x, ut);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) {
    if (k === 'musicResponsiveListItemRenderer') ut.push(v as Rad);
    else rader(v, ut);
  }
  return ut;
}

const sekunder = (t: string) => (/^(\d+:)?\d{1,2}:\d{2}$/.test(t) ? t.split(':').reduce((s, d) => s * 60 + Number(d), 0) : undefined);

export function lesVideosok(svar: unknown): Videotreff[] {
  const ut: Videotreff[] = [];
  for (const r of rader(svar).slice(0, 40)) {
    const kol = (r.flexColumns ?? []).map((k) => k.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? []);
    const forste = kol[0]?.[0]?.navigationEndpoint?.watchEndpoint;
    const id = r.playlistItemData?.videoId ?? forste?.videoId;
    const tittel = (kol[0] ?? []).map((x) => x.text ?? '').join('').trim();
    if (!id || !/^[\w-]{11}$/.test(id) || !tittel) continue;
    // «Kanal • 2,5 mrd. avspillinger • 4:04»
    const deler = (kol[1] ?? []).map((x) => x.text ?? '').join('').split(' • ').map((x) => x.trim());
    ut.push({
      id, tittel, kanal: deler[0] ?? '', sek: sekunder(deler[deler.length - 1] ?? ''),
      type: (forste?.watchEndpointMusicSupportedConfigs?.watchEndpointMusicConfig?.musicVideoType ?? '').replace('MUSIC_VIDEO_TYPE_', ''),
    });
  }
  return ut;
}

const enkel = (t: string) => t.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9æøå]+/g, ' ').trim();
const forsteArtist = (a: string) => enkel(a.replace(/\s*-\s*Topic$/i, '').split(/,|&| feat\.? | ft\.? | og | x /i)[0] ?? '');

/**
 * Den offisielle musikkvideoen blant treffene, eller null. Opplastinger fra andre (konsertopptak, karaoke, fanvideoer) godtas ikke.
 * Videoen kan ha intro og slutt, så den får være litt kortere og en god del lengre enn sangen.
 */
export function velgMusikkvideo(treff: Videotreff[], sang: Sang): string | null {
  const tittel = enkel(renTittel(sang.title));
  const artist = forsteArtist(sang.artist);
  if (!tittel || !artist) return null;
  const sek = sang.durationMs ? sang.durationMs / 1000 : 0;
  const ok = treff.find((t) => {
    if (t.type !== 'OMV') return false;
    if (!enkel(t.tittel).includes(tittel) || utgave(t.tittel) !== utgave(sang.title)) return false;
    if (!enkel(t.kanal).includes(artist) && !enkel(t.tittel).includes(artist)) return false;
    return !sek || !t.sek || (t.sek >= sek - 15 && t.sek <= sek + Math.max(150, sek * 0.6));
  });
  return ok?.id ?? null;
}

export async function hentMusikkvideo(sang: Sang, hent: typeof fetch = fetch): Promise<string | null> {
  const stopp = new AbortController();
  const vakt = setTimeout(() => stopp.abort(), FRIST_MS);
  try {
    const r = await hent(ADRESSE, {
      method: 'POST', signal: stopp.signal, credentials: 'omit',
      headers: { 'Content-Type': 'application/json', Origin: 'https://music.youtube.com' },
      body: JSON.stringify({ query: `${renTittel(sang.title)} ${sang.artist.replace(/\s*-\s*Topic$/i, '')}`.slice(0, 150), params: BARE_VIDEOER, context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20261201.01.00', hl: 'no', gl: 'NO' } } }),
    });
    if (!r.ok) throw new Error(`YouTube svarte ${r.status}`);
    return velgMusikkvideo(lesVideosok(await r.json()), sang);
  } finally { clearTimeout(vakt); }
}
