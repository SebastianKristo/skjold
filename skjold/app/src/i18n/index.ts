// Språk: norsk (nb) er standard og nøkkelen, engelsk (en) slås opp i en ordbok. Mangler en oversettelse,
// vises den norske teksten – så ingenting blir tomt. Valget lagres lokalt; «auto» følger nettleseren.
import { effect, signal } from '@preact/signals';
import { EN } from './en';

// Den genererte ordboka (en-auto.ts, ~135 kB) hentes først når engelsk velges, så den ikke lastes og tolkes for alle
// som bruker appen på norsk. Til den er hentet, vises den norske teksten (som når en oversettelse mangler).
let EN_AUTO: Record<string, string> = {};
/** Øker når ordboka er hentet, så t() og i18n/dom.ts tegner på nytt. */
export const enAutoVer = signal(0);
let enAutoLoad: Promise<void> | null = null;
export function enAuto(): Record<string, string> { return EN_AUTO; }
function loadEnAuto(): void {
  enAutoLoad ??= import('./en-auto').then((m) => { EN_AUTO = m.EN_AUTO; enAutoVer.value++; }).catch(() => { enAutoLoad = null; });
}

export type Lang = 'nb' | 'en';
export type LangPref = Lang | 'auto';
const KEY = 'skjold-lang';

// «auto» følger nettleseren: norsk (bokmål/nynorsk) gir norsk, alt annet engelsk. Tekstene slås opp av i18n/dom.ts.
function detect(): Lang {
  try {
    const l = (navigator.languages?.length ? navigator.languages : [navigator.language]).map((x) => (x || '').toLowerCase());
    return l.some((x) => /^(nb|no|nn)\b/.test(x)) || !l[0] ? 'nb' : 'en';
  } catch { return 'nb'; }
}
function readPref(): LangPref {
  try { const v = localStorage.getItem(KEY); return v === 'nb' || v === 'en' || v === 'auto' ? v : 'auto'; } catch { return 'auto'; }
}

export const langPref = signal<LangPref>(readPref());
export const lang = signal<Lang>(langPref.value === 'auto' ? detect() : langPref.value);
effect(() => { if (lang.value === 'en') loadEnAuto(); });

export function setLang(p: LangPref): void {
  langPref.value = p;
  lang.value = p === 'auto' ? detect() : p;
  try { localStorage.setItem(KEY, p); } catch { /* privat modus */ }
  try { document.documentElement.lang = lang.value === 'en' ? 'en' : 'no'; } catch { /* ingen DOM */ }
}

/** t('Norsk tekst', {n: 3}) → oversatt tekst med {n} byttet ut. */
export function t(nb: string, vars?: Record<string, string | number>): string {
  let s = lang.value === 'en' ? (EN[nb] ?? (enAutoVer.value, EN_AUTO[nb]) ?? nb) : nb;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split('{' + k + '}').join(String(v));
  return s;
}
