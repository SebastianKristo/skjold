// Skjold Cloud som Google-megler: start → samtykke → /google/callback → claim → token → DELETE, mot et falskt Google.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { lagMiniflare, api, B } from "./hjelp.mjs";

const b64u = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const G = { kall: [], ugyldig: false };
let mf, uten;
const googleFalsk = async (req) => {
  const u = new URL(req.url);
  const kropp = new URLSearchParams(await req.text());
  G.kall.push({ sti: u.origin + u.pathname, kropp });
  const svar = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json" } });
  if (u.origin + u.pathname === "https://oauth2.googleapis.com/token") {
    if (kropp.get("client_secret") !== "g-hemmelig") return svar({ error: "invalid_client" }, 401);
    if (kropp.get("grant_type") === "authorization_code") {
      if (kropp.get("code") !== "google-kode" || !kropp.get("code_verifier") || kropp.get("redirect_uri") !== B + "/google/callback") return svar({ error: "invalid_grant" }, 400);
      return svar({ access_token: "at-1", expires_in: 3599, refresh_token: "rt-hemmelig", scope: "openid https://www.googleapis.com/auth/calendar.events",
        id_token: "x." + b64u({ sub: "g-sub-1", email: "ola@gmail.com" }) + ".x" });
    }
    if (kropp.get("grant_type") === "refresh_token") {
      if (G.ugyldig || kropp.get("refresh_token") !== "rt-hemmelig") return svar({ error: "invalid_grant" }, 400);
      return svar({ access_token: "at-2", expires_in: 3600, scope: "openid https://www.googleapis.com/auth/calendar.events" });
    }
  }
  if (u.origin + u.pathname === "https://oauth2.googleapis.com/revoke") return svar({});
  return svar({ error: "ukjent" }, 404);
};
before(() => {
  mf = lagMiniflare({ bindings: { GOOGLE_CLIENT_ID: "g-klient.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "g-hemmelig", SESSION_SECRET: "test-okt-hemmelighet" }, outboundService: googleFalsk });
  uten = lagMiniflare({ outboundService: googleFalsk });
});
after(async () => { await mf.dispose(); await uten.dispose(); });

const lab = { kind: "skjold-lab", name: "Skjoldlab", version: "5.0.0", port: 3000, urls: { remote: "https://lab.eksempel.no", local: ["http://192.168.1.20:3000"] }, redirect_uris: [] };
async function kobleLab(m, epost = "eier@test.no", instans = "lab-instans-1") {
  const { nokkel } = (await api(m, "POST", "/api/hjem/konto/autokobling", epost, { navn: "Lab" })).data;
  const r = await m.dispatchFetch(B + "/api/cloud/pair/auto", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + nokkel }, body: JSON.stringify({ ...lab, instance_id: instans }) });
  const d = await r.json();
  return { id: d.server_id, auth: "Basic " + Buffer.from(d.server_id + ":" + d.server_secret).toString("base64"), nokkel };
}
const kall = async (m, srv, metode, hva, kropp, auth = srv.auth) => {
  const r = await m.dispatchFetch(B + `/api/cloud/servers/${srv.id}/google/${hva}`, { method: metode, headers: { "content-type": "application/json", authorization: auth }, body: kropp === undefined ? undefined : JSON.stringify(kropp) });
  return { status: r.status, data: await r.json() };
};
const SCOPES = ["openid", "email", "https://www.googleapis.com/auth/calendar.events", "https://www.googleapis.com/auth/calendar.readonly"];
const RETUR = "https://lab.eksempel.no/api/birthdays/google/cloud-callback?state=abc";

/** Mellomsiden /google/fortsett → lenken «Fortsett til Google» (og sidens tekst). */
async function tilGoogle(m, url) {
  const side = await (await m.dispatchFetch(url)).text();
  const href = /id="videre" href="([^"]+)"/.exec(side);
  return { side, url: href ? href[1].replace(/&amp;/g, "&") : "" };
}

test("hele flyten: start, samtykke, callback, claim, token og fjern", async () => {
  const srv = await kobleLab(mf);
  const s = await kall(mf, srv, "POST", "start", { return_url: RETUR, scopes: SCOPES, login_hint: "ola@gmail.com", mellomside: true });
  assert.equal(s.status, 200, JSON.stringify(s.data));
  // Først mellomsiden på Cloud: hvilken server, hvilken eier og hvor du sendes tilbake
  const fu = new URL(s.data.url);
  assert.equal(fu.origin + fu.pathname, B + "/google/fortsett");
  const mellom = await tilGoogle(mf, s.data.url);
  assert.match(mellom.side, /«Skjoldlab» vil bruke Google Kalender/);
  assert.match(mellom.side, /e\*\*\*@test\.no/, "eieren vises, med skjult e-post");
  assert.doesNotMatch(mellom.side, /eier@test\.no/);
  assert.match(mellom.side, /lab\.eksempel\.no/);
  assert.match(mellom.side, /ikke av Skjold Lab/);
  assert.match(mellom.side, /google_error=access_denied/, "Avbryt går tilbake til tjenesten");
  const g = new URL(mellom.url);
  assert.equal(g.origin + g.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.equal(g.searchParams.get("state"), fu.searchParams.get("state"));
  // Eldre servere (uten mellomside: true) får Google-adressen direkte, som før, og lenken til mellomsiden ved siden av
  const gml = await kall(mf, srv, "POST", "start", { return_url: RETUR, scopes: SCOPES });
  assert.equal(new URL(gml.data.url).origin, "https://accounts.google.com");
  assert.equal(gml.data.mellomside, false);
  assert.match(gml.data.mellomside_url, /\/google\/fortsett\?state=/);
  // ukjent eller ugyldig tilstand: ingen lenke videre
  assert.equal((await mf.dispatchFetch(B + "/google/fortsett?state=" + "x".repeat(32))).status, 400);
  assert.equal(g.searchParams.get("client_id"), "g-klient.apps.googleusercontent.com");
  assert.equal(g.searchParams.get("redirect_uri"), B + "/google/callback");
  assert.equal(g.searchParams.get("access_type"), "offline");
  assert.equal(g.searchParams.get("prompt"), "consent");
  assert.equal(g.searchParams.get("include_granted_scopes"), "true");
  assert.equal(g.searchParams.get("code_challenge_method"), "S256");
  assert.equal(g.searchParams.get("login_hint"), "ola@gmail.com");
  assert.ok(!mellom.url.includes("g-hemmelig") && !mellom.side.includes("g-hemmelig"), "klienthemmeligheten står aldri i adressen");
  const state = g.searchParams.get("state");

  // Google sender nettleseren tilbake
  const cb = await mf.dispatchFetch(B + `/google/callback?state=${state}&code=google-kode`, { redirect: "manual" });
  assert.equal(cb.status, 302);
  const til = new URL(cb.headers.get("location"));
  assert.equal(til.origin + til.pathname, "https://lab.eksempel.no/api/birthdays/google/cloud-callback");
  assert.equal(til.searchParams.get("state"), "abc", "serverens egen tilstand er med tilbake");
  const kode = til.searchParams.get("google_code");
  assert.match(kode, /^[A-Za-z0-9]{40}$/);
  assert.ok(!cb.headers.get("location").includes("rt-hemmelig"));
  // Tilstanden kan bare brukes én gang
  assert.equal((await mf.dispatchFetch(B + `/google/callback?state=${state}&code=google-kode`, { redirect: "manual" })).status, 400);

  // Bare samme server kan hente koden, og bare én gang
  const annen = await kobleLab(mf, "kari@test.no", "kari-lab");
  assert.equal((await kall(mf, annen, "POST", "claim", { code: kode })).status, 400);
  // (forsøket fra en annen server brukte koden opp: start på nytt)
  const s2 = await kall(mf, srv, "POST", "start", { return_url: RETUR, scopes: SCOPES });
  const cb2 = await mf.dispatchFetch(B + `/google/callback?state=${new URL(s2.data.url).searchParams.get("state")}&code=google-kode`, { redirect: "manual" });
  const kode2 = new URL(cb2.headers.get("location")).searchParams.get("google_code");
  const c = await kall(mf, srv, "POST", "claim", { code: kode2 });
  assert.equal(c.status, 200, JSON.stringify(c.data));
  assert.match(c.data.refresh_handle, /^gr_[a-z2-7]{16}\.[A-Za-z0-9]{40}$/);
  assert.equal(c.data.email, "ola@gmail.com");
  assert.equal(c.data.sub, "g-sub-1");
  assert.ok(c.data.scopes.includes("https://www.googleapis.com/auth/calendar.events"));
  assert.ok(!JSON.stringify(c.data).includes("rt-hemmelig"), "refresh-tokenet blir i Skjold Cloud");
  assert.equal((await kall(mf, srv, "POST", "claim", { code: kode2 })).status, 400, "engangskode");

  // Tilgangstoken
  const t = await kall(mf, srv, "POST", "token", { refresh_handle: c.data.refresh_handle });
  assert.equal(t.status, 200, JSON.stringify(t.data));
  assert.equal(t.data.access_token, "at-2");
  assert.equal(t.data.expires_in, 3600);
  // Feil hemmelighet i håndtaket, eller en annen server: avvist
  const feil = c.data.refresh_handle.replace(/\.(.)/, (_, x) => "." + (x === "A" ? "B" : "A"));
  assert.equal((await kall(mf, srv, "POST", "token", { refresh_handle: feil })).status, 400);
  assert.equal((await kall(mf, annen, "POST", "token", { refresh_handle: c.data.refresh_handle })).status, 400);
  assert.equal((await kall(mf, srv, "POST", "token", { refresh_handle: c.data.refresh_handle }, "Basic " + Buffer.from(srv.id + ":feil").toString("base64"))).status, 401);

  // Fjern: trekker tilbake hos Google, og håndtaket virker ikke lenger
  const hid = c.data.refresh_handle.split(".")[0];
  const d = await kall(mf, srv, "DELETE", hid, { refresh_handle: c.data.refresh_handle });
  assert.equal(d.status, 200);
  assert.ok(G.kall.some((k) => k.sti === "https://oauth2.googleapis.com/revoke" && k.kropp.get("token") === "rt-hemmelig"));
  assert.equal((await kall(mf, srv, "POST", "token", { refresh_handle: c.data.refresh_handle })).status, 400);
});

test("return_url må være en av serverens egne adresser (ingen åpen omdirigering)", async () => {
  const srv = await kobleLab(mf, "per@test.no", "per-lab");
  for (const r of ["https://ond.eksempel.no/x", "javascript:alert(1)", "https://lab.eksempel.no.ond.no/x", "https://lab.eksempel.no/x#frag", ""]) {
    const s = await kall(mf, srv, "POST", "start", { return_url: r, scopes: SCOPES });
    assert.equal(s.status, 400, r);
  }
  assert.equal((await kall(mf, srv, "POST", "start", { return_url: "http://192.168.1.20:3000/api/birthdays/google/cloud-callback", scopes: SCOPES })).status, 200, "lokal adresse er meldt");
  // Bare kalender-tilganger
  assert.equal((await kall(mf, srv, "POST", "start", { return_url: RETUR, scopes: ["openid", "https://www.googleapis.com/auth/gmail.readonly"] })).status, 400);
  assert.equal((await kall(mf, srv, "POST", "start", { return_url: RETUR, scopes: ["openid", "email"] })).status, 400);
  // Uten servernøkkel
  assert.equal((await kall(mf, srv, "POST", "start", { return_url: RETUR, scopes: SCOPES }, "")).status, 401);
});

test("avslag hos Google og trukket tilgang", async () => {
  const srv = await kobleLab(mf, "lise@test.no", "lise-lab");
  const s = await kall(mf, srv, "POST", "start", { return_url: RETUR, scopes: SCOPES });
  const state = new URL(s.data.url).searchParams.get("state");
  const cb = await mf.dispatchFetch(B + `/google/callback?state=${state}&error=access_denied`, { redirect: "manual" });
  assert.equal(cb.status, 302);
  assert.equal(new URL(cb.headers.get("location")).searchParams.get("google_error"), "access_denied");

  const s2 = await kall(mf, srv, "POST", "start", { return_url: RETUR, scopes: SCOPES });
  const cb2 = await mf.dispatchFetch(B + `/google/callback?state=${new URL(s2.data.url).searchParams.get("state")}&code=google-kode`, { redirect: "manual" });
  const c = await kall(mf, srv, "POST", "claim", { code: new URL(cb2.headers.get("location")).searchParams.get("google_code") });
  G.ugyldig = true;
  const t = await kall(mf, srv, "POST", "token", { refresh_handle: c.data.refresh_handle });
  G.ugyldig = false;
  assert.equal(t.status, 400);
  assert.equal(t.data.error, "invalid_grant");
  assert.equal((await kall(mf, srv, "POST", "token", { refresh_handle: c.data.refresh_handle })).status, 400, "håndtaket er glemt");
});

test("samme server koblet på nytt beholder Google-koblingene", async () => {
  const srv = await kobleLab(mf, "nina@test.no", "nina-lab");
  const s = await kall(mf, srv, "POST", "start", { return_url: RETUR, scopes: SCOPES });
  const cb = await mf.dispatchFetch(B + `/google/callback?state=${new URL(s.data.url).searchParams.get("state")}&code=google-kode`, { redirect: "manual" });
  const c = await kall(mf, srv, "POST", "claim", { code: new URL(cb.headers.get("location")).searchParams.get("google_code") });
  const r = await mf.dispatchFetch(B + "/api/cloud/pair/auto", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + srv.nokkel }, body: JSON.stringify({ ...lab, instance_id: "nina-lab" }) });
  const d = await r.json();
  const ny = { id: d.server_id, auth: "Basic " + Buffer.from(d.server_id + ":" + d.server_secret).toString("base64") };
  assert.notEqual(ny.id, srv.id);
  assert.equal((await kall(mf, ny, "POST", "token", { refresh_handle: c.data.refresh_handle })).status, 200);
  // Kobles serveren fra, glemmes koblingene
  assert.equal((await mf.dispatchFetch(B + `/api/cloud/servers/${ny.id}`, { method: "DELETE", headers: { authorization: ny.auth } })).status, 200);
});

test("uten GOOGLE_CLIENT_ID/SECRET: 503 med norsk melding", async () => {
  const srv = await kobleLab(uten);
  const s = await kall(uten, srv, "POST", "start", { return_url: RETUR, scopes: SCOPES });
  assert.equal(s.status, 503);
  assert.match(s.data.error_description, /ikke satt opp i Skjold Cloud/);
  assert.equal((await kall(uten, srv, "POST", "token", { refresh_handle: "gr_aaaaaaaaaaaaaaaa." + "A".repeat(40) })).status, 503);
});

test("GOOGLE_MELLOMSIDE=alltid: også eldre servere får mellomsiden", async () => {
  const m = lagMiniflare({ bindings: { GOOGLE_CLIENT_ID: "g-klient.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "g-hemmelig", GOOGLE_MELLOMSIDE: "alltid" }, outboundService: googleFalsk });
  try {
    const srv = await kobleLab(m, "alltid@test.no", "alltid-lab");
    const s = await kall(m, srv, "POST", "start", { return_url: RETUR, scopes: SCOPES });
    assert.equal(s.status, 200, JSON.stringify(s.data));
    assert.equal(new URL(s.data.url).pathname, "/google/fortsett");
  } finally { await m.dispose(); }
});
