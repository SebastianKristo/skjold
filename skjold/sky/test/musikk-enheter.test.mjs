// Skjold Cloud: Skjold Musikk finner Skjold-enhetene på kontoen (GET /api/cloud/servers/<id>/enheter) og kan spille på dem
// via Skjold Cloud når de ikke svarer på hjemmenettet (status og Lyrion-kommandoer, ingenting annet).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { lagMiniflare, api, FalskEnhet, B } from "./hjelp.mjs";

let mf;
before(() => { mf = lagMiniflare(); });
after(async () => { await mf.dispose(); });

const kobl = async (epost, kropp) => {
  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", epost, { navn: "Test" })).data;
  const r = await mf.dispatchFetch(B + "/api/cloud/pair/auto", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + nokkel },
    body: JSON.stringify({ version: "1.0", redirect_uris: [], remote: { enabled: false }, ...kropp }) });
  assert.equal(r.status, 200);
  return r.json();
};
const kall = async (srv, metode, sti, kropp, hemmelighet = srv.server_secret) => {
  const r = await mf.dispatchFetch(sti.startsWith("http") ? sti : B + "/api/cloud/servers/" + srv.server_id + sti, { method: metode,
    headers: { authorization: "Basic " + Buffer.from(srv.server_id + ":" + hemmelighet).toString("base64"), ...(kropp ? { "content-type": "application/json" } : {}) },
    body: kropp ? JSON.stringify(kropp) : undefined });
  const tekst = await r.text();
  let data = tekst;
  try { data = JSON.parse(tekst); } catch { /* tekst */ }
  return { status: r.status, data, headers: r.headers };
};

let musikk, drive, fremmed, hjem, stue, kjokken, enhetStue;
before(async () => {
  musikk = await kobl("ola@test.no", { kind: "skjold-musikk", name: "Musikk", urls: { remote: "https://musikk.eksempel.no", local: ["http://192.168.1.20:4747"] } });
  drive = await kobl("ola@test.no", { kind: "skjold-drive", name: "Drive", urls: { remote: "", local: ["http://192.168.1.20:8484"] } });
  fremmed = await kobl("kari@test.no", { kind: "skjold-musikk", name: "Karis musikk", urls: { remote: "", local: ["http://192.168.1.40:4747"] } });
  hjem = (await api(mf, "POST", "/api/hjem/steder", "ola@test.no", { navn: "Hytta" })).data.id;
  // Stue er tilkoblet og melder LAN-adressen sin. Kjøkken er koblet til hjemmet, men er av.
  enhetStue = new FalskEnhet(mf, "stue-s1", { meg: { ip: "192.168.1.50", port: 8765 }, svar: (m) => {
    if (m.p === "/api/status") return { s: 200, h: { "content-type": "application/json" }, body: JSON.stringify({ name: "Stue", product: "s1", lyrion_player: "aa:bb:cc:dd:ee:01" }) };
    if (m.p === "/api/lms/rpc") return { s: 200, h: { "content-type": "application/json" }, body: JSON.stringify({ result: { mode: "play" }, fikk: JSON.parse(Buffer.from(m.b, "base64").toString()) }) };
    return { s: 200, h: { "content-type": "application/json" }, body: JSON.stringify({ p: m.p }) };
  } });
  await enhetStue.kobl(hjem, "ola@test.no");
  await enhetStue.koblTil();
  stue = enhetStue;
  kjokken = new FalskEnhet(mf, "kjokken-node");
  await kjokken.kobl(hjem, "ola@test.no");
});
after(() => { try { enhetStue.lukk(); } catch { /* lukket */ } });

test("enheter: Skjold-enhetene på kontoen, med LAN-adresse og Cloud-veien", async () => {
  const r = await kall(musikk, "GET", "/enheter");
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "no-store");
  const ids = r.data.enheter.map((e) => e.id).sort();
  assert.deepEqual(ids, ["kjokken-node", "stue-s1"]);
  const s = r.data.enheter.find((e) => e.id === "stue-s1");
  assert.equal(s.online, true);
  assert.equal(s.navn, "Enhet stue-s1");
  assert.deepEqual(s.hjem, { id: hjem, navn: "Hytta" });
  assert.deepEqual(s.lan, { ip: "192.168.1.50", port: 8765 });
  assert.equal(s.rele, `${B}/api/cloud/servers/${musikk.server_id}/enheter/${hjem}/stue-s1/api`);
  const k = r.data.enheter.find((e) => e.id === "kjokken-node");
  assert.equal(k.online, false);
  assert.equal(k.lan, null);
  assert.equal(k.rele, null);   // av og uten LAN-adresse: ingen vei
  assert.doesNotMatch(JSON.stringify(r.data), /@|noekkel|hemmelighet/);
});

test("enheter: bare for Skjold Musikk, bare med riktig nøkkel, og bare egne hjem", async () => {
  assert.equal((await kall(drive, "GET", "/enheter")).status, 403);
  assert.equal((await kall(musikk, "GET", "/enheter", undefined, "feil")).status, 401);
  assert.deepEqual((await kall(fremmed, "GET", "/enheter")).data, { enheter: [] });
  // Karis Musikk kan ikke bruke Olas hjem gjennom reléet
  const r = await kall(fremmed, "GET", `/enheter/${hjem}/stue-s1/api/status`);
  assert.equal(r.status, 403);
  assert.equal((await kall(musikk, "POST", "/enheter")).status, 405);
});

test("Cloud-veien: status og Lyrion-kommandoer går til enheten", async () => {
  const st = await kall(musikk, "GET", `/enheter/${hjem}/stue-s1/api/status`);
  assert.equal(st.status, 200);
  assert.equal(st.data.lyrion_player, "aa:bb:cc:dd:ee:01");
  assert.equal(st.headers.get("x-skjold-via"), "stue-s1");
  const rpc = await kall(musikk, "POST", `/enheter/${hjem}/stue-s1/api/lms/rpc`, { player: "aa:bb:cc:dd:ee:01", cmd: ["playlist", "play", "https://musikk.eksempel.no/api/stream/1", "Sang"] });
  assert.equal(rpc.status, 200);
  assert.deepEqual(rpc.data.result, { mode: "play" });
  assert.deepEqual(rpc.data.fikk.cmd, ["playlist", "play", "https://musikk.eksempel.no/api/stream/1", "Sang"]);
});

test("Cloud-veien: andre stier og Lyrion-kommandoer avvises før de når enheten", async () => {
  const før = stue.meldinger.filter((m) => m.t === "req").length;
  for (const [m, sti, kropp] of [
    ["GET", "/api/musikk/app"], ["POST", "/api/musikk/app", {}], ["POST", "/api/settings", {}], ["GET", "/api/delt"], ["POST", "/api/status", {}],
    ["POST", "/api/lms/rpc", { cmd: ["pref", "x", "y"] }], ["POST", "/api/lms/rpc", { cmd: ["rescan"] }], ["POST", "/api/lms/rpc", { player: "x" }],
  ]) {
    const r = await kall(musikk, m, `/enheter/${hjem}/stue-s1${sti}`, kropp);
    assert.ok(r.status === 403 || r.status === 404, `${m} ${sti} ${JSON.stringify(kropp)} → ${r.status}`);
  }
  const stor = await kall(musikk, "POST", `/enheter/${hjem}/stue-s1/api/lms/rpc`, { cmd: ["playlist", "add", "x".repeat(20000)] });
  assert.equal(stor.status, 413);
  assert.equal(stue.meldinger.filter((m) => m.t === "req").length, før);
});

test("Cloud-veien: ukjent enhet gir 404", async () => {
  assert.equal((await kall(musikk, "GET", `/enheter/${hjem}/finnes-ikke/api/status`)).status, 404);
});
