// Sangtekst rett til telefonen: ord for ord fra Unison og LyricsPlus, og linjer fra LRCLIB.
// Kildene spørres samtidig. Ord for ord går foran linjer, og den sikreste kilden foran de andre.
// Samme tolkning som serveren (server/src/unison.ts og lyrics.ts). test/ordtekst.test.ts holder dem like.
// Ren logikk uten React Native. Tjenestene får artist, tittel og lengde, eller YouTube-nummeret til sangen.
import type { Lyrics, Track } from './types';

const UNISON = 'https://unison.betterlyrics.org/lyrics?';
const LRCLIB = 'https://lrclib.net/api/';
const LYRICSPLUS = 'https://lyricsplus.binimum.org/v2/lyrics/get?';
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
/** Strengere: alt i parentes og alt etter en loddrett strek bort. Brukes når det første søket ikke ga treff. */
export const renTittel = (tittel: string) => tittel.split('|')[0]!.replace(/\s*[([（【][^)\]）】]*[)\]）】]/g, ' ').replace(/\s+/g, ' ').trim() || tittel;
/** Remiks, konsertopptak og lignende har andre tider enn originalen. Utgaven må være den samme. */
export const utgave = (tittel: string) => [...new Set(tittel.toLowerCase().match(/\b(remix|live|acoustic|akustisk|instrumental|karaoke|cover|demo|sped up|slowed|nightcore|extended|radio edit|unplugged)\b/g) ?? [])].sort().join(' ');
/** Noen kilder har «synkronisert» tekst der alle linjene står på samme tid. Den er ikke synkronisert. */
function ekteSynk(l: Lyrics | null): Lyrics | null {
  if (!l?.synced || l.lines.length < 3 || new Set(l.lines.map((x) => x.startMs)).size > 1) return l;
  return { ...l, synced: false, lines: l.lines.map(({ text }) => ({ text })) };
}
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

type Ordliste = NonNullable<Linje['words']>;
/** Stavelser uten mellomrom imellom hører til samme ord. */
function leggTilStavelse(words: Ordliste, del: { startMs: number; endMs: number; text: string }) {
  const forrige = words[words.length - 1];
  if (forrige && !/\s$/.test(forrige.text) && /^\S/.test(del.text)) {
    forrige.parts ??= [{ startMs: forrige.startMs, endMs: forrige.endMs, length: forrige.text.length }];
    forrige.parts.push({ startMs: del.startMs, endMs: del.endMs, length: del.text.length });
    forrige.text += del.text;
    forrige.endMs = Math.max(forrige.endMs, del.endMs);
  } else words.push(del);
}

/**
 * Ordtider fra LRCLIB («lyricsfile»). Fila er enkel YAML: linjer med tekst og tid, og ord under hver linje.
 * Leses linje for linje. Ukjent versjon eller ukjent oppsett gir null, og da brukes linjetidene.
 */
export function lesLyricsfile(fil: unknown): Linje[] | null {
  if (typeof fil !== 'string' || fil.length > 1_000_000 || !/^version:\s*["']?1\.0["']?\s*$/m.test(fil)) return null;
  const verdi = (v: string): string | null => {
    v = v.trim();
    try {
      if (v.startsWith('"')) return JSON.parse(v) as string;
    } catch { return null; }
    if (v.startsWith("'")) return v.endsWith("'") && v.length > 1 ? v.slice(1, -1).replace(/''/g, "'") : null;
    return /^[|>&*!%@`{[]/.test(v) ? null : v;
  };
  type Rad = { text?: string; start_ms?: number; end_ms?: number };
  const lines: (Rad & { words: Rad[] })[] = [];
  let inne = false, rad: Rad | undefined;
  for (const raa of fil.split(/\r?\n/).slice(0, 200_000)) {
    if (/^\S/.test(raa)) { inne = /^lines:\s*$/.test(raa) || (inne && raa.startsWith('- ')); if (!raa.startsWith('- ')) continue; }
    if (!inne) continue;
    const m = /^(\s*)(- )?(text|start_ms|end_ms|words):\s*(.*)$/.exec(raa);
    if (!m) { if (raa.trim()) return null; continue; }
    const [, inn, ny, felt, v] = m as unknown as [string, string, string | undefined, string, string];
    const ord = inn.length >= 2;
    if (ny) { rad = ord ? {} : { words: [] } as Rad; if (ord) { if (!lines.length) return null; lines[lines.length - 1]!.words.push(rad); } else lines.push(rad as Rad & { words: Rad[] }); }
    if (!rad || felt === 'words') { if (felt === 'words') rad = lines[lines.length - 1]; continue; }
    if (felt === 'text') { const t = verdi(v); if (t === null) return null; rad.text = t; }
    else if (/^\d{1,9}$/.test(v.trim())) rad[felt as 'start_ms' | 'end_ms'] = Number(v);
    else return null;
    if (lines.length > 10_000) return null;
  }
  const ut: Linje[] = [];
  for (const l of lines) {
    if (typeof l.text !== 'string' || typeof l.start_ms !== 'number') continue;
    const words: Ordliste = [];
    for (const [i, o] of l.words.slice(0, 2000).entries()) {
      if (typeof o.text !== 'string' || typeof o.start_ms !== 'number' || !o.text) continue;
      const slutt = o.end_ms ?? l.words[i + 1]?.start_ms ?? l.end_ms ?? o.start_ms + 500;
      if (slutt > o.start_ms) leggTilStavelse(words, { startMs: o.start_ms, endMs: slutt, text: o.text });
    }
    const text = l.text.trim();
    // Ordene må gi samme tekst som linja. Ellers vises linja uten ordtider.
    const ok = words.length && words.map((w) => w.text).join('').replace(/\s+/g, ' ').trim() === text.replace(/\s+/g, ' ');
    ut.push({ startMs: l.start_ms, text, ...(ok ? { words } : {}) });
  }
  ut.sort((a, b) => a.startMs! - b.startMs!);
  return ut.some((l) => l.words) ? ut : null;
}

function lesLrc(synket: string): Linje[] {
  return synket.split(/\r?\n/).flatMap((raw) => {
    const text = raw.replace(/\[[^\]]*\]/g, '').replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, '').replace(/\s+/g, ' ').trim();
    return [...raw.matchAll(/\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)].map((m) => ({ startMs: Number(m[1]) * 60_000 + Number(m[2]) * 1000 + Number((m[3] ?? '').padEnd(3, '0')), text }));
  }).sort((a, b) => a.startMs - b.startMs);
}

/** Linjetekst fra LRCLIB. Først nøyaktig oppslag, så søk. Bare treff med omtrent samme lengde, og det nærmeste vinner. */
export async function hentLrclib(t: Sang, hent: typeof fetch = fetch): Promise<Lyrics | null> {
  const { title, artist } = sokefelt(t);
  if (!title || !artist) return null;
  type Treff = { trackName?: string; duration?: number; plainLyrics?: string | null; syncedLyrics?: string | null; hasWordSync?: boolean; lyricsfile?: string | null };
  const poeng = (h: Treff) => avvik(h) + (h.hasWordSync ? 0 : h.syncedLyrics ? 6 : 12);
  const sek = t.durationMs ? Math.round(t.durationMs / 1000) : 0;
  const avvik = (h: Treff) => (sek && h.duration ? Math.abs(h.duration - sek) : 0);
  const sok = async (tittel: string) => (await json(hent, LRCLIB + 'search?' + new URLSearchParams({ artist_name: artist, track_name: tittel }), 6000)) as Treff[] | null;
  const velg = (svar: Treff[] | null) => (Array.isArray(svar) ? svar : [])
    .filter((h) => (h.syncedLyrics?.trim() || h.plainLyrics?.trim()) && avvik(h) <= 5 && (!h.trackName || utgave(h.trackName) === utgave(title)))
    .sort((a, b) => poeng(a) - poeng(b))[0];
  const presis = sek ? (await json(hent, LRCLIB + 'get?' + new URLSearchParams({ artist_name: artist, track_name: title, duration: String(sek) }), 4000)) as Treff | null : null;
  // Har det nøyaktige treffet ordtider, trengs ikke søket. Ellers kan en annen utgave i samme lengde ha dem.
  let best = presis?.hasWordSync ? presis : undefined;
  if (!best) {
    const sokt = velg(await sok(title));
    best = [presis, sokt].filter((h): h is Treff => !!h?.syncedLyrics?.trim()).sort((a, b) => poeng(a) - poeng(b))[0] ?? sokt ?? (presis?.plainLyrics?.trim() ? presis : undefined);
  }
  // Uten lengde er det for lett å treffe feil sang med en forkortet tittel.
  if (!best && sek && renTittel(title) !== title) best = velg(await sok(renTittel(title)));
  if (!best) return null;
  const ord = best.hasWordSync ? lesLyricsfile(best.lyricsfile) : null;
  if (ord) return ekteSynk({ provider: 'lrclib', synced: true, lines: ord });
  const lines = lesLrc(best.syncedLyrics ?? '');
  if (lines.length) return ekteSynk({ provider: 'lrclib', synced: true, lines });
  return best.plainLyrics?.trim() ? { provider: 'lrclib', synced: false, lines: best.plainLyrics.split(/\r?\n/).map((text) => ({ text })) } : null;
}

const klokke = (s: unknown) => (typeof s === 'number' ? s : typeof s === 'string' && /^[\d:.]+$/.test(s) ? s.split(':').reduce((n, del) => 60 * n + parseFloat(del), 0) : NaN);

/** Svaret fra LyricsPlus. Sangen må ha samme lengde som vår: tjenesten søker på navn og kan treffe en annen innspilling. */
export function lesLyricsPlus(svar: unknown, durationMs: number | undefined): Lyrics | null {
  type Del = { time?: number; duration?: number; text?: string; isBackground?: boolean };
  const r = svar as { type?: string; metadata?: { totalDuration?: unknown }; lyrics?: (Del & { syllabus?: Del[] })[] } | null;
  const lengde = klokke(r?.metadata?.totalDuration);
  if (!r || !Array.isArray(r.lyrics) || r.lyrics.length > 2000 || !durationMs || !(Math.abs(lengde - durationMs / 1000) <= 5)) return null;
  const tid = (d: Del) => typeof d.time === 'number' && d.time >= 0 && d.time < 86_400_000 && typeof d.text === 'string';
  const lines: Linje[] = [];
  for (const l of r.lyrics) {
    if (!tid(l) || !l.text!.trim()) continue;
    const words: Ordliste = [];
    const kor: string[] = [];
    for (const d of Array.isArray(l.syllabus) ? l.syllabus.slice(0, 500) : []) {
      if (!tid(d) || !(d.duration! > 0)) continue;
      if (d.isBackground) { kor.push(d.text!); continue; }
      leggTilStavelse(words, { startMs: Math.round(d.time!), endMs: Math.round(d.time! + d.duration!), text: d.text! });
    }
    const backing = kor.join('').replace(/^\s*\(|\)\s*$/g, '').trim();
    const text = words.length ? words.map((w) => w.text).join('').trim() : l.text!.trim();
    lines.push({ startMs: Math.round(l.time!), text, ...(words.length ? { words } : {}), ...(backing ? { backing } : {}) });
  }
  if (!lines.length) return null;
  lines.sort((a, b) => a.startMs! - b.startMs!);
  return ekteSynk({ provider: 'lyricsplus', synced: true, lines });
}

export async function hentLyricsPlus(t: Sang, hent: typeof fetch = fetch): Promise<Lyrics | null> {
  const { title, artist } = sokefelt(t);
  if (!title || !artist || !t.durationMs) return null;
  return lesLyricsPlus(await json(hent, LYRICSPLUS + new URLSearchParams({ title: renTittel(title), artist, duration: String(Math.round(t.durationMs / 1000)) }), 5000), t.durationMs);
}

/**
 * Anslår når hvert ord synges i tekst som bare har linjetider, så teksten kan følges ord for ord.
 * Lange ord får mer tid enn korte. Linja er ferdig i god tid før den neste begynner.
 */
export function anslaaOrd(l: Lyrics): Lyrics {
  if (!l.synced || harOrd(l)) return l;
  const tider = l.lines.map((x) => x.startMs).filter((x): x is number => x != null);
  const lines = l.lines.map((linje) => {
    const biter = linje.text.trim().split(/\s+/).filter(Boolean);
    if (linje.startMs == null || !biter.length || biter.length > 60) return linje;
    const neste = tider.find((x) => x > linje.startMs!);
    const vekt = biter.map((o) => Math.max(2, [...o].length));
    const sum = vekt.reduce((a, c) => a + c, 0);
    const lengde = Math.min(Math.max(900, sum * 110), neste == null ? 4000 : Math.max(300, (neste - linje.startMs) * 0.85));
    let fra = linje.startMs;
    const words = biter.map((o, i) => {
      const startMs = Math.round(fra);
      fra += (lengde * vekt[i]!) / sum;
      return { startMs, endMs: Math.round(fra), text: i < biter.length - 1 ? o + ' ' : o };
    });
    return { ...linje, words };
  });
  return { ...l, lines, gjettet: true };
}

export const harOrd = (l: Lyrics | null | undefined) => !!l?.lines.some((x) => x.words?.length);

export type TekstPost = { id: string; at: number; lyrics: Lyrics };
const DAG = 86_400_000;
/** Tekst med ordtider huskes i 30 dager. Tekst med bare linjer i 7, så ordene kommer når en kilde har fått dem. */
export function ferskTekst(p: TekstPost, naa: number) {
  if (!p?.lyrics?.lines?.length || typeof p.at !== 'number' || p.at > naa) return false;
  return naa - p.at < (harOrd(p.lyrics) ? 30 : 7) * DAG;
}
/** Bare tekst telefonen hentet selv lagres. Bibliotekets egen tekst kan endres på serveren. */
export const kanLagres = (l: Lyrics | null): l is Lyrics => !!l && !l.gjettet && (l.provider === 'unison' || l.provider === 'lyricsplus' || l.provider === 'lrclib');

/**
 * Spør serveren og tekstkildene samtidig, og velger det beste svaret. Ord for ord går foran linjer.
 * Rekkefølgen er serveren, Unison, LyricsPlus og LRCLIB. En eldre server gir bare linjer, og `server` er null
 * når serveren mangler. Kaster serverens feil når ingen finner noe.
 */
export function velgTekst(t: Sang, kilde: string, server: (() => Promise<Lyrics | null>) | null, hent: typeof fetch = fetch,
  vent = { ord: 400, linjer: 2500, server: 350 }): Promise<Lyrics | null> {
  const auto = kilde === 'auto';
  return new Promise((ferdig, avvis) => {
    type Kilde = { svar?: Lyrics | null; feil?: unknown; ute: boolean; server?: boolean };
    const rekke: Kilde[] = [];
    let slutt = false, ordUr: ReturnType<typeof setTimeout> | undefined, lrclib = false, lenge = false, spurt = false;
    const ord = () => rekke.find((k) => harOrd(k.svar) && (auto || k.svar?.provider === kilde));
    const lever = (l: Lyrics | null) => { if (!slutt) { slutt = true; clearTimeout(ordUr); clearTimeout(linjeUr); clearTimeout(serverUr); ferdig(l); } };
    const beste = () => ord()?.svar ?? rekke.find((k) => k.svar)?.svar ?? null;
    const start = (jobb: () => Promise<Lyrics | null>, k: Kilde = { ute: true }) => {
      rekke.push(k);
      jobb().then((s) => { k.svar = s; }, (e: unknown) => { k.feil = e; }).finally(() => { k.ute = false; vurder(); });
      return k;
    };
    const startLrclib = () => { if (!lrclib && !slutt && (auto || kilde === 'lrclib')) { lrclib = true; start(() => hentLrclib(t, hent)); } };
    function vurder() {
      if (slutt) return;
      if (lenge && rekke.some((k) => k.svar)) return lever(beste());
      const tjener = rekke.find((k) => k.server);
      if (tjener?.feil !== undefined) startLrclib();
      // Har serveren ordene, trenger ikke telefonen å spørre noen. Ellers spørres også LRCLIB, som kan ha ordtider.
      if (tjener && !tjener.ute && !harOrd(tjener.svar)) { telefon(); startLrclib(); }
      const o = ord();
      if (o) {
        // En sikrere kilde som ikke har svart, får en kort frist.
        if (!rekke.slice(0, rekke.indexOf(o)).some((k) => k.ute)) return lever(o.svar!);
        ordUr ??= setTimeout(() => lever(beste()), vent.ord);
        return;
      }
      if (rekke.some((k) => k.ute) || (tjener && !spurt)) return;
      const funnet = beste();
      if (!funnet && tjener?.feil !== undefined) { slutt = true; clearTimeout(linjeUr); return avvis(tjener.feil); }
      lever(funnet);
    }
    // Har vi linjer, venter vi ikke lenge på at noen skal komme med ord.
    const linjeUr = setTimeout(() => { lenge = true; vurder(); }, vent.linjer);
    function telefon() {
      if (spurt || slutt) return;
      spurt = true;
      clearTimeout(serverUr);
      if (auto || kilde === 'unison') start(() => hentUnison(t, hent));
      if (auto || kilde === 'lyricsplus') start(() => hentLyricsPlus(t, hent));
    }
    // En server som svarer raskt med ord, sparer tekstkildene for spørsmål. Ellers spørres de samtidig.
    const serverUr = server ? setTimeout(telefon, vent.server) : undefined;
    if (server) start(server, { ute: true, server: true });
    else telefon();
    if (!server) startLrclib();
    if (!rekke.length) lever(null);
  });
}
