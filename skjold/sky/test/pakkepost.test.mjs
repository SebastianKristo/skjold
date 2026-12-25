import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { lagMiniflare, api, B } from "./hjelp.mjs";

const HEMMELIG = "test-okt-hemmelighet";

/** Kontoens OIDC-sub, slik «Logg inn med Skjold» gir den til tjenestene (oidcSub i src/index.js). */
const subFor = (epost) =>
  createHmac("sha256", HEMMELIG)
    .update("oidc-sub|" + epost)
    .digest("base64")
    .replace(/=+$/, "")
    .replace(/[^A-Za-z0-9]/g, "")
    .slice(0, 32);
const CB = "https://lab.eksempel.no/api/me/skjold-konto/callback";
const lab = (navn) => ({
  kind: "skjold-lab",
  name: navn,
  version: "5.10.0",
  port: 3000,
  urls: { remote: "https://lab.eksempel.no", local: ["http://192.168.1.20:3000"] },
  redirect_uris: [CB],
});
async function kobleLab(epost, instans, navn = "Skjoldlab") {
  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", epost, { navn: "Lab" })).data;
  const r = await mf.dispatchFetch(B + "/api/cloud/pair/auto", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + nokkel },
    body: JSON.stringify({ ...lab(navn), redirect_uris: [], instance_id: instans }),
  });
  const d = await r.json();
  assert.equal(r.status, 200, d.error_description);
  return {
    id: d.server_id,
    client_id: d.oidc?.client_id,
    auth: "Basic " + Buffer.from(d.server_id + ":" + d.server_secret).toString("base64"),
  };
}
let mf;
before(() => {
  mf = lagMiniflare({ bindings: { SESSION_SECRET: HEMMELIG } });
});
after(async () => {
  await mf.dispose();
});

const path = "/api/hjem/konto/oppsett?del=pakker";
const send = async (id, op, authorization, data) => {
  const r = await mf.dispatchFetch(B + "/api/cloud/servers/" + id + "/mail/packages/" + op, {
    method: "POST",
    headers: { authorization, "content-type": "application/json" },
    body: JSON.stringify(data),
  });
  return { code: r.status, ...(await r.json()) };
};
test("Pakker krever aktivt mappevalg og holder kontoer, nøkler og køer adskilt", async () => {
  const a = "pakke@example.org",
    b = "annen@example.org";
  const labA = await kobleLab(a, "a".repeat(32)),
    labB = await kobleLab(b, "b".repeat(32));
  const server = labA.id,
    sub = subFor(a);
  const pair = { server, provider: "proton", listConsent: true, action: "pair" };
  const setup = (body) => api(mf, "POST", path, a, body);
  assert.equal((await api(mf, "POST", path, b, pair)).status, 403);
  assert.equal((await setup({ ...pair, listConsent: false })).status, 400);
  const p = await setup(pair);
  assert.equal(p.status, 200, JSON.stringify(p.data));
  const token = "Bearer " + p.data.kode.split(".").slice(1).join(".");
  const pull = (ack) => send(server, "pull", labA.auth, { sub, ack });
  const reader = (op, data) => send(server, op, token, data);
  const item = {
    id: "a".repeat(64),
    carrier: "posten",
    trackingNo: "NO123456",
    at: "2026-12-22T09:30:00Z",
    status: "registered",
  };
  assert.equal((await reader("inn", item)).code, 403);
  assert.equal((await pull()).enabled, false);
  assert.equal((await send(server, "pull", labB.auth, { sub })).code, 401);
  assert.equal((await send(labB.id, "config", token, {})).code, 403);
  assert.equal((await send(server, "pull", labA.auth, { sub: subFor(b) })).code, 403);
  assert.equal((await send(server, "pull", token, { sub })).code, 401);
  assert.equal((await reader("config", { folders: ["INBOX"] })).code, 400);
  const folder = "Folders/Leveranser";
  assert.equal((await reader("config", { folders: [folder, "Andre"] })).enabled, false);
  const list = async () => (await api(mf, "GET", path, a)).data.connections[0];
  const select = { server, action: "select", revision: (await list()).revision, folder, samtykke: true };
  assert.equal((await setup({ ...select, folder: "Andre2" })).status, 409);
  assert.equal((await setup({ ...select, samtykke: false })).status, 409);
  assert.equal((await setup(select)).status, 200);
  assert.equal((await reader("config", {})).folder, folder);
  assert.equal((await reader("config", { folders: ["Andre"] })).code, 409);
  assert.deepEqual((await list()).folders, []);
  for (const bad of [
    { eml: "raw" },
    { sub },
    { status: "vilkårlig tekst" },
    { trackingNo: "a" },
    { at: "2026-02-30T12:00:00Z" },
    { carrier: "X" },
  ])
    assert.equal((await reader("inn", { ...item, ...bad })).code, 400);
  assert.equal((await reader("inn", item)).ok, true);
  assert.equal((await reader("inn", item)).ok, true);
  const next = { ...item, id: "b".repeat(64), status: "delivered" };
  assert.equal((await reader("inn", next)).ok, true);
  assert.equal((await pull(next.id)).code, 409);
  assert.deepEqual((await pull()).item, item);
  assert.deepEqual((await pull(item.id)).item, next);
  assert.deepEqual((await pull(item.id)).item, next);
  assert.equal((await reader("inn", item)).ok, true);
  assert.equal((await list()).pending, 1);
  assert.equal((await api(mf, "DELETE", path + "&server=" + server, a)).status, 200);
  assert.equal((await reader("config", {})).code, 403);
  assert.equal((await pull()).enabled, false);
  assert.equal((await setup(pair)).status, 200);
  assert.equal((await reader("config", {})).code, 403);
  assert.equal((await list()).pending, 0);
});

test("To medlemmer på samme Lab må gi hvert sitt samtykke. Ny deling gjenoppliver ikke gammel nøkkel", async () => {
  const owner = "owner@example.org",
    member = "member@example.org";
  const { id: server, auth } = await kobleLab(owner, "d".repeat(32));
  const members = "/api/hjem/konto/servere/" + server + "/medlemmer";
  const share = () => api(mf, "POST", members, owner, { epost: member });
  assert.equal((await share()).status, 200);
  const pair = { action: "pair", server, provider: "gmail", listConsent: true };
  const connect = async (email) => {
    const p = await api(mf, "POST", path, email, pair);
    assert.equal(p.status, 200);
    const key = "Bearer " + p.data.kode.split(".").slice(1).join(".");
    const config = (folders) => send(server, "config", key, { folders });
    await config(["Utkast1"]);
    const list = async () => (await api(mf, "GET", path, email)).data.connections[0];
    const old = (await list()).revision;
    const folder = "Skjold-Pakker";
    await config([folder]);
    const choose = (revision) =>
      api(mf, "POST", path, email, { server, action: "select", revision, folder, samtykke: true });
    assert.equal((await choose(old)).status, 409);
    assert.equal((await choose((await list()).revision)).status, 200);
    return key;
  };
  const key = await connect(member);
  await connect(owner);
  const item = {
    id: "e".repeat(64),
    trackingNo: "NO1234567",
    carrier: "postnord",
    at: "2026-12-22T12:00:00.123Z",
    status: "picked_up",
  };
  assert.equal((await send(server, "inn", key, item)).ok, true);
  const pull = (email) => send(server, "pull", auth, { sub: subFor(email) });
  assert.equal((await pull(owner)).item, null);
  assert.deepEqual((await pull(member)).item, item);
  assert.equal((await api(mf, "DELETE", members + "/" + encodeURIComponent(member), owner)).status, 200);
  assert.equal((await pull(member)).code, 403);
  assert.equal((await share()).status, 200);
  assert.equal((await send(server, "config", key, {})).code, 403);
  assert.equal((await pull(member)).enabled, false);
});

test("Utløpte mappenavn, sporingsdata og duplikatmarkører ryddes uten å berøre Finans", async () => {
  const { ryddPakker } = await import("../src/pakkepost.js");
  const old = { ut: Date.now() - 1000 },
    future = { ut: Date.now() + 60000 };
  const db = new Map([
    ["pakker:a", { folder: null, folders: ["Valg"], ...old }],
    ["pakker:b", { folder: "Pakker", queue: [old, future], seen: [old] }],
    ["postkasse:c", { venter: old }],
  ]);
  let alarm = future.ut + 10000;
  const st = {
    list: async ({ prefix }) => [...db].filter(([k]) => k.startsWith(prefix)),
    delete: async (k) => db.delete(k),
    put: async (k, v) => db.set(k, v),
    getAlarm: async () => alarm,
    setAlarm: async (t) => {
      alarm = t;
    },
  };
  await ryddPakker(st);
  assert.equal(db.has("pakker:a"), false);
  assert.deepEqual(db.get("pakker:b"), { folder: "Pakker", queue: [future], seen: [] });
  assert.equal(alarm, future.ut);
  assert.deepEqual(db.get("postkasse:c"), { venter: old });
});
