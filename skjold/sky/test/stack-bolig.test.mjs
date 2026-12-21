// Skjold Stack: én Stack per bolig. Hjerteslaget med bolig og nett, offentlig IP fra CF-Connecting-IP, valget på /stack
// og /api/stack/her, «Bytt bolig» fra Stack (GET /api/cloud/servers/<id>/boliger) og konto-appens navn, standard og fjern.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { lagMiniflare, api, B } from "./hjelp.mjs";

let mf;
before(() => { mf = lagMiniflare({ bindings: { MEDIA_TUNNEL_ZONE: "egen.test" } }); });
after(async () => { await mf.dispose(); });

const EIER = "kari@test.no";
const auto = async (nokkel, kropp, ip) => {
  const r = await mf.dispatchFetch(B + "/api/cloud/pair/auto", { method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + nokkel, ...(ip ? { "cf-connecting-ip": ip } : {}) }, body: JSON.stringify(kropp) });
  return { status: r.status, data: await r.json() };
};
const basic = (s) => "Basic " + Buffer.from(s.server_id + ":" + s.server_secret).toString("base64");
const slag = async (s, kropp, ip) => {
  const r = await mf.dispatchFetch(B + "/api/cloud/servers/" + s.server_id, { method: "PUT",
    headers: { "content-type": "application/json", authorization: basic(s), ...(ip ? { "cf-connecting-ip": ip } : {}) }, body: JSON.stringify(kropp) });
  return { status: r.status, data: await r.json() };
};
const som = (bruker, sti, { ip, cookie, origin, metode = "GET", kropp } = {}) => mf.dispatchFetch(B + sti, { method: metode, redirect: "manual",
  headers: { "x-skjold-user": bruker, ...(ip ? { "cf-connecting-ip": ip } : {}), ...(cookie ? { cookie } : {}), ...(origin ? { origin } : {}),
    ...(kropp ? { "content-type": "application/json" } : {}) }, body: kropp ? JSON.stringify(kropp) : undefined });
const stack = (navn, instans, local) => ({ kind: "skjold-stack", name: "Skjold Stack", version: "2.0", port: 8080, instance_id: instans,
  urls: { remote: "", local: [local] }, redirect_uris: [], remote: { enabled: false } });

let leil, hytte, gammel;
test("to Stack-er på samme konto lever side om side, og hjerteslaget lagrer bolig, nett og offentlig IP", async () => {
  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", EIER, { navn: "Stack" })).data;
  leil = (await auto(nokkel, { ...stack("Leiligheten", "stack-leil-123456", "http://192.168.1.20:8080"), bolig: { navn: "Leiligheten", nett: ["192.168.1.0/24"] } })).data;
  hytte = (await auto(nokkel, { ...stack("Hytta", "stack-hytte-12345", "http://192.168.50.2:8080"), bolig: { navn: "Hytta" } })).data;
  gammel = (await auto(nokkel, stack("", "stack-gammel-1234", "http://10.0.0.5:8080"))).data;   // eldre Stack uten bolig
  assert.ok(leil.server_id && hytte.server_id && gammel.server_id);
  assert.equal(new Set([leil.server_id, hytte.server_id, gammel.server_id]).size, 3);
  const servere = (await api(mf, "GET", "/api/hjem/konto/servere", EIER)).data.servere;
  assert.equal(servere.filter((x) => x.kind === "skjold-stack").length, 3);

  // Ugyldig nett avvises
  assert.equal((await slag(leil, { bolig: { navn: "Leiligheten", nett: ["ikke-et-nett"] } }, "203.0.113.10")).status, 400);
  const r = await slag(leil, { urls: { local: ["http://192.168.1.20:8080"] }, bolig: { navn: "Leiligheten", nett: ["192.168.1.0/24", "fd00::/64"] } }, "203.0.113.10");
  assert.equal(r.status, 200);
  assert.match(r.data.bolig.id, /^bol_[a-z0-9]{12}$/);
  assert.equal(r.data.bolig.navn, "Leiligheten");
  assert.equal((await slag(hytte, { urls: { local: ["http://192.168.50.2:8080"] }, bolig: { navn: "Hytta", nett: ["192.168.50.0/24"] } }, "198.51.100.7")).status, 200);

  const b = (await api(mf, "GET", "/api/hjem/stack/boliger", EIER)).data;
  assert.equal(b.boliger.length, 3);
  const l = b.boliger.find((x) => x.navn === "Leiligheten");
  assert.deepEqual(l.nett, ["192.168.1.0/24", "fd00::/64"]);
  assert.deepEqual(l.lokal, ["http://192.168.1.20:8080"]);
  assert.equal(l.ip_kjent, true);
  assert.equal(l.her, false, "ingen IP på kallet");
  assert.equal(JSON.stringify(b).includes("203.0.113.10"), false, "selve IP-en lagres eller vises aldri");
  assert.equal(b.boliger.find((x) => x.server_id === gammel.server_id).ip_kjent, false);
  // Andre ser ikke boligene
  assert.equal((await api(mf, "GET", "/api/hjem/stack/boliger", "ola@test.no")).data.boliger.length, 0);
});

test("/api/stack/her: treff på IP, delt IP, sist brukt og standard", async () => {
  const her = async (ip, ekstra = {}) => (await (await som(EIER, "/api/stack/her" + (ekstra.q || ""), { ip, ...ekstra })).json());
  const h1 = await her("203.0.113.10");
  assert.equal(h1.grunn, "ip");
  assert.equal(h1.bolig.navn, "Leiligheten");
  assert.deepEqual(h1.prov.map((x) => x.navn), ["Leiligheten"]);
  assert.equal((await her("198.51.100.7")).bolig.navn, "Hytta");

  // Ingen treff (mobilnett): sist brukte bolig fra cookie eller ?sist=, ellers den sist sette
  const hytteId = h1.boliger.find((x) => x.navn === "Hytta").id;
  const m1 = await her("192.0.2.99", { cookie: "skjold_stack_bolig=" + hytteId });
  assert.equal(m1.grunn, "sist"); assert.equal(m1.bolig.navn, "Hytta");
  assert.equal((await her("192.0.2.99", { q: "?sist=" + hytteId })).bolig.navn, "Hytta");
  const m2 = await her("192.0.2.99");
  assert.equal(m2.grunn, "nyest");
  // Reserve: boligen som aldri har meldt IP, prøves lokalt fra nettleseren
  assert.deepEqual(m2.prov.map((x) => x.server_id), [gammel.server_id]);

  // Standard bolig (konto-appen) brukes uten treff og uten sist brukt
  const sett = await som(EIER, "/api/hjem/stack/boliger/" + hytteId, { metode: "PUT", kropp: { standard: true }, origin: B });
  assert.equal(sett.status, 200);
  const m3 = await her("192.0.2.99");
  assert.equal(m3.grunn, "standard"); assert.equal(m3.bolig.navn, "Hytta");

  // To boliger bak samme IP: sist brukte av dem først, og begge prøves lokalt
  await slag(gammel, { urls: { local: ["http://10.0.0.5:8080"] } }, "203.0.113.10");
  const d = await her("203.0.113.10");
  assert.equal(d.grunn, "delt-ip");
  assert.equal(d.prov.length, 2);
  const leilId = d.boliger.find((x) => x.navn === "Leiligheten").id;
  const d2 = await her("203.0.113.10", { cookie: "skjold_stack_bolig=" + leilId });
  assert.equal(d2.bolig.id, leilId); assert.equal(d2.prov[0].id, leilId);
  // Bolig valgt for hånd («Bytt bolig») kommer med som valgt, så Stack ikke sender deg tilbake
  assert.equal(d2.valgt, null);
  assert.equal((await her("203.0.113.10", { cookie: "skjold_stack_valgt=" + hytteId })).valgt, hytteId);
  assert.equal((await her("203.0.113.10", { cookie: "skjold_stack_valgt=bol_finnesikke" })).valgt, null);
  await slag(gammel, {}, "192.0.2.200");   // tilbake på eget nett
});

test("CORS: Stack på Skjold-adressen kan lese /api/stack/*, andre opphav får ikke", async () => {
  const r = await som(EIER, "/api/stack/boliger", { origin: "https://stack-hytta.egen.test" });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("access-control-allow-origin"), "https://stack-hytta.egen.test");
  assert.equal(r.headers.get("access-control-allow-credentials"), "true");
  const ond = await som(EIER, "/api/stack/boliger", { origin: "https://ond.eksempel.no" });
  assert.equal(ond.headers.get("access-control-allow-origin"), null);
  // Andre Skjold-adresser (fjerntilgang til andres servere) får ikke lese med innloggingen
  for (const o of ["https://stack-hytta.skjold-lab.com", "https://media-ond.egen.test", "https://drive-x.egen.test", "https://egen.test", "https://stackx.egen.test",
    "http://stack-hytta.egen.test", "https://stack-hytta.egen.test:8443", "https://stack-hytta.egen.test.ond.no"]) {
    assert.equal((await som(EIER, "/api/stack/boliger", { origin: o })).headers.get("access-control-allow-origin"), null, o);
  }
  const pre = await mf.dispatchFetch(B + "/api/stack/her", { method: "OPTIONS", headers: { origin: "https://stack.egen.test" } });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("access-control-allow-origin"), "https://stack.egen.test");
  // Uten innlogging: 401, med CORS så Stack ser det
  const ut = await mf.dispatchFetch(B + "/api/stack/her", { headers: { origin: "https://stack.egen.test" } });
  assert.equal(ut.status, 401);
  assert.equal(ut.headers.get("access-control-allow-origin"), "https://stack.egen.test");
  // Endringer kommer bare fra Cloud selv
  const id = (await (await som(EIER, "/api/stack/boliger")).json()).boliger[0].id;
  assert.equal((await som(EIER, "/api/stack/boliger/" + id, { metode: "PUT", kropp: { navn: "X" }, origin: "https://stack.egen.test" })).status, 403);
});

test("nytt navn i Cloud gjelder til navnet byttes i Stack, og boligen følger med når Stack kobles på nytt", async () => {
  const liste = async () => (await (await som(EIER, "/api/hjem/stack/boliger")).json()).boliger;
  const id = (await liste()).find((x) => x.navn === "Leiligheten").id;
  assert.equal((await som(EIER, "/api/hjem/stack/boliger/" + id, { metode: "PUT", kropp: { navn: "Byleiligheten" }, origin: B })).status, 200);
  assert.ok((await liste()).some((x) => x.id === id && x.navn === "Byleiligheten"));
  // Stack melder fortsatt det gamle navnet: navnet fra Cloud står
  const r = await slag(leil, { bolig: { navn: "Leiligheten" } }, "203.0.113.10");
  assert.equal(r.data.bolig.navn, "Byleiligheten");
  // Navnet byttes i Stack: det nye gjelder
  assert.equal((await slag(leil, { bolig: { navn: "Leiligheten i byen" } }, "203.0.113.10")).data.bolig.navn, "Leiligheten i byen");
  // Samme instans kobles på nytt: ny server, samme bolig-id
  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", EIER, { navn: "Ny" })).data;
  leil = (await auto(nokkel, { ...stack("", "stack-leil-123456", "http://192.168.1.20:8080"), bolig: { navn: "Leiligheten i byen" } })).data;
  const etter = await liste();
  assert.equal(etter.length, 3);
  assert.equal(etter.find((x) => x.id === id).server_id, leil.server_id);
});

test("Stack henter boligene med servernøkkelen («Bytt bolig» øverst i Stack)", async () => {
  const r = await mf.dispatchFetch(B + "/api/cloud/servers/" + hytte.server_id + "/boliger", { headers: { authorization: basic(hytte) } });
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.boliger.length, 3);
  assert.equal(d.boliger.find((x) => x.id === d.denne).navn, "Hytta");
  assert.match(d.velger, /\/stack\?velg=1$/);
  assert.equal((await mf.dispatchFetch(B + "/api/cloud/servers/" + hytte.server_id + "/boliger", { headers: { authorization: basic({ ...hytte, server_secret: "feil" }) } })).status, 401);
});

test("/stack: innlogging først, så mellomsiden som prøver den lokale adressen", async () => {
  const ut = await mf.dispatchFetch(B + "/stack?velg=1", { redirect: "manual" });
  assert.equal(ut.status, 302);
  assert.equal(ut.headers.get("location"), "/inn?neste=" + encodeURIComponent("/stack?velg=1"));
  const r = await som(EIER, "/stack");
  assert.equal(r.status, 200);
  const side = await r.text();
  assert.match(side, /Bytt bolig/);
  assert.match(side, /\/api\/bolig\/ping/);
  assert.match(r.headers.get("content-security-policy"), /connect-src 'self' http: https:/);
});

test("fjern en bolig i konto-appen fjerner Stack-en fra kontoen", async () => {
  const liste = async () => (await (await som(EIER, "/api/hjem/stack/boliger")).json()).boliger;
  const g = (await liste()).find((x) => x.server_id === gammel.server_id);
  assert.equal((await som(EIER, "/api/hjem/stack/boliger/" + g.id, { metode: "DELETE", origin: B })).status, 200);
  assert.equal((await liste()).length, 2);
  assert.equal((await som(EIER, "/api/hjem/stack/boliger/" + g.id, { metode: "DELETE", origin: B })).status, 404);
});
