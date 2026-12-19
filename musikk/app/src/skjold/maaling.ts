export type Metode = 'rom' | 'plass' | 'gated' | 'near';
export type Filter = { f: number; q: number; g: number };
export type Nivaa = { delay_ms: number; gain_db: number };
export type Resultat = {
  filters?: Filter[]; points?: number; clipped?: boolean;
  offset_cm?: number; align?: Nivaa[]; trims?: Nivaa[]; speakers?: { name?: string }[]; warning?: string; t?: number;
  gated?: number; near?: boolean; point?: { valid?: number[]; clipped?: boolean; snr?: number };
};

export function lesFiltre(tekst: string): Filter[] {
  const data = JSON.parse(tekst);
  const liste = Array.isArray(data) ? data : data?.filters ?? data?.cfg?.filters ?? data?.state?.settings?.plugins?.roomeq?.filters;
  if (!Array.isArray(liste) || !liste.length || liste.length > 8) throw Error('Velg en fil med 1–8 romfiltre.');
  return liste.map(b => {
    const f = b?.f, q = b?.q ?? 4, g = b?.g;
    if (![f,q,g].every(Number.isFinite) || f < 40 || f > 300 || q < 0.3 || q > 15 || g < -10 || g > 3) {
      throw Error('Sjekk filtrene. Området er 40–300 Hz, Q 0,3–15 og −10 til +3 dB.');
    }
    return { f, q, g };
  });
}

// Målingen starter før avspilling. Bruk midten av rundreisen for å sammenligne
// klokkene på telefonen og høyttaleren, slik som i enhetens webapp.
export function plan(metode: Metode, data: unknown, start: number, sendt: number, mottatt: number, session: string) {
  const d = data as Record<string, number>;
  if (metode === 'plass') {
    const vent = d.start_at - d.now;
    const skip = (sendt + mottatt) / 2 - start + vent;
    if (!Number.isInteger(d.n) || d.n < 2 || d.n > 12 || !Number.isFinite(skip) || skip < 0 ||
        !Number.isFinite(d.record_s) || d.record_s < 1 || d.record_s > 35 || vent < 0 || vent > 5) throw Error('Ugyldig tidsplan for høyttalerne.');
    return { sek: skip + d.record_s, sti: '/api/placement/analyze?n=' + d.n + '&lead=0.5&skip=' + skip.toFixed(4) };
  }
  if (!(d?.delay >= 0 && d.delay <= 3 && d.dur > 0 && d.dur <= 12)) throw Error('Kunne ikke starte testlyden.');
  const sti = metode === 'rom' ? '/api/roomeq/analyze?' : '/api/speakers/measure?mode=' + metode + '&';
  return { sek: mottatt - start + d.delay + d.dur + 1, sti: sti + 'session=' + encodeURIComponent(session) };
}

export function sammeOppsett(r: Resultat, data: unknown) {
  const d = data as { last?: Resultat; speakers_eff?: Resultat['speakers'] };
  return Number.isFinite(r.t) && r.t === d?.last?.t && !!r.speakers?.length &&
    r.speakers.length === (r.align ?? r.trims)?.length &&
    JSON.stringify(r.speakers) === JSON.stringify(d.speakers_eff);
}
