// Google-klienten i Valhalla: eieren legger inn Client ID og Client Secret, hemmeligheten lekker aldri, Cloudflare-variablene vinner.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { lagMiniflare, api, B } from "./hjelp.mjs";

const ID = "123456789-abc.apps.googleusercontent.com", HEMMELIG = "GOCSPX-valhalla-hemmelig";
const kallTilGoogle = [];
const googleFalsk = async (req) => {
  const u = new URL(req.url), kropp = new URLSearchParams(await req.text());
  kallTilGoogle.push(kropp);
  const svar = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json" } });
  if (u.origin + u.pathname !== "https://oauth2.googleapis.com/token") return svar({ error: "ukjent" }, 404);
  if (kropp.get("client_id") !== ID || kropp.get("client_secret") !== HEMMELIG) return svar({ error: "invalid_client" }, 401);
  return svar({ access_token: "at-1", expires_in: 3599, refresh_token: "rt-1", scope: "openid https://www.googleapis.com/auth/calendar.events",
    id_token: "x." + Buffer.from(JSON.stringify({ sub: "g-sub-9", email: "ola@gmail.com" })).toString("base64url") + ".x" });
};
let mf, cf;
const EIER = "sjef@skjold.no", ADMIN = "admin@skjold.no";
before(async () => {
  mf = lagMiniflare({ bindings: { OWNER_EMAILS: EIER, SESSION_SECRET: "test-okt-hemmelighet" }, outboundService: googleFalsk });
  cf = lagMiniflare({ bindings: { OWNER_EMAILS: EIER, GOOGLE_CLIENT_ID: "cf-klient.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "cf-hemmelig" } });
  await api(mf, "GET", "/api/hjem/meg", ADMIN);
  assert.equal((await api(mf, "POST", "/api/valhalla/kontoer/" + encodeURIComponent(ADMIN), EIER, { admin: true })).status, 200);
});
after(async () => { await mf.dispose(); await cf.dispose(); });

const helse = async (m) => (await api(m, "GET", "/api/valhalla/helse", EIER)).data.google;
const lab = { kind: "skjold-lab", name: "Skjoldlab", version: "5.0.0", port: 3000, urls: { remote: "https://lab.eksempel.no", local: [] }, redirect_uris: [] };

/** Mellomsiden /google/fortsett → lenken «Fortsett til Google» (og sidens tekst). */
async function tilGoogle(m, url) {
  const side = await (await m.dispatchFetch(url)).text();
  const href = /id="videre" href="([^"]+)"/.exec(side);
  return { side, url: href ? href[1].replace(/&amp;/g, "&") : "" };
}

test("ikke-eier og vanlige brukere avvises, ugyldige verdier avvises", async () => {
  assert.equal((await api(mf, "PUT", "/api/valhalla/google-klient", ADMIN, { id: ID, secret: HEMMELIG })).status, 403, "administrator er ikke tjenesteeier");
  assert.equal((await api(mf, "DELETE", "/api/valhalla/google-klient", ADMIN)).status, 403);
  assert.equal((await api(mf, "PUT", "/api/valhalla/google-klient", "vanlig@test.no", { id: ID, secret: HEMMELIG })).status, 403);
  assert.equal((await api(mf, "PUT", "/api/valhalla/google-klient", EIER, { id: "feil.example.com", secret: HEMMELIG })).status, 400);
  assert.equal((await api(mf, "PUT", "/api/valhalla/google-klient", EIER, { id: ID, secret: "" })).status, 400);
  assert.equal((await api(mf, "PUT", "/api/valhalla/google-klient", EIER, { id: ID, secret: "x".repeat(201) })).status, 400);
  assert.equal((await api(mf, "PUT", "/api/valhalla/google-klient", EIER, { id: "a".repeat(300) + ".apps.googleusercontent.com", secret: HEMMELIG })).status, 400);
  const g = await helse(mf);
  assert.equal(g.klar, false); assert.equal(g.kilde, null); assert.equal(g.secret, false);
});

test("eieren lagrer klienten: helse viser id men aldri hemmeligheten, og loggen har ikke verdiene", async () => {
  const r = await api(mf, "PUT", "/api/valhalla/google-klient", EIER, { id: ID, secret: HEMMELIG });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.ok(!JSON.stringify(r.data).includes(HEMMELIG));
  const h = await api(mf, "GET", "/api/valhalla/helse", EIER);
  assert.deepEqual({ klar: h.data.google.klar, kilde: h.data.google.kilde, id: h.data.google.id, secret: h.data.google.secret }, { klar: true, kilde: "valhalla", id: ID, secret: true });
  assert.ok(!JSON.stringify(h.data).includes(HEMMELIG), "hemmeligheten står ikke i helse");
  const l = await api(mf, "GET", "/api/valhalla/logg?type=admin_google_klient", EIER);
  assert.equal(l.data.hendelser[0].tekst, "lagret");
  assert.ok(!JSON.stringify(l.data).includes(HEMMELIG) && !JSON.stringify(l.data).includes(ID));
});

test("megleren virker med klienten fra Valhalla, og fjerning slår den av", async () => {
  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", "ola@test.no", { navn: "Lab" })).data;
  const p = await (await mf.dispatchFetch(B + "/api/cloud/pair/auto", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + nokkel }, body: JSON.stringify({ ...lab, instance_id: "lab-1" }) })).json();
  const auth = "Basic " + Buffer.from(p.server_id + ":" + p.server_secret).toString("base64");
  const kall = async (hva, kropp) => {
    const r = await mf.dispatchFetch(B + `/api/cloud/servers/${p.server_id}/google/${hva}`, { method: "POST", headers: { "content-type": "application/json", authorization: auth }, body: JSON.stringify(kropp) });
    return { status: r.status, data: await r.json() };
  };
  const s = await kall("start", { return_url: "https://lab.eksempel.no/cb", scopes: ["openid", "https://www.googleapis.com/auth/calendar.events"], mellomside: true });
  assert.equal(s.status, 200, JSON.stringify(s.data));
  const g = new URL((await tilGoogle(mf, s.data.url)).url);
  assert.equal(g.searchParams.get("client_id"), ID);
  assert.ok(!g.toString().includes(HEMMELIG));
  const cb = await mf.dispatchFetch(B + `/google/callback?state=${g.searchParams.get("state")}&code=k`, { redirect: "manual" });
  const kode = new URL(cb.headers.get("location")).searchParams.get("google_code");
  assert.ok(kode, cb.headers.get("location"));
  assert.equal(kallTilGoogle.at(-1).get("client_secret"), HEMMELIG, "den dekrypterte hemmeligheten sendes til Google");
  const c = await kall("claim", { code: kode });
  const t = await kall("token", { refresh_handle: c.data.refresh_handle });
  assert.equal(t.status, 200); assert.equal(t.data.access_token, "at-1");

  assert.equal((await api(mf, "DELETE", "/api/valhalla/google-klient", EIER)).status, 200);
  const h = await helse(mf);
  assert.equal(h.klar, false); assert.equal(h.id, ""); assert.equal(h.secret, false);
  const s2 = await kall("start", { return_url: "https://lab.eksempel.no/cb", scopes: ["https://www.googleapis.com/auth/calendar.events"] });
  assert.equal(s2.status, 503);
  assert.match(s2.data.error_description, /Administrasjon/);
});

test("Cloudflare-variablene vinner, og skjemaet er låst", async () => {
  const g = await helse(cf);
  assert.equal(g.klar, true); assert.equal(g.kilde, "cloudflare"); assert.equal(g.id, "cf-klient.apps.googleusercontent.com");
  const h = await api(cf, "GET", "/api/valhalla/helse", EIER);
  assert.ok(!JSON.stringify(h.data).includes("cf-hemmelig"));
  assert.equal((await api(cf, "PUT", "/api/valhalla/google-klient", EIER, { id: ID, secret: HEMMELIG })).status, 409);
  assert.equal((await api(cf, "DELETE", "/api/valhalla/google-klient", EIER)).status, 409);
});
