// A–Å-skinnen i biblioteket (web): hvilken bokstav en tittel hører til, og hvor den første tittelen per bokstav står.

/** «#» for tall og tegn, A–Z, og Æ Ø Å (Ä → Æ, Ö → Ø, andre aksenter → grunnbokstaven). */
export function letterOf(sortTitle: string | null | undefined): string {
  const ch = String(sortTitle ?? '').trim().charAt(0).toUpperCase();
  if (!ch) return '#';
  if (ch === 'Æ' || ch === 'Ä') return 'Æ';
  if (ch === 'Ø' || ch === 'Ö') return 'Ø';
  if (ch === 'Å') return 'Å';
  const base = ch.normalize('NFD').charAt(0);
  return base >= 'A' && base <= 'Z' ? base : '#';
}

export interface LetterIndex {
  letter: string;
  /** Plass (0-basert) i listen sortert på tittel – det klienten ber om med `offset`. */
  offset: number;
  count: number;
}

/** Første plass og antall per bokstav, i den rekkefølgen titlene står (samme sortering som `/api/items`). */
export function letterIndex(sortTitles: (string | null | undefined)[]): LetterIndex[] {
  const out = new Map<string, LetterIndex>();
  sortTitles.forEach((t, i) => {
    const l = letterOf(t);
    const e = out.get(l);
    if (e) e.count++;
    else out.set(l, { letter: l, offset: i, count: 1 });
  });
  return [...out.values()];
}
