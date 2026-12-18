import { normalize, type Library } from './library.js';
import { splitId, type Album, type Artist, type Playlist, type Track } from './types.js';
import { spillelisteUrl, type YubalJob } from './yubal.js';
import type { YubalJobRow } from './db.js';

// Når Yubal er ferdig, ligger filen i musikkmappen, og Navidrome skanner den inn (se rescanAfterYubal i app.ts).
// Yubal vet ikke hvilken id sangen får i biblioteket, så vi slår den opp her: samme tittel og artist,
// og varighet når vi kjenner den. Albumer slås opp som album, så hele albumet kan spilles.

export type YubalBibliotek =
  /** Funnet i biblioteket: sporene kan spilles (én sang, eller hele albumet i rekkefølge). */
  | { state: 'ready'; kind: 'song' | 'album' | 'playlist'; tracks: Track[]; albumId?: string; playlistId?: string }
  /** Ferdig hos Yubal, men ikke skannet inn ennå. */
  | { state: 'scanning' }
  /** Ferdig for lenge siden, men vi finner den ikke (annet navn i taggene, eller flyttet). */
  | { state: 'missing' };

/** Hvor lenge etter at Yubal er ferdig vi regner med at Navidrome fortsatt skanner. */
export const SKANNETID_MS = 60 * 60_000;

/** Er jobben én sang (og ikke et album eller en spilleliste)? */
export function erSang(job: YubalJob, row?: YubalJobRow): boolean {
  if (row?.kind) return row.kind === 'song' || row.kind === 'track';
  const kind = job.content_info?.kind?.toLowerCase();
  if (kind) return kind === 'track' || kind === 'song';
  if (job.content_info?.track_count != null) return job.content_info.track_count <= 1;
  return /[?&]v=|youtu\.be\//.test(job.url);
}

/**
 * Er jobben en spilleliste? Yubal lagrer sangene i albummappene og lager en M3U-fil i `_Playlists/`
 * («2000 [abc123].m3u»). Navidrome leser den inn som en spilleliste. Den finnes altså ikke som album.
 */
export function erSpilleliste(job: YubalJob, row?: YubalJobRow): boolean {
  const kind = (job.content_info?.kind || row?.kind || '').toLowerCase();
  if (kind) return kind === 'playlist';
  const url = spillelisteUrl(job.url);
  // En albumlenke fra YouTube Music bruker også /playlist.
  return Boolean(url && !url.includes('list=OLAK5uy_'));
}

/** Tittel og artist slik Yubal fant dem, ellers det appen sendte da den la jobben i kø. */
export function hvaSomVarLastetNed(job: YubalJob, row?: YubalJobRow): { title: string; artist: string } | null {
  const title = job.content_info?.title?.trim() || row?.title?.trim() || '';
  // Forslag lagret av serveren har «Artist · grunn» i artistfeltet.
  const artist = job.content_info?.artist?.trim() || row?.artist?.split(' · ')[0]?.trim() || '';
  return title ? { title, artist } : null;
}

const utenParentes = (s: string) => s.replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\s+/g, ' ').trim();
/** «Gunnar Wiklund - Topic» (YouTube-kanalen) → «Gunnar Wiklund». */
const utenTopic = (s: string) => s.replace(/\s*[-–—]\s*topic\s*$/i, '').trim();
/** Tittelen uten parenteser, «feat. …» og haler som «- 2005 Remaster» eller «- Spansk version». */
function renTittel(s: string): string {
  return utenParentes(s)
    .replace(/\s+(feat\.?|ft\.?|featuring)\s.*$/i, '')
    .replace(/\s+[-–—]\s+[^-–—]*(remaster|version|versjon|live|mono|stereo|edit|mix|single)[^-–—]*$/i, '')
    .trim();
}
/** Bokstavene uten aksenter («Två mörka ögon» → «Tva morka ogon»), til et ekstra søk i kilder som ikke tåler dem. */
const utenAksenter = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');

/** Samme tittel: like etter normalize, eller like uten parenteser og haler. */
export function sammeTittel(a: string, b: string): boolean {
  const n = (x: string) => [normalize(x), normalize(utenParentes(x)), normalize(renTittel(x))].filter(Boolean);
  const na = n(a);
  return n(b).some((x) => na.includes(x));
}

/** Tilgivende: den ene tittelen starter med eller inneholder den andre (hele ord, minst fire tegn). */
export function nesteSammeTittel(a: string, b: string): boolean {
  if (sammeTittel(a, b)) return true;
  const na = normalize(renTittel(a)) || normalize(a);
  const nb = normalize(renTittel(b)) || normalize(b);
  const [kort, lang] = na.length <= nb.length ? [na, nb] : [nb, na];
  return kort.length >= 4 && ` ${lang} `.includes(` ${kort} `);
}

/** Ord som ikke sier noe om hvem artisten er («Harry James & His Orchestra» = «Harry James»). */
const FYLLORD = new Set(['the', 'and', 'his', 'her', 'their', 'orchestra', 'orkester', 'orkestra', 'band', 'feat', 'ft', 'featuring', 'with', 'med', 'og', 'och', 'och', 'y']);
const artistOrd = (s: string) => normalize(utenTopic(s)).split(' ').filter((w) => w.length > 1 && !FYLLORD.has(w));

/** Vet vi hvem artisten er? «Topic»-kanaler og tomme felt gir nei. */
export const kjentArtist = (artist: string) => artistOrd(artist).length > 0;

/**
 * Samme artist: alle ordene i den ene finnes i den andre. Tåler «Dean Martin» mot «Dean Martin, Frank Sinatra»
 * og «Harry James & His Orchestra» mot «Harry James», men ikke «Harry James» mot «Harry Belafonte».
 * Ukjent artist (tom, eller bare «Topic»): godtas, men bare sammen med helt lik tittel (se velgSpor).
 */
export function sammeArtist(want: string, have: string): boolean {
  const w = artistOrd(want);
  if (!w.length) return true;
  const h = artistOrd(have);
  if (!h.length) return false;
  if (w.join('') === h.join('')) return true;
  const hs = new Set(h);
  const ws = new Set(w);
  return w.every((x) => hs.has(x)) || h.every((x) => ws.has(x));
}

/** Kjent varighet utenfor ±5 s betyr en annen innspilling. */
const varighetPasser = (t: Track, durationMs?: number | null) => !durationMs || !t.durationMs || Math.abs(t.durationMs - durationMs) <= 5000;

/**
 * Det beste sporet blant kandidatene. Først helt lik tittel (og artist), så den tilgivende sammenligningen,
 * som krever kjent artist og passende varighet. Ved flere treff: varigheten nærmest, ellers den første.
 */
export function velgSpor(tracks: Track[], title: string, artist: string, durationMs?: number | null): Track | null {
  const strenge = tracks.filter((t) => sammeTittel(t.title, title) && sammeArtist(artist, t.artist) && varighetPasser(t, durationMs));
  const treff = strenge.length
    ? strenge
    : kjentArtist(artist)
      ? tracks.filter((t) => nesteSammeTittel(t.title, title) && sammeArtist(artist, t.artist) && varighetPasser(t, durationMs))
      : [];
  if (!treff.length) return null;
  if (!durationMs) return treff[0];
  const avvik = (t: Track) => (t.durationMs ? Math.abs(t.durationMs - durationMs) : 60_000);
  return treff.slice().sort((a, b) => avvik(a) - avvik(b))[0];
}

function velgAlbum(albums: Album[], title: string, artist: string): Album | null {
  return (
    albums.find((a) => sammeTittel(a.title, title) && sammeArtist(artist, a.artist)) ??
    (kjentArtist(artist) ? albums.find((a) => nesteSammeTittel(a.title, title) && sammeArtist(artist, a.artist)) : undefined) ??
    null
  );
}

/** Det finnSang, finnAlbum og finnSpilleliste trenger av biblioteket (lett å lage i testene). */
export type Søkbart = Pick<Library, 'search' | 'source'> & Partial<Pick<Library, 'playlists'>>;

/** Søkene vi prøver, i rekkefølge: tittelen, tittelen uten aksenter, og «artist tittel». Uten doble. */
function søkene(title: string, artist: string): string[] {
  const t = utenParentes(title) || title;
  const a = utenTopic(artist);
  const alle = [t, utenAksenter(t), renTittel(title), a && kjentArtist(a) ? `${a} ${renTittel(title) || t}` : ''];
  return [...new Set(alle.filter(Boolean))];
}

/** Artistene i et søkesvar som er den vi leter etter (høyst to, så det ikke blir mange kall). */
const sammeArtister = (artists: Artist[], artist: string) => artists.filter((a) => sammeArtist(artist, a.name)).slice(0, 2);

/** Finn én sang. Først søk på tittelen, så «artist tittel», så blant artistens egne spor og album. */
export async function finnSang(lib: Søkbart, title: string, artist: string, durationMs?: number | null): Promise<Track | null> {
  const mulige = new Map<string, Track>();
  for (const q of søkene(title, artist)) {
    const r = await lib.search(q, 20);
    const t = velgSpor(r.tracks, title, artist, durationMs);
    if (t) return t;
    for (const spor of r.tracks) {
      if (spor.albumId && normalize(spor.title) === normalize(title) && varighetPasser(spor, durationMs)) {
        mulige.set(spor.id, spor);
      }
    }
  }
  if (!kjentArtist(artist)) return null;
  // Søk på artisten: sporene hennes i søket, og ellers gjennom albumene (høyst tolv).
  const r = await lib.search(utenTopic(artist), 50);
  const t = velgSpor(r.tracks, title, artist, durationMs);
  if (t) return t;
  // Yubal kan oppgi albumartist på samleplater. Krev én entydig tittel,
  // eksakt albumartist og samme spor-ID på selve albumet.
  if (mulige.size === 1) {
    const [spor] = mulige.values();
    const { sourceId, id } = splitId(spor.albumId!);
    const album = await lib.source(sourceId).album(id).catch(() => null);
    if (album && normalize(album.artist) === normalize(utenTopic(artist)) && album.tracks.some(x => x.id === spor.id)) return spor;
  }
  for (const a of sammeArtister(r.artists, artist)) {
    const { sourceId, id } = splitId(a.id);
    const kilde = lib.source(sourceId);
    const full = await kilde.artist(id).catch(() => null);
    for (const al of full?.albums.slice(0, 12) ?? []) {
      const album = await kilde.album(splitId(al.id).id).catch(() => null);
      const hit = album && velgSpor(album.tracks, title, artist, durationMs);
      if (hit) return hit;
    }
  }
  return null;
}

/** Finn et album og sporene på det, i rekkefølge. */
export async function finnAlbum(lib: Søkbart, title: string, artist: string): Promise<{ albumId: string; tracks: Track[] } | null> {
  let album: Album | null = null;
  for (const q of søkene(title, artist)) {
    album = velgAlbum((await lib.search(q, 20)).albums, title, artist);
    if (album) break;
  }
  if (!album && kjentArtist(artist)) {
    const r = await lib.search(utenTopic(artist), 50);
    album = velgAlbum(r.albums, title, artist);
    for (const a of album ? [] : sammeArtister(r.artists, artist)) {
      const full = await lib.source(a.sourceId).artist(splitId(a.id).id).catch(() => null);
      album = velgAlbum(full?.albums ?? [], title, artist);
      if (album) break;
    }
  }
  if (!album) return null;
  const { sourceId, id } = splitId(album.id);
  const full = await lib.source(sourceId).album(id);
  return full.tracks.length ? { albumId: album.id, tracks: full.tracks } : null;
}

/** Navnet på spillelista uten Yubal-merket bak («2000 [n2g-XhDv]» → «2000»). */
const utenFiltype = (s: string) => s.trim().replace(/\.m3u8?$/i, '');
const utenYubalMerke = (s: string) => utenFiltype(s).replace(/\s*\[[^\]]*\]\s*$/, '').trim();

function kandidater(lister: Playlist[], title: string, listeId?: string) {
  const want = normalize(utenYubalMerke(title));
  if (!want) return [];
  const merket = (p: Playlist) => Boolean(listeId && utenFiltype(p.name).endsWith('[' + listeId + ']'));
  // En eksakt ID tåler at tittelen har endret seg. Ikke la en navnelik liste vinne over den.
  const medId = lister.filter(merket);
  const treff = medId.length ? medId : lister.filter(p => !p.smart && normalize(utenYubalMerke(p.name)) === want);
  return treff.sort((a, b) => (b.trackCount ?? 0) - (a.trackCount ?? 0));
}

export function velgSpilleliste(lister: Playlist[], title: string): Playlist | null {
  return kandidater(lister, title)[0] ?? null;
}

/** Prøv neste treff hvis en kilde ennå bare har importert navnet på listen. */
export async function finnSpilleliste(lib: Søkbart, title: string, listeId?: string, antall?: number | null): Promise<{ playlistId: string; tracks: Track[] } | null> {
  if (!lib.playlists) return null;
  const { playlists } = await lib.playlists();
  const valg = kandidater(playlists, title, listeId);
  // Navidrome kan også merke synkroniserte M3U-lister som skrivebeskyttet.
  if (!valg.length && antall && antall > 0) {
    const like = playlists.filter(p => p.smart && normalize(p.name) === normalize(title) && p.trackCount === antall);
    if (like.length === 1) valg.push(like[0]);
  }
  for (const p of valg) {
    const { sourceId, id } = splitId(p.id);
    const full = await lib.source(sourceId).playlist(id).catch(() => null);
    if (full?.tracks.length) return { playlistId: p.id, tracks: full.tracks };
  }
  return null;
}

/** Slå opp en ferdig nedlasting i biblioteket. */
export async function finnIBiblioteket(lib: Søkbart, job: YubalJob, row?: YubalJobRow, now = Date.now()): Promise<YubalBibliotek> {
  const hva = hvaSomVarLastetNed(job, row);
  const ferdig = job.completed_at ? Date.parse(job.completed_at) : NaN;
  const ikkeFunnet: YubalBibliotek = Number.isFinite(ferdig) && now - ferdig > SKANNETID_MS ? { state: 'missing' } : { state: 'scanning' };
  if (!hva) return ikkeFunnet;
  if (erSpilleliste(job, row)) {
    const url = spillelisteUrl(job.url, true);
    const p = await finnSpilleliste(lib, hva.title, url ? new URL(url).searchParams.get('list') ?? undefined : undefined, job.content_info?.track_count);
    return p ? { state: 'ready', kind: 'playlist', tracks: p.tracks, playlistId: p.playlistId } : ikkeFunnet;
  }
  if (erSang(job, row)) {
    const t = await finnSang(lib, hva.title, hva.artist);
    return t ? { state: 'ready', kind: 'song', tracks: [t], ...(t.albumId ? { albumId: t.albumId } : {}) } : ikkeFunnet;
  }
  const a = await finnAlbum(lib, hva.title, hva.artist);
  return a ? { state: 'ready', kind: 'album', tracks: a.tracks, albumId: a.albumId } : ikkeFunnet;
}

/**
 * Husker oppslagene, så køen ikke søker i biblioteket på nytt hver gang appen spør (hvert 3.–8. sekund).
 * Funnet: 15 min. Venter på skanning: 20 s (skanningen kan bli ferdig når som helst). «Finnes ikke»: 5 min,
 * så den blir funnet når skanningen eller taggene kommer i orden, uten at vi gir opp.
 */
export class YubalOppslag {
  private cache = new Map<string, { at: number; v: YubalBibliotek }>();

  static levetid(v: YubalBibliotek): number {
    return v.state === 'ready' ? 15 * 60_000 : v.state === 'missing' ? 5 * 60_000 : 20_000;
  }

  async slåOpp(key: string, finn: () => Promise<YubalBibliotek>, now = Date.now()): Promise<YubalBibliotek> {
    const hit = this.cache.get(key);
    if (hit && now - hit.at < YubalOppslag.levetid(hit.v)) return hit.v;
    const v = await finn();
    this.cache.delete(key);
    this.cache.set(key, { at: now, v });
    if (this.cache.size > 2000) this.cache.delete(this.cache.keys().next().value!);
    return v;
  }

  /** Glem alt (etter en ny skanning), så neste visning slår opp på nytt. */
  tøm(): void {
    this.cache.clear();
  }

  /** Jobbene (id-ene) som sist ikke ble funnet i biblioteket, for noen av brukerne. Nøklene er «bruker:jobb». */
  ikkeFunnet(): Map<string, YubalBibliotek['state']> {
    const ut = new Map<string, YubalBibliotek['state']>();
    for (const [key, { v }] of this.cache) if (v.state !== 'ready') ut.set(key.slice(key.indexOf(':') + 1), v.state);
    return ut;
  }
}
