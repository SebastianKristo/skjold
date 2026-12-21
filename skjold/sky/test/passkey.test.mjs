// Universell passkey: rpId = hoveddomenet (PASSKEY_RP_ID), rpId per nøkkel, eldre nøkler, opphav, og innlogging med
// passkey uten e-postkode (/api/inn/passkey) som også gir «Logg inn med Skjold» (OIDC) med ett trykk.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateKeyPairSync, sign as nodeSign, createHash, randomBytes } from "node:crypto";
import { lagMiniflare } from "./hjelp.mjs";

const HJEM = "http://hjem.sky.test";
const ROT = "sky.test";
const b64u = (b) => Buffer.from(b).toString("base64url");
const sha = (x) => createHash("sha256").update(x).digest();
function cborEnc(v) {
  const hode = (maj, n) => n < 24 ? [maj << 5 | n] : n < 256 ? [maj << 5 | 24, n] : [maj << 5 | 25, n >> 8, n & 255];
  if (typeof v === "number") return Buffer.from(v >= 0 ? hode(0, v) : hode(1, -1 - v));
  if (typeof v === "string") { const b = Buffer.from(v); return Buffer.concat([Buffer.from(hode(3, b.length)), b]); }
  if (Buffer.isBuffer(v)) return Buffer.concat([Buffer.from(hode(2, v.length)), v]);
  if (v instanceof Map) return Buffer.concat([Buffer.from(hode(5, v.size)), ...[...v].flatMap(([k, x]) => [cborEnc(k), cborEnc(x)])]);
  throw new Error("cbor");
}

/** En liksom-autentikator (ES256), som en passkey i iCloud-nøkkelringen eller Google Passordlagring. */
function lagNokkel() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = publicKey.export({ format: "jwk" });
  return { privateKey, jwk, credId: randomBytes(20), teller: 0 };
}
function attestasjon(n, rp, challenge, origin) {
  const cose = cborEnc(new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(n.jwk.x, "base64url")], [-3, Buffer.from(n.jwk.y, "base64url")]]));
  const len = Buffer.alloc(2); len.writeUInt16BE(n.credId.length);
  const authData = Buffer.concat([sha(rp), Buffer.from([0x45]), Buffer.from([0, 0, 0, 0]), Buffer.alloc(16), len, n.credId, cose]);
  const cdj = Buffer.from(JSON.stringify({ type: "webauthn.create", challenge, origin }));
  return { clientDataJSON: b64u(cdj), attestationObject: b64u(cborEnc(new Map([["fmt", "none"], ["attStmt", new Map()], ["authData", authData]]))) };
}
function paastand(n, rp, challenge, origin, { uv = true, userHandle } = {}) {
  n.teller += 1;
  const ad = Buffer.concat([sha(rp), Buffer.from([uv ? 0x05 : 0x01]), Buffer.from([0, 0, 0, n.teller])]);
  const c = Buffer.from(JSON.stringify({ type: "webauthn.get", challenge, origin }));
  const sig = nodeSign("sha256", Buffer.concat([ad, sha(c)]), n.privateKey);
  return { id: b64u(n.credId), clientDataJSON: b64u(c), authenticatorData: b64u(ad), signature: b64u(sig), ...(userHandle ? { userHandle } : {}) };
}

/** Kall som en nettleser: med eller uten Access-bruker (x-skjold-user i DEV_INSECURE), cookies og Origin. */
async function kall(mf, metode, url, { bruker, kropp, ck, origin, form } = {}) {
  const h = {};
  if (bruker) h["x-skjold-user"] = bruker;
  if (ck) h.cookie = ck;
  if (origin) h.origin = origin;
  if (kropp !== undefined) h["content-type"] = "application/json";
  if (form) h["content-type"] = "application/x-www-form-urlencoded";
  const r = await mf.dispatchFetch(url, { method: metode, headers: h, body: form ? new URLSearchParams(form).toString() : kropp === undefined ? undefined : JSON.stringify(kropp), redirect: "manual" });
  const tekst = await r.text();
  let data; try { data = JSON.parse(tekst); } catch { data = tekst; }
  const cookies = (r.headers.getSetCookie?.() || []).map((x) => x.split(";")[0]);
  return { status: r.status, data, headers: r.headers, cookies };
}
const flett = (...lister) => {   // som nettleseren: nyeste verdi per navn
  const m = new Map();
  for (const l of lister) for (const c of (Array.isArray(l) ? l : String(l || "").split("; ").filter(Boolean))) m.set(c.split("=")[0], c);
  return [...m.values()].join("; ");
};

async function registrer(mf, bruker, n, { host = HJEM, origin = host, type = "passkey", ck: forrige } = {}) {
  const s = await kall(mf, "POST", host + "/api/hjem/konto/passkey/start", { bruker, kropp: { type }, ck: forrige });
  assert.equal(s.status, 200, JSON.stringify(s.data));
  const ck = flett(forrige, s.cookies);
  return { start: s, reg: await kall(mf, "POST", host + "/api/hjem/konto/passkey/registrer", { bruker, ck, kropp: { ...attestasjon(n, s.data.rp.id, s.data.challenge, origin), navn: "Test" } }), ck };
}
/** Innlogging uten e-post: start → signer → send. */
async function innUtenEpost(mf, n, { origin = HJEM, rp = ROT, ck, uv, userHandle, sendOrigin = HJEM } = {}) {
  const s = await kall(mf, "POST", HJEM + "/api/inn/passkey/start", { kropp: {}, origin: sendOrigin, ck });
  if (s.status !== 200) return s;
  assert.equal(s.data.rpId, ROT); assert.equal(s.data.userVerification, "required"); assert.deepEqual(s.data.allowCredentials, []);
  return kall(mf, "POST", HJEM + "/api/inn/passkey", { kropp: paastand(n, rp, s.data.challenge, origin, { uv, userHandle }), origin: sendOrigin, ck });
}

let mf;
before(() => { mf = lagMiniflare({ bindings: { PASSKEY_RP_ID: ROT, PASSKEY_ORIGINS: "https://drive.sky.test, https://ond.no, http://usikker.sky.test", OWNER_EMAILS: "sjef@test.no" } }); });
after(async () => { await mf.dispose(); });

test("universell passkey: rpId er hoveddomenet, lagres per nøkkel og vises på /konto", async () => {
  const u = "uni@test.no", n = lagNokkel();
  const { start, reg } = await registrer(mf, u, n);
  assert.equal(start.data.rp.id, ROT);
  assert.equal(start.data.authenticatorSelection.residentKey, "required");
  assert.equal(start.data.authenticatorSelection.userVerification, "required");
  assert.equal(reg.status, 200, JSON.stringify(reg.data));
  assert.equal(reg.data.passkeys[0].rpId, ROT);
  const info = await kall(mf, "GET", HJEM + "/api/hjem/konto", { bruker: u, ck: flett(start.cookies) });
  assert.equal(info.data.passkeyRot, ROT);
  assert.equal(info.data.tofa.passkeys[0].rpId, ROT);
  // uten PASSKEY_RP_ID-domenet i adressen (f.eks. det gamle domenet): vertsnavnet, som før
  const gml = await kall(mf, "POST", "http://gammel.test/api/hjem/konto/passkey/start", { bruker: "gml@test.no", kropp: { type: "passkey" } });
  assert.equal(gml.data.rp.id, "gammel.test");
  assert.equal((await kall(mf, "GET", "http://gammel.test/api/hjem/konto", { bruker: "gml@test.no" })).data.passkeyRot, null);
});

test("opphav: Cloud selv og PASSKEY_ORIGINS (https under rpId) – aldri andre underdomener eller domener", async () => {
  let i = 0;
  const prov = async (origin) => (await registrer(mf, "opphav" + i++ + "@test.no", lagNokkel(), { origin })).reg.status;
  assert.equal(await prov("https://ond.sky.test"), 400);            // underdomene som ikke er Cloud (f.eks. andres fjerntilgang)
  assert.equal(await prov("https://sky.test.ond.no"), 400);          // ser likt ut, men er et annet domene
  assert.equal(await prov("https://ond.no"), 400);                   // står i listen, men ligger ikke under rpId
  assert.equal(await prov("http://usikker.sky.test"), 400);          // http godtas ikke i listen
  assert.equal(await prov("http://hjem.sky.test.ond.no"), 400);
  assert.equal(await prov("https://drive.sky.test"), 200);           // eksplisitt i PASSKEY_ORIGINS
  assert.equal(await prov(HJEM), 200);                               // Cloud selv
  // innlogging med en signatur laget på et annet underdomene avvises, selv om rpId-en er riktig
  const n = lagNokkel(); await registrer(mf, "ond-inn@test.no", n);
  const r = await innUtenEpost(mf, n, { origin: "https://media-ond.sky.test" });   // samme rpId, men andres underdomene
  assert.equal(r.status, 401); assert.match(r.data.feil, /feil opphav/);
});

test("eldre nøkler (rpId = hjem.-adressen) virker fortsatt som bekreftelse ved siden av universelle", async () => {
  const u = "blandet@test.no", gml = lagNokkel(), ny = lagNokkel();
  // en nøkkel med rpId = vertsnavnet (slik alle nøkler ble laget før), via en Cloud uten PASSKEY_RP_ID og samme lagring
  const dir = mkdtempSync(join(tmpdir(), "skjold-pk-"));
  try {
    const a = lagMiniflare({ durableObjectsPersist: dir });
    const { reg, ck } = await registrer(a, u, gml);
    assert.equal(reg.data.passkeys[0].rpId, "hjem.sky.test");
    await a.dispose();
    const b = lagMiniflare({ durableObjectsPersist: dir, bindings: { PASSKEY_RP_ID: ROT } });
    try {
      const r2 = await registrer(b, u, ny, { ck });   // samme (bekreftede) økt
      assert.equal(r2.reg.status, 200, JSON.stringify(r2.reg.data));
      assert.deepEqual(r2.reg.data.passkeys.map((x) => x.rpId), ["hjem.sky.test", ROT]);
      // ny enhet: bekreft. Universell først, den eldre som reserve (andre)
      const ls = await kall(b, "POST", HJEM + "/api/hjem/konto/passkey/login-start", { bruker: u, kropp: {} });
      assert.equal(ls.data.rpId, ROT); assert.equal(ls.data.allowCredentials[0].id, b64u(ny.credId));
      assert.equal(ls.data.andre.rpId, "hjem.sky.test"); assert.equal(ls.data.andre.allowCredentials[0].id, b64u(gml.credId));
      // den eldre nøkkelen signerer med sin egen rpId og godtas
      const ok = await kall(b, "POST", HJEM + "/api/hjem/konto/passkey/login", { bruker: u, ck: flett(ls.cookies), kropp: paastand(gml, "hjem.sky.test", ls.data.challenge, HJEM) });
      assert.equal(ok.status, 200, JSON.stringify(ok.data));
      // men ikke med feil rpId (nøkkelen er bare for hjem.)
      const ls2 = await kall(b, "POST", HJEM + "/api/hjem/konto/passkey/login-start", { bruker: u, kropp: {} });
      assert.equal((await kall(b, "POST", HJEM + "/api/hjem/konto/passkey/login", { bruker: u, ck: flett(ls2.cookies), kropp: paastand(gml, ROT, ls2.data.challenge, HJEM) })).status, 401);
      // og den universelle virker også som bekreftelse
      const ls3 = await kall(b, "POST", HJEM + "/api/hjem/konto/passkey/login-start", { bruker: u, kropp: {} });
      assert.equal((await kall(b, "POST", HJEM + "/api/hjem/konto/passkey/login", { bruker: u, ck: flett(ls3.cookies), kropp: paastand(ny, ROT, ls3.data.challenge, HJEM) })).status, 200);
      // den eldre gir ikke innlogging uten e-post (feil rpId for den), den universelle gjør
      assert.equal((await innUtenEpost(b, gml)).status, 401);
      assert.equal((await innUtenEpost(b, ny)).status, 200);
    } finally { await b.dispose(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("innlogging med passkey uten e-postkode: bekreftet økt, identitetscookie, logg ut stopper den", async () => {
  const u = "forst@test.no", n = lagNokkel();
  await registrer(mf, u, n);
  // uten cookie: ikke innlogget
  assert.equal((await kall(mf, "GET", HJEM + "/api/hjem/meg")).status, 401);
  // feil Origin-header (et annet nettsted som poster) avvises
  assert.equal((await kall(mf, "POST", HJEM + "/api/inn/passkey/start", { kropp: {}, origin: "https://ond.no" })).status, 403);
  assert.equal((await kall(mf, "POST", HJEM + "/api/inn/passkey/start", { kropp: {} })).status, 403);
  // uten brukerverifisering (bare et trykk, ingen Face ID/PIN) holder ikke
  const uten = await innUtenEpost(mf, n, { uv: false });
  assert.equal(uten.status, 401); assert.match(uten.data.feil, /Face ID/);
  // feil userHandle (en annen konto sin) avvises
  assert.equal((await innUtenEpost(mf, n, { userHandle: b64u(sha("annen@test.no").subarray(0, 16)) })).status, 401);
  const inn = await innUtenEpost(mf, n, { userHandle: b64u(sha(u).subarray(0, 16)) });
  assert.equal(inn.status, 200, JSON.stringify(inn.data)); assert.equal(inn.data.epost, u);
  const idC = inn.cookies.find((c) => c.startsWith("__Host-skjold_id="));
  assert.ok(idC && inn.cookies.some((c) => c.startsWith("skjold_okt=")));
  const sc = inn.headers.getSetCookie().find((c) => c.startsWith("__Host-skjold_id="));
  assert.match(sc, /HttpOnly/); assert.match(sc, /Secure/); assert.match(sc, /SameSite=Lax/); assert.doesNotMatch(sc, /Domain=/i);
  const ck = flett(inn.cookies);
  const meg = await kall(mf, "GET", HJEM + "/api/hjem/meg", { ck });
  assert.equal(meg.status, 200); assert.equal(meg.data.epost, u); assert.equal(meg.data.tofaOk, true);
  const okter = await kall(mf, "GET", HJEM + "/api/hjem/konto/okter", { ck });
  assert.ok(okter.data.some((o) => o.denne && o.bekreftet && o.metode === "universell passkey"));
  // samme signatur igjen (utfordringen er brukt) avvises
  const s = await kall(mf, "POST", HJEM + "/api/inn/passkey/start", { kropp: {}, origin: HJEM });
  const p = paastand(n, ROT, s.data.challenge, HJEM);
  assert.equal((await kall(mf, "POST", HJEM + "/api/inn/passkey", { kropp: p, origin: HJEM })).status, 200);
  assert.equal((await kall(mf, "POST", HJEM + "/api/inn/passkey", { kropp: p, origin: HJEM })).status, 400);
  // en utfordring Cloud ikke har laget avvises
  assert.equal((await kall(mf, "POST", HJEM + "/api/inn/passkey", { kropp: paastand(n, ROT, b64u(randomBytes(32)), HJEM), origin: HJEM })).status, 400);
  // forfalsket identitetscookie (annen e-post, samme signatur) avvises
  const [, sid, exp, sig] = idC.split("=")[1].split(".");
  const falsk = "__Host-skjold_id=" + [b64u(Buffer.from("offer@test.no")), sid, exp, sig].join(".");
  assert.equal((await kall(mf, "GET", HJEM + "/api/hjem/meg", { ck: falsk })).status, 401);
  // «Logg ut overalt» stopper identitetscookien
  assert.equal((await kall(mf, "POST", HJEM + "/api/hjem/konto/logg-ut-overalt", { ck, kropp: {} })).status, 200);
  assert.equal((await kall(mf, "GET", HJEM + "/api/hjem/meg", { ck: idC })).status, 401);
  // ukjent passkey (ikke registrert) og fjernet passkey
  assert.equal((await innUtenEpost(mf, lagNokkel())).status, 401);
  const inn2 = await innUtenEpost(mf, n);
  const ck2 = flett(inn2.cookies);
  const id = (await kall(mf, "GET", HJEM + "/api/hjem/konto", { ck: ck2 })).data.tofa.passkeys[0].id;
  assert.equal((await kall(mf, "DELETE", HJEM + "/api/hjem/konto/passkey/" + encodeURIComponent(id), { ck: ck2 })).status, 200);
  assert.equal((await innUtenEpost(mf, n)).status, 401);
});

test("sperret konto får ikke logge inn med passkey", async () => {
  const u = "sperr@test.no", n = lagNokkel();
  await registrer(mf, u, n);
  assert.equal((await innUtenEpost(mf, n)).status, 200);
  assert.equal((await kall(mf, "POST", HJEM + "/api/valhalla/kontoer/" + encodeURIComponent(u), { bruker: "sjef@test.no", kropp: { sperret: true } })).status, 200);
  const r = await innUtenEpost(mf, n);
  assert.equal(r.status, 403); assert.match(r.data.feil, /sperret/);
});

test("Logg inn med Skjold: login_hint=passkey uten innlogging gir passkey-siden, og etter passkeyen gis koden med en gang", async () => {
  const u = "oidc-pk@test.no", n = lagNokkel();
  // en app (klient) hos eieren, laget før passkeyen (da trengs ingen bekreftelse)
  const app = await kall(mf, "POST", HJEM + "/api/hjem/konto/apper", { bruker: u, kropp: { navn: "Skjold Drive", redirects: ["https://drive.eksempel.no/api/auth/skjold/callback"] } });
  assert.equal(app.status, 201, JSON.stringify(app.data));
  const klient = app.data.klient.id;
  await registrer(mf, u, n);
  const q = new URLSearchParams({ response_type: "code", client_id: klient, redirect_uri: "https://drive.eksempel.no/api/auth/skjold/callback", scope: "openid profile email",
    state: "s1", code_challenge: b64u(sha("v".repeat(43))), code_challenge_method: "S256", login_hint: "passkey" });
  const side = await kall(mf, "GET", HJEM + "/oauth/authorize?" + q);
  assert.equal(side.status, 401);
  assert.match(side.data, /Logg inn med passkey/); assert.match(side.data, /A=1/);   // starter passkeyen med en gang
  assert.match(side.data, /Skjold Drive/); assert.match(side.data, /\/epost-inn\?neste=/);
  // uten hint: samme side, men passkeyen starter ikke av seg selv
  const q2 = new URLSearchParams(q); q2.delete("login_hint");
  assert.match((await kall(mf, "GET", HJEM + "/oauth/authorize?" + q2)).data, /A=0/);
  // passkeyen → identitetscookie → samtykke første gang → kode
  const inn = await innUtenEpost(mf, n);
  const ck = flett(inn.cookies);
  const samtykke = await kall(mf, "GET", HJEM + "/oauth/authorize?" + q, { ck });
  assert.equal(samtykke.status, 200); assert.match(samtykke.data, /vil logge deg inn/);
  const csrf = /name="csrf" value="([^"]+)"/.exec(samtykke.data)[1];
  const ja = await kall(mf, "POST", HJEM + "/oauth/authorize", { ck, origin: HJEM, form: { ...Object.fromEntries(q), csrf, svar: "ja" } });
  assert.equal(ja.status, 302); assert.match(ja.headers.get("location"), /^https:\/\/drive\.eksempel\.no\/api\/auth\/skjold\/callback\?code=/);
  // neste gang: rett tilbake med kode (ett trykk på passkeyen, ingen andre steg)
  const igjen = await kall(mf, "GET", HJEM + "/oauth/authorize?" + q, { ck });
  assert.equal(igjen.status, 302); assert.match(igjen.headers.get("location"), /code=/);
});

test("/inn: åpen videresending stoppes, innlogget sendes videre", async () => {
  const s = await kall(mf, "GET", HJEM + "/inn?neste=" + encodeURIComponent("//ond.no/x"));
  assert.equal(s.status, 200); assert.match(s.data, /const N="\/konto\/"/);
  assert.match((await kall(mf, "GET", HJEM + "/inn?neste=" + encodeURIComponent("https://ond.no"))).data, /const N="\/konto\/"/);
  assert.match((await kall(mf, "GET", HJEM + "/inn?neste=" + encodeURIComponent("/konto/</script>"))).data, /\\u003c\/script>/);
  const r = await kall(mf, "GET", HJEM + "/inn?neste=/konto/?side=sikkerhet", { bruker: "noen@test.no" });
  assert.equal(r.status, 302); assert.equal(r.headers.get("location"), "/konto/?side=sikkerhet");
  // e-postkoden: krever Access (her DEV-brukeren)
  assert.equal((await kall(mf, "GET", HJEM + "/epost-inn?neste=/konto/")).status, 401);
  assert.equal((await kall(mf, "GET", HJEM + "/epost-inn?neste=//ond.no", { bruker: "noen@test.no" })).headers.get("location"), "/konto/");
});

test("Android: bare utgivelsessertifikatet, og fortsatt krav om brukerbekreftelse", async () => {
  const host = "https://hjem.skjold-lab.com", rp = "skjold-lab.com";
  const sky = lagMiniflare({bindings:{PASSKEY_RP_ID:rp,SKJOLD_APPER:"1"}});
  try {
    const n = lagNokkel();
    const {reg} = await registrer(sky, "mobil@test.no", n, {host:"http://hjem.skjold-lab.com"});
    assert.equal(reg.status, 200);
    const origin = "android:apk-key-hash:" + b64u(Buffer.from("223d61d388dcb73a5bf3fe55299d6f8f6527c9400e6d46f7843106538b37a53a","hex"));
    async function login(app, uv) {
      const start = await kall(sky,"POST",host+"/api/inn/passkey/start",{origin:host,kropp:{}});
      return kall(sky,"POST",host+"/api/inn/passkey",{origin:host,kropp:paastand(n,rp,start.data.challenge,app,{uv})});
    }
    assert.notEqual((await login(origin + "x",true)).status,200);
    assert.notEqual((await login(origin,false)).status,200);
    assert.equal((await login(origin,true)).status,200);
  } finally { await sky.dispose(); }
});
