// Sangtekst rett til telefonen: ord for ord fra Unison, og linjer fra LRCLIB når serveren mangler.
// Samme tolkning som serveren (server/src/unison.ts og lyrics.ts). test/ordtekst.test.ts holder dem like.
// Ren logikk uten React Native. Tjenestene får artist, tittel og lengde, eller YouTube-nummeret til sangen.
import type { Lyrics, Track } from './types';

const UNISON = 'https://unison.betterlyrics.org/lyrics?';
const LRCLIB = 'https://lrclib.net/api/search?';
type Linje = Lyrics['lines'][number];
type Node = { navn: string; attr: Record<string, string>; barn: (Node | string)[] };

const tegn: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };
const rens = (s: string) => s.replace(/&(amp|quot|apos|lt|gt);/g, (_, k: string) => tegn[k]!);
const navn = (s: string) => s.slice(s.indexOf(':') + 1);

/** Liten leser for TTML. Kaster ved feil nøsting. */
function lesXml(xml: string): Node {
  const rot: Node = { navn: '', attr: {}, barn: [] };
  const stabel = [rot];
  for (const m of xml.replace(/<!--[\s\S]*?-->|<\?[\s\S]*?\?>/g, '').matchAll(/<(\/?)([\w:.-]+)((?:[^<>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g)) {
    const her = stabel[stabel.length - 1]!;
    if (m[5] !== undefined) { her.barn.push(m[5]); continue; }
    if (m[1]) {
      if (stabel.length < 2 || her.navn !== navn(m[2]!)) throw Error('Ugyldig TTML');
      stabel.pop();
      continue;
    }
    const attr: Record<string, string> = {};
    for (const a of m[3]!.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attr[navn(a[1]!)] = a[2] ?? a[3]!;
    const ny: Node = { navn: navn(m[2]!), attr, barn: [] };
    her.barn.push(ny);
    if (!m[4]) stabel.push(ny);
    if (stabel.length > 40) throw Error('For dyp TTML');
  }
  if (stabel.length !== 1) throw Error('Ugyldig TTML');
  return rot;
}

const tekst = (barn: Node['barn']): string => barn.map((b) => (typeof b === 'string' ? rens(b) : b.navn === 'span' ? tekst(b.barn) : '')).join('');

function tid(s?: string) {
  if (!s || !/^(?:(?:\d+:){1,2}\d+(?:\.\d+)?|\d+(?:\.\d+)?m?s)$/.test(s)) return NaN;
  if (s.endsWith('ms')) return Math.round(parseFloat(s));
  return Math.round(s.split(':').reduce((n, del) => 60 * n + parseFloat(del), 0) * 1000);
}

export function lesUnison(svar: unknown): Lyrics | null {
  const r = svar as { success?: boolean; data?: { videoId?: string; format?: string; lyrics?: string; submitter?: { keyId?: string; displayName?: string } } } | null;
  const d = r?.data;
  const { keyId, displayName } = d?.submitter ?? {};
  if (!r?.success || d?.format !== 'ttml' || typeof d.lyrics !== 'string' || d.lyrics.length > 500_000 ||
      /<!DOCTYPE|<!ENTITY/i.test(d.lyrics) || !d.videoId || !/^[\w-]{11}$/.test(d.videoId) ||
      !keyId || !/^[\w-]{1,128}$/.test(keyId) || typeof displayName !== 'string' || !displayName.trim()) return null;
  const lines: Linje[] = [];
  const les = (n: Node) => {
    if (n.navn !== 'p') {
      if (['', 'tt', 'body', 'div'].includes(n.navn)) for (const b of n.barn) if (typeof b !== 'string') les(b);
      return;
    }
    const kor = (b: Node | string) => typeof b !== 'string' && b.attr.role === 'x-bg';
    const words: NonNullable<Linje['words']> = [];
    const backing = n.barn.filter(kor).map((b) => tekst([b]).trim()).join(' ');
    let prefiks = '';
    for (const b of n.barn) {
      if (kor(b)) continue;
      const text = tekst([b]).replace(/\s+/g, ' ');
      const startMs = typeof b === 'string' ? NaN : tid(b.attr.begin), endMs = typeof b === 'string' ? NaN : tid(b.attr.end);
      if (text.trim() && startMs >= 0 && endMs > startMs && endMs < 86_400_000) {
        // Hold stavelser av samme ord samlet når spilleren bryter linjen.
        const forrige = words[words.length - 1];
        if (forrige && /[A-Za-zÀ-ɏ’'-]$/.test(forrige.text) && /^[A-Za-zÀ-ɏ’'-]/.test(text)) {
          forrige.parts ??= [{ startMs: forrige.startMs, endMs: forrige.endMs, length: forrige.text.length }];
          forrige.parts.push({ startMs, endMs, length: text.length });
          forrige.text += text;
          forrige.endMs = Math.max(forrige.endMs, endMs);
        } else words.push({ startMs, endMs, text: prefiks + text });
        prefiks = '';
      } else if (words.length) words[words.length - 1]!.text += text;
      else prefiks += text.trimStart();
    }
    const text = words.map((w) => w.text).join('').trim();
    const startMs = tid(n.attr.begin);
    if (text) lines.push({ text, startMs: words[0]!.startMs, words, ...(backing ? { backing } : {}) });
    else if (startMs >= 0 && tekst(n.barn).trim()) lines.push({ startMs, text: tekst(n.barn).trim() });
  };
  try { les(lesXml(d.lyrics)); } catch { return null; }
  if (!lines.length) return null;
  lines.sort((a, b) => a.startMs! - b.startMs!);
  return { provider: 'unison', synced: true, lines, unison: { videoId: d.videoId, keyId, displayName: displayName.trim() } };
}

type Sang = Pick<Track, 'id' | 'title' | 'artist' | 'durationMs'>;
/** YouTube har ofte mer i tittelen enn sangnavnet. */
const sokefelt = (t: Sang) => ({
  title: t.title.replace(/\s*[([](?:official|offisiell|lyrics?|audio|visuali[sz]er|music video|hd|4k)[^)\]]*[)\]]/gi, '').trim() || t.title,
  artist: t.artist.replace(/ - Topic$/, '').split(', ')[0]!.trim(),
});
const video = (t: Sang) => /^youtube:([\w-]{11})$/.exec(t.id)?.[1];

async function json(hent: typeof fetch, url: string, ms: number): Promise<unknown> {
  const stopp = new AbortController();
  const ur = setTimeout(() => stopp.abort(), ms);
  try {
    const r = await hent(url, { signal: stopp.signal, credentials: 'omit' });
    return r.ok ? await r.json() : null;
  } catch { return null; } finally { clearTimeout(ur); }
}

/** YouTube-nummeret gir sikrest treff. Ellers tittel og artist, og da må lengden stemme med innspillingen. */
export async function hentUnison(t: Sang, hent: typeof fetch = fetch): Promise<Lyrics | null> {
  const yt = video(t);
  if (yt) {
    const svar = lesUnison(await json(hent, UNISON + new URLSearchParams({ v: yt }), 3000));
    if (svar?.unison?.videoId === yt) return svar;
  }
  const { title, artist } = sokefelt(t);
  if (!title || !artist || !t.durationMs) return null;
  return lesUnison(await json(hent, UNISON + new URLSearchParams({ song: title, artist, duration: String(Math.round(t.durationMs / 1000)) }), 3000));
}

/** Linjetekst fra LRCLIB. Bare treff med omtrent samme lengde. */
export async function hentLrclib(t: Sang, hent: typeof fetch = fetch): Promise<Lyrics | null> {
  const { title, artist } = sokefelt(t);
  if (!title || !artist) return null;
  type Treff = { duration?: number; plainLyrics?: string | null; syncedLyrics?: string | null };
  const svar = await json(hent, LRCLIB + new URLSearchParams({ artist_name: artist, track_name: title }), 6000);
  const avvik = (h: Treff) => (t.durationMs && h.duration ? Math.abs(h.duration - t.durationMs / 1000) : 0);
  const best = (Array.isArray(svar) ? (svar as Treff[]) : [])
    .filter((h) => (h.syncedLyrics?.trim() || h.plainLyrics?.trim()) && avvik(h) <= 8)
    .sort((a, b) => avvik(a) + (a.syncedLyrics ? 0 : 5) - avvik(b) - (b.syncedLyrics ? 0 : 5))[0];
  if (!best) return null;
  const lines = (best.syncedLyrics ?? '').split(/\r?\n/).flatMap((raw) => {
    const text = raw.replace(/\[[^\]]*\]/g, '').trim();
    return [...raw.matchAll(/\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)].map((m) => ({ startMs: Number(m[1]) * 60_000 + Number(m[2]) * 1000 + Number((m[3] ?? '').padEnd(3, '0')), text }));
  }).sort((a, b) => a.startMs - b.startMs);
  if (lines.length) return { provider: 'lrclib', synced: true, lines };
  return best.plainLyrics?.trim() ? { provider: 'lrclib', synced: false, lines: best.plainLyrics.split(/\r?\n/).map((text) => ({ text })) } : null;
}

export const harOrd = (l: Lyrics | null | undefined) => !!l?.lines.some((x) => x.words?.length);

/**
 * Teksten fra serveren, og det telefonen må hente i tillegg. En eldre server gir bare linjer, og `server` er null
 * når serveren mangler. Kaster serverens feil når heller ikke telefonen finner noe.
 */
export async function velgTekst(t: Sang, kilde: string, server: (() => Promise<Lyrics | null>) | null, hent: typeof fetch = fetch): Promise<Lyrics | null> {
  let fra: Lyrics | null = null, feil: unknown;
  if (server) try { fra = await server(); } catch (e) { feil = e; }
  if (harOrd(fra) && (kilde === 'auto' || fra?.provider === kilde)) return fra;
  if (kilde === 'auto' || kilde === 'unison') {
    const ord = await hentUnison(t, hent);
    if (harOrd(ord)) return ord;
    if (kilde === 'unison') { if (ord || !feil) return ord; throw feil; }
    if (!fra && ord) fra = ord;
  }
  if (!fra && (!server || feil) && (kilde === 'auto' || kilde === 'lrclib')) fra = await hentLrclib(t, hent);
  if (!fra && feil) throw feil;
  return fra;
}
