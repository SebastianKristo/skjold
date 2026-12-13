// Skjold Cloud: Skjold-enhetene finner Skjold Musikk på kontoen og får et tjenestetoken (scope musikk.enhet),
// så enheten og Skjold-appen slipper å skrive inn adresse, token og Podme-innlogging.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createPublicKey, verify as cVerify } from "node:crypto";
import { lagMiniflare, api, FalskEnhet, B } from "./hjelp.mjs";

let mf;
before(() => { mf = lagMiniflare(); });
after(async () => { await mf.dispose(); });

const kobl = async (epost, kropp) => {
  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", epost, { navn: "Test" })).data;
  const r = await mf.dispatchFetch(B + "/api/cloud/pair/auto", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + nokkel },
    body: JSON.stringify({ version: "1.0", redirect_uris: [], remote: { enabled: false }, ...kropp }) });
  return { status: r.status, data: await r.json() };
};
const musikkFor = async (e, noekkel = e.noekkel) => {
  const r = await mf.dispatchFetch(B + "/enhet/musikk", { headers: { authorization: `Bearer ${e.id}.${noekkel}` } });
  return { status: r.status, data: await r.json(), cache: r.headers.get("cache-control") };
};
const del = (tok) => tok.split(".").map((x, i) => (i < 2 ? JSON.parse(Buffer.from(x, "base64url").toString()) : x));

test("enhet/musikk: Musikk-serverne på eierens konto, med et token som kan sjekkes mot JWKS", async () => {
  const musikk = (await kobl("ola@test.no", { kind: "skjold-musikk", name: "Musikk", urls: { remote: "https://musikk.eksempel.no", local: ["http://192.168.1.20:4747"] } })).data;
  await kobl("ola@test.no", { kind: "skjold-drive", name: "Drive", urls: { remote: "", local: ["http://192.168.1.20:8484"] } });
  await kobl("kari@test.no", { kind: "skjold-musikk", name: "Karis musikk", urls: { remote: "", local: ["http://192.168.1.40:4747"] } });
  const hjem = (await api(mf, "POST", "/api/hjem/steder", "ola@test.no", { navn: "Hjem" })).data.id;
  const e = new FalskEnhet(mf, "musikk-s1"); await e.kobl(hjem, "ola@test.no");

  const r = await musikkFor(e);
  assert.equal(r.status, 200);
  assert.equal(r.cache, "no-store");
  assert.equal(r.data.servers.length, 1);   // bare Musikk, bare Olas konto
  const s = r.data.servers[0];
  assert.equal(s.server_id, musikk.server_id); assert.equal(s.produkt, "Skjold Musikk");
  assert.equal(s.urls.remote, "https://musikk.eksempel.no"); assert.deepEqual(s.urls.local, ["http://192.168.1.20:4747"]);
  assert.equal(s.expires_in, 300); assert.equal(s.scope, "musikk.enhet");
  const [h, c, sig] = del(s.token);
  assert.equal(c.typ, "skjold-tjeneste"); assert.equal(c.aud, "skjold-server:" + musikk.server_id);
  assert.equal(c.sub, "skjold-enhet:musikk-s1"); assert.equal(c.kind_fra, "skjold-enhet"); assert.equal(c.scope, "musikk.enhet");
  assert.equal(c.konto, musikk.account.sub);   // samme konto som Musikk er koblet til
  assert.equal(c.exp - c.iat, 300);
  assert.doesNotMatch(JSON.stringify(r.data), /@|sks_|hemmelighet/);
  const jwks = await (await mf.dispatchFetch(B + "/.well-known/jwks.json")).json();
  const jwk = jwks.keys.find((k) => k.kid === h.kid);
  const [a, bb] = s.token.split(".");
  assert.ok(cVerify("sha256", Buffer.from(a + "." + bb), { key: createPublicKey({ key: jwk, format: "jwk" }), dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url")));
  // Kan ikke brukes som OIDC-access_token
  const ui = await mf.dispatchFetch(B + "/oauth/userinfo", { headers: { authorization: "Bearer " + s.token } });
  assert.equal(ui.status, 401); await ui.arrayBuffer();
});

test("enhet/musikk: feil nøkkel avvises, og uten Musikk på kontoen er lista tom", async () => {
  const hjem = (await api(mf, "POST", "/api/hjem/steder", "per@test.no", { navn: "Pers hjem" })).data.id;
  const e = new FalskEnhet(mf, "musikk-node"); await e.kobl(hjem, "per@test.no");
  assert.deepEqual((await musikkFor(e)).data, { servers: [] });
  assert.equal((await musikkFor(e, hjem + "." + "0".repeat(64))).status, 401);
  const r = await mf.dispatchFetch(B + "/enhet/musikk");
  assert.equal(r.status, 401); await r.arrayBuffer();
  const p = await mf.dispatchFetch(B + "/enhet/musikk", { method: "POST", headers: { authorization: `Bearer ${e.id}.${e.noekkel}` } });
  assert.equal(p.status, 405); await p.arrayBuffer();
});

test("musikk.enhet: ingen server kan be om det, og ingen server kan kalle seg skjold-enhet", async () => {
  const falsk = await kobl("ola@test.no", { kind: "skjold-enhet", name: "Lureri", urls: { remote: "", local: [] } });
  assert.equal(falsk.status, 400);
  const backup = (await kobl("ola@test.no", { kind: "skjold-backup", name: "Backup", urls: { remote: "", local: [] } })).data;
  const musikk = (await kobl("ola@test.no", { kind: "skjold-musikk", name: "Musikk 2", urls: { remote: "", local: [] } })).data;
  for (const fra of [backup, musikk]) {
    const r = await mf.dispatchFetch(B + "/api/cloud/servers/" + fra.server_id + "/tjenestetoken", { method: "POST",
      headers: { authorization: "Basic " + Buffer.from(fra.server_id + ":" + fra.server_secret).toString("base64"), "content-type": "application/json" },
      body: JSON.stringify({ til: musikk.server_id === fra.server_id ? backup.server_id : musikk.server_id, scope: "musikk.enhet" }) });
    assert.equal(r.status, 403); await r.arrayBuffer();
  }
});
