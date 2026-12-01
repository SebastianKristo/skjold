// hls.js lastes for seg (egen bit av appen). Den hentes på forhånd – når appen er ledig og når spilleren åpnes – så
// første avspilling ikke venter på nedlastingen etter at serveren har svart.
import type HlsType from 'hls.js';

let pending: Promise<typeof HlsType> | null = null;

export function loadHls(): Promise<typeof HlsType> {
  pending ??= import('hls.js/light').then((m) => m.default);
  // En feilet nedlasting (nettet var borte) prøves igjen neste gang
  pending.catch(() => (pending = null));
  return pending;
}
