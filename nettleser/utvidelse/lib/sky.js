// Klient for Skjold Cloud (synk-API-et i nettleser/docs/KONTRAKT.md).
// `hent` kan byttes ut i testene.

export class SkyFeil extends Error {
  constructor(status, melding, svar) {
    super(melding);
    this.status = status;
    this.svar = svar;
  }
}

export function lagSky(base, token, hent = (...a) => fetch(...a)) {
  const kall = async (metode, sti, kropp, godta = []) => {
    const hoder = { Accept: "application/json" };
    if (token) hoder.Authorization = "Bearer " + token;
    if (kropp !== undefined) hoder["Content-Type"] = "application/json";
    let svar;
    try {
      svar = await hent(base.replace(/\/+$/, "") + sti, {
        method: metode,
        headers: hoder,
        body: kropp === undefined ? undefined : JSON.stringify(kropp),
        credentials: "omit",
        cache: "no-store",
      });
    } catch (e) {
      throw new SkyFeil(0, "Får ikke kontakt med Skjold Cloud");
    }
    let json = null;
    try {
      json = await svar.json();
    } catch {
      json = null;
    }
    if (svar.ok || godta.includes(svar.status)) return { status: svar.status, json };
    const tekst = {
      401: "Enheten er ikke koblet til lenger",
      403: "Ingen tilgang",
      410: "Koden er utløpt eller avvist",
      413: "For mye data",
    }[svar.status] || `Skjold Cloud svarte ${svar.status}`;
    throw new SkyFeil(svar.status, tekst, json);
  };

  return {
    // Kobling
    start: (navn) => kall("POST", "/api/nettleser/koble/start", { navn }).then((r) => r.json),
    token: (kode, hemmelig) => kall("POST", "/api/nettleser/koble/token", { kode, hemmelig }, [202]),
    // Synk
    meg: () => kall("GET", "/api/nettleser/meg").then((r) => r.json),
    tjenester: () => kall("GET", "/api/nettleser/tjenester").then((r) => r.json || {}),
    data: (bareMeta = false) => kall("GET", "/api/nettleser/data" + (bareMeta ? "?bare=meta" : "")).then((r) => (r.json && r.json.blokker) || {}),
    // Gir { ok, t } eller { konflikt: true, t } ved 409.
    lagre: async (navn, data, forrige) => {
      const kropp = { data };
      if (forrige) kropp.forrige = forrige;
      const r = await kall("PUT", "/api/nettleser/data/" + encodeURIComponent(navn), kropp, [409]);
      if (r.status === 409) return { konflikt: true, t: r.json && r.json.t };
      return r.json || { ok: true };
    },
    kobleFra: () => kall("DELETE", "/api/nettleser/token"),
  };
}
