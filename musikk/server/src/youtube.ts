import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { HttpError } from './types.js';

// Spill sanger rett fra YouTube Music når du ikke har dem selv.
// yt-dlp finner lydstrømmen (AAC/m4a, som iPhone spiller direkte); serveren sender den videre.
// Med cookies fra en YouTube Premium-konto får du Premium-kvaliteten (256 kbps). Det er aldri
// reklame i selve lydstrømmen.

export type Runner = (args: string[], timeoutMs?: number) => Promise<string>;

export const defaultRunner: Runner = (args, timeoutMs = 40_000) =>
  new Promise((resolve, reject) => {
    execFile(process.env.KLANG_YTDLP ?? 'yt-dlp', args, { timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        const msg = String(stderr || err.message).split('\n').filter((l) => l.includes('ERROR')).join(' ').replace(/^.*ERROR:\s*/, '') || err.message;
        reject(new Error(msg.slice(0, 300)));
      } else resolve(String(stdout));
    });
  });

export const videoIdOf = (urlOrId: string): string | null => {
  const s = urlOrId.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  const m = s.match(/[?&]v=([\w-]{11})/) ?? s.match(/youtu\.be\/([\w-]{11})/);
  return m ? m[1] : null;
};

export interface ResolvedAudio { url: string; ext: string; abr: number | null; expiresAt: number; /** Headerne YouTube krever (User-Agent m.m.); uten dem svarer googlevideo ofte 403. */ headers?: Record<string, string> }

export class YouTubeAudio {
  private cache = new Map<string, ResolvedAudio>();
  private pending = new Map<string, Promise<ResolvedAudio>>();
  readonly cookiesFile: string;

  constructor(dataDir: string, private run: Runner = defaultRunner) {
    this.cookiesFile = join(dataDir, 'youtube-cookies.txt');
  }

  hasCookies() { return existsSync(this.cookiesFile); }

  /** Lim inn cookies.txt (Netscape-format) fra nettleseren der du er logget inn med Premium. */
  setCookies(text: string | null) {
    if (!text?.trim()) { rmSync(this.cookiesFile, { force: true }); this.cache.clear(); return; }
    if (!/youtube\.com/.test(text)) throw new HttpError(400, 'Fant ingen youtube.com-cookies i teksten. Eksporter cookies.txt mens du er logget inn på music.youtube.com.');
    mkdirSync(dirname(this.cookiesFile), { recursive: true });
    const body = text.startsWith('# Netscape') ? text : `# Netscape HTTP Cookie File\n${text}`;
    writeFileSync(this.cookiesFile, body.endsWith('\n') ? body : `${body}\n`, { mode: 0o600 });
    this.cache.clear();
  }

  /** YouTube endrer seg ofte; yt-dlp oppdaterer seg selv (i Docker-bildet eies fila av node-brukeren). */
  async update(): Promise<void> {
    try { await this.run(['-U']); } catch { /* ikke kritisk */ }
  }

  async version(): Promise<string | null> {
    try { return (await this.run(['--version'])).trim(); } catch { return null; }
  }

  forget(videoId: string) { this.cache.delete(videoId); }

  /** Siste feil fra yt-dlp (vises i innstillingene, så du ser hvorfor YouTube ikke spiller). */
  lastError: { at: string; message: string } | null = null;
  private downloads = new Map<string, Promise<string>>();
  private get cacheDir() { return join(dirname(this.cookiesFile), 'yt-cache'); }

  /** Allerede lastet ned? (filsti eller null) */
  cached(videoId: string): string | null {
    const dir = this.cacheDir;
    if (!existsSync(dir)) return null;
    const f = readdirSync(dir).find((x) => x.startsWith(`${videoId}.`) && !x.endsWith('.part'));
    return f ? join(dir, f) : null;
  }

  /**
   * Reserve når strømmen ikke kan sendes videre (YouTube avviser adressen fra en annen klient):
   * yt-dlp laster ned lyden selv til en mellomlagring på serveren, og fila spilles derfra.
   */
  async download(videoId: string): Promise<string> {
    if (!/^[\w-]{11}$/.test(videoId)) throw new HttpError(400, 'Ugyldig YouTube-id');
    const hit = this.cached(videoId);
    if (hit) return hit;
    const pending = this.downloads.get(videoId);
    if (pending) return pending;
    const p = (async () => {
      mkdirSync(this.cacheDir, { recursive: true });
      this.prune();
      const args = (extra: string[]) => [
        '--no-playlist', '--no-warnings', '--no-progress', '--js-runtimes', 'node',
        '-f', 'bestaudio[ext=m4a]/bestaudio[acodec^=mp4a]/bestaudio',
        '-o', join(this.cacheDir, '%(id)s.%(ext)s'),
        ...extra,
        ...(this.hasCookies() ? ['--cookies', this.cookiesFile] : []),
        `https://music.youtube.com/watch?v=${videoId}`,
      ];
      try {
        // En nedlasting kan ta mer enn 40 s (JavaScript-utfordringen + selve fila), så den får 3 minutter.
        await this.run(args([]), 180_000);
      } catch (first) {
        // Andre forsøk med andre YouTube-klienter (TV/Safari), som ofte slipper gjennom når nettklienten avvises.
        try {
          await this.run(args(['--extractor-args', 'youtube:player_client=tv,web_safari,default']), 180_000);
        } catch {
          this.lastError = { at: new Date().toISOString(), message: (first as Error).message };
          throw new HttpError(502, `YouTube Music: ${(first as Error).message}`);
        }
      }
      const f = this.cached(videoId);
      if (!f) throw new HttpError(502, 'YouTube Music: fant ikke den nedlastede fila');
      return f;
    })().finally(() => this.downloads.delete(videoId));
    this.downloads.set(videoId, p);
    return p;
  }

  /** Hold mellomlagringen under ca. 300 filer (de eldste slettes). */
  private prune() {
    try {
      const files = readdirSync(this.cacheDir).map((f) => ({ f, t: statSync(join(this.cacheDir, f)).mtimeMs })).sort((a, b) => b.t - a.t);
      for (const x of files.slice(300)) rmSync(join(this.cacheDir, x.f), { force: true });
    } catch { /* ignorer */ }
  }

  /** Ids der strømmen ble avvist: de spilles fra nedlastet fil med en gang neste gang. */
  private blocked = new Set<string>();
  isBlocked(videoId: string) { return this.blocked.has(videoId); }
  block(videoId: string) { this.blocked.add(videoId); this.cache.delete(videoId); }

  /**
   * Gjør sangen klar før appen begynner å spille: enten svarer strømmen fra YouTube (spilles med en gang),
   * eller så lastes lyden ned på serveren først. Feil kommer tilbake med yt-dlp sin egen melding.
   */
  async prepare(videoId: string): Promise<'file' | 'stream'> {
    if (this.cached(videoId)) return 'file';
    if (!this.blocked.has(videoId)) {
      try {
        const a = await this.resolve(videoId);
        const res = await fetch(a.url, { headers: { ...a.headers, Range: 'bytes=0-1' }, signal: AbortSignal.timeout(8000) });
        res.body?.cancel().catch(() => undefined);
        if ((res.ok || res.status === 206) && a.ext !== 'webm') return 'stream';
      } catch { /* prøv nedlasting */ }
      this.block(videoId);
    }
    await this.download(videoId);
    return 'file';
  }

  async resolve(videoId: string): Promise<ResolvedAudio> {
    if (!/^[\w-]{11}$/.test(videoId)) throw new HttpError(400, 'Ugyldig YouTube-id');
    const hit = this.cache.get(videoId);
    if (hit && hit.expiresAt > Date.now() + 5 * 60_000) return hit;
    const inflight = this.pending.get(videoId);
    if (inflight) return inflight;
    const p = (async () => {
      const args = [
        '--no-playlist', '--no-warnings', '--no-progress',
        '-f', 'bestaudio[ext=m4a]/bestaudio[acodec^=mp4a]/bestaudio',
        '--js-runtimes', 'node',
        '-O', '%(url)s', '-O', '%(ext)s', '-O', '%(abr)s', '-O', '%(http_headers)j',
        ...(this.hasCookies() ? ['--cookies', this.cookiesFile] : []),
        `https://music.youtube.com/watch?v=${videoId}`,
      ];
      let out: string;
      try {
        out = await this.run(args);
      } catch (err) {
        this.lastError = { at: new Date().toISOString(), message: (err as Error).message };
        throw new HttpError(502, `YouTube Music: ${(err as Error).message}`);
      }
      const [url, ext, abr, hdr] = out.trim().split('\n');
      let headers: Record<string, string> = {};
      try { headers = Object.fromEntries(Object.entries(JSON.parse(hdr ?? '{}') as Record<string, string>).filter(([k]) => /^(user-agent|referer|origin)$/i.test(k))); } catch { /* ingen */ }
      if (!url?.startsWith('http')) throw new HttpError(502, 'YouTube Music ga ingen lydstrøm');
      const exp = Number(new URL(url).searchParams.get('expire')) * 1000;
      const r: ResolvedAudio = { url, ext: ext || 'm4a', abr: Number(abr) || null, headers, expiresAt: exp > Date.now() ? exp : Date.now() + 4 * 3600_000 };
      this.cache.set(videoId, r);
      return r;
    })().finally(() => this.pending.delete(videoId));
    this.pending.set(videoId, p);
    return p;
  }
}
