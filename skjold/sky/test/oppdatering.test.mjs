// Oppdateringer med ett trykk: versjon og oppdateringsfelt i hjerteslaget, kommandokø i Cloud, levering i svaret på
// hjerteslaget, resultat fra serveren og referanseklienten i klient/kommandoer.mjs.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { lagMiniflare, api, B, vent } from "./hjelp.mjs";
import { lagKommandoKlient } from "../klient/kommandoer.mjs";

const OLA = "ola@test.no", KARI = "kari@test.no", PER = "per@test.no";
let mf, drive, musikk;
before(async () => {
  mf = lagMiniflare({ bindings: { OIDC_ISSUER: "https://sky.test" } });
  drive = await kobl({ kind: "skjold-drive", name: "Drive", version: "1.4.0", urls: { remote: "https://drive.eksempel.no", local: [] } });
  musikk = await kobl({ kind: "skjold-musikk", name: "Musikk", version: "3.0", urls: { remote: "", local: ["http://192.168.1.20:4747"] } });
  assert.equal((await api(mf, "POST", `/api/hjem/konto/servere/${drive.server_id}/medlemmer`, OLA, { epost: KARI, admin: true })).status, 200);
  assert.equal((await api(mf, "POST", `/api/hjem/konto/servere/${drive.server_id}/medlemmer`, OLA, { epost: PER })).status, 200);
});
after(async () => { await mf.dispose(); });

async function kobl(kropp) {
  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", OLA, { navn: "Test" })).data;
  const r = await mf.dispatchFetch(B + "/api/cloud/pair/auto", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + nokkel },
    body: JSON.stringify({ redirect_uris: [], remote: { enabled: false }, ...kropp }) });
  assert.equal(r.status, 200);
  return r.json();
}
const basic = (srv) => "Basic " + Buffer.from(srv.server_id + ":" + srv.server_secret).toString("base64");
async function puls(srv, kropp) {
  const r = await mf.dispatchFetch(B + "/api/cloud/servers/" + srv.server_id, { method: "PUT", headers: { "content-type": "application/json", authorization: basic(srv) },
    body: JSON.stringify({ name: "Drive", urls: { remote: "https://drive.eksempel.no", local: [] }, ...kropp }) });
  return { status: r.status, data: await r.json() };
}
async function svar(srv, kid, kropp) {
  const r = await mf.dispatchFetch(B + `/api/cloud/servers/${srv.server_id}/kommando/${kid}`, { method: "POST", headers: { "content-type": "application/json", authorization: basic(srv) }, body: JSON.stringify(kropp) });
  return { status: r.status, data: await r.json() };
}
const status = async (epost, id) => (await api(mf, "GET", "/api/hjem/konto/status", epost)).data.boliger.flatMap((b) => b.servere).find((x) => x.id === id);

test("hjerteslag: siste versjon og hva serveren kan; ugyldige felt avvises", async () => {
  for (const oppdatering of [[1], { siste_versjon: "1.5.0 ; rm -rf" }, { siste_versjon: "1.5", forrige_versjon: "x".repeat(60) }]) {
    assert.equal((await puls(drive, { version: "1.4.0", oppdatering })).status, 400, JSON.stringify(oppdatering));
  }
  const r = await puls(drive, { version: "1.4.0", oppdatering: { siste_versjon: "1.10.0", kan_oppdatere: true, kan_rulle_tilbake: true, forrige_versjon: "1.3.2" } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.kommandoer, []);
  const x = await status(OLA, drive.server_id);
  assert.equal(x.siste_versjon, "1.10.0");
  assert.equal(x.ny_versjon, true);            // 1.10.0 er nyere enn 1.4.0
  assert.equal(x.kan_oppdatere, true);
  assert.equal(x.kommando, null);
  // Bare latest_version (eldre tjenester): ny versjon vises, men kan ikke oppdateres fra Cloud
  await mf.dispatchFetch(B + "/api/cloud/servers/" + musikk.server_id, { method: "PUT", headers: { "content-type": "application/json", authorization: basic(musikk) },
    body: JSON.stringify({ name: "Musikk", version: "3.0", latest_version: "3.1", urls: { remote: "", local: ["http://192.168.1.20:4747"] } }) });
  const m = await status(OLA, musikk.server_id);
  assert.deepEqual([m.ny_versjon, m.kan_oppdatere], [true, false]);
  assert.equal((await api(mf, "POST", `/api/hjem/konto/servere/${musikk.server_id}/kommando`, OLA, { type: "oppdater" })).status, 409);
  const o = await api(mf, "GET", "/api/hjem/konto/oppdateringer", OLA);
  assert.deepEqual(o.data.servere.map((s) => s.id).sort(), [drive.server_id, musikk.server_id].sort());
});

test("konto: bare eier og admin kan sende; én om gangen", async () => {
  assert.equal((await api(mf, "POST", `/api/hjem/konto/servere/${drive.server_id}/kommando`, PER, { type: "oppdater" })).status, 403);
  assert.equal((await api(mf, "POST", `/api/hjem/konto/servere/${drive.server_id}/kommando`, "ukjent@test.no", { type: "oppdater" })).status, 404);
  assert.equal((await api(mf, "POST", `/api/hjem/konto/servere/${drive.server_id}/kommando`, OLA, { type: "slett-alt" })).status, 400);
  const r = await api(mf, "POST", `/api/hjem/konto/servere/${drive.server_id}/kommando`, KARI, { type: "oppdater" });
  assert.equal(r.status, 202, JSON.stringify(r.data));
  assert.equal(r.data.kommando.versjon, "1.10.0");
  assert.equal(r.data.kommando.status, "venter");
  assert.equal((await api(mf, "POST", `/api/hjem/konto/servere/${drive.server_id}/kommando`, OLA, { type: "rull-tilbake" })).status, 409);
});

test("kommandoen kommer i hjerteslaget til serveren svarer; resultatet gir varsel", async () => {
  const p1 = await puls(drive, { version: "1.4.0" });
  assert.equal(p1.data.kommandoer.length, 1);
  const k = p1.data.kommandoer[0];
  assert.deepEqual(Object.keys(k).sort(), ["id", "type", "versjon"]);
  assert.equal(k.type, "oppdater");
  assert.equal((await puls(drive, { version: "1.4.0" })).data.kommandoer[0].id, k.id);   // sendes igjen til svar
  assert.equal((await status(OLA, drive.server_id)).kommando.status, "sendt");
  // Andre servere kan ikke svare for den
  assert.equal((await svar(musikk, k.id, { status: "ok" })).status, 404);
  const feilNokkel = await mf.dispatchFetch(B + `/api/cloud/servers/${drive.server_id}/kommando/${k.id}`, { method: "POST", headers: { "content-type": "application/json", authorization: basic(musikk) }, body: "{}" });
  assert.equal(feilNokkel.status, 401);
  assert.equal((await svar(drive, k.id, { status: "kanskje" })).status, 400);
  assert.equal((await svar(drive, k.id, { status: "startet" })).status, 200);
  assert.equal((await status(OLA, drive.server_id)).kommando.status, "startet");
  assert.deepEqual((await puls(drive, { version: "1.4.0" })).data.kommandoer, []);   // startet: ikke sendt igjen
  assert.equal((await svar(drive, k.id, { status: "ok", versjon: "1.10.0", melding: "Ferdig på 40 s" })).status, 200);
  const x = await status(OLA, drive.server_id);
  assert.equal(x.kommando.status, "ok");
  assert.equal(x.versjon, "1.10.0");
  assert.equal(x.ny_versjon, false);
  // Varsel til eieren og til Kari, som trykket
  for (const e of [OLA, KARI]) {
    const v = (await api(mf, "GET", "/api/hjem/konto/varsler", e)).data.varsler;
    assert.ok(v.some((y) => y.tittel === "Drive er oppdatert til 1.10.0"), e);
  }
  assert.ok(!(await api(mf, "GET", "/api/hjem/konto/varsler", PER)).data.varsler.length);
  // Et nytt svar etter at den er ferdig, endrer ingenting
  assert.equal((await svar(drive, k.id, { status: "feil" })).data.kommando.status, "ok");
});

test("rull tilbake med feil fra serveren gir advarsel", async () => {
  const r = await api(mf, "POST", `/api/hjem/konto/servere/${drive.server_id}/kommando`, OLA, { type: "rull-tilbake" });
  assert.equal(r.status, 202);
  assert.equal(r.data.kommando.versjon, "1.3.2");
  const k = (await puls(drive, { version: "1.10.0", oppdatering: { siste_versjon: "1.10.0", kan_oppdatere: true, kan_rulle_tilbake: true, forrige_versjon: "1.3.2" } })).data.kommandoer[0];
  assert.equal(k.type, "rull-tilbake");
  await svar(drive, k.id, { status: "feil", melding: "Fant ikke forrige bilde" });
  const v = (await api(mf, "GET", "/api/hjem/konto/varsler", OLA)).data.varsler[0];
  assert.equal(v.nivå, "advarsel");
  assert.equal(v.tittel, "Drive ble ikke rullet tilbake");
  assert.equal(v.tekst, "Fant ikke forrige bilde");
});

test("referanseklienten: hjerteslag, utfører én gang og melder resultatet", async () => {
  let v = "3.0";
  const kjort = [];
  const k = lagKommandoKlient({ cloud: B, serverId: musikk.server_id, hemmelighet: musikk.server_secret, hent: (u, i) => mf.dispatchFetch(u, i),
    versjon: () => v,
    oppdatering: async () => ({ siste_versjon: "3.1", kan_oppdatere: true }),
    utfor: async (x) => { kjort.push(x); await vent(50); v = x.versjon; return { versjon: x.versjon }; } });
  await k.puls({ name: "Musikk", urls: { remote: "", local: ["http://192.168.1.20:4747"] } });
  assert.equal((await api(mf, "POST", `/api/hjem/konto/servere/${musikk.server_id}/kommando`, OLA, { type: "oppdater" })).status, 202);
  await k.puls({ name: "Musikk", urls: { remote: "", local: [] } });
  await k.puls({ name: "Musikk", urls: { remote: "", local: [] } });   // samme kommando igjen: kjøres ikke to ganger
  await k.ferdig();
  assert.equal(kjort.length, 1);
  assert.deepEqual([kjort[0].type, kjort[0].versjon], ["oppdater", "3.1"]);
  const x = await status(OLA, musikk.server_id);
  assert.equal(x.kommando.status, "ok");
  assert.equal(x.versjon, "3.1");
  assert.equal(x.ny_versjon, false);
});

test("takstgrense: 10 kommandoer i timen per server", async () => {
  let s = 0;
  for (let i = 0; i < 12; i++) {
    const r = await api(mf, "POST", `/api/hjem/konto/servere/${drive.server_id}/kommando`, OLA, { type: "rull-tilbake" });
    s = r.status;
    if (r.status === 202) { const k = (await puls(drive, { version: "1.10.0" })).data.kommandoer[0]; await svar(drive, k.id, { status: "ok" }); }
    if (s === 429) break;
  }
  assert.equal(s, 429);
});
