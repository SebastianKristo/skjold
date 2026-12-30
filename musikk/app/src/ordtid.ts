type Ord = { startMs: number; endMs: number; text: string };

/** Andel av ordet som er sunget. Ikke strekk ordet gjennom en pause. */
export function andel(ord: Ord, ms: number) {
  if (ms < ord.startMs) return 0;
  if (ms >= ord.endMs) return 1;
  return (ms - ord.startMs) / (ord.endMs - ord.startMs);
}

export function aktivLinje(linjer: { startMs?: number }[], ms: number) {
  let i = -1;
  for (const [nr, linje] of linjer.entries()) {
    if ((linje.startMs ?? 0) <= ms) i = nr;
  }
  return i;
}
