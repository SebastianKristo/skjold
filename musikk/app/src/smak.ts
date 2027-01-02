// Forslag uten server: hva du pleier å høre på denne tiden av døgnet, og hva du hopper over.
// Alt regnes ut på telefonen fra historikken som alt ligger der. Ingenting sendes noe sted.
// Ren logikk uten React Native, så den kan testes i Node (test/smak.test.ts).

/** Natt, morgen, dag og kveld. */
export const dagdel = (tid: Date) => Math.floor(tid.getHours() / 6);
const DAG = 86_400_000;

/**
 * Sangene i historikken, sortert etter hva som passer nå. Det du har spilt på denne tiden av døgnet teller mest,
 * så hvor ofte, så hvor nylig. Høyst to sanger per artist blant de første, så forsiden ikke blir ensformig.
 */
export function tidsforslag(historikk: { id: string; tid: string }[], artist: (id: string) => string | undefined, naa: number): string[] {
  const del = dagdel(new Date(naa));
  const poeng = new Map<string, number>();
  const sist = new Map<string, number>();
  for (const h of historikk) {
    const t = Date.parse(h.tid);
    if (!Number.isFinite(t)) continue;
    poeng.set(h.id, (poeng.get(h.id) ?? 0) + 1.5 + (dagdel(new Date(t)) === del ? 4 : 0));
    sist.set(h.id, Math.max(sist.get(h.id) ?? 0, t));
  }
  const rekke = [...poeng.keys()].sort((a, b) => poeng.get(b)! + 3 / (1 + Math.max(0, naa - sist.get(b)!) / DAG) - poeng.get(a)! - 3 / (1 + Math.max(0, naa - sist.get(a)!) / DAG) || sist.get(b)! - sist.get(a)!);
  const antall = new Map<string, number>();
  const forst: string[] = [], resten: string[] = [];
  for (const id of rekke) {
    const a = (artist(id) ?? '').toLocaleLowerCase('nb');
    const n = antall.get(a) ?? 0;
    antall.set(a, n + 1);
    (n < 2 ? forst : resten).push(id);
  }
  return [...forst, ...resten];
}

export type Smak = Record<string, number>;
const nokkel = (artist: string) => artist.split(/,|&| feat\.? | ft\.? /i)[0]!.trim().toLocaleLowerCase('nb');
const GRENSE = 10;

/** Hørt ferdig gir ett poeng til artisten. Hoppet over tidlig gir to minus. Alt imellom sier ingenting. */
export function laerSmak(smak: Smak, artist: string, spiltMs: number, lengdeMs: number | undefined): Smak {
  const a = nokkel(artist);
  if (!a) return smak;
  const hoppet = spiltMs < 30_000 && (!lengdeMs || (lengdeMs > 60_000 && spiltMs < lengdeMs / 2));
  const ferdig = !!lengdeMs && spiltMs >= lengdeMs * 0.8;
  if (!hoppet && !ferdig) return smak;
  const ny = Math.max(-GRENSE, Math.min(GRENSE, (smak[a] ?? 0) + (hoppet ? -2 : 1)));
  const { [a]: _, ...resten } = smak;
  return ny ? { ...resten, [a]: ny } : resten;
}

/** Radioen: artister du ofte hopper over, tas ut eller kommer sist. Rekkefølgen ellers er radioens egen. */
export function rangerRadio<T extends { artist: string }>(spor: T[], smak: Smak): T[] {
  const p = (t: T) => smak[nokkel(t.artist)] ?? 0;
  const uten = spor.filter((t) => p(t) > -6);
  // Ikke tøm radioen. Blir det for lite igjen, beholdes alt.
  const liste = uten.length >= Math.min(5, spor.length) ? uten : spor;
  return [...liste.filter((t) => p(t) >= -1), ...liste.filter((t) => p(t) < -1)];
}

export function lesSmak(v: unknown): Smak {
  return v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([k, n]) => k && typeof n === 'number' && Number.isFinite(n) && n !== 0).slice(-500)) as Smak : {};
}
