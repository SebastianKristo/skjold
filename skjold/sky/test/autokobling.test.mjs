// Skjold Cloud: automatisk kobling med koblingsnøkkel (SKJOLD_CLOUD_KEY), uten kode.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { lagMiniflare, api, B } from "./hjelp.mjs";

let mf;
const kall = [];
before(() => {
  mf = lagMiniflare({
    bindings: { OWNER_EMAILS: "sjef@skjold.no", CF_API_TOKEN: "cf-test", CF_ACCOUNT_ID: "acct1", MEDIA_TUNNEL_ZONE: "skjold-lab.com" },
    outboundService: async (req) => {
      const u = new URL(req.url);
      kall.push({ m: req.method, p: u.pathname });
      const ok = (result) => new Response(JSON.stringify({ success: true, result }), { headers: { "content-type": "application/json" } });
      if (u.pathname === "/client/v4/zones") return ok([{ id: "zone1" }]);
      if (u.pathname.endsWith("/cfd_tunnel") && req.method === "POST") return ok({ id: "tun-" + kall.length });
      if (u.pathname.endsWith("/token")) return ok("TUNNELTOKEN");
      if (u.pathname.endsWith("/dns_records") && req.method === "POST") return ok({ id: "dns-" + kall.length });
      return ok({});
    },
  });
});
after(async () => { await mf.dispose(); });

const auto = async (nokkel, kropp) => {
  const r = await mf.dispatchFetch(B + "/api/cloud/pair/auto", { method: "POST", headers: { "content-type": "application/json", ...(nokkel ? { authorization: "Bearer " + nokkel } : {}) }, body: JSON.stringify(kropp) });
  return { status: r.status, data: await r.json() };
};
const skriv = { kind: "skjold-skriv", name: "Skriv hjemme", version: "1.0", port: 8080, urls: { remote: "", local: ["http://192.168.1.20:8080"] }, redirect_uris: [] };

test("en vanlig bruker lager nøkkel, og serveren kobles uten kode og uten fjerntilgang", async () => {
  const ny = (await api(mf, "POST", "/api/hjem/konto/autokobling", "ola@test.no", { navn: "Unraid" })).data;
  assert.match(ny.nokkel, /^skk_[A-Za-z0-9]{40}$/);
  const liste = (await api(mf, "GET", "/api/hjem/konto/autokobling", "ola@test.no")).data;
  assert.equal(liste.nokler.length, 1); assert.equal(liste.nokler[0].navn, "Unraid"); assert.equal(liste.nokler[0].nokkel, undefined);
  assert.equal(liste.fjerntilgang, false);
  const r = await auto(ny.nokkel, { ...skriv, instance_id: "instans-ola-1" });
  assert.equal(r.status, 200);
  assert.match(r.data.server_id, /^srv_/); assert.match(r.data.server_secret, /^sks_/);
  assert.equal(r.data.account.email, "ola@test.no");
  assert.equal(r.data.remote.enabled, false);
  const fliser = (await api(mf, "GET", "/api/hjem/konto/tjenester", "ola@test.no")).data.tjenester;
  assert.ok(fliser.some((t) => t.id === r.data.server_id));
  // Nøkkelen er brukt
  assert.equal((await api(mf, "GET", "/api/hjem/konto/autokobling", "ola@test.no")).data.nokler[0].antall, 1);
});

test("administrator: fjerntilgang slås på av seg selv, og samme instans kobles på nytt med samme navn", async () => {
  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", "sjef@skjold.no", { navn: "Hytta" })).data;
  const r1 = await auto(nokkel, { ...skriv, instance_id: "instans-sjef-1" });
  assert.equal(r1.data.remote.enabled, true);
  assert.equal(r1.data.remote.hostname, "skriv.skjold-lab.com");   // eieren får det korte navnet
  assert.equal(r1.data.remote.tunnel_token, "TUNNELTOKEN");
  const r2 = await auto(nokkel, { ...skriv, instance_id: "instans-sjef-1" });
  assert.notEqual(r2.data.server_id, r1.data.server_id);
  assert.equal(r2.data.remote.hostname, r1.data.remote.hostname);
  const servere = (await api(mf, "GET", "/api/hjem/konto/servere", "sjef@skjold.no")).data.servere;
  assert.equal(servere.filter((x) => x.kind === "skjold-skriv").length, 1);
  // En annen instans med samme navn får navn-2
  const r3 = await auto(nokkel, { ...skriv, instance_id: "instans-sjef-2" });
  assert.equal(r3.data.remote.hostname, "skriv-hjemme.skjold-lab.com");   // det korte er tatt: forslag fra navnet
  const r3b = await auto(nokkel, { ...skriv, instance_id: "instans-sjef-4" });
  assert.equal(r3b.data.remote.hostname, "skriv-hjemme-2.skjold-lab.com");
  // Kan be om å slippe fjerntilgang
  const r4 = await auto(nokkel, { ...skriv, kind: "skjold-notat", name: "Notat", instance_id: "instans-sjef-3", remote: { enabled: false } });
  assert.equal(r4.data.remote.enabled, false);
});

test("ukjent eller tilbaketrukket nøkkel avvises", async () => {
  assert.equal((await auto("", skriv)).status, 401);
  assert.equal((await auto("skk_" + "x".repeat(40), skriv)).status, 401);
  const ny = (await api(mf, "POST", "/api/hjem/konto/autokobling", "kari@test.no", { navn: "NAS" })).data;
  assert.equal((await api(mf, "DELETE", "/api/hjem/konto/autokobling/" + ny.id, "kari@test.no")).status, 200);
  assert.equal((await auto(ny.nokkel, skriv)).status, 401);
  // Andre kan ikke slette nøkkelen din
  const ny2 = (await api(mf, "POST", "/api/hjem/konto/autokobling", "kari@test.no", { navn: "NAS" })).data;
  assert.equal((await api(mf, "DELETE", "/api/hjem/konto/autokobling/" + ny2.id, "ola@test.no")).status, 404);
});

test("tunnelen kan peke til en annen container (upstream), f.eks. web-containeren til Notat", async () => {
  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", "sjef@skjold.no", { navn: "Notat" })).data;
  const r = await auto(nokkel, { kind: "skjold-notat", name: "Notat", port: 80, upstream: "skjold-notat", instance_id: "instans-notat-1", urls: { remote: "", local: [] } });
  assert.equal(r.data.remote.hostname, "notat.skjold-lab.com");
  assert.equal((await auto(nokkel, { kind: "skjold-notat", name: "N", upstream: "ugyldig vert!", instance_id: "x".repeat(10) })).status, 400);
});

test("eieren bytter adressen i Skjold Cloud uten ny tunnel", async () => {
  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", "sjef@skjold.no", { navn: "Bytte" })).data;
  const r = await auto(nokkel, { kind: "skjold-bilder", name: "Bilder hjemme", port: 2283, instance_id: "instans-bytte-1", urls: { remote: "", local: [] } });
  assert.equal(r.data.remote.hostname, "bilder.skjold-lab.com");
  const b = (await api(mf, "PUT", "/api/hjem/konto/servere/" + r.data.server_id + "/adresse", "sjef@skjold.no", { navn: "familien" })).data;
  assert.equal(b.hostname, "bilder-familien.skjold-lab.com");
  const tilbake = (await api(mf, "PUT", "/api/hjem/konto/servere/" + r.data.server_id + "/adresse", "sjef@skjold.no", { navn: "bilder" })).data;
  assert.equal(tilbake.hostname, "bilder.skjold-lab.com");
  assert.equal((await api(mf, "PUT", "/api/hjem/konto/servere/" + r.data.server_id + "/adresse", "ola@test.no", { navn: "x-y-z" })).status, 404);
});

test("app-adresser (RFC 8252) godtas som redirect_uri, farlige skjemaer avvises", async () => {
  const start = (r) => mf.dispatchFetch(B + "/api/cloud/pair/start", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ kind: "skjold-bilder", name: "Bilder", port: 2283, urls: { remote: "", local: [] }, redirect_uris: r }) });
  assert.equal((await start(["skjoldbilder://auth", "no.kristo.skjold.bilder:/auth", "http://192.168.1.20:2283/api/auth/skjold/callback"])).status, 200);
  for (const farlig of ["javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "vbscript:x"]) assert.equal((await start([farlig])).status, 400, farlig);
});

test("to Skjold Backup hos samme eier: den andre får backup-sted-2 i stedet for å stoppe på det opptatte korte navnet", async () => {
  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", "sjef@skjold.no", { navn: "To steder" })).data;
  const b = { kind: "skjold-backup", name: "Skjold Backup", port: 8090, urls: { remote: "", local: [] }, remote: { name: "backup" } };
  const hjem = await auto(nokkel, { ...b, instance_id: "instans-backup-hjem" });
  assert.equal(hjem.data.remote.hostname, "backup.skjold-lab.com");
  const hytta = await auto(nokkel, { ...b, instance_id: "instans-backup-hytta" });
  assert.equal(hytta.status, 200);
  assert.equal(hytta.data.remote.enabled, true);
  assert.equal(hytta.data.remote.hostname, "backup-sted-2.skjold-lab.com");
});

test("Skjold Kontor kobler seg selv: kontor.skjold-lab.com, tunnelen til motoren på port 9980, og flisen heter Skjold Kontor", async () => {
  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", "sjef@skjold.no", { navn: "Kontor" })).data;
  const k = { kind: "skjold-kontor", name: "Skjold Kontor", version: "26.04.6.2.1", port: 9980, upstream: "127.0.0.1",
    urls: { remote: "", local: ["http://192.168.1.20:9980"] }, redirect_uris: [], remote: { name: "kontor" } };
  const før = kall.length;
  const r = await auto(nokkel, { ...k, instance_id: "instans-kontor-1" });
  assert.equal(r.status, 200);
  assert.equal(r.data.remote.enabled, true);
  assert.equal(r.data.remote.hostname, "kontor.skjold-lab.com");   // samme som Drive gjetter fra drive.skjold-lab.com
  assert.equal(r.data.remote.url, "https://kontor.skjold-lab.com");
  assert.equal(r.data.remote.tunnel_token, "TUNNELTOKEN");
  assert.equal(r.data.oidc, null);   // Kontor har ingen egen innlogging
  assert.ok(kall.slice(før).some((x) => x.m === "PUT" && x.p.endsWith("/configurations")));
  const fliser = (await api(mf, "GET", "/api/hjem/konto/tjenester", "sjef@skjold.no")).data.tjenester;
  const flis = fliser.find((t) => t.id === r.data.server_id);
  assert.equal(flis.navn, "Skjold Kontor"); assert.equal(flis.type, "dokumenter"); assert.equal(flis.url, "https://kontor.skjold-lab.com");
  // Ny container med samme instans (samme /data): samme adresse igjen, og bare én Kontor i Cloud.
  const r2 = await auto(nokkel, { ...k, instance_id: "instans-kontor-1" });
  assert.equal(r2.data.remote.hostname, "kontor.skjold-lab.com");
  const servere = (await api(mf, "GET", "/api/hjem/konto/servere", "sjef@skjold.no")).data.servere;
  assert.equal(servere.filter((x) => x.kind === "skjold-kontor").length, 1);
  // Adressene oppdateres med serverens egen nøkkel, og Cloud-adressen beholdes.
  const put = await mf.dispatchFetch(B + "/api/cloud/servers/" + r2.data.server_id, { method: "PUT",
    headers: { "content-type": "application/json", authorization: "Basic " + btoa(r2.data.server_id + ":" + r2.data.server_secret) },
    body: JSON.stringify({ name: "Skjold Kontor", version: "26.04.6.2.1", port: 9980, urls: { remote: "", local: ["http://192.168.1.21:9980"] }, redirect_uris: [] }) });
  assert.equal(put.status, 200);
  const etter = (await api(mf, "GET", "/api/hjem/konto/servere", "sjef@skjold.no")).data.servere.find((x) => x.id === r2.data.server_id);
  assert.equal(etter.remote.url, "https://kontor.skjold-lab.com");
});

test("en server med mange app-adresser (Skjold Drive: ti) får alle registrert, også de siste", async () => {
  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", "sjef@skjold.no", { navn: "Mange" })).data;
  const apper = ["drive", "kontor", "dokument", "regneark", "presentasjon"].flatMap((a) => [`skjold${a}://auth`, `skjold${a}-desktop://auth`]);
  const uris = ["http://192.168.1.20:8484/api/auth/skjold/callback", "http://drive.lan:8484/api/auth/skjold/callback", ...apper];
  const r = await auto(nokkel, { kind: "skjold-drive", name: "Skjold Drive", port: 8484, instance_id: "instans-mange-1", urls: { remote: "", local: ["http://192.168.1.20:8484"] }, redirect_uris: uris });
  assert.equal(r.status, 200);
  const id = r.data.oidc?.client_id ?? r.data.client_id;
  assert.ok(id, "fikk ingen client_id: " + JSON.stringify(Object.keys(r.data)));
  const qs = (ru) => new URLSearchParams({ response_type: "code", client_id: id, redirect_uri: ru, scope: "openid", state: "s", code_challenge: "x".repeat(43), code_challenge_method: "S256" });
  for (const ru of ["skjoldpresentasjon://auth", "skjoldpresentasjon-desktop://auth"]) {
    const svar = await mf.dispatchFetch(B + "/oauth/authorize?" + qs(ru), { redirect: "manual" });
    const tekst = await svar.text();
    assert.ok(!/ikke registrert/.test(tekst), ru + " ble avvist");
  }
});
