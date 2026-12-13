// Referanse for tjenestene: hjerteslag med versjon og oppdateringsfelt, og kommandoene fra Skjold Cloud
// («Oppdater» og «Rull tilbake» i konto-appen). Kopier gjerne fila inn i tjenesten. Ingen avhengigheter (Node 18+,
// eller nettleser/Deno med fetch). Kontrakten står i skjold/sky/README.md, «Oppdateringer med ett trykk».
//
//   const k = lagKommandoKlient({
//     cloud: "https://hjem.skjold-lab.com", serverId, hemmelighet,
//     versjon: () => "1.4.0",
//     oppdatering: async () => ({ siste_versjon: "1.5.0", kan_oppdatere: true, kan_rulle_tilbake: true, forrige_versjon: "1.3.2" }),
//     utfor: async (k) => { /* k.type: "oppdater" | "rull-tilbake", k.versjon: versjonen det gjelder */ return { versjon: "1.5.0" }; },
//   });
//   setInterval(() => k.puls({ name: "Skjold Drive", urls: { remote: "", local: ["http://192.168.1.20:8484"] } }), 60_000);
//
// utfor() kjøres høyst én gang per kommando-id (huskes i minnet, og i `sett` hvis du gir en som overlever omstart).
// Kast en feil for å melde «feil». Starter tjenesten på nytt under oppdateringen, meld «ok» etter oppstart med
// `k.meldFerdig(id, {versjon})` (id-en må lagres før omstarten, f.eks. i en fil).

export function lagKommandoKlient({ cloud, serverId, hemmelighet, versjon, oppdatering, utfor, sett = new Set(), henteTid = 10_000, hent = (...a) => fetch(...a) }) {
  const auth = "Basic " + btoa(serverId + ":" + hemmelighet);
  const kall = async (metode, sti, kropp) => {
    const r = await hent(cloud.replace(/\/$/, "") + sti, { method: metode, signal: AbortSignal.timeout(henteTid),
      headers: { authorization: auth, "content-type": "application/json" }, body: JSON.stringify(kropp) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(data.error_description || data.error || "HTTP " + r.status), { status: r.status });
    return data;
  };
  const meld = (id, status, ekstra = {}) => kall("POST", `/api/cloud/servers/${serverId}/kommando/${id}`, { status, ...ekstra });
  const kjorer = new Set();

  async function håndter(k) {
    if (sett.has(k.id) || kjorer.has(k.id)) return;   // samme kommando kommer igjen til den er besvart
    kjorer.add(k.id);
    sett.add(k.id);
    try {
      await meld(k.id, "startet");
      const r = (await utfor(k)) || {};
      if (r.omstart) return;                          // meldes med meldFerdig() etter oppstart
      await meld(k.id, "ok", { versjon: r.versjon || undefined, melding: r.melding || undefined });
    } catch (e) {
      await meld(k.id, "feil", { melding: String((e && e.message) || e).slice(0, 300) }).catch(() => {});
    } finally { kjorer.delete(k.id); }
  }

  return {
    /** Ett hjerteslag (PUT /api/cloud/servers/<id>). Kommandoene i svaret startes i bakgrunnen. → svaret fra Cloud */
    async puls(felt = {}) {
      const oppd = oppdatering ? await oppdatering() : undefined;
      const svar = await kall("PUT", `/api/cloud/servers/${serverId}`, { ...felt, version: versjon(), ...(oppd ? { oppdatering: oppd } : {}) });
      for (const k of svar.kommandoer || []) if (k.type === "oppdater" || k.type === "rull-tilbake") void håndter(k);
      return svar;
    },
    /** Meld «ok» eller «feil» etter en omstart. */
    meldFerdig: (id, { versjon: v, melding, feil } = {}) => meld(id, feil ? "feil" : "ok", { versjon: v, melding: feil || melding }),
    /** For tester: vent til kommandoene som kjører, er ferdige. */
    async ferdig() { while (kjorer.size) await new Promise((r) => setTimeout(r, 10)); },
  };
}
