// Podme-episoder som kommer som HLS med mange småbiter, settes sammen til én m4a-fil med ffmpeg.
// Filen ligger i en mellomlagring, så spilleren kan hoppe fram og tilbake (Range) og neste avspilling går rett på.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const DAGER = 7;
const pågår = new Map<string, Promise<string>>();

export type Remux = (url: string, out: string) => Promise<void>;

/** ffmpeg: hent HLS-lista og skriv lyden til én mp4-fil (uten omkoding). */
export const ffmpegRemux: Remux = (url, out) => new Promise((resolve, reject) => {
  const ffmpeg = process.env.KLANG_FFMPEG || 'ffmpeg';
  const p = spawn(ffmpeg, ['-nostdin', '-loglevel', 'error', '-y', '-user_agent', 'Skjold Musikk/1.0 (podcast)', '-i', url,
    '-vn', '-c:a', 'copy', '-movflags', '+faststart', '-f', 'mp4', out], { stdio: ['ignore', 'ignore', 'pipe'] });
  let err = '';
  const timer = setTimeout(() => p.kill('SIGKILL'), 10 * 60_000);
  p.stderr.on('data', (c: Buffer) => { err = (err + c.toString()).slice(-400); });
  p.on('error', (e) => { clearTimeout(timer); reject(e); });
  p.on('close', (code) => { clearTimeout(timer); code === 0 ? resolve() : reject(new Error(`ffmpeg: ${err.trim() || `avsluttet med ${code}`}`)); });
});

/** Rydd bort filer som er eldre enn en uke. */
function rydd(dir: string) {
  const grense = Date.now() - DAGER * 86400_000;
  for (const f of readdirSync(dir)) {
    try { if (statSync(join(dir, f)).mtimeMs < grense) rmSync(join(dir, f), { force: true }); } catch { /* borte allerede */ }
  }
}

/** Stien til episoden som én m4a-fil. Lages første gang (samme episode lages bare én gang om gangen). */
export function podmeFil(dir: string, id: number, hlsUrl: string, remux: Remux = ffmpegRemux): Promise<string> {
  const fil = join(dir, `${id}.m4a`);
  if (existsSync(fil)) return Promise.resolve(fil);
  const gml = pågår.get(fil);
  if (gml) return gml;
  const jobb = (async () => {
    mkdirSync(dir, { recursive: true });
    rydd(dir);
    const tmp = `${fil}.${process.pid}.tmp`;
    try {
      await remux(hlsUrl, tmp);
      renameSync(tmp, fil);
      return fil;
    } finally {
      rmSync(tmp, { force: true });
    }
  })().finally(() => pågår.delete(fil));
  pågår.set(fil, jobb);
  return jobb;
}
