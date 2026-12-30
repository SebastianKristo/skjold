// Send bare gjenkjente ID-er videre. Delingsparametere og sporingsdata blir igjen.
export function ytLenke(tekst: string) {
  let url: URL;
  try { url = new URL(tekst.trim()); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  const kort = url.hostname === 'youtu.be';
  if (!kort && !['music.youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtube.com'].includes(url.hostname)) return null;
  const v = kort ? url.pathname.slice(1) : url.pathname === '/watch' ? url.searchParams.get('v') : null;
  const liste = url.searchParams.get('list');
  if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) {
    return { side: 'watch?v=' + v, spiller: v + '?playsinline=1' };
  }
  if (!kort && url.pathname === '/playlist' && liste && /^[a-zA-Z0-9_-]{2,150}$/.test(liste)) {
    return { side: 'playlist?list=' + liste, spiller: 'videoseries?list=' + liste + '&playsinline=1' };
  }
  return null;
}

export function ytMal(tekst: string) {
  const q = tekst.trim();
  const lenke = ytLenke(q);
  if (!lenke && /^(?:[a-z][a-z0-9+.-]*:|www\.)/i.test(q)) return null;
  return 'https://music.youtube.com/' + (lenke?.side ?? (q ? 'search?q=' + encodeURIComponent(q) : ''));
}

type Treff = { title: string; artist: string; thumbnail?: string; durationMs?: number | null; url: string };
export type YtValg = Omit<Treff, 'url'> & NonNullable<ReturnType<typeof ytLenke>>;

// Det samme sporet kan komme både i søket og i artistens katalog.
export function ytTreff(svar?: {
  remote: (Treff & { kind: string })[];
  artist?: { songs: Treff[] } | null;
  playlists?: { title: string; owner: string; thumbnail?: string; url: string }[];
}) {
  const sanger: YtValg[] = [], album: YtValg[] = [], lister: YtValg[] = [];
  const sett = new Set<string>();
  function leggTil(t: Treff, gruppe: YtValg[]) {
    const lenke = ytLenke(t.url);
    if (!lenke || lenke.side.startsWith('playlist?') !== (gruppe !== sanger) || sett.has(lenke.side)) return;
    sett.add(lenke.side);
    gruppe.push({ ...lenke, title: t.title, artist: t.artist, thumbnail: t.thumbnail, durationMs: t.durationMs });
  }
  for (const t of svar?.remote ?? []) if (t.kind === 'song') leggTil(t, sanger);
  for (const t of svar?.artist?.songs ?? []) leggTil(t, sanger);
  for (const t of svar?.remote ?? []) if (t.kind === 'album') leggTil(t, album);
  for (const p of svar?.playlists ?? []) leggTil({ ...p, artist: p.owner }, lister);
  return { sanger, album, lister };
}
