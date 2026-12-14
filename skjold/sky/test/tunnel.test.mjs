// Skjold Cloud: automatisk fjerntilgang ved kobling (Cloudflare Tunnel + DNS), bare for administratorer.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { lagMiniflare, api, B } from "./hjelp.mjs";

const kall = [];
let mf;
before(() => {
  mf = lagMiniflare({
    bindings: { OWNER_EMAILS: "sjef@skjold.no", CF_API_TOKEN: "cf-test", CF_ACCOUNT_ID: "acct1", MEDIA_TUNNEL_ZONE: "skjold-lab.com" },
    outboundService: async (req) => {
      const u = new URL(req.url), body = req.method === "GET" || req.method === "DELETE" ? null : await req.json();
      kall.push({ m: req.method, p: u.pathname + u.search, body, auth: req.headers.get("authorization") });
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
const send = (sti, { metode = "POST", kropp, bruker, cookie, headers = {} } = {}) => mf.dispatchFetch(B + sti, { method: metode, redirect: "manual",
  headers: { ...(bruker ? { "x-skjold-user": bruker } : {}), ...(cookie ? { cookie } : {}), ...(kropp && typeof kropp !== "string" ? { "content-type": "application/json" } : {}), ...headers },
  body: kropp === undefined ? undefined : typeof kropp === "string" ? kropp : JSON.stringify(kropp) });
const vent = (ms) => new Promise((r) => setTimeout(r, ms));

async function kobl(bruker, felt = {}, info = { kind: "skjold-media", name: "Media på Hytta", port: 8096 }) {
  const start = await (await send("/api/cloud/pair/start", { kropp: { kind: info.kind, name: info.name, version: "1.0", port: info.port,
    urls: { remote: "", local: ["http://192.168.1.20:" + info.port] }, redirect_uris: ["http://192.168.1.20:" + info.port + "/api/auth/skjold/callback"] } })).json();
  const s = await send("/koble?kode=" + start.user_code, { metode: "GET", bruker });
  const side = await s.text(), cookie = (s.headers.get("set-cookie") || "").split(";")[0];
  const f = Object.fromEntries([...side.matchAll(/name="([^"]+)"(?: form="koble")? value="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  await send("/koble", { bruker, cookie, headers: { "content-type": "application/x-www-form-urlencoded", origin: B }, kropp: new URLSearchParams({ kode: f.kode, csrf: f.csrf, svar: "ja", ...felt }).toString() });
  await vent(50);
  return { side, svar: await (await send("/api/cloud/pair/poll", { kropp: { device_code: start.device_code } })).json() };
}

test("administrator: tunnel, DNS og adresse lages ved kobling; navn byttes og alt ryddes ved fjerning", async () => {
  const { side, svar } = await kobl("sjef@skjold.no", { fjern: "1", navn: "hytta" });
  assert.match(side, /Slå på fjerntilgang/); assert.match(side, /value="media"/);   // eieren får det korte navnet som forslag
  assert.equal(svar.remote.enabled, true);
  assert.equal(svar.remote.hostname, "media-hytta.skjold-lab.com");
  assert.equal(svar.remote.tunnel_token, "TUNNELTOKEN");
  const cfg = kall.find((k) => k.p.endsWith("/configurations"));
  assert.deepEqual(cfg.body.config.ingress[0], { hostname: "media-hytta.skjold-lab.com", service: "http://127.0.0.1:8096" });
  const dns = kall.find((k) => k.p.endsWith("/dns_records") && k.m === "POST");
  assert.equal(dns.body.content.endsWith(".cfargotunnel.com"), true); assert.equal(dns.body.proxied, true);
  assert.equal(kall[0].auth, "Bearer cf-test");
  // innloggingsappen har tunneladressen, flisen bruker den
  const apper = (await api(mf, "GET", "/api/hjem/konto/apper", "sjef@skjold.no")).data;
  assert.ok(apper.klienter[0].redirects.includes("https://media-hytta.skjold-lab.com/api/auth/skjold/callback"));
  assert.equal((await api(mf, "GET", "/api/hjem/konto/tjenester", "sjef@skjold.no")).data.tjenester[0].url, "https://media-hytta.skjold-lab.com");
  // navnet er opptatt for andre
  const auth = { authorization: "Basic " + Buffer.from(svar.server_id + ":" + svar.server_secret).toString("base64") };
  const r2 = await (await send("/api/cloud/servers/" + svar.server_id + "/remote", { metode: "PUT", headers: auth, kropp: { enabled: true, name: "admin" } })).json();
  assert.equal(r2.error, "remote_failed");
  const bytt = await (await send("/api/cloud/servers/" + svar.server_id + "/remote", { metode: "PUT", headers: auth, kropp: { enabled: true, name: "fjellet" } })).json();
  assert.equal(bytt.hostname, "media-fjellet.skjold-lab.com");
  // samme tunnel (samme token), ny vert: ny DNS-post, den gamle slettes, ingen tunnel slettes
  assert.equal(bytt.tunnel_token, "TUNNELTOKEN");
  assert.ok(kall.some((k) => k.m === "DELETE" && k.p.includes("/dns_records/")), "gammel DNS-post slettes");
  assert.ok(!kall.some((k) => k.m === "DELETE" && k.p.includes("/cfd_tunnel/")), "tunnelen beholdes");
  // eieren kan ta det korte navnet (media.skjold-lab.com)
  const kort = await (await send("/api/cloud/servers/" + svar.server_id + "/remote", { metode: "PUT", headers: auth, kropp: { enabled: true, name: "media" } })).json();
  assert.equal(kort.hostname, "media.skjold-lab.com");
  // fjern serveren: tunnel og DNS ryddes
  const før = kall.length;
  assert.equal((await send("/api/cloud/servers/" + svar.server_id, { metode: "DELETE", headers: auth })).status, 200);
  const etter = kall.slice(før);
  assert.ok(etter.some((k) => k.m === "DELETE" && k.p.includes("/dns_records/")));
  assert.ok(etter.some((k) => k.m === "DELETE" && k.p.includes("/cfd_tunnel/")));
});

test("vanlig bruker: ingen fjerntilgang", async () => {
  const n = kall.length;
  const { side, svar } = await kobl("per@test.no", { fjern: "1", navn: "per" });
  assert.doesNotMatch(side, /Slå på fjerntilgang/);
  assert.equal(svar.remote.enabled, false);
  assert.equal(kall.length, n, "ingen kall til Cloudflare");
  const auth = { authorization: "Basic " + Buffer.from(svar.server_id + ":" + svar.server_secret).toString("base64") };
  assert.equal((await send("/api/cloud/servers/" + svar.server_id + "/remote", { metode: "PUT", headers: auth, kropp: { enabled: true } })).status, 403);
});

test("Skjold Skriv får sin egen adresse: skriv-<navn>, og samme navn kan brukes av Media", async () => {
  const { side, svar } = await kobl("sjef@skjold.no", { fjern: "1", navn: "hytta" }, { kind: "skjold-skriv", name: "Skriv på Hytta", port: 8080 });
  assert.match(side, /const p="skriv"/);   // adressen vises mens man skriver
  assert.equal(svar.remote.enabled, true);
  assert.equal(svar.remote.hostname, "skriv-hytta.skjold-lab.com");
  assert.equal(svar.remote.url, "https://skriv-hytta.skjold-lab.com");
  const cfg = kall.filter((k) => k.p.endsWith("/configurations")).at(-1);
  assert.deepEqual(cfg.body.config.ingress[0], { hostname: "skriv-hytta.skjold-lab.com", service: "http://127.0.0.1:8080" });
  const tunnel = kall.filter((k) => k.p.endsWith("/cfd_tunnel") && k.m === "POST").at(-1);
  assert.equal(tunnel.body.name, "skjold-skriv-" + svar.server_id);
});

test("tjenester uten Skjold-prefiks får ikke tilbud om fjerntilgang", async () => {
  const { side, svar } = await kobl("sjef@skjold.no", {}, { kind: "annen-tjeneste", name: "Noe annet", port: 9000 });
  assert.doesNotMatch(side, /Slå på fjerntilgang/);
  assert.equal(svar.remote.enabled, false);
});

test("Skjold Torden og Skjold Huske får egne adresser (torden-, huske-) og produktnavn", async () => {
  const t = await kobl("sjef@skjold.no", { fjern: "1", navn: "hytta" }, { kind: "skjold-torden", name: "Skjold Torden", port: 8585 });
  assert.match(t.side, /const p="torden"/);
  assert.equal(t.svar.remote.hostname, "torden-hytta.skjold-lab.com");
  const h = await kobl("sjef@skjold.no", { fjern: "1", navn: "hytta" }, { kind: "skjold-huske", name: "Skjold Huske", port: 8383 });
  assert.equal(h.svar.remote.hostname, "huske-hytta.skjold-lab.com");
  const fliser = (await api(mf, "GET", "/api/hjem/konto/tjenester", "sjef@skjold.no")).data.tjenester;
  const torden = fliser.find((x) => x.kind === "skjold-torden"), huske = fliser.find((x) => x.kind === "skjold-huske");
  assert.equal(torden.type, "vær"); assert.match(torden.notat, /^Skjold Torden/); assert.equal(torden.url, "https://torden-hytta.skjold-lab.com");
  assert.equal(huske.type, "påminnelser"); assert.match(huske.notat, /^Skjold Huske/);
});

test("en ny Skjold-tjeneste Cloud ikke kjenner ennå, får prefiks fra navnet (ikke «media») og produktnavn", async () => {
  const { side, svar } = await kobl("sjef@skjold.no", { fjern: "1", navn: "hytta" }, { kind: "skjold-solur", name: "Skjold", port: 9100 });
  assert.match(side, /Slå på fjerntilgang/);
  assert.equal(svar.remote.hostname, "solur-hytta.skjold-lab.com");
  const flis = (await api(mf, "GET", "/api/hjem/konto/tjenester", "sjef@skjold.no")).data.tjenester.find((x) => x.kind === "skjold-solur");
  assert.equal(flis.navn, "Skjold Solur");
  // reserverte ord blir ikke prefiks
  const r = await kobl("sjef@skjold.no", { fjern: "1", navn: "hytta" }, { kind: "skjold-admin", name: "Noe", port: 9101 });
  assert.doesNotMatch(r.side, /Slå på fjerntilgang/);
  assert.equal(r.svar.remote.enabled, false);
});

test("server koblet uten adresse får tunnelen ved neste hjerteslag når den ber om den", async () => {
  const { svar } = await kobl("sjef@skjold.no", {}, { kind: "skjold-torden", name: "Skjold Torden", port: 8585 });
  assert.equal(svar.remote.enabled, false);
  const auth = { authorization: "Basic " + Buffer.from(svar.server_id + ":" + svar.server_secret).toString("base64") };
  const slag = (ekstra = {}) => send("/api/cloud/servers/" + svar.server_id, { metode: "PUT", headers: auth, kropp: { name: "Skjold Torden", version: "1.1", port: 8585,
    urls: { remote: "", local: ["http://192.168.1.20:8585"] }, redirect_uris: ["http://192.168.1.20:8585/api/auth/skjold/callback"], ...ekstra } });
  // uten `remote` i hjerteslaget: ingen tunnel (eldre servere vet ikke om den)
  let n = kall.length;
  const r0 = await (await slag()).json();
  assert.equal(r0.ok, true); assert.equal(r0.remote, undefined); assert.equal(kall.length, n);
  // med `remote`: tunnelen lages, eieren får det korte navnet, og svaret har tokenet
  const r1 = await (await slag({ remote: { name: "torden" } })).json();
  assert.equal(r1.ok, true);
  assert.equal(r1.remote.enabled, true);
  assert.equal(r1.remote.hostname, "torden.skjold-lab.com");
  assert.equal(r1.remote.tunnel_token, "TUNNELTOKEN");
  const cfg = kall.filter((k) => k.p.endsWith("/configurations")).at(-1);
  assert.deepEqual(cfg.body.config.ingress[0], { hostname: "torden.skjold-lab.com", service: "http://127.0.0.1:8585" });
  const flis = (await api(mf, "GET", "/api/hjem/konto/tjenester", "sjef@skjold.no")).data.tjenester.find((x) => x.id === svar.server_id);
  assert.equal(flis.url, "https://torden.skjold-lab.com");
  const apper = (await api(mf, "GET", "/api/hjem/konto/apper", "sjef@skjold.no")).data;
  assert.ok(apper.klienter.some((k) => k.redirects.includes("https://torden.skjold-lab.com/api/auth/skjold/callback")));
  // neste hjerteslag: tunnelen finnes, ingen ny
  n = kall.length;
  const r2 = await (await slag({ remote: { name: "torden" } })).json();
  assert.equal(r2.remote, undefined); assert.equal(kall.filter((k) => k.p.endsWith("/cfd_tunnel")).length, kall.slice(0, n).filter((k) => k.p.endsWith("/cfd_tunnel")).length);
});

test("hjerteslag fra en vanlig brukers server lager ingen tunnel", async () => {
  const { svar } = await kobl("per@test.no", {}, { kind: "skjold-torden", name: "Torden hos Per", port: 8585 });
  const auth = { authorization: "Basic " + Buffer.from(svar.server_id + ":" + svar.server_secret).toString("base64") };
  const n = kall.length;
  const r = await (await send("/api/cloud/servers/" + svar.server_id, { metode: "PUT", headers: auth, kropp: { name: "Torden hos Per", port: 8585, remote: { name: "per" },
    urls: { remote: "", local: ["http://192.168.1.21:8585"] } } })).json();
  assert.equal(r.ok, true); assert.equal(r.remote, undefined); assert.equal(kall.length, n);
});
