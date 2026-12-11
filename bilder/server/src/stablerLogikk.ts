/**
 * Stabler: rene funksjoner for å finne like bilder som hører sammen (serieopptak, og samme motiv tatt mange ganger
 * rett etter hverandre). Ingen database og ingen filer her, så alt kan testes direkte (test/stabler.test.ts).
 *
 * To nabobilder (sortert på tid) havner i samme stabel når
 *   1. de har samme serie-ID fra kameraet (Apple BurstUUID, eller «BURST…» i filnavnet på Android), eller
 *   2. de er tatt med samme kamera, høyst `maksGapMs` fra hverandre, har samme form (stående/liggende), og ser like ut:
 *      CLIP-likhet (cosinus) minst `clipLikhet` når begge har CLIP, ellers dHash-avstand høyst `hashAvstand` av 64 bit.
 * Uten CLIP og uten hash grupperes ikke bildene (bortsett fra serie-ID): heller én stabel for lite enn én for mye.
 */

export interface StabelKandidat {
  id: string;
  /** Når bildet ble tatt, millisekunder (UTC). */
  tid: number;
  /** Kameraet (merke og modell), og mappa bildet ligger i. null = ukjent, grupperes ikke på tid og likhet. */
  kamera: string | null;
  /** Serie-ID fra kameraet eller filnavnet. */
  burst?: string | null;
  /** CLIP-innebygging (L2-normalisert). */
  clip?: number[] | null;
  /** dHash av forhåndsvisningen, 16 heksadesimale tegn. */
  hash?: string | null;
  /** Bredde / høyde. */
  forhold?: number | null;
  /** Varians av Laplace (høyere = skarpere). */
  skarphet?: number | null;
  favoritt?: boolean;
}

export interface StabelGrenser {
  /** Lengste tid mellom to nabobilder i en stabel (uten serie-ID). */
  maksGapMs: number;
  /** Laveste cosinus-likhet mellom CLIP-innebyggingene. */
  clipLikhet: number;
  /** Største Hamming-avstand mellom dHash-ene (av 64). */
  hashAvstand: number;
  /** Største stabel. */
  maksStorrelse: number;
}

export const GRENSER: StabelGrenser = { maksGapMs: 4000, clipLikhet: 0.92, hashAvstand: 12, maksStorrelse: 500 };

/** Cosinus-likhet. Vektorene trenger ikke være normalisert. */
export function cosinus(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i++) {
    ab += a[i] * b[i];
    aa += a[i] * a[i];
    bb += b[i] * b[i];
  }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
}

/** Antall bit som er ulike i to hasher (heksadesimal tekst av samme lengde). */
export function hamming(a: string, b: string): number {
  if (a.length !== b.length) return Infinity;
  let n = 0;
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    if (Number.isNaN(x)) return Infinity;
    while (x) {
      n += x & 1;
      x >>= 1;
    }
  }
  return n;
}

/**
 * dHash: gråtoner i 9 × 8 punkter (rad for rad). Hver bit sier om punktet er lysere enn naboen til høyre.
 * Gir 64 bit som 16 heksadesimale tegn.
 */
export function dHash(gra: ArrayLike<number>, bredde = 9, hoyde = 8): string {
  if (gra.length < bredde * hoyde) throw new Error('For få punkter til dHash');
  let ut = '';
  let nibble = 0;
  let bits = 0;
  for (let y = 0; y < hoyde; y++) {
    for (let x = 0; x < bredde - 1; x++) {
      nibble = (nibble << 1) | (gra[y * bredde + x] > gra[y * bredde + x + 1] ? 1 : 0);
      if (++bits === 4) {
        ut += nibble.toString(16);
        nibble = 0;
        bits = 0;
      }
    }
  }
  return ut;
}

/** Skarphet: variansen av Laplace-filteret over gråtonene. Uskarpe bilder har få kanter og lav varians. */
export function skarphet(gra: ArrayLike<number>, bredde: number, hoyde: number): number {
  if (bredde < 3 || hoyde < 3) return 0;
  let sum = 0;
  let sum2 = 0;
  let n = 0;
  for (let y = 1; y < hoyde - 1; y++) {
    for (let x = 1; x < bredde - 1; x++) {
      const i = y * bredde + x;
      const l = gra[i - 1] + gra[i + 1] + gra[i - bredde] + gra[i + bredde] - 4 * gra[i];
      sum += l;
      sum2 += l * l;
      n++;
    }
  }
  const snitt = sum / n;
  return sum2 / n - snitt * snitt;
}

/** Serie-ID fra filnavnet: Google Kamera og mange Android-telefoner skriver «…BURST20240714120000123…». */
export function burstFraNavn(navn: string | null | undefined): string | null {
  const m = String(navn ?? '').match(/BURST(\d{14,17})/i);
  return m ? `navn:${m[1]}` : null;
}

/** Ser to bilder like ut? CLIP når begge har det, ellers dHash. Ulik form (stående mot liggende) er aldri likt. */
export function liknerHverandre(a: StabelKandidat, b: StabelKandidat, g: StabelGrenser = GRENSER): boolean {
  if (a.forhold && b.forhold && (a.forhold > 1.02) !== (b.forhold > 1.02)) return false;
  if (a.clip?.length && b.clip?.length) return cosinus(a.clip, b.clip) >= g.clipLikhet;
  if (a.hash && b.hash) return hamming(a.hash, b.hash) <= g.hashAvstand;
  return false;
}

/** Hører bilde b (tatt etter a) til samme stabel som a? */
export function horerSammen(a: StabelKandidat, b: StabelKandidat, g: StabelGrenser = GRENSER): boolean {
  if (a.burst && a.burst === b.burst) return true;
  if (!a.kamera || a.kamera !== b.kamera) return false;
  if (Math.abs(b.tid - a.tid) > g.maksGapMs) return false;
  return liknerHverandre(a, b, g);
}

/**
 * Del bildene i stabler. Gir bare grupper med minst to bilder, i tidsrekkefølge. Bildene sorteres på tid; hvert bilde
 * sammenlignes med det forrige bildet i samme stabel (og med samme kamera), så en serie kan bli lang så lenge hvert
 * steg er kort og likt.
 */
export function grupper(kandidater: StabelKandidat[], g: StabelGrenser = GRENSER): string[][] {
  const sortert = [...kandidater].filter((k) => Number.isFinite(k.tid)).sort((a, b) => a.tid - b.tid || (a.id < b.id ? -1 : 1));
  const grupper: StabelKandidat[][] = [];
  // Åpne grupper per kamera (bilder fra to telefoner kan veksle i tid) og per serie-ID.
  const aapen = new Map<string, StabelKandidat[]>();
  for (const k of sortert) {
    const nokler = [k.burst ? `b:${k.burst}` : null, k.kamera ? `k:${k.kamera}` : null].filter((x): x is string => Boolean(x));
    let gruppe: StabelKandidat[] | undefined;
    for (const n of nokler) {
      const kandidat = aapen.get(n);
      if (kandidat && kandidat.length < g.maksStorrelse && horerSammen(kandidat[kandidat.length - 1], k, g)) {
        gruppe = kandidat;
        break;
      }
    }
    if (!gruppe) {
      gruppe = [];
      grupper.push(gruppe);
    }
    gruppe.push(k);
    for (const n of nokler) aapen.set(n, gruppe);
  }
  return grupper.filter((x) => x.length >= 2).map((x) => x.map((k) => k.id));
}

/**
 * Forsidebildet i en stabel: en favoritt hvis det finnes, ellers det skarpeste (når skarpheten er kjent for alle),
 * ellers det første. Like gode: det første.
 */
export function velgForside(bilder: StabelKandidat[]): string | null {
  if (!bilder.length) return null;
  const sortert = [...bilder].sort((a, b) => a.tid - b.tid || (a.id < b.id ? -1 : 1));
  const favoritter = sortert.filter((b) => b.favoritt);
  const utvalg = favoritter.length ? favoritter : sortert;
  if (utvalg.every((b) => typeof b.skarphet === 'number' && Number.isFinite(b.skarphet))) {
    let best = utvalg[0];
    for (const b of utvalg) if ((b.skarphet as number) > (best.skarphet as number)) best = b;
    return best.id;
  }
  return utvalg[0].id;
}

/** Kameranøkkelen: merke og modell (og mappa, så bilder i en avlukket mappe ikke blandes med resten). */
export function kameraNokkel(merke: string | null | undefined, modell: string | null | undefined, mappe?: string | null): string | null {
  const m = [merke, modell].map((x) => String(x ?? '').trim().toLowerCase()).filter(Boolean).join(' ');
  return m ? `${mappe ?? ''}|${m}` : null;
}

/** pgvector gir vektoren som tekst «[0.1,0.2,…]». */
export function lesVektor(v: unknown): number[] | null {
  if (Array.isArray(v)) return v.map(Number);
  if (typeof v !== 'string' || !v.startsWith('[')) return null;
  const tall = v.slice(1, -1).split(',').map(Number);
  return tall.length && tall.every(Number.isFinite) ? tall : null;
}
