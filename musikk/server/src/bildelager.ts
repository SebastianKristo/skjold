// Hold minnegrensen riktig også når bakgrunnsjobben fjerner et ferdig bilde.
export class Bildelager<T extends { body: Buffer }> {
  private poster = new Map<string, T>();
  private brukt = 0;
  constructor(private grense: number) {}

  hent(id: string) {
    const bilde = this.poster.get(id);
    if (bilde) {
      this.poster.delete(id);
      this.poster.set(id, bilde);
    }
    return bilde;
  }

  fjern(id: string) {
    const bilde = this.poster.get(id);
    if (bilde) {
      this.brukt -= bilde.body.length;
      this.poster.delete(id);
    }
  }

  husk(id: string, bilde: T) {
    if (bilde.body.length >= 4 * 1024 * 1024 || bilde.body.length > this.grense) return;
    this.fjern(id);
    this.poster.set(id, bilde);
    this.brukt += bilde.body.length;
    while (this.brukt > this.grense) this.fjern(this.poster.keys().next().value!);
  }
}

// Kort og full artistside spør samme kilde samtidig. Del bare selve kildekallet.
export function delOppslag<T>() {
  const aktive = new WeakMap<object, Map<string, Promise<T>>>();
  return (kilde: object, id: string, last: () => Promise<T>) => {
    let map = aktive.get(kilde);
    if (!map) {
      map = new Map();
      aktive.set(kilde, map);
    }
    const eksisterende = map.get(id);
    if (eksisterende) return eksisterende;
    const jobb = last().finally(() => map.delete(id));
    map.set(id, jobb);
    return jobb;
  };
}

// Bare spekulative oppslag går gjennom køen. Synlige bilder går rett til cachedImage.
export class Bildeko {
  private venter = new Map<string, () => Promise<unknown>>();
  private aktive = new Set<string>();
  leggTil(key: string, hent: () => Promise<unknown>) {
    if (this.aktive.has(key) || this.venter.has(key)) return;
    if (this.venter.size >= 48) this.venter.delete(this.venter.keys().next().value!);
    this.venter.set(key, hent);
    this.neste();
  }

  private neste() {
    if (this.aktive.size >= 4) return;
    const rad = this.venter.entries().next().value;
    if (!rad) return;
    const [key, hent] = rad;
    this.venter.delete(key);
    this.aktive.add(key);
    void Promise.resolve().then(hent).catch(() => undefined).finally(() => {
      this.aktive.delete(key);
      this.neste();
    });
  }
}
