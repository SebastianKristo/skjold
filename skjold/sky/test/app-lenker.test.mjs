// App-lenker i Valhalla: Apple Team ID og Android-fingeravtrykk gir apple-app-site-association og assetlinks.json for
// *.skjold-lab.com (rotdomenet), og koblede servere kan hente verdiene i stedet for å ha dem i env.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { lagMiniflare, api, B } from "./hjelp.mjs";

const EIER = "sjef@skjold.no", ADMIN = "admin@skjold.no";
const FP = Array.from({ length: 32 }, (_, i) => (i * 7 % 256).toString(16).padStart(2, "0").toUpperCase()).join(":");
let mf;
before(async () => {
  mf = lagMiniflare({ bindings: { OWNER_EMAILS: EIER, SESSION_SECRET: "test-okt-hemmelighet" } });
  await api(mf, "GET", "/api/hjem/meg", ADMIN);
  assert.equal((await api(mf, "POST", "/api/valhalla/kontoer/" + encodeURIComponent(ADMIN), EIER, { admin: true })).status, 200);
});
after(async () => { await mf.dispose(); });

const hent = async (sti, vert = "https://skjold-lab.com") => {
  const r = await mf.dispatchFetch(vert + sti);
  return { status: r.status, type: r.headers.get("content-type"), data: await r.json() };
};

test("uten oppsett: assetlinks.json er [] og bare innebygd passkey-støtte, uten innlogging og uten omdirigering", async () => {
  const a = await hent("/.well-known/assetlinks.json");
  assert.equal(a.status, 200); assert.deepEqual(a.data, []); assert.equal(a.type, "application/json");
  assert.deepEqual((await hent("/.well-known/apple-app-site-association")).data, {webcredentials: {apps: ["23A28PYU2U.no.kristo.skjold"]}});
  const h = (await api(mf, "GET", "/api/valhalla/helse", EIER)).data.appLenker;
  assert.equal(h.ios, false); assert.equal(h.android, false); assert.equal(h.lagret, false);
  assert.deepEqual(h.iosApper, ["no.kristo.finanshub"], "standardverdiene vises");
  assert.deepEqual(h.androidPakker, ["no.kristo.finanshub"]);
});

test("bare tjenesteeieren kan endre, og ugyldige verdier avvises", async () => {
  assert.equal((await api(mf, "PUT", "/api/valhalla/app-lenker", ADMIN, { teamId: "ABCDE12345" })).status, 403);
  assert.equal((await api(mf, "DELETE", "/api/valhalla/app-lenker", ADMIN)).status, 403);
  assert.equal((await api(mf, "PUT", "/api/valhalla/app-lenker", "vanlig@test.no", { teamId: "ABCDE12345" })).status, 403);
  for (const kropp of [{ teamId: "ABC" }, { teamId: "ABCDE1234!" }, { androidSha256: "AA:BB" }, { androidSha256: [FP, "nei"] },
    { iosApper: ["ikke en bundle"] }, { androidPakker: ["1feil.pakke"] }, { iosApper: Array.from({ length: 11 }, (_, i) => "no.a" + i) }]) {
    assert.equal((await api(mf, "PUT", "/api/valhalla/app-lenker", EIER, kropp)).status, 400, JSON.stringify(kropp));
  }
  assert.deepEqual((await hent("/.well-known/apple-app-site-association")).data, {webcredentials: {apps: ["23A28PYU2U.no.kristo.skjold"]}}, "ingenting ble lagret");
});

test("eieren lagrer: filene på rotdomenet har bare /l/ og /join/, og fingeravtrykk uten kolon godtas", async () => {
  const utenKolon = FP.replace(/:/g, "").toLowerCase();
  const r = await api(mf, "PUT", "/api/valhalla/app-lenker", EIER, { teamId: "abcde12345", androidSha256: utenKolon + "\n" + FP, iosApper: "", androidPakker: [] });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.appLenker.teamId, "ABCDE12345");
  assert.deepEqual(r.data.appLenker.androidSha256, [FP], "samme fingeravtrykk to ganger blir ett");
  assert.ok(r.data.appLenker.ios && r.data.appLenker.android);

  const a = await hent("/.well-known/apple-app-site-association");
  assert.equal(a.status, 200);
  assert.deepEqual(a.data.applinks.details.map((d) => d.appID), ["ABCDE12345.no.kristo.finanshub"]);
  assert.deepEqual(a.data.applinks.details[0].paths, ["/l/*", "/join/*"]);
  assert.deepEqual(a.data.applinks.details[0].components, [{ "/": "/l/*" }, { "/": "/join/*" }]);
  assert.deepEqual(a.data.webcredentials.apps, ["ABCDE12345.no.kristo.finanshub", "ABCDE12345.no.kristo.kalender", "ABCDE12345.no.kristo.kalender.mac", "23A28PYU2U.no.kristo.skjold"]);

  const l = await hent("/.well-known/assetlinks.json");
  assert.deepEqual(l.data, [{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: "no.kristo.finanshub", sha256_cert_fingerprints: [FP] } }]);
  // Samme filer på Cloud-adressen selv (hjem-verten)
  assert.deepEqual((await hent("/.well-known/assetlinks.json", B)).data, l.data);
  // OIDC i /.well-known/ virker som før
  assert.equal((await mf.dispatchFetch(B + "/.well-known/openid-configuration")).status, 200);

  const logg = await api(mf, "GET", "/api/valhalla/logg?type=admin_app_lenker", EIER);
  assert.equal(logg.data.hendelser[0].tekst, "lagret");
});

test("egne bundle-ID-er og pakker, og koblede servere henter verdiene (Basic), andre får 401", async () => {
  assert.equal((await api(mf, "PUT", "/api/valhalla/app-lenker", EIER, { teamId: "ABCDE12345", iosApper: ["no.kristo.finanshub", "no.eksempel.app"], androidPakker: "no.kristo.finanshub, no.kristo.kalender", androidSha256: [FP] })).status, 200);
  const l = await hent("/.well-known/assetlinks.json");
  assert.deepEqual(l.data.map((x) => x.target.package_name), ["no.kristo.finanshub", "no.kristo.kalender"]);

  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", "ola@test.no", { navn: "Lab" })).data;
  const lab = { kind: "skjold-lab", name: "Skjoldlab", version: "5.10.3", port: 3000, urls: { remote: "https://lab.eksempel.no", local: [] }, redirect_uris: [], instance_id: "lab-app-lenker" };
  const p = await (await mf.dispatchFetch(B + "/api/cloud/pair/auto", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + nokkel }, body: JSON.stringify(lab) })).json();
  assert.ok(p.server_id, JSON.stringify(p));
  const kall = (auth) => mf.dispatchFetch(B + `/api/cloud/servers/${p.server_id}/app-lenker`, { headers: auth ? { authorization: auth } : {} });
  const r = await kall("Basic " + Buffer.from(p.server_id + ":" + p.server_secret).toString("base64"));
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.apple_team_id, "ABCDE12345");
  assert.deepEqual(d.android_sha256_cert_fingerprints, [FP]);
  assert.deepEqual(d.ios_apps, ["no.kristo.finanshub", "no.eksempel.app"]);
  assert.deepEqual(d.paths, ["/l/*", "/join/*"]);
  assert.equal((await kall()).status, 401);
  assert.equal((await kall("Basic " + Buffer.from(p.server_id + ":feil").toString("base64"))).status, 401);
});

test("fjerning gir standardverdiene igjen", async () => {
  const r = await api(mf, "DELETE", "/api/valhalla/app-lenker", EIER);
  assert.equal(r.status, 200);
  assert.equal(r.data.appLenker.lagret, false);
  assert.deepEqual((await hent("/.well-known/apple-app-site-association")).data, {webcredentials: {apps: ["23A28PYU2U.no.kristo.skjold"]}});
  assert.deepEqual((await hent("/.well-known/assetlinks.json")).data, []);
});

test("bare QR-stien på hjem åpner Musikk", async () => {
  const host = "https://hjem.skjold-lab.com";
  const apple = await hent("/.well-known/apple-app-site-association", host);
  assert.deepEqual(apple.data.applinks.details[0], {appID:"23A28PYU2U.no.kristo.skjold.musikk", paths:["/inn/qr"]});
  const android = await hent("/.well-known/assetlinks.json", host);
  assert.ok(android.data.some(x=>x.target.package_name==="no.kristo.skjold.musikk"));
});

test("Skjold for iOS får passkey på begge innloggingsdomenene", async () => {
  for (const host of ["https://skjold-lab.com", "https://hjem.skjold-lab.com"]) {
    const r = await hent("/.well-known/apple-app-site-association", host);
    assert.deepEqual(r.data.webcredentials.apps, ["23A28PYU2U.no.kristo.skjold"]);
  }
});
