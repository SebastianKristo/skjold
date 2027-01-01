import { XMLParser } from 'fast-xml-parser';
import type { LyricsQuery, StoredLyrics } from './lyrics.js';

function tid(s?: string) {
  if (!s || !/^(?:(?:\d+:){1,2}\d+(?:\.\d+)?|\d+(?:\.\d+)?m?s)$/.test(s)) return NaN;
  if (s.endsWith('ms')) return Math.round(parseFloat(s));
  return Math.round(s.split(':').reduce((n, del) => 60 * n + parseFloat(del), 0) * 1000);
}

type Node = { ':@'?: Record<string, string>; '#text'?: string; p?: Node[]; span?: Node[]; div?: Node[]; tt?: Node[]; body?: Node[] };
const parser = new XMLParser({ preserveOrder: true, ignoreAttributes: false, attributeNamePrefix: '', removeNSPrefix: true,
  trimValues: false, parseTagValue: false, processEntities: false, maxNestedTags: 40 });
const tegn: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };
function tekst(nodes: Node[]): string {
  return nodes.map(n => n['#text'] ?? (n.span ? tekst(n.span) : '')).join('').replace(/&(amp|quot|apos|lt|gt);/g, (_, k) => tegn[k]);
}

// TTML skiller stavelser med egne span. Behold mellomrommene fra dokumentet.
export function lesUnison(svar: unknown): StoredLyrics | null {
  const r = svar as { success?: boolean; data?: { videoId?: string; format?: string; lyrics?: string; submitter?: { keyId?: string; displayName?: string } } };
  const d = r?.data;
  const { keyId, displayName } = d?.submitter ?? {};
  if (!r?.success || d?.format !== 'ttml' || typeof d.lyrics !== 'string' || d.lyrics.length > 500000 ||
      /<!DOCTYPE|<!ENTITY/i.test(d.lyrics) || !d.videoId || !/^[\w-]{11}$/.test(d.videoId) ||
      !keyId || !/^[\w-]{1,128}$/.test(keyId) || typeof displayName !== 'string' || !displayName.trim()) return null;
  const lines: StoredLyrics['lines'] = [];
  function les(nodes: Node[]) {
    for (const n of nodes) {
      if (!n.p) {
        const barn = n.tt ?? n.body ?? n.div;
        if (barn) les(barn);
        continue;
      }
      const words: NonNullable<StoredLyrics['lines'][number]['words']> = [];
      const backing = n.p.filter(b => b[':@']?.role === 'x-bg').map(b => tekst([b]).trim()).join(' ');
      let prefiks = '';
      for (const bit of n.p) {
        if (bit[':@']?.role === 'x-bg') continue;
        const text = tekst([bit]).replace(/\s+/g, ' ');
        const startMs = tid(bit[':@']?.begin), endMs = tid(bit[':@']?.end);
        if (text.trim() && startMs >= 0 && endMs > startMs && endMs < 86400000) {
          // Hold stavelser av samme ord samlet når spilleren bryter linjen.
          const forrige = words.at(-1);
          if (forrige && /[\p{Script=Latin}’'-]$/u.test(forrige.text) && /^[\p{Script=Latin}’'-]/u.test(text)) {
            forrige.parts ??= [{ startMs:forrige.startMs, endMs:forrige.endMs, length:forrige.text.length }];
            forrige.parts.push({ startMs, endMs, length:text.length });
            forrige.text += text;
            forrige.endMs = Math.max(forrige.endMs, endMs);
          } else {
            words.push({ startMs, endMs, text: prefiks + text });
          }
          prefiks = '';
        } else if (words.length) words[words.length - 1].text += text;
        else prefiks += text.trimStart();
      }
      const text = words.map(w => w.text).join('').trim();
      const startMs = tid(n[':@']?.begin);
      if (text) lines.push({ text, startMs: words[0].startMs, words, ...(backing ? {backing} : {}) });
      else if (startMs >= 0 && tekst(n.p).trim()) lines.push({ startMs, text: tekst(n.p).trim() });
    }
  }
  try { les(parser.parse(d.lyrics)); } catch { return null; }
  if (!lines.length) return null;
  lines.sort((a,b) => a.startMs! - b.startMs!);
  return { provider: 'unison', synced: true, lines, unison: { videoId: d.videoId, keyId, displayName: displayName.trim() } };
}

// Bare ved forespørsel fra spilleren, aldri under skanning av biblioteket.
export function lagUnison(hent = fetch) {
  const cache = new Map<string, { til: number; resultat: Promise<StoredLyrics | null> }>();
  let ventTil = 0;
  return async (id: string, q: LyricsQuery): Promise<StoredLyrics | null> => {
    const video = /^youtube:([\w-]{11})$/.exec(id)?.[1];
    const treff = await slåOpp(q, video);
    // Samme sang kan ligge på et annet YouTube-nummer. Lengden må være kjent, så ordene passer til innspillingen.
    return treff || !video || !q.durationMs || !q.title || !q.artist ? treff : slåOpp(q);
  };
  function slåOpp(q: LyricsQuery, video?: string): Promise<StoredLyrics | null> {
    const params = new URLSearchParams(video ? { v: video } : { song: q.title, artist: q.artist });
    if (!video && q.durationMs && q.durationMs > 0) params.set('duration', String(q.durationMs / 1000));
    const key = params.toString();
    const lagret = cache.get(key);
    if (lagret && lagret.til > Date.now()) return lagret.resultat;
    if (ventTil > Date.now()) return Promise.resolve(null);
    const resultat = (async () => {
      const res = await hent('https://unison.betterlyrics.org/lyrics?' + key, { signal: AbortSignal.timeout(2500) }).catch((e) => {
        // Svarer ikke Unison, skal ikke neste sangtekst også måtte vente på fristen.
        ventTil = Date.now() + 60000;
        throw e;
      });
      if (res.status === 429 || res.status >= 500) ventTil = Date.now() + Math.min(3600, Number(res.headers.get('retry-after')) || 60) * 1000;
      if (!res.ok) return null;
      const svar = lesUnison(await res.json());
      if (video && svar?.unison?.videoId !== video) return null;
      return svar;
    })().catch(() => null);
    cache.delete(key);
    if (cache.size >= 128) cache.delete(cache.keys().next().value!);
    cache.set(key, { til: Date.now() + 60000, resultat });
    void resultat.then(svar => {
      const rad = cache.get(key);
      if (svar && rad?.resultat === resultat) rad.til = Date.now() + 3600000;
    });
    return resultat;
  }
}
