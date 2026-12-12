import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Db } from './db.js';
import { HttpError } from './types.js';
import type { Runner } from './youtube.js';

// Video til podkaster: mange legger ut episodene som video også (Joe Rogan på YouTube,
// Sportsklubben på VGTV). Vi finner videoen til en episode (lenke i beskrivelsen, ellers søk
// på YouTube), og serveren sender den videre — HLS-spillelister skrives om så også segmentene
// går via serveren (YouTube-adressene er låst til serverens IP).

export interface PodVideo {
  url: string;
  title: string;
  channel?: string | null;
  source: 'youtube' | 'vgtv' | 'annet';
  durationSec?: number | null;
  thumbnail?: string | null;
  manual?: boolean;
}

export interface EpisodeRef { guid: string; show: string; title: string; durationSec?: number; hint?: string }

interface Resolved { url: string; hls: boolean; headers: Record<string, string>; expiresAt: number }

const VIDEO_LINK = /https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/watch\?v=[\w-]{11}|youtu\.be\/[\w-]{11}|youtube\.com\/live\/[\w-]{11}|vgtv\.no\/video\/\d+[^\s"'<>]*|tv\.vg\.no\/video\/\d+[^\s"'<>]*|vg\.no\/video\/\d+[^\s"'<>]*)/i;

export const sourceOf = (url: string): PodVideo['source'] => (/youtu/i.test(url) ? 'youtube' : /vgtv|vg\.no/i.test(url) ? 'vgtv' : 'annet');

/** Første videolenke i en tekst (episodebeskrivelse). */
export function videoLinkIn(text?: string | null): string | null {
  const m = text?.match(VIDEO_LINK);
  return m ? m[0].replace(/&amp;/g, '&') : null;
}

const words = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9æøå#]+/g, ' ').split(' ').filter((w) => w.length > 2 || /^#?\d+$/.test(w));
const numbers = (s: string) => [...s.matchAll(/(?:#|ep\.?\s*|episode\s*)(\d{1,5})\b/gi)].map((m) => m[1]);

/** Hvor godt en YouTube-video passer til episoden (0 = ikke, ≥ 0,6 = treff). */
export function matchScore(ep: { show: string; title: string; durationSec?: number }, v: { title: string; channel?: string | null; durationSec?: number | null }): number {
  const et = new Set(words(ep.title));
  const vt = new Set(words(`${v.title} ${v.channel ?? ''}`));
  if (!et.size) return 0;
  let score = [...et].filter((w) => vt.has(w)).length / et.size;
  const st = words(ep.show);
  if (st.length && st.filter((w) => vt.has(w)).length / st.length >= 0.5) score += 0.2;
  const en = numbers(ep.title);
  const vn = numbers(v.title);
  if (en.length && vn.length) score += en.some((n) => vn.includes(n)) ? 0.5 : -1;
  if (ep.durationSec && v.durationSec) {
    const d = Math.abs(ep.durationSec - v.durationSec) / ep.durationSec;
    if (d < 0.12) score += 0.3;
    else if (d > 0.5) score -= 0.6;
  }
  return score;
}

export class PodcastVideo {
  private found = new Map<string, PodVideo | null>();
  private resolved = new Map<string, Resolved>();
  private key = randomBytes(32);

  constructor(private db: Db, private run: Runner, private cookies: () => string | null = () => null) {}

  private stored(guid: string): PodVideo | null | undefined {
    const v = this.db.getSetting(`podvideo:${guid}`);
    if (v === undefined) return undefined;
    if (v === 'none') return null;
    try { return JSON.parse(v) as PodVideo; } catch { return undefined; }
  }

  /** Lim inn en egen videolenke for en episode (YouTube, VGTV …), eller null for å finne den selv igjen. */
  setManual(guid: string, url: string | null) {
    this.found.delete(guid);
    if (!url) { this.db.sql.prepare('DELETE FROM settings WHERE key = ?').run(`podvideo:${guid}`); return null; }
    if (!/^https?:\/\//.test(url)) throw new HttpError(400, 'Lim inn en hel nettadresse til videoen');
    const v: PodVideo = { url, title: 'Video', source: sourceOf(url), manual: true };
    this.db.setSetting(`podvideo:${guid}`, JSON.stringify(v));
    return v;
  }

  async find(ep: EpisodeRef): Promise<PodVideo | null> {
    const saved = this.stored(ep.guid);
    if (saved !== undefined) return saved;
    if (this.found.has(ep.guid)) return this.found.get(ep.guid) ?? null;
    let v: PodVideo | null = null;
    const link = videoLinkIn(ep.hint);
    if (link) v = { url: link, title: ep.title, source: sourceOf(link) };
    else v = await this.search(ep).catch(() => null);
    this.found.set(ep.guid, v);
    // Treff huskes (også etter omstart); «ingen video» prøves igjen senere, kanskje den kommer.
    if (v) this.db.setSetting(`podvideo:${ep.guid}`, JSON.stringify(v));
    return v;
  }

  private async search(ep: EpisodeRef): Promise<PodVideo | null> {
    const q = `${ep.show} ${ep.title}`.replace(/\s+/g, ' ').slice(0, 140);
    const out = await this.run(['--flat-playlist', '--dump-single-json', '--no-warnings', `ytsearch8:${q}`]);
    const data = JSON.parse(out) as { entries?: { id: string; title?: string; channel?: string; uploader?: string; duration?: number; thumbnails?: { url: string }[] }[] };
    let best: { v: PodVideo; score: number } | null = null;
    for (const e of data.entries ?? []) {
      if (!e?.id || !e.title) continue;
      const v: PodVideo = { url: `https://www.youtube.com/watch?v=${e.id}`, title: e.title, channel: e.channel ?? e.uploader ?? null, source: 'youtube', durationSec: e.duration ?? null, thumbnail: e.thumbnails?.at(-1)?.url ?? null };
      const score = matchScore(ep, v);
      if (!best || score > best.score) best = { v, score };
    }
    return best && best.score >= 0.6 ? best.v : null;
  }

  /** Strømadressen (HLS med lyd og bilde i én, ellers en mp4 med begge) for en videoside. */
  /** Headere yt-dlp sier strømmen må hentes med (User-Agent osv.), per vertsnavn — brukes også for segmentene. */
  private hostHeaders = new Map<string, Record<string, string>>();
  headersFor(url: string): Record<string, string> {
    try {
      const host = new URL(url).hostname;
      for (const [h, v] of this.hostHeaders) if (host === h || host.endsWith(`.${h.split('.').slice(-2).join('.')}`)) return v;
    } catch { /* ugyldig */ }
    return {};
  }

  async resolve(pageUrl: string, preferMp4 = false): Promise<Resolved> {
    const key = preferMp4 ? `mp4|${pageUrl}` : pageUrl;
    const hit = this.resolved.get(key);
    if (hit && hit.expiresAt > Date.now() + 5 * 60_000) return hit;
    const cookies = this.cookies();
    let out: string;
    try {
      out = await this.run([
        '--no-playlist', '--no-warnings', '--no-progress', '--js-runtimes', 'node',
        '-f', preferMp4
          ? 'best[ext=mp4][vcodec!=none][acodec!=none]/best[vcodec!=none][acodec!=none][protocol^=http]/best'
          : 'best[protocol^=m3u8][height<=1080][vcodec!=none][acodec!=none]/best[ext=mp4][vcodec!=none][acodec!=none]/best[vcodec!=none][acodec!=none]',
        '-O', '%(url)s', '-O', '%(protocol)s', '-O', '%(http_headers)j',
        ...(cookies ? ['--cookies', cookies] : []),
        // «--» først: adressen kan aldri leses som et valg til yt-dlp.
        '--', pageUrl,
      ]);
    } catch (err) {
      throw new HttpError(502, `Fant ikke videoen: ${(err as Error).message}`);
    }
    const [url, protocol, headers] = out.trim().split('\n');
    if (!url?.startsWith('http')) throw new HttpError(502, 'Videotjenesten ga ingen strøm');
    let h: Record<string, string> = {};
    try { h = JSON.parse(headers ?? '{}'); } catch { /* ingen */ }
    const exp = Number(new URL(url).searchParams.get('expire')) * 1000;
    const r: Resolved = { url, hls: /m3u8/.test(protocol ?? '') || /\.m3u8/.test(url), headers: h, expiresAt: exp > Date.now() ? exp : Date.now() + 3 * 3600_000 };
    try {
      const host = new URL(url).hostname;
      const keep = Object.fromEntries(Object.entries(h).filter(([k]) => /^(user-agent|referer|origin|cookie)$/i.test(k)));
      this.hostHeaders.set(host, keep);
    } catch { /* ingen */ }
    this.resolved.set(key, r);
    return r;
  }

  sign(url: string) {
    return createHmac('sha256', this.key).update(url).digest('base64url').slice(0, 32);
  }

  /** Proxy-adresse for en upstream-adresse (signert, så segmentene ikke trenger innlogging). */
  proxyPath(url: string) {
    return `/api/video/p/${this.sign(url)}?u=${Buffer.from(url).toString('base64url')}`;
  }

  verify(sig: string, encoded: string): string {
    const url = Buffer.from(encoded, 'base64url').toString();
    const want = Buffer.from(this.sign(url));
    const got = Buffer.from(String(sig ?? ''));
    if (!/^https?:\/\//.test(url) || got.length !== want.length || !timingSafeEqual(got, want)) throw new HttpError(403, 'Ugyldig videoadresse');
    return url;
  }

  /** Skriver om en HLS-spilleliste så alle adresser (segmenter, undermanifester, nøkler) går via serveren. */
  rewrite(text: string, base: string) {
    const abs = (u: string) => new URL(u, base).toString();
    return text
      .split('\n')
      .map((line) => {
        const l = line.trim();
        if (!l) return line;
        if (l.startsWith('#')) return line.replace(/URI="([^"]+)"/g, (_m, u: string) => `URI="${this.proxyPath(abs(u))}"`);
        return this.proxyPath(abs(l));
      })
      .join('\n');
  }
}
