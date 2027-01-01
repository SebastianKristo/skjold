// Podkaster, nettradio og topplister rett til telefonen, når Musikk brukes uten server.
// Samme åpne kilder som serveren (podcasts.ts, nrk.ts, radio.ts og charts.ts): Apple Podcasts, NRK, utgivernes RSS,
// Radio Browser og YouTube Music. Ren logikk uten React Native (test/telefonKilder.test.ts).
import type { RadioKanal } from './radioTypes';
import type { PodcastEpisode, PodcastFeed, PodcastShow, RemoteItem } from './types';
import { hentYtListe, sokYtLister } from './ytSok.ts';

type Hent = typeof fetch;
export type Feed = Omit<PodcastFeed, 'subscribed' | 'progress'>;
const FRIST_MS = 12_000;
/** Lange podkaster har tusenvis av episoder. Telefonen trenger ikke alle. */
const MAKS_EPISODER = 400;
/** NRKs lydadresser går ut. Episodene får denne i stedet, og den ekte slås opp når du trykker. */
export const NRK_LYD = 'https://musikk.invalid/nrk/';

const TEGN: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', aring: 'å', Aring: 'Å', oslash: 'ø', Oslash: 'Ø', aelig: 'æ', AElig: 'Æ', hellip: '…', ndash: '–', mdash: '—', laquo: '«', raquo: '»' };
function dekod(s: string): string {
  return s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,6}));/gi, (alt, d?: string, x?: string, navn?: string) => {
    if (navn) return TEGN[navn] ?? alt;
    const n = d ? Number(d) : parseInt(x!, 16);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
  });
}
/** Teksten i det første feltet med navnet. Det som står i CDATA, er alt tekst. */
function felt(xml: string, navn: string): string | undefined {
  const m = new RegExp(`<${navn}(?:\\s[^>]*)?>([\\s\\S]*?)</${navn}>`).exec(xml)?.[1];
  const t = m?.split(/<!\[CDATA\[([\s\S]*?)\]\]>/).map((del, i) => (i % 2 ? del : dekod(del))).join('').trim();
  return t || undefined;
}
const attr = (xml: string, navn: string, a: string) => {
  const m = new RegExp(`<${navn}\\s[^>]*?\\b${a}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(xml);
  return m ? dekod(m[1] ?? m[2] ?? '').trim() || undefined : undefined;
};
const utenHtml = (s?: string) => s && dekod(s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n\n').replace(/<[^>]+>/g, '')).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
const sekunder = (v?: string) => {
  const deler = v?.split(':').map(Number) ?? [];
  return deler.length && deler.every(Number.isFinite) ? deler.reduce((s, n) => s * 60 + n, 0) || undefined : undefined;
};
const dato = (v?: string) => { const d = new Date(v ?? ''); return Number.isNaN(d.getTime()) ? undefined : d.toISOString(); };

export function lesFeed(xml: string, feedUrl: string): Feed {
  if (!/<channel[\s>]/.test(xml)) throw new Error('Ikke en podkast. Sjekk adressen.');
  const forst = xml.search(/<item[\s>]/);
  const hode = forst < 0 ? xml : xml.slice(0, forst);
  const bildefelt = /<image>[\s\S]*?<\/image>/.exec(hode)?.[0];
  const kanal = bildefelt ? hode.replace(bildefelt, '') : hode;
  const image = attr(kanal, 'itunes:image', 'href') ?? (bildefelt && felt(bildefelt, 'url'));
  const episodes: PodcastEpisode[] = [];
  for (let fra = forst; fra >= 0 && episodes.length < MAKS_EPISODER;) {
    const slutt = xml.indexOf('</item>', fra);
    if (slutt < 0) break;
    const e = xml.slice(fra, slutt);
    fra = xml.indexOf('<item', slutt);
    const audioUrl = attr(e, 'enclosure', 'url');
    if (!audioUrl || !/^https?:\/\//i.test(audioUrl)) continue;
    episodes.push({
      guid: felt(e, 'guid') ?? audioUrl, feedUrl, audioUrl,
      title: dekod(felt(e, 'title') ?? 'Uten tittel'),
      description: utenHtml(felt(e, 'content:encoded') ?? felt(e, 'description') ?? felt(e, 'itunes:summary')),
      publishedAt: dato(felt(e, 'pubDate')),
      durationSec: sekunder(felt(e, 'itunes:duration')),
      image: attr(e, 'itunes:image', 'href') ?? image,
      season: Number(felt(e, 'itunes:season')) || undefined,
      episode: Number(felt(e, 'itunes:episode')) || undefined,
    });
  }
  episodes.sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));
  return {
    feedUrl, image, episodes,
    title: dekod(felt(kanal, 'title') ?? 'Podkast'),
    author: felt(kanal, 'itunes:author'),
    description: utenHtml(felt(kanal, 'description') ?? felt(kanal, 'itunes:summary')),
    categories: [...new Set([...kanal.matchAll(/<itunes:category\s[^>]*?text\s*=\s*["']([^"']+)/g)].map((m) => dekod(m[1]!)))],
  };
}

type Bilde = { url?: string; uri?: string; width?: number; pixelWidth?: number };
function bilde(liste?: unknown): string | undefined {
  const b = (Array.isArray(liste) ? liste as Bilde[] : []).map((x) => ({ u: x?.url ?? x?.uri, w: x?.width ?? x?.pixelWidth ?? 0 })).filter((x) => x.u?.startsWith('https:'));
  return (b.find((x) => x.w >= 600) ?? b.at(-1))?.u;
}

type ApplePodkast = { collectionId?: number; collectionName?: string; artistName?: string; feedUrl?: string; artworkUrl600?: string; artworkUrl100?: string; primaryGenreName?: string };
const fraApple = (r?: ApplePodkast): PodcastShow[] => (r?.feedUrl ? [{
  feedUrl: r.feedUrl, title: r.collectionName ?? 'Podkast', author: r.artistName, image: r.artworkUrl600 ?? r.artworkUrl100, categories: r.primaryGenreName ? [r.primaryGenreName] : [],
}] : []);

export function fraRadioBrowser(s: Record<string, unknown>): RadioKanal {
  const t = (v: unknown) => (v ? String(v) : undefined);
  return {
    id: `rb:${s.stationuuid}`, navn: String(s.name ?? 'Radio').trim(), url: String(s.url_resolved || s.url || ''), bilde: t(s.favicon),
    sjangre: String(s.tags ?? '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 6),
    land: t(s.country), landkode: t(s.countrycode), kodek: t(s.codec), bitrate: Number(s.bitrate) || undefined, hjemmeside: t(s.homepage), hls: Number(s.hls) === 1 || undefined,
  };
}

// Samme lister som serveren. Oversikten på Hjem viser de tre første, så YouTube ikke får mange kall på en gang.
const LISTER = [
  { id: 'norge', name: 'Topp 100 Norge', sok: 'Top 100 Songs Norway', color: '#FF6B5A' },
  { id: 'verden', name: 'Topp 100 Verden', sok: 'Top 100 Songs Global', color: '#FFC247' },
  { id: 'trender-norge', name: 'Trender i Norge', sok: 'Trending 20 Norway', color: '#E8457C' },
  { id: 'sverige', name: 'Topp 100 Sverige', sok: 'Top 100 Songs Sweden', color: '#2B8FBF' },
  { id: 'usa', name: 'Topp 100 USA', sok: 'Top 100 Songs United States', color: '#9B5CF6' },
  { id: 'uk', name: 'Topp 100 Storbritannia', sok: 'Top 100 Songs United Kingdom', color: '#2E9E6E' },
];
export type Toppliste = { id: string; name: string; color: string; fetchedAt: string; items: (RemoteItem & { rank: number })[] };

export function telefonKilder(hent: Hent = fetch, naa: () => number = Date.now) {
  const lager = new Map<string, { til: number; svar: Promise<unknown> }>();
  /** Like spørsmål deler svar. Feiler det, prøves det på nytt neste gang. */
  function husk<T>(nokkel: string, min: number, jobb: () => Promise<T>): Promise<T> {
    const har = lager.get(nokkel);
    if (har && har.til > naa()) return har.svar as Promise<T>;
    const svar = jobb();
    lager.set(nokkel, { til: naa() + min * 60_000, svar });
    svar.catch(() => { if (lager.get(nokkel)?.svar === svar) lager.delete(nokkel); });
    if (lager.size > 60) lager.delete(lager.keys().next().value!);
    return svar;
  }
  async function les<T>(url: string, hvem: string, som: (r: Response) => Promise<T>, frist = FRIST_MS): Promise<T> {
    const stopp = new AbortController();
    const vakt = setTimeout(() => stopp.abort(), frist);
    try {
      const r = await hent(url, { signal: stopp.signal, credentials: 'omit', headers: { 'User-Agent': 'Skjold Musikk' } });
      if (!r.ok) throw new Error(`${hvem} svarte ${r.status}`);
      return await som(r);
    } catch (e) {
      throw /svarte \d/.test((e as Error).message) ? e : new Error(`Fikk ikke kontakt med ${hvem}`);
    } finally { clearTimeout(vakt); }
  }
  const json = <T>(url: string, hvem: string, frist?: number) => les(url, hvem, (r) => r.json() as Promise<T>, frist);

  // ---------- NRK ----------
  const nrk = <T>(sti: string) => json<T>(`https://psapi.nrk.no${sti}`, 'NRK');
  type NrkSerie = { seriesId?: string; type?: string; title?: string; description?: string; images_1_1?: unknown; squareImage?: unknown; images?: unknown; image?: unknown };
  async function sokNrk(q: string): Promise<PodcastShow[]> {
    const svar = await nrk<{ results?: { series?: unknown } }>(`/radio/search/search?q=${encodeURIComponent(q)}&take=12`);
    const ut = new Map<string, PodcastShow>();
    const samle = (v: unknown) => {
      if (Array.isArray(v)) return v.forEach(samle);
      if (!v || typeof v !== 'object') return;
      const s = v as NrkSerie;
      if (typeof s.seriesId !== 'string' || typeof s.title !== 'string') return Object.values(v).forEach(samle);
      if ((s.type !== 'podcast' && s.type !== 'series') || !/^[\w-]+$/.test(s.seriesId)) return;
      const feedUrl = `nrk:${s.type}:${s.seriesId}`;
      ut.set(feedUrl, { feedUrl, title: s.title, author: 'NRK', description: s.description, image: bilde(s.images_1_1) ?? bilde(s.squareImage) ?? bilde(s.images) ?? bilde(s.image), categories: ['NRK Radio'] });
    };
    samle(svar.results?.series);
    return [...ut.values()];
  }
  async function nrkFeed(feedUrl: string): Promise<Feed> {
    const [, type, id] = /^nrk:(podcast|series):([\w-]+)$/.exec(feedUrl) ?? [];
    if (!type || !id) throw new Error('Ugyldig NRK-adresse');
    type Om = { titles?: { title?: string; subtitle?: string }; squareImage?: unknown; image?: unknown };
    type Ep = Om & { episodeId?: string; durationInSeconds?: number; date?: string; availability?: { status?: string } };
    type Eps = { _embedded?: { episodes?: Ep[] | Eps } };
    const [om, eps] = await Promise.all([
      nrk<Om & { series?: Om }>(`/radio/catalog/${type}/${id}`).catch(() => null),
      nrk<Eps>(`/radio/catalog/${type}/${id}/episodes?pageSize=50&sort=desc`),
    ]);
    const s: Om = om?.series ?? om ?? {};
    const inni = eps._embedded?.episodes;
    const liste = Array.isArray(inni) ? inni : inni?._embedded?.episodes;
    const image = bilde(s.squareImage) ?? bilde(s.image);
    return {
      feedUrl, title: s.titles?.title ?? id, author: 'NRK', description: s.titles?.subtitle, image, categories: ['NRK Radio'],
      episodes: (Array.isArray(liste) ? liste : []).filter((e) => e.episodeId && (e.availability?.status ?? 'available') === 'available').map((e) => ({
        guid: `nrk-${e.episodeId}`, feedUrl, title: e.titles?.title ?? 'Episode', description: e.titles?.subtitle, publishedAt: dato(e.date),
        durationSec: e.durationInSeconds, audioUrl: `${NRK_LYD}${type}/${e.episodeId}`, image: bilde(e.squareImage) ?? bilde(e.image) ?? image,
      })),
    };
  }
  /** Den ekte adressen til en NRK-episode. */
  async function nrkLyd(url: string): Promise<string> {
    const [type, id] = url.slice(NRK_LYD.length).split('/');
    if (!/^[\w-]+$/.test(id ?? '')) throw new Error('Ugyldig episode');
    for (const slag of type === 'podcast' ? ['podcast', 'program'] : ['program', 'podcast']) {
      const m = await nrk<{ playable?: { assets?: { url?: string }[] } }>(`/playback/manifest/${slag}/${id}`).catch(() => null);
      const lyd = m?.playable?.assets?.[0]?.url;
      if (lyd?.startsWith('https:')) return lyd;
    }
    throw new Error('NRK har ikke lyd for denne episoden');
  }

  // ---------- podkaster ----------
  const feed = (url: string, fersk = false): Promise<Feed> => {
    if (fersk) lager.delete(`feed:${url}`);
    return husk(`feed:${url}`, 30, () => (url.startsWith('nrk:') ? nrkFeed(url) : les(url, 'podkasten', async (r) => lesFeed(await r.text(), url), 20_000)));
  };
  const navn = (t: string) => t.toLowerCase().replace(/[^a-z0-9æøå]+/g, ' ').trim();
  async function sokPodkast(q: string): Promise<PodcastShow[]> {
    if (/^https?:\/\//i.test(q)) { const { episodes: _, ...show } = await feed(q); return [show]; }
    const [nrkTreff, apple] = await Promise.allSettled([
      sokNrk(q),
      json<{ results?: ApplePodkast[] }>(`https://itunes.apple.com/search?media=podcast&entity=podcast&term=${encodeURIComponent(q)}&country=NO&limit=25`, 'Apple Podcasts').then((r) => (r.results ?? []).flatMap(fraApple)),
    ]);
    if (nrkTreff.status === 'rejected' && apple.status === 'rejected') throw apple.reason;
    const egne = nrkTreff.status === 'fulfilled' ? nrkTreff.value : [];
    // NRK-podkaster hos Apple oppdateres ikke lenger. Vis NRKs egen i stedet.
    return [...egne, ...(apple.status === 'fulfilled' ? apple.value : []).filter((s) => !egne.some((n) => navn(n.title) === navn(s.title)))];
  }
  const topp = (land: string) => husk(`topp:${land}`, 360, async (): Promise<PodcastShow[]> => {
    const cc = /^[a-z]{2}$/.test(land) ? land : 'no';
    const l = await json<{ feed?: { results?: { id: string }[] } }>(`https://rss.marketingtools.apple.com/api/v2/${cc}/podcasts/top/30/podcasts.json`, 'Apple Podcasts');
    const ider = (l.feed?.results ?? []).map((r) => r.id).filter((x) => /^\d+$/.test(x));
    if (!ider.length) return [];
    const r = await json<{ results?: ApplePodkast[] }>(`https://itunes.apple.com/lookup?id=${ider.join(',')}&country=${cc.toUpperCase()}&entity=podcast`, 'Apple Podcasts');
    const etter = new Map((r.results ?? []).map((x) => [String(x.collectionId), x]));
    return ider.flatMap((id) => fraApple(etter.get(id)));
  });

  // ---------- nettradio ----------
  const RESERVE = 'https://de1.api.radio-browser.info';
  const tjener = () => husk('radio:tjener', 60, async () => {
    const l = await json<{ name?: string }[]>('https://all.api.radio-browser.info/json/servers', 'Radio Browser', 5000).catch(() => []);
    const ok = [...new Set(l.map((x) => x.name).filter((n): n is string => /^[a-z0-9.-]+\.radio-browser\.info$/.test(n ?? '')))];
    return ok.length ? `https://${ok[Math.floor(Math.random() * ok.length)]}` : RESERVE;
  });
  const radio = <T>(sti: string, min = 10) => husk(`radio:${sti}`, min, async () => {
    const base = await tjener();
    try { return await json<T>(base + sti, 'Radio Browser'); } catch (e) {
      if (base === RESERVE) throw e;
      lager.delete('radio:tjener');
      return json<T>(RESERVE + sti, 'Radio Browser');
    }
  });
  async function sokRadio(o: { q?: string | null; sjanger?: string | null; land?: string | null; antall?: number }): Promise<RadioKanal[]> {
    const p = ['hidebroken=true', 'order=clickcount', 'reverse=true', `limit=${o.antall ?? 40}`];
    if (o.q) p.push(`name=${encodeURIComponent(o.q)}`);
    if (o.sjanger) p.push(`tag=${encodeURIComponent(o.sjanger.toLowerCase())}`);
    if (o.land) p.push(`countrycode=${encodeURIComponent(o.land.toUpperCase())}`);
    const sett = new Set<string>();
    return (await radio<Record<string, unknown>[]>(`/json/stations/search?${p.join('&')}`)).map(fraRadioBrowser).filter((k) => {
      const n = `${k.navn.toLowerCase()}|${k.url.replace(/^https?:/, '')}`;
      return /^https?:/.test(k.url) && !sett.has(n) && sett.add(n);
    });
  }
  /** Adressen i en .pls- eller .m3u-liste. Andre adresser brukes som de er. */
  async function strom(url: string): Promise<string> {
    if (!/\.(pls|m3u)(\?|$)/i.test(url)) return url;
    const inni = /^(?:File\d+=)?(https?:\/\/\S+)/im.exec(await les(url, 'kanalen', (r) => r.text()))?.[1];
    if (!inni) throw new Error('Fant ingen kanal i spillelisten');
    return inni;
  }

  // ---------- topplister ----------
  const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  function toppliste(id: string): Promise<Toppliste> {
    const l = LISTER.find((x) => x.id === id);
    if (!l) return Promise.reject(new Error('Ukjent toppliste'));
    return husk(`liste:${id}`, 360, async () => {
      const treff = await sokYtLister(l.sok, hent);
      // Den offisielle lista heter nøyaktig det vi søker etter. En tilfeldig liste med lignende navn er ikke en toppliste.
      const valgt = treff.find((x) => flat(x.title) === flat(l.sok) && /youtube music/i.test(x.author)) ?? treff.find((x) => flat(x.title) === flat(l.sok));
      if (!valgt) throw new Error(`Fant ikke «${l.name}» på YouTube Music`);
      const items = (await hentYtListe(valgt.id, hent)).items.slice(0, 100).map((x, i) => ({ ...x, rank: i + 1 }));
      if (!items.length) throw new Error(`«${l.name}» er tom akkurat nå`);
      return { id, name: l.name, color: l.color, fetchedAt: new Date(naa()).toISOString(), items };
    });
  }
  const topplister = async () => (await Promise.allSettled(LISTER.slice(0, 3).map((l) => toppliste(l.id)))).flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));

  return { feed, sokPodkast, topp, nrkLyd, sokRadio, strom, toppliste, topplister, ytListe: (id: string) => husk(`yt:${id}`, 30, () => hentYtListe(id, hent)) };
}
export type TelefonKilder = ReturnType<typeof telefonKilder>;
