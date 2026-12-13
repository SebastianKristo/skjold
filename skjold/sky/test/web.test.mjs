// Web-sidene: Skjold Cloud-dashbordet på roten (/), fjernstyringen av høyttalerne på /lyd/ og omdirigeringene fra
// de gamle adressene. ASSETS er en falsk binding med de samme «pene» adressene som Cloudflare (konto.html → /konto).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { lagMiniflare, api, B } from "./hjelp.mjs";

const FILER = {
  "/": ["ENHETS-APPEN", "text/html"],
  "/konto": ["SKJOLD-CLOUD", "text/html"],
  "/manifest.webmanifest": ['{"start_url":"./"}', "application/manifest+json"],
  "/icons/icon.svg": ["<svg/>", "image/svg+xml"],
};
let mf;
before(() => {
  mf = lagMiniflare({
    serviceBindings: {
      ASSETS: async (req) => {
        const p = new URL(req.url).pathname;
        if (p === "/konto.html") return new Response(null, { status: 307, headers: { location: "/konto" } });
        if (p === "/index.html") return new Response(null, { status: 307, headers: { location: "/" } });
        const f = FILER[p];
        return f ? new Response(f[0], { headers: { "content-type": f[1] } }) : new Response("ikke funnet", { status: 404 });
      },
    },
  });
});
after(async () => { await mf.dispose(); });

const hent = (sti) => mf.dispatchFetch(B + sti, { redirect: "manual", headers: { "x-skjold-user": "per@test.no" } });
const tekst = async (sti) => { const r = await hent(sti); return { status: r.status, body: await r.text(), r }; };
const sted = async (sti) => { const r = await hent(sti); await r.arrayBuffer(); return [r.status, r.headers.get("location")]; };

test("roten er Skjold Cloud-dashbordet (kontosiden), ikke enhets-appen", async () => {
  const { status, body, r } = await tekst("/");
  assert.equal(status, 200);
  assert.equal(body, "SKJOLD-CLOUD");
  assert.equal(r.headers.get("cache-control"), "no-cache");
  assert.deepEqual(await sted("/cloud"), [302, "/"]);
  assert.deepEqual(await sted("/cloud/"), [302, "/"]);
});

test("fjernstyringen ligger på /lyd/, med filene fra roten av dist", async () => {
  assert.deepEqual(await sted("/lyd"), [301, "/lyd/"]);
  assert.equal((await tekst("/lyd/")).body, "ENHETS-APPEN");
  assert.equal((await tekst("/lyd/index.html")).body, "ENHETS-APPEN");
  assert.equal((await tekst("/lyd/manifest.webmanifest")).body, '{"start_url":"./"}');
  assert.equal((await tekst("/lyd/icons/icon.svg")).body, "<svg/>");
  assert.equal((await tekst("/lyd/en/side")).body, "ENHETS-APPEN");   // ukjent side under /lyd/
  assert.equal((await tekst("/lyd/assets/borte.js")).status, 404);     // ukjent fil: 404, ikke HTML
});

test("gamle lenker til enhets-appen på roten sendes til /lyd/", async () => {
  assert.deepEqual(await sted("/?snarvei=radio"), [302, "/lyd/?snarvei=radio"]);
  assert.deepEqual(await sted("/?host=192.168.1.20"), [302, "/lyd/?host=192.168.1.20"]);
  assert.deepEqual(await sted("/?kiosk=1"), [302, "/lyd/?kiosk=1"]);
  assert.deepEqual(await sted("/index.html"), [301, "/lyd/"]);
  assert.deepEqual(await sted("/app/"), [301, "/lyd/"]);
  assert.equal((await tekst("/?side=sikkerhet")).body, "SKJOLD-CLOUD");   // kontosidens egne valg blir på roten
});

test("ukjente sider går til dashbordet; API-et svarer fortsatt JSON", async () => {
  assert.deepEqual(await sted("/finnes/ikke"), [302, "/"]);
  assert.equal((await tekst("/borte.png")).status, 404);
  const r = await api(mf, "GET", "/api/status");
  assert.equal(r.status, 404);
  assert.equal(r.data.feil, "finnes ikke");
});

test("Skjold Cloud: koblede servere har kind på flisen, og kind beholdes når lista lagres", async () => {
  const r = await api(mf, "PUT", "/api/hjem/konto/tjenester", "per@test.no", { tjenester: [
    { navn: "Skjold", url: "https://media.eksempel.no", type: "medier", kind: "skjold-media", server: true },
    { navn: "Proxmox", url: "https://192.168.1.2:8006", type: "homelab", kind: "<script>" }] });
  assert.equal(r.status, 200);
  assert.equal(r.data.tjenester[0].kind, "skjold-media");
  assert.equal(r.data.tjenester[1].kind, undefined);
});
