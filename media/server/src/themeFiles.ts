/**
 * «Legg til temasang …» (docs/API.md «Temamusikk»): lagrer en temasang som administratoren laster opp eller lenker til,
 * som `theme.<endelse>` i mappen til serien eller filmen. Både Jellyfin og den innebygde motoren finner den der selv.
 *
 * Felles for begge motorene: sjekk av lydfilen (de første bytene, ikke bare Content-Type), henting fra en direkte lenke
 * (samme vern som bildene i metadata-redigeringen: bare http(s), ingen private adresser, grense og tidsavbrudd),
 * skrivetilgang (tydelig 409 når mappen er skrivebeskyttet), sikkerhetskopi av den gamle sangen og fjerning.
 * Skjold henter aldri fra YouTube eller andre tjenester: bare filer administratoren laster opp, eller en direkte lenke
 * til en lydfil som administratoren selv gir.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { HttpError } from './util/misc.js';
import { fetchRemoteFile, parseImageUrl } from './util/remoteImage.js';

export const THEME_UPLOAD_MAX_BYTES = 30 * 1024 * 1024;
export const THEME_UPLOAD_MB = Math.round(THEME_UPLOAD_MAX_BYTES / 1024 / 1024);
/** Formatene Skjold tar imot (og lagrer som `theme.<endelse>`) */
export const THEME_UPLOAD_EXTENSIONS = ['mp3', 'm4a', 'ogg', 'opus', 'flac', 'wav'] as const;
export type ThemeExt = (typeof THEME_UPLOAD_EXTENSIONS)[number];
const FORMATS = 'mp3, m4a, ogg, opus, flac eller wav';

/** Alle `theme.<lyd>` som Jellyfin kan finne direkte i mappen (byttes ut eller fjernes sammen). */
const ROOT_THEME = /^theme\.(mp3|m4a|aac|ogg|oga|opus|flac|wav|wma)$/i;

/** Kjenner igjen lydformatet på de første bytene. */
export function sniffAudio(b: Buffer): ThemeExt | null {
  if (b.length < 12) return null;
  const ascii = (a: number, z: number) => b.subarray(a, z).toString('latin1');
  if (ascii(0, 3) === 'ID3') return 'mp3';
  // MPEG-ramme (ikke ADTS/AAC, der lag-bitene er 00)
  if (b[0] === 0xff && (b[1]! & 0xe0) === 0xe0 && (b[1]! & 0x06) !== 0) return 'mp3';
  if (ascii(0, 4) === 'fLaC') return 'flac';
  if (ascii(0, 4) === 'OggS') return b.subarray(0, 128).includes('OpusHead') ? 'opus' : 'ogg';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE') return 'wav';
  if (ascii(4, 8) === 'ftyp') return 'm4a';
  return null;
}

/** Endelsen i et filnavn eller en adresse, når det er et format Skjold tar imot. */
export function audioExtOf(name: string | null | undefined): ThemeExt | null {
  const ext = path.extname(String(name ?? '').split(/[?#]/)[0]!).slice(1).toLowerCase();
  if (ext === 'oga') return 'ogg';
  return (THEME_UPLOAD_EXTENSIONS as readonly string[]).includes(ext) ? (ext as ThemeExt) : null;
}

/** Sjekker en opplastet eller hentet fil. Gir endelsen den skal lagres med. */
export function checkThemeAudio(bytes: Buffer): ThemeExt {
  if (!bytes.length) throw new HttpError(400, 'Filen er tom');
  if (bytes.length > THEME_UPLOAD_MAX_BYTES) throw new HttpError(413, `Lydfilen er for stor (maks ${THEME_UPLOAD_MB} MB)`);
  const ext = sniffAudio(bytes);
  if (!ext) throw new HttpError(400, `Filen er ikke en lydfil Skjold kan bruke (${FORMATS}).`);
  return ext;
}

/** Content-Type-ene som kan være lyd når adressen har en lydendelse (filtjenester sender ofte octet-stream). */
const MAYBE_AUDIO = new Set(['', 'application/octet-stream', 'binary/octet-stream', 'application/ogg', 'video/mp4', 'video/ogg', 'video/webm', 'application/x-download', 'application/download', 'application/force-download']);

/** Henter en lydfil fra en direkte lenke administratoren har gitt. */
export async function fetchThemeAudio(raw: unknown): Promise<{ bytes: Buffer; ext: ThemeExt }> {
  if (typeof raw !== 'string' || !raw.trim()) throw new HttpError(400, 'Lim inn en lenke til en lydfil');
  const r = await fetchRemoteFile(parseImageUrl(raw), {
    maxBytes: THEME_UPLOAD_MAX_BYTES,
    timeoutMs: 20_000,
    totalMs: 90_000,
    accept: 'audio/*, application/ogg;q=0.9, */*;q=0.1',
    what: 'lydfilen',
    tooBig: `Lydfilen er for stor (maks ${THEME_UPLOAD_MB} MB)`,
    check: (ct, url) => {
      if (ct.startsWith('audio/') || ct === 'application/ogg') return null;
      if (MAYBE_AUDIO.has(ct) && audioExtOf(url.pathname)) return null;
      return `Lenken peker ikke til en lydfil (${ct || 'ukjent type'}). Bruk en direkte lenke til selve lydfilen (${FORMATS}), ikke til en nettside.`;
    },
  });
  return { bytes: r.bytes, ext: checkThemeAudio(r.bytes) };
}

/* ───────────── Mappen */

export type ThemeOwnerWord = 'serien' | 'filmen';

/** For testene: skrivesjekken (root kommer forbi chmod, men ikke en skrivebeskyttet montering). */
export const themeFileDeps = {
  checkWritable: (dir: string) => fs.accessSync(dir, fs.constants.W_OK),
};

const isWriteDenied = (e: any) => e?.code === 'EROFS' || e?.code === 'EACCES' || e?.code === 'EPERM';

function writeDenied(e: any, kind: ThemeOwnerWord, shown: string): HttpError {
  const why = e?.code === 'EROFS' ? 'Mediemappen er montert skrivebeskyttet' : 'Skjold har ikke skrivetilgang til mappen';
  return new HttpError(409, `Skjold får ikke skrive i mappen til ${kind} (${shown}). ${why} – legg theme.mp3 der selv, eller gi Skjold skrivetilgang.`);
}

export const folderMissing = (kind: ThemeOwnerWord, shown: string) =>
  `Skjold finner ikke mappen til ${kind} (${shown}). Mediemappen er ikke montert i Skjold – legg theme.mp3 der selv, eller monter mappen i Skjold (samme sti som i Jellyfin, eller SKJOLD_PATH_MAP).`;

/** Hvorfor Skjold ikke kan skrive i mappen (norsk), eller null når det går. Endrer ingenting. */
export function folderProblem(dir: string | null, kind: ThemeOwnerWord, shown: string): string | null {
  if (!dir) return folderMissing(kind, shown);
  try {
    if (!fs.statSync(dir).isDirectory()) return folderMissing(kind, shown);
  } catch {
    return folderMissing(kind, shown);
  }
  try {
    themeFileDeps.checkWritable(dir);
  } catch (e) {
    if (isWriteDenied(e)) return writeDenied(e, kind, shown).message;
    throw e;
  }
  return null;
}

/** `theme.*` direkte i mappen (ikke `theme-music/`, ikke sikkerhetskopier). */
export function rootThemeFiles(dir: string | null): string[] {
  if (!dir) return [];
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isFile() && ROOT_THEME.test(e.name))
      .map((e) => e.name)
      .sort();
  } catch {
    return [];
  }
}

export interface SavedTheme {
  /** `theme.mp3` osv. */
  file: string;
  /** Den gamle sangen, flyttet til `theme.<endelse>.bak` (null når det ikke var noen) */
  backup: string | null;
}

/**
 * Lagrer sangen som `theme.<ext>` i mappen. En gammel `theme.*` flyttes til `theme.<endelse>.bak` (den forrige
 * sikkerhetskopien byttes ut), så Jellyfin bare ser den nye. Filen får samme eier som mappen (Unraid: nobody:users).
 */
export function saveThemeFile(dir: string | null, shown: string, kind: ThemeOwnerWord, bytes: Buffer, ext: ThemeExt): SavedTheme {
  const problem = folderProblem(dir, kind, shown);
  if (problem) throw new HttpError(409, problem);
  const target = `theme.${ext}`;
  const tmp = path.join(dir!, `.skjold-theme-${crypto.randomBytes(4).toString('hex')}.tmp`);
  try {
    fs.writeFileSync(tmp, bytes, { flag: 'wx' });
  } catch (e) {
    if (isWriteDenied(e)) throw writeDenied(e, kind, shown);
    throw e;
  }
  try {
    const old = rootThemeFiles(dir);
    let backup: string | null = null;
    for (const name of old) {
      fs.renameSync(path.join(dir!, name), path.join(dir!, `${name}.bak`));
      if (!backup || name.toLowerCase() === target) backup = `${name}.bak`;
    }
    const file = path.join(dir!, target);
    fs.renameSync(tmp, file);
    try {
      const st = fs.statSync(dir!);
      fs.chownSync(file, st.uid, st.gid);
    } catch {
      /* ikke root: filen tilhører Skjold-brukeren */
    }
    return { file: target, backup };
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    if (isWriteDenied(e)) throw writeDenied(e, kind, shown);
    throw e;
  }
}

/** Fjerner `theme.*` direkte i mappen. Gir navnene som ble fjernet (tom liste når det ikke lå noen der). */
export function removeThemeFiles(dir: string | null, shown: string, kind: ThemeOwnerWord): string[] {
  const names = rootThemeFiles(dir);
  if (!names.length) return [];
  const problem = folderProblem(dir, kind, shown);
  if (problem) throw new HttpError(409, problem);
  for (const name of names) {
    try {
      fs.rmSync(path.join(dir!, name));
    } catch (e) {
      if (isWriteDenied(e)) throw writeDenied(e, kind, shown);
      throw e;
    }
  }
  return names;
}

/** Feilen når det finnes en sang, men ikke som `theme.*` i mappen (f.eks. i `theme-music/`). */
export const notInFolder = (kind: ThemeOwnerWord, shown: string) =>
  `Temasangen ligger ikke som theme.* i mappen til ${kind} (${shown}), f.eks. i undermappen theme-music/. Skjold fjerner bare theme.mp3 og lignende direkte i mappen – fjern den andre selv.`;

/** Leser opplastingen (rå lyd i kroppen) eller lenken ({ url }) fra en forespørsel. */
export async function themeFromRequest(body: unknown): Promise<{ bytes: Buffer; ext: ThemeExt }> {
  if (Buffer.isBuffer(body)) return { bytes: body, ext: checkThemeAudio(body) };
  throw new HttpError(415, `Send lydfilen som audio/* (${FORMATS})`);
}
