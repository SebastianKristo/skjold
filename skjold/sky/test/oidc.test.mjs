// «Logg inn med Skjold» (OIDC): discovery, klienter, samtykke, kode + PKCE, token, userinfo og Skjold Cloud-tjenester.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHash, webcrypto } from "node:crypto";
import { lagMiniflare, api, B } from "./hjelp.mjs";

let mf;
before(() => { mf = lagMiniflare(); });
after(async () => { await mf.dispose(); });

const b64u = (b) => Buffer.from(b).toString("base64url");
const VERIFIER = "dette-er-en-lang-og-tilfeldig-pkce-verifier-1234567890";
const CHALLENGE = b64u(createHash("sha256").update(VERIFIER).digest());
const REDIR = "https://media.eksempel.no/api/auth/skjold/callback";

async function hent(sti, { bruker = "per@test.no", metode = "GET", kropp, cookie = "", headers = {} } = {}) {
  const h = { ...(bruker ? { "x-skjold-user": bruker } : {}), ...(cookie ? { cookie } : {}), ...headers };
  return mf.dispatchFetch(B + sti, { method: metode, headers: h, body: kropp, redirect: "manual" });
}

test("discovery og jwks", async () => {
  const d = await (await hent("/.well-known/openid-configuration", { bruker: "" })).json();
  assert.equal(d.issuer, B);
  assert.equal(d.token_endpoint, B + "/oauth/token");
  assert.deepEqual(d.code_challenge_methods_supported, ["S256"]);
  const j = await (await hent("/.well-known/jwks.json", { bruker: "" })).json();
  assert.equal(j.keys.length, 1); assert.equal(j.keys[0].alg, "ES256"); assert.ok(!("d" in j.keys[0]), "privat nøkkel må aldri vises");
});

test("hele flyten: klient → samtykke → kode → token → userinfo", async () => {
  // ugyldige redirect-URI-er avvises (http til offentlig adresse)
  assert.equal((await api(mf, "POST", "/api/hjem/konto/apper", "per@test.no", { navn: "X", redirects: ["http://eksempel.no/cb"] })).status, 400);
  const lag = await api(mf, "POST", "/api/hjem/konto/apper", "per@test.no", { navn: "Skjold Media", redirects: [REDIR, "http://192.168.1.20:8096/api/auth/skjold/callback"] });
  assert.equal(lag.status, 201);
  const { klient, hemmelighet } = lag.data;
  assert.match(klient.id, /^skjold_/); assert.match(hemmelighet, /^skh_/);
  await api(mf, "PATCH", "/api/hjem/konto", "per@test.no", { navn: "Per Hansen" });

  const qs = new URLSearchParams({ response_type: "code", client_id: klient.id, redirect_uri: REDIR, scope: "openid profile email",
    state: "abc", nonce: "n-1", code_challenge: CHALLENGE, code_challenge_method: "S256" });
  // ukjent redirect → feilside, ingen omdirigering
  const feilR = await hent("/oauth/authorize?" + new URLSearchParams({ ...Object.fromEntries(qs), redirect_uri: "https://ond.no/cb" }));
  assert.equal(feilR.status, 400);
  // uten PKCE → tilbake med feil
  const utenPkce = await hent("/oauth/authorize?" + new URLSearchParams({ ...Object.fromEntries(qs), code_challenge_method: "plain" }));
  assert.equal(utenPkce.status, 302); assert.match(utenPkce.headers.get("location"), /error=invalid_request/);

  const sterk = await hent("/oauth/authorize?" + qs + "&acr_values=urn:skjold:bekreftet");
  assert.equal(sterk.status, 200);
  assert.match(await sterk.text(), /QR-kode fra en bekreftet enhet/);

  // første gang: samtykkesiden
  const s1 = await hent("/oauth/authorize?" + qs);
  assert.equal(s1.status, 200);
  const side = await s1.text();
  assert.match(side, /Skjold Media/); assert.match(side, /vil logge deg inn/);
  const cookie = (s1.headers.get("set-cookie") || "").split(";")[0];
  const felt = Object.fromEntries([...side.matchAll(/name="([^"]+)" value="([^"]*)"/g)].map((m) => [m[1], m[2].replace(/&amp;/g, "&")]));
  assert.ok(felt.csrf);
  // feil opphav avvises
  const fremmed = await hent("/oauth/authorize", { metode: "POST", cookie, headers: { "content-type": "application/x-www-form-urlencoded", origin: "https://ond.no" }, kropp: new URLSearchParams({ ...felt, svar: "ja" }).toString() });
  assert.equal(fremmed.status, 403);
  // Siden ber nettleseren sende opphavet (ikke «null», som Firefox gjør med no-referrer)
  assert.equal(s1.headers.get("referrer-policy"), "same-origin");
  // «Origin: null» fra et annet nettsted avvises fortsatt (Sec-Fetch-Site)
  const nullFremmed = await hent("/oauth/authorize", { metode: "POST", cookie, headers: { "content-type": "application/x-www-form-urlencoded", origin: "null", "sec-fetch-site": "cross-site" }, kropp: new URLSearchParams({ ...felt, svar: "ja" }).toString() });
  assert.equal(nullFremmed.status, 403);
  const ja = await hent("/oauth/authorize", { metode: "POST", cookie, headers: { "content-type": "application/x-www-form-urlencoded", origin: "null", "sec-fetch-site": "same-origin" }, kropp: new URLSearchParams({ ...felt, svar: "ja" }).toString() });
  assert.equal(ja.status, 302);
  const tilbake = new URL(ja.headers.get("location"));
  assert.equal(tilbake.origin + tilbake.pathname, REDIR);
  assert.equal(tilbake.searchParams.get("state"), "abc");
  const kode = tilbake.searchParams.get("code");
  assert.ok(kode);

  // token: feil hemmelighet, feil verifier, riktig
  const tok = (h, v = VERIFIER, k = kode) => hent("/oauth/token", { bruker: "", metode: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", authorization: "Basic " + Buffer.from(klient.id + ":" + h).toString("base64") },
    kropp: new URLSearchParams({ grant_type: "authorization_code", code: k, redirect_uri: REDIR, code_verifier: v }).toString() });
  assert.equal((await tok("feil")).status, 401);
  const r = await tok(hemmelighet);
  assert.equal(r.status, 200);
  const t = await r.json();
  assert.equal(t.token_type, "Bearer");
  const [h64, c64, s64] = t.id_token.split(".");
  const claims = JSON.parse(Buffer.from(c64, "base64url").toString());
  assert.equal(claims.iss, B); assert.equal(claims.aud, klient.id); assert.equal(claims.nonce, "n-1");
  assert.equal(claims.email, "per@test.no"); assert.equal(claims.email_verified, true); assert.equal(claims.name, "Per Hansen");
  assert.ok(claims.sub && !claims.sub.includes("per"));
  // signaturen stemmer med jwks
  const jwk = (await (await hent("/.well-known/jwks.json", { bruker: "" })).json()).keys[0];
  const pub = await webcrypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  assert.ok(await webcrypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, Buffer.from(s64, "base64url"), new TextEncoder().encode(h64 + "." + c64)));
  // koden er engangs
  assert.equal((await tok(hemmelighet)).status, 400);
  // userinfo
  const u = await hent("/oauth/userinfo", { bruker: "", headers: { authorization: "Bearer " + t.access_token } });
  assert.equal(u.status, 200);
  const ui = await u.json();
  assert.equal(ui.sub, claims.sub); assert.equal(ui.email, "per@test.no");
  assert.equal((await hent("/oauth/userinfo", { bruker: "", headers: { authorization: "Bearer " + t.id_token } })).status, 401);

  // andre gang: ingen samtykkeside, rett tilbake med ny kode; feil PKCE-verifier avvises
  const s2 = await hent("/oauth/authorize?" + qs, { cookie });
  assert.equal(s2.status, 302);
  const kode2 = new URL(s2.headers.get("location")).searchParams.get("code");
  assert.equal((await tok(hemmelighet, "x".repeat(50), kode2)).status, 400);

  // Tilkoblede apper: liste, fjern tilgang → samtykke kreves igjen, slett appen
  const liste = await api(mf, "GET", "/api/hjem/konto/apper", "per@test.no");
  assert.equal(liste.data.klienter.length, 1); assert.equal(liste.data.samtykker.length, 1);
  assert.ok(!("hemmelighet" in liste.data.klienter[0]));
  assert.equal((await api(mf, "GET", "/api/hjem/konto/apper", "kari@test.no")).data.klienter.length, 0);
  await api(mf, "DELETE", "/api/hjem/konto/apper/samtykke/" + klient.id, "per@test.no");
  assert.equal((await hent("/oauth/authorize?" + qs, { cookie })).status, 200);
  assert.equal((await api(mf, "DELETE", "/api/hjem/konto/apper/" + klient.id, "kari@test.no")).status, 404);
  assert.equal((await api(mf, "DELETE", "/api/hjem/konto/apper/" + klient.id, "per@test.no")).status, 200);
  assert.equal((await hent("/oauth/authorize?" + qs, { cookie })).status, 400);
});

test("Skjold Cloud: tjenestene på dashbordet", async () => {
  assert.equal((await api(mf, "PUT", "/api/hjem/konto/tjenester", "per@test.no", { tjenester: [{ navn: "X", url: "ftp://a" }] })).status, 400);
  const r = await api(mf, "PUT", "/api/hjem/konto/tjenester", "per@test.no", { tjenester: [
    { navn: "Proxmox", url: "https://192.168.1.2:8006", type: "homelab" },
    { navn: "Hyttebackup", url: "https://pbs.hytta.lan:8007", type: "backup", sted: "Hytta" }] });
  assert.equal(r.status, 200);
  const g = await api(mf, "GET", "/api/hjem/konto/tjenester", "per@test.no");
  assert.equal(g.data.tjenester.length, 2); assert.equal(g.data.tjenester[1].sted, "Hytta"); assert.ok(g.data.tjenester[0].id);
  assert.equal((await api(mf, "GET", "/api/hjem/konto/tjenester", "kari@test.no")).data.tjenester.length, 0);
  const c = await hent("/cloud", { bruker: "" });
  assert.equal(c.status, 302); assert.equal(c.headers.get("location"), "/");
});
