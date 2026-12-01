// «Neste episode»: nedtelling til neste episode, men ikke i det uendelige. Etter AUTO_NEXT_LIMIT episoder på rad som
// har startet av seg selv (nedtellingen nådde 0 uten at noen rørte noe), viser kortet bare «Spill av neste», og
// avspillingen stopper på slutten. Samme regler i appene (Apple: AutoNextChain, Android: AutoNextChain).
//
// Telleren lever på modulnivå, fordi spilleren lages på nytt for hver episode. Den lagres ikke: en ny fane eller en
// omlasting starter på null.

/** Så mange episoder på rad kan starte av seg selv før vi venter på brukeren. */
export const AUTO_NEXT_LIMIT = 3;

/** Hva kortet «Neste episode» gjør: teller ned, venter på «Spill av neste» eller er bare en knapp (valget er av). */
export type AutoNextMode = 'countdown' | 'manual' | 'off';

let chain = 0;
/** Episoden som skal starte av seg selv nå (så vi vet at den ikke ble startet av brukeren). */
let pending: string | null = null;
/** Episoden spilleren startet sist (React kan lage spilleren to ganger for samme episode i utviklingsmodus). */
let current: string | null = null;

/** Antall episoder på rad som har startet av seg selv. */
export const autoNextChain = () => chain;

/** Brukeren gjorde noe (tast, klikk, berøring, pause, spoling, «Spill av nå»): telleren starter på nytt. */
export function noteUserInput() {
  chain = 0;
  pending = null;
}

/** Nedtellingen nådde 0: `nextId` starter av seg selv. */
export function noteAutoAdvance(nextId: string) {
  chain++;
  pending = nextId;
}

/** Spilleren starter `itemId`. Var det ikke den som skulle starte av seg selv, startet brukeren noe: nullstill. */
export function noteItemStarted(itemId: string) {
  if (itemId === current) return;
  current = itemId;
  if (pending !== itemId) chain = 0;
  pending = null;
}

/**
 * Hva kortet skal gjøre. `autoPlayNext` er brukerens valg; den som følger verten i «Se sammen» starter aldri neste selv.
 */
export function autoNextMode(o: { autoPlayNext: boolean; follower: boolean; chain?: number; limit?: number }): AutoNextMode {
  if (!o.autoPlayNext || o.follower) return 'off';
  return (o.chain ?? chain) >= (o.limit ?? AUTO_NEXT_LIMIT) ? 'manual' : 'countdown';
}

/** Bare for testene. */
export function resetAutoNext() {
  chain = 0;
  pending = null;
  current = null;
}
