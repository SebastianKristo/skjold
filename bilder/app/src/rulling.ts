// Ren logikk for rullingen i tidslinjen (uten React Native, så den kan testes).

/** En måned i tidslinjen: hvor den starter (y) i innholdet. Sortert ovenfra. */
export interface Merke {
  key: string;
  y: number;
}

/** Hvor du er: hvilken måned, og hvor langt ned i den (0–1). */
export interface Anker {
  key: string;
  andel: number;
}

/** Indeksen til måneden som inneholder y (binærsøk). -1 når y er over den første måneden. */
export function merkeVed(merker: readonly Merke[], y: number): number {
  let lo = 0, hi = merker.length - 1, svar = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (merker[mid].y <= y + 0.5) { svar = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return svar;
}

function hoyde(merker: readonly Merke[], i: number, total: number) {
  const neste = i + 1 < merker.length ? merker[i + 1].y : total;
  return Math.max(1, neste - merker[i].y);
}

/** Ankeret for en rulleposisjon. Null øverst (over den første måneden): der skal ingenting flyttes. */
export function ankerFor(merker: readonly Merke[], total: number, y: number): Anker | null {
  const i = merkeVed(merker, y);
  if (i < 0) return null;
  return { key: merker[i].key, andel: Math.min(1, Math.max(0, (y - merker[i].y) / hoyde(merker, i, total))) };
}

/**
 * Hvor du skal stå etter at høydene er endret (en måned er lastet, eller rutenettet har fått andre kolonner),
 * så det du ser, blir stående. Null når måneden ikke finnes lenger.
 */
export function posisjonFor(merker: readonly Merke[], total: number, visning: number, anker: Anker): number | null {
  const i = merker.findIndex((m) => m.key === anker.key);
  if (i < 0) return null;
  const y = merker[i].y + anker.andel * hoyde(merker, i, total);
  return Math.max(0, Math.min(Math.max(0, total - visning), y));
}

/**
 * Anslått høyde på en måned som ikke er lastet. Antall dager anslås ut fra antallet bilder. Når hver dag får
 * egne rader (telefon), blir siste rad i hver dag i snitt halvfull, så det legges til en halv rad per dag.
 */
export function anslattHoyde(antall: number, kolonner: number, rute: number, dagHoyde: number, perDag: boolean, egneRader: boolean): number {
  const dager = perDag ? Math.max(1, Math.min(antall, Math.round(2 + antall / 10))) : 0;
  const rader = Math.ceil(antall / kolonner) + (perDag && egneRader ? Math.min(dager, antall) * 0.5 * (1 - 1 / kolonner) : 0);
  return Math.round(rader * rute + dager * dagHoyde);
}

/**
 * Nøyaktig plass for en måned som ikke er hentet, når antall bilder per dag er kjent (telefon: hver dag har egen
 * overskrift og egne rader). Hver bit er én grå rad i listen: `topp` er plassen til dagsoverskriften, `celler` er
 * antall ruter. En lang dag deles i biter på høyst `maksRader` rader, så ingen bit blir mye høyere enn skjermen.
 * Summen av høydene er lik høyden bildene får når de kommer.
 */
export function dagsplan(dager: readonly number[], kolonner: number, rute: number, dagHoyde: number, maksRader: number): { h: number; topp: number; celler: number }[] {
  const ut: { h: number; topp: number; celler: number }[] = [];
  const perBit = Math.max(1, Math.floor(maksRader)) * kolonner;
  for (const antall of dager) {
    for (let start = 0; start < antall; start += perBit) {
      const celler = Math.min(perBit, antall - start);
      const topp = start === 0 ? dagHoyde : 0;
      ut.push({ h: topp + Math.ceil(celler / kolonner) * rute, topp, celler });
    }
  }
  return ut;
}

/** Antall per dag fra serveren. Brukes bare når det er hele, positive tall som til sammen gir antallet i måneden. */
export function gyldigeDager(dager: unknown, antall: number): number[] | undefined {
  if (!Array.isArray(dager) || !dager.length) return undefined;
  let sum = 0;
  for (const d of dager) { if (!Number.isInteger(d) || d < 1) return undefined; sum += d; }
  return sum === antall ? (dager as number[]) : undefined;
}

/**
 * Slår sammen mange kall til ett per bildeframe (bare det siste teller). `kjor` kjører et ventende kall med en
 * gang (når fingeren slippes), `avbryt` dropper det.
 */
export function lagFrameKo<T>(fn: (v: T) => void, planlegg: (cb: () => void) => unknown = (cb) => requestAnimationFrame(cb)) {
  let venter = false;
  let verdi: T;
  let har = false;
  const kjor = () => {
    venter = false;
    if (!har) return;
    har = false;
    fn(verdi);
  };
  return {
    legg(v: T) {
      verdi = v;
      har = true;
      if (!venter) { venter = true; planlegg(kjor); }
    },
    kjor,
    avbryt() { har = false; },
  };
}

/** Første rad som berører vinduet. En rad kan være en hel måned med ukjent høyde. */
export function forsteRad(offsets: readonly number[], fra: number) {
  let lo = 0, hi = offsets.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (offsets[mid] < fra) lo = mid + 1;
    else hi = mid;
  }
  // Ta med raden som slutter akkurat på grensen, også ved flere like startposisjoner.
  return Math.max(0, lo - 1);
}

// Synlige måneder først. Hent inntil tre skjermer i fartsretningen og
// behold én bakover, slik at en rask vending fortsatt har data klare.
export function manedsvindu(merker: readonly Merke[], y: number, hoyde: number, retning = 0): string[] {
  const synlige: string[] = [], over: string[] = [], under: string[] = [];
  const start = Math.max(0, merkeVed(merker, y - (retning < 0 ? 3 : 1) * hoyde));
  const grense = y + (retning > 0 ? 4 : 2) * hoyde;
  for (let i = start; i < merker.length && merker[i].y <= grense; i++) {
    const slutt = merker[i + 1]?.y ?? Infinity;
    if (slutt <= y) over.push(merker[i].key);
    else if (merker[i].y > y + hoyde) under.push(merker[i].key);
    else synlige.push(merker[i].key);
  }
  return retning > 0 ? synlige.concat(under, over.reverse()) : synlige.concat(over.reverse(), under);
}

// Hold den nøyaktige posisjonen for ankeret. Vis bare den siste verdien per skjermbilde.
// Native kan sende mange rullehendelser samtidig etter at JS-tråden har vært opptatt.
export function lagPosisjon(planlegg?: (fn: () => void) => unknown) {
  let y = 0;
  const lyttere = new Set<(v: number) => void>();
  const ko = lagFrameKo<number>((v) => {
    for (const lytt of [...lyttere]) lytt(v);
  }, planlegg);
  return {
    get: () => y,
    set(v: number) {
      if (!Number.isFinite(v) || v === y) return;
      y = v;
      ko.legg(v);
    },
    sub(lytt: (v: number) => void) {
      lyttere.add(lytt);
      return () => { lyttere.delete(lytt); };
    },
  };
}

// Lokal fingerposisjon i det faste feltet. Samme beregning på UI-tråden og i testene.
export function grepForskyvning(finger: number, andel: number, bane: number, knapp: number) {
  'worklet';
  const avstand = finger - (andel * bane + knapp / 2);
  return Math.abs(avstand) <= knapp / 2 + 10 ? avstand : 0;
}

export function draAndel(finger: number, grep: number, bane: number, knapp: number) {
  'worklet';
  return Math.min(1, Math.max(0, (finger - grep - knapp / 2) / Math.max(1, bane)));
}

/** Bare rader som faktisk overlapper visningen, også etter et hopp bakover. */
export function synligeRader(offsets: readonly number[], y: number, hoyde: number) {
  const synlige: number[] = [];
  for (let i = forsteRad(offsets, y); i < offsets.length && offsets[i] < y + hoyde; i++) {
    if (i + 1 === offsets.length || offsets[i + 1] > y) synlige.push(i);
  }
  return synlige;
}

// For en lang måned fordeles utsnittene over utvalget fra serveren.
// Første og siste skjerm skal nå henholdsvis første og siste forhåndsbilde.
export function sporStart(antall: number, plass: number, start: number, lengde: number, steg: number) {
  const siste = Math.max(0, Math.ceil(lengde / steg) - 1);
  if (!siste || antall <= plass) return 0;
  return Math.round((antall - plass) * Math.min(1, Math.max(0, start / steg / siste)));
}

// Mål i dp. Aldri spill av en kø med passerte hakk etter et raskt drag.
export function sporTikk(fra: number, til: number, ms: number) {
  'worklet';
  return ms >= 36 && Math.abs(til - fra) >= 8;
}

// Kartlisten har tre bilder per rad og en overskrift ved hvert datoskifte.
// Samme mål brukes til listehopp, kartnålen og månedene på rullefeltet.
/** Raden som ligger øverst i arket når det er rullet til `y`. −1 når listen står på toppen eller er tom. */
export function radVed(maal: readonly { offset: number; length: number }[], y: number): number {
  if (!maal.length || y <= 4) return -1;
  let lav = 0, hoy = maal.length - 1;
  while (lav < hoy) {
    const midt = (lav + hoy + 1) >> 1;
    if (maal[midt]!.offset <= y) lav = midt; else hoy = midt - 1;
  }
  // En rad som nesten er rullet ut, teller ikke lenger: da er det neste rad du ser.
  return y - maal[lav]!.offset > maal[lav]!.length * 0.6 && lav < maal.length - 1 ? lav + 1 : lav;
}

export const KART_DATO_H = 54;
export function kartRader(rader: readonly { dato?: string; dag: string }[], bredde: number) {
  let total = 0;
  const merker: { key: string; y: number; label: string; year: string }[] = [];
  const maal = rader.map(({ dato, dag }, index) => {
    const offset = total;
    const key = dag.slice(0, 7);
    if (key && key !== merker.at(-1)?.key) {
      merker.push({ key, y: offset, label: key, year: key.slice(0, 4) });
    }
    const length = bredde / 3 + (dato ? KART_DATO_H : 0);
    total += length;
    return { index, offset, length };
  });
  return { maal, total, merker };
}
