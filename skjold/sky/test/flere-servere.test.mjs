// Skjold Cloud: én kode for flere servere (`servers`), `remote: {enabled: false}` respekteres på /koble, og stien i
// tunneladressen (`remote.path`, f.eks. Skjold Kalender på /kalender/ hos Skjoldlab).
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
      kall.push({ m: req.method, p: u.pathname, body });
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
const cfKall = () => kall.filter((k) => k.p.startsWith("/client/v4/")).length;

const lab = { kind: "skjold-lab", name: "Skjoldlab", version: "5.3.0", port: 3000, instance_id: "labinstans12345678",
  urls: { remote: "https://lab.eksempel.no", local: ["http://192.168.1.20:3000"] } };
const kalender = { kind: "skjold-kalender", name: "Skjold Kalender", version: "5.3.0", port: 3000, instance_id: "kalinstans12345678",
  urls: { remote: "https://lab.eksempel.no/kalender/", local: ["http://192.168.1.20:3000/kalender/"] } };

/** Åpne /koble for koden og send skjemaet. felt: ekstra skjemafelt (fjern, navn …). → {side, svar fra poll} */
async function godkjenn(start, bruker, felt = {}) {
  const s = await send("/koble?kode=" + start.user_code, { metode: "GET", bruker });
  const side = await s.text(), cookie = (s.headers.get("set-cookie") || "").split(";")[0];
  const f = Object.fromEntries([...side.matchAll(/name="(kode|csrf)" value="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  const ja = await send("/koble", { bruker, cookie, headers: { "content-type": "application/x-www-form-urlencoded", origin: B }, kropp: new URLSearchParams({ ...f, svar: "ja", ...felt }).toString() });
  const kvittering = await ja.text();
  await vent(50);
  const r = await send("/api/cloud/pair/poll", { kropp: { device_code: start.device_code } });
  return { side, kvittering, status: r.status, svar: await r.json() };
}

test("remote.enabled=false i pair/start: /koble tilbyr ikke fjerntilgang, og Cloud lager ingen tunnel selv om skjemaet ber om det", async () => {
  const start = await (await send("/api/cloud/pair/start", { kropp: { ...lab, remote: { enabled: false } } })).json();
  const n = cfKall();
  const { side, svar } = await godkjenn(start, "sjef@skjold.no", { fjern: "1", navn: "hytta" });
  assert.doesNotMatch(side, /Slå på fjerntilgang/);
  assert.equal(svar.remote.enabled, false);
  assert.equal(svar.remote.tunnel_token, undefined);
  assert.equal(cfKall(), n, "ingen kall til Cloudflare");
  // Uten feltet er det som før: administratoren får valget.
  const start2 = await (await send("/api/cloud/pair/start", { kropp: { ...lab, instance_id: "labinstans-annen-1" } })).json();
  const s2 = await (await send("/koble?kode=" + start2.user_code, { metode: "GET", bruker: "sjef@skjold.no" })).text();
  assert.match(s2, /Slå på fjerntilgang/);
});

test("én kode for to servere: /koble viser begge, én godkjenning, poll gir id og hemmelighet per server", async () => {
  assert.equal((await send("/api/cloud/pair/start", { kropp: { servers: [] } })).status, 400);
  assert.equal((await send("/api/cloud/pair/start", { kropp: { servers: Array.from({ length: 6 }, () => lab) } })).status, 400);
  assert.equal((await send("/api/cloud/pair/start", { kropp: { servers: [lab, { ...lab }] } })).status, 400, "samme instans to ganger");
  assert.match((await (await send("/api/cloud/pair/start", { kropp: { servers: [lab, { kind: "Ugyldig!" }] } })).json()).error_description, /servers\[1\]/);

  const r = await send("/api/cloud/pair/start", { kropp: { ...lab, servers: [{ ...lab, remote: { enabled: false } }, { ...kalender, remote: { enabled: false, path: "/kalender/" } }] } });
  assert.equal(r.status, 200);
  const start = await r.json();
  assert.deepEqual(start.servers.map((x) => [x.kind, x.instance_id]), [["skjold-lab", lab.instance_id], ["skjold-kalender", kalender.instance_id]]);
  assert.equal((await send("/api/cloud/pair/poll", { kropp: { device_code: start.device_code } })).status, 428);

  const { side, kvittering, status, svar } = await godkjenn(start, "kari@test.no");
  assert.match(side, /Koble 2 servere til kontoen din\?/);
  assert.match(side, /Skjoldlab/); assert.match(side, /Skjold Kalender/);
  assert.match(side, /lab\.eksempel\.no\/kalender\//);
  assert.match(kvittering, /2 servere er koblet til/);
  assert.equal(status, 200);
  assert.equal(svar.servers.length, 2);
  const [a, b] = svar.servers;
  assert.deepEqual([a.kind, b.kind], ["skjold-lab", "skjold-kalender"]);
  assert.equal(a.instance_id, lab.instance_id);
  assert.notEqual(a.server_id, b.server_id);
  for (const x of svar.servers) { assert.match(x.server_id, /^srv_/); assert.match(x.server_secret, /^sks_/); assert.equal(x.account.email, "kari@test.no"); assert.equal(x.remote.enabled, false); }
  assert.equal((await send("/api/cloud/pair/poll", { kropp: { device_code: start.device_code } })).status, 400, "svaret gis bare én gang");
  // begge får flis, og hver sin nøkkel virker
  const fliser = (await api(mf, "GET", "/api/hjem/konto/tjenester", "kari@test.no")).data.tjenester;
  assert.deepEqual(fliser.map((t) => t.url).sort(), ["https://lab.eksempel.no", "https://lab.eksempel.no/kalender/"]);
  for (const x of svar.servers) {
    const auth = { authorization: "Basic " + Buffer.from(x.server_id + ":" + x.server_secret).toString("base64") };
    assert.equal((await send("/api/cloud/servers/" + x.server_id, { metode: "PUT", headers: auth, kropp: { name: x.kind === "skjold-lab" ? "Skjoldlab" : "Skjold Kalender", urls: { remote: "", local: [] } } })).status, 200);
  }
});

test("én kode, avvist: ingen av serverne kobles", async () => {
  const start = await (await send("/api/cloud/pair/start", { kropp: { servers: [lab, kalender] } })).json();
  const s = await send("/koble?kode=" + start.user_code, { metode: "GET", bruker: "per@test.no" });
  const side = await s.text(), cookie = (s.headers.get("set-cookie") || "").split(";")[0];
  const f = Object.fromEntries([...side.matchAll(/name="(kode|csrf)" value="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  const nei = await (await send("/koble", { bruker: "per@test.no", cookie, headers: { "content-type": "application/x-www-form-urlencoded", origin: B }, kropp: new URLSearchParams({ ...f, svar: "nei" }).toString() })).text();
  assert.match(nei, /Skjoldlab og Skjold Kalender/);
  assert.equal((await (await send("/api/cloud/pair/poll", { kropp: { device_code: start.device_code } })).json()).error, "access_denied");
  assert.equal((await api(mf, "GET", "/api/hjem/konto/tjenester", "per@test.no")).data.tjenester.length, 0);
});

test("sti i tunneladressen: Kalender får kalender-<navn> med /kalender/, ingress går til roten, og bare serveren som vil ha tunnel får valget", async () => {
  const start = await (await send("/api/cloud/pair/start", { kropp: { servers: [{ ...lab, instance_id: "labsti-1234567890", remote: { enabled: false } },
    { ...kalender, instance_id: "kalsti-1234567890", remote: { path: "/kalender" } }] } })).json();
  const { side, svar } = await godkjenn(start, "sjef@skjold.no", { fjern0: "1", navn0: "hjemme", fjern1: "1", navn1: "hjemme" });
  assert.equal((side.match(/Slå på fjerntilgang/g) || []).length, 1, "bare Kalender tilbys tunnel");
  assert.match(side, /name="fjern1"/); assert.doesNotMatch(side, /name="fjern0"/);
  const [a, b] = svar.servers;
  assert.equal(a.remote.enabled, false);
  assert.equal(b.remote.enabled, true);
  assert.equal(b.remote.hostname, "kalender-hjemme.skjold-lab.com");
  assert.equal(b.remote.url, "https://kalender-hjemme.skjold-lab.com/kalender/");
  assert.equal(b.remote.path, "/kalender/");
  const cfg = kall.filter((k) => k.p.endsWith("/configurations")).at(-1);
  assert.deepEqual(cfg.body.config.ingress[0], { hostname: "kalender-hjemme.skjold-lab.com", service: "http://127.0.0.1:3000" }, "ingress kan ikke skrive om stier");
  const flis = (await api(mf, "GET", "/api/hjem/konto/tjenester", "sjef@skjold.no")).data.tjenester.find((t) => t.id === b.server_id);
  assert.equal(flis.url, "https://kalender-hjemme.skjold-lab.com/kalender/");
  // nytt navn beholder stien
  const auth = { authorization: "Basic " + Buffer.from(b.server_id + ":" + b.server_secret).toString("base64") };
  const bytt = await (await send("/api/cloud/servers/" + b.server_id + "/remote", { metode: "PUT", headers: auth, kropp: { enabled: true, name: "fjellet" } })).json();
  assert.equal(bytt.url, "https://kalender-fjellet.skjold-lab.com/kalender/");
  // ugyldig sti avvises
  for (const path of ["kalender", "/../admin/", "//x/", "/a b/"]) {
    assert.equal((await send("/api/cloud/pair/start", { kropp: { ...kalender, remote: { path } } })).status, 400, path);
  }
});

test("pair/auto med servers: kobler alle med ett kall, respekterer enabled=false, og samme instanser kobles på nytt", async () => {
  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", "sjef@skjold.no", { navn: "Skjoldlab" })).data;
  const auto = async (kropp) => { const r = await mf.dispatchFetch(B + "/api/cloud/pair/auto", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + nokkel }, body: JSON.stringify(kropp) }); return { status: r.status, data: await r.json() }; };
  const kropp = { servers: [{ ...lab, instance_id: "labauto-1234567890", remote: { enabled: false } }, { ...kalender, instance_id: "kalauto-1234567890", remote: { enabled: false, path: "/kalender/" } }] };
  const n = cfKall();
  const r1 = await auto(kropp);
  assert.equal(r1.status, 200);
  assert.deepEqual(r1.data.servers.map((x) => x.kind), ["skjold-lab", "skjold-kalender"]);
  assert.ok(r1.data.servers.every((x) => /^srv_/.test(x.server_id) && /^sks_/.test(x.server_secret) && x.remote.enabled === false));
  assert.equal(cfKall(), n, "ingen tunnel når serverne sier nei");
  const r2 = await auto(kropp);
  const servere = (await api(mf, "GET", "/api/hjem/konto/servere", "sjef@skjold.no")).data.servere;
  for (const x of r2.data.servers) assert.ok(servere.some((s) => s.id === x.server_id));
  for (const x of r1.data.servers) assert.ok(!servere.some((s) => s.id === x.server_id), "den gamle koblingen er erstattet");
  assert.equal((await auto({ servers: [] })).status, 400);
});

test("/koble: eieren velger hvilke servere Skjold Backup kan lese, og bare de gjelder", async () => {
  const bruker = "velger@test.no";
  const mus = (await godkjenn(await (await send("/api/cloud/pair/start", { kropp: { kind: "skjold-musikk", name: "Musikk hjemme", urls: { remote: "", local: [] }, remote: { enabled: false } } })).json(), bruker)).svar;
  const drv = (await godkjenn(await (await send("/api/cloud/pair/start", { kropp: { kind: "skjold-drive", name: "Drive hjemme", urls: { remote: "", local: [] }, remote: { enabled: false } } })).json(), bruker)).svar;
  const start = await (await send("/api/cloud/pair/start", { kropp: { kind: "skjold-backup", name: "Backup", urls: { remote: "", local: [] }, remote: { enabled: false } } })).json();
  const g = await godkjenn(start, bruker, { "tilgang|backup.les": mus.server_id });
  // siden viser serverne med hake, og valget for nye servere uten hake
  assert.match(g.side, /Skjold Backup kan lese status og databasekopier fra de andre serverne dine/);
  assert.match(g.side, new RegExp(`name="tilgang\\|backup\\.les" value="${mus.server_id}" checked`));
  assert.match(g.side, new RegExp(`name="tilgang\\|backup\\.les" value="${drv.server_id}" checked`));
  assert.match(g.side, /name="tilgang\|backup\.les" value="\*" form/);
  const bk = g.svar;
  assert.ok(bk.server_secret);
  const tok = (til) => send("/api/cloud/servers/" + bk.server_id + "/tjenestetoken", { kropp: { til, scope: "backup.les" },
    headers: { authorization: "Basic " + Buffer.from(bk.server_id + ":" + bk.server_secret).toString("base64") } });
  assert.equal((await tok(mus.server_id)).status, 200);
  assert.equal((await tok(drv.server_id)).status, 403, "Drive ble ikke valgt");
});

test("deling følger kalenderen når den flyttes ut av Lab", async () => {
  const eier = "flytt@test.no", delt = "delt@test.no";
  const koble = async () => {
    const start = await (await send("/api/cloud/pair/start", { kropp: { ...kalender, instance_id:"flytt-kalender-001", remote:{enabled:false} } })).json();
    return (await godkjenn(start,eier)).svar.server_id;
  };
  const forrige = await koble();
  assert.equal((await api(mf,"POST","/api/hjem/konto/servere/"+forrige+"/medlemmer",eier,{epost:delt})).status,200);
  const ny = await koble();
  assert.notEqual(ny,forrige);
  const r = await api(mf,"GET","/api/hjem/konto/tjenester",delt);
  assert.ok(JSON.stringify(r.data).includes(ny));
  assert.ok(!JSON.stringify(r.data).includes(forrige));
});
