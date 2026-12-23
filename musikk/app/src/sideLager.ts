// Behold siste svar i minnet mens en nylig besøkt side oppdateres.
// Hver innlogging får sitt eget lager. Sene svar kan bare nå det gamle lageret.
export class SideLager {
  private svar = new Map<string, { data: unknown; til: number }>();
  private aktive = new Map<string, Promise<unknown>>();

  les<T>(key: string): T | undefined {
    const rad = this.svar.get(key);
    if (rad && Date.now() < rad.til) return rad.data as T;
    this.svar.delete(key);
  }

  hent<T>(key: string, last: () => Promise<T>): Promise<T> {
    const aktiv = this.aktive.get(key);
    if (aktiv) return aktiv as Promise<T>;
    const jobb = last().then(data => {
      this.svar.delete(key);
      if (this.svar.size >= 12) this.svar.delete(this.svar.keys().next().value!);
      this.svar.set(key, { data, til: Date.now() + 45_000 });
      return data;
    }).catch(e => {
      this.svar.delete(key);
      throw e;
    }).finally(() => this.aktive.delete(key));
    this.aktive.set(key, jobb);
    return jobb;
  }
}

let sist: { server: string; token: string; versjon: number; lager: SideLager } | undefined;
export function sideLager(server: string, token: string, versjon: number) {
  if (!sist || server !== sist.server || token !== sist.token || versjon !== sist.versjon) {
    sist = { server, token, versjon, lager: new SideLager() };
  }
  return sist.lager;
}
