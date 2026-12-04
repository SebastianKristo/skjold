/**
 * Temamusikk: sangen som spilles lavt i bakgrunnen på detaljsiden til en serie eller film (docs/API.md «Temamusikk»).
 *
 * Felles for begge motorene: svaret fra GET /api/items/:id/theme og mellomlageret for oppslagene.
 * Innebygd motor: `theme.mp3|m4a|ogg|flac|opus|wav` i mappen til serien/filmen, eller første lydfil i undermappen
 * `theme-music/` (samme navn som Jellyfin og Plex bruker). Episoder og sesonger bruker serien sin.
 * Jellyfin-motoren: engine/jellyfin/theme.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { get } from './db.js';
import { getSettings } from './settings.js';
import type { ItemRow } from './metadata/matcher.js';

export interface ThemeInfo {
  available: boolean;
  /** Skjold-adresse til lydfilen (med `?v=` som endres når filen endres) */
  url?: string;
  /** Tittelen på serien eller filmen sangen hører til */
  title?: string;
  /** Serien eller filmen sangen hører til (samme for alle sesonger og episoder i en serie) */
  ownerId?: string;
  /** Bare for administratorer med `?admin=1`: hvor sangen hører hjemme og om Skjold kan endre den */
  admin?: ThemeAdminInfo;
}

/** «Legg til temasang …» (web): status for administratorer. */
export interface ThemeAdminInfo {
  /** Serien eller filmen sangen hører til (sesonger og episoder bruker serien) */
  ownerId: string;
  ownerType: 'show' | 'movie';
  ownerTitle: string;
  /** Mappen til serien/filmen slik biblioteket (Jellyfin) ser den, eller null når den ikke er kjent */
  folder: string | null;
  /** `theme.*` som ligger direkte i mappen nå (den Skjold kan bytte eller fjerne) */
  file: string | null;
  /** Skjold kan skrive i mappen (legge til, bytte og fjerne) */
  canEdit: boolean;
  /** Hvorfor Skjold ikke kan endre sangen (norsk), ellers null */
  problem: string | null;
  /** Hvorfor det ikke spilles noen sang (norsk), eller null når det finnes en */
  reason: string | null;
  /** Temamusikk er på for serveren (Innstillinger › Biblioteker › Temamusikk) */
  enabled: boolean;
}

export const NO_THEME: ThemeInfo = { available: false };

export const THEME_EXTENSIONS = ['mp3', 'm4a', 'ogg', 'flac', 'opus', 'wav'] as const;
export const THEME_MIME: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  flac: 'audio/flac',
  wav: 'audio/wav',
  webm: 'audio/webm',
};
const AUDIO = new RegExp(`\\.(${THEME_EXTENSIONS.join('|')})$`, 'i');

/** Av/på for hele serveren (Innstillinger › Biblioteker › Temamusikk). */
export const themeMusicEnabled = () => getSettings().themeMusicEnabled !== false;

export const themeAudioUrl = (ownerId: string, tag: string) => `/api/items/${encodeURIComponent(ownerId)}/theme/audio?v=${encodeURIComponent(tag)}`;

export const mimeForTheme = (file: string) => THEME_MIME[path.extname(file).slice(1).toLowerCase()] ?? 'application/octet-stream';

/** Kort mellomlager for oppslag (nøkkel → verdi), så hver detaljside ikke leter på disken eller spør Jellyfin. */
export class ShortCache<T> {
  private map = new Map<string, { at: number; v: Promise<T> }>();
  constructor(private ttlMs: number, private max = 5000) {}
  get(key: string, load: () => Promise<T>): Promise<T> {
    const hit = this.map.get(key);
    if (hit && Date.now() - hit.at < this.ttlMs) return hit.v;
    const v = load();
    this.map.set(key, { at: Date.now(), v });
    v.catch(() => this.map.delete(key));
    if (this.map.size > this.max) this.map.clear();
    return v;
  }
  clear() {
    this.map.clear();
  }
}

/**
 * Temasangen i en mappe: `theme.<ext>` direkte i mappen, ellers første lydfil (alfabetisk) i `theme-music/`.
 * Store/små bokstaver spiller ingen rolle.
 */
export function findThemeFile(dir: string): string | null {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const ext of THEME_EXTENSIONS) {
    const hit = entries.find((e) => e.isFile() && e.name.toLowerCase() === `theme.${ext}`);
    if (hit) return path.join(dir, hit.name);
  }
  const sub = entries.find((e) => e.isDirectory() && e.name.toLowerCase() === 'theme-music');
  if (!sub) return null;
  try {
    const files = fs
      .readdirSync(path.join(dir, sub.name), { withFileTypes: true })
      .filter((e) => e.isFile() && AUDIO.test(e.name) && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b));
    return files[0] ? path.join(dir, sub.name, files[0]) : null;
  } catch {
    return null;
  }
}

export interface BuiltinTheme {
  file: string;
  ownerId: string;
  title: string;
  tag: string;
}

const builtinCache = new ShortCache<BuiltinTheme | null>(60_000);

/** Serien (for sesonger og episoder) eller filmen en temasang hører til. */
export function ownerOf(item: ItemRow): ItemRow | null {
  if (item.type === 'movie' || item.type === 'show') return item;
  if ((item.type === 'season' || item.type === 'episode') && item.show_id) return get<ItemRow>('SELECT * FROM items WHERE id = ?', item.show_id) ?? null;
  return null;
}

/** Temasangen til et element i den innebygde motoren, eller null. */
export function builtinTheme(item: ItemRow): Promise<BuiltinTheme | null> {
  const owner = ownerOf(item);
  if (!owner?.path) return Promise.resolve(null);
  return builtinCache.get(owner.id, async () => {
    // Filmer som ligger løst i samme mappe (f.eks. rett i biblioteksmappen) deler mappe: da vet vi ikke hvem sangen hører til.
    if (owner.type === 'movie') {
      const shared = get<{ c: number }>("SELECT COUNT(*) AS c FROM items WHERE type = 'movie' AND path = ?", owner.path)!.c;
      if (shared > 1) return null;
    }
    const file = findThemeFile(owner.path!);
    if (!file) return null;
    const st = fs.statSync(file);
    return { file, ownerId: owner.id, title: owner.title, tag: `${Math.floor(st.mtimeMs).toString(36)}${st.size.toString(36)}` };
  });
}

export function clearThemeCache() {
  builtinCache.clear();
}
