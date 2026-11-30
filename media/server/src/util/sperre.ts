/**
 * Innloggingssperre (samme regel i alle Skjold-tjenestene): per IP + brukernavn.
 * De første `frie` feilene er gratis. Deretter må man vente 1 s, 2 s, 4 s … (dobbelt for hver feil) opp til `maksMs`.
 * Riktig passord nullstiller. Hver gang en sperre slår inn, logges det (uten passord).
 * Brukernavnet teller også alene (alle IP-er sammen) med fire ganger så mange frie forsøk, fordi
 * X-Forwarded-For kan forfalskes bak en proxy (trustProxy er på).
 */
export class Innloggingssperre {
  private feil = new Map<string, { n: number; til: number; sist: number }>();
  private readonly frie: number;
  private readonly grunnMs: number;
  private readonly maksMs: number;
  private readonly glemMs: number;

  constructor(private o: { frie?: number; grunnMs?: number; maksMs?: number; glemMs?: number; logg?: (m: string) => void; hva?: string } = {}) {
    this.frie = o.frie ?? 5;
    this.grunnMs = o.grunnMs ?? 1000;
    this.maksMs = o.maksMs ?? 15 * 60_000;
    this.glemMs = o.glemMs ?? 24 * 3600_000;
  }

  private nøkler(ip: string, bruker: string): [string, number][] {
    const b = String(bruker ?? '').trim().toLowerCase().slice(0, 200);
    return [[`ip:${ip}|${b}`, this.frie], [`b:${b}`, this.frie * 4]];
  }

  /** Millisekunder til neste forsøk er lov (0 = nå). */
  vent(ip: string, bruker: string, nå = Date.now()): number {
    let ms = 0;
    for (const [k] of this.nøkler(ip, bruker)) {
      const f = this.feil.get(k);
      if (f && f.til > nå) ms = Math.max(ms, f.til - nå);
    }
    return ms;
  }

  /** Et feil passord. Gir ventetiden som nå gjelder. */
  feilet(ip: string, bruker: string, nå = Date.now()): number {
    if (this.feil.size > 50_000) for (const [k, f] of this.feil) if (nå - f.sist > this.glemMs) this.feil.delete(k);
    let ms = 0;
    for (const [k, frie] of this.nøkler(ip, bruker)) {
      const g = this.feil.get(k);
      const n = (g && nå - g.sist < this.glemMs ? g.n : 0) + 1;
      const vent = n > frie ? Math.min(this.maksMs, this.grunnMs * 2 ** Math.min(30, n - frie - 1)) : 0;
      this.feil.set(k, { n, til: nå + vent, sist: nå });
      ms = Math.max(ms, vent);
    }
    if (ms > 0) this.o.logg?.(`Innloggingssperre${this.o.hva ? ` (${this.o.hva})` : ''}: ${JSON.stringify(String(bruker ?? '').slice(0, 100))} fra ${ip} må vente ${Math.ceil(ms / 1000)} s etter for mange feil`);
    return ms;
  }

  /** Riktig passord: glem feilene for denne IP-en og brukeren. */
  lyktes(ip: string, bruker: string) {
    for (const [k] of this.nøkler(ip, bruker)) this.feil.delete(k);
  }
}

/** Feilmeldingen når sperren slår inn (429). */
export const sperretMelding = (ms: number) => `For mange forsøk. Vent ${Math.ceil(ms / 1000)} sekunder og prøv igjen.`;
