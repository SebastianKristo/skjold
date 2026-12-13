// Google Kalender på Skjold-kontoen: koble én gang på kontosiden, gi tjenester tilgang, og hent tilgangstokens med konto-token.
// Testen bruker et falskt Google (outboundService) og Skjoldlab-servere koblet med koblingsnøkkel.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { lagMiniflare, api, B } from "./hjelp.mjs";

const HEMMELIG = "test-okt-hemmelighet";
const b64j = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const G = { kall: [], ugyldig: false, gsub: "g-sub-1", email: "ola@gmail.com" };
const googleFalsk = async (req) => {
  const u = new URL(req.url);
  const kropp = new URLSearchParams(await req.text());
  G.kall.push({ sti: u.origin + u.pathname, kropp });
  const svar = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json" } });
  if (u.origin + u.pathname === "https://oauth2.googleapis.com/token") {
    if (kropp.get("client_secret") !== "g-hemmelig") return svar({ error: "invalid_client" }, 401);
    if (kropp.get("grant_type") === "authorization_code") {
      if (kropp.get("code") !== "google-kode" || !kropp.get("code_verifier") || kropp.get("redirect_uri") !== B + "/google/callback") return svar({ error: "invalid_grant" }, 400);
      return svar({ access_token: "at-1", expires_in: 3599, refresh_token: "rt-konto-" + G.gsub, scope: "openid email https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly",
        id_token: "x." + b64j({ sub: G.gsub, email: G.email }) + ".x" });
    }
    if (kropp.get("grant_type") === "refresh_token") {
      if (G.ugyldig || !String(kropp.get("refresh_token")).startsWith("rt-")) return svar({ error: "invalid_grant" }, 400);
      return svar({ access_token: "at-fra-" + kropp.get("refresh_token"), expires_in: 3600, scope: "openid email https://www.googleapis.com/auth/calendar.events" });
    }
  }
  if (u.origin + u.pathname === "https://oauth2.googleapis.com/revoke") return svar({});
  return svar({ error: "ukjent" }, 404);
};
let mf;
before(() => { mf = lagMiniflare({ bindings: { GOOGLE_CLIENT_ID: "g-klient.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "g-hemmelig", SESSION_SECRET: HEMMELIG }, outboundService: googleFalsk }); });
after(async () => { await mf.dispose(); });

/** Kontoens OIDC-sub, slik «Logg inn med Skjold» gir den til tjenestene (oidcSub i src/index.js). */
const subFor = (epost) => createHmac("sha256", HEMMELIG).update("oidc-sub|" + epost).digest("base64").replace(/=+$/, "").replace(/[^A-Za-z0-9]/g, "").slice(0, 32);
const CB = "https://lab.eksempel.no/api/me/skjold-konto/callback";
const lab = (navn) => ({ kind: "skjold-lab", name: navn, version: "5.10.0", port: 3000, urls: { remote: "https://lab.eksempel.no", local: ["http://192.168.1.20:3000"] }, redirect_uris: [CB] });
async function kobleLab(epost, instans, navn = "Skjoldlab") {
  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", epost, { navn: "Lab" })).data;
  const r = await mf.dispatchFetch(B + "/api/cloud/pair/auto", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + nokkel }, body: JSON.stringify({ ...lab(navn), instance_id: instans }) });
  const d = await r.json();
  return { id: d.server_id, client_id: d.oidc?.client_id, auth: "Basic " + Buffer.from(d.server_id + ":" + d.server_secret).toString("base64") };
}
const kontoToken = async (srv, kropp, auth = srv.auth) => {
  const r = await mf.dispatchFetch(B + `/api/cloud/servers/${srv.id}/google/konto-token`, { method: "POST", headers: { "content-type": "application/json", authorization: auth }, body: JSON.stringify(kropp) });
  return { status: r.status, data: await r.json() };
};
const hent = (sti, bruker) => mf.dispatchFetch(B + sti, { headers: bruker ? { "x-skjold-user": bruker } : {}, redirect: "manual" });
/** Kontosiden: «Koble til Google Kalender» → Google → /google/callback. → Location etter callback. */
async function kobleGoogle(epost, neste) {
  const s = await api(mf, "POST", "/api/hjem/konto/google/start", epost, neste ? { neste } : {});
  assert.equal(s.status, 200, JSON.stringify(s.data));
  const g = new URL(s.data.url);
  assert.equal(g.origin + g.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.equal(g.searchParams.get("redirect_uri"), B + "/google/callback");
  assert.equal(g.searchParams.get("code_challenge_method"), "S256");
  assert.equal(g.searchParams.get("access_type"), "offline");
  assert.deepEqual(g.searchParams.get("scope").split(" "), ["openid", "email", "https://www.googleapis.com/auth/calendar.events", "https://www.googleapis.com/auth/calendar.readonly"]);
  const cb = await hent(`/google/callback?state=${g.searchParams.get("state")}&code=google-kode`);
  assert.equal(cb.status, 302);
  return new URL(cb.headers.get("location"));
}

test("koble én gang på kontosiden, gi Skjoldlab tilgang og hent tokens", async () => {
  const srv = await kobleLab("ola@test.no", "ola-lab");
  const sub = subFor("ola@test.no");
  // Før kobling: consent_required med adressen til samtykkesiden
  let t = await kontoToken(srv, { sub, return_url: "https://lab.eksempel.no/api/birthdays/google/konto-callback?state=s1" });
  assert.equal(t.status, 403);
  assert.equal(t.data.error, "consent_required");
  assert.equal(t.data.connected, false);
  const samtykke = new URL(t.data.url);
  assert.equal(samtykke.origin + samtykke.pathname, B + "/google/konto");
  assert.equal(samtykke.searchParams.get("server"), srv.id);
  assert.equal(samtykke.searchParams.get("retur"), "https://lab.eksempel.no/api/birthdays/google/konto-callback?state=s1");
  // Åpen omdirigering avvises
  assert.equal((await kontoToken(srv, { sub, return_url: "https://ond.eksempel.no/x" })).status, 400);
  assert.equal((await kontoToken(srv, { sub: "" })).status, 400);
  assert.equal((await kontoToken(srv, { sub }, "Basic " + Buffer.from(srv.id + ":feil").toString("base64"))).status, 401);

  // Kontosiden: forslaget er tjenesten brukeren eier
  let k = await api(mf, "GET", "/api/hjem/konto/google", "ola@test.no");
  assert.equal(k.status, 200);
  assert.equal(k.data.klar, true);
  assert.equal(k.data.koblet, null);
  assert.deepEqual(k.data.forslag.map((x) => [x.id, x.grunn]), [[srv.id, "eier"]]);
  // Tilgang kan ikke gis før Google er koblet
  assert.equal((await api(mf, "POST", "/api/hjem/konto/google/tjenester", "ola@test.no", { server: srv.id })).status, 409);

  const tilbake = await kobleGoogle("ola@test.no");
  assert.equal(tilbake.pathname, "/konto/");
  assert.equal(tilbake.searchParams.get("side"), "google");
  assert.equal(tilbake.searchParams.get("google"), "ok");
  assert.ok(!tilbake.toString().includes("rt-konto"), "refresh-tokenet er aldri i adressen");
  k = await api(mf, "GET", "/api/hjem/konto/google", "ola@test.no");
  assert.equal(k.data.koblet.email, "ola@gmail.com");
  assert.ok(!JSON.stringify(k.data).includes("rt-konto"), "refresh-tokenet sendes aldri til nettleseren");

  // Samtykkesiden viser tjenesten, og «Gi tilgang» (samme kall som knappen gjør)
  const side = await hent(`/google/konto?server=${srv.id}&retur=${encodeURIComponent("https://lab.eksempel.no/x?state=1")}`, "ola@test.no");
  assert.equal(side.status, 200);
  const html = await side.text();
  assert.match(html, /La «Skjoldlab» bruke Google Kalender\?/);
  assert.match(html, /ola@gmail\.com/);
  assert.ok(html.includes('"R":"https://lab.eksempel.no/x?state=1"'), "returadressen er sjekket og med i siden");
  // Retur til en adresse serveren ikke har meldt, tas ikke med
  const ond = await (await hent(`/google/konto?server=${srv.id}&retur=${encodeURIComponent("https://ond.eksempel.no/x")}`, "ola@test.no")).text();
  assert.ok(ond.includes('"R":null'));
  assert.equal((await hent(`/google/konto?server=${srv.id}`, "")).status, 401, "krever innlogging");

  assert.equal((await api(mf, "POST", "/api/hjem/konto/google/tjenester", "ola@test.no", { server: srv.id })).status, 200);
  t = await kontoToken(srv, { sub });
  assert.equal(t.status, 200, JSON.stringify(t.data));
  assert.equal(t.data.access_token, "at-fra-rt-konto-g-sub-1");
  assert.equal(t.data.email, "ola@gmail.com");
  assert.equal(t.data.token_type, "Bearer");
  assert.ok(!("refresh_token" in t.data));

  // En annen server (en annen eier) får ikke tokenet, selv med riktig sub
  const annen = await kobleLab("kari@test.no", "kari-lab", "Karis lab");
  assert.equal((await kontoToken(annen, { sub })).status, 403);
  // … og Ola kan ikke gi den tilgang (verken eier, medlem eller innlogget der)
  assert.equal((await api(mf, "POST", "/api/hjem/konto/google/tjenester", "ola@test.no", { server: annen.id })).status, 403);
  assert.equal((await hent(`/google/konto?server=${annen.id}`, "ola@test.no")).status, 400);

  // Kontosiden viser tjenesten med «sist brukt»; aktivitetsloggen har hendelsene
  k = await api(mf, "GET", "/api/hjem/konto/google", "ola@test.no");
  assert.deepEqual(k.data.tjenester.map((x) => x.id), [srv.id]);
  assert.ok(k.data.tjenester[0].sist);
  assert.equal(k.data.forslag.length, 0);

  // «Fjern tilgang»: tjenesten får ikke tilgang av seg selv igjen, selv om Ola eier den
  assert.equal((await api(mf, "DELETE", "/api/hjem/konto/google/tjenester/" + srv.id, "ola@test.no")).status, 200);
  t = await kontoToken(srv, { sub });
  assert.equal(t.status, 403);
  assert.equal(t.data.connected, true);
  assert.equal((await kontoToken(srv, { sub })).status, 403, "avslått huskes");
});

/** «Logg inn med Skjold» mot serveren (OIDC-samtykket lagres i Skjold Cloud). */
async function loggInnMedSkjold(epost, srv) {
  const VERIFIER = "dette-er-en-lang-og-tilfeldig-pkce-verifier-1234567890";
  const qs = new URLSearchParams({ response_type: "code", client_id: srv.client_id, redirect_uri: CB, scope: "openid profile email", state: "s",
    code_challenge: Buffer.from(createHash("sha256").update(VERIFIER).digest()).toString("base64url"), code_challenge_method: "S256" });
  const s1 = await hent("/oauth/authorize?" + qs, epost);
  assert.equal(s1.status, 200);
  const felt = Object.fromEntries([...(await s1.text()).matchAll(/name="([^"]+)" value="([^"]*)"/g)].map((m) => [m[1], m[2].replace(/&amp;/g, "&")]));
  const ja = await mf.dispatchFetch(B + "/oauth/authorize", { method: "POST", redirect: "manual", headers: { "x-skjold-user": epost, cookie: (s1.headers.get("set-cookie") || "").split(";")[0],
    "content-type": "application/x-www-form-urlencoded", origin: B }, body: new URLSearchParams({ ...felt, svar: "ja" }).toString() });
  assert.equal(ja.status, 302);
}

test("eier: tjenesten får tilgang av seg selv, og «Fjern tilgang» huskes til brukeren gir den igjen", async () => {
  const srv = await kobleLab("eva@test.no", "eva-lab");
  const sub = subFor("eva@test.no");
  await kobleGoogle("eva@test.no");
  let t = await kontoToken(srv, { sub });
  assert.equal(t.status, 200, JSON.stringify(t.data));
  assert.equal(t.data.access_token, "at-fra-rt-konto-g-sub-1");
  let k = await api(mf, "GET", "/api/hjem/konto/google", "eva@test.no");
  assert.deepEqual(k.data.tjenester.map((x) => [x.id, x.auto]), [[srv.id, true]]);
  assert.ok(k.data.tjenester[0].sist);
  // Fjernet: ikke av seg selv igjen
  await api(mf, "DELETE", "/api/hjem/konto/google/tjenester/" + srv.id, "eva@test.no");
  t = await kontoToken(srv, { sub });
  assert.equal(t.status, 403);
  assert.equal(t.data.error, "consent_required");
  assert.equal(t.data.connected, true);
  k = await api(mf, "GET", "/api/hjem/konto/google", "eva@test.no");
  assert.deepEqual(k.data.forslag.map((x) => x.id), [srv.id], "står som forslag igjen");
  // Gir tilgang selv (samtykkesiden/kontosiden): merket slettes
  assert.equal((await api(mf, "POST", "/api/hjem/konto/google/tjenester", "eva@test.no", { server: srv.id })).status, 200);
  assert.equal((await kontoToken(srv, { sub })).status, 200);
  k = await api(mf, "GET", "/api/hjem/konto/google", "eva@test.no");
  assert.deepEqual(k.data.tjenester.map((x) => [x.id, x.auto]), [[srv.id, false]]);
  // Fjernet og gitt på nytt, så fjernet igjen: avslått på nytt
  await api(mf, "DELETE", "/api/hjem/konto/google/tjenester/" + srv.id, "eva@test.no");
  assert.equal((await kontoToken(srv, { sub })).status, 403);
});

test("logget inn med Skjold gir ikke kalenderen av seg selv: tjenesten må få et ja på samtykkesiden", async () => {
  const srv = await kobleLab("eier3@test.no", "eier3-lab", "Hyttelab");
  const sub = subFor("jon@test.no");
  await kobleGoogle("jon@test.no");
  let t = await kontoToken(srv, { sub });
  assert.equal(t.status, 403, "verken eier eller innlogget");
  assert.equal(t.data.connected, true);
  await loggInnMedSkjold("jon@test.no", srv);
  // Innloggingen gir navn og e-post, ikke Google Kalender: fortsatt samtykke
  t = await kontoToken(srv, { sub });
  assert.equal(t.status, 403, JSON.stringify(t.data));
  assert.equal(t.data.error, "consent_required");
  assert.equal(t.data.connected, true);
  let k = await api(mf, "GET", "/api/hjem/konto/google", "jon@test.no");
  assert.deepEqual(k.data.tjenester, []);
  assert.deepEqual(k.data.forslag.map((x) => [x.id, x.grunn]), [[srv.id, "innlogget"]]);
  // Brukeren sier ja selv: da virker det
  assert.equal((await api(mf, "POST", "/api/hjem/konto/google/tjenester", "jon@test.no", { server: srv.id })).status, 200);
  t = await kontoToken(srv, { sub });
  assert.equal(t.status, 200, JSON.stringify(t.data));
  k = await api(mf, "GET", "/api/hjem/konto/google", "jon@test.no");
  assert.deepEqual(k.data.tjenester.map((x) => [x.id, x.auto]), [[srv.id, false]]);
  // Uten Google på kontoen: fortsatt connected:false
  const t2 = await kontoToken(srv, { sub: subFor("uten@test.no") });
  assert.equal(t2.status, 403);
  assert.equal(t2.data.connected, false);
});

test("en eldre tilgang som kom av seg selv til en tjeneste andre eier, gjelder ikke lenger", async () => {
  const srv = await kobleLab("eier4@test.no", "eier4-lab", "Naboens lab");
  const sub = subFor("kari@test.no");
  await kobleGoogle("kari@test.no");
  await loggInnMedSkjold("kari@test.no", srv);
  // Slik eldre versjoner lagret den: tilgang med auto, uten at Kari eier serveren
  const reg = (await mf.getDurableObjectNamespace("REGISTER")).get((await mf.getDurableObjectNamespace("REGISTER")).idFromName("register"));
  const i = (sti, b) => reg.fetch("https://do/i" + sti, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then((r) => r.json());
  const rec = (await i("/google/hent", { nokkel: "ga:" + sub })).verdi;
  await i("/google/sett", { nokkel: "ga:" + sub, verdi: { ...rec, tjenester: { [srv.id]: { navn: "Naboens lab", gitt: 1, auto: true } } } });
  let t = await kontoToken(srv, { sub });
  assert.equal(t.status, 403, JSON.stringify(t.data));
  assert.equal(t.data.error, "consent_required");
  const k = await api(mf, "GET", "/api/hjem/konto/google", "kari@test.no");
  assert.deepEqual(k.data.tjenester, [], "vises ikke som gitt");
  assert.ok(k.data.forslag.some((x) => x.id === srv.id), "står som forslag");
  // Et ja fra Kari gjør den til en vanlig tilgang
  assert.equal((await api(mf, "POST", "/api/hjem/konto/google/tjenester", "kari@test.no", { server: srv.id })).status, 200);
  t = await kontoToken(srv, { sub });
  assert.equal(t.status, 200, JSON.stringify(t.data));
});

test("tjenester brukeren har logget inn på med Skjold kan få tilgang", async () => {
  const srv = await kobleLab("eier2@test.no", "eier2-lab", "Familielab");
  assert.ok(srv.client_id);
  // Per er ikke eier. Før innlogging med Skjold: avvist
  await kobleGoogle("per@test.no");
  assert.equal((await api(mf, "POST", "/api/hjem/konto/google/tjenester", "per@test.no", { server: srv.id })).status, 403);
  await loggInnMedSkjold("per@test.no", srv);
  const k = await api(mf, "GET", "/api/hjem/konto/google", "per@test.no");
  assert.deepEqual(k.data.forslag.map((x) => [x.id, x.grunn]), [[srv.id, "innlogget"]]);
  assert.equal((await api(mf, "POST", "/api/hjem/konto/google/tjenester", "per@test.no", { server: srv.id })).status, 200);
  const t = await kontoToken(srv, { sub: subFor("per@test.no") });
  assert.equal(t.status, 200, JSON.stringify(t.data));
});

test("samtykkesiden kan koble Google først og kommer tilbake til seg selv", async () => {
  const srv = await kobleLab("lise@test.no", "lise-lab");
  const html = await (await hent(`/google/konto?server=${srv.id}`, "lise@test.no")).text();
  assert.match(html, /Koble til Google Kalender/);
  const tilbake = await kobleGoogle("lise@test.no", `/google/konto?server=${srv.id}`);
  assert.equal(tilbake.pathname, "/google/konto");
  assert.equal(tilbake.searchParams.get("server"), srv.id);
  // Åpen videresending via neste er ikke mulig
  const s = await api(mf, "POST", "/api/hjem/konto/google/start", "lise@test.no", { neste: "https://ond.eksempel.no/" });
  const cb = await hent(`/google/callback?state=${new URL(s.data.url).searchParams.get("state")}&code=google-kode`);
  assert.equal(new URL(cb.headers.get("location")).origin, B);
});

test("trukket tilgang i Google og «Koble fra»", async () => {
  G.gsub = "g-sub-nina";   // egen Google-konto (de andre kontoene i testen bruker g-sub-1)
  const srv = await kobleLab("nina@test.no", "nina-lab");
  const sub = subFor("nina@test.no");
  await kobleGoogle("nina@test.no");
  await api(mf, "POST", "/api/hjem/konto/google/tjenester", "nina@test.no", { server: srv.id });
  G.ugyldig = true;
  let t = await kontoToken(srv, { sub });
  G.ugyldig = false;
  assert.equal(t.status, 400);
  assert.equal(t.data.error, "invalid_grant");
  t = await kontoToken(srv, { sub });
  assert.equal(t.status, 403);
  assert.equal(t.data.connected, false, "koblingen er glemt");

  // Koble til igjen (tilgangen må gis på nytt), så «Koble fra»: trekkes tilbake hos Google
  await kobleGoogle("nina@test.no");
  await api(mf, "POST", "/api/hjem/konto/google/tjenester", "nina@test.no", { server: srv.id });
  assert.equal((await kontoToken(srv, { sub })).status, 200);
  G.kall.length = 0;
  assert.equal((await api(mf, "DELETE", "/api/hjem/konto/google", "nina@test.no")).status, 200);
  assert.ok(G.kall.some((k) => k.sti === "https://oauth2.googleapis.com/revoke" && k.kropp.get("token") === "rt-konto-g-sub-nina"));
  assert.equal((await kontoToken(srv, { sub })).data.connected, false);
  G.gsub = "g-sub-1";
});

test("samme Google-konto i en serverkobling og på kontoen: den ene trekker ikke tilbake den andre", async () => {
  G.gsub = "g-sub-delt";
  try {
    const srv = await kobleLab("tor@test.no", "tor-lab");
    const megler = (metode, hva, kropp) => mf.dispatchFetch(B + `/api/cloud/servers/${srv.id}/google/${hva}`, { method: metode, headers: { "content-type": "application/json", authorization: srv.auth }, body: JSON.stringify(kropp) }).then((r) => r.json());
    // Serverkobling (megleren) med samme Google-konto
    const s = await megler("POST", "start", { return_url: "https://lab.eksempel.no/cb", scopes: ["openid", "https://www.googleapis.com/auth/calendar.events"] });
    const cb = await hent(`/google/callback?state=${new URL(s.url).searchParams.get("state")}&code=google-kode`);
    const { refresh_handle } = await megler("POST", "claim", { code: new URL(cb.headers.get("location")).searchParams.get("google_code") });
    await kobleGoogle("tor@test.no");
    // «Koble fra» på kontoen: serverkoblingen bruker samme Google-konto, så tilgangen trekkes ikke tilbake hos Google
    G.kall.length = 0;
    await api(mf, "DELETE", "/api/hjem/konto/google", "tor@test.no");
    assert.ok(!G.kall.some((k) => k.sti === "https://oauth2.googleapis.com/revoke"), "serverkoblingen ville sluttet å virke");
    // Omvendt: serverkoblingen fjernes mens kontoen er koblet → ingen tilbaketrekking
    await kobleGoogle("tor@test.no");
    G.kall.length = 0;
    await megler("DELETE", refresh_handle.split(".")[0], { refresh_handle });
    assert.ok(!G.kall.some((k) => k.sti === "https://oauth2.googleapis.com/revoke"), "kontokoblingen ville sluttet å virke");
    // Nå er kontoen alene om Google-kontoen: «Koble fra» trekker tilbake
    await api(mf, "DELETE", "/api/hjem/konto/google", "tor@test.no");
    assert.ok(G.kall.some((k) => k.sti === "https://oauth2.googleapis.com/revoke"));
  } finally { G.gsub = "g-sub-1"; }
});

test("serveren kobles fra: tilgangen forsvinner fra kontoen", async () => {
  const srv = await kobleLab("siv@test.no", "siv-lab");
  await kobleGoogle("siv@test.no");
  await api(mf, "POST", "/api/hjem/konto/google/tjenester", "siv@test.no", { server: srv.id });
  assert.equal((await mf.dispatchFetch(B + `/api/cloud/servers/${srv.id}`, { method: "DELETE", headers: { authorization: srv.auth } })).status, 200);
  const k = await api(mf, "GET", "/api/hjem/konto/google", "siv@test.no");
  assert.equal(k.data.tjenester.length, 0);
});
