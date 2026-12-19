// Én kø per visning av tidslinjen. Nye synlige måneder går foran bakgrunnsoppdateringer.
export function manedskø<T>(hent: (id: string) => Promise<T>, vis: (id: string, verdi: T) => void) {
  const synlig = new Set<string>();
  const bakgrunn = new Set<string>();
  const startet = new Set<string>();
  const ventTil = new Map<string, number>();
  let stoppet = false;
  let aktive = 0;

  function neste() {
    while (!stoppet && aktive < 3 && (synlig.size || bakgrunn.size)) {
      const kø = synlig.size ? synlig : bakgrunn;
      const id = kø.values().next().value!;
      kø.delete(id);
      bakgrunn.delete(id);
      startet.add(id);
      aktive++;
      void hent(id).then((verdi) => {
        if (!stoppet) vis(id, verdi);
      }, () => {
        // Ved nettfeil skal måneden kunne hentes igjen ved neste rulling.
        startet.delete(id);
        ventTil.set(id, Date.now() + 2000);
      }).finally(() => { aktive--; neste(); });
    }
  }

  return {
    visVindu(ider: string[]) {
      // Ved et langt hopp slippes ustartede forespørsler fra det forrige vinduet.
      synlig.clear();
      for (const id of ider) {
        if (!startet.has(id) && (ventTil.get(id) ?? 0) <= Date.now()) synlig.add(id);
      }
      neste();
    },
    oppdater(ider: string[]) {
      for (const id of ider) if (!startet.has(id)) bakgrunn.add(id);
      neste();
    },
    stopp() {
      stoppet = true;
      synlig.clear();
      bakgrunn.clear();
    },
  };
}
