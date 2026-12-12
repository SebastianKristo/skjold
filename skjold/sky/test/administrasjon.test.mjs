// Administrasjon i Skjold Cloud (Valhalla): roller (tjenesteeier, administrator, support), sikkerhet, roller og servere.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { lagMiniflare, api, B } from "./hjelp.mjs";

let mf;
before(() => { mf = lagMiniflare({ bindings: { OWNER_EMAILS: "sjef@skjold.no" } }); });
after(async () => { await mf.dispose(); });
const send = (sti, { metode = "POST", kropp, bruker, cookie, headers = {} } = {}) => mf.dispatchFetch(B + sti, { method: metode, redirect: "manual",
  headers: { ...(bruker ? { "x-skjold-user": bruker } : {}), ...(cookie ? { cookie } : {}), ...(kropp && typeof kropp !== "string" ? { "content-type": "application/json" } : {}), ...headers },
  body: kropp === undefined ? undefined : typeof kropp === "string" ? kropp : JSON.stringify(kropp) });
const vent = (ms) => new Promise((r) => setTimeout(r, ms));

test("roller: support kan bare lese, bare tjenesteeieren gir roller, og alt loggføres med av", async () => {
  await api(mf, "GET", "/api/hjem/steder", "stine@test.no");   // kontoen finnes i registeret
  await api(mf, "GET", "/api/hjem/steder", "ola@test.no");
  // ingen rolle: ingen tilgang, adminRolle er null
  assert.equal((await api(mf, "GET", "/api/valhalla/oversikt", "stine@test.no")).status, 403);
  assert.equal((await api(mf, "GET", "/api/hjem/meg", "stine@test.no")).data.adminRolle, null);
  assert.equal((await api(mf, "GET", "/api/hjem/meg", "sjef@skjold.no")).data.adminRolle, "eier");
  // ukjent rolle avvises; tjenesteeieren gir support med kortformen rolle
  assert.equal((await api(mf, "POST", "/api/valhalla/kontoer/stine%40test.no", "sjef@skjold.no", { rolle: "superbruker" })).status, 400);
  const r = await api(mf, "POST", "/api/valhalla/kontoer/stine%40test.no", "sjef@skjold.no", { rolle: "support" });
  assert.equal(r.status, 200); assert.equal(r.data.support, true); assert.equal(r.data.admin, false);
  const meg = (await api(mf, "GET", "/api/hjem/meg", "stine@test.no")).data;
  assert.equal(meg.adminRolle, "support"); assert.equal(meg.valhalla, false);   // eldre klienter ser ingen skriverettigheter
  // support leser alt …
  for (const sti of ["oversikt", "kontoer", "steder", "enheter", "logg", "statistikk", "servere", "sikkerhet", "roller"]) {
    assert.equal((await api(mf, "GET", "/api/valhalla/" + sti, "stine@test.no")).status, 200, sti);
  }
  assert.equal((await api(mf, "GET", "/api/valhalla/oversikt", "stine@test.no")).data.rolle, "support");
  // … men kan ikke endre noe, heller ikke logge inn som andre
  assert.equal((await api(mf, "POST", "/api/valhalla/kontoer/ola%40test.no", "stine@test.no", { sperret: true })).status, 403);
  assert.equal((await api(mf, "POST", "/api/valhalla/vedlikehold", "stine@test.no", { aktiv: true })).status, 403);
  assert.equal((await api(mf, "POST", "/api/valhalla/som", "stine@test.no", { epost: "ola@test.no" })).status, 403);
  assert.equal((await api(mf, "GET", "/api/valhalla/kontoer", "sjef@skjold.no")).data.find((x) => x.epost === "ola@test.no").sperret, false);
  // en administrator kan ikke gi roller, og tjenesteeieren kan ikke få en rolle
  await api(mf, "POST", "/api/valhalla/kontoer/ola%40test.no", "sjef@skjold.no", { rolle: "admin" });
  assert.equal((await api(mf, "GET", "/api/hjem/meg", "ola@test.no")).data.adminRolle, "admin");
  assert.equal((await api(mf, "POST", "/api/valhalla/kontoer/stine%40test.no", "ola@test.no", { support: false })).status, 403);
  assert.equal((await api(mf, "POST", "/api/valhalla/kontoer/sjef%40skjold.no", "sjef@skjold.no", { rolle: "support" })).status, 400);
  // rollelista og «roller kan endres» bare for eieren
  const roller = (await api(mf, "GET", "/api/valhalla/roller", "ola@test.no")).data;
  assert.equal(roller.kanEndre, false);
  assert.deepEqual(roller.roller.map((x) => x.epost + ":" + x.rolle).sort(), ["ola@test.no:admin", "sjef@skjold.no:eier", "stine@test.no:support"]);
  assert.equal((await api(mf, "GET", "/api/valhalla/roller", "sjef@skjold.no")).data.kanEndre, true);
  const o = (await api(mf, "GET", "/api/valhalla/oversikt", "sjef@skjold.no")).data;
  assert.deepEqual(o.support, ["stine@test.no"]); assert.deepEqual(o.admins, ["ola@test.no"]);
  // support under vedlikehold: kan lese Administrasjon, men ikke bruke /api/hjem
  assert.equal((await api(mf, "POST", "/api/valhalla/vedlikehold", "sjef@skjold.no", { aktiv: true, melding: "test" })).status, 200);
  assert.equal((await api(mf, "GET", "/api/valhalla/oversikt", "stine@test.no")).status, 200);
  assert.equal((await api(mf, "GET", "/api/hjem/steder", "stine@test.no")).status, 503);
  await api(mf, "POST", "/api/valhalla/vedlikehold", "sjef@skjold.no", { aktiv: false });
  // fjern rollen: ingen tilgang igjen
  await api(mf, "POST", "/api/valhalla/kontoer/stine%40test.no", "sjef@skjold.no", { rolle: "ingen" });
  assert.equal((await api(mf, "GET", "/api/valhalla/oversikt", "stine@test.no")).status, 403);
  // hendelsesloggen har alle rolleendringene, med hvem som gjorde det
  const logg = (await api(mf, "GET", "/api/valhalla/logg?type=admin_support_gitt,admin_support_fjernet,admin_gitt", "sjef@skjold.no")).data.hendelser;
  assert.deepEqual(logg.map((h) => h.type + ":" + h.epost + ":" + h.av).sort(),
    ["admin_gitt:ola@test.no:sjef@skjold.no", "admin_support_fjernet:stine@test.no:sjef@skjold.no", "admin_support_gitt:stine@test.no:sjef@skjold.no"]);
});

test("sikkerhet: totrinn-dekning, sperrede, mislykkede innlogginger og aktive «logg inn som»", async () => {
  await api(mf, "GET", "/api/hjem/steder", "kari@test.no");
  await api(mf, "POST", "/api/valhalla/kontoer/kari%40test.no", "sjef@skjold.no", { sperret: true });
  await api(mf, "GET", "/api/hjem/steder", "kari@test.no");   // sperret forsøk
  const som = await api(mf, "POST", "/api/valhalla/som", "sjef@skjold.no", { epost: "ola@test.no" });
  assert.equal(som.status, 200);
  const s = (await api(mf, "GET", "/api/valhalla/sikkerhet", "sjef@skjold.no")).data;
  assert.ok(s.kontoer >= 2); assert.equal(typeof s.medTotrinn, "number");
  assert.ok(s.sperrede.some((x) => x.epost === "kari@test.no"));
  assert.ok(s.mislykket.antall24t >= 1);
  assert.equal(s.mislykket.perKonto.find((x) => x.epost === "kari@test.no").sperret, 1);
  assert.ok(s.rollerUtenTotrinn.some((x) => x.epost === "sjef@skjold.no" && x.rolle === "eier"));
  assert.equal(s.somAktive.length, 1);
  assert.equal(s.somAktive[0].admin, "sjef@skjold.no"); assert.equal(s.somAktive[0].epost, "ola@test.no");
  // avslutt: ikke lenger aktiv
  const somCookie = (som.headers.get("set-cookie") || "").split(";")[0];
  assert.equal((await send("/api/valhalla/som", { metode: "DELETE", bruker: "sjef@skjold.no", cookie: somCookie })).status, 200);
  assert.equal((await api(mf, "GET", "/api/valhalla/sikkerhet", "sjef@skjold.no")).data.somAktive.length, 0);
});

test("servere: koblede tjenester med status, versjon, helse og siste kontakt, uten hemmeligheter", async () => {
  const start = await (await send("/api/cloud/pair/start", { kropp: { kind: "skjold-musikk", name: "Musikk hjemme", version: "2.0.0",
    urls: { remote: "https://musikk.eksempel.no", local: ["http://192.168.1.20:4747"] } } })).json();
  const s = await send("/koble?kode=" + start.user_code, { metode: "GET", bruker: "per@test.no" });
  const side = await s.text(), cookie = (s.headers.get("set-cookie") || "").split(";")[0];
  const felt = Object.fromEntries([...side.matchAll(/name="([^"]+)" value="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  await send("/koble", { bruker: "per@test.no", cookie, headers: { "content-type": "application/x-www-form-urlencoded", origin: B }, kropp: new URLSearchParams({ ...felt, svar: "ja" }).toString() });
  await vent(3100);
  const svar = await (await send("/api/cloud/pair/poll", { kropp: { device_code: start.device_code } })).json();
  const auth = { authorization: "Basic " + Buffer.from(svar.server_id + ":" + svar.server_secret).toString("base64") };
  // hjerteslag med helse og oppdatering (som Skjoldlab sender)
  const put = await send("/api/cloud/servers/" + svar.server_id, { metode: "PUT", headers: auth, kropp: { name: "Musikk hjemme", version: "2.1.0",
    urls: { remote: "https://musikk.eksempel.no", local: [] }, helse: { disk: [{ navn: "data", brukt: 90, total: 100 }, { navn: "<script>", brukt: "x", total: 0 }], backup_sist: "2026-12-01T03:00:00.000Z" },
    oppdatering: { siste_versjon: "2.2.0", kan_oppdatere: true, hemmelig: "nei" } } });
  assert.equal(put.status, 200);
  assert.equal((await api(mf, "GET", "/api/valhalla/servere", "per@test.no")).status, 403);
  const liste = (await api(mf, "GET", "/api/valhalla/servere", "sjef@skjold.no")).data;
  const x = liste.find((v) => v.id === svar.server_id);
  assert.equal(x.navn, "Musikk hjemme"); assert.equal(x.versjon, "2.1.0"); assert.equal(x.eier, "per@test.no");
  assert.equal(x.status, "oppe"); assert.equal(x.type, "Skjold Musikk"); assert.equal(x.adresse, "musikk.eksempel.no");
  assert.deepEqual(x.helse.disk, [{ navn: "data", brukt: 90, total: 100 }]);
  assert.equal(x.helse.backup_sist, Date.parse("2026-12-01T03:00:00.000Z") / 1000);
  assert.deepEqual(x.oppdatering, { siste_versjon: "2.2.0", kan_oppdatere: true });
  const tekst = JSON.stringify(liste);
  assert.doesNotMatch(tekst, /sks_|hemmelighet|client_secret|192\.168/);
});
