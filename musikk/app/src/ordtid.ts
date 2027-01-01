type Ord = { startMs: number; endMs: number; text: string; parts?: { startMs:number; endMs:number; length:number }[] };

/** Andel av ordet som er sunget. Ikke strekk ordet gjennom en pause. */
export function andel(ord: Ord, ms: number) {
  'worklet';
  if (ms < ord.startMs) return 0;
  if (ms >= ord.endMs) return 1;
  if (ord.parts?.length) {
    let length = 0, done = 0;
    for (const p of ord.parts) {
      length += p.length;
      done += p.length * Math.max(0,Math.min(1,(ms-p.startMs)/Math.max(1,p.endMs-p.startMs)));
    }
    if (length) return done / length;
  }
  return (ms - ord.startMs) / (ord.endMs - ord.startMs);
}

export function aktivLinje(linjer: { startMs?: number }[], ms: number) {
  let i = -1;
  for (const [nr, linje] of linjer.entries()) {
    if ((linje.startMs ?? 0) <= ms) i = nr;
  }
  return i;
}

// Ingen bevegelse for korte ord. Løft og senk uten rykk ved ordgrensene.
export function toneløft(varighet: number, fylt: number) {
  'worklet';
  if (varighet <= 500 || fylt <= 0 || fylt >= 1) return 0;
  return Math.min(1, (varighet - 500) / 600) * Math.sin(Math.PI * fylt) ** 2;
}

export function linjePosisjon(y: number, høyde: number, telefon: boolean) {
  const anker = telefon ? Math.min(112, høyde * 0.2) : høyde * 0.3;
  return Math.max(0, y - anker);
}

// Ord følger avspillingsklokken. Bare vanlige linjetekster får et lite forsprang.
export function linjetid(ms: number, unison: boolean, linjer: { words?: Ord[] }[]) {
  return unison || linjer.some(l => l.words?.length) ? ms : ms + 250;
}
