import { createHash } from 'node:crypto';

// Deling: en offentlig side (/s/…) med omslag, tittel og knapper for å åpne sangen i Spotify,
// Apple Music og YouTube Music — så mottakeren kan høre den uansett hvilken app de har.
// Bare det som faktisk er delt fra appen får en side.

export interface ShareItem { kind: 'track' | 'album' | 'playlist' | 'artist' | 'episode'; title: string; artist?: string; coverId?: string | null; image?: string | null }

/** Delte elementer lagres med en kort, tilfeldig id (lenken /s/<id> blir kort og kan ikke gjettes). */
export class Shares {
  constructor(private db: { getSetting(k: string): string | undefined; setSetting(k: string, v: string): void }) {}

  create(item: ShareItem): string {
    const key = JSON.stringify({ k: item.kind, t: item.title.slice(0, 200), a: item.artist?.slice(0, 200), c: item.coverId ?? undefined, i: item.image ?? undefined });
    const id = createHash('sha256').update(key).digest('base64url').replace(/[-_]/g, '').slice(0, 12);
    this.db.setSetting(`share:${id}`, key);
    return id;
  }

  read(id: string): ShareItem | null {
    if (!/^[A-Za-z0-9]{6,20}$/.test(id)) return null;
    const v = this.db.getSetting(`share:${id}`);
    if (!v) return null;
    try {
      const o = JSON.parse(v) as { k: ShareItem['kind']; t: string; a?: string; c?: string; i?: string };
      return { kind: o.k, title: o.t, artist: o.a, coverId: o.c ?? null, image: o.i ?? null };
    } catch {
      return null;
    }
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const KIND: Record<ShareItem['kind'], string> = { track: 'Sang', album: 'Album', playlist: 'Spilleliste', artist: 'Artist', episode: 'Podkastepisode' };

export function sharePage(item: ShareItem, coverUrl: string | null, appName: string): string {
  const q = encodeURIComponent([item.title, item.kind === 'playlist' ? '' : item.artist].filter(Boolean).join(' '));
  const links = item.kind === 'episode'
    ? [['Spotify', `https://open.spotify.com/search/${q}/episodes`], ['Apple Podcasts', `https://podcasts.apple.com/search?term=${q}`], ['YouTube', `https://www.youtube.com/results?search_query=${q}`]]
    : [['Spotify', `https://open.spotify.com/search/${q}`], ['Apple Music', `https://music.apple.com/search?term=${q}`], ['YouTube Music', `https://music.youtube.com/search?q=${q}`]];
  const title = `${item.title}${item.artist ? ` – ${item.artist}` : ''}`;
  return `<!DOCTYPE html><html lang="nb"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta property="og:title" content="${esc(item.title)}"><meta property="og:description" content="${esc([KIND[item.kind], item.artist].filter(Boolean).join(' · '))} · delt fra ${esc(appName)}">
${coverUrl ? `<meta property="og:image" content="${esc(coverUrl)}"><meta name="twitter:card" content="summary_large_image">` : ''}
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0E0B14;color:#F2F0F5;font:16px/1.4 -apple-system,system-ui,sans-serif;padding:24px}
.c{width:100%;max-width:380px;text-align:center}.bg{position:fixed;inset:0;background:${coverUrl ? `url("${esc(coverUrl)}") center/cover` : '#1c1726'};filter:blur(60px) brightness(.45);transform:scale(1.3);z-index:-1}
img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:14px;box-shadow:0 20px 50px rgba(0,0,0,.5)}.k{margin-top:22px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;opacity:.65}
h1{margin:6px 0 2px;font-size:26px;letter-spacing:-.02em}.a{opacity:.75;font-size:17px}.l{display:grid;gap:10px;margin-top:26px}
.l a{display:block;padding:14px;border-radius:999px;background:rgba(255,255,255,.12);color:#fff;text-decoration:none;font-weight:600;backdrop-filter:blur(20px)}.l a:first-child{background:#fff;color:#111}
.f{margin-top:28px;font-size:13px;opacity:.5}</style></head><body><div class="bg"></div><div class="c">
${coverUrl ? `<img src="${esc(coverUrl)}" alt="">` : ''}
<div class="k">${esc(KIND[item.kind])}</div><h1>${esc(item.title)}</h1>${item.artist ? `<div class="a">${esc(item.artist)}</div>` : ''}
<div class="l">${links.map(([n, u]) => `<a href="${esc(u)}" rel="noopener">Åpne i ${esc(n)}</a>`).join('')}</div>
<div class="f">Delt fra ${esc(appName)}</div></div></body></html>`;
}
