// Tilfeldig rekkefølge som sprer sanger av samme artist utover køen, så de ikke kommer rett etter hverandre.
// Ren logikk uten React Native, så den kan testes i Node (test/stokk.test.ts).

/** Hver artist får sangene sine jevnt fordelt over hele køen, med litt tilfeldig forskyvning. Så sorteres alt etter plass. */
export function spredtStokk<T extends { artist?: string }>(liste: T[], tilfeldig: () => number = Math.random): T[] {
  const grupper = new Map<string, T[]>();
  for (const t of liste) {
    const a = (t.artist ?? '').split(/,|&| feat\.? | ft\.? /i)[0]!.trim().toLocaleLowerCase('nb');
    grupper.set(a, [...(grupper.get(a) ?? []), t]);
  }
  const plassert: { t: T; plass: number }[] = [];
  for (const gruppe of grupper.values()) {
    // Vanlig stokking innenfor artisten.
    for (let i = gruppe.length - 1; i > 0; i--) {
      const j = Math.floor(tilfeldig() * (i + 1));
      [gruppe[i], gruppe[j]] = [gruppe[j]!, gruppe[i]!];
    }
    const steg = 1 / gruppe.length;
    const start = tilfeldig() * steg;
    gruppe.forEach((t, i) => plassert.push({ t, plass: start + i * steg + (tilfeldig() - 0.5) * steg * 0.4 }));
  }
  return plassert.sort((a, b) => a.plass - b.plass).map((p) => p.t);
}
