// Bare ett kall om gangen. Mellomverdier erstattes av siste fingerposisjon.
// Ved slipp går sluttverdien foran eventuell ventetid, også på trege enheter.
export function direkteVolum(send: (v: number) => Promise<unknown>, ferdig: (feil?: unknown) => void, intervall = 80) {
  let sender = false;
  let neste: number | undefined;
  let sist: number | undefined;
  let tid = 0;
  let klokke: ReturnType<typeof setTimeout> | undefined;
  let avsluttet = false;
  let stoppet = false;

  async function pump() {
    if (stoppet || sender || neste === undefined) return;
    clearTimeout(klokke);
    const vent = tid + intervall - Date.now();
    if (!avsluttet && vent > 0) {
      klokke = setTimeout(pump, vent);
      return;
    }
    const verdi = neste;
    neste = undefined;
    sender = true;
    let feil: unknown;
    if (sist !== verdi) {
      tid = Date.now();
      try { await send(verdi); sist = verdi; }
      catch (e) { feil = e; sist = undefined; }
    }
    sender = false;
    if (stoppet) return;
    if (neste !== undefined) void pump();
    else if (avsluttet) {
      sist = undefined;
      ferdig(feil);
    }
  }

  return {
    endre(v: number, slipp = false) {
      stoppet = false;
      neste = v;
      avsluttet = slipp;
      void pump();
    },
    stopp() {
      stoppet = true;
      neste = undefined;
      sist = undefined;
      clearTimeout(klokke);
    },
  };
}
