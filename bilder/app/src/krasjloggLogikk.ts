// Den rene delen av krasjloggen (krasjlogg.ts): hva som lagres om en feil, og teksten som vises og kopieres.
// Uten React Native, så testene (test/krasjlogg.test.ts) kan kjøre i Node.

export interface Krasj {
  /** Når feilen skjedde (ISO). */
  tid: string;
  /** Appversjonen (app.config.ts). */
  versjon: string;
  /** Plattformen, f.eks. «ios» eller «android». */
  plattform: string;
  /** Der feilen ble fanget: «global» (utenfor tegningen) eller navnet på feilgrensen («Søk», «rot» …). */
  hvor: string;
  navn: string;
  melding: string;
  /** De første linjene av stakken. Nok til å finne stedet, uten å bli lang. */
  stakk: string;
}

const MAKS_LINJER = 8;
const MAKS_TEGN = 600;

function kort(s: string, maks: number) {
  return s.length > maks ? `${s.slice(0, maks - 1)}…` : s;
}

/** Lag en oppføring av en feil. Tåler alt som kastes, også strenger og null. */
export function lagKrasj(feil: unknown, hvor: string, versjon: string, plattform: string, na = new Date()): Krasj {
  const e = feil instanceof Error ? feil : null;
  const melding = e ? e.message : typeof feil === 'string' ? feil : (() => { try { return JSON.stringify(feil) ?? String(feil); } catch { return String(feil); } })();
  // TestFlight skriver hele byggestien på hver linje. Behold filnavn, linje og kolonne.
  const stakk = (e?.stack ?? '').split('\n').map((l) => l.trim())
    .filter((l, i) => i !== 0 || l !== `${e?.name}: ${melding}`)
    .slice(0, MAKS_LINJER).map((l) => l.replace(/\/Users\/[^\n()]*\/main\.jsbundle:/g, 'main.jsbundle:')).join('\n');
  return {
    tid: na.toISOString(),
    versjon,
    plattform,
    hvor,
    navn: e?.name || 'Feil',
    melding: kort(melding || 'Ukjent feil', MAKS_TEGN),
    stakk: kort(stakk, MAKS_TEGN * 3),
  };
}

/** Les en lagret oppføring. Gir null hvis den mangler eller ikke ser riktig ut. */
export function lesKrasj(v: unknown): Krasj | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const felt = ['tid', 'versjon', 'plattform', 'hvor', 'navn', 'melding', 'stakk'] as const;
  if (!felt.every((f) => typeof o[f] === 'string')) return null;
  return Object.fromEntries(felt.map((f) => [f, o[f]])) as unknown as Krasj;
}

/** Teksten eieren kan sende oss: én linje om hvor og når, så feilen og stakken. */
export function krasjTekst(k: Krasj): string {
  return [`Skjold Bilder ${k.versjon} (${k.plattform}), ${k.tid}, ${k.hvor}`, `${k.navn}: ${k.melding}`, k.stakk].filter(Boolean).join('\n');
}
