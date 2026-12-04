// «Legg til temasang …»: sjekker i nettleseren før noe sendes (serveren sjekker det samme, docs/API.md «Temamusikk»).

export const THEME_MAX_MB = 30;
export const THEME_MAX_BYTES = THEME_MAX_MB * 1024 * 1024;
export const THEME_EXTENSIONS = ['mp3', 'm4a', 'ogg', 'oga', 'opus', 'flac', 'wav'];
export const THEME_ACCEPT = ['audio/*', ...THEME_EXTENSIONS.map((e) => `.${e}`)].join(',');
export const THEME_FORMATS = 'mp3, m4a, ogg, opus, flac eller wav';

const extOf = (name: string) => (name.split(/[?#]/)[0]!.match(/\.([a-z0-9]+)$/i)?.[1] ?? '').toLowerCase();

/** Hvorfor filen ikke kan brukes, eller null. */
export function themeFileProblem(file: { name: string; type: string; size: number }): string | null {
  const ext = extOf(file.name);
  if (!file.type.startsWith('audio/') && !THEME_EXTENSIONS.includes(ext)) return `Velg en lydfil (${THEME_FORMATS})`;
  if (file.type.startsWith('audio/') && ext && !THEME_EXTENSIONS.includes(ext)) return `Skjold tar imot ${THEME_FORMATS}`;
  if (file.size > THEME_MAX_BYTES) return `Lydfilen er for stor (maks ${THEME_MAX_MB} MB)`;
  if (!file.size) return 'Filen er tom';
  return null;
}

/** Strømmetjenester der lenken er en nettside, ikke en lydfil (Skjold laster aldri ned derfra). */
const STREAMING = /(^|\.)(youtube\.com|youtu\.be|music\.youtube\.com|spotify\.com|soundcloud\.com|tiktok\.com|vimeo\.com|deezer\.com|tidal\.com|music\.apple\.com)$/i;

/** Hvorfor lenken ikke kan brukes, eller null. */
export function themeUrlProblem(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return 'Skriv inn en hel adresse som begynner med https://';
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return 'Bare http- og https-lenker';
  if (STREAMING.test(u.hostname)) return 'Skjold henter ikke fra strømmetjenester. Last opp en fil du har, eller lim inn en direkte lenke til selve lydfilen.';
  return null;
}
