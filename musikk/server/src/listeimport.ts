import { HttpError, splitId, type MediaSource } from './types.js';

type Song = { title: string; artist: string };
type List = { name: string; songs: Song[] };
export function parseList(link: string) {
  let u: URL;
  try { u = new URL(link); } catch { throw new HttpError(400, 'Lim inn en spillelistelenke'); }
  if (u.protocol === 'https:' && !u.username && !u.password && !u.port) {
    const id = u.pathname.match(/^\/(?:intl-[a-z]+\/)?playlist\/([a-zA-Z0-9]{22})\/?$/)?.[1];
    if (id && u.hostname === 'open.spotify.com') return { service: 'spotify', id };
    const list = u.searchParams.get('list');
    if (list && /^[\w-]{10,100}$/.test(list) && ['youtube.com','www.youtube.com','music.youtube.com','m.youtube.com','youtu.be'].includes(u.hostname))
      return { service: 'youtube', id: list };
  }
  throw new HttpError(400, 'Bruk en spillelistelenke fra Spotify eller YouTube');
}

export async function readList(ref: ReturnType<typeof parseList>, uid: number, request = fetch, env = process.env): Promise<List> {
  const songs: Song[] = [];
  const json = async (url: string, options: RequestInit) => {
    const r = await request(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new HttpError(502, r.status === 429 ? 'For mange forsøk. Vent litt.' : 'Kontroller tilgangen til spillelisten og serverens API-oppsett.');
    return r.json();
  };
  if (ref.service === 'spotify') {
    const client_id = env.SPOTIFY_CLIENT_ID;
    const refresh_token = env['SPOTIFY_REFRESH_' + uid];
    if (!refresh_token || !client_id) throw new HttpError(400, 'Spotify er ikke konfigurert for brukeren på serveren.');
    const headers: Record<string,string> = {};
    if (env.SPOTIFY_CLIENT_SECRET) headers.Authorization = 'Basic ' + Buffer.from(client_id + ':' + env.SPOTIFY_CLIENT_SECRET).toString('base64');
    const token = await json('https://accounts.spotify.com/api/token', { method:'POST', headers,
      body: new URLSearchParams({ grant_type:'refresh_token', refresh_token, client_id }) });
    const get = (path: string) => json('https://api.spotify.com/v1/' + path, { headers: { Authorization:'Bearer ' + token.access_token } });
    const base = 'playlists/' + ref.id;
    const me = await get('me');
    const p = await get(base + '?fields=name,owner(id)');
    if (!me.id || p.owner?.id !== me.id) throw new HttpError(403,'Velg en Spotify-liste du eier selv.');
    for (let offset = 0; offset < 2000;) {
      const page = await get(base + '/items?limit=50&offset=' + offset);
      for (const row of page.items) {
        const t = row?.item ?? row?.track;
        songs.push({ title: t?.name || 'Utilgjengelig spor', artist: t?.artists?.[0]?.name || '' });
      }
      if (!page.next) return { name: p.name, songs };
      if (!page.items.length) break;
      offset += page.items.length;
    }
  } else {
    const key = env.YOUTUBE_DATA_API_KEY;
    if (!key) throw new HttpError(400, 'YouTube Data API er ikke konfigurert på serveren.');
    const get = (path: string) => json('https://www.googleapis.com/youtube/v3/' + path, { headers: { 'X-Goog-Api-Key': key } });
    const p = await get('playlists?part=snippet&id=' + ref.id);
    if (!p.items?.length) throw new HttpError(404,'Fant ingen tilgjengelig liste.');
    let cursor = '';
    for (let i = 0; i < 40; i++) {
      const page = await get('playlistItems?part=snippet&maxResults=50&playlistId=' + ref.id + '&pageToken=' + encodeURIComponent(cursor));
      for (const { snippet: s } of page.items) {
        const title = (s.title || '').replace(/\s*[(\[]official (music )?(video|audio)[)\]]$/i,'').trim();
        const pair = title.match(/^(.+?)\s+[-–—]\s+(.+)$/);
        songs.push({ title: pair?.[2] || title, artist: pair?.[1] || (s.videoOwnerChannelTitle || '').replace(/ - Topic$/i,'') });
      }
      if (!page.nextPageToken) return { name: p.items[0].snippet.title, songs };
      cursor = page.nextPageToken;
    }
  }
  throw new HttpError(400, 'Listen er for stor eller ufullstendig. Maks 2000 spor.');
}

const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export async function reconcile(list: List, src: MediaSource, previous: string | undefined, save: (id: string) => void, progress: (count:number)=>void) {
  const known = new Set(previous ? (await src.playlist(splitId(previous).id)).tracks.map(t => t.id) : []);
  const ids: string[] = [];
  const missing: string[] = [];
  for (let i = 0; i < list.songs.length; i += 4) {
    const matches = await Promise.all(list.songs.slice(i,i+4).map(async s => {
      if (!norm(s.artist) || !norm(s.title)) return;
      const { tracks } = await src.search(s.title, 50);
      const hits = tracks.filter(t => norm(t.title) === norm(s.title) && norm(t.artist) === norm(s.artist));
      if (hits.length === 1) return hits[0].id;
    }));
    matches.forEach((id,j) => {
      const s = list.songs[i+j];
      if (!id) missing.push(s.artist + ' – ' + s.title);
      else if (!known.has(id)) { ids.push(splitId(id).id); known.add(id); }
    });
    progress(i + matches.length);
  }
  if (ids.length) {
    const full = previous ?? (await src.createPlaylist!(list.name, ids.slice(0,1))).id;
    if (!previous) save(full);
    for (let i = previous ? 0 : 1; i < ids.length; i += 25) await src.addToPlaylist!(splitId(full).id,ids.slice(i,i+25));
  }
  return { added: ids.length, missing, name: list.name, source: src.config.name };
}
