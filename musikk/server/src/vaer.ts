import { tolkSymbol, type Vaer } from './stemning.js';

// Været der serveren står, fra MET Norway (Locationforecast 2.0, api.met.no). Gratis og åpent, men MET
// krever en User-Agent som sier hvem vi er, høyst fire desimaler i posisjonen, og at svaret huskes til
// det går ut (Expires). Vi sender bare posisjonen (avrundet til to desimaler, ~1 km), ingen persondata.

export const MET_URL = 'https://api.met.no/weatherdata/locationforecast/2.0/compact';
export const MET_USER_AGENT = 'SkjoldMusikk/1.0';

export interface VaerSvar extends Vaer {
  hentet: string;
}

interface MetSvar {
  properties?: {
    timeseries?: {
      time: string;
      data: {
        instant?: { details?: { air_temperature?: number; wind_speed?: number; cloud_area_fraction?: number } };
        next_1_hours?: { summary?: { symbol_code?: string }; details?: { precipitation_amount?: number } };
        next_6_hours?: { summary?: { symbol_code?: string }; details?: { precipitation_amount?: number } };
      };
    }[];
  };
}

/** Plukk ut været nå (det nærmeste tidspunktet i varselet). */
export function tolkMet(json: MetSvar, na = Date.now()): Vaer | null {
  const serie = json.properties?.timeseries ?? [];
  if (!serie.length) return null;
  let beste = serie[0];
  for (const s of serie) if (Math.abs(Date.parse(s.time) - na) < Math.abs(Date.parse(beste.time) - na)) beste = s;
  const d = beste.data;
  const symbol = d.next_1_hours?.summary?.symbol_code ?? d.next_6_hours?.summary?.symbol_code ?? null;
  let type = tolkSymbol(symbol);
  if (!type) {
    const sky = d.instant?.details?.cloud_area_fraction;
    if (sky == null) return null;
    type = sky < 25 ? 'sol' : sky < 70 ? 'lettskyet' : 'skyet';
  }
  return {
    type,
    tempC: d.instant?.details?.air_temperature ?? null,
    nedborMm: d.next_1_hours?.details?.precipitation_amount ?? null,
    vindMs: d.instant?.details?.wind_speed ?? null,
    symbol,
  };
}

/** Henter og husker været per posisjon (til Expires, minst 10 og høyst 60 minutter). Feil gir null. */
export class VaerKilde {
  private cache = new Map<string, { til: number; v: VaerSvar | null; henter?: Promise<VaerSvar | null> }>();

  constructor(private fetchImpl: typeof fetch = fetch) {}

  async hent(lat: number, lon: number): Promise<VaerSvar | null> {
    const la = Math.round(lat * 100) / 100;
    const lo = Math.round(lon * 100) / 100;
    const key = `${la},${lo}`;
    const hit = this.cache.get(key);
    if (hit && (Date.now() < hit.til || hit.henter)) return hit.henter ?? hit.v;
    const henter = this.last(la, lo, hit?.v ?? null);
    this.cache.set(key, { til: 0, v: hit?.v ?? null, henter });
    return henter;
  }

  private async last(lat: number, lon: number, gammel: VaerSvar | null): Promise<VaerSvar | null> {
    const key = `${lat},${lon}`;
    try {
      const res = await this.fetchImpl(`${MET_URL}?lat=${lat}&lon=${lon}`, {
        headers: { 'User-Agent': MET_USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) throw new Error(`MET svarte ${res.status}`);
      const v = tolkMet((await res.json()) as MetSvar);
      const expires = Date.parse(res.headers.get('expires') ?? '');
      const til = Math.min(Date.now() + 60 * 60_000, Math.max(Date.now() + 10 * 60_000, Number.isFinite(expires) ? expires : 0));
      const svar = v ? { ...v, hentet: new Date().toISOString() } : null;
      this.cache.set(key, { til, v: svar });
      return svar;
    } catch {
      // Prøv igjen om ti minutter; bruk det gamle været så lenge.
      this.cache.set(key, { til: Date.now() + 10 * 60_000, v: gammel });
      return gammel;
    }
  }
}

/** «60.39,5.32» → posisjon, ellers null. */
export function tolkPosisjon(s: string | null | undefined): { lat: number; lon: number } | null {
  const m = (s ?? '').trim().match(/^(-?\d+(?:\.\d+)?)\s*[,; ]\s*(-?\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lon = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}
