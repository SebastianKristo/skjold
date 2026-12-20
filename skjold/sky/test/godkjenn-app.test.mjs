// «Godkjenn innlogging» i appene: scopet skjold.godkjenn, refresh_token med rotasjon, /oauth/app/* og tilbaketrekking.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac, generateKeyPairSync } from "node:crypto";
import { lagMiniflare, B } from "./hjelp.mjs";

let mf;
const sendt = [];
before(() => {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  mf = lagMiniflare({
    bindings: { MUSIKK_APNS: JSON.stringify({ team_id: "test", key_id: "test", private_key: privateKey.export({ type: "pkcs8", format: "pem" }) }) },
    outboundService: async req => {
      if (new URL(req.url).hostname !== "api.push.apple.com") return new Response(null, { status: 404 });
      sendt.push({ emne: req.headers.get("apns-topic"), innhold: await req.json() });
      return new Response(null, { status: 200 });
    },
  });
});
after(async () => { await mf.dispose(); });

const VERIFIER = "dette-er-en-lang-og-tilfeldig-pkce-verifier-1234567890";
const CHALLENGE = Buffer.from(createHash("sha256").update(VERIFIER).digest()).toString("base64url");
const REDIR = "https://drive.eksempel.no/api/auth/skjold/callback";
const U = "godkjenn@test.no";

function totp(h32, steg = Math.floor(Date.now() / 30000)) {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; let bits = 0, v = 0; const b = [];
  for (const c of h32) { v = (v << 5) | A.indexOf(c); bits += 5; if (bits >= 8) { b.push((v >>> (bits - 8)) & 255); bits -= 8; } }
  const buf = Buffer.alloc(8); buf.writeBigUInt64BE(BigInt(steg));
  const h = createHmac("sha1", Buffer.from(b)).update(buf).digest(); const o = h[19] & 15;
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1000000).padStart(6, "0");
}
async function hent(sti, { bruker = U, metode = "GET", kropp, cookie = "", headers = {} } = {}) {
  const h = { ...(bruker ? { "x-skjold-user": bruker } : {}), ...(cookie ? { cookie } : {}), ...headers };
  if (kropp && typeof kropp !== "string") { h["content-type"] = "application/json"; kropp = JSON.stringify(kropp); }
  const r = await mf.dispatchFetch(B + sti, { method: metode, headers: h, body: kropp, redirect: "manual" });
  const tekst = await r.text();
  let data = tekst; try { data = JSON.parse(tekst); } catch { /* html */ }
  return { status: r.status, data, ck: (r.headers.get("set-cookie") || "").split(";")[0], location: r.headers.get("location") };
}
const app = (sti, at, metode = "GET", kropp) => hent(sti, { bruker: "", metode, kropp, headers: { authorization: "Bearer " + at } });

let klient, hemmelighet, tlf;
const basic = () => "Basic " + Buffer.from(klient.id + ":" + hemmelighet).toString("base64");
const token = (felt) => hent("/oauth/token", { bruker: "", metode: "POST", headers: { "content-type": "application/x-www-form-urlencoded", authorization: basic() }, kropp: new URLSearchParams(felt).toString() });

/** Logg inn i «appen» fra den bekreftede telefonen og gi tokenene. */
async function loggInn(scope = "openid profile email skjold.godkjenn") {
  const qs = new URLSearchParams({ response_type: "code", client_id: klient.id, redirect_uri: REDIR, scope, state: "s", code_challenge: CHALLENGE, code_challenge_method: "S256" });
  let r = await hent("/oauth/authorize?" + qs, { cookie: tlf });
  if (r.status === 200) {   // samtykkesiden
    const felt = Object.fromEntries([...r.data.matchAll(/name="([^"]+)" value="([^"]*)"/g)].map((m) => [m[1], m[2].replace(/&amp;/g, "&")]));
    r = await hent("/oauth/authorize", { metode: "POST", cookie: tlf, headers: { "content-type": "application/x-www-form-urlencoded", origin: B }, kropp: new URLSearchParams({ ...felt, svar: "ja" }).toString() });
  }
  assert.equal(r.status, 302, "skal sende tilbake til appen");
  const kode = new URL(r.location).searchParams.get("code");
  const t = await token({ grant_type: "authorization_code", code: kode, redirect_uri: REDIR, code_verifier: VERIFIER });
  assert.equal(t.status, 200);
  return t.data;
}

test("oppsett: konto med totrinn og en app", async () => {
  const st = await hent("/api/hjem/konto/2fa/start", { metode: "POST", kropp: {} });
  const a = await hent("/api/hjem/konto/2fa/aktiver", { metode: "POST", kropp: { kode: totp(st.data.hemmelighet) } });
  assert.equal(a.status, 200);
  tlf = a.ck;
  const lag = await hent("/api/hjem/konto/apper", { metode: "POST", cookie: tlf, kropp: { navn: "Skjold Drive", redirects: [REDIR] } });
  assert.equal(lag.status, 201);
  ({ klient, hemmelighet } = lag.data);
  const d = await hent("/.well-known/openid-configuration", { bruker: "" });
  assert.ok(d.data.scopes_supported.includes("skjold.godkjenn"));
  assert.ok(d.data.grant_types_supported.includes("refresh_token"));
});

test("samtykke for skjold.godkjenn, refresh_token og korte access_tokens", async () => {
  // en eldre innlogging uten scopet: ingen refresh_token, og /oauth/app svarer insufficient_scope
  const gml = await loggInn("openid profile email");
  assert.equal(gml.refresh_token, undefined); assert.equal(gml.expires_in, 3600);
  assert.equal((await app("/oauth/app/godkjenn", gml.access_token)).status, 403);
  // det nye scopet krever samtykke på nytt, selv om appen er godkjent fra før
  const qs = new URLSearchParams({ response_type: "code", client_id: klient.id, redirect_uri: REDIR, scope: "openid skjold.godkjenn", state: "s", code_challenge: CHALLENGE, code_challenge_method: "S256" });
  const side = await hent("/oauth/authorize?" + qs, { cookie: tlf });
  assert.equal(side.status, 200); assert.match(side.data, /godkjenne innlogginger på dine andre enheter/);
  const t = await loggInn();
  assert.match(t.refresh_token, /^skr_/); assert.equal(t.expires_in, 300);
  assert.match(t.scope, /skjold\.godkjenn/);
  const l = await hent("/api/hjem/konto/apper", { cookie: tlf });
  assert.ok(l.data.samtykker[0].scopes.includes("skjold.godkjenn"));
  assert.ok(l.data.samtykker[0].scopes.includes("profile"), "det gamle samtykket beholdes");
  // ugyldig token avvises
  assert.equal((await app("/oauth/app/godkjenn", "x.y.z")).status, 401);
  assert.equal((await hent("/oauth/app/godkjenn", { bruker: "" })).status, 401);
});

test("QR i Musikk krever kode og kan bare fullføres én gang av opprinnelig nettleser", async () => {
  const t = await loggInn();
  const nett = (sti,kropp) => hent("/api/inn/qr/"+sti,{bruker:"",metode:"POST",kropp,headers:{origin:B}});
  const {id, kode, hemmelig} = (await nett("start",{})).data;
  assert.ok(id);
  const qr = (handling,kode) => app("/oauth/app/qr", t.access_token, "POST", {id,handling,kode});
  const info = (await qr("info")).data;
  assert.ok(info.navn);
  assert.equal(new Set(info.valg).size, 3);
  assert.equal(info.valg.length, 3);
  assert.ok(info.valg.includes(kode));
  assert.ok(info.valg.every(v => /^\d{6}$/.test(v)));
  assert.deepEqual((await qr("info")).data.valg, info.valg);
  assert.equal(info.kode, undefined);
  const ny = (await nett("start", {})).data;
  const velg = (handling, kode) => app("/oauth/app/qr", t.access_token, "POST", {id: ny.id, handling, kode});
  const feil = (await velg("info")).data.valg.find(v => v !== ny.kode);
  assert.equal((await velg("godkjenn", feil)).status, 400);
  assert.equal((await velg("godkjenn", ny.kode)).status, 410);
  assert.equal((await nett("status", {id:ny.id, hemmelig:ny.hemmelig})).status, 410);
  assert.equal((await qr("godkjenn",kode)).status,200);
  assert.equal((await qr("godkjenn",kode)).status,410);
  assert.equal((await nett("fullfor",{id,hemmelig})).status,200);
  assert.equal((await nett("fullfor",{id,hemmelig})).status,410);
});

test("appen ser og godkjenner en ny innlogging; kan ikke godkjenne økten den selv kom fra", async () => {
  const t = await loggInn();
  const push = { type: "ios", token: "a".repeat(64) };
  assert.equal((await app("/oauth/app/musikk-push", "x.y.z", "POST", push)).status, 401);
  assert.equal((await app("/oauth/app/musikk-push", t.access_token, "POST", { ...push, token: "x" })).status, 400);
  assert.deepEqual((await app("/oauth/app/musikk-push", t.access_token, "POST", push)).data, { aktiv: true });
  const ny = await hent("/api/hjem/konto/godkjenn/start", { metode: "POST", kropp: {}, headers: { "user-agent": "Mozilla/5.0 (iPad) Safari/605.1" } });
  assert.equal(ny.status, 200);
  for (let i = 0; i < 50 && !sendt.length; i++) await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(sendt.length, 1);
  assert.equal(sendt[0].emne, "no.kristo.skjold.musikk");
  assert.deepEqual(sendt[0].innhold.body, { skjoldRid: ny.data.rid });
  assert.equal(sendt[0].innhold.aps.alert.title, "Godkjenn innlogging");
  const pc = ny.ck;
  assert.equal((await hent("/api/hjem/steder", { cookie: pc })).status, 401);
  const v = await app("/oauth/app/godkjenn", t.access_token);
  assert.equal(v.status, 200);
  const f = v.data.ventende.find((x) => x.rid === ny.data.rid);
  assert.ok(f, "forespørselen vises"); assert.equal(f.valg.length, 3); assert.ok(f.valg.includes(ny.data.tall)); assert.match(f.navn, /iPad/);
  assert.equal(f.tall, undefined, "det riktige tallet sendes aldri til appen");
  assert.equal((await app("/oauth/app/godkjenn/" + ny.data.rid, t.access_token, "POST", { svar: "x" })).status, 400);
  assert.equal((await app("/oauth/app/godkjenn/" + ny.data.rid, t.access_token, "POST", { svar: "ja" })).status, 400);
  const s = await app("/oauth/app/godkjenn/" + ny.data.rid, t.access_token, "POST", { svar: ny.data.tall, husk: true });
  assert.equal(s.status, 200); assert.equal(s.data.status, "godkjent");
  assert.equal((await hent("/api/hjem/steder", { cookie: pc })).status, 200);
  assert.equal((await app("/oauth/app/godkjenn/" + ny.data.rid, t.access_token, "POST", { svar: ny.data.tall })).status, 404);
  const status = await hent("/api/hjem/konto/godkjenn/status?rid=" + ny.data.rid, { cookie: pc });
  assert.match(status.ck, /^__Host-skjold-tall=/);
  const kjent = await hent("/api/hjem/konto/godkjenn/start", { metode: "POST", kropp: {}, cookie: status.ck });
  assert.equal(kjent.data.trykk, true);
  assert.equal((await app("/oauth/app/godkjenn/" + kjent.data.rid, t.access_token, "POST", { svar: "ja" })).data.status, "godkjent");
  assert.equal((await app("/oauth/app/godkjenn/" + kjent.data.rid, t.access_token, "POST", { svar: "ja" })).status, 404);
  // feil tall avviser
  const ny2 = await hent("/api/hjem/konto/godkjenn/start", { metode: "POST", kropp: {} });
  const f2 = (await app("/oauth/app/godkjenn", t.access_token)).data.ventende.find((x) => x.rid === ny2.data.rid);
  assert.equal((await app("/oauth/app/godkjenn/" + f2.rid, t.access_token, "POST", { svar: f2.valg.find((x) => x !== ny2.data.tall) })).data.status, "avvist");
  // økten appen logget inn fra (telefonen) kan ikke godkjenne seg selv via appen
  const selv = await hent("/api/hjem/konto/godkjenn/start", { metode: "POST", kropp: {}, cookie: tlf });
  assert.ok(!(await app("/oauth/app/godkjenn", t.access_token)).data.ventende.some((x) => x.rid === selv.data.rid));
  assert.equal((await app("/oauth/app/godkjenn/" + selv.data.rid, t.access_token, "POST", { svar: selv.data.tall })).status, 400);
  // aktivitetsloggen
  const akt = await hent("/api/hjem/konto/aktivitet", { cookie: tlf });
  assert.ok(akt.data.some((h) => h.type === "godkjenning" && /Skjold Drive/.test(h.tekst)));
});

test("refresh_token roteres; gjenbruk av et gammelt trekker tilbake innloggingen", async () => {
  const t = await loggInn();
  const r1 = await token({ grant_type: "refresh_token", refresh_token: t.refresh_token });
  assert.equal(r1.status, 200); assert.notEqual(r1.data.refresh_token, t.refresh_token); assert.equal(r1.data.expires_in, 300);
  assert.equal((await app("/oauth/app/godkjenn", r1.data.access_token)).status, 200);
  // forrige token i nådetiden: nytt par (svaret kan ha blitt borte)
  const r2 = await token({ grant_type: "refresh_token", refresh_token: t.refresh_token });
  assert.equal(r2.status, 200);
  // r1 sitt token er nå erstattet: brukes det, er det gjenbruk → hele innloggingen trekkes tilbake
  const r3 = await token({ grant_type: "refresh_token", refresh_token: r1.data.refresh_token });
  assert.equal(r3.status, 400); assert.equal(r3.data.error, "invalid_grant");
  assert.equal((await token({ grant_type: "refresh_token", refresh_token: r2.data.refresh_token })).status, 400);
  assert.equal((await app("/oauth/app/godkjenn", r2.data.access_token)).status, 401);
  // en annen app kan ikke bruke tokenet
  const t2 = await loggInn();
  const annen = await hent("/api/hjem/konto/apper", { metode: "POST", cookie: tlf, kropp: { navn: "Annen", redirects: [REDIR] } });
  const feilKlient = await hent("/oauth/token", { bruker: "", metode: "POST", headers: { "content-type": "application/x-www-form-urlencoded", authorization: "Basic " + Buffer.from(annen.data.klient.id + ":" + annen.data.hemmelighet).toString("base64") },
    kropp: new URLSearchParams({ grant_type: "refresh_token", refresh_token: t2.refresh_token }).toString() });
  assert.equal(feilKlient.status, 400);
  assert.equal((await token({ grant_type: "refresh_token", refresh_token: t2.refresh_token })).status, 200, "tokenet er ikke ødelagt av forsøket");
});

test("utlogging (revoke), «Fjern tilgang» og «Logg ut overalt» stopper appen", async () => {
  const a = await loggInn();
  const rv = await hent("/oauth/revoke", { bruker: "", metode: "POST", headers: { "content-type": "application/x-www-form-urlencoded", authorization: basic() }, kropp: new URLSearchParams({ token: a.refresh_token }).toString() });
  assert.equal(rv.status, 200);
  assert.equal((await app("/oauth/app/godkjenn", a.access_token)).status, 401);
  assert.equal((await token({ grant_type: "refresh_token", refresh_token: a.refresh_token })).status, 400);

  const b = await loggInn();
  assert.equal((await app("/oauth/app/godkjenn", b.access_token)).status, 200);
  await hent("/api/hjem/konto/apper/samtykke/" + klient.id, { metode: "DELETE", cookie: tlf });
  assert.equal((await app("/oauth/app/godkjenn", b.access_token)).status, 401);
  assert.equal((await token({ grant_type: "refresh_token", refresh_token: b.refresh_token })).status, 400);

  const c = await loggInn();   // samtykker på nytt
  assert.equal((await app("/oauth/app/godkjenn", c.access_token)).status, 200);
  await hent("/api/hjem/konto/logg-ut-overalt", { metode: "POST", kropp: {}, cookie: tlf });
  assert.equal((await app("/oauth/app/godkjenn", c.access_token)).status, 401);
});

test("koble til en server med kode fra appen, og grensen for svar", async () => {
  // en konto uten totrinn (økten er bekreftet med en gang)
  const u2 = "kobler@test.no";
  const lag = await hent("/api/hjem/konto/apper", { bruker: u2, metode: "POST", kropp: { navn: "Skjold Bilder", redirects: [REDIR] } });
  const k2 = lag.data;
  const qs = new URLSearchParams({ response_type: "code", client_id: k2.klient.id, redirect_uri: REDIR, scope: "openid skjold.godkjenn", state: "s", code_challenge: CHALLENGE, code_challenge_method: "S256" });
  const side = await hent("/oauth/authorize?" + qs, { bruker: u2 });
  const felt = Object.fromEntries([...side.data.matchAll(/name="([^"]+)" value="([^"]*)"/g)].map((m) => [m[1], m[2].replace(/&amp;/g, "&")]));
  const ja = await hent("/oauth/authorize", { bruker: u2, metode: "POST", cookie: side.ck, headers: { "content-type": "application/x-www-form-urlencoded", origin: B }, kropp: new URLSearchParams({ ...felt, svar: "ja" }).toString() });
  const code = new URL(ja.location).searchParams.get("code");
  const t = (await hent("/oauth/token", { bruker: "", metode: "POST", headers: { "content-type": "application/x-www-form-urlencoded", authorization: "Basic " + Buffer.from(k2.klient.id + ":" + k2.hemmelighet).toString("base64") },
    kropp: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: REDIR, code_verifier: VERIFIER }).toString() })).data;
  assert.ok(t.refresh_token);

  const start = await hent("/api/cloud/pair/start", { bruker: "", metode: "POST", kropp: { kind: "skjold-drive", name: "Drive hjemme", urls: { local: ["http://192.168.1.20:8484"] }, redirect_uris: ["http://192.168.1.20:8484/api/auth/skjold/callback"] } });
  assert.equal(start.status, 200);
  assert.equal((await app("/oauth/app/koble?kode=ABC", t.access_token)).status, 400);
  assert.equal((await app("/oauth/app/koble?kode=AAAA-AAAA", t.access_token)).status, 404);
  const info = await app("/oauth/app/koble?kode=" + start.data.user_code.toLowerCase().replace("-", ""), t.access_token);
  assert.equal(info.status, 200); assert.equal(info.data.navn, "Drive hjemme"); assert.equal(info.data.type, "Skjold Drive"); assert.equal(info.data.innlogging, true);
  const s = await app("/oauth/app/koble", t.access_token, "POST", { kode: start.data.user_code, svar: "ja" });
  assert.equal(s.status, 200); assert.equal(s.data.status, "koblet");
  const poll = await hent("/api/cloud/pair/poll", { bruker: "", metode: "POST", kropp: { device_code: start.data.device_code } });
  assert.equal(poll.status, 200); assert.match(poll.data.server_secret, /^sks_/); assert.ok(poll.data.oidc.client_id);
  assert.equal((await app("/oauth/app/koble", t.access_token, "POST", { kode: start.data.user_code, svar: "ja" })).status, 404);

  // én kode for to servere: appen får begge i `servere` og godkjenner dem med ett svar
  const flere = await hent("/api/cloud/pair/start", { bruker: "", metode: "POST", kropp: { servers: [
    { kind: "skjold-lab", name: "Skjoldlab", urls: { local: ["http://192.168.1.20:3000"] }, remote: { enabled: false } },
    { kind: "skjold-kalender", name: "Skjold Kalender", urls: { local: ["http://192.168.1.20:3000/kalender/"] }, remote: { enabled: false, path: "/kalender/" } }] } });
  const info2 = await app("/oauth/app/koble?kode=" + flere.data.user_code, t.access_token);
  assert.equal(info2.data.navn, "Skjoldlab og Skjold Kalender");
  assert.deepEqual(info2.data.servere.map((x) => x.type), ["Skjold Lab", "Skjold Kalender"]);
  assert.equal(info2.data.fjerntilgang, false);
  assert.equal((await app("/oauth/app/koble", t.access_token, "POST", { kode: flere.data.user_code, svar: "ja" })).data.status, "koblet");
  const poll2 = await hent("/api/cloud/pair/poll", { bruker: "", metode: "POST", kropp: { device_code: flere.data.device_code } });
  assert.deepEqual(poll2.data.servers.map((x) => x.kind), ["skjold-lab", "skjold-kalender"]);

  // høyst 30 svar i timen per innlogging
  let siste = 0;
  for (let i = 0; i < 30; i++) siste = (await app("/oauth/app/godkjenn/finnesikke" + i, t.access_token, "POST", { svar: 11 })).status;
  assert.equal(siste, 429);
});

test("en app en annen bruker har laget, får ikke skjold.godkjenn (heller ikke med et samtykke fra før)", async () => {
  // «ond» lager en app som kaller seg Skjold Drive, og ber «offer» logge inn med skjold.godkjenn
  const ond = "ond@test.no", offer = "offer@test.no";
  // egen IP: testen over har låst «lokal» i vernet for /oauth/app
  const IP = { "cf-connecting-ip": "203.0.113.9" };
  const app3 = (sti, at) => hent(sti, { bruker: "", headers: { ...IP, authorization: "Bearer " + at } });
  const lag = await hent("/api/hjem/konto/apper", { bruker: ond, metode: "POST", kropp: { navn: "Skjold Drive", redirects: [REDIR] } });
  assert.equal(lag.status, 201);
  const k3 = lag.data;
  const basic3 = "Basic " + Buffer.from(k3.klient.id + ":" + k3.hemmelighet).toString("base64");
  const qs = new URLSearchParams({ response_type: "code", client_id: k3.klient.id, redirect_uri: REDIR, scope: "openid email skjold.godkjenn", state: "s", code_challenge: CHALLENGE, code_challenge_method: "S256" });
  const side = await hent("/oauth/authorize?" + qs, { bruker: offer });
  assert.equal(side.status, 200);
  assert.match(side.data, /laget av en annen Skjold-bruker/);
  assert.doesNotMatch(side.data, /godkjenne innlogginger på dine andre enheter/);
  const felt = Object.fromEntries([...side.data.matchAll(/name="([^"]+)" value="([^"]*)"/g)].map((m) => [m[1], m[2].replace(/&amp;/g, "&")]));
  const ja = await hent("/oauth/authorize", { bruker: offer, metode: "POST", cookie: side.ck, headers: { "content-type": "application/x-www-form-urlencoded", origin: B }, kropp: new URLSearchParams({ ...felt, svar: "ja" }).toString() });
  assert.equal(ja.status, 302);
  const code = new URL(ja.location).searchParams.get("code");
  const t = await hent("/oauth/token", { bruker: "", metode: "POST", headers: { ...IP, "content-type": "application/x-www-form-urlencoded", authorization: basic3 },
    kropp: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: REDIR, code_verifier: VERIFIER }).toString() });
  assert.equal(t.status, 200, "innloggingen virker");
  assert.equal(t.data.refresh_token, undefined);
  assert.doesNotMatch(t.data.scope, /skjold\.godkjenn/);
  assert.equal((await app3("/oauth/app/godkjenn", t.data.access_token)).status, 403);

  // Et samtykke med skjold.godkjenn fra før regelen kom: appen kan likevel ikke godkjenne eller koble
  const reg = (await mf.getDurableObjectNamespace("REGISTER")).get((await mf.getDurableObjectNamespace("REGISTER")).idFromName("register"));
  const i = (sti, b) => reg.fetch("https://do/i" + sti, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then((r) => r.json());
  await i("/oidc/samtykke-sett", { epost: offer, klient: k3.klient.id, ja: true, scopes: ["openid", "email", "skjold.godkjenn"] });
  const rt = "skr_" + "a".repeat(48);
  await i("/oidc/rt-ny", { hash: createHash("sha256").update(rt).digest("hex"), fam: { epost: offer, klient: k3.klient.id, scopes: ["openid", "email", "skjold.godkjenn"], sid: "" }, maks: 20 });
  const r = await hent("/oauth/token", { bruker: "", metode: "POST", headers: { ...IP, "content-type": "application/x-www-form-urlencoded", authorization: basic3 },
    kropp: new URLSearchParams({ grant_type: "refresh_token", refresh_token: rt }).toString() });
  assert.equal(r.status, 200);
  assert.equal((await app3("/oauth/app/godkjenn", r.data.access_token)).status, 401);
  assert.equal((await app3("/oauth/app/koble?kode=AAAA-AAAA", r.data.access_token)).status, 401);

  // Appen offeret har laget selv, får fortsatt scopet (se testene over), og det samme gjør Skjold Lab sine apper
  const egen = await hent("/oauth/authorize?" + new URLSearchParams({ ...Object.fromEntries(qs), client_id: klient.id }), { cookie: tlf });
  assert.doesNotMatch(egen.data || "", /laget av en annen Skjold-bruker/);
});
