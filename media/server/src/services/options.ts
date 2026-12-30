import { get, run } from '../db.js';
import { badRequest } from '../util/misc.js';

export const defaults = {
  downloads: true,
  convert: true,
  preparations: 0,
  concurrent: 0,
  daily: 0,
  diskGiB: 0,
  mbps: 0,
  email: false,
  errors: false,
  additions: false,
  ai: false,
  suggestions:false,
  model: '',
  recapModel: '',
  recaps: false,
  descriptions: false,
  translate: false,
  subtitleJobs:false, autoTranslate:false, autoOcr:false, remoteTranscode:false,
  perDay: 20,
  accent: '',
  wordmark: '',
  mark: '',
  favicon: '',
  background: '',
  badges: true,
  badgeLeft: false,
  audioLanguage: '',
  subtitleLanguage: 'nor',
  preferSDH: false,
  subtitleMode: 'auto',
  fallback: '',
  nodes: false,
  guideMinutes: 120,
  liveRecent: true,
};
export type Options = typeof defaults;
const limits: Record<string, number> = {
  preparations: 16,
  concurrent: 50,
  daily: 5000,
  diskGiB: 100000,
  mbps: 10000,
  perDay: 1000,
  guideMinutes: 360,
};
let stored: Options | undefined;
export function options(): Options {
  if (stored) return { ...stored };
  const row = get<{ value: string }>("SELECT value FROM settings WHERE key='mediaServices'");
  stored = { ...defaults, ...(row ? JSON.parse(row.value) : {}) } as Options;
  return { ...stored };
}
export function saveOptions(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw badRequest('Ugyldige innstillinger');
  const result = options();
  for (const [key, v] of Object.entries(input)) {
    const invalid = () => badRequest('Ugyldig verdi for ' + key);
    if (!Object.hasOwn(defaults, key) || typeof v !== typeof defaults[key as keyof Options]) throw invalid();
    if (typeof v === 'number' && (!Number.isInteger(v) || v < 0 || v > limits[key]!)) throw invalid();
    if (key === 'guideMinutes' && ![60, 120, 180, 240, 360].includes(v)) throw invalid();
    if (typeof v === 'string') {
      if (['mark', 'favicon', 'background'].includes(key)) {
        if (v && (v.length > 550000 || !/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/]+=*$/.test(v))) throw invalid();
      } else if (v.length > 100 || /[\r\n]/.test(v)) throw invalid();
      if (key === 'accent' && v && !/^#[0-9a-f]{6}$/i.test(v)) throw invalid();
      if (key.endsWith('Language') && v && !/^[a-z]{3}$/.test(v)) throw invalid();
      if (key === 'fallback' && v && !/^[a-z]{3}(,[a-z]{3}){0,2}$/.test(v)) throw invalid();
      if (key === 'subtitleMode' && !['auto', 'always', 'off', 'forcedOnly'].includes(v)) throw invalid();
    }
    Object.assign(result, { [key]: v });
  }
  run("INSERT OR REPLACE INTO settings(key,value) VALUES ('mediaServices',?)", JSON.stringify(result));
  stored = { ...result };
  return result;
}
export function languageDefaults() {
  const { audioLanguage, subtitleLanguage, subtitleMode, preferSDH, fallback } = options();
  return {
    audioLanguage: audioLanguage || null,
    subtitleLanguage: subtitleLanguage || null,
    subtitleMode,
    preferSDH,
    subtitleFallbacks: fallback ? fallback.split(',') : [],
  };
}
