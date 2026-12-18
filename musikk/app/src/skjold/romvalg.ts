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
