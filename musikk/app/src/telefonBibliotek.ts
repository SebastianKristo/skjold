// Biblioteket når Musikk brukes uten server: favoritter, spillelister og historikk på telefonen.
// Svarer på de samme kallene som serveren, så de vanlige sidene virker. Det som trenger en server, sier fra.
// Ren logikk uten React Native, så den kan testes i Node (test/telefonBibliotek.test.ts).
import type { RadioKanal } from './radioTypes';
import { laerSmak, lesSmak, rangerRadio, tidsforslag, type Smak } from './smak.ts';
import type { TelefonKilder } from './telefonKilder';
import type { EpisodeProgress, HomeResponse, PodcastEpisode, PodcastShow, RemoteItem, Track, User } from './types';

type Liste = { id: string; navn: string; spor: string[] };
type Spilt = { id: string; tid: string };
export type TelefonData = { spor: Track[]; favoritter: string[]; lister: Liste[]; historikk: Spilt[]; sok: { items: unknown[]; queries: string[]; at: number };
  /** Podkastene du følger, og hvor langt du er kommet i episodene. */
  podkaster: PodcastShow[]; fremdrift: Record<string, EpisodeProgress & { feedUrl: string }>;
  radioFavoritter: Record<string, RadioKanal>; radioEgne: RadioKanal[];
  /** Artister du hører ferdig (pluss) og hopper over (minus). Styrer radioen uten server. */
  smak: Smak };

export const TRENGER_SERVER = 'Dette trenger en Skjold Musikk-server. Du kan koble til en i Innstillinger.';
const MAKS_HISTORIKK = 500;
const MAKS_FREMDRIFT = 1000;

/** Bare det som trengs for å vise og spille sangen igjen. Adressen til lyden lagres aldri: den går ut etter noen timer. */
function rens(t: Track): Track {
  const { id, title, artist, album, albumId, artistId, durationMs, coverId, genre, year } = t;
  return { id, sourceId: t.sourceId || id.split(':')[0]!, title, artist, album, albumId, artistId, durationMs, coverId, genre, year };
}
const gyldigSpor = (t: unknown): t is Track => !!t && typeof t === 'object' && typeof (t as Track).id === 'string' && typeof (t as Track).title === 'string' && typeof (t as Track).artist === 'string';

const gyldigKanal = (k: unknown): k is RadioKanal => !!k && typeof k === 'object' && typeof (k as RadioKanal).id === 'string' && typeof (k as RadioKanal).navn === 'string' && typeof (k as RadioKanal).url === 'string' && Array.isArray((k as RadioKanal).sjangre);

/** Sangen bak en rad fra YouTube Music. */
export function sporFraYt(r: Pick<RemoteItem, 'url' | 'title' | 'artist'> & Partial<RemoteItem>): Track | null {
  const id = /[?&]v=([\w-]{11})(?:&|$)/.exec(r.url)?.[1];
  return id ? { id: `youtube:${id}`, sourceId: 'youtube', title: r.title, artist: r.artist, durationMs: r.durationMs ?? undefined, coverId: r.thumbnail ?? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` } : null;
}

/** Leser fila. Er den ødelagt eller tom, begynner biblioteket på nytt. */
export function lesData(tekst: string | null): TelefonData {
  let d: Partial<TelefonData> = {};
  try { d = (JSON.parse(tekst ?? '{}') ?? {}) as Partial<TelefonData>; } catch { /* ny fil */ }
  const spor = (Array.isArray(d.spor) ? d.spor : []).filter(gyldigSpor);
  const finnes = new Set(spor.map((t) => t.id));
  const ider = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => finnes.has(x as string)) : []);
  return {
    spor,
    favoritter: ider(d.favoritter),
    lister: (Array.isArray(d.lister) ? d.lister : []).filter((l) => l && typeof l.id === 'string' && typeof l.navn === 'string').map((l) => ({ id: l.id, navn: l.navn, spor: ider(l.spor) })),
    historikk: (Array.isArray(d.historikk) ? d.historikk : []).filter((h) => h && finnes.has(h.id) && typeof h.tid === 'string'),
    sok: { items: Array.isArray(d.sok?.items) ? d.sok.items : [], queries: Array.isArray(d.sok?.queries) ? d.sok.queries : [], at: Number(d.sok?.at) || 0 },
    podkaster: (Array.isArray(d.podkaster) ? d.podkaster : []).filter((p) => p && typeof p.feedUrl === 'string' && typeof p.title === 'string'),
    fremdrift: Object.fromEntries(Object.entries(d.fremdrift ?? {}).filter(([, p]) => p && typeof p.feedUrl === 'string' && typeof p.positionSec === 'number' && typeof p.updatedAt === 'string')),
    radioFavoritter: Object.fromEntries(Object.entries(d.radioFavoritter ?? {}).filter(([, k]) => gyldigKanal(k))),
    radioEgne: (Array.isArray(d.radioEgne) ? d.radioEgne : []).filter(gyldigKanal),
    smak: lesSmak(d.smak),
  };
}

export function telefonBibliotek(data: TelefonData, o: { lagre: (d: TelefonData) => void; feil: (melding: string) => Error; naa?: () => number; kilder?: TelefonKilder }) {
  const naa = o.naa ?? Date.now;
  const user: User = { id: -2, username: 'telefonen', displayName: 'Min musikk', role: 'user' };
  /** Sanger du har sett i denne økta. De lagres først når du bruker dem. */
  const sett = new Map<string, Track>(data.spor.map((t) => [t.id, t]));
  const spor = (id: string) => { const t = sett.get(id); return t && { ...t, starred: data.favoritter.includes(id) }; };
  const flere = (ider: string[]) => ider.flatMap((id) => spor(id) ?? []);
  const vis = (l: Liste) => { const tracks = flere(l.spor); return { id: l.id, sourceId: 'telefonen', name: l.navn, coverId: tracks[0]?.coverId, trackCount: tracks.length, tracks }; };
  const oversikt = () => data.lister.map((l) => { const { tracks: _, ...p } = vis(l); return p; });
  const finnListe = (id: string) => { const l = data.lister.find((x) => x.id === id); if (!l) throw o.feil('Fant ikke spillelisten'); return l; };
  const lagre = () => {
    // Behold bare sangene noe viser til.
    const brukt = new Set([...data.favoritter, ...data.lister.flatMap((l) => l.spor), ...data.historikk.map((h) => h.id)]);
    data.spor = [...brukt].flatMap((id) => sett.get(id) ?? []);
    o.lagre(data);
  };
  const kjenn = (...nye: (Track | null | undefined)[]) => { for (const t of nye) if (gyldigSpor(t) && !t.podcast && !t.radio && !t.book) sett.set(t.id, rens({ ...sett.get(t.id), ...t })); };
  const nyListe = (navn: string, ider: string[]) => {
    const l: Liste = { id: `telefon-${naa().toString(36)}-${data.lister.length}`, navn: navn.trim() || 'Ny spilleliste', spor: [...new Set(ider)].filter((id) => sett.has(id)) };
    data.lister.unshift(l);
    lagre();
    return l;
  };
  /** Sist spilt, hver sang én gang. */
  const nylig = () => flere([...new Set(data.historikk.map((h) => h.id))]);
  /** Det du pleier å høre på denne tiden av døgnet først. */
  const passerNaa = () => flere(tidsforslag(data.historikk, (id) => sett.get(id)?.artist, naa()));

  /** Sangene i en liste fra YouTube Music. Uten server kan alle spilles med en gang. */
  const spillbare = <T extends RemoteItem>(rader: T[]) => rader.flatMap((r) => { const track = sporFraYt(r); if (!track) return []; kjenn(track); return [{ ...r, have: true, requested: false, track: spor(track.id) }]; });

  async function podkaster(k: TelefonKilder) {
    // En podkast som ikke svarer, skal ikke holde igjen resten.
    const hentet = await Promise.all(data.podkaster.map((p) => Promise.race([k.feed(p.feedUrl).catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 8000))])));
    const med = (e: PodcastEpisode, show: string) => ({ ...e, show, progress: data.fremdrift[e.guid] ?? null });
    const alle = hentet.flatMap((f) => (f ? f.episodes.map((e) => med(e, f.title)) : []));
    const nyest = (a?: string | null, b?: string | null) => (b ?? '').localeCompare(a ?? '');
    return {
      shows: data.podkaster.map((p, i) => ({ ...p, latestAt: hentet[i]?.episodes[0]?.publishedAt ?? null, unplayed: hentet[i]?.episodes.slice(0, 50).filter((e) => !data.fremdrift[e.guid]?.completed).length ?? 0 })).sort((a, b) => nyest(a.latestAt, b.latestAt)),
      latest: hentet.flatMap((f) => (f ? f.episodes.slice(0, 5).map((e) => med(e, f.title)) : [])).filter((e) => !e.progress?.completed).sort((a, b) => nyest(a.publishedAt, b.publishedAt)).slice(0, 30),
      inProgress: alle.filter((e) => e.progress && !e.progress.completed && e.progress.positionSec > 30).sort((a, b) => nyest(a.progress!.updatedAt, b.progress!.updatedAt)).slice(0, 10),
    };
  }

  /** Det telefonen henter selv fra åpne kilder. undefined: ikke herfra. */
  function fraKilde(k: TelefonKilder, url: URL, metode: string, b: Record<string, unknown>): unknown {
    const [type, id, del] = url.pathname.split('/').slice(2).map(decodeURIComponent) as (string | undefined)[];
    const sp = (n: string) => url.searchParams.get(n);
    const get = metode === 'GET';
    if (type === 'charts') {
      if (id) return k.toppliste(id).then((l) => ({ ...l, items: spillbare(l.items) }));
      return k.topplister().then((alle) => ({ charts: alle.map((c) => ({
        id: c.id, name: c.name, color: c.color, covers: c.items.slice(0, 4).flatMap((i) => i.thumbnail ?? []), artists: [...new Set(c.items.slice(0, 8).map((i) => i.artist))].slice(0, 3), top: c.items.slice(0, 10),
      })) }));
    }
    if (type === 'yt' && id === 'playlist' && del) return k.ytListe(del).then((l) => ({ id: l.id, title: l.title, owner: l.author, thumbnail: l.thumbnail, url: `https://music.youtube.com/playlist?list=${l.id}`, items: spillbare(l.items) }));
    if (type === 'podcasts') {
      if (!id && get) return podkaster(k);
      if (id === 'top') return k.topp((sp('country') ?? 'no').toLowerCase()).then((shows) => ({ shows }));
      if (id === 'search') return sp('q')?.trim() ? k.sokPodkast(sp('q')!.trim()).then((shows) => ({ shows })) : { shows: [] };
      if (id === 'feed') {
        const feedUrl = sp('url') ?? '';
        return k.feed(feedUrl, !!sp('refresh')).then((f) => ({
          ...f, subscribed: data.podkaster.some((p) => p.feedUrl === feedUrl),
          progress: Object.fromEntries(Object.entries(data.fremdrift).filter(([, p]) => p.feedUrl === feedUrl)),
        }));
      }
      if (!id && metode === 'POST') {
        const feedUrl = String(b.feedUrl ?? '');
        return k.feed(feedUrl).then(({ title, author, image, categories }) => {
          data.podkaster = [{ feedUrl, title, author, image, categories }, ...data.podkaster.filter((p) => p.feedUrl !== feedUrl)];
          lagre();
          return { ok: true };
        });
      }
    }
    if (type === 'radio') {
      const kanaler = (p: Promise<RadioKanal[]>) => p.then((l) => ({ kanaler: l }));
      if (id === 'sok') return kanaler(k.sokRadio({ q: sp('q'), sjanger: sp('sjanger'), land: sp('land') }));
      if (id === 'norske') return kanaler(k.sokRadio({ land: 'NO', antall: 60 }));
      if (id === 'topp') return kanaler(k.sokRadio({}));
      if (id === 'egne' && metode === 'POST') {
        const navn = String(b.navn ?? '').trim();
        const adresse = String(b.url ?? '').trim();
        if (!navn || !/^https?:\/\//i.test(adresse)) throw o.feil('Skriv inn navn og en adresse som begynner med https://');
        return k.strom(adresse).then((lyd) => {
          const kanal: RadioKanal = { id: `egen:${naa()}`, navn, url: lyd, sjangre: [], hls: /\.m3u8(\?|$)/i.test(lyd) || undefined, egen: true };
          data.radioEgne = [...data.radioEgne, kanal];
          lagre();
          return { kanal };
        });
      }
    }
    return undefined;
  }

  function kall(sti: string, metode: string, kropp?: unknown): unknown {
    const url = new URL(sti, 'https://musikk.invalid');
    const [type, id, del] = url.pathname.split('/').slice(2).map(decodeURIComponent) as (string | undefined)[];
    const b = (kropp ?? {}) as Record<string, unknown>;
    const ider = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
    const get = metode === 'GET';
    if (o.kilder) {
      const svar = fraKilde(o.kilder, url, metode, b);
      if (svar instanceof Promise) return svar.catch((e: Error) => { throw o.feil(e.message); });
      if (svar !== undefined) return svar;
    }
    if (type === 'podcasts') {
      if (!id && metode === 'DELETE') { data.podkaster = data.podkaster.filter((p) => p.feedUrl !== url.searchParams.get('url')); lagre(); return { ok: true }; }
      if (id === 'progress' && typeof b.guid === 'string' && typeof b.feedUrl === 'string' && typeof b.positionSec === 'number') {
        const durationSec = Number(b.durationSec) || undefined;
        data.fremdrift[b.guid] = {
          feedUrl: b.feedUrl, positionSec: Math.max(0, b.positionSec), durationSec, updatedAt: new Date(naa()).toISOString(),
          completed: typeof b.completed === 'boolean' ? b.completed : !!durationSec && b.positionSec >= durationSec - 60,
        };
        const alle = Object.entries(data.fremdrift);
        if (alle.length > MAKS_FREMDRIFT) data.fremdrift = Object.fromEntries(alle.sort((x, y) => y[1].updatedAt.localeCompare(x[1].updatedAt)).slice(0, MAKS_FREMDRIFT));
        lagre();
        return { ok: true };
      }
    }
    if (type === 'radio') {
      const favoritter = () => ({ favoritter: [1, 2, 3, 4].map((plass) => ({ plass, kanal: data.radioFavoritter[plass] ?? null })) });
      if (id === 'favoritter') {
        if (get) return favoritter();
        const plass = Number(b.plass);
        if (![1, 2, 3, 4].includes(plass)) throw o.feil('Velg plass 1 til 4');
        if (gyldigKanal(b.kanal)) data.radioFavoritter[plass] = b.kanal; else delete data.radioFavoritter[plass];
        lagre();
        return favoritter();
      }
      if (id === 'egne' && !del && get) return { kanaler: data.radioEgne };
      if (id === 'egne' && del && metode === 'DELETE') {
        data.radioEgne = data.radioEgne.filter((k) => k.id !== del);
        for (const [plass, k] of Object.entries(data.radioFavoritter)) if (k.id === del) delete data.radioFavoritter[plass];
        lagre();
        return { ok: true };
      }
      // Sangnavnet ligger inni lydstrømmen, og den får appen ikke lest mens den spilles.
      if (id === 'spilles-na') return { raw: null };
    }
    if (type === 'home') return { quickTracks: passerNaa().slice(0, 27), recentlyAdded: [], mostPlayed: [], random: [], playlists: oversikt(), warnings: [] } satisfies HomeResponse;
    if (type === 'search' && !id) {
      const ord = (url.searchParams.get('q') ?? '').toLowerCase().split(/\s+/).filter(Boolean);
      const treff = ord.length ? data.spor.filter((t) => ord.every((w) => `${t.title} ${t.artist} ${t.album ?? ''}`.toLowerCase().includes(w))) : [];
      return { tracks: flere(treff.map((t) => t.id)), albums: [], artists: [], remote: [], warnings: [] };
    }
    if (type === 'albums' && !id) return { albums: [], warnings: [] };
    if (type === 'browse') return id === 'albums' ? { albums: [] } : id === 'artists' ? { artists: [] } : { artists: 0, albums: 0, playlists: data.lister.length, genres: 0 };
    if (type === 'favorites') return { tracks: flere(data.favoritter), warnings: [] };
    if (type === 'star') {
      const sid = String(b.id);
      kjenn(b.track as Track);
      data.favoritter = data.favoritter.filter((x) => x !== sid);
      if (b.on && sett.has(sid)) data.favoritter.unshift(sid);
      lagre();
      return { ok: true };
    }
    if (type === 'playlists') {
      if (!id) {
        if (get) return { playlists: oversikt(), warnings: [] };
        return { playlist: vis(nyListe(String(b.name ?? ''), ider(b.trackIds))) };
      }
      if (id === 'containing') {
        const spurt = (url.searchParams.get('ids') ?? '').split(',');
        return { editable: data.lister.map((l) => l.id), containing: data.lister.filter((l) => l.spor.some((x) => spurt.includes(x))).map((l) => l.id) };
      }
      if (id === 'import') {
        const nye = (Array.isArray(b.items) ? b.items as RemoteItem[] : []).flatMap((x) => sporFraYt(x) ?? []);
        kjenn(...nye);
        return { playlist: vis(nyListe(String(b.name ?? ''), nye.map((t) => t.id))), added: nye.length, pending: 0 };
      }
      if (del === 'suggestions') return { tracks: [] };
      const l = finnListe(id);
      if (del === 'pending') {
        const t = sporFraYt(b as unknown as RemoteItem);
        if (!t) throw o.feil('Fant ikke sangen');
        kjenn(t);
        l.spor = [...new Set([...l.spor, t.id])];
        lagre();
        return { added: true };
      }
      if (del === 'tracks') {
        const bort = ider(b.remove);
        l.spor = [...new Set([...l.spor.filter((x) => !bort.includes(x)), ...ider(b.add).filter((x) => sett.has(x))])];
        lagre();
        return { ok: true };
      }
      if (del) throw o.feil(TRENGER_SERVER);
      if (metode === 'DELETE') { data.lister = data.lister.filter((x) => x !== l); lagre(); return { ok: true }; }
      if (!get) throw o.feil(TRENGER_SERVER);
      return vis(l);
    }
    if (type === 'plays' && !get) {
      const { trackId, ...t } = b;
      if (typeof trackId !== 'string') return { ok: true };
      const spilt = Number(b.playedMs) || 0;
      if (typeof b.artist === 'string') data.smak = laerSmak(data.smak, b.artist, spilt, Number(b.durationMs) || undefined);
      // Et hopp rett etter start er ikke en avspilling.
      if (spilt < 5000) { lagre(); return { ok: true }; }
      kjenn({ ...t, id: trackId } as unknown as Track);
      if (sett.has(trackId)) {
        data.historikk = [{ id: trackId, tid: new Date(naa()).toISOString() }, ...data.historikk].slice(0, MAKS_HISTORIKK);
        lagre();
      }
      return { ok: true };
    }
    if (type === 'history' && get) {
      const for_ = url.searchParams.get('before');
      return { items: data.historikk.filter((h) => !for_ || h.tid < for_).slice(0, 100).flatMap((h) => { const track = spor(h.id); return track ? [{ playedAt: h.tid, track }] : []; }) };
    }
    if (type === 'me' && id === 'recent-searches') {
      if (get) return data.sok;
      data.sok = { items: Array.isArray(b.items) ? b.items : [], queries: ider(b.queries), at: Number(b.at) || naa() };
      lagre();
      return { ok: true };
    }
    if (type === 'me' && !id && get) return user;
    if (type === 'lyrics') return { lyrics: null };
    if (type === 'podcasts' && !id && get) return { shows: [], latest: [], inProgress: [] };
    if (type === 'outputs' && !id) return { configured: false, outputs: [] };
    throw o.feil(TRENGER_SERVER);
  }
  return { user, kall, kjenn, spor, nylig, ranger: <T extends { artist: string }>(liste: T[]) => rangerRadio(liste, data.smak) };
}
