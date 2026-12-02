// Årene langs rullefeltet og «tikk» når året endrer seg (ren logikk, uten React Native, så den kan testes).

export interface Aarsplass {
  year: string;
  /** Plassen langs feltet, i punkter fra toppen. */
  pos: number;
}

/**
 * Hvilke år som skal stå langs feltet, uten at de kolliderer: hvert år bare én gang (der det først kommer),
 * minst `minAvstand` mellom dem, og alltid det første og det siste året (så lenge de ikke kolliderer med
 * hverandre). År som ligger under `skjul` (boblen med måneden mens du drar) tas bort.
 */
export function aarsEtiketter<T extends Aarsplass>(alle: readonly T[], minAvstand: number, skjul?: { fra: number; til: number } | null): T[] {
  const sett = new Set<string>();
  const unike: T[] = [];
  for (const a of alle) {
    if (sett.has(a.year)) continue;
    sett.add(a.year);
    unike.push(a);
  }
  unike.sort((a, b) => a.pos - b.pos);
  if (!unike.length) return [];
  const forste = unike[0];
  const siste = unike[unike.length - 1];
  const ut: T[] = [forste];
  for (let i = 1; i < unike.length - 1; i++) {
    const a = unike[i];
    if (a.pos - ut[ut.length - 1].pos >= minAvstand && siste.pos - a.pos >= minAvstand) ut.push(a);
  }
  if (siste !== forste && siste.pos - ut[ut.length - 1].pos >= minAvstand) ut.push(siste);
  return skjul ? ut.filter((a) => a.pos < skjul.fra || a.pos > skjul.til) : ut;
}

/**
 * Lager en «tikker» for haptikk: `endret(nokkel, naa)` er sann når nøkkelen (året) er ny og det har gått minst
 * `minMs` siden forrige tikk; `tikk(naa)` (når håndtaket gripes) bryr seg bare om tiden.
 */
export function lagTikker(minMs = 40) {
  let sist = -Infinity;
  let forrige: string | null = null;
  const tikk = (naa: number) => {
    if (naa - sist < minMs) return false;
    sist = naa;
    return true;
  };
  return {
    tikk,
    endret(nokkel: string, naa: number) {
      if (nokkel === forrige) return false;
      const forst = forrige === null;
      forrige = nokkel;
      // Den første verdien (når du griper) er ikke en endring.
      return forst ? false : tikk(naa);
    },
    nullstill(nokkel: string | null = null) { forrige = nokkel; },
  };
}

// ---------- Årsskrubberen på nettbrett (pillene langs høyre kant) ----------

/** Plassen langs sporet (0 – sporH) for en rulleposisjon. */
export function sporFraRull(y: number, sporH: number, maxRull: number): number {
  if (maxRull <= 0 || sporH <= 0) return 0;
  return (Math.min(maxRull, Math.max(0, y)) / maxRull) * sporH;
}

/** Rulleposisjonen for en plass langs sporet (det motsatte av sporFraRull). */
export function rullFraSpor(pos: number, sporH: number, maxRull: number): number {
  if (sporH <= 0) return 0;
  return Math.min(1, Math.max(0, pos / sporH)) * Math.max(0, maxRull);
}

export interface Skrubbermerke { key: string; y: number; year: string; label: string }

/**
 * Årspillene langs skrubberen: ett per år der året starter, uten å kollidere (minst `minAvstand` mellom), og uten
 * de som ville ligget under pillen for måneden du er i (`naa` ± halve `skjulRundt`).
 */
export function skrubberPiller<M extends Skrubbermerke>(merker: readonly M[], sporH: number, maxRull: number, minAvstand: number, naa?: number | null, skjulRundt = 0): (M & { pos: number })[] {
  const alle = merker.map((m) => ({ ...m, pos: sporFraRull(m.y, sporH, maxRull) }));
  const skjul = naa != null && skjulRundt > 0 ? { fra: naa - skjulRundt / 2, til: naa + skjulRundt / 2 } : null;
  return aarsEtiketter(alle, minAvstand, skjul);
}

/** Måneden du er i: det siste merket som starter over (eller på) y. */
export function merkeVedRull<M extends { y: number }>(merker: readonly M[], y: number): M | undefined {
  let m: M | undefined = merker[0];
  for (const x of merker) { if (x.y <= y + 1) m = x; else break; }
  return m;
}
