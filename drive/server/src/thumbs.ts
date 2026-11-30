import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import type { AppConfig } from './config.js';
import { canThumb } from './mime.js';
import type { FileRow } from './store.js';

/**
 * Miniatyrer (webp) i /data/cache/thumbs. Bilder med sharp, video med ffmpeg (et bilde fra starten),
 * PDF med pdftoppm (første side). Lages første gang de trengs og ligger til etag endres.
 */
export const THUMB_SIZES = [256, 1024] as const;

function run(cmd: string, args: string[], timeoutMs = 30_000): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'ignore'] });
    const chunks: Buffer[] = [];
    const t = setTimeout(() => p.kill('SIGKILL'), timeoutMs);
    p.stdout.on('data', (c: Buffer) => chunks.push(c));
    p.on('error', (e) => {
      clearTimeout(t);
      reject(e);
    });
    p.on('close', (code) => {
      clearTimeout(t);
      if (code === 0) resolve(Buffer.concat(chunks));
      else reject(new Error(`${cmd} avsluttet med ${code}`));
    });
  });
}

export class Thumbs {
  private running = 0;
  private queue: (() => void)[] = [];
  private inflight = new Map<string, Promise<string | null>>();

  constructor(private config: AppConfig, private maxParallel = 2) {}

  private dir() {
    return join(this.config.dataDir, 'cache', 'thumbs');
  }

  file(row: FileRow, size: number) {
    return join(this.dir(), row.id.slice(0, 2), `${row.id}-${size}-${row.etag.slice(0, 16)}.webp`);
  }

  private async slot<T>(fn: () => Promise<T>): Promise<T> {
    if (this.running >= this.maxParallel) await new Promise<void>((r) => this.queue.push(r));
    this.running++;
    try {
      return await fn();
    } finally {
      this.running--;
      this.queue.shift()?.();
    }
  }

  /** Gir stien til miniatyren, eller null hvis den ikke kan lages. */
  async get(row: FileRow, absPath: string, size: number): Promise<string | null> {
    if (row.type !== 'file' || !canThumb(row.mime)) return null;
    const out = this.file(row, size);
    if (existsSync(out)) return out;
    const fail = `${out}.feil`;
    if (existsSync(fail)) return null;
    let p = this.inflight.get(out);
    if (!p) {
      p = this.slot(() => this.make(row, absPath, size, out)).finally(() => this.inflight.delete(out));
      this.inflight.set(out, p);
    }
    return p;
  }

  private async make(row: FileRow, absPath: string, size: number, out: string): Promise<string | null> {
    await mkdir(join(this.dir(), row.id.slice(0, 2)), { recursive: true });
    try {
      let input: Buffer | string = absPath;
      const mime = row.mime ?? '';
      if (mime.startsWith('video/')) {
        input = await run('ffmpeg', ['-v', 'error', '-ss', '1', '-i', absPath, '-frames:v', '1', '-vf', `scale=${size}:-2`, '-f', 'image2pipe', '-vcodec', 'png', 'pipe:1']).catch(() =>
          run('ffmpeg', ['-v', 'error', '-i', absPath, '-frames:v', '1', '-vf', `scale=${size}:-2`, '-f', 'image2pipe', '-vcodec', 'png', 'pipe:1']),
        );
        if (!input.length) throw new Error('ingen bilder i videoen');
      } else if (mime === 'application/pdf') {
        // pdftoppm skriver til en fil (utdata til stdout virker ikke i alle versjoner).
        const prefix = `${out}.pdf`;
        try {
          await run('pdftoppm', ['-png', '-f', '1', '-l', '1', '-singlefile', '-scale-to', String(size), absPath, prefix]);
          input = await readFile(`${prefix}.png`);
        } finally {
          await rm(`${prefix}.png`, { force: true });
        }
      }
      const buf = await sharp(input, { failOn: 'none', limitInputPixels: 268_402_689, density: mime === 'image/svg+xml' ? 150 : undefined })
        .rotate()
        .resize(size, size, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: size > 300 ? 82 : 72 })
        .toBuffer();
      await writeFile(out, buf);
      return out;
    } catch {
      // Husk at det ikke gikk, så vi ikke prøver på nytt for hver forespørsel (ny etag gir nytt forsøk).
      await writeFile(`${out}.feil`, '').catch(() => undefined);
      return null;
    }
  }

  async remove(row: FileRow) {
    for (const s of THUMB_SIZES) await rm(this.file(row, s), { force: true });
  }

  /** Brukes av testene for å sjekke at en fil er en webp. */
  static async isWebp(path: string) {
    const b = await readFile(path);
    return b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP';
  }
}
