// Skjold Cloud: naboer og tjenestetoken – serverne på samme konto finner og stoler på hverandre uten nøkler.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createPublicKey, verify as cVerify } from "node:crypto";
import { lagMiniflare, api, B } from "./hjelp.mjs";

let mf, mfArvAv;
before(() => { mf = lagMiniflare(); mfArvAv = lagMiniflare({ bindings: { BACKUP_ARV: "av" } }); });
after(async () => { await mf.dispose(); await mfArvAv.dispose(); });
/** Eieren velger hvilke servere Backup kan lese (Skjold Cloud → Koblede servere). */
const velg = (epost, srv, til, m = mf) => api(m, "PUT", "/api/hjem/konto/servere/" + srv.server_id + "/tilgang", epost, { scope: "backup.les", til });

const kobl = async (epost, kropp, m = mf) => {
  const { nokkel } = (await api(m, "POST", "/api/hjem/konto/autokobling", epost, { navn: "Test" })).data;
  const r = await m.dispatchFetch(B + "/api/cloud/pair/auto", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + nokkel },
    body: JSON.stringify({ version: "1.0", redirect_uris: [], remote: { enabled: false }, ...kropp }) });
  assert.equal(r.status, 200);
  return r.json();
};
const kall = async (srv, metode, sti, kropp, hemmelighet = srv.server_secret, m = mf) => {
  const r = await m.dispatchFetch(B + "/api/cloud/servers/" + srv.server_id + sti, { method: metode,
    headers: { authorization: "Basic " + Buffer.from(srv.server_id + ":" + hemmelighet).toString("base64"), ...(kropp ? { "content-type": "application/json" } : {}) },
    body: kropp ? JSON.stringify(kropp) : undefined });
  return { status: r.status, data: await r.json() };
};
const del = (tok) => tok.split(".").map((x, i) => (i < 2 ? JSON.parse(Buffer.from(x, "base64url").toString()) : x));

let backup, musikk, drive, fremmed;
before(async () => {
  backup = await kobl("ola@test.no", { kind: "skjold-backup", name: "Backup hytta", urls: { remote: "", local: ["http://192.168.1.30:8090", "http://100.64.0.20:8090"] } });
  musikk = await kobl("ola@test.no", { kind: "skjold-musikk", name: "Musikk", urls: { remote: "https://musikk.eksempel.no", local: ["http://192.168.1.20:4747"] } });
  drive = await kobl("ola@test.no", { kind: "skjold-drive", name: "Drive", urls: { remote: "", local: ["http://192.168.1.20:8484"] } });
  fremmed = await kobl("kari@test.no", { kind: "skjold-musikk", name: "Karis musikk", urls: { remote: "", local: ["http://192.168.1.40:4747"] } });
  assert.equal((await velg("ola@test.no", backup, "*")).status, 200);
});

test("naboer: bare de andre serverne på samme konto, uten hemmeligheter", async () => {
  const r = await kall(backup, "GET", "/naboer");
  assert.equal(r.status, 200);
  const ids = r.data.servers.map((x) => x.server_id).sort();
  assert.deepEqual(ids, [musikk.server_id, drive.server_id].sort());
  const m = r.data.servers.find((x) => x.kind === "skjold-musikk");
  assert.equal(m.navn, "Musikk"); assert.equal(m.produkt, "Skjold Musikk");
  assert.equal(m.urls.remote, "https://musikk.eksempel.no"); assert.deepEqual(m.urls.local, ["http://192.168.1.20:4747"]);
  assert.match(m.sist_sett, /^\d{4}-\d\d-\d\dT/);
  assert.doesNotMatch(JSON.stringify(r.data), /sks_|hemmelighet|kari@|ola@/);
  // Tailscale-adressene skilles ut
  const fraMusikk = await kall(musikk, "GET", "/naboer?kind=skjold-backup");
  assert.equal(fraMusikk.data.servers.length, 1);
  assert.deepEqual(fraMusikk.data.servers[0].urls, { remote: "", local: ["http://192.168.1.30:8090"], tailscale: ["http://100.64.0.20:8090"] });
});

test("naboer: feil nøkkel og en annen servers id avvises", async () => {
  assert.equal((await kall(backup, "GET", "/naboer", undefined, "sks_feil")).status, 401);
  const r = await mf.dispatchFetch(B + "/api/cloud/servers/" + musikk.server_id + "/naboer", { headers: { authorization: "Basic " + Buffer.from(backup.server_id + ":" + backup.server_secret).toString("base64") } });
  assert.equal(r.status, 401);
  assert.equal((await mf.dispatchFetch(B + "/api/cloud/servers/" + backup.server_id + "/naboer")).status, 401);
});

test("tjenestetoken: samme konto gir et signert token som kan sjekkes mot JWKS", async () => {
  const r = await kall(backup, "POST", "/tjenestetoken", { til: musikk.server_id, scope: "backup.les" });
  assert.equal(r.status, 200);
  assert.equal(r.data.expires_in, 300); assert.equal(r.data.aud, "skjold-server:" + musikk.server_id);
  assert.equal(r.data.til.urls.remote, "https://musikk.eksempel.no");
  const [h, c, sig] = del(r.data.token);
  assert.equal(h.alg, "ES256");
  assert.equal(c.iss, B); assert.equal(c.typ, "skjold-tjeneste");
  assert.equal(c.aud, "skjold-server:" + musikk.server_id); assert.equal(c.sub, "skjold-server:" + backup.server_id);
  assert.equal(c.kind_fra, "skjold-backup"); assert.equal(c.scope, "backup.les");
  assert.equal(c.konto, backup.account.sub); assert.doesNotMatch(JSON.stringify(c), /@/);
  assert.equal(c.exp - c.iat, 300);
  const jwks = await (await mf.dispatchFetch(B + "/.well-known/jwks.json")).json();
  const jwk = jwks.keys.find((k) => k.kid === h.kid);
  const [a, bb] = r.data.token.split(".");
  assert.ok(cVerify("sha256", Buffer.from(a + "." + bb), { key: createPublicKey({ key: jwk, format: "jwk" }), dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url")));
  // Kan ikke brukes som OIDC-access_token
  const ui = await mf.dispatchFetch(B + "/oauth/userinfo", { headers: { authorization: "Bearer " + r.data.token } });
  assert.equal(ui.status, 401);
});

test("tjenestetoken: en server på en annen konto finnes ikke", async () => {
  const r = await kall(backup, "POST", "/tjenestetoken", { til: fremmed.server_id, scope: "backup.les" });
  assert.equal(r.status, 404);
  assert.equal(r.data.error, "unknown_server");
  assert.equal((await kall(backup, "POST", "/tjenestetoken", { til: "srv_finnesikke", scope: "backup.les" })).status, 404);
  assert.equal((await kall(backup, "POST", "/tjenestetoken", { til: backup.server_id, scope: "backup.les" })).status, 404);
});

test("tjenestetoken: feil scope for typen avvises", async () => {
  const ukjent = await kall(backup, "POST", "/tjenestetoken", { til: musikk.server_id, scope: "alt" });
  assert.equal(ukjent.status, 400); assert.equal(ukjent.data.error, "invalid_scope");
  // Backup kan ikke lage snarveier i Drive, og Drive kan ikke lese fra Musikk
  assert.equal((await kall(backup, "POST", "/tjenestetoken", { til: drive.server_id, scope: "drive.snarvei" })).status, 403);
  assert.equal((await kall(drive, "POST", "/tjenestetoken", { til: musikk.server_id, scope: "backup.les" })).status, 403);
  assert.equal((await kall(backup, "POST", "/tjenestetoken", { til: musikk.server_id, scope: "musikk.klynge" })).status, 403);
  assert.equal((await kall(backup, "GET", "/tjenestetoken")).status, 405);
});

test("tjenestetoken logges i kontoens aktivitet, én gang per par og time", async () => {
  await kall(backup, "POST", "/tjenestetoken", { til: drive.server_id, scope: "backup.les" });
  await kall(backup, "POST", "/tjenestetoken", { til: drive.server_id, scope: "backup.les" });
  const a = (await api(mf, "GET", "/api/hjem/konto/aktivitet", "ola@test.no")).data;
  const l = (a.hendelser || a).filter((h) => h.type === "cloud_tjenestetoken");
  assert.equal(l.filter((h) => /Drive/.test(h.tekst)).length, 1);
  assert.ok(l.some((h) => h.tekst === "Backup hytta → Musikk (backup.les)"));
});

test("tjenestetoken: grense per time", async () => {
  const s = await kobl("per@test.no", { kind: "skjold-backup", name: "B", urls: { remote: "", local: [] } });
  const t = await kobl("per@test.no", { kind: "skjold-drive", name: "D", urls: { remote: "", local: [] } });
  await velg("per@test.no", s, [t.server_id]);
  let siste;
  for (let i = 0; i < 241; i++) siste = await kall(s, "POST", "/tjenestetoken", { til: t.server_id, scope: "backup.les" });
  assert.equal(siste.status, 429);
});

test("backup.les: en server som kaller seg Backup, får ingen tilgang før eieren velger serverne", async () => {
  const u = "valg@test.no";
  const falsk = await kobl(u, { kind: "skjold-backup", name: "Ny backup", urls: { remote: "", local: [] } });
  const mus = await kobl(u, { kind: "skjold-musikk", name: "Musikk", urls: { remote: "", local: [] } });
  const drv = await kobl(u, { kind: "skjold-drive", name: "Drive", urls: { remote: "", local: [] } });
  const nekt = await kall(falsk, "POST", "/tjenestetoken", { til: mus.server_id, scope: "backup.les" });
  assert.equal(nekt.status, 403); assert.equal(nekt.data.error, "access_denied");
  assert.match(nekt.data.error_description, /Koblede servere/);
  assert.ok((await kall(falsk, "GET", "/naboer")).data.servers.every((x) => x.scopes.length === 0));
  // Cloud-UI: serveren viser at den ikke har valgt noe
  let liste = (await api(mf, "GET", "/api/hjem/konto/servere", u)).data.servere;
  assert.deepEqual(liste.find((x) => x.id === falsk.server_id).tilgang, [{ scope: "backup.les", tekst: "lese status og databasekopier", til: [] }]);
  assert.equal(liste.find((x) => x.id === mus.server_id).tilgang, undefined);
  // eieren velger Musikk: bare Musikk
  const v = await velg(u, falsk, [mus.server_id, fremmed.server_id, falsk.server_id, "srv_finnesikke"]);
  assert.equal(v.status, 200);
  assert.deepEqual(v.data.tilgang[0].til, [mus.server_id], "bare egne servere, ikke seg selv");
  assert.equal((await kall(falsk, "POST", "/tjenestetoken", { til: mus.server_id, scope: "backup.les" })).status, 200);
  assert.equal((await kall(falsk, "POST", "/tjenestetoken", { til: drv.server_id, scope: "backup.les" })).status, 403);
  const n = (await kall(falsk, "GET", "/naboer")).data.servers;
  assert.deepEqual(n.find((x) => x.server_id === mus.server_id).scopes, ["backup.les"]);
  assert.deepEqual(n.find((x) => x.server_id === drv.server_id).scopes, []);
  // alle, også nye
  await velg(u, falsk, "*");
  const ny = await kobl(u, { kind: "skjold-stack", name: "Stack", urls: { remote: "", local: [] } });
  assert.equal((await kall(falsk, "POST", "/tjenestetoken", { til: ny.server_id, scope: "backup.les" })).status, 200);
  // bare eieren, bare servere som kan få scopet, og bare kjente scopes
  assert.equal((await api(mf, "PUT", "/api/hjem/konto/servere/" + falsk.server_id + "/tilgang", "kari@test.no", { scope: "backup.les", til: "*" })).status, 404);
  assert.equal((await api(mf, "PUT", "/api/hjem/konto/servere/" + mus.server_id + "/tilgang", u, { scope: "backup.les", til: "*" })).status, 400);
  assert.equal((await api(mf, "PUT", "/api/hjem/konto/servere/" + falsk.server_id + "/tilgang", u, { scope: "musikk.klynge", til: "*" })).status, 400);
  // valget logges
  const a = (await api(mf, "GET", "/api/hjem/konto/aktivitet", u)).data;
  assert.ok((a.hendelser || a).some((h) => h.type === "cloud_server_tilgang"));
});

test("backup.les: kobles en valgt server til på nytt (ny id), følger valget med", async () => {
  const u = "flytt@test.no";
  const bk = await kobl(u, { kind: "skjold-backup", name: "Backup", instance_id: "bkinstans123456789", urls: { remote: "", local: [] } });
  const mus = await kobl(u, { kind: "skjold-musikk", name: "Musikk", instance_id: "musinstans12345678", urls: { remote: "", local: [] } });
  await velg(u, bk, [mus.server_id]);
  const mus2 = await kobl(u, { kind: "skjold-musikk", name: "Musikk", instance_id: "musinstans12345678", urls: { remote: "", local: [] } });
  assert.notEqual(mus2.server_id, mus.server_id);
  assert.equal((await kall(bk, "POST", "/tjenestetoken", { til: mus2.server_id, scope: "backup.les" })).status, 200);
  // og Backup selv koblet på nytt beholder valget
  const bk2 = await kobl(u, { kind: "skjold-backup", name: "Backup", instance_id: "bkinstans123456789", urls: { remote: "", local: [] } });
  assert.equal((await kall(bk2, "POST", "/tjenestetoken", { til: mus2.server_id, scope: "backup.les" })).status, 200);
});

/** En Backup koblet før valget fantes (uten srv.tilgang): som om den var lagret av en eldre Skjold Cloud. */
async function somFor(m, srv) {
  const ns = await m.getDurableObjectNamespace("REGISTER"), reg = ns.get(ns.idFromName("register"));
  const post = (sti, b) => reg.fetch("https://do/i" + sti, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then((r) => r.json());
  const { server } = await post("/cloud/server-hent", { id: srv.server_id });
  delete server.tilgang;
  await post("/cloud/server-lagre", { server });
}

test("backup.les: en Backup koblet før dette beholder tilgangen (bakoverkompatibelt), til eieren velger eller BACKUP_ARV=av", async () => {
  const u = "gammel@test.no";
  const bk = await kobl(u, { kind: "skjold-backup", name: "Gammel backup", urls: { remote: "", local: [] } });
  const mus = await kobl(u, { kind: "skjold-musikk", name: "Musikk", urls: { remote: "", local: [] } });
  const drv = await kobl(u, { kind: "skjold-drive", name: "Drive", urls: { remote: "", local: [] } });
  await somFor(mf, bk);
  assert.equal((await kall(bk, "POST", "/tjenestetoken", { til: mus.server_id, scope: "backup.les" })).status, 200);
  assert.equal((await api(mf, "GET", "/api/hjem/konto/servere", u)).data.servere.find((x) => x.id === bk.server_id).tilgang[0].til, "arvet");
  await velg(u, bk, [drv.server_id]);
  assert.equal((await kall(bk, "POST", "/tjenestetoken", { til: mus.server_id, scope: "backup.les" })).status, 403);
  assert.equal((await kall(bk, "POST", "/tjenestetoken", { til: drv.server_id, scope: "backup.les" })).status, 200);
  // BACKUP_ARV=av: ingen arvet tilgang
  const bk3 = await kobl(u, { kind: "skjold-backup", name: "Gammel backup", urls: { remote: "", local: [] } }, mfArvAv);
  const mus3 = await kobl(u, { kind: "skjold-musikk", name: "Musikk", urls: { remote: "", local: [] } }, mfArvAv);
  await somFor(mfArvAv, bk3);
  assert.equal((await kall(bk3, "POST", "/tjenestetoken", { til: mus3.server_id, scope: "backup.les" }, undefined, mfArvAv)).status, 403);
});
