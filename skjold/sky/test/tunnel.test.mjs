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

async function kobl(bruker, felt = {}) {
  const start = await (await send("/api/cloud/pair/start", { kropp: { kind: "skjold-media", name: "Media på Hytta", version: "1.0", port: 8096,
    urls: { remote: "", local: ["http://192.168.1.20:8096"] }, redirect_uris: ["http://192.168.1.20:8096/api/auth/skjold/callback"] } })).json();
  const s = await send("/koble?kode=" + start.user_code, { metode: "GET", bruker });
  const side = await s.text(), cookie = (s.headers.get("set-cookie") || "").split(";")[0];
  const f = Object.fromEntries([...side.matchAll(/name="([^"]+)"(?: form="koble")? value="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  await send("/koble", { bruker, cookie, headers: { "content-type": "application/x-www-form-urlencoded", origin: B }, kropp: new URLSearchParams({ kode: f.kode, csrf: f.csrf, svar: "ja", ...felt }).toString() });
  await vent(50);
  return { side, svar: await (await send("/api/cloud/pair/poll", { kropp: { device_code: start.device_code } })).json() };
}

test("administrator: tunnel, DNS og adresse lages ved kobling; navn byttes og alt ryddes ved fjerning", async () => {
  const { side, svar } = await kobl("sjef@skjold.no", { fjern: "1", navn: "hytta" });
  assert.match(side, /Slå på fjerntilgang/); assert.match(side, /value="media-pa-hytta"|value="pa-hytta"|value="media-p/);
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
  assert.ok(kall.some((k) => k.m === "DELETE" && k.p.includes("/cfd_tunnel/")), "gammel tunnel slettes");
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
