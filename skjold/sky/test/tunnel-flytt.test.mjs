// Skjold Cloud: når samme server (samme instans) kobles på nytt, flyttes tunnelen over til den nye koblingen.
// Samme tunnel, adresse og DNS, og serveren får tokenet i svaret. Bare hvis flyttingen feiler, lages en ny tunnel.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { lagMiniflare, api, B } from "./hjelp.mjs";

const kall = [];
let tokenFeiler = false;
let mf;
before(() => {
  mf = lagMiniflare({
    bindings: { OWNER_EMAILS: "sjef@skjold.no", CF_API_TOKEN: "cf-test", CF_ACCOUNT_ID: "acct1", MEDIA_TUNNEL_ZONE: "skjold-lab.com" },
    outboundService: async (req) => {
      const u = new URL(req.url), body = req.method === "GET" || req.method === "DELETE" ? null : await req.json();
      kall.push({ m: req.method, p: u.pathname, body });
      const ok = (result) => new Response(JSON.stringify({ success: true, result }), { headers: { "content-type": "application/json" } });
      if (u.pathname === "/client/v4/zones") return ok([{ id: "zone1" }]);
      if (u.pathname.endsWith("/cfd_tunnel") && req.method === "POST") return ok({ id: "tun-" + kall.length });
      if (u.pathname.endsWith("/token")) {
        if (tokenFeiler) return new Response(JSON.stringify({ success: false, errors: [{ message: "nede" }] }), { status: 500, headers: { "content-type": "application/json" } });
        return ok("TOKEN-" + u.pathname.split("/").at(-2));
      }
      if (u.pathname.endsWith("/dns_records") && req.method === "POST") return ok({ id: "dns-" + kall.length });
      return ok({});
    },
  });
});
after(async () => { await mf.dispose(); });

const send = (sti, { metode = "POST", kropp, bruker, cookie, headers = {} } = {}) => mf.dispatchFetch(B + sti, { method: metode, redirect: "manual",
  headers: { ...(bruker ? { "x-skjold-user": bruker } : {}), ...(cookie ? { cookie } : {}), ...(kropp && typeof kropp !== "string" ? { "content-type": "application/json" } : {}), ...headers },
  body: kropp === undefined ? undefined : typeof kropp === "string" ? kropp : JSON.stringify(kropp) });
const auto = async (nokkel, kropp) => (await send("/api/cloud/pair/auto", { headers: { authorization: "Bearer " + nokkel }, kropp })).json();
const musikk = (port = 4747, instans = "musikk-1") => ({ kind: "skjold-musikk", name: "Skjold Musikk", version: "1.0", port, instance_id: instans,
  urls: { remote: "", local: ["http://192.168.1.20:" + port] }, redirect_uris: ["http://192.168.1.20:" + port + "/api/auth/skjold/callback"] });
const tunnelKall = (fra) => kall.slice(fra).filter((k) => k.p.includes("/cfd_tunnel") || k.p.includes("/dns_records"));
const servere = async (bruker, kind) => (await api(mf, "GET", "/api/hjem/konto/servere", bruker)).data.servere.filter((x) => x.kind === kind);

test("automatisk kobling på nytt: samme tunnel, adresse og DNS, og tokenet i svaret", async () => {
  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", "sjef@skjold.no", { navn: "Hjemme" })).data;
  const r1 = await auto(nokkel, musikk());
  assert.equal(r1.remote.enabled, true);
  assert.equal(r1.remote.hostname, "musikk.skjold-lab.com");
  const fra = kall.length;
  const r2 = await auto(nokkel, musikk());
  assert.notEqual(r2.server_id, r1.server_id);
  assert.equal(r2.remote.enabled, true);
  assert.equal(r2.remote.tunnel_id, r1.remote.tunnel_id);
  assert.equal(r2.remote.hostname, r1.remote.hostname);
  assert.equal(r2.remote.url, "https://musikk.skjold-lab.com");
  assert.equal(r2.remote.tunnel_token, "TOKEN-" + r1.remote.tunnel_id);
  // ingen ny tunnel, ingen sletting, ingen ny DNS, og ingress er uendret (samme port)
  const nye = tunnelKall(fra);
  assert.ok(!nye.some((k) => k.m === "POST" || k.m === "DELETE"), JSON.stringify(nye));
  assert.ok(!nye.some((k) => k.p.endsWith("/configurations")));
  assert.ok(nye.some((k) => k.m === "GET" && k.p.endsWith("/cfd_tunnel/" + r1.remote.tunnel_id + "/token")));
  // én server igjen, med adressen
  const sv = await servere("sjef@skjold.no", "skjold-musikk");
  assert.equal(sv.length, 1);
  assert.equal(sv[0].id, r2.server_id);
  // innloggingsappen har callback for adressen, og den gamle er borte
  const apper = (await api(mf, "GET", "/api/hjem/konto/apper", "sjef@skjold.no")).data.klienter;
  const k = apper.find((x) => x.id === r2.oidc.client_id);
  assert.ok(k.redirects.includes("https://musikk.skjold-lab.com/api/auth/skjold/callback"));
  assert.ok(!apper.some((x) => x.id === r1.oidc.client_id));
  // navnet tilhører den nye koblingen: en annen server får ikke det korte navnet, og tunnelen kan fortsatt flyttes igjen
  const r3 = await auto(nokkel, musikk());
  assert.equal(r3.remote.tunnel_id, r1.remote.tunnel_id);
  assert.equal(r3.remote.hostname, "musikk.skjold-lab.com");
});

test("ny port eller upstream: ingress oppdateres på den samme tunnelen", async () => {
  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", "sjef@skjold.no", { navn: "Flytt" })).data;
  const r1 = await auto(nokkel, { ...musikk(4747, "musikk-port"), remote: { name: "port" } });
  assert.equal(r1.remote.hostname, "musikk-port.skjold-lab.com");
  const fra = kall.length;
  const r2 = await auto(nokkel, { ...musikk(5858, "musikk-port"), remote: { name: "port" } });
  assert.equal(r2.remote.tunnel_id, r1.remote.tunnel_id);
  const cfg = tunnelKall(fra).find((k) => k.p.endsWith("/cfd_tunnel/" + r1.remote.tunnel_id + "/configurations"));
  assert.ok(cfg, "ingress oppdatert");
  assert.deepEqual(cfg.body.config.ingress[0], { hostname: "musikk-port.skjold-lab.com", service: "http://127.0.0.1:5858" });
  assert.ok(!tunnelKall(fra).some((k) => k.m === "DELETE"));
});

test("feiler flyttingen, slettes den gamle tunnelen og en ny lages med samme navn", async () => {
  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", "sjef@skjold.no", { navn: "Reserve" })).data;
  const r1 = await auto(nokkel, { ...musikk(4747, "musikk-reserve"), remote: { name: "reserve" } });
  tokenFeiler = true;
  const fra = kall.length;
  let r2;
  try { r2 = await auto(nokkel, { ...musikk(4747, "musikk-reserve"), remote: { name: "reserve" } }); } finally { tokenFeiler = false; }
  // tokenet for den nye tunnelen feilet også, så fjerntilgangen er av – men den gamle tunnelen er ryddet
  assert.ok(tunnelKall(fra).some((k) => k.m === "DELETE" && k.p.endsWith("/cfd_tunnel/" + r1.remote.tunnel_id)));
  assert.equal(r2.remote.enabled, false);
  // og neste kobling lager ny tunnel med samme navn
  const r3 = await auto(nokkel, { ...musikk(4747, "musikk-reserve"), remote: { name: "reserve" } });
  assert.equal(r3.remote.enabled, true);
  assert.equal(r3.remote.hostname, "musikk-reserve.skjold-lab.com");
  assert.notEqual(r3.remote.tunnel_id, r1.remote.tunnel_id);
});

test("kobling med kode på nytt (samme instans): tunnelen flyttes, og navnet foreslås fra før", async () => {
  const kobl = async () => {
    const start = await (await send("/api/cloud/pair/start", { kropp: { ...musikk(4747, "musikk-kode"), name: "Musikk hytta" } })).json();
    const s = await send("/koble?kode=" + start.user_code, { metode: "GET", bruker: "sjef@skjold.no" });
    const side = await s.text(), cookie = (s.headers.get("set-cookie") || "").split(";")[0];
    const f = Object.fromEntries([...side.matchAll(/name="([^"]+)"(?: form="koble")? value="([^"]*)"/g)].map((m) => [m[1], m[2]]));
    await send("/koble", { bruker: "sjef@skjold.no", cookie, headers: { "content-type": "application/x-www-form-urlencoded", origin: B },
      kropp: new URLSearchParams({ kode: f.kode, csrf: f.csrf, svar: "ja", fjern: "1", navn: "hytta" }).toString() });
    return { side, svar: await (await send("/api/cloud/pair/poll", { kropp: { device_code: start.device_code } })).json() };
  };
  const a = await kobl();
  assert.equal(a.svar.remote.hostname, "musikk-hytta.skjold-lab.com");
  const fra = kall.length, antall = (await servere("sjef@skjold.no", "skjold-musikk")).length;
  const b = await kobl();
  assert.match(b.side, /value="hytta"/);
  assert.equal(b.svar.remote.tunnel_id, a.svar.remote.tunnel_id);
  assert.equal(b.svar.remote.tunnel_token, "TOKEN-" + a.svar.remote.tunnel_id);
  assert.ok(!tunnelKall(fra).some((k) => k.m === "POST" || k.m === "DELETE"));
  const etter = await servere("sjef@skjold.no", "skjold-musikk");
  assert.equal(etter.length, antall, "den gamle koblingen er byttet ut");
  assert.ok(etter.some((x) => x.id === b.svar.server_id) && !etter.some((x) => x.id === a.svar.server_id));
});
