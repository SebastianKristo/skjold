/**
 * Bøkene i Skjold Musikk: lydbøker og e-bøker fra mappene på serveren (KLANG_LYDBOK_DIR, KLANG_EBOK_DIR) og,
 * valgfritt, fra Audiobookshelf. Fremdriften lagres per bruker i databasen, så den følger brukeren mellom enheter.
 */
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { Db } from '../db.js';
import { Audiobookshelf, isAbsId } from './abs.js';
import { EBOOK_EXT, audioBookId, eBookId, groupAudioFiles, readAudioBook, readEBook, signature, walk } from './scan.js';
import type { AudioBook, BookProgress, EBook } from './types.js';

type FetchLike = typeof fetch;

export interface BooksOptions {
  db: Db;
  dataDir: string;
  /** Mappa med lydbøker (én mappe per bok). */
  audioDir?: string;
  /** Mappa med e-bøker (.epub, .pdf, .cbz). */
  ebookDir?: string;
  /** Audiobookshelf fra miljøvariabler (kan endres i appen). */
  absUrl?: string;
  absToken?: string;
  fetch?: FetchLike;
  log?: (m: string) => void;
}

/**
 * Sti under en rot, uten å slippe ut av den: ingen «..», ingen absolutte stier, og heller ikke via symbolske lenker.
 * Gir null når stien ikke er trygg.
 */
export function safeJoin(root: string, rel: string): string | null {
  if (!rel || rel.includes('\0') || isAbsolute(rel) || /^[a-z]:/i.test(rel)) return null;
  if (rel.split(/[\\/]+/).some((s) => s === '..')) return null;
  const base = resolve(root);
  const full = resolve(base, rel);
  if (full !== base && !full.startsWith(base + sep)) return null;
  try {
    const realBase = realpathSync(base);
    const real = realpathSync(full);
    const r = relative(realBase, real);
    if (r.startsWith('..') || isAbsolute(r)) return null;
    return real;
  } catch {
    return null;
  }
}

interface Index { audiobooks: AudioBook[]; ebooks: EBook[]; scannedAt: string | null }

export class Books {
  private index: Index = { audiobooks: [], ebooks: [], scannedAt: null };
  private abs: { audiobooks: AudioBook[]; ebooks: EBook[]; error: string | null; at: number } = { audiobooks: [], ebooks: [], error: null, at: 0 };
  private absDetail = new Map<string, { at: number; book: AudioBook }>();
  private scanning: Promise<ScanResult> | null = null;
  readonly coverDir: string;
  private indexFile: string;

  constructor(private o: BooksOptions) {
    const dir = join(o.dataDir, 'boker');
    this.coverDir = join(dir, 'omslag');
    mkdirSync(this.coverDir, { recursive: true });
    this.indexFile = join(dir, 'indeks.json');
    try {
      this.index = { ...this.index, ...JSON.parse(readFileSync(this.indexFile, 'utf8')) };
    } catch {
      // første gang
    }
    o.db.sql.exec(`
      CREATE TABLE IF NOT EXISTS book_progress (
        user_id INTEGER NOT NULL,
        book_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        position_sec REAL,
        duration_sec REAL,
        cfi TEXT,
        percent REAL NOT NULL DEFAULT 0,
        completed INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, book_id)
      );
    `);
  }

  /** Mappene teller bare når de finnes (Docker-imaget peker på /boker/lyd og /boker/ebok, som bare finnes når de er koblet til). */
  get audioDir() { return this.o.audioDir && existsSync(this.o.audioDir) ? this.o.audioDir : undefined; }
  get ebookDir() { return this.o.ebookDir && existsSync(this.o.ebookDir) ? this.o.ebookDir : undefined; }
  get scannedAt() { return this.index.scannedAt; }
  get isScanning() { return Boolean(this.scanning); }
  get absError() { return this.abs.error; }

  // ---------- Audiobookshelf ----------
  absSettings(): { url: string; token: string } {
    const url = this.o.db.getSetting('absUrl') ?? this.o.absUrl ?? '';
    const token = this.o.db.getSetting('absToken') ?? this.o.absToken ?? '';
    return { url: url.trim().replace(/\/+$/, ''), token: token.trim() };
  }

  absClient(): Audiobookshelf | null {
    const { url, token } = this.absSettings();
    return url && token ? new Audiobookshelf(url, token, this.o.fetch) : null;
  }

  setAbs(url?: string, token?: string) {
    if (url !== undefined) this.o.db.setSetting('absUrl', url.trim());
    if (token !== undefined) this.o.db.setSetting('absToken', token.trim());
    this.abs = { audiobooks: [], ebooks: [], error: null, at: 0 };
    this.absDetail.clear();
  }

  private async refreshAbs(force = false) {
    const c = this.absClient();
    if (!c) {
      this.abs = { audiobooks: [], ebooks: [], error: null, at: 0 };
      return;
    }
    if (!force && Date.now() - this.abs.at < 10 * 60_000) return;
    try {
      const lib = await c.library();
      this.abs = { ...lib, error: null, at: Date.now() };
    } catch (err) {
      this.abs = { ...this.abs, error: (err as Error).message, at: Date.now() };
    }
  }

  // ---------- skanning ----------
  /** Skann mappene (og Audiobookshelf). Bare én skanning om gangen; kall mens den går gir samme svar. */
  scan(): Promise<ScanResult> {
    if (!this.scanning) {
      this.scanning = this.doScan().finally(() => { this.scanning = null; });
    }
    return this.scanning;
  }

  private async doScan(): Promise<ScanResult> {
    const errors: string[] = [];
    const now = new Date().toISOString();
    const prevA = new Map(this.index.audiobooks.map((b) => [b.id, b]));
    const prevE = new Map(this.index.ebooks.map((b) => [b.id, b]));
    const audiobooks: AudioBook[] = [];
    const ebooks: EBook[] = [];
    const audioDir = this.audioDir;
    const ebookDir = this.ebookDir;
    if (audioDir) {
      const groups = groupAudioFiles(await walk(audioDir));
      for (const [key, files] of groups) {
        const sig = signature(files);
        const old = prevA.get(audioBookId(key));
        if (old && old.sig === sig) { audiobooks.push(old); continue; }
        try {
          const b = await readAudioBook(audioDir, key, files, this.coverDir, old?.addedAt ?? now);
          audiobooks.push({ ...b, sig });
        } catch (err) {
          errors.push(`${key}: ${(err as Error).message}`);
        }
      }
    }
    if (ebookDir) {
      for (const f of await walk(ebookDir)) {
        const ext = f.rel.slice(f.rel.lastIndexOf('.')).toLowerCase();
        if (!EBOOK_EXT[ext]) continue;
        const sig = signature([f]);
        const old = prevE.get(eBookId(f.rel));
        if (old && old.sig === sig) { ebooks.push(old); continue; }
        try {
          ebooks.push({ ...(await readEBook(ebookDir, f, this.coverDir, old?.addedAt ?? now)), sig });
        } catch (err) {
          errors.push(`${f.rel}: ${(err as Error).message}`);
        }
      }
    }
    this.index = { audiobooks, ebooks, scannedAt: now };
    try {
      writeFileSync(this.indexFile, JSON.stringify(this.index));
    } catch (err) {
      errors.push(`Fikk ikke lagret oversikten: ${(err as Error).message}`);
    }
    await this.refreshAbs(true);
    if (this.abs.error) errors.push(`Audiobookshelf: ${this.abs.error}`);
    if (errors.length) this.o.log?.(`Bøker: ${errors.length} feil ved skanning (${errors.slice(0, 3).join('; ')})`);
    return { audiobooks: this.audiobooks().length, ebooks: this.ebooks().length, errors };
  }

  /** Første gang: skann før vi svarer (høyst `waitMs`), ellers oppdater Audiobookshelf i bakgrunnen. */
  async ensureFresh(waitMs = 8000) {
    if (!this.index.scannedAt) {
      await Promise.race([this.scan().catch(() => undefined), new Promise((r) => setTimeout(r, waitMs))]);
    } else if (this.absClient()) {
      void this.refreshAbs();
    }
  }

  // ---------- oppslag ----------
  audiobooks(): AudioBook[] { return [...this.index.audiobooks, ...this.abs.audiobooks]; }
  ebooks(): EBook[] { return [...this.index.ebooks, ...this.abs.ebooks]; }

  /** Lydbok med deler og kapitler (fra Audiobookshelf hentes de ved behov og huskes i 10 minutter). */
  async audiobook(id: string): Promise<AudioBook | undefined> {
    if (isAbsId(id)) {
      const hit = this.absDetail.get(id);
      if (hit && Date.now() - hit.at < 10 * 60_000) return hit.book;
      const c = this.absClient();
      if (!c) return undefined;
      const book = await c.audiobook(id, this.abs.audiobooks.find((b) => b.id === id));
      this.absDetail.set(id, { at: Date.now(), book });
      return book;
    }
    return this.index.audiobooks.find((b) => b.id === id);
  }

  ebook(id: string): EBook | undefined {
    return this.ebooks().find((b) => b.id === id);
  }

  /** Den trygge stien til en fil i lydbokmappa eller e-bokmappa. */
  localFile(kind: 'lydbok' | 'ebok', rel: string): string | null {
    const root = kind === 'lydbok' ? this.audioDir : this.ebookDir;
    return root ? safeJoin(root, rel) : null;
  }

  // ---------- fremdrift ----------
  progress(userId: number): Record<string, BookProgress> {
    const rows = this.o.db.sql.prepare('SELECT book_id, position_sec, duration_sec, cfi, percent, completed, updated_at FROM book_progress WHERE user_id = ?').all(userId) as {
      book_id: string; position_sec: number | null; duration_sec: number | null; cfi: string | null; percent: number; completed: number; updated_at: string;
    }[];
    return Object.fromEntries(rows.map((r) => [r.book_id, {
      positionSec: r.position_sec ?? undefined, durationSec: r.duration_sec ?? undefined, cfi: r.cfi ?? undefined,
      percent: r.percent, completed: Boolean(r.completed), updatedAt: r.updated_at,
    }]));
  }

  saveProgress(userId: number, bookId: string, kind: 'lydbok' | 'ebok', p: { positionSec?: number; durationSec?: number; cfi?: string; percent?: number; completed?: boolean }): BookProgress {
    const dur = p.durationSec && p.durationSec > 0 ? p.durationSec : undefined;
    const pos = p.positionSec != null ? Math.max(0, p.positionSec) : undefined;
    let percent = p.percent != null ? p.percent : pos != null && dur ? pos / dur : 0;
    percent = Math.max(0, Math.min(1, Number.isFinite(percent) ? percent : 0));
    // Ferdig: sagt rett ut, eller under 30 sekunder (høyst 1 %) igjen av lydboka / siste side i e-boka.
    const completed = p.completed ?? (kind === 'lydbok' ? Boolean(dur && pos != null && pos >= dur - Math.min(30, dur * 0.01)) : percent >= 0.995);
    const now = new Date().toISOString();
    this.o.db.sql.prepare(`INSERT INTO book_progress(user_id, book_id, kind, position_sec, duration_sec, cfi, percent, completed, updated_at) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, book_id) DO UPDATE SET position_sec = excluded.position_sec, duration_sec = COALESCE(excluded.duration_sec, duration_sec),
        cfi = COALESCE(excluded.cfi, cfi), percent = excluded.percent, completed = excluded.completed, updated_at = excluded.updated_at`)
      .run(userId, bookId, kind, pos ?? null, dur ?? null, p.cfi?.slice(0, 2000) ?? null, percent, completed ? 1 : 0, now);
    return { positionSec: pos, durationSec: dur, cfi: p.cfi, percent, completed, updatedAt: now };
  }

  clearProgress(userId: number, bookId: string) {
    this.o.db.sql.prepare('DELETE FROM book_progress WHERE user_id = ? AND book_id = ?').run(userId, bookId);
  }
}

export interface ScanResult { audiobooks: number; ebooks: number; errors: string[] }
