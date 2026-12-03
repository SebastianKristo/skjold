// hls.js lastes for seg (egen bit av appen). Den hentes på forhånd – når appen er ledig og når spilleren åpnes – så
// første avspilling ikke venter på nedlastingen etter at serveren har svart.
// Filmer og serier bruker «light»-utgaven (Skjold viser undertekstene selv). Direkte-TV bruker hele hls.js, fordi
// noen kanaler (SVT) har lyden i et eget spor, og det spiller ikke light-utgaven.
import type HlsType from 'hls.js';

let pending: Promise<typeof HlsType> | null = null;
let pendingFull: Promise<typeof HlsType> | null = null;

export function loadHls(): Promise<typeof HlsType> {
  pending ??= import('hls.js/light').then((m) => m.default);
  // En feilet nedlasting (nettet var borte) prøves igjen neste gang
  pending.catch(() => (pending = null));
  return pending;
}

/** Hele hls.js, med egne lydspor (Direkte-TV). */
export function loadHlsFull(): Promise<typeof HlsType> {
  pendingFull ??= import('hls.js').then((m) => m.default);
  pendingFull.catch(() => (pendingFull = null));
  return pendingFull;
}
