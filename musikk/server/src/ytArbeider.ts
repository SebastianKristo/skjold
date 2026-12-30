import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { delimiter, dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// yt-dlp som ligger klar i minnet (scripts/yt_arbeider.py). Da slipper vi å starte Python og yt-dlp på nytt for
// hver sang, og «rask» finner lydstrømmen med ett kall til YouTube. Virker den ikke her, bruker youtube.ts yt-dlp
// på vanlig måte.

export interface YtSvar { url: string; ext: string | null; abr: number | null; headers: Record<string, string>; /** Sekunder (epoch): YouTube slipper ikke fram før dette. */ klar: number | null }
export type YtMaate = 'rask' | 'full';
export interface YtOppslag {
  slaaOpp(videoId: string, maate: YtMaate, cookies: string | null): Promise<YtSvar>;
  /** Kan den brukes nå? */
  readonly klar: boolean;
  start(): void;
  /** Start på nytt (etter at yt-dlp er oppdatert). */
  omstart(): void;
  stopp(): void;
}

/** Arbeideren kan ikke brukes her (mangler Python eller yt-dlp, eller den stoppet). Da skal den vanlige veien prøves. */
export class ArbeiderBorte extends Error {}

const finnYtDlp = (): string | null => {
  const navn = process.env.KLANG_YTDLP ?? 'yt-dlp';
  if (isAbsolute(navn)) return existsSync(navn) ? navn : null;
  for (const d of (process.env.PATH ?? '').split(delimiter)) if (d && existsSync(join(d, navn))) return join(d, navn);
  return null;
};

export const ytArbeiderSkript = () => join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'yt_arbeider.py');

const TID: Record<YtMaate, number> = { rask: 6_000, full: 40_000 };

export class YtArbeider implements YtOppslag {
  private p: ChildProcess | null = null;
  private nr = 0;
  private venter = new Map<number, { ok: (s: YtSvar) => void; nei: (e: Error) => void; vakt: NodeJS.Timeout }>();
  /** Stopp på rad uten et eneste svar. Etter tre gir vi opp til neste omstart. */
  private feil = 0;
  private merke = 0;

  constructor(private skript = ytArbeiderSkript(), private ytdlp: () => string | null = finnYtDlp, private python = process.env.KLANG_PYTHON ?? 'python3') {}

  get klar() { return this.feil < 3 && existsSync(this.skript) && this.ytdlp() !== null; }

  start() {
    if (this.p || !this.klar) return;
    const fil = this.ytdlp()!;
    this.merke = statSync(fil).mtimeMs;
    const p = spawn(this.python, [this.skript, fil], { stdio: ['pipe', 'pipe', 'ignore'] });
    this.p = p;
    let rest = '';
    p.stdout!.setEncoding('utf8').on('data', (d: string) => {
      rest += d;
      for (let i; (i = rest.indexOf('\n')) >= 0; rest = rest.slice(i + 1)) this.lest(rest.slice(0, i));
    });
    p.stdin!.on('error', () => undefined);
    const borte = () => {
      if (this.p !== p) return;
      this.p = null;
      this.feil++;
      this.avbryt();
    };
    p.on('error', borte);
    p.on('exit', borte);
    // Skal ikke holde serveren i live når den stopper.
    p.unref();
    (p.stdout as unknown as { unref?: () => void }).unref?.();
    (p.stdin as unknown as { unref?: () => void }).unref?.();
  }

  private lest(linje: string) {
    let r: { id: number; feil?: string } & YtSvar;
    try { r = JSON.parse(linje); } catch { return; }
    this.feil = 0;
    const v = this.venter.get(r.id);
    if (!v) return;
    this.venter.delete(r.id);
    clearTimeout(v.vakt);
    if (r.feil) v.nei(new Error(r.feil));
    else v.ok({ url: r.url, ext: r.ext, abr: r.abr, headers: r.headers ?? {}, klar: r.klar });
  }

  private avbryt() {
    for (const v of this.venter.values()) { clearTimeout(v.vakt); v.nei(new ArbeiderBorte('yt-dlp stoppet')); }
    this.venter.clear();
  }

  slaaOpp(video: string, maate: YtMaate, cookies: string | null): Promise<YtSvar> {
    this.start();
    const p = this.p;
    if (!p) return Promise.reject(new ArbeiderBorte('yt-dlp kan ikke holdes klar her'));
    const id = ++this.nr;
    return new Promise((ok, nei) => {
      const vakt = setTimeout(() => { this.venter.delete(id); nei(new Error('YouTube svarte ikke i tide')); }, TID[maate]);
      this.venter.set(id, { ok, nei, vakt });
      p.stdin!.write(`${JSON.stringify({ id, video, maate, cookies })}\n`);
    });
  }

  omstart() {
    const fil = this.ytdlp();
    if (this.p && fil && statSync(fil).mtimeMs === this.merke) return;
    this.stopp();
    this.feil = 0;
    this.start();
  }

  stopp() {
    const p = this.p;
    this.p = null;
    p?.kill();
    this.avbryt();
  }
}
