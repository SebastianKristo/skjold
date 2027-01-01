// Behold siste svar i minnet mens en nylig besøkt side oppdateres.
// Hver innlogging får sitt eget lager. Sene svar kan bare nå det gamle lageret.

/** Forrige svar fra før appen ble lukket. Bare til å vise noe med en gang; siden hentes alltid på nytt. */
export type Disk = { har(key: string): boolean; les(key: string): unknown; skriv(key: string, data: unknown): void };

export class SideLager {
  private svar = new Map<string, { data: unknown; til: number }>();
  private aktive = new Map<string, Promise<unknown>>();
  private nyeste = new Map<string, number>();
  private fraDisk = new Map<string, unknown>();
  private forhentet?: { key: string; id: string; til: number };
  private nr = 0;
  private disk?: Disk;
  constructor(disk?: Disk) { this.disk = disk; }

  les<T>(key: string): T | undefined {
    const rad = this.svar.get(key);
    if (rad && Date.now() < rad.til) return rad.data as T;
    this.svar.delete(key);
    if (this.disk?.har(key) && !this.fraDisk.has(key)) this.fraDisk.set(key, this.disk.les(key));
    return this.fraDisk.get(key) as T | undefined;
  }

  /** `kilde`: adressen svaret hentes fra. Et kall til en ny adresse venter ikke på et som henger på den gamle. */
  hent<T>(key: string, last: () => Promise<T>, kilde = '', forhent = false): Promise<T> {
    const id = `${kilde}|${key}`;
    // Bare første åpning deler det ferdige svaret. Manuell oppdatering henter på nytt.
    if (this.forhentet?.id === id) {
      const varm = this.forhentet.til > Date.now();
      if (!forhent) this.forhentet = undefined;
      const rad = this.svar.get(key);
      if (varm && rad && !this.aktive.has(id)) return Promise.resolve(rad.data as T);
    }
    if (this.forhentet?.key === key && this.forhentet.id !== id) this.forhentet = undefined;
    const aktiv = this.aktive.get(id);
    if (aktiv) return aktiv as Promise<T>;
    if (forhent) this.forhentet = { key, id, til: Date.now() + 5000 };
    const nr = ++this.nr;
    this.nyeste.set(key, nr);
    const nyest = () => this.nyeste.get(key) === nr;
    const jobb = last().then(data => {
      if (!nyest()) return data;
      this.svar.delete(key);
      if (this.svar.size >= 12) this.svar.delete(this.svar.keys().next().value!);
      this.svar.set(key, { data, til: Date.now() + 45_000 });
      if (this.disk?.har(key)) { this.fraDisk.set(key, data); this.disk.skriv(key, data); }
      return data;
    }).catch(e => {
      if (nyest()) this.svar.delete(key);
      throw e;
    }).finally(() => {
      this.aktive.delete(id);
      if (nyest()) this.nyeste.delete(key);
    });
    this.aktive.set(id, jobb);
    return jobb;
  }
}

let sist: { konto: string; token: string; versjon: number; lager: SideLager } | undefined;
export function sideLager(konto: string, token: string, versjon: number, disk?: () => Disk | undefined) {
  if (!sist || konto !== sist.konto || token !== sist.token || versjon !== sist.versjon) {
    sist = { konto, token, versjon, lager: new SideLager(disk?.()) };
  }
  return sist.lager;
}
