import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { HttpError } from './types.js';
import { ArbeiderBorte, type YtMaate, type YtOppslag } from './ytArbeider.js';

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

/** Gjør YouTubes oppdelte m4a (DASH) om til en vanlig m4a med innholdslisten først. Lyden røres ikke. */
export type Pakker = (fra: string, til: string) => Promise<void>;
export const ffmpegPakker: Pakker = (fra, til) =>
  new Promise((ok, nei) => {
    execFile(process.env.KLANG_FFMPEG || 'ffmpeg', ['-nostdin', '-loglevel', 'error', '-y', '-i', fra, '-map', '0:a:0', '-c', 'copy', '-movflags', '+faststart', '-f', 'ipod', til],
      { timeout: 15_000 }, (err) => (err ? nei(err) : ok()));
  });

export const videoIdOf = (urlOrId: string): string | null => {
  const s = urlOrId.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  const m = s.match(/[?&]v=([\w-]{11})/) ?? s.match(/youtu\.be\/([\w-]{11})/);
  return m ? m[1] : null;
};

export interface ResolvedAudio { url: string; ext: string; abr: number | null; expiresAt: number; /** Headerne YouTube krever (User-Agent m.m.); uten dem svarer googlevideo ofte 403. */ headers?: Record<string, string>; /** Funnet med det raske oppslaget (uten konto, rundt 130 kbps). */ rask?: boolean }

export class YouTubeAudio {
  private cache = new Map<string, ResolvedAudio>();
  private pending = new Map<string, Promise<ResolvedAudio>>();
  readonly cookiesFile: string;

  /** Vent så lenge på det raske oppslaget før det vanlige starter ved siden av. */
  private static FORSPRANG_MS = 1500;

  constructor(dataDir: string, private run: Runner = defaultRunner, private arbeider: YtOppslag | null = null, private pakk: Pakker = ffmpegPakker) {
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
    this.blocked.clear();
  }

  /** YouTube endrer seg ofte; yt-dlp oppdaterer seg selv (i Docker-bildet eies fila av node-brukeren). */
  async update(): Promise<void> {
    try { await this.run(['-U']); } catch { /* ikke kritisk */ }
    this.arbeider?.omstart();
  }

  async version(): Promise<string | null> {
    try { return (await this.run(['--version'])).trim(); } catch { return null; }
  }

  forget(videoId: string) { this.cache.delete(videoId); }

  /** Gjør yt-dlp klar i minnet, så den første sangen også starter raskt. */
  start() { this.arbeider?.start(); }
  stopp() { this.arbeider?.stopp(); }

  /** Siste feil fra yt-dlp (vises i innstillingene, så du ser hvorfor YouTube ikke spiller). */
  lastError: { at: string; message: string } | null = null;
  private downloads = new Map<string, Promise<string>>();
  private get cacheDir() { return join(dirname(this.cookiesFile), 'yt-cache'); }

  /** Allerede lastet ned? (filsti eller null) */
  cached(videoId: string): string | null {
    const dir = this.cacheDir;
    if (!existsSync(dir)) return null;
    const filer = readdirSync(dir).filter((x) => x.startsWith(`${videoId}.`) && !x.endsWith('.part'));
    const beste = filer.find((x) => !x.includes('.rask.'));
    if (beste) return join(dir, beste);
    const rask = filer[0] && join(dir, filer[0]);
    if (!rask) return null;
    // Fra det raske oppslaget (rundt 130 kbps). Med Premium-konto hentes sangen på nytt i beste kvalitet neste gang.
    if (this.hasCookies() && Date.now() - statSync(rask).mtimeMs > 6 * 3600_000) return null;
    return rask;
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

  /** YouTube struper én lang forespørsel, men ikke små biter. Derfor hentes sangen i biter, flere om gangen. */
  private static BIT = 512 * 1024;
  private static SAMTIDIG = 6;
  /** Større enn dette (rundt 15 minutter) strømmes: da tar det for lang tid å hente alt først. */
  private static MAKS_FIL = 16 * 1024 * 1024;
  /** Så lenge får fila på seg før strømmen brukes i stedet. */
  private static FIL_FRIST_MS = 2_000;
  private filer = new Map<string, Promise<string | null>>();
  private valg = new Map<string, Promise<string | null>>();
  /** Sanger som strømmes nå (sist spurt). Byttes strømmen med en fil midt i sangen, stemmer ikke plassene i den. */
  private strommes = new Map<string, number>();

  /** Fila skal ikke brukes når spilleren alt har begynt på strømmen. */
  strommer(videoId: string): boolean {
    const sist = this.strommes.get(videoId);
    if (!sist || Date.now() - sist > 3600_000) { this.strommes.delete(videoId); return false; }
    this.strommes.set(videoId, Date.now());
    return true;
  }

  /** Hele sangen som vanlig m4a, eller null når den er for lang eller ikke lot seg hente slik. */
  hentFil(videoId: string, a: ResolvedAudio): Promise<string | null> {
    const hit = this.cached(videoId);
    if (hit) return Promise.resolve(hit);
    if (a.ext !== 'm4a') return Promise.resolve(null);
    const inflight = this.filer.get(videoId);
    if (inflight) return inflight;
    const p = this.hentBiter(videoId, a).catch(() => null).finally(() => this.filer.delete(videoId));
    this.filer.set(videoId, p);
    return p;
  }

  private async hentBiter(videoId: string, a: ResolvedAudio): Promise<string | null> {
    const { BIT, SAMTIDIG, MAKS_FIL } = YouTubeAudio;
    const ctrl = new AbortController();
    const signal = AbortSignal.any([ctrl.signal, AbortSignal.timeout(30_000)]);
    const bit = async (fra: number, til: number) => {
      const res = await fetch(a.url, { headers: { ...a.headers, Range: `bytes=${fra}-${til}` }, signal });
      const omrade = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(res.headers.get('content-range') ?? '');
      if (res.status !== 206 || !omrade || Number(omrade[1]) !== fra) {
        res.body?.cancel().catch(() => undefined);
        throw new Error(`YouTube svarte ${res.status}`);
      }
      const data = Buffer.from(await res.arrayBuffer());
      if (data.length !== Number(omrade[2]) - fra + 1) throw new Error('Biten kom ikke hel fram');
      return { data, total: Number(omrade[3]) };
    };
    const raa = join(this.cacheDir, `${videoId}.raa.part`);
    const ny = join(this.cacheDir, `${videoId}.ny.part`);
    try {
      const forste = await bit(0, BIT - 1);
      if (forste.total > MAKS_FIL) return null;
      mkdirSync(this.cacheDir, { recursive: true });
      this.prune();
      const fil = await open(raa, 'w');
      try {
        await fil.write(forste.data, 0, forste.data.length, 0);
        let neste = forste.data.length;
        await Promise.all(Array.from({ length: SAMTIDIG }, async () => {
          while (neste < forste.total) {
            const fra = neste;
            const til = Math.min(fra + BIT, forste.total) - 1;
            neste = til + 1;
            const { data } = await bit(fra, til);
            if (data.length !== til - fra + 1) throw new Error('Biten var for kort');
            await fil.write(data, 0, data.length, fra);
          }
        }).map((p) => p.catch((e: unknown) => { ctrl.abort(); throw e; })));
      } finally {
        await fil.close();
      }
      await this.pakk(raa, ny);
      const ferdig = join(this.cacheDir, `${videoId}${a.rask ? '.rask' : ''}.m4a`);
      renameSync(ny, ferdig);
      return ferdig;
    } finally {
      rmSync(raa, { force: true });
      rmSync(ny, { force: true });
    }
  }

  /**
   * Fila når den er klar innen fristen, ellers null: da skal strømmen brukes, og den brukes til sangen er ferdig.
   * Spilleren spør flere ganger samtidig, og alle må få samme svar.
   */
  filEllerStrom(videoId: string, a: ResolvedAudio): Promise<string | null> {
    if (this.strommer(videoId)) return Promise.resolve(null);
    const inflight = this.valg.get(videoId);
    if (inflight) return inflight;
    let vakt: NodeJS.Timeout;
    const p = Promise.race([
      this.hentFil(videoId, a),
      new Promise<null>((ok) => { vakt = setTimeout(() => ok(null), YouTubeAudio.FIL_FRIST_MS); }),
    ]).then((fil) => {
      if (!fil) this.strommes.set(videoId, Date.now());
      return fil;
    }).finally(() => { clearTimeout(vakt); this.valg.delete(videoId); });
    this.valg.set(videoId, p);
    return p;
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
    if (await this.spillbar(videoId)) return 'stream';
    await this.download(videoId);
    return 'file';
  }

  /** Lydstrømmen, prøvd mot YouTube. Null når den ikke kan sendes videre: da må lyden lastes ned. */
  async spillbar(videoId: string): Promise<ResolvedAudio | null> {
    if (this.blocked.has(videoId)) return null;
    for (let i = 0; i < 2; i++) {
      try {
        const a = await this.resolve(videoId);
        const res = await fetch(a.url, { headers: { ...a.headers, Range: 'bytes=0-1' }, signal: AbortSignal.timeout(8000) });
        res.body?.cancel().catch(() => undefined);
        if ((res.ok || res.status === 206) && a.ext !== 'webm') return a;
        if (this.avvis(videoId, a)) continue;
      } catch { /* må lastes ned */ }
      break;
    }
    this.block(videoId);
    return null;
  }

  /** YouTube avviste strømmen. Kom den fra det raske oppslaget, er det verdt å prøve det vanlige (svarer true). */
  avvis(videoId: string, a: ResolvedAudio): boolean {
    if (this.cache.get(videoId) === a) this.cache.delete(videoId);
    if (!a.rask) return false;
    this.utenRask.add(videoId);
    return true;
  }

  private utenRask = new Set<string>();
  /** Svikter det raske oppslaget mange ganger på rad, får det hvile litt, så vi ikke maser på YouTube. */
  private raskFeil = 0;
  private raskHviler = 0;
  private fulle = new Map<string, Promise<ResolvedAudio>>();

  private gyldig(videoId: string): ResolvedAudio | null {
    const hit = this.cache.get(videoId);
    return hit && hit.expiresAt > Date.now() + 5 * 60_000 ? hit : null;
  }

  /** Den første som svarer, gjelder. Byttes strømmen midt i en sang, stemmer ikke spolingen lenger. */
  private husk(videoId: string, r: ResolvedAudio): ResolvedAudio {
    const hit = this.gyldig(videoId);
    if (hit) return hit;
    this.cache.set(videoId, r);
    return r;
  }

  /**
   * Finn strømmen på forhånd (neste i køen). Med Premium-konto brukes det vanlige oppslaget, som gir beste kvalitet:
   * her har vi tid til å vente.
   */
  async varm(videoId: string): Promise<void> {
    if (!/^[\w-]{11}$/.test(videoId) || this.cached(videoId) || this.blocked.has(videoId) || this.gyldig(videoId)) return;
    const a = await (this.hasCookies() ? this.full(videoId) : this.resolve(videoId));
    // Hent sangen også, så den ligger klar når den skal spilles.
    void this.hentFil(videoId, a);
  }

  /** Lydstrømmen til en sang. Det raske oppslaget prøves først; det vanlige tar over når det svikter eller er tregt. */
  async resolve(videoId: string): Promise<ResolvedAudio> {
    if (!/^[\w-]{11}$/.test(videoId)) throw new HttpError(400, 'Ugyldig YouTube-id');
    const hit = this.gyldig(videoId);
    if (hit) return hit;
    if (!this.arbeider?.klar || this.utenRask.has(videoId) || Date.now() < this.raskHviler) return this.full(videoId);
    const inflight = this.pending.get(videoId);
    if (inflight) return inflight;
    const p = new Promise<ResolvedAudio>((ok, nei) => {
      let startet = false;
      const vanlig = () => { if (!startet) { startet = true; this.full(videoId).then(ok, nei); } };
      const vakt = setTimeout(vanlig, YouTubeAudio.FORSPRANG_MS);
      this.fraArbeider(videoId, 'rask').then(
        (r) => { clearTimeout(vakt); this.raskFeil = 0; ok(this.husk(videoId, r)); },
        () => {
          clearTimeout(vakt);
          if (++this.raskFeil >= 5) { this.raskFeil = 0; this.raskHviler = Date.now() + 10 * 60_000; }
          vanlig();
        },
      );
    }).finally(() => this.pending.delete(videoId));
    this.pending.set(videoId, p);
    return p;
  }

  private async fraArbeider(videoId: string, maate: YtMaate): Promise<ResolvedAudio> {
    const s = await this.arbeider!.slaaOpp(videoId, maate, maate === 'full' && this.hasCookies() ? this.cookiesFile : null);
    // Uten Premium kan YouTube kreve noen sekunders ventetid. Spør vi før, blir strømmen avvist.
    const vent = Math.min((s.klar ?? 0) * 1000 - Date.now(), 20_000);
    if (vent > 0) await new Promise((r) => setTimeout(r, vent));
    return this.somLyd(s.url, s.ext, s.abr, s.headers, maate === 'rask');
  }

  private somLyd(url: string | undefined, ext: string | null | undefined, abr: number | null, alle: Record<string, string>, rask = false): ResolvedAudio {
    if (!url?.startsWith('http')) throw new HttpError(502, 'YouTube Music ga ingen lydstrøm');
    const headers = Object.fromEntries(Object.entries(alle).filter(([k]) => /^(user-agent|referer|origin)$/i.test(k)));
    const exp = Number(new URL(url).searchParams.get('expire')) * 1000;
    return { url, ext: ext || 'm4a', abr: abr || null, headers, expiresAt: exp > Date.now() ? exp : Date.now() + 4 * 3600_000, ...(rask ? { rask } : {}) };
  }

  /** Kvaliteten (kbps) kontoen gir, uten å røre strømmen som alt er i bruk. */
  async maalKonto(videoId: string): Promise<number | null> {
    const foer = this.cache.get(videoId);
    this.cache.delete(videoId);
    try { return (await this.full(videoId)).abr; } finally { if (foer) this.cache.set(videoId, foer); }
  }

  /** Det vanlige oppslaget: med kontoen din når cookies er lagt inn. */
  full(videoId: string): Promise<ResolvedAudio> {
    const inflight = this.fulle.get(videoId);
    if (inflight) return inflight;
    const p = (async () => {
      try {
        if (this.arbeider?.klar) {
          try {
            return this.husk(videoId, await this.fraArbeider(videoId, 'full'));
          } catch (err) {
            if (!(err instanceof ArbeiderBorte)) throw err;
          }
        }
        return this.husk(videoId, await this.medKommando(videoId));
      } catch (err) {
        this.lastError = { at: new Date().toISOString(), message: (err as Error).message };
        throw err instanceof HttpError ? err : new HttpError(502, `YouTube Music: ${(err as Error).message}`);
      }
    })().finally(() => this.fulle.delete(videoId));
    this.fulle.set(videoId, p);
    return p;
  }

  private async medKommando(videoId: string): Promise<ResolvedAudio> {
    const out = await this.run([
      '--no-playlist', '--no-warnings', '--no-progress',
      '-f', 'bestaudio[ext=m4a]/bestaudio[acodec^=mp4a]/bestaudio',
      '--js-runtimes', 'node',
      '-O', '%(url)s', '-O', '%(ext)s', '-O', '%(abr)s', '-O', '%(http_headers)j',
      ...(this.hasCookies() ? ['--cookies', this.cookiesFile] : []),
      `https://music.youtube.com/watch?v=${videoId}`,
    ]);
    const [url, ext, abr, hdr] = out.trim().split('\n');
    let headers: Record<string, string> = {};
    try { headers = JSON.parse(hdr ?? '{}') as Record<string, string>; } catch { /* ingen */ }
    return this.somLyd(url, ext, Number(abr), headers);
  }
}
