export function festetRom(raw: string | null): string[] {
  try {
    const ids = JSON.parse(raw ?? '[]');
    return Array.isArray(ids) ? [...new Set<string>(ids.filter((id: unknown) => typeof id === 'string' && id.length > 0))] : [];
  } catch { return []; }
}

export function veksleFeste(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter(x => x !== id) : [id, ...ids];
}

export function sammeRom(a: string[], b: string[]) {
  return a.length > 1 && a.length === b.length && new Set(a).size === a.length &&
    new Set(b).size === b.length && a.every(id => b.includes(id));
}

export type Rom = { vert: string; status?: { lyrionSpiller: string; pa: boolean; demp: boolean } };

// Ikke gjett hvilken spiller som menes når to adresser annonserer samme id.
export function volumRom<T extends Rom>(liste: T[], medlemmer: string[]): T[] {
  if (!sammeRom(medlemmer, medlemmer)) return [];
  const rom = liste.filter(r => r.status && medlemmer.includes(r.status.lyrionSpiller));
  if (!sammeRom(medlemmer, rom.map(r => r.status!.lyrionSpiller)) ||
      new Set(rom.map(r => r.vert)).size !== rom.length || rom.some(r => !r.status?.pa || r.status.demp)) return [];
  return rom;
}

type SoneRom = { vert: string; status?: { lyrionSpiller: string; lyrionServer: string } };
type Synk = { medlemmer: string[] };

// Behold rekkefølgen fra festede rom. Like spiller-ID-er på ulike servere er uavhengige.
export function romkort<T extends SoneRom>(rader: T[], synk: Map<string, Synk[]>) {
  const vist = new Set<string>();
  return rader.flatMap(r => {
    if (vist.has(r.vert)) return [];
    const server = r.status?.lyrionServer || '';
    const liste = server ? rader.filter(x => x.status?.lyrionServer === server && x.status.lyrionSpiller) : [];
    const id = r.status?.lyrionSpiller || '';
    const gruppe = synk.get(server)?.find(g => g.medlemmer.includes(id));
    const medlemmer = gruppe?.medlemmer ?? [id];
    const rom = gruppe ? liste.filter(x => medlemmer.includes(x.status!.lyrionSpiller)) : [r];
    rom.forEach(x => vist.add(x.vert));
    return [{ server, liste, rom, medlemmer }];
  });
}

export function soneNokkel(grupper: Synk[]) {
  return JSON.stringify(grupper.map(g => [...g.medlemmer].sort()).sort());
}
