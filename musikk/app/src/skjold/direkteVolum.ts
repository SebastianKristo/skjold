// Bare ett kall om gangen. Mellomverdier erstattes av siste fingerposisjon.
// Ved slipp går sluttverdien foran eventuell ventetid, også på trege enheter.
export function direkteVolum(send: (v: number) => Promise<unknown>, ferdig: (feil?: unknown) => void, intervall = 80, sjekk?: () => Promise<unknown>) {
  let kontroll: Promise<unknown> | undefined;
  let kontrollfeil: unknown;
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
    // Kontroller rommet én gang før vi leser siste fingerposisjon.
    if (sjekk && !kontroll) {
      const aktiv = sjekk();
      kontroll = aktiv;
      sender = true;
      try { await aktiv; }
      catch (feil) {
        if (kontroll === aktiv) kontrollfeil = feil || Error('Kunne ikke kontrollere rommet.');
      }
      sender = false;
      if (kontroll !== aktiv) return void pump();
    }
    if (kontrollfeil) {
      neste = undefined;
      if (avsluttet) ferdig(kontrollfeil);
      return;
    }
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
      if (avsluttet || stoppet) { kontroll = undefined; kontrollfeil = undefined; }
      stoppet = false;
      neste = v;
      avsluttet = slipp;
      void pump();
    },
    stopp() {
      kontroll = undefined;
      stoppet = true;
      neste = undefined;
      sist = undefined;
      clearTimeout(klokke);
    },
  };
}
