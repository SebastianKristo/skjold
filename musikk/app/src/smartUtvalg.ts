import type { Track } from './types';

export type Periode = 7 | 30;
export type Lytting = { playedAt: string; track: Track };
const dag = 86_400_000;

// En avspilling i dag teller dobbelt så mye som en midt i perioden.
export function smartUtvalg(historikk: Lytting[], periode: Periode, antall: number, festet: Set<string>, naa = Date.now()) {
  const rang = new Map<string, { spor: Track; vekt: number; sist: number }>();
  for (const { playedAt, track } of historikk) {
    const tid = Date.parse(playedAt);
    const alder = naa - tid;
    if (!Number.isFinite(tid) || alder < 0 || alder >= periode * dag || !track?.id || festet.has(track.id)) continue;
    if (track.book || track.podcast || track.radio || track.url || /^(book|audiobook|radio|podcast)(:|$)/i.test(track.sourceId)) continue;
    const forrige = rang.get(track.id);
    rang.set(track.id, {
      spor: forrige && forrige.sist > tid ? forrige.spor : track,
      sist: Math.max(tid, forrige?.sist ?? 0),
      vekt: (forrige?.vekt ?? 0) + 2 ** (-2 * alder / (periode * dag)),
    });
  }
  return [...rang.values()].sort((a,b) => b.vekt - a.vekt || b.sist - a.sist).slice(0, antall).map(r => r.spor);
}

export async function lesHistorikk(hent: (before?: string) => Promise<{ items: Lytting[] }>, periode: Periode, aktiv: () => boolean) {
  const historikk: Lytting[] = [];
  const grense = Date.now() - periode * dag;
  let markor: string | undefined;
  while (aktiv()) {
    const { items } = await hent(markor);
    const siste = items.at(-1)?.playedAt;
    if (!siste || (markor && siste >= markor)) break;
    historikk.push(...items);
    if (items.length < 100 || Date.parse(siste) <= grense) break;
    markor = siste;
  }
  return historikk;
}

// Behold gamle spor til nye filer finnes. Et mislykket bytte skal ikke tømme telefonen.
export function beholdUtvalg(onsket: string[], tidligere: string[], klar: (id: string) => boolean) {
  const mangler = onsket.filter(id => !klar(id)).length;
  return [...onsket, ...tidligere.filter(id => !onsket.includes(id) && klar(id)).slice(0, mangler)];
}
