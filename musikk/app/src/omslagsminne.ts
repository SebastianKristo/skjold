type Spor = { coverId?: string | null };
export function nesteOmslag(s: { queue: Spor[]; index: number; repeat: string }) {
  const { queue, index, repeat } = s;
  if (!queue[index] || repeat === 'single') return;
  const neste = queue[index + 1] ?? (repeat === 'all' ? queue[0] : undefined);
  if (neste?.coverId && neste.coverId !== queue[index].coverId) return neste.coverId;
}

// Bare referanser til nylig dekodede omslag. Bilder som vises, eies fortsatt
// av visningen. Operativsystemet kan rydde resten uten å slette filer.
export class Omslagsminne<T> {
  private bilder = new Map<string, { bilde: T; kost: number }>();
  private brukt = 0;
  private readonly grense: number;
  constructor(grense = 12 * 1024 * 1024) { this.grense = grense; }
  les(id: string) {
    const rad = this.bilder.get(id);
    if (!rad) return;
    this.bilder.delete(id);
    this.bilder.set(id, rad);
    return rad.bilde;
  }
  legg(id: string, bilde: T, kost: number) {
    if (!(kost > 0 && kost <= this.grense)) return;
    this.brukt -= this.bilder.get(id)?.kost ?? 0;
    this.bilder.delete(id);
    this.bilder.set(id, { bilde, kost });
    this.brukt += kost;
    for (const [key, rad] of this.bilder) {
      if (this.brukt <= this.grense && this.bilder.size <= 12) break;
      this.bilder.delete(key);
      this.brukt -= rad.kost;
    }
  }
  tom() { this.bilder.clear(); this.brukt = 0; }
}
