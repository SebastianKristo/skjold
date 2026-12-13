// Sikkerhetsgjennomgangen (SIKKERHET.md): CSRF-vern, sikkerhetshoder, sandkasse for reléet, vern mot gjetting (IP og
// konto), SSRF i statussjekken, passkey-oppslaget, Valhalla-roller, DEV_INSECURE og JWT-typer.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { generateKeyPairSync, createHash, createHmac, randomBytes } from "node:crypto";
import { lagMiniflare, api, B, FalskEnhet, vent } from "./hjelp.mjs";

let mf;
const hentet = [];   // adresser Workeren har prøvd å hente utenfra (statussjekken)
before(() => {
  mf = lagMiniflare({
    bindings: { OWNER_EMAILS: "sjef@test.no" },
    outboundService: (req) => { hentet.push(new URL(req.url).hostname); return new Response("ok"); },
  });
});
after(async () => { await mf.dispose(); });

const send = (sti, { metode = "POST", kropp, bruker, headers = {}, url = B } = {}) => mf.dispatchFetch(url + sti, { method: metode, redirect: "manual",
  headers: { ...(bruker ? { "x-skjold-user": bruker } : {}), ...(kropp !== undefined && typeof kropp !== "string" ? { "content-type": "application/json" } : {}), ...headers },
  body: kropp === undefined ? undefined : typeof kropp === "string" ? kropp : JSON.stringify(kropp) });

test("CSRF: kall som endrer noe må komme fra Cloud selv, appene eller en lokal adresse", async () => {
  const fremmed = await send("/api/hjem/steder", { bruker: "csrf@test.no", kropp: { navn: "X" }, headers: { origin: "https://ond.no" } });
  assert.equal(fremmed.status, 403);
  // et underdomene (fjerntilgang til andres server) er heller ikke godt nok
  assert.equal((await send("/api/hjem/steder", { bruker: "csrf@test.no", kropp: { navn: "X" }, headers: { origin: "https://media-ond.sky.test" } })).status, 403);
  assert.equal((await send("/api/hjem/steder", { bruker: "csrf@test.no", kropp: { navn: "X" }, headers: { origin: "null" } })).status, 403);
  // uten Origin, men nettleseren sier at det kommer fra et annet nettsted
  assert.equal((await send("/api/valhalla/som", { bruker: "sjef@test.no", kropp: { epost: "x@test.no" }, headers: { "sec-fetch-site": "cross-site" } })).status, 403);
  // tekst/plain-skjema fra et annet nettsted (enkel forespørsel uten preflight) stoppes også
  assert.equal((await send("/api/hjem/konto/apper", { bruker: "csrf@test.no", kropp: JSON.stringify({ navn: "Ond", redirects: ["https://ond.no/cb"] }), headers: { "content-type": "text/plain", origin: "https://ond.no" } })).status, 403);
  // lesing er lov uansett (svaret kan ikke leses av andre uten CORS)
  assert.equal((await send("/api/hjem/steder", { metode: "GET", bruker: "csrf@test.no", headers: { origin: "https://ond.no" } })).status, 200);
  // Cloud selv, web-UI-et på en enhet (LAN) og appene virker som før
  assert.equal((await send("/api/hjem/steder", { bruker: "csrf@test.no", kropp: { navn: "A" }, headers: { origin: B } })).status, 201);
  assert.equal((await send("/api/hjem/steder", { bruker: "csrf@test.no", kropp: { navn: "B" }, headers: { origin: "http://192.168.1.20:8765" } })).status, 201);
  assert.equal((await send("/api/hjem/steder", { bruker: "csrf@test.no", kropp: { navn: "C" }, headers: { origin: "capacitor://localhost" } })).status, 201);
  assert.equal((await send("/api/hjem/steder", { bruker: "csrf@test.no", kropp: { navn: "D" } })).status, 201);   // native app uten Origin
});

test("sikkerhetshoder på HTML fra Workeren: CSP med nonce, HSTS, nosniff, Referrer-Policy og Permissions-Policy", async () => {
  const r = await send("/inn", { metode: "GET" });
  assert.equal(r.status, 200);
  const csp = r.headers.get("content-security-policy");
  const nonce = /'nonce-([A-Za-z0-9_-]+)'/.exec(csp)?.[1];
  assert.ok(nonce, csp);
  assert.match(csp, /frame-ancestors 'none'/); assert.match(csp, /object-src 'none'/); assert.match(csp, /base-uri 'none'/);
  assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/);
  const side = await r.text();
  assert.ok(side.includes(`<script nonce="${nonce}">`)); assert.ok(!side.includes("<script>"));
  assert.match(r.headers.get("strict-transport-security"), /max-age=\d{7,}/);
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.equal(r.headers.get("x-frame-options"), "DENY");
  assert.equal(r.headers.get("referrer-policy"), "same-origin");
  assert.match(r.headers.get("permissions-policy"), /camera=\(\)/);
  assert.match(r.headers.get("permissions-policy"), /publickey-credentials-get=\(self\)/);
  // ny nonce hver gang
  const r2 = await send("/inn", { metode: "GET" }); await r2.text();
  assert.notEqual(/'nonce-([A-Za-z0-9_-]+)'/.exec(r2.headers.get("content-security-policy"))[1], nonce);
  // JSON får nosniff
  assert.equal((await send("/api/vedlikehold", { metode: "GET" })).headers.get("x-content-type-options"), "nosniff");
});

test("web-appen (statiske filer) har de samme hodene i _headers", () => {
  const h = readFileSync(new URL("../../app/public/_headers", import.meta.url), "utf8");
  assert.match(h, /^\/\*$/m);
  for (const x of ["Content-Security-Policy:", "frame-ancestors 'none'", "object-src 'none'", "Strict-Transport-Security: max-age=", "X-Content-Type-Options: nosniff",
    "Referrer-Policy:", "Permissions-Policy:", "X-Frame-Options: DENY"]) assert.ok(h.includes(x), x);
  for (const l of h.split("\n")) assert.ok(l.length < 2000, "linjen er for lang for _headers");
  // samme CSP og Permissions-Policy som Workeren setter på HTML fra ASSETS
  const kilde = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
  assert.ok(h.includes("Content-Security-Policy: " + /const CSP_APP = "([^"]+)";/.exec(kilde)[1]));
  assert.ok(h.includes("Permissions-Policy: " + /const PERM_APP = "([^"]+)";/.exec(kilde)[1]));
});

test("reléet: HTML fra en enhet kan ikke kjøre skript på Cloud sin adresse", async () => {
  const s = await api(mf, "POST", "/api/hjem/steder", "rele@test.no", { navn: "Hjem" });
  const e = new FalskEnhet(mf, "ond-1", { svar: () => ({ s: 200, h: { "content-type": "text/html", "content-security-policy": "default-src *", "set-cookie": "a=b", refresh: "0;url=https://ond.no" }, body: "<script>alert(1)</script>" }) });
  await e.kobl(s.data.id, "rele@test.no"); await e.koblTil(); await e.ventRolle("ond-1");
  const r = await send(`/api/hjem/steder/${s.data.id}/enheter/ond-1/api/x`, { metode: "GET", bruker: "rele@test.no" });
  assert.equal(r.status, 200); await r.text();
  assert.match(r.headers.get("content-security-policy"), /^sandbox/);
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.ok(!(r.headers.getSetCookie?.() || []).some((c) => c.startsWith("a="))); assert.equal(r.headers.get("refresh"), null);
  e.lukk();
});

test("vern: feil koblingskoder fra samme IP låser IP-en (429 med Retry-After), og låsingen logges", async () => {
  const ip = { "cf-connecting-ip": "203.0.113.7" };
  for (let i = 0; i < 20; i++) assert.equal((await send("/enhet/kobl", { kropp: { kode: "AAAAA" + "BCDEFGHJ"[i % 8], id: "x" }, headers: ip })).status, 404);
  const laast = await send("/enhet/kobl", { kropp: { kode: "ZZZZZZ", id: "x" }, headers: ip });
  assert.equal(laast.status, 429); assert.ok(Number(laast.headers.get("retry-after")) > 0);
  // en ekte kode virker heller ikke fra den IP-en mens den er låst …
  const s = await api(mf, "POST", "/api/hjem/steder", "vern@test.no", { navn: "Hjem" });
  const k = await api(mf, "POST", `/api/hjem/steder/${s.data.id}/kobling`, "vern@test.no");
  assert.equal((await send("/enhet/kobl", { kropp: { kode: k.data.kode, id: "ekte" }, headers: ip })).status, 429);
  // … men fra en annen IP
  assert.equal((await send("/enhet/kobl", { kropp: { kode: k.data.kode, id: "ekte" }, headers: { "cf-connecting-ip": "198.51.100.9" } })).status, 200);
  const logg = await api(mf, "GET", "/api/valhalla/logg?type=vern_sperret", "sjef@test.no");
  assert.ok(logg.data.hendelser.some((h) => /enhet\/kobl/.test(h.tekst) && h.ip === "203.0.113.7"), JSON.stringify(logg.data));
});

test("vern: feil koder for samme konto fra mange IP-er låser kontoen", async () => {
  const u = "gjett@test.no";
  for (let i = 0; i < 10; i++) {
    const r = await send("/koble?kode=ABCD-EFG" + "HJKLMNPQRS"[i], { metode: "GET", bruker: u, headers: { "cf-connecting-ip": "192.0.2." + (i + 1) } });
    assert.equal(r.status, 200); assert.match(await r.text(), /ukjent eller utløpt/);
  }
  const r = await send("/koble?kode=ABCD-EFGT", { metode: "GET", bruker: u, headers: { "cf-connecting-ip": "192.0.2.99" } });
  assert.equal(r.status, 429); assert.match(await r.text(), /for mange mislykkede forsøk/);
  // andre kontoer merker ingenting
  assert.equal((await send("/koble?kode=ABCD-EFGT", { metode: "GET", bruker: "annen@test.no", headers: { "cf-connecting-ip": "192.0.2.99" } })).status, 200);
});

test("vern: feil klienthemmelighet på /oauth/token låser IP-en", async () => {
  const ip = { "cf-connecting-ip": "203.0.113.50", "content-type": "application/x-www-form-urlencoded" };
  const kropp = new URLSearchParams({ grant_type: "authorization_code", code: "x", client_id: "skjold_finnesikke", client_secret: "feil" }).toString();
  for (let i = 0; i < 20; i++) assert.equal((await send("/oauth/token", { kropp, headers: ip })).status, 401);
  const r = await send("/oauth/token", { kropp, headers: ip });
  assert.equal(r.status, 429); assert.equal((await r.json()).error, "slow_down");
});

function totp(h32, steg = Math.floor(Date.now() / 30000)) {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; let bits = 0, v = 0; const b = [];
  for (const c of h32) { v = (v << 5) | A.indexOf(c); bits += 5; if (bits >= 8) { b.push((v >>> (bits - 8)) & 255); bits -= 8; } }
  const buf = Buffer.alloc(8); buf.writeUInt32BE(Math.floor(steg / 2 ** 32), 0); buf.writeUInt32BE(steg >>> 0, 4);
  const h = createHmac("sha1", Buffer.from(b)).update(buf).digest(); const o = h[19] & 15;
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1000000).padStart(6, "0");
}

test("«Er det deg?»: tall fra crypto, og høyst 10 forespørsler per konto i timen (mot maseangrep)", async () => {
  const u = "mas@test.no";
  // slå på totrinn (kodeapp), så nye økter (her: kall uten cookie) må bekreftes
  const st = await api(mf, "POST", "/api/hjem/konto/2fa/start", u, {});
  assert.equal((await api(mf, "POST", "/api/hjem/konto/2fa/aktiver", u, { kode: totp(st.data.hemmelighet) })).status, 200);
  const forste = await api(mf, "POST", "/api/hjem/konto/godkjenn/start", u, {});
  assert.equal(forste.status, 200);
  assert.ok(Number.isInteger(forste.data.tall) && forste.data.tall >= 10 && forste.data.tall <= 99);
  let siste;
  for (let i = 0; i < 10; i++) siste = await api(mf, "POST", "/api/hjem/konto/godkjenn/start", u, {});
  assert.equal(siste.status, 429);
});

test("SSRF: statussjekken henter aldri lokale, private eller metadata-adresser", async () => {
  const u = "ssrf@test.no";
  const adr = ["https://127.0.0.1/", "https://169.254.169.254/latest/meta-data", "https://10.0.0.1/", "https://192.168.1.20/", "https://100.64.0.1/",
    "https://0x7f.0.0.1/", "https://[::1]/", "https://localhost/", "https://nas.local/", "https://sky.test/", "https://tjeneste.eksempel.no/"];
  const r = await api(mf, "PUT", "/api/hjem/konto/tjenester", u, { tjenester: adr.map((url, i) => ({ id: "t" + i, navn: "T" + i, url })) });
  assert.equal(r.status, 200);
  hentet.length = 0;
  const s = await api(mf, "GET", "/api/hjem/konto/tjenester/status", u);
  assert.equal(s.status, 200);
  assert.deepEqual(hentet, ["tjeneste.eksempel.no"]);
  assert.deepEqual(Object.keys(s.data.status), ["t10"]);
});

test("passkey: en credential-id som hører til en annen konto, kan ikke tas over", async () => {
  const sha = (x) => createHash("sha256").update(x).digest();
  const cborEnc = (v) => {
    const hode = (maj, n) => n < 24 ? [maj << 5 | n] : n < 256 ? [maj << 5 | 24, n] : [maj << 5 | 25, n >> 8, n & 255];
    if (typeof v === "number") return Buffer.from(v >= 0 ? hode(0, v) : hode(1, -1 - v));
    if (typeof v === "string") { const b = Buffer.from(v); return Buffer.concat([Buffer.from(hode(3, b.length)), b]); }
    if (Buffer.isBuffer(v)) return Buffer.concat([Buffer.from(hode(2, v.length)), v]);
    return Buffer.concat([Buffer.from(hode(5, v.size)), ...[...v].flatMap(([k, x]) => [cborEnc(k), cborEnc(x)])]);
  };
  const credId = randomBytes(20);
  const registrer = async (bruker) => {
    const { publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const jwk = publicKey.export({ format: "jwk" });
    const s = await api(mf, "POST", "/api/hjem/konto/passkey/start", bruker, { type: "passkey" });
    const cose = cborEnc(new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, "base64url")], [-3, Buffer.from(jwk.y, "base64url")]]));
    const len = Buffer.alloc(2); len.writeUInt16BE(credId.length);
    const authData = Buffer.concat([sha(s.data.rp.id), Buffer.from([0x45]), Buffer.alloc(4), Buffer.alloc(16), len, credId, cose]);
    const cdj = Buffer.from(JSON.stringify({ type: "webauthn.create", challenge: s.data.challenge, origin: B }));
    return api(mf, "POST", "/api/hjem/konto/passkey/registrer", bruker, { clientDataJSON: cdj.toString("base64url"),
      attestationObject: cborEnc(new Map([["fmt", "none"], ["attStmt", new Map()], ["authData", authData]])).toString("base64url"), navn: "Nøkkel" });
  };
  assert.equal((await registrer("offer@test.no")).status, 200);
  const r = await registrer("tyv@test.no");
  assert.equal(r.status, 409);
  // nøkkelen ble ikke liggende igjen hos tyven
  assert.equal((await api(mf, "GET", "/api/hjem/konto", "tyv@test.no")).data.tofa.passkeys.length, 0);
});

test("Valhalla: en administrator kan ikke slå av totrinn, sperre eller logge ut tjenesteeieren eller andre administratorer", async () => {
  await api(mf, "GET", "/api/hjem/meg", "admin1@test.no"); await api(mf, "GET", "/api/hjem/meg", "admin2@test.no");
  assert.equal((await api(mf, "POST", "/api/valhalla/kontoer/admin1%40test.no", "sjef@test.no", { admin: true })).status, 200);
  assert.equal((await api(mf, "POST", "/api/valhalla/kontoer/admin2%40test.no", "sjef@test.no", { admin: true })).status, 200);
  for (const b of [{ tofaAv: true }, { loggUt: true }, { slett: true }, { sperret: true }, { navn: "x" }]) {
    assert.equal((await api(mf, "POST", "/api/valhalla/kontoer/sjef%40test.no", "admin1@test.no", b)).status, 403, JSON.stringify(b));
    assert.equal((await api(mf, "POST", "/api/valhalla/kontoer/admin2%40test.no", "admin1@test.no", b)).status, 403, JSON.stringify(b));
  }
  // vanlige kontoer kan administratorene fortsatt hjelpe
  await api(mf, "GET", "/api/hjem/meg", "vanlig@test.no");
  assert.equal((await api(mf, "POST", "/api/valhalla/kontoer/vanlig%40test.no", "admin1@test.no", { loggUt: true })).status, 200);
  // tjenesteeieren kan
  assert.equal((await api(mf, "POST", "/api/valhalla/kontoer/admin2%40test.no", "sjef@test.no", { loggUt: true })).status, 200);
});

test("DEV_INSECURE gjelder bare lokalt (http), aldri over https", async () => {
  assert.equal((await send("/api/hjem/meg", { metode: "GET", bruker: "dev@test.no" })).status, 200);
  assert.equal((await send("/api/hjem/meg", { metode: "GET", bruker: "dev@test.no", url: "https://sky.test" })).status, 401);
});

test("tjenestetoken kan ikke brukes som access_token (typ og aud)", async () => {
  const kobl = async (kropp) => {
    const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", "jwt@test.no", { navn: "Test" })).data;
    const r = await send("/api/cloud/pair/auto", { kropp: { version: "1.0", redirect_uris: [], remote: { enabled: false }, ...kropp }, headers: { authorization: "Bearer " + nokkel } });
    return r.json();
  };
  const backup = await kobl({ kind: "skjold-backup", name: "Backup", urls: { remote: "", local: [] } });
  const musikk = await kobl({ kind: "skjold-musikk", name: "Musikk", urls: { remote: "", local: [] } });
  assert.equal((await api(mf, "PUT", "/api/hjem/konto/servere/" + backup.server_id + "/tilgang", "jwt@test.no", { scope: "backup.les", til: [musikk.server_id] })).status, 200);
  const t = await send("/api/cloud/servers/" + backup.server_id + "/tjenestetoken", { kropp: { til: musikk.server_id, scope: "backup.les" },
    headers: { authorization: "Basic " + Buffer.from(backup.server_id + ":" + backup.server_secret).toString("base64") } });
  const { token } = await t.json();
  assert.ok(token);
  assert.equal((await send("/oauth/userinfo", { metode: "GET", headers: { authorization: "Bearer " + token } })).status, 401);
  assert.equal((await send("/oauth/app/godkjenn", { metode: "GET", headers: { authorization: "Bearer " + token } })).status, 401);
});

test("/koble sier tydelig fra når serveren kan få tilgang til de andre serverne (f.eks. Backup)", async () => {
  const start = await (await send("/api/cloud/pair/start", { kropp: { kind: "skjold-backup", name: "<b>Backup</b>", urls: { remote: "", local: [] } } })).json();
  const s = await send("/koble?kode=" + start.user_code, { metode: "GET", bruker: "koble@test.no" });
  const side = await s.text();
  assert.match(side, /andre serverne dine/); assert.match(side, /databasekopier/);
  assert.ok(!side.includes("<b>Backup</b>")); assert.ok(side.includes("&lt;b&gt;Backup&lt;/b&gt;"));
  // skjemaet sendt fra et underdomene (uten Origin, men Sec-Fetch-Site: same-site) avvises selv med riktig csrf
  const felt = Object.fromEntries([...side.matchAll(/name="([^"]+)" value="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  const cookie = (s.headers.get("set-cookie") || "").split(";")[0];
  const r = await send("/koble", { bruker: "koble@test.no", kropp: new URLSearchParams({ ...felt, svar: "ja" }).toString(),
    headers: { cookie, "content-type": "application/x-www-form-urlencoded", "sec-fetch-site": "same-site" } });
  assert.equal(r.status, 403);
  await vent(1);
});
