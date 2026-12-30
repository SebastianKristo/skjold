// Hvilke YouTube-treff serveren skal gjøre klare før du trykker. Da slipper sangen å vente på oppslaget.
// Ren logikk uten React Native, så den kan testes i Node (test/forhaand.test.ts).

type Treff = { url: string; kind?: string; have?: boolean };

/** To om gangen: hver sang er en hel nedlasting på serveren, og den du trykker på, skal ikke stå i kø. */
export const ANTALL = 2;
/** Så mange av de øverste treffene gjøres klare til sammen, og så lenge er det mellom hver pulje. */
export const MAKS = 4;
export const PULJE_MS = 2500;
/** Vent til treffene har stått stille litt, så hvert delord i søket ikke henter sine egne sanger. */
export const RO_MS = 500;
const HUSK_MS = 30 * 60_000;

export const ytId = (url: string) => /[?&]v=([\w-]{11})(?:&|$)/.exec(url)?.[1];

export function lagForhaand(naa: () => number = Date.now) {
  const gjort = new Map<string, number>();
  return {
    /** De neste av de øverste sangene du ikke har, og som vi ikke nettopp har spurt om. */
    velg(treff: Treff[], antall = ANTALL): string[] {
      const ids = treff.filter((t) => !t.have && (t.kind ?? 'song') === 'song').map((t) => ytId(t.url)).filter((x): x is string => !!x);
      const nye = [...new Set(ids)].slice(0, MAKS).filter((id) => naa() - (gjort.get(id) ?? -Infinity) > HUSK_MS).slice(0, antall);
      for (const id of nye) gjort.set(id, naa());
      if (gjort.size > 200) for (const id of [...gjort.keys()].slice(0, 100)) gjort.delete(id);
      return nye;
    },
  };
}
