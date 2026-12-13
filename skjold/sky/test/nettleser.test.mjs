// Skjold Nettleser: kobling med kode (start → godkjenning → token én gang) og synk av krypterte blokker (Bearer skn_…).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lagMiniflare, api, B } from "./hjelp.mjs";

let mf;
before(() => { mf = lagMiniflare(); });
after(async () => { await mf.dispose(); });
const send = async (sti, { metode = "POST", kropp, bruker, token, headers = {} } = {}) => {
  const r = await mf.dispatchFetch(B + sti, { method: metode, redirect: "manual",
    headers: { ...(bruker ? { "x-skjold-user": bruker } : {}), ...(token ? { authorization: "Bearer " + token } : {}), ...(kropp !== undefined ? { "content-type": "application/json" } : {}), ...headers },
    body: kropp === undefined ? undefined : JSON.stringify(kropp) });
  const tekst = await r.text();
  let data = tekst;
  try { data = JSON.parse(tekst); } catch {}
  return { status: r.status, data, headers: r.headers };
};

/** Hele koblingen: start, godkjenn som `epost`, hent tokenet. */
async function koble(epost, navn = "Skjold Nettleser på Mac") {
  const s = await send("/api/nettleser/koble/start", { kropp: { navn } });
  assert.equal(s.status, 200);
  const g = await send("/api/hjem/nettleser/godkjenn", { bruker: epost, kropp: { kode: s.data.kode }, headers: { origin: B } });
  assert.equal(g.status, 200, JSON.stringify(g.data));
  const t = await send("/api/nettleser/koble/token", { kropp: { kode: s.data.kode, hemmelig: s.data.hemmelig } });
  assert.equal(t.status, 200);
  return t.data;
}

test("kobling: start, venter, godkjenningsside, godkjenning, token én gang", async () => {
  const s = await send("/api/nettleser/koble/start", { kropp: { navn: "Skjold Nettleser på Mac" } });
  assert.equal(s.status, 200);
  assert.match(s.data.kode, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.match(s.data.hemmelig, /^[A-Za-z0-9_-]{48}$/);
  assert.ok(s.data.utloper > Date.now() + 9 * 60000 && s.data.utloper <= Date.now() + 10 * 60000);
  assert.equal(s.headers.get("access-control-allow-origin"), "*");
  const tok = () => send("/api/nettleser/koble/token", { kropp: { kode: s.data.kode, hemmelig: s.data.hemmelig } });
  const v = await tok();
  assert.equal(v.status, 202); assert.deepEqual(v.data, { venter: true });
  // feil hemmelighet gir 410
  assert.equal((await send("/api/nettleser/koble/token", { kropp: { kode: s.data.kode, hemmelig: "x".repeat(48) } })).status, 410);
  // siden: uten innlogging innloggingssiden med «neste» tilbake hit
  const inn = await send("/nettleser/koble?kode=" + s.data.kode, { metode: "GET" });
  assert.equal(inn.status, 401);
  assert.match(inn.data, /Logg inn på Skjold/);
  assert.ok(inn.data.includes(JSON.stringify("/nettleser/koble?kode=" + s.data.kode)));
  // innlogget: navnet og koden, «Avbryt» og «Koble til»
  const side = await send("/nettleser/koble?kode=" + s.data.kode.toLowerCase().replace("-", ""), { metode: "GET", bruker: "nina@test.no" });
  assert.equal(side.status, 200);
  assert.match(side.data, /Skjold Nettleser på Mac/); assert.ok(side.data.includes(s.data.kode));
  assert.match(side.data, />Avbryt</); assert.match(side.data, />Koble til</);
  assert.match(side.headers.get("content-security-policy"), /nonce-/);
  // godkjenning krever samme opphav (CSRF)
  assert.equal((await send("/api/hjem/nettleser/godkjenn", { bruker: "nina@test.no", kropp: { kode: s.data.kode }, headers: { origin: "https://ond.eksempel.no" } })).status, 403);
  const g = await send("/api/hjem/nettleser/godkjenn", { bruker: "nina@test.no", kropp: { kode: s.data.kode }, headers: { origin: B } });
  assert.equal(g.status, 200);
  assert.equal((await send("/api/hjem/nettleser/godkjenn", { bruker: "nina@test.no", kropp: { kode: s.data.kode }, headers: { origin: B } })).status, 409);
  const t = await tok();
  assert.equal(t.status, 200);
  assert.match(t.data.token, /^skn_[A-Za-z0-9_-]{43}$/);
  assert.equal(t.data.epost, "nina@test.no"); assert.equal(t.data.enhet, g.data.enhet);
  assert.equal((await tok()).status, 410);   // tokenet gis bare én gang
  const meg = await send("/api/nettleser/meg", { metode: "GET", token: t.data.token });
  assert.equal(meg.status, 200);
  assert.equal(meg.data.epost, "nina@test.no"); assert.equal(meg.data.enhet, t.data.enhet); assert.equal(meg.data.navn, "Skjold Nettleser på Mac");
  assert.equal(meg.data.enheter.length, 1); assert.ok(meg.data.enheter[0].sist > 0);
});

test("ukjent, avvist og utløpt kode", async () => {
  assert.equal((await send("/api/nettleser/koble/token", { kropp: { kode: "AAAA-BBBB", hemmelig: "x".repeat(48) } })).status, 410);
  assert.equal((await send("/api/hjem/nettleser/godkjenn", { bruker: "nina@test.no", kropp: { kode: "AAAA-BBBB" }, headers: { origin: B } })).status, 404);
  const side = await send("/nettleser/koble?kode=AAAA-BBBB", { metode: "GET", bruker: "nina@test.no" });
  assert.match(side.data, /ukjent eller utløpt/);
  // avvist
  const s = await send("/api/nettleser/koble/start", { kropp: { navn: "Skjold Nettleser på Android" } });
  const a = await send("/api/hjem/nettleser/godkjenn", { bruker: "nina@test.no", kropp: { kode: s.data.kode, avvis: true }, headers: { origin: B } });
  assert.equal(a.status, 200);
  assert.equal((await send("/api/nettleser/koble/token", { kropp: { kode: s.data.kode, hemmelig: s.data.hemmelig } })).status, 410);
  // utløpt: en kode med utløpstid i fortiden, rett i registeret
  const reg = await mf.getDurableObjectNamespace("REGISTER");
  const stub = reg.get(reg.idFromName("register"));
  const hemmelig = "h".repeat(48), hh = createHash("sha256").update(hemmelig).digest("hex");
  const ny = await (await stub.fetch("https://do/i/nettleser/kode-ny", { method: "POST", body: JSON.stringify({ kode: "ZZZZ-ZZZZ", data: { hh, navn: "Gammel", utloper: Date.now() - 1000, status: "venter" } }) })).json();
  assert.equal(ny.ok, true);
  assert.equal((await send("/api/hjem/nettleser/godkjenn", { bruker: "nina@test.no", kropp: { kode: "ZZZZ-ZZZZ" }, headers: { origin: B } })).status, 404);
  assert.match((await send("/nettleser/koble?kode=ZZZZ-ZZZZ", { metode: "GET", bruker: "nina@test.no" })).data, /ukjent eller utløpt/);
  assert.equal((await send("/api/nettleser/koble/token", { kropp: { kode: "ZZZZ-ZZZZ", hemmelig } })).status, 410);
});

test("synk: stor blokk i biter, metadata, 409 på gammel «forrige», ugyldige navn", async () => {
  const { token, enhet } = await koble("ola@test.no");
  const tom = await send("/api/nettleser/data", { metode: "GET", token });
  assert.equal(tom.status, 200); assert.deepEqual(tom.data, { blokker: {} });
  const stor = Array.from({ length: 250000 }, (_, i) => "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"[(i * 7) % 64]).join("");
  const p1 = await send("/api/nettleser/data/bokmerker", { metode: "PUT", token, kropp: { data: stor } });
  assert.equal(p1.status, 200); assert.equal(p1.data.ok, true); assert.ok(p1.data.t > 0);
  const alt = await send("/api/nettleser/data", { metode: "GET", token });
  assert.equal(alt.data.blokker.bokmerker.data, stor);
  assert.equal(alt.data.blokker.bokmerker.t, p1.data.t); assert.equal(alt.data.blokker.bokmerker.enhet, enhet);
  // bitene er under 100 kB
  const ns = await mf.getDurableObjectNamespace("KONTO");
  const konto = ns.get(ns.idFromName("ola@test.no"));
  const storrelse = async () => (await (await konto.fetch("https://do/i/nettleser/storrelse", { method: "POST", body: "{}" })).json()).blokker.bokmerker;
  const s1 = await storrelse();
  assert.ok(s1.biter >= 3); assert.ok(s1.storste < 100000); assert.equal(s1.lengde, stor.length);
  const meta = await send("/api/nettleser/data?bare=meta", { metode: "GET", token });
  assert.deepEqual(meta.data, { blokker: { bokmerker: { t: p1.data.t, enhet } } });
  // ny versjon med riktig «forrige», så en gammel «forrige» gir 409 med t
  const p2 = await send("/api/nettleser/data/bokmerker", { metode: "PUT", token, kropp: { data: "kort", forrige: p1.data.t } });
  assert.equal(p2.status, 200); assert.ok(p2.data.t > p1.data.t);
  const k = await send("/api/nettleser/data/bokmerker", { metode: "PUT", token, kropp: { data: "gammel", forrige: p1.data.t } });
  assert.equal(k.status, 409); assert.deepEqual(k.data, { t: p2.data.t });
  assert.equal((await send("/api/nettleser/data", { metode: "GET", token })).data.blokker.bokmerker.data, "kort");
  assert.equal((await storrelse()).biter, 1);   // gamle biter er ryddet
  // navn og størrelse
  for (const navn of ["passord", "faner-", "Faner-x", "..%2Fbokmerker", "%E0%A4%A"]) assert.equal((await send("/api/nettleser/data/" + navn, { metode: "PUT", token, kropp: { data: "x" } })).status, 400, navn);
  assert.equal((await send("/api/nettleser/data/faner-annen", { metode: "PUT", token, kropp: { data: "x" } })).status, 403);
  assert.equal((await send("/api/nettleser/data/faner-" + enhet, { metode: "PUT", token, kropp: { data: "x" } })).status, 200);
  assert.equal((await send("/api/nettleser/data/historikk", { metode: "PUT", token, kropp: { data: "x".repeat(400001) } })).status, 413);
  assert.equal((await send("/api/nettleser/data/historikk", { metode: "PUT", token, kropp: { data: 5 } })).status, 400);
  assert.equal((await send("/api/nettleser/data/historikk", { metode: "PUT", token, kropp: { data: "x".repeat(400000) } })).status, 200);
});

test("tokenet: mangler/ugyldig gir 401, CORS, DELETE kobler fra", async () => {
  assert.equal((await send("/api/nettleser/meg", { metode: "GET" })).status, 401);
  assert.equal((await send("/api/nettleser/meg", { metode: "GET", token: "skn_" + "a".repeat(43) })).status, 401);
  assert.equal((await send("/api/nettleser/data", { metode: "GET", headers: { authorization: "Basic abc" } })).status, 401);
  const o = await mf.dispatchFetch(B + "/api/nettleser/data/bokmerker", { method: "OPTIONS", headers: { origin: "moz-extension://abc", "access-control-request-method": "PUT" } });
  assert.equal(o.status, 204);
  assert.equal(o.headers.get("access-control-allow-origin"), "*");
  assert.match(o.headers.get("access-control-allow-headers"), /authorization/);
  assert.match(o.headers.get("access-control-allow-methods"), /PUT/);
  const { token, enhet } = await koble("kari@test.no");
  await send("/api/nettleser/data/faner-" + enhet, { metode: "PUT", token, kropp: { data: "faner" } });
  assert.equal((await send("/api/nettleser/token", { metode: "DELETE", token })).status, 200);
  assert.equal((await send("/api/nettleser/meg", { metode: "GET", token })).status, 401);
  assert.deepEqual((await api(mf, "GET", "/api/hjem/nettleser/enheter", "kari@test.no")).data, { enheter: [] });
});

test("kontosiden: liste og koble fra", async () => {
  const a = await koble("per@test.no", "Skjold Nettleser på Mac");
  const b = await koble("per@test.no", "Skjold Nettleser på iPhone");
  await send("/api/nettleser/data/historikk", { metode: "PUT", token: a.token, kropp: { data: "h" } });
  const l = await api(mf, "GET", "/api/hjem/nettleser/enheter", "per@test.no");
  assert.equal(l.status, 200);
  assert.deepEqual(l.data.enheter.map((x) => x.navn), ["Skjold Nettleser på Mac", "Skjold Nettleser på iPhone"]);
  assert.equal(l.data.enheter[0].th, undefined);   // hashen av tokenet sendes aldri ut
  // en annen konto ser ikke enhetene og kan ikke koble dem fra
  assert.deepEqual((await api(mf, "GET", "/api/hjem/nettleser/enheter", "ola2@test.no")).data, { enheter: [] });
  assert.equal((await send("/api/hjem/nettleser/enheter/" + a.enhet, { metode: "DELETE", bruker: "ola2@test.no", headers: { origin: B } })).status, 404);
  const d = await send("/api/hjem/nettleser/enheter/" + a.enhet, { metode: "DELETE", bruker: "per@test.no", headers: { origin: B } });
  assert.equal(d.status, 200);
  assert.equal((await send("/api/nettleser/meg", { metode: "GET", token: a.token })).status, 401);
  const meg = await send("/api/nettleser/meg", { metode: "GET", token: b.token });
  assert.equal(meg.status, 200); assert.deepEqual(meg.data.enheter.map((x) => x.id), [b.enhet]);
  // dataene til kontoen er der fortsatt for de andre enhetene
  assert.equal((await send("/api/nettleser/data", { metode: "GET", token: b.token })).data.blokker.historikk.data, "h");
});

test("tjenester: serverne på kontoen med adresser, uten hemmeligheter, bare egen konto", async () => {
  const kobl = async (epost, kropp) => {
    const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", epost, { navn: "Test" })).data;
    const r = await mf.dispatchFetch(B + "/api/cloud/pair/auto", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + nokkel },
      body: JSON.stringify({ version: "1.0", redirect_uris: [], remote: { enabled: false }, ...kropp }) });
    assert.equal(r.status, 200);
  };
  await kobl("tjeneste@test.no", { kind: "skjold-musikk", name: "Musikk", urls: { remote: "https://musikk.eksempel.no", local: ["http://192.168.1.20:4747"] } });
  await kobl("annen@test.no", { kind: "skjold-drive", name: "Annens drive", urls: { remote: "", local: ["http://192.168.1.40:8484"] } });
  const { token } = await koble("tjeneste@test.no");
  const r = await send("/api/nettleser/tjenester", { metode: "GET", token });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("access-control-allow-origin"), "*");
  assert.equal(r.data.servers.length, 1);
  assert.equal(r.data.servers[0].kind, "skjold-musikk");
  assert.equal(r.data.servers[0].urls.remote, "https://musikk.eksempel.no");
  assert.ok(r.data.cloud_url.startsWith("http"));
  assert.ok(!JSON.stringify(r.data).includes("hemmelig"));
  assert.equal((await send("/api/nettleser/tjenester", { metode: "GET" })).status, 401);
});
