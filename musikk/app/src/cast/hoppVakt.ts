/**
 * Hoppvakten for spillerne appen styrer selv (Lyrion på nettet telefonen er på). Når Lyrion ikke får hentet en sang,
 * hopper den til neste, så neste … Vakten ser på statusen (index og plass) og sier fra når flere sanger på rad er
 * hoppet over uten å spille. Samme logikk som serverens (musikk/server/src/hoppVakt.ts).
 */
export interface StatusPunkt { index: number; positionSec: number }

export interface HoppVaktValg {
  /** Så mange sanger på rad som ikke spilte før vakten slår til. */
  feil?: number;
  /** Innenfor så lang tid (ms). */
  vinduMs?: number;
  /** En sang regnes som spilt når den har kommet så langt (sekunder). */
  spiltSek?: number;
}

export class HoppVakt {
  private sist: { index: number; maks: number } | null = null;
  private feil: number[] = [];
  private readonly antall: number;
  private readonly vinduMs: number;
  private readonly spiltSek: number;
  constructor(o: HoppVaktValg = {}) {
    this.antall = o.feil ?? 2;
    this.vinduMs = o.vinduMs ?? 30_000;
    this.spiltSek = o.spiltSek ?? 2;
  }

  /** Brukeren hoppet selv (neste, forrige, velg sang): start på nytt. */
  manuell() {
    this.sist = null;
    this.feil = [];
  }

  /** Ny status fra spilleren. Sant når for mange sanger på rad er hoppet over. */
  mat(s: StatusPunkt, nå = Date.now()): boolean {
    const pos = Number.isFinite(s.positionSec) ? s.positionSec : 0;
    if (!this.sist) {
      this.sist = { index: s.index, maks: pos };
      return false;
    }
    if (s.index === this.sist.index) {
      this.sist.maks = Math.max(this.sist.maks, pos);
      if (this.sist.maks >= this.spiltSek) this.feil = [];
      return false;
    }
    if (s.index > this.sist.index && this.sist.maks < this.spiltSek) {
      // Hoppet over én eller flere sanger uten at de spilte.
      for (let i = this.sist.index; i < s.index; i++) this.feil.push(nå);
    } else {
      this.feil = [];
    }
    this.sist = { index: s.index, maks: pos };
    this.feil = this.feil.filter((t) => nå - t <= this.vinduMs);
    return this.feil.length >= this.antall;
  }
}
