import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { YubalJob } from './yubal.js';

// Når Yubal er ferdig med noe, må Navidrome skanne musikkmappa før sangen finnes i biblioteket.
// Før ba vi om én skanning per ny jobb og merket jobben som «sett» uansett. Skannet Navidrome allerede, eller
// feilet kallet, ble den nye filen aldri skannet før neste faste skanning (ND_SCANSCHEDULE, ofte hver time).
// Nå: vent til en pågående skanning er ferdig, merk jobben som sett først når skanningen faktisk startet, og be om
// ny skanning (høyst hvert 5. minutt) så lenge ferdige jobber fra de siste to døgnene ikke er funnet.

/** Det vi trenger av en Navidrome-kilde. */
export interface Skanner {
  startScan(): Promise<void>;
  scanStatus?(): Promise<{ scanning: boolean; lastScan?: string }>;
}

/** Hvor jobbene som er skannet for, lagres (db-innstillingen «yubalScanned»). */
export interface SettLager {
  hent(): string[];
  lagre(ids: string[]): void;
}

export type SkanneUtfall = 'startet' | 'venter' | 'feilet' | 'ingenting';

/** Høyst én ekstra skanning per 5. minutt for jobber som ikke er funnet. */
export const NY_SKANNING_MS = 5 * 60_000;
/** Etter en feil: prøv igjen tidligst om 30 s (appen spør hvert 3.–8. sekund). */
export const ETTER_FEIL_MS = 30_000;
/** Ikke funnet etter to døgn: da hjelper ikke flere skanninger. Knappen «Skann biblioteket på nytt» virker fortsatt. */
export const LETER_I_MS = 2 * 24 * 60 * 60_000;

export class YubalSkanning {
  private sistStartet = 0;
  private sistFeil = 0;

  constructor(private lager: SettLager) {}

  /**
   * Kalles hver gang appen henter køen. `ikkeFunnet` er jobbene som sist ikke ble funnet i biblioteket.
   * `tving` (knappen i appen) hopper over 5-minuttersgrensen og ber om skanning selv uten nye jobber.
   */
  async etterYubal(jobs: YubalJob[], skannere: Skanner[], ikkeFunnet: Set<string>, opt: { now?: number; tving?: boolean } = {}): Promise<SkanneUtfall> {
    const now = opt.now ?? Date.now();
    const ferdige = jobs.filter((j) => j.status === 'completed');
    const sett = new Set(this.lager.hent());
    const nye = ferdige.filter((j) => !sett.has(j.id)).map((j) => j.id);
    const leterFortsatt = ferdige.some((j) => {
      if (!ikkeFunnet.has(j.id)) return false;
      const t = j.completed_at ? Date.parse(j.completed_at) : NaN;
      return !Number.isFinite(t) || now - t < LETER_I_MS;
    });
    const trengs = opt.tving || nye.length > 0 || (leterFortsatt && now - this.sistStartet >= NY_SKANNING_MS);
    if (!trengs || !skannere.length) return 'ingenting';
    if (!opt.tving && now - this.sistFeil < ETTER_FEIL_MS) return 'feilet';
    // Knappen trykket flere ganger: skanningen vi nettopp startet, holder.
    if (opt.tving && !nye.length && now - this.sistStartet < 20_000) return 'startet';

    let startet = false;
    let venter = false;
    for (const s of skannere) {
      try {
        // Pågår en skanning, kan den ha startet før filen kom. Vent til den er ferdig, og start en ny da.
        const st = s.scanStatus ? await s.scanStatus().catch(() => null) : null;
        if (st?.scanning) {
          venter = true;
          continue;
        }
        await s.startScan();
        startet = true;
      } catch {
        // prøves igjen ved neste henting (etter ETTER_FEIL_MS)
      }
    }
    if (startet) {
      this.sistStartet = now;
      if (nye.length) this.lager.lagre([...sett, ...nye].slice(-500));
      return 'startet';
    }
    if (venter) return 'venter';
    this.sistFeil = now;
    return 'feilet';
  }
}

/**
 * Har noe nytt kommet i musikkmappa siden `siden`? Ser på når mappene sist ble endret (en ny fil endrer mappa den
 * legges i), så vi slipper å se på hver fil. Svarer `null` når vi ikke vet (mappa kan ikke leses, eller den er så
 * stor at vi ga opp).
 */
export async function nyttIMappa(rot: string, siden: number, maksMapper = 20_000): Promise<boolean | null> {
  const kø = [rot];
  let sett = 0;
  try {
    while (kø.length) {
      const dir = kø.pop()!;
      if (++sett > maksMapper) return null;
      if ((await stat(dir)).mtimeMs >= siden) return true;
      for (const e of await readdir(dir, { withFileTypes: true })) {
        if (e.isDirectory() && !e.name.startsWith('.')) kø.push(join(dir, e.name));
      }
    }
  } catch {
    return null;
  }
  return false;
}

/**
 * Advarsel når Yubal ser ut til å lagre et annet sted enn musikkmappa Navidrome leser. Bare når vi vet det:
 * Navidrome kjører i containeren og leser `musikkmappe`, Yubal ble ferdig med noe for minst 10 min siden som ikke
 * finnes i biblioteket, og ingen mappe i musikkmappa er endret siden da.
 */
export async function mappeAdvarsel(musikkmappe: string | undefined, jobs: YubalJob[], ikkeFunnet: Set<string>, now = Date.now()): Promise<string | null> {
  if (!musikkmappe) return null;
  const tider = jobs
    .filter((j) => j.status === 'completed' && ikkeFunnet.has(j.id) && j.completed_at)
    .map((j) => Date.parse(j.completed_at!))
    .filter((t) => Number.isFinite(t) && now - t > 10 * 60_000 && now - t < 14 * 24 * 60 * 60_000);
  if (!tider.length) return null;
  const først = Math.min(...tider);
  const nytt = await nyttIMappa(musikkmappe, først - 2 * 60_000);
  if (nytt !== false) return null;
  const n = tider.length;
  return `Yubal er ferdig med ${n === 1 ? 'én nedlasting' : `${n} nedlastinger`} som ikke finnes i biblioteket, men ingenting nytt har kommet i musikkmappa Navidrome leser (${musikkmappe}) siden da. Sjekk at Yubal lagrer i samme musikkmappe som Navidrome leser.`;
}
