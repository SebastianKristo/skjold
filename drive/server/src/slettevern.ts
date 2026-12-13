/**
 * Vern mot at én kompromittert konto (stjålet økt, app-passord eller nøkkel) tømmer alt på én gang, og mot
 * løsepengevirus som krypterer filene gjennom synk eller WebDAV.
 *
 * - Sikkerhetsbuffer: det brukeren sletter for godt fra papirkurven, ligger i `.skjold/slettet/` i SLETTET_DAGER dager
 *   (standard 7, 0 slår det av) før det fjernes fra disken. Bare administratoren kan hente det tilbake (til eierens
 *   papirkurv): GET /api/admin/slettet og POST /api/admin/slettet/:id/gjenopprett. Brukeren selv (og en tyv med
 *   brukerens økt) ser det ikke og kan ikke slette det.
 * - Massevakt: mange filer slettet, overskrevet eller slettet for godt på kort tid er et tegn på innbrudd eller
 *   løsepengevirus. Det logges, og brukeren og eieren av serveren får et varsel i Skjold Cloud. Ingenting stoppes
 *   (en stor flytting eller opprydding er også mange endringer), men versjonene og bufferen gjør det mulig å rette.
 */

/** Én gang massevakten slo til (lagret i innstillingen `massevakt`, de siste 50). */
export interface MassevaktHendelse {
  at: number;
  owner_id: string;
  antall: number;
  hva: string;
}

/** Teller endringer per bruker i et glidende vindu og sier fra én gang når grensen passeres. */
export class Massevakt {
  private spor = new Map<string, { t: number[]; varslet: number }>();
  constructor(private o: { grense: number; vinduMs: number; varsle: (ownerId: string, antall: number, hva: string) => void }) {}

  /** `n` endringer av typen `hva` («slettet», «overskrevet», «slettet for godt») for eieren. */
  tell(ownerId: string, n: number, hva: string, nå = Date.now()) {
    if (this.o.grense <= 0 || n <= 0) return;
    let s = this.spor.get(ownerId);
    if (!s) this.spor.set(ownerId, (s = { t: [], varslet: -Infinity }));
    const fra = nå - this.o.vinduMs;
    s.t = s.t.filter((x) => x > fra);
    for (let i = 0; i < Math.min(n, this.o.grense + 1); i++) s.t.push(nå);
    // Høyst ett varsel per vindu per bruker.
    if (s.t.length >= this.o.grense && nå - s.varslet > this.o.vinduMs) {
      s.varslet = nå;
      this.o.varsle(ownerId, s.t.length, hva);
    }
    // Bare de siste `grense` tidene trengs for å vite om grensen er nådd.
    if (s.t.length > this.o.grense) s.t = s.t.slice(-this.o.grense);
    if (this.spor.size > 10_000) for (const [k, v] of this.spor) if (!v.t.some((x) => x > fra)) this.spor.delete(k);
  }
}

/** Det som ligger i bufferen for én ting som er slettet for godt (rader.json ved siden av dataene). */
export interface Buffret {
  id: string;
  owner_id: string;
  name: string;
  path: string;
  type: 'file' | 'folder';
  size: number;
  purged_at: number;
  files: Record<string, unknown>[];
  versions: Record<string, unknown>[];
  /** Låste mapper i det som ble slettet (de pakkede nøklene). */
  laast?: Record<string, unknown>[];
}
