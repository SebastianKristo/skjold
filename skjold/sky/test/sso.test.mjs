// Én innlogging for alt: stille innlogging (prompt=none), samtykke av seg selv for koblede tjenester, sid i id_token,
// felles utlogging (front- og back-channel, /oauth/logout) og «Mine tjenester».
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lagMiniflare, api, B } from "./hjelp.mjs";

const b64u = (b) => Buffer.from(b).toString("base64url");
const VERIFIER = "en-lang-og-tilfeldig-pkce-verifier-for-sso-testen-1234567890";
const CHALLENGE = b64u(createHash("sha256").update(VERIFIER).digest());
const REDIR = "https://media.eksempel.no/api/auth/skjold/callback";
const OLA = "ola@test.no", KARI = "kari@test.no", PER = "per@test.no";

const utlogginger = [];   // back-channel-kallene Cloud sender
let mf, srv;
before(async () => {
  mf = lagMiniflare({
    outboundService: async (req) => {
      const u = new URL(req.url);
      if (u.pathname === "/api/auth/skjold/backchannel") { utlogginger.push(new URLSearchParams(await req.text()).get("logout_token")); return new Response("", { status: 200 }); }
      return new Response("ikke her", { status: 404 });
    },
  });
  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", OLA, { navn: "Test" })).data;
  const r = await mf.dispatchFetch(B + "/api/cloud/pair/auto", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + nokkel },
    body: JSON.stringify({ kind: "skjold-media", name: "Media hjemme", version: "1.0", urls: { remote: "https://media.eksempel.no", local: ["http://192.168.1.20:7979"] },
      redirect_uris: [REDIR], remote: { enabled: false },
      oidc: { backchannel_logout_uri: "https://media.eksempel.no/api/auth/skjold/backchannel", frontchannel_logout_uri: "https://media.eksempel.no/api/auth/skjold/frontchannel",
        initiate_login_uri: "https://media.eksempel.no/api/auth/skjold/start" } }) });
  assert.equal(r.status, 200);
  srv = await r.json();
  assert.equal((await api(mf, "POST", `/api/hjem/konto/servere/${srv.server_id}/medlemmer`, OLA, { epost: KARI })).status, 200);
});
after(async () => { await mf.dispose(); });

async function hent(sti, { bruker, metode = "GET", kropp, cookie = "", headers = {} } = {}) {
  const h = { ...(bruker ? { "x-skjold-user": bruker } : {}), ...(cookie ? { cookie } : {}), ...headers };
  return mf.dispatchFetch(B + sti, { method: metode, headers: h, body: kropp, redirect: "manual" });
}
const qs = (ekstra = {}) => new URLSearchParams({ response_type: "code", client_id: srv.oidc.client_id, redirect_uri: REDIR, scope: "openid profile email",
  state: "s1", nonce: "n1", code_challenge: CHALLENGE, code_challenge_method: "S256", ...ekstra });
const tilbake = (r) => new URL(r.headers.get("location"));
const tok = async (kode) => (await hent("/oauth/token", { metode: "POST", headers: { "content-type": "application/x-www-form-urlencoded",
  authorization: "Basic " + Buffer.from(srv.oidc.client_id + ":" + srv.oidc.client_secret).toString("base64") },
  kropp: new URLSearchParams({ grant_type: "authorization_code", code: kode, redirect_uri: REDIR, code_verifier: VERIFIER }).toString() })).json();
const del = (t) => t.split(".").slice(0, 2).map((x) => JSON.parse(Buffer.from(x, "base64url").toString()));

test("discovery: utlogging (front- og back-channel) og prompt=none", async () => {
  const d = await (await hent("/.well-known/openid-configuration")).json();
  assert.equal(d.end_session_endpoint, B + "/oauth/logout");
  assert.equal(d.backchannel_logout_supported, true); assert.equal(d.frontchannel_logout_supported, true);
  assert.ok(d.prompt_values_supported.includes("none")); assert.ok(d.claims_supported.includes("sid"));
});

test("prompt=none uten innlogging gir login_required, aldri en side", async () => {
  const r = await hent("/oauth/authorize?" + qs({ prompt: "none" }));
  assert.equal(r.status, 302);
  const u = tilbake(r);
  assert.equal(u.searchParams.get("error"), "login_required"); assert.equal(u.searchParams.get("state"), "s1");
  // uten prompt=none: innloggingssiden som før
  assert.equal((await hent("/oauth/authorize?" + qs())).status, 401);
});

let kariCookie = "", kariIdToken = "";
test("medlem av tjenesten: rett gjennom med prompt=none (samtykke av seg selv), sid i id_token", async () => {
  const r = await hent("/oauth/authorize?" + qs({ prompt: "none" }), { bruker: KARI });
  assert.equal(r.status, 302, await r.text());
  kariCookie = (r.headers.get("set-cookie") || "").split(";")[0];
  const u = tilbake(r);
  assert.equal(u.origin + u.pathname, REDIR);
  assert.ok(u.searchParams.get("code")); assert.equal(u.searchParams.get("error"), null);
  const t = await tok(u.searchParams.get("code"));
  const [, c] = del(t.id_token);
  assert.equal(c.email, KARI); assert.match(c.sid, /^[A-Za-z0-9]{10,}$/);
  kariIdToken = t.id_token;
  // Samme økt og app gir samme sid
  const r2 = await hent("/oauth/authorize?" + qs({ prompt: "none" }), { bruker: KARI, cookie: kariCookie });
  const [, c2] = del((await tok(tilbake(r2).searchParams.get("code"))).id_token);
  assert.equal(c2.sid, c.sid);
  // Aktivitetsloggen viser samtykket som ble gitt av seg selv
  const akt = await api(mf, "GET", "/api/hjem/konto/aktivitet", KARI);
  assert.ok(akt.data.some((h) => h.type === "oidc_samtykke_auto"));
});

test("ikke medlem: consent_required med prompt=none; fjernet tilgang gis ikke av seg selv igjen", async () => {
  const r = await hent("/oauth/authorize?" + qs({ prompt: "none" }), { bruker: PER });
  assert.equal(tilbake(r).searchParams.get("error"), "consent_required");
  // Kari fjerner tilgangen selv: da gis den ikke av seg selv igjen
  const k2 = await hent("/oauth/authorize?" + qs({ prompt: "none" }), { bruker: "liv@test.no" });
  assert.equal(tilbake(k2).searchParams.get("error"), "consent_required");
  assert.equal((await api(mf, "POST", `/api/hjem/konto/servere/${srv.server_id}/medlemmer`, OLA, { epost: "liv@test.no" })).status, 200);
  assert.equal((await api(mf, "DELETE", "/api/hjem/konto/apper/samtykke/" + srv.oidc.client_id, "liv@test.no")).status, 200);
  const k3 = await hent("/oauth/authorize?" + qs({ prompt: "none" }), { bruker: "liv@test.no" });
  assert.equal(tilbake(k3).searchParams.get("error"), "consent_required");
});

test("Mine tjenester: én-klikks åpning via initiate_login_uri", async () => {
  const r = await api(mf, "GET", "/api/hjem/konto/mine-tjenester", KARI);
  assert.equal(r.status, 200);
  const t = r.data.tjenester.find((x) => x.id === srv.server_id);
  assert.equal(t.produkt, "Skjold Media"); assert.equal(t.rolle, "member"); assert.equal(t.sso, true); assert.equal(t.stille, true); assert.equal(t.utlogging, true);
  const u = new URL(t.apne);
  assert.equal(u.origin + u.pathname, "https://media.eksempel.no/api/auth/skjold/start");
  assert.equal(u.searchParams.get("iss"), B); assert.equal(u.searchParams.get("target_link_uri"), "https://media.eksempel.no");
  assert.equal(r.data.utlogging, B + "/oauth/logout");
  assert.doesNotMatch(JSON.stringify(r.data), /hemmelighet|sks_|skh_/);
  // Per er ikke med på noe
  assert.deepEqual((await api(mf, "GET", "/api/hjem/konto/mine-tjenester", PER)).data.tjenester, []);
});

test("hjerteslaget kan endre utloggingsadressene; ugyldige avvises", async () => {
  const kall = (kropp) => mf.dispatchFetch(B + "/api/cloud/servers/" + srv.server_id, { method: "PUT",
    headers: { "content-type": "application/json", authorization: "Basic " + Buffer.from(srv.server_id + ":" + srv.server_secret).toString("base64") }, body: JSON.stringify(kropp) });
  const feil = await kall({ name: "Media hjemme", urls: { remote: "https://media.eksempel.no", local: [] }, oidc: { backchannel_logout_uri: "javascript:alert(1)" } });
  assert.equal(feil.status, 400);
  const ok = await kall({ name: "Media hjemme", version: "1.1", urls: { remote: "https://media.eksempel.no", local: [] }, oidc: { post_logout_redirect_uris: ["https://media.eksempel.no/logget-ut"] } });
  assert.equal(ok.status, 200);
});

test("/oauth/logout: med id_token_hint logges økten ut, tjenestene får back- og front-channel", async () => {
  utlogginger.length = 0;
  // ukjent retur-adresse avvises
  const ond = await hent("/oauth/logout?" + new URLSearchParams({ id_token_hint: kariIdToken, post_logout_redirect_uri: "https://ond.no/" }), { bruker: KARI, cookie: kariCookie });
  assert.equal(ond.status, 400);
  const r = await hent("/oauth/logout?" + new URLSearchParams({ id_token_hint: kariIdToken, post_logout_redirect_uri: "https://media.eksempel.no/logget-ut", state: "x9" }), { bruker: KARI, cookie: kariCookie });
  assert.equal(r.status, 200);
  const side = await r.text();
  assert.match(side, /Du er logget ut/);
  const [, c] = del(kariIdToken);
  assert.match(side, new RegExp('iframe src="https://media\\.eksempel\\.no/api/auth/skjold/frontchannel\\?iss=[^"]*sid=' + c.sid));
  assert.match(side, /https:\/\/media\.eksempel\.no\/logget-ut\?state=x9/);
  assert.match(r.headers.get("content-security-policy"), /frame-src https:\/\/media\.eksempel\.no/);
  assert.match(r.headers.get("set-cookie"), /skjold_okt=; Path=\/; Max-Age=0/);
  // back-channel: logout_token signert med OIDC-nøkkelen, typ logout+jwt, sid og hendelsen
  assert.equal(utlogginger.length, 1);
  const [h, lc] = del(utlogginger[0]);
  assert.equal(h.typ, "logout+jwt"); assert.equal(h.alg, "ES256");
  assert.equal(lc.iss, B); assert.equal(lc.aud, srv.oidc.client_id); assert.equal(lc.sid, c.sid); assert.equal(lc.sub, c.sub);
  assert.deepEqual(lc.events, { "http://schemas.openid.net/event/backchannel-logout": {} });
  assert.equal(lc.nonce, undefined);
  // Økten er borte
  const okter = await api(mf, "GET", "/api/hjem/konto/okter", KARI);
  assert.ok(!okter.data.some((o) => kariCookie.includes(o.sid)));
});

test("/oauth/logout uten hint spør først; skjema fra et annet nettsted avvises", async () => {
  const r = await hent("/oauth/authorize?" + qs({ prompt: "none" }), { bruker: KARI });
  const cookie = (r.headers.get("set-cookie") || "").split(";")[0];
  const s = await hent("/oauth/logout", { bruker: KARI, cookie });
  assert.equal(s.status, 200);
  const side = await s.text();
  assert.match(side, /Logg ut av Skjold\?/);
  const csrf = /name="csrf" value="([^"]+)"/.exec(side)[1];
  const fremmed = await hent("/oauth/logout", { metode: "POST", bruker: KARI, cookie, headers: { "content-type": "application/x-www-form-urlencoded", origin: "https://ond.no" }, kropp: "csrf=" + encodeURIComponent(csrf) });
  assert.equal(fremmed.status, 403);
  utlogginger.length = 0;
  const ja = await hent("/oauth/logout", { metode: "POST", bruker: KARI, cookie, headers: { "content-type": "application/x-www-form-urlencoded", origin: B }, kropp: "csrf=" + encodeURIComponent(csrf) });
  assert.equal(ja.status, 200);
  assert.match(await ja.text(), /Du er logget ut/);
  assert.equal(utlogginger.length, 1);
});

test("«Logg ut overalt» logger også ut av tjenestene (back-channel)", async () => {
  await hent("/oauth/authorize?" + qs({ prompt: "none" }), { bruker: KARI });
  utlogginger.length = 0;
  const r = await api(mf, "POST", "/api/hjem/konto/logg-ut-overalt", KARI, {});
  assert.equal(r.status, 200);
  assert.ok(r.data.tjenester >= 1);
  assert.equal(utlogginger.length, r.data.tjenester);
});

test("apper på kontoen kan registrere utloggingsadresser", async () => {
  const lag = await api(mf, "POST", "/api/hjem/konto/apper", PER, { navn: "Min app", redirects: ["https://app.eksempel.no/cb"], backchannel_logout_uri: "https://app.eksempel.no/bc", post_logout_redirect_uris: ["https://app.eksempel.no/ut"] });
  assert.equal(lag.status, 201);
  assert.equal(lag.data.klient.backchannel_logout_uri, "https://app.eksempel.no/bc");
  assert.equal((await api(mf, "POST", "/api/hjem/konto/apper", PER, { navn: "X", redirects: ["https://app.eksempel.no/cb"], frontchannel_logout_uri: "data:text/html,x" })).status, 400);
});
