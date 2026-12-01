/**
 * Startposisjon regnet ut på serveren (`resume` i POST /api/items/:id/playback, docs/API.md «Playback»). Da kan
 * klienten be om avspilling med en gang, uten å vente på elementet (GET /api/items/:id) for å lese den lagrede
 * posisjonen først. Samme regler som `resumeStart` i web/src/player/comfort.ts.
 */

export interface ResumeRequest {
  /** «Spol tilbake når du fortsetter» i sekunder (0–60). */
  rewind: number;
  /** «Se sammen»: en oppgitt startposisjon brukes alltid som den er. */
  party: boolean;
}

/** `resume` fra forespørselen, eller null når klienten ikke ba om det (da gjelder `startPosition` som før). */
export function parseResume(v: unknown): ResumeRequest | null {
  if (v === true) return { rewind: 0, party: false };
  if (!v || typeof v !== 'object') return null;
  const o = v as { rewind?: unknown; party?: unknown };
  const r = Number(o.rewind);
  return { rewind: Number.isFinite(r) ? Math.max(0, Math.min(60, r)) : 0, party: o.party === true };
}

/**
 * Startposisjon (ren – testet). Fortsetter vi fra en lagret posisjon (ingen `t`, eller `t` lik den lagrede innen 2 s –
 * «Fortsett fra …»), starter vi `rewind` sekunder før. En egen `t` (undertekstredigering, «Se sammen») brukes som den er.
 * En lagret posisjon teller bare når tittelen ikke er sett ferdig og posisjonen er over 30 s.
 */
export function resumeStart(o: { t: number | null; saved: number; played: boolean; rewind: number; party: boolean }): number {
  const saved = !o.played && o.saved > 30 ? o.saved : 0;
  if (o.t != null) {
    const t = Math.max(0, o.t);
    if (o.party || !saved || Math.abs(t - saved) > 2) return t;
    return Math.max(0, t - o.rewind);
  }
  return saved ? Math.max(0, saved - o.rewind) : 0;
}

/** `startPosition` fra forespørselen som tall, eller null når den mangler. */
export function requestedStart(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, n) : null;
}
