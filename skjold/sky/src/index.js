import { pakkepost, ryddPakker } from "./pakkepost.js";
import { postkasse, ryddPost } from "./finanspost.js";
import { bekreftStil, qrRamme, qrFakta } from "./bekreft.js";
import { gyldigPush, sattOpp, sendPush } from "./musikkpush.js";
import { qrPath } from "./qr.js";
import { fjordSide } from "./fjord.js";
// Skjold-hjem – sky-relé for Skjold-enheter (Cloudflare Worker + Durable Objects).
// Kontrakt: docs/SKJOLD_HJEM.md. Ingen byggesteg: ren JavaScript (ES-moduler).
//
//  Worker (fetch)        – ruting, brukerinnlogging (Cloudflare Access), web-UI (statiske filer)
//  Sted   (DO per sted)  – stedets data, enhetsnøkler, koblingskoder, WebSocket til enhetene, relé, aktiv hovedenhet
//  Konto  (DO per e-post) – brukerens liste over steder
//  Koder  (DO «koder»)   – liten indeks kode → sted, så /enhet/kobl finner stedet fra koden
import { DurableObject } from "cloudflare:workers";
import { hjerteslagEndret, HJERTESLAG_LAGRE_SEK } from "./hjerteslag.js";
import { connect } from "cloudflare:sockets";
import * as post from "./post.js";
import * as webpush from "./webpush.js";

// Høyst så mange innloggingsadresser (redirect-URI-er) per tjeneste. Skjold Drive alene har ti app-adresser
// (Drive, Kontor, Dokument, Regneark og Presentasjon, med og uten -desktop) i tillegg til serveradressene.
const MAKS_REDIRECTS = 32;

const KODE_TEGN = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // uten I, O, 0, 1
const KODE_TTL_MS = 10 * 60 * 1000;
// Automatisk innmelding av nye enheter på LAN-et: første forsøk straks, deretter dobles pausen opp til et døgn
const INVITER_PAUSE_MS = KODE_TTL_MS;
const INVITER_MAKS_PAUSE_MS = 24 * 60 * 60 * 1000;
const INVITER_PER_RUNDE = 3;
const RELE_TIMEOUT_MS = 25 * 1000;
const STALE_MS = 45 * 1000;
// Alarmen i Sted vekker objektet. Hver oppvåkning holder det i minnet en stund, og det er den tiden gratisplanen
// teller (Durable Objects-varighet per døgn). Enhetene pinger selv hvert 20. s, og det besvares uten å vekke objektet
// (setWebSocketAutoResponse), så uten SSE-strømmer holder det å sjekke hvem som er borte annethvert minutt.
const ALARM_MS = 30 * 1000;            // med åpne SSE-strømmer: hold-i-live før Cloudflare stenger dem (100 s)
const ALARM_LEDIG_MS = 2 * 60 * 1000;  // bare enheter: se etter enheter som har gått
const PING = '{"t":"ping"}';
const PONG = '{"t":"pong"}';

// ---------- små hjelpere ----------
const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", ...headers },
  });
const feil = (status, melding) => json({ feil: melding }, status);

function tilfeldig(n, alfabet) {
  const b = crypto.getRandomValues(new Uint8Array(n));
  let s = "";
  for (const x of b) s += alfabet[x % alfabet.length]; // 256 % 32 == 0 ⇒ ingen skjevhet for 32-tegns alfabet
  return s;
}
const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join("");
function privatIp(ip) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(ip || ""));
  if (!m || m.slice(1).some((x) => +x > 255)) return false;
  const [a, b] = [+m[1], +m[2]];
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

async function sha256hex(s) {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
}
function likTid(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
function tilB64(buf) {
  const u = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}
function fraB64(s) {
  const bin = atob(s);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}
function b64urlTilBytes(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  return fraB64(s);
}
const nyId = (prefiks) => prefiks + tilfeldig(10, "abcdefghijklmnopqrstuvwxyz234567");
/** Tilfeldig heltall i [fra, til] fra crypto (ikke Math.random). */
function tilfeldigTall(fra, til) {
  const spenn = til - fra + 1, grense = Math.floor(0x100000000 / spenn) * spenn;
  const b = new Uint32Array(1);
  do crypto.getRandomValues(b); while (b[0] >= grense);
  return fra + (b[0] % spenn);
}

/**
 * Adresser Workeren selv henter (statussjekken): bare https til offentlige navn og IP-er. Ikke localhost, lokale navn
 * (.local, .lan, .internal …), private/CGNAT/lenkelokale IPv4 (også 169.254.169.254, metadata), IPv6-literaler eller
 * Cloud selv. URL-parseren gjør om 0x7f.1 o.l. til vanlig IPv4 før sjekken.
 */
export function offentligHttps(u, egenVert = "") {
  let x;
  try { x = new URL(String(u)); } catch { return false; }
  if (x.protocol !== "https:" || x.username || x.password) return false;
  const h = x.hostname.toLowerCase().replace(/\.$/, "");
  if (!h || h.includes(":") || h.startsWith("[") || !h.includes(".") || h === String(egenVert).toLowerCase()) return false;
  if (/(^|\.)(localhost|local|lan|internal|intranet|home\.arpa|corp|private|test|invalid)$/.test(h)) return false;
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h);
  if (m) {
    const [a, b2] = [+m[1], +m[2]];
    if (a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b2 >= 64 && b2 <= 127) || (a === 169 && b2 === 254)
      || (a === 172 && b2 >= 16 && b2 <= 31) || (a === 192 && b2 === 168) || (a === 192 && b2 === 0 && +m[3] === 0) || (a === 198 && (b2 === 18 || b2 === 19))) return false;
  }
  return true;
}

// ---------- sikkerhetshoder (se SIKKERHET.md) ----------
// Sidene Workeren lager selv (innlogging, samtykke, /koble …) får en streng CSP med nonce: bare våre egne <script>.
// Web-appen (statiske filer, også _headers i skjold/app/public) har innebygde skript og trenger 'unsafe-inline'.
const HSTS = "max-age=31536000; includeSubDomains";
const CSP_SIDE = (nonce) => `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'`;
const CSP_APP = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; connect-src 'self' https: wss:; worker-src 'self' blob:; frame-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";
const RELE_HODER = { "content-security-policy": "sandbox; default-src 'none'; frame-ancestors 'none'", "x-content-type-options": "nosniff", "x-frame-options": "DENY" };
const PERM_SIDE ="camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), publickey-credentials-get=(self), publickey-credentials-create=(self)";
const PERM_APP = "camera=(self), microphone=(self), geolocation=(self), payment=(), usb=(), serial=()";
const sikkerhetHoder = (csp, perm, referrer = "no-referrer") => ({ "content-security-policy": csp, "strict-transport-security": HSTS,
  "x-content-type-options": "nosniff", "x-frame-options": "DENY", "referrer-policy": referrer, "permissions-policy": perm });
/**
 * Origin-hodet på et skjema (POST). Med «Referrer-Policy: no-referrer» sender Firefox (og spesifikasjonen) «null»
 * også fra vår egen side. Da brukes Sec-Fetch-Site i stedet, som før når hodet mangler.
 */
const skjemaOpphav = (req) => { const o = req.headers.get("origin"); return o && o !== "null" ? o : null; };
/** HTML fra web-appen (ASSETS): legg på hodene hvis de mangler. Andre filtyper får bare nosniff og HSTS. */
function medAppHoder(r) {
  const ny = new Response(r.body, r);
  const hoder = /text\/html/i.test(ny.headers.get("content-type") || "") ? sikkerhetHoder(CSP_APP, PERM_APP, "strict-origin-when-cross-origin")
    : { "x-content-type-options": "nosniff", "strict-transport-security": HSTS };
  for (const [k, v] of Object.entries(hoder)) if (!ny.headers.has(k)) ny.headers.set(k, v);
  return ny;
}

/**
 * CSRF-vern for kall med cookies som endrer noe (/api/hjem, /api/valhalla): Origin må være Cloud selv, en adresse i
 * TILLATTE_OPPHAV, eller en lokal adresse (web-UI-et på en Skjold-enhet, appene: localhost, capacitor://localhost).
 * Underdomener av hoveddomenet godtas ikke: fjerntilgangen gir dem ut til andres servere. Uten Origin (eldre klienter,
 * appene) godtas kallet bare når nettleseren ikke sier at det kommer fra et annet nettsted (Sec-Fetch-Site).
 */
export function opphavOk(req, url, env = {}) {
  const o = req.headers.get("origin");
  if (!o) return !/^(cross-site|same-site)$/i.test(req.headers.get("sec-fetch-site") || "");
  if (o === url.origin) return true;
  if (String(env.TILLATTE_OPPHAV || "").split(/[,\s]+/).filter(Boolean).includes(o)) return true;
  let u;
  try { u = new URL(o); } catch { return false; }
  if (u.protocol === "capacitor:" || u.protocol === "ionic:") return u.hostname === "localhost";
  if (!/^https?:$/.test(u.protocol)) return false;
  const h = u.hostname.replace(/^\[|\]$/g, "");
  return h === "localhost" || h === "::1" || /^127\./.test(h) || privatIp(h) || /\.local$/i.test(h);
}

// ---------- vern mot gjetting og skannere (alle innloggingslignende stier) ----------
// Mislykkede forsøk telles per IP (hash) og per konto i registeret. Over grensen i vinduet låses nøkkelen: 1 minutt,
// så dobbelt så lenge for hver ny låsing (IP høyst et døgn, konto høyst en time, så ingen kan stenge andre ute lenge).
// Etter et døgn uten låsing begynner det på nytt. Hver låsing logges i Valhalla (vern_sperret).
const VERN = { ip: { grense: 20, vindu: 900, maks: 86400 }, konto: { grense: 10, vindu: 900, maks: 3600 } };
const ipNokkel = async (req) => "ip:" + (await sha256hex("skjold-ip:" + (req.headers.get("cf-connecting-ip") || "lokal"))).slice(0, 40);
async function vernNokler(req, konto) {
  const n = [await ipNokkel(req)];
  if (konto) n.push("konto:" + String(konto).toLowerCase().slice(0, 200));
  return n;
}
const tidTekst = (sek) => (sek < 90 ? "ett minutt" : sek < 5400 ? Math.ceil(sek / 60) + " minutter" : Math.ceil(sek / 3600) + " timer");
/** Er IP-en (eller kontoen) låst? Gir 429-svaret som skal sendes, ellers null. `lag(tekst)` lager svaret (standard {feil}). */
async function vernSjekk(env, req, { konto, lag } = {}) {
  let r;
  try { r = await (await intern(registerStub(env), "/vern/sjekk", { nokler: await vernNokler(req, konto) })).json(); } catch { return null; }
  if (!r.laast) return null;
  const sek = Math.max(1, r.til - Math.floor(Date.now() / 1000));
  const tekst = "for mange mislykkede forsøk – prøv igjen om " + tidTekst(sek);
  const svar = lag ? lag(tekst) : feil(429, tekst);
  const ny = new Response(svar.body, svar);
  ny.headers.set("retry-after", String(sek));
  return ny;
}
/** Registrer et mislykket forsøk. Låses noe nå, logges det (uten hemmeligheter). */
async function vernFeil(env, req, rute, konto) {
  try {
    const r = await (await intern(registerStub(env), "/vern/feil", { nokler: await vernNokler(req, konto) })).json();
    for (const l of r.laast || []) {
      console.log(`Vern: ${l.nokkel.startsWith("konto:") ? "konto" : "IP"} låst i ${l.sek} s etter mislykkede forsøk (${rute})`);
      await logg(env, "vern_sperret", l.nokkel.startsWith("konto:") ? l.nokkel.slice(6) : "", { ...kilde(req), tekst: `${rute}: ${l.nokkel.startsWith("konto:") ? "kontoen" : "IP-en"} er låst i ${tidTekst(l.sek)}` });
    }
  } catch { /* vernet skal aldri stoppe svaret */ }
}
/** Kjør `f` bak vernet: avvis når låst, og tell svarene `erFeil(status)` som mislykkede forsøk. */
async function bakVern(env, req, rute, f, { konto, lag, erFeil = (s) => s === 401 } = {}) {
  const laast = await vernSjekk(env, req, { konto, lag });
  if (laast) return laast;
  const r = await f();
  if (erFeil(r.status)) await vernFeil(env, req, rute, konto);
  return r;
}

// ---------- brukerinnlogging ----------
let certsCache = { url: "", t: 0, keys: [] };

function teamUrl(team) {
  let t = String(team).trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  if (!t.includes(".")) t += ".cloudflareaccess.com";
  return "https://" + t;
}

async function hentCerts(url, tving = false) {
  if (!tving && certsCache.url === url && Date.now() - certsCache.t < 10 * 60 * 1000) return certsCache.keys;
  const r = await fetch(url);
  if (!r.ok) throw new Error("certs " + r.status);
  const keys = (await r.json()).keys || [];
  certsCache = { url, t: Date.now(), keys };
  return keys;
}

function cookie(req, navn) {
  for (const del of (req.headers.get("cookie") || "").split(";")) {
    const [k, ...v] = del.trim().split("=");
    if (k === navn) return v.join("=");
  }
  return "";
}

/** Verifiser Cloudflare Access-JWT (RS256) mot teamets nøkler. Gir e-post eller null. */
export async function verifiserAccess(req, env) {
  const tok = req.headers.get("cf-access-jwt-assertion") || cookie(req, "CF_Authorization");
  if (!tok) return null;
  const deler = tok.split(".");
  if (deler.length !== 3) return null;
  let hode, last;
  try {
    hode = JSON.parse(new TextDecoder().decode(b64urlTilBytes(deler[0])));
    last = JSON.parse(new TextDecoder().decode(b64urlTilBytes(deler[1])));
  } catch {
    return null;
  }
  if (hode.alg !== "RS256") return null;
  const team = teamUrl(env.ACCESS_TEAM_DOMAIN);
  const url = team + "/cdn-cgi/access/certs";
  let keys = await hentCerts(url);
  let jwk = keys.find((k) => k.kid === hode.kid);
  if (!jwk) {
    keys = await hentCerts(url, true); // nøkkelrotasjon
    jwk = keys.find((k) => k.kid === hode.kid);
  }
  if (!jwk) return null;
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    b64urlTilBytes(deler[2]),
    new TextEncoder().encode(deler[0] + "." + deler[1]),
  );
  if (!ok) return null;
  const aud = Array.isArray(last.aud) ? last.aud : [last.aud];
  if (!aud.includes(env.ACCESS_AUD)) return null;
  const naa = Math.floor(Date.now() / 1000);
  if (typeof last.exp !== "number" || last.exp < naa) return null;
  if (typeof last.nbf === "number" && last.nbf > naa + 60) return null;
  if (last.iss && last.iss !== team) return null;
  const epost = String(last.email || "").toLowerCase();
  return epost || null;
}

/**
 * Hvem er brukeren? Først Access (e-postkoden), så Skjold-innloggingen med universell passkey (__Host-skjold_id).
 * Access-JWT når ACCESS_TEAM_DOMAIN + ACCESS_AUD er satt; ellers bare med DEV_INSECURE=1.
 */
async function bruker(req, env) {
  const e = (await accessBruker(req, env)) || (await idBruker(req, env));
  if (e && kreverGodkjenning(env) && !eierListe(env).includes(e)) {
    const k = await (await intern(registerStub(env), "/bruker-les", {epost:e})).json();
    if (!k.godkjent || k.sperret) return null;
  }
  return e;
}
async function accessBruker(req, env) {
  if (env.ACCESS_TEAM_DOMAIN && env.ACCESS_AUD) {
    try {
      return await verifiserAccess(req, env);
    } catch (e) {
      console.log("Access-verifisering feilet", String(e));
      return null;
    }
  }
  // Bare lokalt (http): står DEV_INSECURE ved en feil på i produksjon (https), godtas ikke headeren.
  if (String(env.DEV_INSECURE || "") === "1" && new URL(req.url).protocol === "http:") {
    const e = req.headers.get("x-skjold-user") || req.headers.get("cf-access-authenticated-user-email");
    return e ? e.trim().toLowerCase() : null;
  }
  return null;
}

// ---------- Worker ----------
const stedStub = (env, id) => env.STED.get(env.STED.idFromName(id));
const kontoStub = (env, epost) => env.KONTO.get(env.KONTO.idFromName(epost));
const koderStub = (env) => env.KODER.get(env.KODER.idFromName("koder"));
const hoyttalerStub = (env) => env.HOYTTALERE.get(env.HOYTTALERE.idFromName("hoyttalere"));
const delingStub = (env) => env.DELINGER.get(env.DELINGER.idFromName("delinger"));
const registerStub = (env) => env.REGISTER.get(env.REGISTER.idFromName("register"));
const intern = (stub, sti, data) =>
  stub.fetch("https://do/i" + sti, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data ?? {}) });

async function lesJson(req) {
  try {
    return await req.json();
  } catch {
    return {};
  }
}

const LANDING = `<!doctype html><html lang="nb"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Skjold-hjem</title><body style="font-family:system-ui;margin:2rem;max-width:40rem">
<h1>Skjold-hjem</h1><p>Sky-reléet kjører, men web-UI-et er ikke lagt ut ennå (bygg <code>skjold/app</code> før <code>wrangler deploy</code>).</p>
<p>API: <a href="/api/hjem/steder">/api/hjem/steder</a></p></body></html>`;

/**
 * En feil ingen fanget (f.eks. når Cloudflare-kvoten for Durable Objects er brukt opp for døgnet): en norsk side
 * eller JSON i stedet for Cloudflares «Error 1101». Feilen logges (Workers Logs), men vises aldri til brukeren.
 */
export function uventetFeil(req, e) {
  const tekst = String((e && e.message) || e || "");
  console.log("uventet feil", req.method, new URL(req.url).pathname, String((e && e.stack) || tekst));
  const kvote = /exceeded|limit|overloaded/i.test(tekst);
  const melding = kvote ? "Skjold-hjem har for mye å gjøre akkurat nå. Prøv igjen om litt." : "Noe gikk galt hos Skjold-hjem. Prøv igjen om litt.";
  const hoder = { "cache-control": "no-store", "retry-after": "300" };
  const vilHtml = req.method === "GET" && /text\/html/.test(req.headers.get("accept") || "") && !new URL(req.url).pathname.startsWith("/api/");
  if (!vilHtml) return new Response(JSON.stringify({ feil: melding }), { status: 503, headers: { ...hoder, "content-type": "application/json; charset=utf-8" } });
  const html = `<!doctype html><html lang="nb"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Skjold-hjem</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0B0B0C;color:#f2f2ee;font:16px/1.5 Sora,system-ui,sans-serif">
<main style="max-width:28rem;padding:2rem"><p style="font:600 12px 'IBM Plex Mono',monospace;letter-spacing:.12em;color:#D9A441">SKJOLD-HJEM</p>
<h1 style="font-size:1.6rem;margin:.2rem 0 1rem">Det gikk ikke akkurat nå</h1><p>${melding}</p>
<p><a href="" style="color:#F0C46A">Prøv igjen</a></p></main></body></html>`;
  return new Response(html, { status: 503, headers: { ...hoder, "content-type": "text/html; charset=utf-8" } });
}

// /api/stack/* er det samme som /api/hjem/stack/*, men med CORS for Stack-ene på Skjold-adressene (stackCors).
export default {
  async fetch(req, env, ctx) {
    try {
      if (!new URL(req.url).pathname.startsWith("/api/stack/")) return await hoved.fetch(req, env, ctx);
      return stackCors(req, env, req.method === "OPTIONS" ? new Response(null, { status: 204 }) : await hoved.fetch(req, env, ctx));
    } catch (e) {
      return uventetFeil(req, e);
    }
  },
  // Cron (wrangler.toml [triggers]): statussjekken av tunnelene, varsler og e-postsammendrag
  async scheduled(ev, env, ctx) { ctx.waitUntil(cronRunde(env, ev).catch((e) => console.log("cron", String(e && e.stack || e)))); },
};
/** Én cron-runde. Tiden er cron-ens planlagte tid (scheduledTime), så rundene blir like selv om de starter litt sent. */
async function cronRunde(env, ev) {
  const naa = Math.floor(((ev && ev.scheduledTime) || Date.now()) / 1000);
  const r = await statusRunde(env, naa);
  r.varsler = await statusVarsler(env, r.endringer);
  r.sammendrag = await varselSammendrag(env, naa);
  return r;
}
const hoved = {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const p = url.pathname;

    // App-lenker (universal links og App Links) for *.skjold-lab.com. Workeren har egne ruter for akkurat disse to stiene på
    // rotdomenet (wrangler.toml), fordi iOS og Android henter filene derfra når appene bruker jokertegn. Se appLenkerSvar.
    if ((p === AASA_STI || p === ASSETLINKS_STI) && (req.method === "GET" || req.method === "HEAD")) return appLenkerSvar(env, p, url.hostname);

    // --- enheter (utenom Access, egen nøkkel) ---
    if (p === "/enhet/kobl" && req.method === "POST") {
      // Koblingskoden (6 tegn) kan gjettes uten vern: feil koder telles per IP
      return bakVern(env, req, "enhet/kobl", async () => {
        const b = await lesJson(req);
        const kode = String(b.kode || "").trim().toUpperCase().replace(/[\s-]/g, "");
        const id = String(b.id || "").trim();
        if (!/^[A-Z0-9]{6}$/.test(kode) || !id || id.length > 64) return feil(400, "kode og id må oppgis");
        const r = await intern(koderStub(env), "/los", { kode });
        if (!r.ok) return feil(404, "ukjent eller utløpt kode");
        const { sted } = await r.json();
        return intern(stedStub(env, sted), "/kobl", { kode, id, navn: b.navn, produkt: b.produkt });
      }, { erFeil: (s) => s === 404 });
    }
    if (p === "/enhet/oppdag" && req.method === "POST") {
      // En Skjold som ikke er med i et hjem melder fra (id + egen LAN-adresse). Lagres kort per internettlinje (hash av
      // offentlig IP). En enhet i et hjem på samme linje leverer så en koblingskode til den over LAN-et (inviterNye) –
      // at den når den lokale adressen, viser at de står på samme nett. Ingenting kobles uten den leveransen.
      const b = await lesJson(req);
      const id = String(b.id || "").trim();
      const ip = String(b.meg?.ip || "");
      if (!id || id.length > 64 || !/^[\w.-]+$/.test(id) || !privatIp(ip)) return feil(400, "id og privat LAN-adresse må oppgis");
      const linje = await sha256hex("skjold-linje:" + (req.headers.get("cf-connecting-ip") || "lokal"));
      await intern(registerStub(env), "/oppdag-sett", { linje, enhet: { id, ip, port: Math.max(1, Math.min(65535, parseInt(b.meg?.port, 10) || 8765)),
        navn: String(b.navn || "").slice(0, 60), produkt: String(b.produkt || "").slice(0, 20) } });
      return json({ ok: true });
    }
    if (p === "/enhet/sync") {
      // Skjold Cloud: ende-til-ende-krypterte blobs (favoritter, rutiner, innstillinger …) per konto (stedets eier).
      // Skyen ser aldri innholdet – bare navn på delen, versjon, størrelse og tidspunkt.
      const auth = req.headers.get("authorization") || "";
      const m = /^Bearer\s+(.+)$/i.exec(auth);
      const t = m ? /^(.+)\.(st_[a-z2-7]+)\.([0-9a-f]{64})$/.exec(m[1].trim()) : null;
      if (!t) return feil(401, "ugyldig enhetsnøkkel");
      const v = await stedStub(env, t[2]).fetch(new Request("https://do/i/eier", {
        method: "POST",
        headers: { "x-skjold-enhet": t[1], "x-skjold-noekkel": t[2] + "." + t[3] },
      }));
      if (!v.ok) return v;
      const { eier } = await v.json();
      const konto = kontoStub(env, eier);
      if (req.method === "GET") return intern(konto, "/sync/hent", { del: url.searchParams.get("del") || "" });
      if (req.method === "PUT") {
        const b = await lesJson(req);
        return intern(konto, "/sync/lagre", { ...b, enhet: t[1] });
      }
      return feil(405, "metode ikke støttet");
    }
    if (p === "/enhet/musikk") {
      // Skjold Musikk for en Skjold-enhet: Musikk-serverne på kontoen til stedets eier, hver med et kortlevd
      // tjenestetoken (scope musikk.enhet). Så slipper enheten og Skjold-appen adresse, token og Podme-innlogging.
      if (req.method !== "GET") return feil(405, "metode ikke støttet");
      const m = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") || "");
      const t = m ? /^(.+)\.(st_[a-z2-7]+)\.([0-9a-f]{64})$/.exec(m[1].trim()) : null;
      if (!t) return feil(401, "ugyldig enhetsnøkkel");
      const v = await stedStub(env, t[2]).fetch(new Request("https://do/i/eier", {
        method: "POST",
        headers: { "x-skjold-enhet": t[1], "x-skjold-noekkel": t[2] + "." + t[3] },
      }));
      if (!v.ok) return v;
      const { eier } = await v.json();
      return enhetMusikk(env, utsteder(env, url), t[1], eier);
    }
    if (p === "/enhet/ws") {
      if ((req.headers.get("upgrade") || "").toLowerCase() !== "websocket") return feil(426, "krever WebSocket");
      const auth = req.headers.get("authorization") || "";
      const m = /^Bearer\s+(.+)$/i.exec(auth);
      // noekkel = "<sted>.<64 hex>"; token = "<id>.<noekkel>"
      const t = m ? /^(.+)\.(st_[a-z2-7]+)\.([0-9a-f]{64})$/.exec(m[1].trim()) : null;
      if (!t) return feil(401, "ugyldig enhetsnøkkel");
      const h = new Headers(req.headers);
      h.set("x-skjold-enhet", t[1]);
      h.set("x-skjold-noekkel", t[2] + "." + t[3]);
      return stedStub(env, t[2]).fetch(new Request("https://do/i/ws", { headers: h }));
    }

    // --- Skjold Sertifisert: åpen, anonym database over høyttalerprofiler (se docs/HOYTTALERPROFILER.md) ---
    if (p.startsWith("/hoyttaler/")) {
      if (!env.HOYTTALERE) return feil(503, "profildatabasen er ikke satt opp");
      const ip = req.headers.get("cf-connecting-ip") || "lokal";
      const h = new Headers({ "content-type": "application/json", "x-ip": await sha256hex("skjold-ip:" + ip) });
      const auth = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") || "");
      if (auth && env.MOD_TOKEN && likTid(auth[1].trim(), env.MOD_TOKEN)) h.set("x-mod", "1");
      return hoyttalerStub(env).fetch(new Request("https://do" + p + url.search, {
        method: req.method, headers: h, body: req.method === "GET" ? undefined : await req.text(),
      }));
    }

    // --- Del en kassett: anonym postkasse for krypterte kassettlister (nøkkelen står bare i delingskoden) ---
    if (p === "/del" || p.startsWith("/del/")) {
      if (!env.DELINGER) return feil(503, "deling er ikke satt opp");
      const ip = req.headers.get("cf-connecting-ip") || "lokal";
      return delingStub(env).fetch(new Request("https://do" + p, {
        method: req.method,
        headers: { "content-type": "application/json", "x-ip": await sha256hex("skjold-ip:" + ip) },
        body: req.method === "POST" ? await req.text() : undefined,
      }));
    }

    // --- vedlikehold: offentlig, så appen og enhetene kan vise nedtellingen også uten innlogging ---
    if (p === "/api/vedlikehold") {
      const vh = await vedlikehold(env);
      return json(vh.aktiv ? vh : { aktiv: false }, 200, { "access-control-allow-origin": "*" });
    }

    // --- innlogging med universell passkey, uten e-postkode (/inn og /api/inn/ slipper forbi Access) ---
    if (p === "/inn/qr" && req.method === "GET") return qrSide(req, env, url, ctx);
    if (p === "/inn" || p === "/inn/") {
      if (url.searchParams.has("qr")) return qrSide(req, env, url, ctx);
      const neste = tryggNeste(url.searchParams.get("neste"));
      const sok = url.searchParams.get("soknad") === "1";
      if (sok && !kreverGodkjenning(env)) return feil(403, "Denne installasjonen tar ikke imot kontosøknader. Kontakt administratoren.");
      if (!sok && url.searchParams.get("reset") !== "1" && await bruker(req, env)) return new Response(null, { status: 302, headers: { location: neste, "cache-control": "no-store" } });
      return html(innSide({ soknad: kreverGodkjenning(env), tittel: "Logg inn på Skjold", start: sok ? "soknad" : url.searchParams.get("reset") === "1" ? "reset" : "start", tekst: "Én konto for alle Skjold-tjenestene.", neste, auto: url.searchParams.get("passkey") === "1", epostLenke: "/epost-inn?neste=" + encodeURIComponent(neste) }));
    }
    if (p === "/api/inn/bekreft.css" && req.method === "GET") return new Response(bekreftStil, {
      headers: { "content-type": "text/css; charset=utf-8", "cache-control": "no-cache", "x-content-type-options": "nosniff" }
    });
    if (["/api/inn/fjord.jpg", "/api/inn/sora-latin-400-normal.woff2", "/api/inn/sora-latin-600-normal.woff2"].includes(p) && req.method === "GET") {
      return env.ASSETS.fetch(new URL("/fjord/" + p.split("/").pop(), url));
    }
    if (p.startsWith("/api/inn/")) return innApi(req, env, url, ctx);
    // «Logg inn med Skjold» uten serveradresse: appen får adressen til serveren kontoen har (slipper forbi Access som /oauth/authorize)
    if (p === "/finn-tjeneste" || p === "/finn-tjeneste/") return finnTjeneste(req, env, url, ctx);
    if (p.startsWith("/inviter/") && (req.method === "GET" || req.method === "HEAD")) return invitasjonSide(env, url);
    // E-postkoden (Access): denne stien ligger alltid bak Access, også om resten slipper forbi
    if (p === "/epost-inn") {
      if (!(await accessBruker(req, env))) return feilside("Innlogging med e-postkode er ikke satt opp her (Cloudflare Access).", 401);
      return new Response(null, { status: 302, headers: { location: tryggNeste(url.searchParams.get("neste")), "cache-control": "no-store" } });
    }
    // --- «Logg inn med Skjold» (OIDC). /oauth/authorize: Access eller passkey; resten kalles server-til-server ---
    if (p.startsWith("/.well-known/") || p.startsWith("/oauth/")) return oidc(req, env, url, ctx);
    // --- Skjold Cloud-dashbordet er roten (/). /cloud er den gamle adressen. Fjernstyringen av høyttalerne ligger på /lyd/ ---
    if (p === "/cloud" || p === "/cloud/") return new Response(null, { status: 302, headers: { location: "/" } });
    const web = await webSide(req, env, url);
    if (web) return medAppHoder(web);
    // --- Administrasjon ligger i Skjold Cloud. Det gamle Valhalla-panelet er fjernet: /valhalla/… (også /valhalla/klassisk/)
    // sender videre, så gamle bokmerker virker (nettleseren tar med #fanen).
    if (p === "/admin" || p === "/admin/" || p === "/valhalla" || p.startsWith("/valhalla/")) return new Response(null, { status: 302, headers: { location: "/konto/?side=admin" } });
    // --- Skjold Cloud: koble en server med kode (/api/cloud/* uten Access, /koble bak Access) ---
    // Feil servernøkkel, koblingsnøkkel eller device_code telles per IP (vern mot gjetting)
    if (p.startsWith("/api/cloud/")) {
      return bakVern(env, req, "cloud", () => cloudApi(req, env, url), {
        lag: (t) => json({ error: "slow_down", error_description: t }, 429),
        erFeil: (s) => s === 401 || (p === "/api/cloud/pair/poll" && s === 400) });
    }
    // --- Skjold Post: avmelding fra delings-e-poster (lenken i e-posten, uten innlogging) ---
    // --- Google-megleren: Google sender nettleseren hit (uten innlogging; tilstanden er engangs og bundet til serveren) ---
    if (p === "/google/callback" && req.method === "GET") return googleCallback(req, env, url);
    if (p === "/google/fortsett" || p === "/google/fortsett/") return googleFortsett(req, env, url);
    // Google Kalender på Skjold-kontoen: samtykkesiden en tjeneste sender brukeren til (innlogget)
    if (p === "/google/konto" || p === "/google/konto/") return googleKontoSide(req, env, url, ctx);
    if (p === "/api/post/avmeld") return bakVern(env, req, "post/avmeld", () => postAvmeld(req, env, url), { erFeil: (s) => s === 400 });
    if (p === "/koble" || p === "/koble/") return kobleSide(req, env, url, ctx);
    // --- Skjold Stack: åpne Stack for boligen du er i (innlogget) ---
    if ((p === "/stack" || p === "/stack/") && (req.method === "GET" || req.method === "HEAD")) return stackSide(req, env, url);
    // --- Skjold Nettleser: godkjenningssiden (innlogget) og synk-API-et (Bearer skn_…, CORS *) ---
    if (p === "/nettleser/koble" || p === "/nettleser/koble/") return nettleserSide(req, env, url, ctx);
    if (p.startsWith("/api/nettleser/")) return nettleserApi(req, env, url, ctx);

    // --- brukere (bak Access) ---
    if (p === "/api/hjem" || p.startsWith("/api/hjem/") || p === "/api/valhalla" || p.startsWith("/api/valhalla/") || p.startsWith("/api/stack/")) {
      // CSRF: identiteten kommer fra cookies (Access, skjold_okt med SameSite=None), så kall som endrer noe må komme fra oss
      if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && !opphavOk(req, url, env)) return feil(403, "feil opphav");
      const epost = await bruker(req, env);
      if (!epost) return feil(401, "ikke innlogget");
      const rolle = await kontoRolle(env, epost);
      if (rolle.sperret) { await logg(env, "sperret_forsok", epost, { ...kilde(req), tekst: req.method + " " + p }); return feil(403, "kontoen er sperret – kontakt Skjold Lab"); }
      // Vedlikehold (Valhalla): alle unntatt administratorene får 503 med nedtelling – enhetene virker lokalt som før
      const vh = await vedlikehold(env);
      const lesAdmin = rolle.innsyn && p.startsWith("/api/valhalla") && req.method === "GET";   // support leser under vedlikehold
      if (vh.aktiv && !rolle.valhalla && !lesAdmin && p !== "/api/hjem/meg") return json({ error: "vedlikehold", vedlikehold: vh }, 503);
      // Økt (cookie per nettleser/telefon): ny økt lages ved første besøk. Med totrinnsbekreftelse må økten bekreftes
      // (kode, passkey/sikkerhetsnøkkel eller godkjenning fra appen) før noe annet enn bekreftelsen virker.
      const okt = await hentOkt(req, env, epost, rolle, ctx);
      const medOkt = (r) => { if (!okt.cookie) return r; const ny = new Response(r.body, r); ny.headers.append("set-cookie", okt.cookie); return ny; };
      const som = okt.bekreftet && rolle.eier ? await lesSom(req, env, epost) : null;
      if (p === "/api/hjem/meg") {
        const kg = kunngjoringUt(await kunngjoring(env));
        if (som) return medOkt(json({ epost: som.epost, valhalla: true, eier: true, adminRolle: "eier", tofa: false, tofaOk: true, vedlikehold: vh.aktiv ? vh : null, kunngjoring: kg, som: { admin: epost, utloper: som.utloper } }));
        // adminRolle: «eier» (tjenesteeier), «admin» eller «support» (bare lese) – null uten tilgang til Administrasjon
        return medOkt(json({ epost, valhalla: rolle.valhalla && okt.bekreftet, eier: rolle.eier, adminRolle: okt.bekreftet ? rolle.nivaa : null, tofa: rolle.tofa, tofaOk: okt.bekreftet, vedlikehold: vh.aktiv ? vh : null, kunngjoring: kg }));
      }
      const BEKREFT = ["/api/hjem/konto/2fa/bekreft", "/api/hjem/konto/passkey/login-start", "/api/hjem/konto/passkey/login", "/api/hjem/konto/godkjenn/start", "/api/hjem/konto/godkjenn/status", "/api/hjem/konto/bekreft/passord"];
      if (BEKREFT.includes(p)) return medOkt(await bekreftApi(req, env, epost, url, okt));
      if (!okt.bekreftet) return medOkt(json({ error: "2fa", tofa: true, melding: "Bekreft at det er deg" }, 401));
      if (p.startsWith("/api/stack/") || p.startsWith("/api/hjem/stack/")) {   // Stack per bolig
        if (som && req.method !== "GET") return feil(403, "ikke tillatt mens du er logget inn som en annen konto");
        return medOkt(await boligApi(req, env, som ? som.epost : epost, url));
      }
      if (som && p.startsWith("/api/hjem")) {   // Valhalla: tjenesteeieren er logget inn som en annen konto
        if (p === "/api/hjem/konto/oppsett" || somSperret(p, req.method)) return feil(403, "ikke tillatt mens du er logget inn som en annen konto");
        if (req.method !== "GET") await logg(env, "som_handling", som.epost, { av: epost, tekst: req.method + " " + p });
        if (p === "/api/hjem/konto" || p.startsWith("/api/hjem/konto/")) return medOkt(await kontoApi(req, env, som.epost, url, okt));
        if (p.startsWith("/api/hjem/nettleser/")) return medOkt(await nettleserKontoApi(req, env, som.epost, url));
        return medOkt(await api(req, env, som.epost, url));
      }
      if (p === "/api/hjem/konto" || p.startsWith("/api/hjem/konto/")) return medOkt(await kontoApi(req, env, epost, url, okt));
      if (p === "/api/hjem/post" || p.startsWith("/api/hjem/post/")) return medOkt(await postApi(req, env, epost, rolle, url));
      if (p.startsWith("/api/hjem/nettleser/")) return medOkt(await nettleserKontoApi(req, env, epost, url));
      if (p.startsWith("/api/valhalla")) {
        // Rollen sjekkes her på serveren: support kan bare lese, administratorer og tjenesteeieren kan endre
        if (!rolle.innsyn) return feil(403, "bare for administratorene i Skjold Cloud");
        if (!rolle.valhalla && req.method !== "GET") return feil(403, "support-rollen kan bare lese");
        return medOkt(await valhalla(req, env, epost, rolle, url));
      }
      return medOkt(await api(req, env, epost, url));
    }

    if (p.startsWith("/api/") || p.startsWith("/enhet/")) return feil(404, "finnes ikke");

    // --- web-UI (statiske filer fra skjold/app/dist; wrangler.toml [assets]) ---
    // Hit kommer bare stier uten egen fil (filene serveres rett fra ASSETS). Ukjente sider går til dashbordet; før ga
    // SPA-fallback enhets-appen på alle ukjente stier.
    if (env.ASSETS) {
      const r = await env.ASSETS.fetch(req);
      if (r.status !== 404) return medAppHoder(r);
      if (req.method === "GET" && !/\.[a-z0-9]{1,8}$/i.test(p)) return new Response(null, { status: 302, headers: { location: "/" } });
      return r;
    }
    return feil(404, "finnes ikke");
  },
};

// ---------- Web-sidene: Skjold Cloud på roten, fjernstyringen av høyttalerne på /lyd/ ----------
// Roten (/) serverer kontosiden (konto.html) direkte, så adressen er ren; den viser dashbordet når stien er /. Access
// ligger foran hele domenet: uten innlogging kommer du til innloggingen og så tilbake hit.
// Enhets-appen (index.html) ligger på /lyd/. Filene den lenker til relativt (./manifest.webmanifest, ./icons/…,
// ./assets/…) hentes fra roten av dist, så /lyd/<fil> = /<fil>. Gamle lenker til enhets-appen på roten sendes dit.
// «app» er de gamle lenkene til enhets-appen (/?app fra Skjold-hjem-kortet og manifestet).
const LYD_PARAM = ["snarvei", "host", "kiosk", "app"];
async function webSide(req, env, url) {
  const p = url.pathname;
  if (req.method !== "GET" && req.method !== "HEAD") return null;
  const til = (sti, status = 302) => new Response(null, { status, headers: { location: sti } });
  if (p === "/") {
    if (LYD_PARAM.some((k) => url.searchParams.has(k))) return til("/lyd/" + url.search);
    if (!env.ASSETS) return new Response(LANDING, { headers: { "content-type": "text/html; charset=utf-8" } });
    return assetSide(env, req, "/konto");
  }
  if (p === "/index.html" || p === "/app" || p === "/app/" || p === "/lyd") return til("/lyd/" + url.search, 301);
  if (p === "/lyd/" || p === "/lyd/index.html") {
    if (!env.ASSETS) return new Response(LANDING, { headers: { "content-type": "text/html; charset=utf-8" } });
    return assetSide(env, req, "/");
  }
  if (p.startsWith("/lyd/") && env.ASSETS) {
    const r = await env.ASSETS.fetch(new Request(new URL(p.slice(4) + url.search, url), req));
    if (r.status !== 404) return r;
    return /\.[a-z0-9]{1,8}$/i.test(p) ? r : assetSide(env, req, "/");   // ukjent side under /lyd/: enhets-appen
  }
  return null;
}
/** Hent en HTML-side fra ASSETS. «Pene» adresser (/konto for konto.html) kan svare med omdirigering; følg den her. */
async function assetSide(env, req, sti) {
  const base = new URL(req.url);
  let r = await env.ASSETS.fetch(new Request(new URL(sti, base), { method: req.method, headers: req.headers }));
  for (let i = 0; i < 2 && r.status >= 300 && r.status < 400 && r.headers.get("location"); i++)
    r = await env.ASSETS.fetch(new Request(new URL(r.headers.get("location"), base), { method: req.method, headers: req.headers }));
  // Siden er en annen enn adressen: ikke la nettleseren gjenbruke den gamle enhets-appen fra roten
  const ny = new Response(r.body, r);
  ny.headers.set("cache-control", "no-cache");
  return ny;
}

// ---------- Konto-roller, deling og Valhalla (tjenesteadministrasjon) ----------
const ROLLE_CACHE = new Map(); // epost → { t, rolle } – sperring slår inn innen ett minutt på alle isolater
const eierListe = (env) => String(env.OWNER_EMAILS || "").split(/[,\s]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);

async function kontoRolle(env, epost) {
  const c = !kreverGodkjenning(env) && ROLLE_CACHE.get(epost);
  if (c && Date.now() - c.t < 60000) return c.rolle;
  let r = { sperret: false, admin: false };
  try { r = await (await intern(registerStub(env), "/bruker", { epost })).json(); } catch {}
  const eier = eierListe(env).includes(epost);
  // Roller i Administrasjon: tjenesteeier (OWNER_EMAILS) > administrator (admin) > support (bare lese)
  const nivaa = eier ? "eier" : r.admin ? "admin" : r.support ? "support" : null;
  const rolle = { sperret: (!!r.sperret || (kreverGodkjenning(env) && !r.godkjent)) && !eier, eier, valhalla: eier || !!r.admin, support: nivaa === "support", innsyn: !!nivaa, nivaa, tofa: !!r.tofa };
  ROLLE_CACHE.set(epost, { t: Date.now(), rolle });
  return rolle;
}

async function synkMedlemmer(env, stedId, svar) {
  for (const m of svar.lagtTil || []) await intern(kontoStub(env, m), "/legg", { id: stedId, navn: svar.navn });
  for (const m of svar.fjernet || []) await intern(kontoStub(env, m), "/fjern", { id: stedId });
  await intern(registerStub(env), "/steder", { steder: [{ id: stedId, navn: svar.navn, eier: svar.eier, medlemmer: svar.medlemmer }] });
}

// ---------- Skjold-konto: profil, totrinnsbekreftelse (TOTP) og økter ----------
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function b32(bytes) {
  let bits = 0, v = 0, ut = "";
  for (const b of bytes) { v = (v << 8) | b; bits += 8; while (bits >= 5) { ut += B32[(v >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) ut += B32[(v << (5 - bits)) & 31];
  return ut;
}
function fraB32(s) {
  let bits = 0, v = 0; const ut = [];
  for (const c of String(s).toUpperCase().replace(/[^A-Z2-7]/g, "")) { v = (v << 5) | B32.indexOf(c); bits += 5; if (bits >= 8) { ut.push((v >>> (bits - 8)) & 255); bits -= 8; } }
  return new Uint8Array(ut);
}
export async function totpKode(hemmelighet, steg) {
  const key = await crypto.subtle.importKey("raw", fraB32(hemmelighet), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const buf = new ArrayBuffer(8); const dv = new DataView(buf); dv.setUint32(0, Math.floor(steg / 2 ** 32)); dv.setUint32(4, steg >>> 0);
  const h = new Uint8Array(await crypto.subtle.sign("HMAC", key, buf));
  const o = h[19] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1000000).padStart(6, "0");
}
/** Riktig 6-sifret kode for nå (±30 s). Gir steget som ble brukt (så samme kode ikke kan brukes to ganger), ellers -1. */
async function totpSjekk(hemmelighet, kode, brukt = -1) {
  const k = String(kode || "").replace(/\D/g, "");
  if (k.length !== 6) return -1;
  const naa = Math.floor(Date.now() / 30000);
  for (const d of [0, -1, 1]) if (naa + d > brukt && likTid(await totpKode(hemmelighet, naa + d), k)) return naa + d;
  return -1;
}
let OKT_NOEKKEL = null;
async function oktNoekkel(env) {
  if (!OKT_NOEKKEL) {
    const h = env.SESSION_SECRET || (await (await intern(registerStub(env), "/hemmelighet", {})).json()).h;
    OKT_NOEKKEL = await crypto.subtle.importKey("raw", new TextEncoder().encode(h), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  }
  return OKT_NOEKKEL;
}
async function oktSign(env, tekst) { return tilB64(await crypto.subtle.sign("HMAC", await oktNoekkel(env), new TextEncoder().encode(tekst))).replace(/=+$/, ""); }
// Økter utløper ikke av seg selv: cookien fornyes (glidende) så lenge enheten brukes. Totrinnsbekreftelse kreves bare
// når en ny enhet logger inn, eller etter «logg ut». 400 dager er det lengste nettleserne godtar for en cookie.
const OKT_DAGER = 400;
const OKT_UBRUKT_DAGER = 90;   // en økt som ikke er brukt på 90 dager, slettes (glidende utløp)
const FERSK_SEK = 600;         // viktige endringer (passord, totrinn, passkeys, koblingsnøkler …) krever bekreftelse de siste 10 minuttene
/** FERSK_SEK kan settes kortere (testene) eller lengre, men høyst en time. */
const ferskSek = (env) => { const n = Number(env.FERSK_SEK); return n > 0 ? Math.min(Math.floor(n), 3600) : FERSK_SEK; };
async function oktCookie(env, epost, sid) {
  const exp = Math.floor(Date.now() / 1000) + OKT_DAGER * 86400;
  return `skjold_okt=${sid}.${exp}.${await oktSign(env, epost + "|" + sid + "|" + exp)}; Path=/; Max-Age=${OKT_DAGER * 86400}; HttpOnly; Secure; SameSite=None`;
}
const OKT_CACHE = new Map(); // epost|sid → { t, bekreftet } – en utlogget økt slutter å virke innen ett minutt
function enhetsnavn(req) {
  const ua = req.headers.get("user-agent") || "";
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "Ukjent enhet";
  const app = /SkjoldApp|Capacitor/i.test(ua) ? "Skjold-appen" : /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "nettleser";
  const land = (req.cf && req.cf.city ? req.cf.city + ", " : "") + ((req.cf && req.cf.country) || "");
  return { navn: app + " på " + os, sted: land };
}
/** Økten for denne nettleseren/telefonen. Lager en ny (med Set-Cookie) hvis cookien mangler, er ugyldig eller logget ut. */
async function hentOkt(req, env, epost, rolle, ctx) {
  const c = cookie(req, "skjold_okt");
  if (c) {
    const [sid, exp, sig] = c.split(".");
    if (sig && Number(exp) > Date.now() / 1000 && likTid(sig, await oktSign(env, epost + "|" + sid + "|" + exp))) {
      const n = epost + "|" + sid, hit = OKT_CACHE.get(n);
      // mer enn 30 dager siden cookien ble laget: forny den, så økten aldri går ut mens den er i bruk
      const forny = Number(exp) - Date.now() / 1000 < (OKT_DAGER - 30) * 86400 ? await oktCookie(env, epost, sid) : undefined;
      if (hit && Date.now() - hit.t < 60000) return { sid, bekreftet: hit.bekreftet || !rolle.tofa, fersk: hit.fersk || 0, cookie: forny };
      const r = await (await intern(kontoStub(env, epost), "/okt/sjekk", { sid })).json();
      if (r.finnes) { OKT_CACHE.set(n, { t: Date.now(), bekreftet: r.bekreftet, fersk: r.fersk }); return { sid, bekreftet: r.bekreftet || !rolle.tofa, fersk: r.fersk || 0, cookie: forny }; }
    }
  }
  const e = enhetsnavn(req);
  const { sid, forste, varsel } = await (await intern(kontoStub(env, epost), "/okt/ny", { ...e, bekreftet: !rolle.tofa })).json();
  await logg(env, "innlogging", epost, { ...kilde(req), tekst: e.navn + (rolle.tofa ? " · venter på totrinn" : "") });
  // Skjold Post: «Ny innlogging» – ikke for den aller første økten (da er kontoen ny), og bare når varselet er på
  if (!forste && varsel) bakgrunn(ctx, varsleInnlogging(req, env, epost, e, rolle.tofa));
  const cookieV = await oktCookie(env, epost, sid);
  return { sid, bekreftet: !rolle.tofa, fersk: Math.floor(Date.now() / 1000), cookie: cookieV, ny: true };
}
async function oktBekreftet(env, epost, okt, metode) {
  await intern(kontoStub(env, epost), "/okt/bekreft", { sid: okt.sid, metode });
  OKT_CACHE.delete(epost + "|" + okt.sid);
  await logg(env, "bekreftet", epost, { tekst: metode });
}
// ---------- Passkeys: én universell passkey for hele Skjold ----------
// rpId er hoveddomenet (PASSKEY_RP_ID, f.eks. skjold-lab.com) når Cloud ligger under det. Da virker samme passkey på
// hjem., og «Logg inn med Skjold» gir den til alle tjenestene (Drive, Bilder, Media …). Ellers vertsnavnet, som før.
// Eldre nøkler har ingen lagret rpId: de ble laget med vertsnavnet og sjekkes mot det.
export function passkeyRp(env, url) {
  const rot = String(env.PASSKEY_RP_ID || "").trim().toLowerCase().replace(/^\.+|\.+$/g, "");
  const h = url.hostname.toLowerCase();
  return rot && (h === rot || h.endsWith("." + rot)) ? rot : h;
}
// Google Credential Manager signerer med APK-sertifikatet som opphav.
// Samme utgivelsesnøkkel som i Digital Asset Links. Bare innlogging på Skjold Cloud.
const ANDROID_SHA256 = "22:3D:61:D3:88:DC:B7:3A:5B:F3:FE:55:29:9D:6F:8F:65:27:C9:40:0E:6D:46:F7:84:31:06:53:8B:37:A5:3A";
const ANDROID_ORIGIN = "android:apk-key-hash:" + b64url(Uint8Array.from(ANDROID_SHA256.split(":"), x => parseInt(x, 16)));
const ANDROID_APPS = ["no.kristo.finanshub", "no.kristo.kalender",
  ...["huske", "torden", "media", "musikk", "drive", "bilder", "dokument", "regneark", "presentasjon", "kontor", "notat", "skriv"].map(n => "no.kristo.skjold." + n)];

/** Opphavene Cloud godtar i en passkey-signatur: Cloud selv, og ellers bare de som står i PASSKEY_ORIGINS (https). */
const passkeyOpphav = (env, url) => [url.origin, ...String(env.PASSKEY_ORIGINS || "").split(/[,\s]+/).filter((o) => /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(o))];
/**
 * Er opphavet i signaturen lov for denne rpId-en? Det må stå i listen over Cloud sine egne opphav OG ligge på rpId-en
 * eller et underdomene av den. Et vilkårlig underdomene av skjold-lab.com godtas ALDRI: Skjold Cloud deler ut
 * underdomener (fjerntilgang) til andres servere, og de kan be nettleseren om en signatur med samme rpId.
 */
export function opphavTillatt(opphavet, rpId, egne) {
  if (typeof opphavet !== "string" || !egne.includes(opphavet)) return false;
  if (opphavet === ANDROID_ORIGIN) return egne.includes("https://hjem." + rpId);
  let h;
  try { h = new URL(opphavet).hostname.toLowerCase(); } catch { return false; }
  const rp = String(rpId || "").toLowerCase();
  return !!rp && (h === rp || h.endsWith("." + rp));
}
/** Det Konto-objektet trenger for å sjekke en passkey: rpId for nye nøkler, vertsnavnet (eldre) og godkjente opphav. */
const pkRamme = (env, url) => ({ rpId: passkeyRp(env, url), vert: url.hostname.toLowerCase(), egne: passkeyOpphav(env, url) });
/** Bare feltene fra nettleseren som skal videre til Konto-objektet (aldri utfordringen eller rammen). */
const pkSvar = (b) => ({ id: String(b.id || ""), clientDataJSON: String(b.clientDataJSON || ""), authenticatorData: String(b.authenticatorData || ""), signature: String(b.signature || "") });

// ---------- Innlogging med passkey, uten e-postkode (Access) ----------
// Den universelle passkeyen er to faktorer (enheten + Face ID/Touch ID/PIN), så den gir en bekreftet Skjold-økt med en
// gang. Identiteten ligger i en egen signert cookie, __Host-skjold_id (kan ikke settes av underdomener), knyttet til
// økten: «Logg ut» og «Logg ut overalt» stopper den innen ett minutt. Varer 30 dager, så passkey igjen (ett trykk).
// Stiene /inn, /api/inn/ og /oauth/authorize må slippe forbi Access (se README «Universell passkey»).
const ID_COOKIE = "__Host-skjold_id";
const ID_DAGER = 30;
const INN_MAKS_PER_TIME = 60;   // passkey-forsøk per IP i timen
const GODKJENN_PER_TIME = 10;   // «Er det deg?»-forespørsler per konto i timen
async function idCookie(env, epost, sid) {
  const exp = Math.floor(Date.now() / 1000) + ID_DAGER * 86400;
  const e = b64url(new TextEncoder().encode(epost));
  return `${ID_COOKIE}=${e}.${sid}.${exp}.${await oktSign(env, "id|" + epost + "|" + sid + "|" + exp)}; Path=/; Max-Age=${ID_DAGER * 86400}; HttpOnly; Secure; SameSite=Lax`;
}
async function idBruker(req, env) {
  const c = cookie(req, ID_COOKIE);
  if (!c) return null;
  const [e, sid, exp, sig] = c.split(".");
  if (!e || !sid || !sig || !(Number(exp) > Date.now() / 1000)) return null;
  let epost;
  try { epost = new TextDecoder().decode(fraB64url(e)); } catch { return null; }
  if (!gyldigEpost(epost) || !likTid(sig, await oktSign(env, "id|" + epost + "|" + sid + "|" + exp))) return null;
  // økten må finnes og være bekreftet
  const n = epost + "|" + sid, hit = OKT_CACHE.get(n);
  // En økt fra passord-innlogging kan vente på totrinn: identiteten gjelder da, og hentOkt sier at økten ikke er
  // bekreftet, så alt unntatt bekreftelsen stenges (som med e-postkoden).
  if (hit && Date.now() - hit.t < 60000) return epost;
  const r = await (await intern(kontoStub(env, epost), "/okt/sjekk", { sid })).json();
  if (!r.finnes) return null;
  OKT_CACHE.set(n, { t: Date.now(), bekreftet: r.bekreftet, fersk: r.fersk });
  return epost;
}
/** Bare stier på Cloud selv (ingen åpen videresending): /konto/, /oauth/authorize?…, /koble … */
function tryggNeste(n, standard = "/konto/") {
  const x = String(n || "");
  return x.startsWith("/") && !x.startsWith("//") && !x.includes("\\") && !/[\u0000-\u001f]/.test(x) && x.length < 4000 ? x : standard;
}

/**
 *   POST /api/inn/passkey/start  → {challenge, rpId, timeout, userVerification: "required", allowCredentials: []}
 *   POST /api/inn/passkey        {id, clientDataJSON, authenticatorData, signature, userHandle?} → {ok, epost}
 *                                 + Set-Cookie: skjold_okt (bekreftet) og __Host-skjold_id
 * Nøkkelen finnes fra credential-id (oppdagbar passkey), så brukeren trenger ikke skrive e-posten.
 */
async function innApi(req, env, url, ctx) {
  const p = url.pathname, reg = registerStub(env);
  if (req.method !== "POST") return feil(405, "bruk POST");
  // Bare fra Cloud sine egne sider (hindrer at et annet nettsted logger deg inn på sin egen konto)
  if (req.headers.get("origin") !== url.origin) return feil(403, "feil opphav");
  const ip = await sha256hex("skjold-ip:" + (req.headers.get("cf-connecting-ip") || "lokal"));
  const status = p === "/api/inn/qr/status";
  const rl = await (await intern(reg, "/cloud/tell", { nokkel: (status ? "qr-status|" : "pi|") + ip, maks: status ? 1200 : INN_MAKS_PER_TIME })).json();
  if (!rl.ok) return feil(429, "for mange forsøk – prøv igjen om en time");
  if (p === "/api/inn/soknad" && kreverGodkjenning(env)) {
    const epost = String((await lesJson(req)).epost || "").trim().toLowerCase();
    if (!gyldigEpost(epost) || !/^[a-z0-9._+%-]+@[a-z0-9.-]+$/.test(epost)) return feil(400, "Kontroller e-postadressen");
    const id = crypto.randomUUID();
    const r = await intern(reg, "/sok/ny", { id, epost });
    if (!r.ok) return r;
    if ((await r.json()).ny) ctx.waitUntil(Promise.all(eierListe(env).map(e => intern(kontoStub(env, e), "/konto/soknad-varsel", { id }))));
    return json({ ok: true });
  }
  if (p === "/api/inn/passkey/start") {
    const utf = b64url(crypto.getRandomValues(new Uint8Array(32)));
    await intern(reg, "/pk-utf-ny", { utf });
    // eldre: vertsnavnet, for passkeys laget før rpId ble hoveddomenet (de tilbys ikke når rpId er hoveddomenet)
    const rp = passkeyRp(env, url), vert = url.hostname.toLowerCase();
    return json({ challenge: utf, rpId: rp, eldre: rp !== vert ? vert : null, timeout: 60000, userVerification: "required", allowCredentials: [] });
  }
  if (p === "/api/inn/invitasjon") return brukInvitasjon(req, env, ctx);
  if (p.startsWith("/api/inn/qr/")) return qrApi(req, env, url, ctx);
  if (p.startsWith("/api/inn/reset/")) return nyttPassord(req, env, url, ctx);
  if (p === "/api/inn/passord") return innPassord(req, env, ctx);
  if (p !== "/api/inn/passkey") return feil(404, "finnes ikke");
  const laast = await vernSjekk(env, req);
  if (laast) return laast;
  const b = await lesJson(req), svar = pkSvar(b);
  const utf = utfordringI(svar.clientDataJSON);
  if (!/^[A-Za-z0-9_-]{43}$/.test(utf) || !(await (await intern(reg, "/pk-utf-bruk", { utf })).json()).ok) { await vernFeil(env, req, "inn/passkey"); return feil(400, "utfordringen er utløpt – prøv igjen"); }
  const { epost } = await (await intern(reg, "/pk-hent", { id: svar.id })).json();
  if (!epost) { await logg(env, "passkey_inn_feil", "", { ...kilde(req), tekst: "ukjent passkey" }); await vernFeil(env, req, "inn/passkey"); return feil(401, "Skjold kjenner ikke denne passkeyen. Lag en universell passkey under Sikkerhet på Skjold-kontoen først."); }
  const kontoLaast = await vernSjekk(env, req, { konto: epost });
  if (kontoLaast) return kontoLaast;
  // userHandle (user.id fra registreringen) må høre til samme konto, når nettleseren sender den
  if (b.userHandle && String(b.userHandle) !== b64url((await sha256(new TextEncoder().encode(epost))).slice(0, 16))) { await vernFeil(env, req, "inn/passkey", epost); return feil(401, "passkeyen hører til en annen konto"); }
  const rolle = await kontoRolle(env, epost);
  if (rolle.sperret) { await logg(env, "sperret_forsok", epost, { ...kilde(req), tekst: "passkey" }); return feil(403, "kontoen er sperret – kontakt Skjold Lab"); }
  const ramme = pkRamme(env, url);
  if (url.origin === "https://hjem." + ramme.rpId && ramme.rpId === appDomene(env)) ramme.egne.push(ANDROID_ORIGIN);
  const r = await intern(kontoStub(env, epost), "/konto/passkey/verifiser", { ...svar, utf, ...ramme });
  if (!r.ok) { await logg(env, "bekreft_feil", epost, { ...kilde(req), tekst: "passkey avvist (uten e-post)" }); await vernFeil(env, req, "inn/passkey", epost); return r; }
  // Er nettleseren allerede logget inn med e-postkoden (Access) som en annen konto, blandes de ikke
  const fra = await accessBruker(req, env);
  if (fra && fra !== epost) return feil(409, "passkeyen hører til en annen Skjold-konto enn den du er logget inn med");
  const okt = await hentOkt(req, env, epost, rolle, ctx);
  await oktBekreftet(env, epost, okt, "universell passkey");
  const h = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  h.append("set-cookie", okt.cookie || (await oktCookie(env, epost, okt.sid)));
  h.append("set-cookie", await idCookie(env, epost, okt.sid));
  return new Response(JSON.stringify({ ok: true, epost }), { status: 200, headers: h });
}

/**
 * POST /api/inn/invitasjon {token} – engangslenken fra «Inviter person». En ny konto logges inn og sendes videre til
 * å lage en passkey. En konto som allerede er i bruk (har logget inn før, har passkey eller totrinn) må logge inn som
 * vanlig: lenken brukes opp, og svaret peker på /inn.
 */
async function brukInvitasjon(req, env, ctx) {
  const laast = await vernSjekk(env, req);
  if (laast) return laast;
  const t = String((await lesJson(req)).token || ""), reg = registerStub(env);
  const inv = /^[A-Za-z0-9_-]{43}$/.test(t) ? await (await intern(reg, "/inv-bruk", { hash: await sha256hex("inv:" + t) })).json() : { ok: false };
  if (!inv.ok) { await vernFeil(env, req, "inn/invitasjon"); return feil(410, "Invitasjonen er brukt eller utløpt. Be den som inviterte deg om å sende en ny."); }
  const epost = inv.epost, vanlig = { ok: true, epost, inn: true, neste: "/inn?neste=" + encodeURIComponent("/konto/?side=cloud") };
  const fra = await accessBruker(req, env) || await idBruker(req, env);
  if (fra) return json(fra === epost ? { ok: true, epost, neste: "/konto/?side=cloud" } : { ...vanlig, annen: fra });
  const kjent = await (await intern(reg, "/bruker-les", { epost })).json();
  const info = await (await intern(kontoStub(env, epost), "/konto/info", { epost })).json();
  const rolle = await kontoRolle(env, epost);
  if (rolle.sperret) return feil(403, "kontoen er sperret – kontakt Skjold Lab");
  if ((kjent.sist || 0) > 0 && kjent.finnes !== false || rolle.tofa || rolle.eier || (info.tofa?.passkeys || []).length || info.tofa?.aktiv) {
    await logg(env, "invitasjon_brukt", epost, { ...kilde(req), tekst: "eksisterende konto – vanlig innlogging" });
    return json(vanlig);
  }
  const okt = await hentOkt(req, env, epost, rolle, ctx);
  await oktBekreftet(env, epost, okt, "invitasjon fra " + inv.av);
  const h = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  h.append("set-cookie", okt.cookie || (await oktCookie(env, epost, okt.sid)));
  h.append("set-cookie", await idCookie(env, epost, okt.sid));
  return new Response(JSON.stringify({ ok: true, epost, neste: "/konto/?velkommen=1&invitert=1" }), { status: 200, headers: h });
}

/**
 * POST /api/inn/passord {bruker (brukernavn eller e-post), passord} → {ok, epost, tofa}
 * + Set-Cookie (skjold_okt og __Host-skjold_id). Med totrinn er økten ikke bekreftet: siden man sendes til, ber om
 * passkey, kode eller godkjenning først. Feil svar er like for ukjent bruker og feil passord.
 */
// En QR-adresse viser bare til forespørselen. Den inneholder verken koden,
// innloggingsbeviset eller en returadresse. Konto-objektet har eget navnerom.
const qrObjekt = (env, id) => kontoStub(env, "qr:" + id);
const qrId = (id) => typeof id === "string" && /^[A-Za-z0-9_-]{32}$/.test(id);
const qrUtlopt = () => feil(410, "Koden er utløpt eller avvist. Hent en ny QR-kode.");

async function qrSide(req, env, url, ctx) {
  const id = url.searchParams.get("qr");
  if (!qrId(id)) return html(qrRamme("Ugyldig QR-kode", "<p>Skann en ny kode på den andre enheten.</p>"), 400);
  const fakta = await (await intern(qrObjekt(env, id), "/qr/info", {})).json();
  if (!fakta.navn) return html(qrRamme("QR-koden er utløpt", "<p>Hent en ny kode på den andre enheten.</p>"), 400);
  const epost = await bruker(req, env);
  const neste = encodeURIComponent("/inn?qr=" + id);
  if (!epost) return html(qrRamme("Logg inn på telefonen", `<p>Logg inn før du godkjenner en annen enhet.</p><a class="hoved" href="/inn?neste=${neste}">Logg inn med Skjold</a>`));
  const rolle = await kontoRolle(env, epost);
  if (rolle.sperret) return feilside("Kontoen er sperret.", 403);
  const okt = await hentOkt(req, env, epost, rolle, ctx);
  const h = okt.cookie ? { "set-cookie": okt.cookie } : {};
  if (!okt.bekreftet) return html(qrRamme("Bekreft at det er deg", `<p>Bekreft identiteten din før du godkjenner innloggingen.</p><a class="hoved" href="/konto/?neste=${neste}">Bekreft med totrinn</a>`), 200, h);
  return html(qrRamme("Godkjenn innlogging?", `
<p id="info">Godkjenn bare hvis du selv startet innloggingen på enheten nedenfor.</p>
${qrFakta(esc(epost), esc(fakta.navn), esc(fakta.sted))}
<form method="post">
<label for="kode">Seks sifre fra den andre enheten</label>
<input id="kode" required inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off" placeholder="000 000" enterkeyhint="done">
<button class="hoved">Godkjenn innlogging</button><button type="button" id="nei">Avvis</button></form>
<p role="status" id="melding" class="feil"></p>
<script>
const form=document.querySelector("form"), melding=document.getElementById("melding"), felt=document.getElementById("kode");
const vis=window.visualViewport;
function tilpass(){
 if(!vis)return;
 document.querySelector("main").style.setProperty("--tastatur",Math.max(0,innerHeight-vis.height)+"px");
 if(document.activeElement===felt) requestAnimationFrame(()=>felt.scrollIntoView({block:"nearest"}));
}
vis?.addEventListener("resize",tilpass);
felt.addEventListener("input",()=>{felt.value=felt.value.replace(/[^0-9]/g,"")});
felt.addEventListener("paste",e=>{
 const tall=e.clipboardData?.getData("text").replace(/[^0-9]/g,"");
 if(tall?.length===6){e.preventDefault();felt.value=tall}
});
async function svar(avvis){
 if(form.hidden)return;
 form.hidden=true;melding.textContent="Sjekker …";
 try{
  const r=await fetch("/api/inn/qr/svar",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({id:"${id}",kode:form.querySelector("input").value,avvis})});
  const j=await r.json();
  if(!r.ok)throw Error(j.feil);
  document.querySelector("h1").textContent=avvis?"Innlogging avvist":"Innlogging godkjent";
  document.getElementById("info").textContent=avvis?"Du kan lukke denne siden.":"Fortsett på den andre enheten.";
  felt.value="";melding.textContent="";
 }catch(e){melding.textContent=e.message;form.hidden=false;felt.select()}
}
form.onsubmit=e=>{e.preventDefault();svar(false)};
document.getElementById("nei").onclick=()=>svar(true);
</script>`), 200, h);
}

async function qrApi(req, env, url, ctx) {
  const sti = url.pathname.slice("/api/inn".length);
  const b = await lesJson(req);
  if (sti === "/qr/start") {
    const id = b64url(crypto.getRandomValues(new Uint8Array(24)));
    const hemmelig = b64url(crypto.getRandomValues(new Uint8Array(32)));
    // Faste valg for hele forespørselen, også ved ny skanning. Kun bekreftet appøkt får listen.
    const valg = [];
    while (valg.length < 3) {
      const v = String(tilfeldigTall(0, 999999)).padStart(6, "0");
      if (!valg.includes(v)) valg.push(v);
    }
    const kode = valg[tilfeldigTall(0, valg.length - 1)];
    const bilde = qrPath(url.origin + "/inn/qr?qr=" + id);
    await intern(qrObjekt(env, id), "/qr/start", {
      ...enhetsnavn(req), valg, bevis: await sha256hex(hemmelig), tall: await oktSign(env, "qr|" + id + "|" + kode),
    });
    return json({ id, hemmelig, kode, bilde });
  }
  if (!qrId(b.id)) return qrUtlopt();
  const obj = qrObjekt(env, b.id);
  if (sti === "/qr/svar") {
    const epost = await bruker(req, env);
    if (!epost) return feil(401, "Logg inn på telefonen først.");
    const rolle = await kontoRolle(env, epost);
    if (rolle.sperret) return feil(403, "Kontoen er sperret.");
    const okt = await hentOkt(req, env, epost, rolle, ctx);
    if (okt.ny || !okt.bekreftet) return feil(403, "Bekreft innloggingen på telefonen først.");
    if (!b.avvis && (typeof b.kode !== "string" || !/^\d{6}$/.test(b.kode))) return feil(400, "Skriv inn seks sifre.");
    return intern(obj, sti, { epost, sid: okt.sid, avvis: !!b.avvis, tall: await oktSign(env, "qr|" + b.id + "|" + b.kode) });
  }
  if (!["/qr/status", "/qr/fullfor"].includes(sti) || typeof b.hemmelig !== "string" || b.hemmelig.length !== 43) return qrUtlopt();
  const r = await intern(obj, sti, { bevis: await sha256hex(b.hemmelig) });
  if (!r.ok) return qrUtlopt();
  const { epost, sid } = await r.json();
  if (!epost) return json({ venter: true });
  if (sti === "/qr/status") return json({ konto: post.maskert(epost) });
  const annen = await bruker(req, env);
  if (annen && annen !== epost) return feil(409, "Logg ut av den andre kontoen først.");
  const rolle = await kontoRolle(env, epost);
  const mobil = await (await intern(kontoStub(env, epost), "/okt/sjekk", { sid })).json();
  if (rolle.sperret || !mobil.finnes || !mobil.bekreftet) return qrUtlopt();
  // Den nye enheten følger de vanlige kravene til totrinn, som ved passord.
  const okt = await hentOkt(req, env, epost, rolle, ctx);
  // En QR-godkjenning fra en sterkt bekreftet mobil kan brukes til tjenesteinnlogging.
  // Kontoens eget krav om et ekstra trinn på den nye enheten gjelder fortsatt.
  if (mobil.sterk && okt.bekreftet && !rolle.tofa) await oktBekreftet(env, epost, okt, "qr med bekreftet enhet");
  const svar = json({ ok: true, tofa: !okt.bekreftet });
  svar.headers.append("set-cookie", okt.cookie || await oktCookie(env, epost, okt.sid));
  svar.headers.append("set-cookie", await idCookie(env, epost, okt.sid));
  await logg(env, "qr_inn", epost, kilde(req));
  return svar;
}

/** Gjenoppretting av et eksisterende Cloud-passord. Gir aldri en innlogget økt. */
async function nyttPassord(req, env, url, ctx) {
  const b = await lesJson(req);
  const epost = String(b.epost || "").trim().toLowerCase();
  if (!gyldigEpost(epost) || !post.gyldigAdresse(epost)) return feil(400, "Skriv inn en gyldig e-postadresse.");
  const k = kontoStub(env, epost), reg = registerStub(env);
  const signer = (kode) => oktSign(env, JSON.stringify(["nytt-passord", epost, kode]));
  const avvist = () => feil(400, "Koden er feil eller utløpt. Be om en ny kode.");
  if (url.pathname === "/api/inn/reset/send") {
    if (!post.postOppsett(env).aktiv) return feil(503, "E-post er ikke konfigurert. Bruk en annen innloggingsmetode.");
    // Samme svar for ukjent adresse, sperret konto og konto uten passord.
    ctx.waitUntil((async () => {
      const kvote = await (await intern(reg, "/cloud/tell", { nokkel: "reset|" + await sha256hex(epost), maks: 5 })).json();
      if (!kvote.ok || (await kontoRolle(env, epost)).sperret) return;
      const kode = String(tilfeldigTall(0, 999999)).padStart(6, "0");
      const lagret = await intern(k, "/konto/reset/send", { signatur: await signer(kode) });
      if (!(await lagret.json()).ok) return;
      const svar = await post.send(env, connect, { til: epost, ...post.MALER.nytt_passord({ kode }), mal: "nytt_passord" });
      await logg(env, "passord_kode", epost, { tekst: svar.sendt ? "Sendt" : "Kunne ikke sende" });
    })());
    return json({ ok: true });
  }
  if (url.pathname === "/api/inn/reset/kode") {
    if (typeof b.kode !== "string" || !/^\d{6}$/.test(b.kode)) return avvist();
    const billett = b64url(crypto.getRandomValues(new Uint8Array(32)));
    const svar = await intern(k, "/konto/reset/kode", { signatur: await signer(b.kode), bevis: await sha256hex(billett) });
    return (await svar.json()).ok ? json({ billett }) : avvist();
  }
  if (url.pathname !== "/api/inn/reset/lagre") return feil(404, "Ukjent handling");
  if (typeof b.billett !== "string" || !/^[\w-]{43}$/.test(b.billett)) return avvist();
  const bevis = await sha256hex(b.billett);
  if (!(await (await intern(k, "/konto/reset/sjekk", { bevis })).json()).ok || (await kontoRolle(env, epost)).sperret) return avvist();
  const { navn } = await (await intern(reg, "/bn-for", { epost })).json();
  const grunn = passordFeil(b.passord, navn, epost);
  if (grunn) return feil(400, grunn);
  if (await passordLekket(env, b.passord)) return feil(400, "Passordet finnes i en kjent datalekkasje. Velg et annet.");
  const resultat = await (await intern(k, "/konto/reset/lagre", { bevis, passord: b.passord })).json();
  if (!resultat.ok) return avvist();
  for (const sid of resultat.okter) OKT_CACHE.delete(epost + "|" + sid);
  const iss = utsteder(env, url);
  ctx.waitUntil(Promise.all([
    oidcUtlogging(env, iss, epost, "alle"),
    logg(env, "passord_endret", epost, { tekst: "Tilbakestilt med e-postkode" }),
    sikkerhetsVarsel(env, iss, epost, { req, tittel: "Passordet på Skjold-kontoen er tilbakestilt" }),
  ]));
  return json({ ok: true });
}

async function innPassord(req, env, ctx) {
  const laast = await vernSjekk(env, req);
  if (laast) return laast;
  const b = await lesJson(req), reg = registerStub(env);
  const hvem = String(b.bruker || "").trim().toLowerCase(), passord = String(b.passord || "");
  const avvis = async (e) => { await vernFeil(env, req, "inn/passord", e); return feil(401, "Feil brukernavn eller passord."); };
  if (!hvem || !passord || passord.length > 200) return avvis();
  const epost = hvem.includes("@") ? (gyldigEpost(hvem) ? hvem : null) : (await (await intern(reg, "/bn-hent", { navn: hvem })).json()).epost;
  if (!epost) return avvis();
  const kontoLaast = await vernSjekk(env, req, { konto: epost });
  if (kontoLaast) return kontoLaast;
  const r = await (await intern(kontoStub(env, epost), "/konto/passord/sjekk", { passord })).json();
  if (r.laast) return feil(429, "For mange feil forsøk. Prøv igjen om 15 minutter, eller logg inn med passkey.");
  if (!r.ok) { await logg(env, "passord_feil", epost, kilde(req)); return avvis(epost); }
  const rolle = await kontoRolle(env, epost);
  if (rolle.sperret) { await logg(env, "sperret_forsok", epost, { ...kilde(req), tekst: "passord" }); return feil(403, "kontoen er sperret – kontakt Skjold Lab"); }
  const fra = await accessBruker(req, env);
  if (fra && fra !== epost) return feil(409, "Du er logget inn som en annen Skjold-konto. Logg ut først.");
  const okt = await hentOkt(req, env, epost, rolle, ctx);
  await logg(env, "passord_inn", epost, { ...kilde(req), tekst: rolle.tofa ? "venter på totrinn" : "" });
  const h = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  h.append("set-cookie", okt.cookie || (await oktCookie(env, epost, okt.sid)));
  h.append("set-cookie", await idCookie(env, epost, okt.sid));
  return new Response(JSON.stringify({ ok: true, epost, tofa: !okt.bekreftet }), { status: 200, headers: h });
}

/** GET /inviter/<token> – viser invitasjonen. Lenken brukes først når personen trykker (e-postskannere åpner lenker). */
async function invitasjonSide(env, url) {
  const t = url.pathname.slice("/inviter/".length);
  const inv = /^[A-Za-z0-9_-]{43}$/.test(t) ? await (await intern(registerStub(env), "/inv-se", { hash: await sha256hex("inv:" + t) })).json() : { ok: false };
  if (!inv.ok) return html(side("Invitasjon til Skjold", `<span class="m">SKJOLD</span><h1>Invitasjonen virker ikke lenger</h1><p>Den er brukt eller utløpt. Be den som inviterte deg om å sende en ny.</p><a class="b" href="/inn">Logg inn</a>`), 410);
  const info = await (await intern(kontoStub(env, inv.av), "/konto/info", { epost: inv.av })).json();
  const fra = info.navn || inv.av;
  const js = `const k=document.getElementById('g'),m=document.getElementById('f');
k.onclick=async()=>{k.disabled=true;m.textContent='';try{const r=await fetch('/api/inn/invitasjon',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:JSON.stringify({token:${JSON.stringify(t)}})});
const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.feil||'Det gikk ikke');location.replace(j.neste);}catch(e){m.textContent=e.message;k.disabled=false;}};`;
  return html(side("Invitasjon til Skjold", `<span class="m">SKJOLD</span><h1>${esc(fra)} har invitert deg</h1>
<p>Invitasjonen gjelder <b>${esc(inv.epost)}</b>. Trykk på knappen, så lager du en passkey og er i gang.</p>
<button class="g" id="g">Kom i gang</button><small id="f" style="color:#ff9a8a"></small>
<small>Har du allerede en Skjold-konto, logger du inn som vanlig.</small><script>${js}</script>`));
}

/**
 * Innloggingssiden for passkey (uten Access). Samme side for Skjold Cloud og «Logg inn med Skjold» i alle tjenestene.
 * - Feltet øverst har autocomplete="username webauthn": nettleseren og passordbehandlere (iCloud-nøkkelring, Proton Pass,
 *   1Password …) foreslår passkeyen i feltet som på andre nettsteder (betinget innlogging, mediation: "conditional").
 * - «Logg inn med passkey» åpner valget med en gang. `auto`: start det med en gang (appene ber om det med login_hint=passkey).
 * - Passkeys laget for vertsnavnet (før rpId ble hoveddomenet) tilbys med en egen knapp når den vanlige ikke finner noen.
 * - Etter innloggingen går siden videre til `neste` med location.replace. Ender det i en app (skjold…://), kan Chrome
 *   Custom Tabs på Android stoppe overgangen fordi den ikke kommer fra et trykk. Da vises «Fortsett» (en vanlig lenke),
 *   og et trykk på den slipper gjennom.
 */
function innValg(q) {
  const hint = q.get("login_hint");
  return ["passord", "qr", "reset", "meny"].includes(hint) ? hint : "start";
}

function innSide({ soknad, tittel, tekst, neste, auto, epostLenke, merke = "SKJOLD CLOUD", tjeneste = "Skjold Cloud", start = "start" }) {
  const js = `const N=${JSON.stringify(neste).replace(/</g, "\\u003c")},A=${auto ? 1 : 0};
const u=(b)=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');
const f=(s)=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'==='.slice((s.length+3)%4)),(c)=>c.charCodeAt(0));
const $=(i)=>document.getElementById(i),k=$('pk'),m=$('f'),el=$('el'),bn=$('bn'),pa=$('pa');let ac=null,eldre=null;
function videre(){location.replace(N);setTimeout(()=>{if(document.visibilityState!=='visible')return;m.textContent='Du er logget inn. Kom du ikke videre? Trykk på «Fortsett».';$('vi').style.display='';},2500);}
const p=(s,b)=>fetch(s,{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:JSON.stringify(b)}).then(async(r)=>{const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.feil||'Innloggingen virket ikke');return j;});
async function hent(betinget,rp,hybrid){if(ac)ac.abort();const a=ac=new AbortController();const o=await p('/api/inn/passkey/start',{});eldre=o.eldre;
if(a.signal.aborted)return;const c=await navigator.credentials.get({publicKey:{challenge:f(o.challenge),rpId:rp||o.rpId,timeout:o.timeout,userVerification:'required',allowCredentials:[],...(hybrid?{hints:["hybrid"]}:{})},signal:a.signal,...(betinget?{mediation:'conditional'}:{})});
if(!c)throw new Error('Avbrutt');k.disabled=true;m.textContent='Logger inn …';const r=c.response;
await p('/api/inn/passkey',{id:c.id,clientDataJSON:u(r.clientDataJSON),authenticatorData:u(r.authenticatorData),signature:u(r.signature),userHandle:r.userHandle?u(r.userHandle):''});
videre();}
function feil(e,rp){if(e.name==='AbortError')return;k.disabled=false;
m.textContent=e.name==='NotAllowedError'?'Fant ingen passkey, eller valget ble avbrutt. Trykk på knappen for å prøve igjen.':e.name==='SecurityError'?'Passkeyen hører til et annet domene.':e.message;
if(e.name==='NotAllowedError'&&eldre&&!rp){el.textContent='Prøv en eldre passkey (laget for '+eldre+')';el.style.display='';}betinget();}
async function inn(rp,hybrid){if(!window.PublicKeyCredential){m.textContent="Nettleseren støtter ikke passkeys.";return;}k.disabled=true;m.textContent='';el.style.display='none';try{await hent(false,rp,hybrid);}catch(e){feil(e,rp);}}
async function betinget(){try{if(!window.PublicKeyCredential||!PublicKeyCredential.isConditionalMediationAvailable||!(await PublicKeyCredential.isConditionalMediationAvailable()))return;await hent(true);}catch(e){if(e.name!=='AbortError'&&e.name!=='NotAllowedError'){m.textContent=e.message;k.disabled=false;}}}
`;
  return fjordSide({ soknad, tittel: esc(tittel), merke, tekst, tjeneste: esc(tjeneste), neste: esc(neste),
    epostLenke: esc(epostLenke), js, start });
}

/** Bekreftelse av en ny økt: kode (TOTP/reserve), passkey/sikkerhetsnøkkel, eller godkjenning fra en innlogget enhet. */
async function bekreftApi(req, env, epost, url, okt) {
  const k = kontoStub(env, epost), p = url.pathname.slice("/api/hjem/konto".length), b = req.method === "POST" ? await lesJson(req) : {};
  if (p === "/2fa/bekreft" || p === "/passkey/login" || p === "/bekreft/passord") {
    // Vern mot gjetting per IP og per konto (i tillegg til låsen på 8 feil koder i Konto-objektet)
    const laast = await vernSjekk(env, req, { konto: epost });
    if (laast) return laast;
  }
  if (p === "/2fa/bekreft") {
    const r = await intern(k, "/konto/2fa/sjekk", { kode: b.kode });
    if (!r.ok) { await logg(env, "bekreft_feil", epost, { ...kilde(req), tekst: "feil kode" }); await vernFeil(env, req, "2fa/bekreft", epost); return r; }
    await oktBekreftet(env, epost, okt, "kode");
    return json({ ok: true });
  }
  // Ny bekreftelse med passord før en viktig endring. Bare for kontoer uten totrinn: med totrinn må det være passkey eller kode.
  if (p === "/bekreft/passord") {
    if (req.method !== "POST") return feil(405, "bruk POST");
    if (!okt.bekreftet) return feil(403, "bekreft innloggingen først");
    if ((await kontoRolle(env, epost)).tofa) return feil(400, "kontoen har totrinnsbekreftelse – bekreft med passkey eller kode");
    const r = await (await intern(k, "/konto/passord/sjekk", { passord: String(b.passord || "").slice(0, 200) })).json();
    if (r.laast) return feil(429, "For mange feil forsøk. Prøv igjen om 15 minutter, eller bruk passkey.");
    if (!r.ok) { await logg(env, "bekreft_feil", epost, { ...kilde(req), tekst: "feil passord" }); await vernFeil(env, req, "bekreft/passord", epost); return feil(401, "Feil passord."); }
    await intern(k, "/okt/fersk", { sid: okt.sid });
    OKT_CACHE.delete(epost + "|" + okt.sid);
    await logg(env, "bekreftet", epost, { tekst: "passord" });
    return json({ ok: true });
  }
  if (p === "/passkey/login-start") return intern(k, "/konto/passkey/login-start", pkRamme(env, url));
  if (p === "/passkey/login") {
    const r = await intern(k, "/konto/passkey/login", { ...pkSvar(b), ...pkRamme(env, url) });
    if (!r.ok) { await logg(env, "bekreft_feil", epost, { ...kilde(req), tekst: "passkey avvist" }); await vernFeil(env, req, "passkey/login", epost); return r; }
    await intern(registerStub(env), "/pk-sett", { id: (await r.json()).id, epost });   // eldre nøkler kommer i oppslaget også
    await oktBekreftet(env, epost, okt, "passkey");
    return json({ ok: true });
  }
  if (p === "/godkjenn/start") {
    // «Er det deg?»: høyst 10 forespørsler per konto i timen, så ingen kan mase til brukeren trykker ja (MFA-tretthet)
    const rl = await (await intern(registerStub(env), "/cloud/tell", { nokkel: "gs|" + epost, maks: GODKJENN_PER_TIME })).json();
    if (!rl.ok) { await logg(env, "godkjenn_grense", epost, { ...kilde(req) }); return feil(429, "for mange forespørsler om godkjenning – prøv igjen om en time, eller bruk passkey eller kode"); }
    const merke = cookie(req, "__Host-skjold-tall");
    const kjent = /^[a-zA-Z0-9_-]{43}$/.test(merke) ? await sha256hex(merke) : "";
    return intern(k, "/konto/godkjenn/start", { sid: okt.sid, kjent, ...enhetsnavn(req) });
  }
  if (p === "/godkjenn/status") {
    const merke = b64url(crypto.getRandomValues(new Uint8Array(32)));
    const r = await (await intern(k, "/konto/godkjenn/status", {
      rid: url.searchParams.get("rid"), sid: okt.sid, kjent: await sha256hex(merke),
    })).json();
    if (r.status === "godkjent") OKT_CACHE.delete(epost + "|" + okt.sid);
    const res = json({ status: r.status }, 200, { "cache-control": "no-store" });
    if (r.husk) res.headers.append("set-cookie", "__Host-skjold-tall=" + merke + "; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400");
    return res;
  }
  return feil(404, "finnes ikke");
}

/** Endringer som krever fersk bekreftelse: passord, totrinn, passkeys, koblingsnøkler, egne apper (hemmelighet og
 * adresser), servertilgang og sletting av kontoen. */
function folsomEndring(del, m) {
  if (m === "GET") return false;
  return del === "/oppsett" || (del === "/passord" && (m === "POST" || m === "DELETE"))
    || (/^\/2fa\/(start|aktiver)$/.test(del) && m === "POST")   // av og nye-koder krever en gyldig kode i seg selv
    || ((del === "/passkey/start" || del === "/passkey/registrer") && m === "POST") || (/^\/passkey\/[^/]+$/.test(del) && m === "DELETE")
    || (del === "/autokobling" && m === "POST")
    || (del === "/apper" && m === "POST") || (/^\/apper\/skjold_[a-z0-9]+\/ny-hemmelighet$/.test(del) && m === "POST") || (/^\/apper\/skjold_[a-z0-9]+$/.test(del) && m === "PATCH")
    || (/^\/servere\/srv_[a-z0-9]+\/tilgang$/.test(del) && m === "PUT")
    || (del === "/" && m === "DELETE");
}
/** Er økten bekreftet (eller laget) de siste FERSK_SEK sekundene? */
async function ferskNok(env, epost, okt) {
  if (!okt || !okt.sid) return false;
  const naa = Math.floor(Date.now() / 1000);
  if (okt.fersk && naa - okt.fersk <= ferskSek(env)) return true;
  const r = await (await intern(kontoStub(env, epost), "/okt/sjekk", { sid: okt.sid })).json();   // cachen kan være opptil ett minutt gammel
  return !!r.finnes && naa - (r.fersk || 0) <= ferskSek(env);
}
/** Hvordan kontoen kan bekrefte på nytt. Med totrinn: passkey eller kode. Ellers: passord eller passkey. Tom: ingenting å spørre om. */
async function bekreftMetoder(env, epost) {
  const k = kontoStub(env, epost);
  const [info, pi] = await Promise.all([intern(k, "/konto/info", { epost }).then((r) => r.json()), intern(k, "/konto/passord/info", {}).then((r) => r.json())]);
  const t = info.tofa || {}, harNokkel = (t.passkeys || []).length > 0;
  if (t.aktiv) return [...(harNokkel ? ["passkey"] : []), ...(t.kodeapp || t.reservekoderIgjen ? ["kode"] : [])];
  return [...(pi.harPassord ? ["passord"] : []), ...(harNokkel ? ["passkey"] : [])];
}
async function kontoApi(req, env, epost, url, okt) {
  const del = url.pathname.slice("/api/hjem/konto".length) || "/";
  const k = kontoStub(env, epost), m = req.method, reg = registerStub(env);
  const b = m === "GET" || m === "DELETE" ? {} : await lesJson(req);
  const tofaFlagg = async (svar) => { await intern(reg, "/bruker-sett", { epost, tofa: !!svar.tofaAktiv }); ROLLE_CACHE.delete(epost); };
  // Viktige endringer krever at økten er bekreftet de siste 10 minuttene (passkey, kode eller passord på nytt).
  if (folsomEndring(del, m) && !(await ferskNok(env, epost, okt))) {
    const metoder = await bekreftMetoder(env, epost);
    if (metoder.length) return json({ error: "bekreft_igjen", melding: "Bekreft at det er deg før du endrer dette.", metoder, gyldig_sek: ferskSek(env) }, 403);
  }
  if (del === "/" && m === "GET") {
    const info = await (await intern(k, "/konto/info", { epost })).json();
    const { steder } = await (await intern(k, "/liste")).json();
    const sync = await (await intern(k, "/sync/oversikt", {})).json();
    const rp = passkeyRp(env, url);   // universelle passkeys: rpId-en nye nøkler får (null når den bare er vertsnavnet)
    return json({ ...info, epost, steder, sync: sync.deler || [], passkeyRot: rp !== url.hostname.toLowerCase() ? rp : null });
  }
  if (del === "/" && m === "PATCH") {
    if (b.bilde !== undefined && b.bilde !== "" && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(String(b.bilde))) return feil(400, "ugyldig bilde");
    if (String(b.bilde || "").length > 90000) return feil(413, "bildet er for stort (maks ca. 60 kB)");
    const r = await intern(k, "/konto/profil", b);
    if (r.ok && b.bilde !== undefined) await intern(reg, "/bruker-sett", { epost, bilde: String(b.bilde || "") });
    if (r.ok) await logg(env, "profil", epost, { tekst: [b.navn !== undefined ? "navn: " + String(b.navn).slice(0, 60) : "", b.bilde !== undefined ? (b.bilde ? "nytt profilbilde" : "fjernet profilbilde") : "", typeof b.varselInnlogging === "boolean" ? "e-post ved ny innlogging: " + (b.varselInnlogging ? "på" : "av") : ""].filter(Boolean).join(", ") });
    return r;
  }
  if (del === "/apper" || del.startsWith("/apper/")) return apperApi(req, env, epost, del, b);
  if (del === "/mine-tjenester" && m === "GET") return json(await mineTjenester(env, epost, utsteder(env, url)));
  if (del === "/tjenesteadresser" && m === "GET") return json({ tjenester: (await tjenesteAdresser(env, epost)).map(({ id, ...x }) => x) });
  if (del === "/status" && m === "GET") return json(await statusApi(env, epost));
  if (del === "/varsler" || del.startsWith("/varsler/")) return varslerApi(req, env, epost, del, b);
  if (del === "/oppsett") return oppsettApi(env, epost, m, b, url);
  if (del === "/google" || del.startsWith("/google/")) return googleKontoApi(req, env, epost, del, b, url);
  const kmd = /^\/servere\/(srv_[a-z0-9]+)\/kommando$/.exec(del);
  if (kmd && m === "POST") return kommandoFraKonto(env, epost, kmd[1], b);
  if (del === "/oppdateringer" && m === "GET") {
    const s = await statusApi(env, epost);
    return json({ servere: s.boliger.flatMap((x) => x.servere.map((y) => ({ ...y, bolig: x.navn }))).filter((y) => y.ny_versjon || (y.kommando && ["venter", "sendt", "startet"].includes(y.kommando.status))) });
  }
  if (del === "/servere" || del.startsWith("/servere/")) return servereApi(req, env, epost, del, b);
  if (del === "/personer" || del.startsWith("/personer/")) return personerApi(req, env, epost, del, b, url);
  if (del === "/autokobling" || del.startsWith("/autokobling/")) return autokoblingApi(req, env, epost, del, b);
  // Skjold Cloud: dashbordet med lenker til tjenestene dine (homelab, hyttebackup, musikk, medier …)
  if (del === "/tjenester" && m === "GET") return intern(k, "/konto/tjenester", {});
  // Status sjekket fra Cloudflare, ikke fra nettleseren: virker selv om DNS-en hjemme husker en adresse som «finnes
  // ikke». Bare https-tjenestene i kontoen sjekkes. 52x og 530 er Cloudflare-feil (tunnelen nede, 1033 osv.).
  if (del === "/tjenester/status" && m === "GET") {
    const liste = (await (await intern(k, "/konto/tjenester", {})).json()).tjenester || [];
    const status = {};
    // Bare offentlige https-adresser (SSRF: ikke lokale/private IP-er, metadata-adresser eller Cloud selv)
    await Promise.all(liste.filter((t) => offentligHttps(t.url || "", url.hostname)).slice(0, 40).map(async (t) => {
      try {
        const r = await fetch(t.url, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(6000), headers: { "user-agent": "SkjoldCloud-status/1" } });
        status[t.id] = r.status >= 520 && r.status <= 530 ? "nede" : "oppe";
        r.body?.cancel?.();
      } catch { status[t.id] = "nede"; }
    }));
    return json({ status });
  }
  if (del === "/tjenester" && m === "PUT") {
    const liste = Array.isArray(b.tjenester) ? b.tjenester : null;
    if (!liste || liste.length > 80) return feil(400, "oppgi høyst 80 tjenester");
    const ut = [];
    for (const x of liste) {
      let u;
      try { u = new URL(String(x.url || "")); } catch { return feil(400, "ugyldig adresse: " + String(x.url || "").slice(0, 80)); }
      if (!/^https?:$/.test(u.protocol)) return feil(400, "adressen må starte med http:// eller https://");
      ut.push({ id: String(x.id || nyId("tj_")).slice(0, 24), navn: String(x.navn || u.host).trim().slice(0, 60), url: u.toString().slice(0, 500),
        type: String(x.type || "annet").slice(0, 20), notat: String(x.notat || "").slice(0, 140), sted: String(x.sted || "").slice(0, 60),
        ...(x.server ? { server: true } : {}), ...(x.deltAv ? { deltAv: String(x.deltAv).slice(0, 120) } : {}),
        ...(/^[a-z0-9-]{2,30}$/.test(String(x.kind || "")) ? { kind: String(x.kind) } : {}) });
    }
    const r = await intern(k, "/konto/tjenester-sett", { tjenester: ut });
    await logg(env, "cloud_tjenester", epost, { tekst: ut.length + " tjenester" });
    return r;
  }
  // Brukernavn og passord (innlogging uten passkey). Endringer krever bekreftet økt (som resten av kontoApi).
  if (del === "/passord" && m === "GET") {
    const [pi, bn] = await Promise.all([intern(k, "/konto/passord/info", {}).then((r) => r.json()), intern(reg, "/bn-for", { epost }).then((r) => r.json())]);
    return json({ brukernavn: bn.navn, harPassord: pi.harPassord, endret: pi.endret });
  }
  if (del === "/passord" && m === "POST") {
    const navn = b.brukernavn === undefined ? undefined : String(b.brukernavn || "").trim().toLowerCase();
    if (navn && !gyldigBrukernavn(navn)) return feil(400, "brukernavnet må ha 3–32 tegn: små bokstaver, tall, punktum, bindestrek eller understrek");
    const naavaerende = (await (await intern(reg, "/bn-for", { epost })).json()).navn;
    if (b.passord !== undefined) {
      const pf = passordFeil(String(b.passord), navn ?? naavaerende, epost);
      if (pf) return feil(400, pf);
      if (await passordLekket(env, String(b.passord))) return feil(400, "passordet finnes i kjente datalekkasjer, og blir prøvd først av dem som gjetter – velg et annet");
    }
    if (navn !== undefined && navn !== naavaerende) {
      const r = await (await intern(reg, "/bn-sett", { navn, epost })).json();
      if (r.opptatt) return feil(409, "brukernavnet er tatt – velg et annet");
    }
    if (b.passord !== undefined) {
      const r = await intern(k, "/konto/passord/sett", { passord: String(b.passord), gammelt: b.gammelt });
      if (!r.ok) return r;
    }
    await logg(env, "passord_endret", epost, { tekst: [navn !== undefined ? "brukernavn: " + (navn || "fjernet") : "", b.passord !== undefined ? "nytt passord" : ""].filter(Boolean).join(", ") });
    const nyttNavn = navn !== undefined && navn !== naavaerende;
    if (b.passord !== undefined || nyttNavn) await sikkerhetsVarsel(env, utsteder(env, url), epost, { req,
      tittel: b.passord !== undefined ? "Passordet på Skjold-kontoen er endret" : "Brukernavnet på Skjold-kontoen er endret",
      tekst: nyttNavn ? (navn ? "Nytt brukernavn: " + navn : "Brukernavnet er fjernet.") : "" });
    return json({ ok: true });
  }
  if (del === "/passord" && m === "DELETE") {
    await intern(k, "/konto/passord/fjern", {});
    await logg(env, "passord_fjernet", epost);
    await sikkerhetsVarsel(env, utsteder(env, url), epost, { req, tittel: "Passordet på Skjold-kontoen er fjernet", tekst: "Du logger nå inn med passkey eller e-post." });
    return json({ ok: true });
  }
  if (del === "/2fa/start" && m === "POST") return intern(k, "/konto/2fa/start", { epost });
  if ((del === "/2fa/aktiver" || del === "/2fa/av" || del === "/2fa/nye-koder") && m === "POST") {
    const r = await intern(k, "/konto" + del, b);
    if (!r.ok) return r;
    const svar = await r.json();
    await tofaFlagg(svar);
    await oktBekreftet(env, epost, okt, "kode");
    await logg(env, del === "/2fa/aktiver" ? "kodeapp_pa" : del === "/2fa/av" ? "kodeapp_av" : "nye_reservekoder", epost);
    await sikkerhetsVarsel(env, utsteder(env, url), epost, { req,
      tittel: del === "/2fa/aktiver" ? "Totrinnsbekreftelse med kodeapp er slått på" : del === "/2fa/av" ? "Totrinnsbekreftelse med kodeapp er slått av" : "Nye reservekoder er laget",
      tekst: del === "/2fa/nye-koder" ? "De gamle reservekodene virker ikke lenger." : del === "/2fa/av" && !svar.tofaAktiv ? "Kontoen har ikke totrinnsbekreftelse lenger." : "" });
    return json(svar);
  }
  // passkeys og sikkerhetsnøkler (WebAuthn)
  if (del === "/passkey/start" && m === "POST") return intern(k, "/konto/passkey/start", { epost, ...pkRamme(env, url), type: b.type });
  if (del === "/passkey/registrer" && m === "POST") {
    const r = await intern(k, "/konto/passkey/registrer", { clientDataJSON: String(b.clientDataJSON || ""), attestationObject: String(b.attestationObject || ""), navn: b.navn, ...pkRamme(env, url) });
    if (!r.ok) return r;
    const svar = await r.json();
    // oppslaget for innlogging med passkey uten e-post. Credential-id-en velges av autentikatoren: en id som allerede
    // hører til en annen konto, godtas ikke (ellers kunne noen «ta» andres passkey i oppslaget).
    const pk = await (await intern(reg, "/pk-sett", { id: svar.ny, epost })).json();
    if (pk.opptatt) {
      const s = await (await intern(k, "/konto/passkey/slett", { id: svar.ny })).json(); await tofaFlagg(s);
      await logg(env, "passkey_avvist", epost, { tekst: "credential-id brukes av en annen konto" });
      return feil(409, "denne nøkkelen er allerede registrert på en annen Skjold-konto");
    }
    await tofaFlagg(svar);
    await logg(env, "passkey_ny", epost, { tekst: String(b.navn || "") });
    await sikkerhetsVarsel(env, utsteder(env, url), epost, { req, tittel: "Ny passkey på Skjold-kontoen", tekst: b.navn ? "Navn: " + String(b.navn).slice(0, 60) : "" });
    return json(svar);
  }
  if (del.startsWith("/passkey/") && m === "DELETE") {
    const id = decodeURIComponent(del.slice(9));
    const r = await intern(k, "/konto/passkey/slett", { id });
    if (!r.ok) return r;
    await intern(reg, "/pk-slett", { id, epost });
    const svar = await r.json(); await tofaFlagg(svar);
    await logg(env, "passkey_fjernet", epost);
    await sikkerhetsVarsel(env, utsteder(env, url), epost, { req, tittel: "En passkey er fjernet fra Skjold-kontoen", tekst: svar.tofaAktiv === false ? "Kontoen har ikke totrinnsbekreftelse lenger." : "" });
    return json(svar);
  }
  // godkjenn innlogging på en annen enhet
  if (del === "/godkjenn/ventende" && m === "GET") return intern(k, "/konto/godkjenn/ventende", { sid: okt.sid });
  if (del.startsWith("/godkjenn/") && m === "POST") {
    const r = await intern(k, "/konto/godkjenn/svar", { rid: decodeURIComponent(del.slice(10)), svar: b.svar, av: okt.sid });
    if (r.ok) { const j = await r.clone().json(); if (j.sid) OKT_CACHE.delete(epost + "|" + j.sid); await logg(env, "godkjenning", epost, { tekst: j.status }); }
    return r;
  }
  // økter (påloggede enheter)
  // brukerens egen aktivitet (fra Valhalla-loggen) – også når Skjold Lab har vært innlogget som deg
  if (del === "/aktivitet" && m === "GET") {
    const l = await (await intern(reg, "/logg", { epost, limit: 60, uten: ["enhet_tilkoblet", "enhet_frakoblet"] })).json();
    return json(l.hendelser.map((h) => ({ t: h.t, type: h.type, tekst: h.tekst || "", sted: h.sted || "", by: h.by || "", land: h.land || "", skjoldLab: !!h.av && h.av !== epost })));
  }
  if (del === "/okter" && m === "GET") return json((await (await intern(k, "/okt/liste", {})).json()).map((x) => ({ ...x, denne: x.sid === okt.sid })));
  if (del.startsWith("/okter/") && m === "DELETE") {
    const sid = decodeURIComponent(del.slice(7));
    await intern(k, "/okt/slett", { sid }); OKT_CACHE.delete(epost + "|" + sid);
    await logg(env, "utlogget", epost, { tekst: "én enhet" });
    // Én innlogging for alt: tjenestene som ble logget inn fra den enheten, logges også ut (back-channel)
    const u = await oidcUtlogging(env, utsteder(env, url), epost, [sid]);
    return json({ ok: true, tjenester: u.antall });
  }
  if (del === "/logg-ut-overalt" && m === "POST") {
    const l = await (await intern(k, "/okt/liste", {})).json();
    await intern(k, "/okt/slett-alle", {});
    for (const x of l) OKT_CACHE.delete(epost + "|" + x.sid);
    // også appene som kan godkjenne innlogginger, og alle tjenestene som har logget inn med Skjold (back-channel)
    const u = await oidcUtlogging(env, utsteder(env, url), epost, "alle");
    await logg(env, "logg_ut_overalt", epost, { tekst: l.length + " enheter" });
    return json({ ok: true, antall: l.length, tjenester: u.antall });
  }
  if (del === "/" && m === "DELETE") {
    const { steder } = await (await intern(k, "/liste")).json();
    for (const s of steder) {
      const o = await intern(stedStub(env, s.id), "/admin", {});
      if (o.ok && (await o.json()).eier === epost) return feil(409, "du eier fortsatt «" + s.navn + "» – overfør eierskapet eller slett hjemmet først");
    }
    const fam = await familieFor(env, epost);
    if (fam && fam.eier === epost && fam.medlemmer.length > 1) return feil(409, "du eier familien «" + fam.navn + "» – oppløs den først");
    if (fam) {
      if (fam.eier === epost) await intern(reg, "/familie/slett", { id: fam.id });
      else { const { familie } = await (await intern(reg, "/familie/fjern", { id: fam.id, epost })).json(); await familieUt(env, familie.medlemmer.map((x) => x.epost), epost); }
    }
    for (const s of steder) {
      const r = await intern(stedStub(env, s.id), "/admin-endre", { fjern: epost });
      if (r.ok) await synkMedlemmer(env, s.id, await r.json());
    }
    const { id: eget } = await (await intern(k, "/eget", {})).json();
    if (eget) await intern(stedStub(env, eget), "/admin-slett", {});
    await googleKontoFjern(env, epost);   // Google Kalender på kontoen: trekkes tilbake hos Google og glemmes
    await intern(k, "/konto/slett", {});
    await logg(env, "konto_slettet", epost);
    await intern(reg, "/bruker-slett", { epost });
    ROLLE_CACHE.delete(epost);
    return json({ ok: true });
  }
  return feil(404, "finnes ikke");
}

// ---------- Vedlikehold (service mode) – settes i Valhalla, mellomlagres 15 s per isolat ----------
let VH = { t: 0, v: { aktiv: false } };
async function vedlikehold(env) {
  if (Date.now() - VH.t < 15000) return VH.v;
  try { VH = { t: Date.now(), v: await (await intern(registerStub(env), "/vedlikehold", {})).json() }; } catch {}
  if (VH.v.aktiv && VH.v.til && VH.v.til * 1000 < Date.now() - 6 * 3600 * 1000) VH.v = { aktiv: false };   // glemt i over 6 t etter slutt
  return VH.v;
}

// Kunngjøring (Valhalla): et banner til alle brukere på konto-siden. Mellomlagres 15 s per isolat, som vedlikehold.
let KG = { t: 0, v: { aktiv: false } };
async function kunngjoring(env) {
  if (Date.now() - KG.t < 15000) return KG.v;
  try { KG = { t: Date.now(), v: await (await intern(registerStub(env), "/kunngjoring", {})).json() }; } catch {}
  return KG.v;
}
const kunngjoringUt = (k) => (k && k.aktiv && k.tekst && (!k.til || k.til * 1000 > Date.now()) ? { tekst: k.tekst, tone: k.tone || "info", til: k.til || 0 } : null);

// ---------- WebAuthn (passkeys og sikkerhetsnøkler) ----------
function b64url(bytes) { return tilB64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
function fraB64url(s) { return b64urlTilBytes(String(s || "")); }
/** Minimal CBOR-leser (det WebAuthn bruker: tall, byte, tekst, lister, kart, true/false/null). */
export function cbor(bytes) {
  let i = 0;
  const les = () => {
    const b0 = bytes[i++], mt = b0 >> 5, ai = b0 & 31;
    let n = ai;
    if (ai === 24) n = bytes[i++];
    else if (ai === 25) { n = (bytes[i] << 8) | bytes[i + 1]; i += 2; }
    else if (ai === 26) { n = ((bytes[i] << 24) >>> 0) + (bytes[i + 1] << 16) + (bytes[i + 2] << 8) + bytes[i + 3]; i += 4; }
    else if (ai > 26 && mt !== 7) throw new Error("CBOR: ikke støttet lengde");
    if (mt === 0) return n;
    if (mt === 1) return -1 - n;
    if (mt === 2) { const v = bytes.slice(i, i + n); i += n; return v; }
    if (mt === 3) { const v = new TextDecoder().decode(bytes.slice(i, i + n)); i += n; return v; }
    if (mt === 4) { const a = []; for (let k = 0; k < n; k++) a.push(les()); return a; }
    if (mt === 5) { const m = new Map(); for (let k = 0; k < n; k++) { const kk = les(); m.set(kk, les()); } return m; }
    if (mt === 7) return ai === 20 ? false : ai === 21 ? true : null;
    throw new Error("CBOR: ukjent type");
  };
  const v = les();
  return { v, slutt: i };
}
/** authenticatorData → rpIdHash, flagg, teller og (ved registrering) credential-id og offentlig nøkkel (COSE). */
export function lesAuthData(ad) {
  const flagg = ad[32], teller = ((ad[33] << 24) >>> 0) + (ad[34] << 16) + (ad[35] << 8) + ad[36];
  const ut = { rpIdHash: ad.slice(0, 32), up: !!(flagg & 1), uv: !!(flagg & 4), teller };
  if (flagg & 64) {
    const len = (ad[53] << 8) | ad[54];
    ut.credId = ad.slice(55, 55 + len);
    const c = cbor(ad.slice(55 + len));
    ut.cose = c.v;
  }
  return ut;
}
function coseTilJwk(cose) {
  const kty = cose.get(1), alg = cose.get(3);
  if (kty === 2 && alg === -7) return { alg: -7, jwk: { kty: "EC", crv: "P-256", x: b64url(cose.get(-2)), y: b64url(cose.get(-3)), ext: true } };
  if (kty === 3 && alg === -257) return { alg: -257, jwk: { kty: "RSA", n: b64url(cose.get(-1)), e: b64url(cose.get(-2)), alg: "RS256", ext: true } };
  throw new Error("nøkkeltypen støttes ikke (bare ES256 og RS256)");
}
/** ECDSA-signaturen fra WebAuthn er DER; WebCrypto vil ha r||s (64 byte). */
function derTilRaa(der) {
  let i = 2; if (der[1] & 0x80) i += der[1] & 0x7f;
  const del = () => { i++; const len = der[i++]; let v = der.slice(i, i + len); i += len; while (v.length > 32 && v[0] === 0) v = v.slice(1); const ut = new Uint8Array(32); ut.set(v, 32 - v.length); return ut; };
  const r = del(), s = del(); const ut = new Uint8Array(64); ut.set(r); ut.set(s, 32); return ut;
}
async function sha256(bytes) { return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)); }
const likeBytes = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
/** Sjekk clientDataJSON: type, utfordring og opphav (se opphavTillatt). */
function sjekkKlient(cdj, type, utfordring, rp, egne) {
  const c = JSON.parse(new TextDecoder().decode(cdj));
  if (c.type !== type) throw new Error("feil type");
  if (typeof utfordring !== "string" || !utfordring || c.challenge !== utfordring) throw new Error("feil utfordring");
  if (c.crossOrigin === true) throw new Error("ikke tillatt i en ramme fra et annet nettsted");
  if (!opphavTillatt(c.origin, rp, Array.isArray(egne) ? egne : [egne])) throw new Error("feil opphav: " + c.origin);
}
/** Utfordringen i clientDataJSON (for innlogging uten e-post, der utfordringen ligger i registeret). */
function utfordringI(cdjB64) {
  try { return String(JSON.parse(new TextDecoder().decode(fraB64url(cdjB64))).challenge || ""); } catch { return ""; }
}
/** Sjekk en passkey-signatur (webauthn.get) mot nøkkelen n. Gir authenticatorData. Kaster ved feil. */
async function sjekkPaastand(n, b, utf, rp, egne, krevUv) {
  const cdj = fraB64url(b.clientDataJSON), adB = fraB64url(b.authenticatorData), sig = fraB64url(b.signature);
  sjekkKlient(cdj, "webauthn.get", utf, rp, egne);
  const ad = lesAuthData(adB);
  if (!likeBytes(ad.rpIdHash, await sha256(new TextEncoder().encode(rp)))) throw new Error("feil rpId");
  if (!ad.up) throw new Error("mangler brukerbekreftelse");
  if (krevUv && !ad.uv) throw new Error("passkeyen må låses opp med Face ID, Touch ID, fingeren eller PIN");
  const data = new Uint8Array([...adB, ...(await sha256(cdj))]);
  const ok = n.alg === -7
    ? await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, await crypto.subtle.importKey("jwk", n.jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]), derTilRaa(sig), data)
    : await crypto.subtle.verify({ name: "RSASSA-PKCS1-v1_5" }, await crypto.subtle.importKey("jwk", n.jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]), sig, data);
  if (!ok) throw new Error("ugyldig signatur");
  if (ad.teller && n.teller && ad.teller <= n.teller) throw new Error("telleren gikk ikke opp – mulig kopiert nøkkel");
  return ad;
}

/** Hendelsesloggen i Valhalla (registeret): hvem gjorde hva, når og hvorfra. Feil i loggingen stopper aldri handlingen. */
async function logg(env, type, epost, data = {}) {
  try { await intern(registerStub(env), "/logg-skriv", { type, epost: epost || "", ...data }); } catch {}
}
/** Grader avrundet til én desimal (ca. 11 km). Stedet er omtrentlig uansett, og vi lagrer ikke mer presist enn vi trenger. */
export function rundGrad(x, maks) {
  if (x === undefined || x === null || x === "") return undefined;
  const n = Number(x);
  return Number.isFinite(n) && Math.abs(n) <= maks ? Math.round(n * 10) / 10 : undefined;
}
/** Hvor kallet kom fra, slik Cloudflare ser det: IP, land, by og omtrentlige koordinater. */
const kilde = (req) => {
  const cf = req.cf || {}, ut = { ip: req.headers.get("cf-connecting-ip") || "", land: cf.country || "", by: cf.city || "" };
  const lat = rundGrad(cf.latitude, 90), lon = rundGrad(cf.longitude, 180);
  if (lat !== undefined && lon !== undefined) { ut.lat = lat; ut.lon = lon; }
  return ut;
};

// --- Innlogginger i verden (Administrasjon): hvilke hendelser som teller, og midtpunktet i hvert land
const INNLOGGING_OK = new Set(["innlogging", "oidc_innlogging"]);
const INNLOGGING_FEIL = new Set(["bekreft_feil", "sperret_forsok"]);
const NYTT_LAND_DAGER = 90;   // et land er «nytt» for kontoen hvis det ikke er brukt de siste 90 dagene
const PERIODER = { "24t": 86400, "7d": 7 * 86400, "30d": 30 * 86400 };
// Midtpunktet (etikettpunktet) i hvert land, ISO-2 → breddegrad,lengdegrad. Fra Natural Earth (public domain), avrundet.
// Brukes for eldre hendelser som ble lagret uten koordinater. Ingen eksterne oppslag.
const LAND_MIDT_TEKST =
  "AD42.5,1.5;AE23.5,54.5;AF34.2,66.5;AG17.4,-61.8;AI18.2,-63;AL40.7,20.1;AM40.5,44.8;AO-12.2,18;AQ-79.8,35.9;" +
  "AR-33.5,-64.2;AS-14.3,-170.7;AT47.5,14.1;AU-24.1,134;AW12.5,-70;AX60.2,19.9;AZ40.4,47.2;BA44.1,18.1;" +
  "BB13.2,-59.6;BD24.2,89.7;BE50.8,4.8;BF12.7,-1.4;BG42.5,25.2;BH26.1,50.6;BI-3.3,29.9;BJ10.3,2.4;BL17.9,-62.8;" +
  "BM32.3,-64.8;BN4.4,114.6;BO-16.7,-64.6;BQ12.2,-68.3;BR-12.1,-49.6;BS26.4,-77.1;BT27.5,90;BV-54.4,3.4;" +
  "BW-22.1,24.2;BY53.8,28.4;BZ17.2,-88.7;CA60.3,-101.9;CC-12.2,96.8;CD-1.9,23.5;CF7,20.9;CG0.1,15.9;CH46.7,7.5;" +
  "CI7.5,-5.6;CK-21.2,-159.8;CL-38.2,-72.3;CM4.6,12.5;CN32.5,106.3;CO3.4,-73.2;CR10.1,-84.1;CU21.3,-78;" +
  "CV15.1,-23.6;CW12.1,-68.9;CX-10.5,105.6;CY34.9,33.1;CZ49.9,15.4;DE51,9.7;DJ12,42.5;DK56,9;DM15.5,-61.3;" +
  "DO19.1,-70.7;DZ27.4,2.8;EC-1.3,-78.2;EE58.7,25.9;EG26.2,29.4;EH24,-12.6;ER15.8,38.3;ES40.1,-3.5;ET8,39.1;" +
  "FI63.3,27.3;FJ-17.8,178;FK-51.6,-58.7;FM6.9,158.2;FO62.2,-7.1;FR46.7,2.6;GA-0.4,11.8;GB54.4,-2.1;GD12.1,-61.7;" +
  "GE41.9,43.7;GF4,-53;GG49.5,-2.6;GH7.7,-1;GI36.1,-5.4;GL74.3,-39.3;GM13.6,-15;GN10.6,-10;GP16.2,-61.6;GQ2.3,9;" +
  "GR39.5,21.7;GS-55.7,-31.1;GT15,-90.5;GU13.4,144.7;GW12.2,-14.5;GY5.1,-58.9;HK22.4,114.1;HM-53.1,73.5;" +
  "HN14.8,-86.9;HR45.8,16.4;HT19.3,-72.2;HU47.1,19.4;ID-1,101.9;IE53.1,-7.8;IL30.9,34.8;IM54.2,-4.5;IN22.7,79.4;" +
  "IO-6.2,71.3;IQ33.1,43.3;IR32.2,54.9;IS64.8,-18.7;IT44.7,11.1;JE49.2,-2.1;JM18.1,-77.3;JO30.8,36.4;JP36.1,138.4;" +
  "KE0.5,37.9;KG41.7,74.5;KH12.6,104.5;KI1.8,-157.4;KM-11.7,43.3;KN17.3,-62.8;KP39.9,126.4;KR36.4,128.1;" +
  "KW29.4,47.3;KY19.3,-81.2;KZ49.1,68.7;LA19.4,102.5;LB34.1,36;LC13.9,-61;LI47.1,9.6;LK7.6,80.7;LR6.4,-9.5;" +
  "LS-29.5,28.2;LT55.1,24.1;LU49.7,6.1;LV57.1,25.5;LY26.6,18;MA31.7,-7.2;MC43.7,7.4;MD47.4,28.5;ME42.8,19.1;" +
  "MF18.1,-63;MG-18.6,46.7;MH7.1,171.2;MK41.6,21.6;ML18.7,-2;MM21.6,95.8;MN46,104.2;MO22.1,113.6;MP15.2,145.7;" +
  "MQ14.6,-61;MR19.6,-9.7;MS16.7,-62.2;MT35.9,14.4;MU-20.3,57.6;MV4.2,73.5;MW-13.4,33.6;MX23.9,-102.3;MY2.5,113.8;" +
  "MZ-13.9,37.8;NA-20.6,17.1;NC-21.1,165.1;NE17.4,9.5;NF-29,168;NG9.4,7.5;NI12.7,-85.1;NL52.4,5.6;NO61.4,9.7;" +
  "NP28.3,83.6;NR-0.5,166.9;NU-19,-169.9;NZ-39.8,172.8;OM22.1,57.3;PA8.7,-80.4;PE-13,-72.9;PF-17.6,-149.5;" +
  "PG-5.7,143.9;PH11.2,122.5;PK29.3,68.5;PL52,19.5;PM47,-56.3;PN-24.4,-128.3;PR18.2,-66.5;PS32,35.3;PT39.6,-8.3;" +
  "PW7.5,134.6;PY-21.7,-60.1;QA25.2,51.1;RE-21.1,55.5;RO45.7,25;RS44.2,20.8;RU58.2,44.7;RW-1.9,30.1;SA23.8,44.7;" +
  "SB-8,159.2;SC-4.7,55.5;SD16.3,29.3;SE65.9,19;SG1.4,103.8;SH-16,-5.7;SI46.1,14.9;SJ78.2,15.6;SK48.7,19;" +
  "SL8.6,-11.8;SM43.9,12.4;SN15.1,-14.8;SO3.6,45.2;SR4.1,-55.9;SS7.2,30.4;ST1,7;SV13.7,-88.9;SX18,-63.1;SY35,38.3;" +
  "SZ-26.5,31.5;TC21.8,-71.8;TD15.1,18.6;TF-49.3,69.1;TG8.8,1.1;TH15.5,101.1;TJ38.2,72.6;TK-9.2,-171.8;" +
  "TL-8.8,125.9;TM39.9,58.7;TN33.7,9;TO-21.2,-175.2;TR39.3,34.5;TT11,-60.9;TV-8.5,179.2;TW23.7,120.9;TZ-6.1,35;" +
  "UA49.7,32.1;UG2,32.9;US39.5,-97.5;UY-33,-56;UZ41.7,64;VA41.9,12.5;VC13.1,-61.3;VE7.2,-64.6;VG18.4,-64.6;" +
  "VI17.7,-64.8;VN21.7,105.4;VU-15.4,166.9;WF-14.3,-178.1;WS-13.6,-172.4;XK42.6,20.9;YE15.3,45.9;YT-12.8,45.2;" +
  "ZA-29.7,23.7;ZM-14.7,26.4;ZW-18.9,29.9";
let LAND_MIDT = null;
export function landMidt(land) {
  if (!LAND_MIDT) LAND_MIDT = new Map(LAND_MIDT_TEKST.split(";").map((x) => { const [a, b] = x.slice(2).split(","); return [x.slice(0, 2), [Number(a), Number(b)]]; }));
  return LAND_MIDT.get(String(land || "").toUpperCase()) || null;
}

// «Logg inn som» (Valhalla, bare tjenesteeieren): en signert cookie gjør at /api/hjem-kall gjelder en annen konto i inntil
// én time. Sikkerhetsinnstillingene (totrinn, passkeys, økter, sletting) kan ikke endres slik, og alt loggføres hos brukeren.
const SOM_TID = 3600;
async function somCookie(env, admin, mål) {
  const exp = Math.floor(Date.now() / 1000) + SOM_TID;
  return `skjold_som=${exp}|${await oktSign(env, "som|" + admin + "|" + mål + "|" + exp)}|${encodeURIComponent(mål)}; Path=/; Max-Age=${SOM_TID}; HttpOnly; Secure; SameSite=None`;
}
async function lesSom(req, env, admin) {
  const c = cookie(req, "skjold_som");
  if (!c) return null;
  const [exp, sig, ...rest] = c.split("|");
  const mål = decodeURIComponent(rest.join("|"));
  if (!mål || !(Number(exp) > Date.now() / 1000) || !likTid(sig || "", await oktSign(env, "som|" + admin + "|" + mål + "|" + exp))) return null;
  return { epost: mål, utloper: Number(exp) };
}
// Også passord og brukernavn, koblingsnøkler (kobler servere inn på kontoen), Google Kalender og apper (OIDC-klienter):
// endringer der kan gi varig tilgang til kontoen, så de gjøres bare av kontoen selv.
const somSperret = (p, m) => /^\/api\/hjem\/konto\/(2fa|passkey|godkjenn)\b/.test(p)
  || (/^\/api\/hjem\/konto\/(passord|autokobling|google|apper)\b/.test(p) && m !== "GET") || /^\/api\/hjem\/post\b/.test(p) || (/^\/api\/hjem\/nettleser\b/.test(p) && m !== "GET") || (/^\/api\/hjem\/konto\/personer\b/.test(p) && m !== "GET") || p === "/api/hjem/konto/logg-ut-overalt"
  || (p.startsWith("/api/hjem/konto/okter/") && m === "DELETE") || (p === "/api/hjem/konto" && m === "DELETE");

const gyldigEpost = (e) => /^[^@\s]{1,64}@[^@\s]{1,190}\.[a-z]{2,}$/i.test(String(e || ""));

/** Hjem som ble laget før registeret fantes: let gjennom kontoene registeret kjenner (og den som ser på), og meld inn
 *  hjemmene deres. Høyst hvert 5. minutt per isolat, så Valhalla er rask å bla i. */
let SIST_FUNNET = 0;
async function finnHjem(env, epost, tving = false) {
  if (!tving && Date.now() - SIST_FUNNET < 300000) return;
  SIST_FUNNET = Date.now();
  const reg = registerStub(env);
  const kontoer = (await (await intern(reg, "/kontoer", {})).json()).map((k) => k.epost);
  const kjente = new Set((await (await intern(reg, "/steder-liste", {})).json()).steder.map((x) => x.id));
  const nye = new Map();
  for (const e of [...new Set([epost, ...kontoer])].slice(0, 500)) {
    try {
      const { steder } = await (await intern(kontoStub(env, e), "/liste")).json();
      for (const x of steder || []) if (!kjente.has(x.id)) nye.set(x.id, x);
    } catch {}
  }
  const ut = [];
  for (const id of [...nye.keys()].slice(0, 300)) {
    const r = await intern(stedStub(env, id), "/admin", {});
    if (r.ok) { const d = await r.json(); ut.push({ id, navn: d.navn, eier: d.eier, medlemmer: d.medlemmer }); }
  }
  if (ut.length) await intern(reg, "/steder", { steder: ut });
}

async function valhalla(req, env, epost, rolle, url) {
  const deler = url.pathname.split("/").filter(Boolean).slice(2); // etter api/valhalla
  const reg = registerStub(env);
  const m = req.method;
  if (deler[0] === "soknader") return soknadAdmin(req, env, url, epost);
  if (m === "GET" && (deler.length === 0 || deler[0] === "oversikt" || deler[0] === "steder")) await finnHjem(env, epost, url.searchParams.has("synk"));
  if (deler.length === 0 || deler[0] === "oversikt") {
    const o = await (await intern(reg, "/oversikt", {})).json();
    return json({ ...o, soknader: kreverGodkjenning(env), meg: epost, eier: rolle.eier, rolle: rolle.nivaa, tjenesteeiere: eierListe(env), access: !!(env.ACCESS_TEAM_DOMAIN && env.ACCESS_AUD), vedlikehold: await (await intern(reg, "/vedlikehold", {})).json(),
      kunngjoring: await (await intern(reg, "/kunngjoring", {})).json() });
  }
  if (deler[0] === "vedlikehold" && m === "POST") {
    const b = await lesJson(req);
    const r = await intern(reg, "/vedlikehold-sett", { ...b, av: epost });
    VH = { t: 0, v: { aktiv: false } };
    await logg(env, "vedlikehold", "", { av: epost, tekst: b.aktiv ? "på" + (b.melding ? ": " + b.melding : "") : "av" });
    return r;
  }
  // --- kontrollsenter: logg, statistikk, alle enheter
  if (deler[0] === "logg" && m === "GET") {
    const q = url.searchParams, n = (k) => q.get(k) || undefined;
    return intern(reg, "/logg", { epost: n("epost"), type: n("type"), sted: n("sted"), enhet: n("enhet"), land: n("land"), by: q.has("by") ? q.get("by") : undefined, q: n("q"), ip: n("ip"), for: n("for"),
      limit: Number(q.get("limit")) || 150, siden: Number(q.get("siden")) || undefined, til: Number(q.get("til")) || undefined });
  }
  if (deler[0] === "statistikk" && m === "GET") return intern(reg, "/statistikk", { dager: Number(url.searchParams.get("dager")) || 1 });
  // --- Innlogginger i verden: per land og by, med koordinater (omtrentlige, fra Cloudflare)
  if (deler[0] === "innlogginger" && m === "GET") {
    const periode = url.searchParams.get("periode") || "7d";
    if (!PERIODER[periode]) return feil(400, "periode må være 24t, 7d eller 30d");
    const r = await (await intern(reg, "/innlogginger", { sek: PERIODER[periode] })).json();
    return json({ periode, ...r });
  }
  // --- Tjenester og servere: alle selvhostede tjenester som er koblet til Skjold Cloud (aldri hemmeligheter).
  // Egen sti: GET /servere (lenger ned) er formatet Valhalla-panelet bruker, med koblingsnøklene.
  if (deler[0] === "serverliste" && deler.length === 1 && m === "GET") {
    const { servere } = await (await intern(reg, "/cloud/servere-alle", {})).json();
    const naa = Math.floor(Date.now() / 1000);
    return json(servere.map((x) => ({ id: x.id, navn: x.name, kind: x.kind, type: servertype(x.kind)?.navn || TJENESTENAVN[x.kind] || x.kind, versjon: x.version || "",
      eier: x.eier, medlemmer: (x.medlemmer || []).length, laget: x.laget || null, sist: x.sist || x.laget || null,
      status: !x.sist && !x.laget ? "ukjent" : naa - (x.sist || x.laget) <= SERVER_STILLE ? "oppe" : "stille",
      adresse: x.remote && x.remote.enabled ? x.remote.hostname : x.urls?.remote ? vertAv(x.urls.remote) : "",
      fjerntilgang: !!(x.remote && x.remote.enabled), helse: x.helse ? { disk: x.helse.disk || [], backup_sist: x.helse.backup_sist ?? null } : null,
      oppdatering: x.oppdatering ? { siste_versjon: x.oppdatering.siste || "", kan_oppdatere: !!x.oppdatering.kan } : null }))
      .sort((a, b) => (b.sist || 0) - (a.sist || 0)));
  }
  // --- Sikkerhet: totrinn-dekning, sperrede kontoer, mislykkede innlogginger og aktive «logg inn som»-økter
  if (deler[0] === "sikkerhet" && m === "GET") {
    const naa = Math.floor(Date.now() / 1000), eiere = eierListe(env);
    const kontoer = await (await intern(reg, "/kontoer", {})).json();
    const [feilet, som] = await Promise.all([
      intern(reg, "/logg", { type: "bekreft_feil,sperret_forsok", siden: naa - 7 * 86400, limit: 1000 }).then((r) => r.json()),
      intern(reg, "/logg", { type: "som_start,som_slutt", siden: naa - SOM_TID, limit: 500 }).then((r) => r.json())]);
    const perKonto = new Map();
    for (const h of feilet.hendelser) {
      const x = perKonto.get(h.epost) || { epost: h.epost, antall: 0, sist: 0, sperret: 0, ip: "" };
      x.antall++; if (h.type === "sperret_forsok") x.sperret++;
      if (h.t > x.sist) { x.sist = h.t; x.ip = h.ip || ""; x.sted = [h.by, h.land].filter(Boolean).join(", "); }
      perKonto.set(h.epost, x);
    }
    // aktive «som»-økter: start i den siste timen uten en senere slutt for samme admin og konto
    const aktive = new Map();
    for (const h of [...som.hendelser].reverse()) {
      const k = (h.av || "") + "|" + h.epost;
      if (h.type === "som_start") aktive.set(k, { admin: h.av || "", epost: h.epost, start: h.t, utloper: h.t + SOM_TID, ip: h.ip || "" });
      else aktive.delete(k);
    }
    const rolleAv = (k) => (eiere.includes(k.epost) ? "eier" : k.admin ? "admin" : k.support ? "support" : null);
    return json({
      kontoer: kontoer.length, medTotrinn: kontoer.filter((k) => k.tofa).length,
      rollerUtenTotrinn: [...kontoer.filter((k) => rolleAv(k) && !k.tofa).map((k) => ({ epost: k.epost, rolle: rolleAv(k), sist: k.sist || null })),
        ...eiere.filter((e) => !kontoer.some((k) => k.epost === e)).map((e) => ({ epost: e, rolle: "eier", sist: null }))],
      sperrede: kontoer.filter((k) => k.sperret).map((k) => ({ epost: k.epost, sist: k.sist || null })),
      mislykket: { antall24t: feilet.hendelser.filter((h) => h.t > naa - 86400).length, antall7d: feilet.hendelser.length,
        perKonto: [...perKonto.values()].sort((a, b) => b.antall - a.antall || b.sist - a.sist).slice(0, 50), siste: feilet.hendelser.slice(0, 50) },
      somAktive: [...aktive.values()].filter((x) => x.utloper > naa).sort((a, b) => b.start - a.start),
    });
  }
  // --- Roller og administratorer
  if (deler[0] === "roller" && m === "GET") {
    const eiere = eierListe(env), kontoer = await (await intern(reg, "/kontoer", {})).json();
    const finn = (e) => kontoer.find((k) => k.epost === e) || { epost: e };
    return json({ kanEndre: rolle.eier, roller: [
      ...eiere.map((e) => ({ epost: e, rolle: "eier", tofa: !!finn(e).tofa, sist: finn(e).sist || null })),
      ...kontoer.filter((k) => !eiere.includes(k.epost) && (k.admin || k.support)).map((k) => ({ epost: k.epost, rolle: k.admin ? "admin" : "support", tofa: !!k.tofa, sist: k.sist || null }))] });
  }
  const nyttSvar = await valhallaDrift(req, env, epost, rolle, url, deler);
  if (nyttSvar) return nyttSvar;
  if (deler[0] === "enheter" && m === "GET") {
    const { steder } = await (await intern(reg, "/steder-liste", {})).json();
    const ut = [];
    await Promise.all(steder.slice(0, 300).map(async (x) => {
      const r = await intern(stedStub(env, x.id), "/admin", {});
      if (!r.ok) return;
      const d = await r.json();
      for (const e of d.enheter || []) ut.push({ ...e, sted: x.id, stedNavn: d.navn, eier: d.eier });
    }));
    return json(ut.sort((a, b) => Number(b.online) - Number(a.online) || (b.sist || 0) - (a.sist || 0)));
  }
  // --- logg inn som en annen konto (bare tjenesteeieren)
  if (deler[0] === "som") {
    if (!rolle.eier) return feil(403, "bare tjenesteeieren kan logge inn som andre");
    if (m === "DELETE") {
      const s = await lesSom(req, env, epost);
      if (s) await logg(env, "som_slutt", s.epost, { av: epost });
      return json({ ok: true }, 200, { "set-cookie": "skjold_som=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None" });
    }
    if (m === "POST") {
      const mål = String((await lesJson(req)).epost || "").trim().toLowerCase();
      if (!gyldigEpost(mål)) return feil(400, "ugyldig e-postadresse");
      if (mål === epost) return feil(400, "det er deg");
      if (eierListe(env).includes(mål)) return feil(403, "kan ikke logge inn som en annen tjenesteeier");
      const k = await (await intern(reg, "/kontoer", {})).json();
      if (!k.some((x) => x.epost === mål)) return feil(404, "ukjent konto");
      await logg(env, "som_start", mål, { av: epost, ...kilde(req) });
      return json({ ok: true, epost: mål, utloper: Math.floor(Date.now() / 1000) + SOM_TID }, 200, { "set-cookie": await somCookie(env, epost, mål) });
    }
  }
  if (deler[0] === "kontoer" && deler.length === 1 && m === "GET") return intern(reg, "/kontoer", {});
  if (deler[0] === "kontoer" && deler.length === 2 && m === "GET") {
    const mål = decodeURIComponent(deler[1]).toLowerCase(), k = kontoStub(env, mål);
    const alle = await (await intern(reg, "/kontoer", {})).json();
    const reg1 = alle.find((x) => x.epost === mål);
    if (!reg1) return feil(404, "ukjent konto");
    const [info, okter, liste, sync, hendelser] = await Promise.all([
      intern(k, "/konto/info", { epost: mål }).then((r) => r.json()), intern(k, "/okt/liste", {}).then((r) => r.json()),
      intern(k, "/liste").then((r) => r.json()), intern(k, "/sync/oversikt", {}).then((r) => r.json()),
      intern(reg, "/logg", { epost: mål, limit: 150 }).then((r) => r.json())]);
    const steder = await Promise.all((liste.steder || []).map(async (x) => {
      const r = await intern(stedStub(env, x.id), "/admin", {});
      return r.ok ? { ...(await r.json()) } : { ...x, feil: true };
    }));
    const [alleSrv, alleNokler, alleApper, samtykker, passord] = await Promise.all([
      intern(reg, "/cloud/alle-servere", {}).then((r) => r.json()), intern(reg, "/cloud/alle-autonokler", {}).then((r) => r.json()),
      intern(reg, "/oidc/alle-klienter", {}).then((r) => r.json()), intern(reg, "/oidc/samtykker", { epost: mål }).then((r) => r.json()),
      intern(k, "/konto/passord/info", {}).then((r) => r.json())]);
    return json({ ...reg1, tjenesteeier: eierListe(env).includes(mål), profil: info, okter, steder, sync: sync.deler || [], hendelser: hendelser.hendelser,
      servere: alleSrv.servere.filter((x) => x.eier === mål || (x.medlemmer || []).some((y) => y.epost === mål)).map(serverUt),
      nokler: alleNokler.nokler.filter((x) => x.eier === mål).map(nokkelUt), apper: alleApper.klienter.filter((x) => x.eier === mål).map(klientUt),
      samtykker: samtykker.samtykker || [], passord: { har: !!passord.harPassord, endret: passord.endret || null } });
  }
  if (deler[0] === "kontoer" && deler.length === 2 && m === "POST") {
    const mål = decodeURIComponent(deler[1]).toLowerCase(), b = await lesJson(req);
    // En administrator kan ikke logge ut, slette, sperre, gi nytt navn til eller slå av totrinn for tjenesteeieren eller
    // andre administratorer – bare tjenesteeieren kan det (ellers kunne én admin svekke sikkerheten til eieren).
    if (!rolle.eier && mål !== epost && (eierListe(env).includes(mål) || (await (await intern(reg, "/bruker-les", { epost: mål })).json()).admin)) {
      return feil(403, "bare tjenesteeieren kan endre tjenesteeieren eller andre administratorer");
    }
    if (b.send) {   // e-post til kontoen fra Skjold Post (bare tjenesteeieren, som «Send e-post»)
      if (!rolle.eier) return feil(403, "bare tjenesteeieren kan sende e-post fra domenet");
      const o = post.postOppsett(env);
      if (!o.aktiv) return feil(503, "Skjold Post er ikke satt opp (SMTP_TOKEN mangler)");
      const emne = String(b.send.emne || "").replace(/[\r\n]+/g, " ").trim().slice(0, 200), tekst = String(b.send.tekst || "").slice(0, 20000);
      if (!emne || !tekst.trim()) return feil(400, "emne og tekst må fylles ut");
      if (!(await (await intern(reg, "/bruker-les", { epost: mål })).json()).forst) return feil(404, "ukjent konto");
      const rl = await (await intern(reg, "/cloud/tell", { nokkel: "pb|" + epost, maks: POST_BREV_PER_TIME })).json();
      if (!rl.ok) return feil(429, "for mange e-poster – prøv igjen om en time");
      const r = await post.send(env, connect, { til: mål, ...post.MALER.brev({ emne, tekst }), auto: false, mal: "brev" });
      await logg(env, "admin_epost", mål, { av: epost, tekst: emne.slice(0, 80) + (r.sendt ? ": sendt" : ": ikke sendt (" + r.grunn + ")") });
      return r.sendt ? json({ ok: true, sendt: true }) : json({ feil: "E-posten ble ikke sendt: " + (r.melding || r.grunn), grunn: r.grunn }, 502);
    }
    if (b.loggUt || b.slettOkt) {   // logg ut alle (eller én) av kontoens enheter
      const k = kontoStub(env, mål);
      if (b.slettOkt) { await intern(k, "/okt/slett", { sid: String(b.slettOkt) }); OKT_CACHE.delete(mål + "|" + b.slettOkt); }
      else { const l = await (await intern(k, "/okt/liste", {})).json(); await intern(k, "/okt/slett-alle", {}); for (const x of l) OKT_CACHE.delete(mål + "|" + x.sid); }
      await logg(env, "admin_utlogget", mål, { av: epost, tekst: b.slettOkt ? "én enhet" : "alle enheter" });
      return json({ ok: true });
    }
    if (typeof b.navn === "string") {
      const r = await intern(kontoStub(env, mål), "/konto/profil", { navn: b.navn });
      await logg(env, "admin_profil", mål, { av: epost, tekst: "navn: " + b.navn.slice(0, 60) });
      return r;
    }
    if (b.slett) {
      if (eierListe(env).includes(mål)) return feil(400, "tjenesteeieren kan ikke slettes");
      const { steder } = await (await intern(kontoStub(env, mål), "/liste")).json();
      for (const x of steder || []) {
        const o = await intern(stedStub(env, x.id), "/admin", {});
        if (o.ok && (await o.json()).eier === mål) return feil(409, "kontoen eier «" + x.navn + "» – overfør eierskapet eller slett hjemmet først");
      }
      for (const x of steder || []) { const r = await intern(stedStub(env, x.id), "/admin-endre", { fjern: mål }); if (r.ok) await synkMedlemmer(env, x.id, await r.json()); }
      await intern(kontoStub(env, mål), "/konto/slett", {}); await intern(kontoStub(env, mål), "/okt/slett-alle", {});
      await intern(reg, "/bruker-slett", { epost: mål }); ROLLE_CACHE.delete(mål);
      await logg(env, "admin_konto_slettet", mål, { av: epost });
      return json({ ok: true });
    }
    // rolle: «admin», «support» eller «ingen» – kortform for admin/support (bakoverkompatibelt med { admin })
    if (typeof b.rolle === "string") {
      if (!["admin", "support", "ingen"].includes(b.rolle)) return feil(400, "ukjent rolle");
      b.admin = b.rolle === "admin"; b.support = b.rolle === "support"; delete b.rolle;
    }
    if (("admin" in b || "support" in b) && !rolle.eier) return feil(403, "bare tjenesteeieren kan gi eller ta tilgang til Administrasjon");
    if (("admin" in b || "support" in b) && eierListe(env).includes(mål)) return feil(400, "tjenesteeieren har alltid full tilgang");
    if (eierListe(env).includes(mål) && b.sperret) return feil(400, "tjenesteeieren kan ikke sperres");
    if (b.tofaAv) {   // brukeren har mistet telefonen og reservekodene: slå av totrinnsbekreftelsen
      await intern(kontoStub(env, mål), "/konto/2fa/tilbakestill", {});
      await intern(reg, "/bruker-sett", { epost: mål, tofa: false });
      ROLLE_CACHE.delete(mål);
      await logg(env, "admin_totrinn_tilbakestilt", mål, { av: epost });
      await sikkerhetsVarsel(env, utsteder(env, url), mål, { tittel: "En administrator har slått av totrinnsbekreftelsen",
        tekst: "Kodeapp, passkeys og reservekoder er fjernet fra kontoen, slik at du kan logge inn igjen. Slå på totrinnsbekreftelse på nytt under Sikkerhet.",
        notis: "Ba du ikke om dette? Svar Skjold Lab på en annen måte enn e-post med en gang, og bytt passord." });
      return json({ epost: mål, tofa: false });
    }
    const for_ = "admin" in b || "support" in b ? (await (await intern(reg, "/kontoer", {})).json()).find((x) => x.epost === mål) || {} : {};
    const r = await intern(reg, "/bruker-sett", { epost: mål, ...("sperret" in b ? { sperret: !!b.sperret } : {}), ...("admin" in b ? { admin: !!b.admin } : {}),
      ...("support" in b ? { support: !!b.support } : {}) });
    ROLLE_CACHE.delete(mål);
    if ("sperret" in b) await logg(env, b.sperret ? "admin_sperret" : "admin_sperring_opphevet", mål, { av: epost });
    // rolleendringer loggføres bare når de faktisk endrer noe
    if ("admin" in b && !!b.admin !== !!for_.admin) await logg(env, b.admin ? "admin_gitt" : "admin_fjernet", mål, { av: epost });
    if ("support" in b && !!b.support !== !!for_.support) await logg(env, b.support ? "admin_support_gitt" : "admin_support_fjernet", mål, { av: epost });
    return r;
  }
  if (deler[0] === "steder" && deler.length === 1 && m === "GET") {
    const { steder } = await (await intern(reg, "/steder-liste", {})).json();
    const ut = await Promise.all(steder.slice(0, 300).map(async (x) => {
      const r = await intern(stedStub(env, x.id), "/admin", {});
      if (r.status === 404) { await intern(reg, "/sted-slett", { id: x.id }); return null; }
      return r.ok ? { ...x, ...(await r.json()) } : { ...x, feil: true };
    }));
    return json(ut.filter(Boolean));
  }
  if (deler[0] === "steder" && deler.length === 4 && deler[2] === "enheter" && m === "DELETE") {
    const id = deler[1], eid = decodeURIComponent(deler[3]);
    if (!/^st_[a-z2-7]+$/.test(id)) return feil(404, "ukjent sted");
    const r = await intern(stedStub(env, id), "/admin-fjern-enhet", { id: eid });
    if (r.ok) await logg(env, "admin_enhet_fjernet", "", { av: epost, sted: id, enhet: eid });
    return r;
  }
  if (deler[0] === "steder" && deler.length === 2) {
    const id = deler[1];
    if (!/^st_[a-z2-7]+$/.test(id)) return feil(404, "ukjent sted");
    if (m === "GET") {
      const r = await intern(stedStub(env, id), "/admin", {});
      if (!r.ok) return r;
      return json({ ...(await r.json()), hendelser: (await (await intern(reg, "/logg", { sted: id, limit: 150 })).json()).hendelser });
    }
    if (m === "DELETE") {
      const r = await intern(stedStub(env, id), "/admin-slett", {});
      if (!r.ok) return r;
      const svar = await r.json();
      for (const x of svar.medlemmer || []) await intern(kontoStub(env, x), "/fjern", { id });
      await intern(reg, "/sted-slett", { id });
      await logg(env, "admin_hjem_slettet", svar.eier || "", { av: epost, sted: id, tekst: svar.navn || "" });
      return json({ ok: true });
    }
    if (m === "POST") {
      const b = await lesJson(req);
      if (typeof b.navn === "string") {
        const r = await intern(stedStub(env, id), "/admin-navn", { navn: b.navn });
        if (!r.ok) return r;
        const svar = await r.json();
        for (const x of svar.medlemmer || []) await intern(kontoStub(env, x), "/navn", { id, navn: svar.navn });
        await intern(reg, "/steder", { steder: [svar] });
        await logg(env, "admin_hjem_navn", svar.eier, { av: epost, sted: id, tekst: svar.navn });
        return json(svar);
      }
      if (b.leggTil && !gyldigEpost(b.leggTil)) return feil(400, "ugyldig e-postadresse");
      const r = await intern(stedStub(env, id), "/admin-endre", b);
      if (!r.ok) return r;
      const svar = await r.json();
      await synkMedlemmer(env, id, svar);
      await logg(env, "admin_deling", svar.eier, { av: epost, sted: id, tekst: b.leggTil ? "la til " + b.leggTil : b.fjern ? "fjernet " + b.fjern : b.eier ? "ny eier " + b.eier : "" });
      return json(svar);
    }
  }
  return feil(404, "finnes ikke");
}

// ---------- Valhalla: drift og overvåking (helse, servere, vern, apper, kunngjøring, Skjold Post) ----------
// Ingen hemmeligheter går til nettleseren: serverhemmeligheter, klienthemmeligheter, tunnel-id-er og hashene av
// koblingsnøklene blir i registeret, og miljøvariabler som er hemmelige vises bare som «satt / ikke satt».
function serverUt(srv) {
  const r = srv.remote || {};
  return { id: srv.id, eier: srv.eier, kind: srv.kind, produkt: servertype(srv.kind)?.navn || srv.kind, name: srv.name, version: srv.version || "",
    urls: { remote: (srv.urls && srv.urls.remote) || "", local: (srv.urls && srv.urls.local) || [] }, laget: srv.laget || 0, sist: srv.sist || 0,
    oidc: !!srv.client_id, auto: !!srv.instans,
    remote: r.enabled ? { enabled: true, hostname: r.hostname, url: r.url } : { enabled: false, ...(r.feil ? { feil: String(r.feil).slice(0, 200) } : {}) },
    medlemmer: medlemmer(srv).map((x) => ({ epost: x.epost, rolle: x.rolle, lagtTil: x.lagtTil || srv.laget })) };
}
const nokkelUt = (n) => ({ id: n.id, eier: n.eier, navn: n.navn, laget: n.laget, sist: n.sist || null, antall: n.antall || 0, slutt: n.slutt || "" });
const klientUt = (k) => ({ id: k.id, navn: k.navn, eier: k.eier, redirects: k.redirects || [], opprettet: k.opprettet || 0, server: k.server || "", brukere: k.brukere || 0 });
/** Miljøvariablene Valhalla viser. Hemmelige vises bare som satt / ikke satt. */
const INNSTILLINGER = [["ACCESS_TEAM_DOMAIN"], ["ACCESS_AUD", 1], ["OWNER_EMAILS"], ["SESSION_SECRET", 1], ["PASSKEY_RP_ID"], ["PASSKEY_ORIGINS"], ["OIDC_ISSUER"],
  ["TILLATTE_OPPHAV"], ["CF_ACCOUNT_ID", 1], ["CF_API_TOKEN", 1], ["MEDIA_TUNNEL_ZONE"], ["SMTP_VERT"], ["SMTP_PORT"], ["SMTP_SIKKERHET"], ["SMTP_BRUKER"],
  ["SMTP_TOKEN", 1], ["SMTP_TOKENS", 1], ["POST_NAVN"], ["MOD_TOKEN", 1], ["DEV_INSECURE"], ["GOOGLE_CLIENT_ID"], ["GOOGLE_CLIENT_SECRET", 1], ["GOOGLE_TOKEN_KEY", 1]];
/** Google-klienten til helse og Valhalla: aldri hemmeligheten, bare om den er satt. */
async function googleStatus(env, url) {
  const k = await googleKlient(env);
  const lagret = k ? null : (await (await intern(registerStub(env), "/google/klient-hent", {})).json()).verdi;
  return { klar: !!k, kilde: k ? k.kilde : null, id: k ? k.id : (lagret && lagret.id) || "", secret: !!k || !!(lagret && lagret.boks),
    ...(lagret && !k ? { feil: "den lagrede hemmeligheten kan ikke åpnes (er GOOGLE_TOKEN_KEY eller SESSION_SECRET endret?) – legg den inn på nytt" } : {}),
    callback: utsteder(env, url) + "/google/callback" };
}
const POST_TYPER = "post_brev,post_deling,post_innlogging,post_passord,invitasjon,admin_epost,admin_post_test";
async function valhallaDrift(req, env, epost, rolle, url, deler) {
  const reg = registerStub(env), m = req.method;
  // --- helse for Cloud selv
  if (deler[0] === "helse" && m === "GET") {
    const maal = async (navn, f) => {
      const t0 = Date.now();
      try { const r = await f(); await r.arrayBuffer(); return { navn, ok: r.status < 500, ms: Date.now() - t0, status: r.status }; }
      catch (e) { return { navn, ok: false, ms: Date.now() - t0, feil: String(e.message || e).slice(0, 160) }; }
    };
    const { steder } = await (await intern(reg, "/steder-liste", {})).json();
    const [dob, sendinger, feilede, noekkel, alle] = await Promise.all([
      Promise.all([
        maal("Register", () => intern(reg, "/vedlikehold", {})),
        maal("Konto", () => intern(kontoStub(env, epost), "/okt/liste", {})),
        steder[0] ? maal("Sted", () => intern(stedStub(env, steder[0].id), "/admin", {})) : Promise.resolve({ navn: "Sted", ok: true, ms: 0, tekst: "ingen hjem å sjekke" }),
        maal("Koder", () => intern(koderStub(env), "/helse", {})),
        maal("Delinger", () => delingStub(env).fetch(new Request("https://do/helse"))),
        maal("Høyttalere", () => hoyttalerStub(env).fetch(new Request("https://do/hoyttaler/helse")))]),
      intern(reg, "/logg", { type: POST_TYPER, limit: 50 }).then((r) => r.json()),
      intern(reg, "/logg", { type: POST_TYPER, q: "ikke sendt", limit: 10 }).then((r) => r.json()),
      intern(reg, "/oidc/noekkel-info", {}).then((r) => r.json()),
      intern(reg, "/cloud/alle-servere", {}).then((r) => r.json())]);
    const o = post.postOppsett(env), v = env.CF_VERSION_METADATA;
    let cfApi = null;
    if (url.searchParams.get("cf") === "1" && tunnelPa(env)) {
      try { await cf(env, "GET", "/accounts/" + env.CF_ACCOUNT_ID + "/tokens/verify"); cfApi = { ok: true }; }
      catch (e) { try { await cf(env, "GET", "/user/tokens/verify"); cfApi = { ok: true }; } catch (e2) { cfApi = { ok: false, feil: String(e2.message || e2).slice(0, 200) }; } }
    }
    const naa = Math.floor(Date.now() / 1000), dogn = naa - 86400;
    return json({
      worker: { versjon: v ? { id: v.id || "", tag: v.tag || "", tid: v.timestamp || "" } : null, colo: (req.cf && req.cf.colo) || "", tid: naa },
      durable: dob,
      post: { aktiv: o.aktiv, vert: o.vert, port: o.port, sikkerhet: o.sikkerhet, navn: o.navn, avsendere: o.avsendere.map((x) => x.adresse),
        sendt24t: sendinger.hendelser.filter((h) => h.t > dogn && !/ikke sendt/.test(h.tekst || "")).length,
        feil24t: feilede.hendelser.filter((h) => h.t > dogn).length, siste: sendinger.hendelser.slice(0, 8), feilede: feilede.hendelser },
      oidc: { ...noekkel, utsteder: utsteder(env, url) },
      tunnel: { pa: tunnelPa(env), sone: tunnelSone(env), konto: !!env.CF_ACCOUNT_ID, token: !!env.CF_API_TOKEN, cfApi,
        med: alle.servere.filter((x) => x.remote && x.remote.enabled).length, feil: alle.servere.filter((x) => x.remote && !x.remote.enabled && x.remote.feil).length },
      google: await googleStatus(env, url),
      appLenker: await appLenkerStatus(env),
      access: !!(env.ACCESS_TEAM_DOMAIN && env.ACCESS_AUD), utvikler: String(env.DEV_INSECURE || "") === "1",
      innstillinger: INNSTILLINGER.map(([navn, hemmelig]) => ({ navn, satt: !!env[navn], ...(hemmelig ? { hemmelig: true } : { verdi: env[navn] ? String(env[navn]).slice(0, 300) : "" }) })),
      grenser: [
        ["Vern per IP", VERN.ip.grense + " feil på " + VERN.ip.vindu / 60 + " min gir lås, lengst " + VERN.ip.maks / 3600 + " t"],
        ["Vern per konto", VERN.konto.grense + " feil på " + VERN.konto.vindu / 60 + " min gir lås, lengst " + VERN.konto.maks / 3600 + " t"],
        ["Passkey-forsøk", INN_MAKS_PER_TIME + " per IP i timen"], ["«Er det deg?»", GODKJENN_PER_TIME + " per konto i timen"],
        ["Økter", "utløper etter " + OKT_DAGER + " dager"], ["Logg inn som", SOM_TID / 60 + " minutter"],
        ["Hendelsesloggen", LOGG_MAKS.toLocaleString("nb-NO") + " hendelser"], ["Invitasjoner", INV_DAGER + " dager, " + INV_PER_TIME + " per konto i timen"],
        ["Kobling med kode", KOBLE_MAKS_PER_TIME + " per IP i timen"], ["Apper (OIDC)", OIDC_MAKS_KLIENTER + " per konto, refresh-token " + OIDC_RT_SEK / 86400 + " dager"],
        ["Send e-post", POST_BREV_PER_TIME + " per tjenesteeier i timen"], ["Delings-e-post", POST_DEL_PER_SERVER + " per server, " + POST_DEL_PER_MOTTAKER + " per mottaker i timen"],
        ["Kalender-e-post", POST_KAL_MAKS_MOTTAKERE + " mottakere per melding, " + POST_KAL_PER_SERVER + " per server i timen og " + POST_KAL_PER_SERVER_DAG + " i døgnet, " + POST_KAL_PER_MOTTAKER + " per mottaker i timen"],
        ["«Ny innlogging»", POST_INNLOGGING_PER_TIME + " per konto i timen"]].map(([navn, verdi]) => ({ navn, verdi })),
    });
  }
  // --- Google-klienten (Google Kalender med ett klikk): bare tjenesteeieren. Hemmeligheten sendes aldri tilbake.
  if (deler[0] === "google-klient" && deler.length === 1 && (m === "PUT" || m === "DELETE")) {
    if (!rolle.eier) return feil(403, "bare tjenesteeieren kan endre Google-klienten");
    if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) return feil(409, "Google-klienten styres fra Cloudflare (GOOGLE_CLIENT_ID og GOOGLE_CLIENT_SECRET) – fjern dem der først");
    if (m === "DELETE") {
      await intern(reg, "/google/klient-slett", {});
      GK = { t: 0, v: null };
      await logg(env, "admin_google_klient", "", { av: epost, tekst: "fjernet" });
      return json({ ok: true, google: await googleStatus(env, url) });
    }
    const b = await lesJson(req);
    const id = String(b.id || "").trim(), secret = String(b.secret || "").trim();
    if (!G_KLIENT_ID.test(id)) return feil(400, "Client ID må slutte på .apps.googleusercontent.com");
    if (!secret) return feil(400, "Client Secret mangler");
    if (secret.length < 8 || secret.length > 200 || /\s/.test(secret)) return feil(400, "Client Secret ser ikke riktig ut (8–200 tegn uten mellomrom)");
    await intern(reg, "/google/klient-sett", { verdi: { id, boks: await googleLaas(env, "skjold-google-klient", "skjold-google-klient", "google-klient|" + id, secret),
      av: epost, t: Math.floor(Date.now() / 1000) } });
    GK = { t: 0, v: null };
    await logg(env, "admin_google_klient", "", { av: epost, tekst: "lagret" });
    return json({ ok: true, google: await googleStatus(env, url) });
  }
  // --- App-lenker (Apple Team ID og Android-fingeravtrykk): bare tjenesteeieren. Ikke hemmelig, men bestemmer hvilke apper
  // som får åpne lenkene på alle adressene under domenet.
  if (deler[0] === "app-lenker" && deler.length === 1 && (m === "PUT" || m === "DELETE")) {
    if (!rolle.eier) return feil(403, "bare tjenesteeieren kan endre app-lenkene");
    if (m === "DELETE") {
      await intern(reg, "/app-lenker-slett", {});
      AL = { t: 0, v: null };
      await logg(env, "admin_app_lenker", "", { av: epost, tekst: "fjernet" });
      return json({ ok: true, appLenker: await appLenkerStatus(env) });
    }
    const v = appLenkerInn(await lesJson(req));
    if (v.feil) return feil(400, v.feil);
    await intern(reg, "/app-lenker-sett", { verdi: { ...v, av: epost, t: Math.floor(Date.now() / 1000) } });
    AL = { t: 0, v: null };
    await logg(env, "admin_app_lenker", "", { av: epost, tekst: "lagret" });
    return json({ ok: true, appLenker: await appLenkerStatus(env) });
  }
  // --- alle koblede servere og koblingsnøkler
  if (deler[0] === "servere" && deler.length === 1 && m === "GET") {
    const [s, n] = await Promise.all([intern(reg, "/cloud/alle-servere", {}).then((r) => r.json()), intern(reg, "/cloud/alle-autonokler", {}).then((r) => r.json())]);
    return json({ servere: s.servere.map(serverUt).sort((a, x) => x.sist - a.sist), nokler: n.nokler.map(nokkelUt).sort((a, x) => (x.sist || x.laget) - (a.sist || a.laget)) });
  }
  if (deler[0] === "servere" && deler.length === 2 && m === "DELETE") {   // koble fra: samme som når serveren kobler seg fra selv
    const id = deler[1];
    if (!/^srv_[a-z0-9]+$/.test(id)) return feil(404, "ukjent server");
    const srv = (await (await intern(reg, "/cloud/server-hent", { id })).json()).server;
    if (!srv) return feil(404, "ukjent server");
    await fjerntilgangAv(env, reg, srv).catch(() => {});
    await intern(reg, "/cloud/server-slett", { id: srv.id });
    if (srv.client_id) await intern(reg, "/oidc/klient-slett", { id: srv.client_id });
    await alleFliser(env, srv, true);
    await logg(env, "admin_server_fjernet", srv.eier, { av: epost, tekst: (srv.name || srv.kind) + " (" + srv.id + ")" });
    return json({ ok: true });
  }
  if (deler[0] === "autonokler" && deler.length === 2 && m === "DELETE") {
    const r = await (await intern(reg, "/cloud/autonokkel-slett-id", { id: deler[1] })).json();
    if (!r.ok) return feil(404, "ukjent nøkkel");
    await logg(env, "admin_autonokkel_slettet", r.nokkel.eier, { av: epost, tekst: r.nokkel.navn });
    return json({ ok: true });
  }
  // --- vernet: låste IP-er og kontoer
  if (deler[0] === "vern" && deler.length === 1 && m === "GET") {
    const { vern } = await (await intern(reg, "/vern/liste", {})).json();
    const naa = Math.floor(Date.now() / 1000);
    return json({ vern: vern.map((v) => ({ ...v, type: v.nokkel.startsWith("konto:") ? "konto" : "ip", hvem: v.nokkel.startsWith("konto:") ? v.nokkel.slice(6) : v.nokkel.slice(3, 15), laast: v.laas > naa })) });
  }
  if (deler[0] === "vern" && deler[1] === "opphev" && m === "POST") {
    const nokkel = String((await lesJson(req)).nokkel || "");
    if (!/^(ip:[0-9a-f]{40}|konto:[^\s]{3,254})$/.test(nokkel)) return feil(400, "ugyldig nøkkel");
    const r = await (await intern(reg, "/vern/opphev", { nokkel })).json();
    if (!r.ok) return feil(404, "ingen lås å oppheve");
    await logg(env, "admin_vern_opphevet", nokkel.startsWith("konto:") ? nokkel.slice(6) : "", { av: epost, tekst: nokkel.startsWith("konto:") ? "konto" : "IP " + nokkel.slice(3, 15) });
    return json({ ok: true });
  }
  // --- apper (OIDC-klienter) for alle kontoer
  if (deler[0] === "apper" && deler.length === 1 && m === "GET") {
    const { klienter } = await (await intern(reg, "/oidc/alle-klienter", {})).json();
    return json({ apper: klienter.map(klientUt).sort((a, x) => x.opprettet - a.opprettet) });
  }
  if (deler[0] === "apper" && deler.length === 2 && m === "DELETE") {
    const k = (await (await intern(reg, "/oidc/klient-hent", { id: deler[1] })).json()).klient;
    if (!k) return feil(404, "ukjent app");
    if (k.server) return feil(409, "appen hører til en koblet server – koble fra serveren i stedet");
    await intern(reg, "/oidc/klient-slett", { id: k.id });
    await logg(env, "admin_app_slettet", k.eier, { av: epost, tekst: k.navn });
    return json({ ok: true });
  }
  // --- kunngjøring til alle brukere
  if (deler[0] === "kunngjoring" && m === "POST") {
    const b = await lesJson(req);
    const v = await (await intern(reg, "/kunngjoring-sett", { ...b, av: epost })).json();
    KG = { t: 0, v: { aktiv: false } };
    await logg(env, "admin_kunngjoring", "", { av: epost, tekst: v.aktiv ? "på: " + v.tekst.slice(0, 120) : "av" });
    return json(v);
  }
  // --- Skjold Post: testsending til deg selv
  if (deler[0] === "post" && deler[1] === "test" && m === "POST") {
    const o = post.postOppsett(env);
    if (!o.aktiv) return feil(503, "Skjold Post er ikke satt opp (SMTP_TOKEN mangler)");
    const rl = await (await intern(reg, "/cloud/tell", { nokkel: "pt|" + epost, maks: 5 })).json();
    if (!rl.ok) return feil(429, "høyst fem testsendinger i timen");
    const r = await post.send(env, connect, { til: epost, ...post.MALER.brev({ emne: "Test fra Skjold Cloud",
      tekst: "Dette er en testsending fra Administrasjon i Skjold Cloud. Kommer den fram, virker Skjold Post." }), auto: true, mal: "test" });
    await logg(env, "admin_post_test", epost, { av: epost, tekst: r.sendt ? "sendt" : "ikke sendt (" + r.grunn + ")" });
    return r.sendt ? json({ ok: true, sendt: true }) : json({ feil: "Testen ble ikke sendt: " + (r.melding || r.grunn), grunn: r.grunn }, 502);
  }
  return null;
}

// ---------- «Uten hjem», flytting og familie (docs/HJEM-FAMILIE-KONTRAKT.md) ----------
/** Id-en til kontoens «Uten hjem». Lager stedet om det mangler (også om det er slettet i Valhalla). */
async function egetSted(env, epost) {
  const { id } = await (await intern(kontoStub(env, epost), "/eget", { forslag: nyId("st_") })).json();
  const o = await intern(stedStub(env, id), "/oversikt", { bruker: epost });
  if (o.status === 404) {
    await intern(stedStub(env, id), "/opprett", { id, navn: "Uten hjem", eier: epost, egen: true });
    await logg(env, "uten_hjem_nytt", epost, { sted: id });
  }
  return id;
}

/** POST …/steder/{sted}/enheter/{id}/flytt { til } → 202, 409 hvis enheten ikke er på nett. */
async function flyttEnhet(env, epost, fraId, enhet, b) {
  const tilInn = String(b.til || "");
  if (!tilInn) return feil(400, "til mangler");
  const til = tilInn === "uten-hjem" ? await egetSted(env, epost) : tilInn;
  if (!/^st_[a-z2-7]+$/.test(til)) return feil(404, "ukjent sted");
  if (til === fraId) return feil(400, "enheten er allerede der");
  let tilNavn = "";
  for (const id of [fraId, til]) {
    const o = await intern(stedStub(env, id), "/oversikt", { bruker: epost });
    if (o.status === 403) return feil(403, "du må være medlem av begge stedene");
    if (!o.ok) return feil(404, "ukjent sted");
    tilNavn = (await o.json()).navn;
  }
  const sjekk = await intern(stedStub(env, fraId), "/flytt", { id: enhet, sjekk: true });
  if (!sjekk.ok) return sjekk;
  const k = await intern(stedStub(env, til), "/kode", {});
  if (k.status !== 201) return k;
  const { kode } = await k.json();
  const r = await intern(stedStub(env, fraId), "/flytt", { id: enhet, kode, stedNavn: tilNavn });
  if (!r.ok) return r;
  await logg(env, "enhet_flyttet", epost, { sted: fraId, enhet, tekst: "til " + tilNavn + " (" + til + ")" });
  return json({ ok: true, til, tilNavn }, 202);
}

const familieFor = async (env, epost) => (await (await intern(registerStub(env), "/familie/hent", { epost })).json()).familie;
/** Legg til / fjern familie-tilganger i ett hjem, og hold kontoene i takt. */
async function familieSted(env, stedId, b) {
  if (!(b.leggTil || []).length && !(b.fjern || []).length) return;
  const r = await intern(stedStub(env, stedId), "/familie", b);
  if (!r.ok) return;
  const svar = await r.json();
  if (svar.lagtTil.length || svar.fjernet.length) await synkMedlemmer(env, stedId, svar);
}
/** Ny i familien: personen får alle hjemmene til de andre, og de andre får personens hjem. */
async function familieInn(env, fam, ny) {
  const andre = fam.medlemmer.map((m) => m.epost).filter((e) => e !== ny);
  for (const m of andre) for (const s of await eideSteder(env, m)) await familieSted(env, s.id, { leggTil: [ny] });
  for (const s of await eideSteder(env, ny)) await familieSted(env, s.id, { leggTil: andre });
}
/** Ut av familien: bare tilgangene som kom fra familien fjernes, begge veier. */
async function familieUt(env, igjen, ut) {
  for (const m of igjen) for (const s of await eideSteder(env, m)) await familieSted(env, s.id, { fjern: [ut] });
  for (const s of await eideSteder(env, ut)) await familieSted(env, s.id, { fjern: igjen });
}
/** Familien slik klientene ser den (med navn, bilde og alle hjemmene til medlemmene). */
async function familieVisning(env, f, epost) {
  const medlemmer = await Promise.all(f.medlemmer.map(async (m) => {
    const info = await (await intern(kontoStub(env, m.epost), "/konto/info", { epost: m.epost })).json();
    return { epost: m.epost, navn: info.navn || "", rolle: m.rolle, ...(info.bilde ? { bilde: info.bilde } : {}),
      type: m.rolle === "eier" ? "voksen" : m.type || "voksen", tjenester: m.tjenester || [], admin: m.admin || [], grenser: m.grenser || {} };
  }));
  const hjem = [];
  for (const m of f.medlemmer) for (const s of await eideSteder(env, m.epost)) hjem.push({ id: s.id, navn: s.navn, eier: m.epost });
  // Eieren velger tjenestene (serverne eieren har koblet) for hvert medlem
  const valg = f.eier === epost ? (await (await intern(registerStub(env), "/cloud/servere", { eier: epost })).json()).servere
    .map((x) => ({ id: x.id, navn: x.name || servertype(x.kind)?.navn || x.kind, kind: x.kind, produkt: servertype(x.kind)?.navn || x.kind })) : undefined;
  return { id: f.id, navn: f.navn, eier: f.eier, rolle: f.eier === epost ? "eier" : "medlem", medlemmer, hjem, ...(valg ? { tjenesteValg: valg } : {}) };
}
// ---------- Familiekonto: voksen og barn, og hvilke tjenester hver får (README «Familiekonto») ----------
const FAMILIE_TYPER = ["voksen", "barn"];
const SKJOLD_CLAIMS = ["skjold_rolle", "skjold_tilgang", "skjold_tjenester", "barn", "skjold_grenser"];
/**
 * Les ønsket tilgang for et medlem: {rolle|type: "voksen"|"barn", tjenester: [id | {id, admin}], grenser: {alder}}.
 * Felt som mangler, beholdes fra `gml`. Tjenestene må være serverne til eieren av familien. Barn blir aldri administrator.
 */
async function lesFamilieTilgang(env, fam, b, gml = {}) {
  const type = String(b.type ?? b.rolle ?? gml.type ?? "voksen");
  if (!FAMILIE_TYPER.includes(type)) return { feil: "rolle må være voksen eller barn", status: 400 };
  const { servere } = await (await intern(registerStub(env), "/cloud/servere", { eier: fam.eier })).json();
  let tjenester = gml.tjenester || [], admin = gml.admin || [];
  if (b.tjenester !== undefined) {
    if (!Array.isArray(b.tjenester) || b.tjenester.length > 50) return { feil: "tjenester må være en liste", status: 400 };
    tjenester = []; admin = [];
    for (const x of b.tjenester) {
      const id = String(x && typeof x === "object" ? x.id : x);
      if (!servere.some((sv) => sv.id === id)) return { feil: "ukjent tjeneste: " + id.slice(0, 40), status: 404 };
      if (!tjenester.includes(id)) tjenester.push(id);
      if (x && typeof x === "object" && x.admin === true) admin.push(id);
    }
  }
  if (type === "barn") admin = [];
  let grenser = gml.grenser || {};
  if (b.grenser !== undefined) {
    const g = b.grenser && typeof b.grenser === "object" ? b.grenser : {};
    grenser = {};
    if (g.alder !== undefined && g.alder !== null && g.alder !== "") {
      const a = Number(g.alder);
      if (!Number.isInteger(a) || a < 0 || a > 18) return { feil: "aldersgrensen må være et helt tall fra 0 til 18", status: 400 };
      grenser.alder = a;
    }
  }
  if (type !== "barn") grenser = {};
  return { tilgang: { type, tjenester, admin, grenser }, servere };
}
/**
 * Del tjenestene til eieren av familien med et medlem slik `tilgang` sier (null = fjern alt fra familien). Bare delinger
 * som kom fra familien (merket `familie: true`), fjernes; det eieren har delt for hånd, blir stående.
 */
async function familieDeling(env, eier, hvem, tilgang, servere) {
  const reg = registerStub(env);
  for (const srv of servere) {
    const har = (srv.medlemmer || []).find((x) => x.epost === hvem);
    if (tilgang && tilgang.tjenester.includes(srv.id)) {
      const admin = tilgang.admin.includes(srv.id);
      const f = await delServer(env, reg, eier, srv, hvem, admin, undefined);
      if (f) continue;
      if (!har || har.familie) {
        srv.medlemmer = (srv.medlemmer || []).map((x) => (x.epost === hvem ? { ...x, familie: true } : x));
        await intern(reg, "/cloud/server-lagre", { server: srv });
      }
    } else if (har && har.familie) await fjernFraServer(env, reg, eier, srv, hvem);
  }
}
/** Medlemmet i familien og om hen er barn (eieren er alltid voksen). */
async function familieMedlem(env, epost) {
  const fam = await familieFor(env, epost);
  const m = fam ? fam.medlemmer.find((x) => x.epost === epost) : null;
  return { fam, m, barn: !!m && m.rolle !== "eier" && m.type === "barn" };
}
/**
 * Claims for tjenestene (id_token, userinfo og medlemslisten): skjold_rolle («voksen» | «barn»), barn: true og
 * skjold_grenser for barn, og for en koblet server: skjold_tilgang (owner | admin | member | null) og skjold_tjenester
 * (typene du har tilgang til hos eieren av serveren, f.eks. ["skjold-media", "skjold-musikk"]).
 */
async function skjoldClaims(env, epost, klient) {
  const { m, barn } = await familieMedlem(env, epost);
  const c = { skjold_rolle: barn ? "barn" : "voksen" };
  if (barn) { c.barn = true; if (m.grenser && Number.isInteger(m.grenser.alder)) c.skjold_grenser = { alder: m.grenser.alder }; }
  if (klient && klient.server) {
    const reg = registerStub(env);
    const srv = (await (await intern(reg, "/cloud/server-hent", { id: klient.server })).json()).server;
    if (srv) {
      c.skjold_tilgang = medlemmer(srv).find((x) => x.epost === epost)?.rolle || null;
      const { servere } = await (await intern(reg, "/cloud/servere-for", { epost })).json();
      c.skjold_tjenester = [...new Set(servere.filter((x) => x.eier === srv.eier).map((x) => x.kind))].sort();
    }
  }
  return c;
}
/** En barneprofil slipper bare inn i koblede tjenester den har fått. Gir en feiltekst, eller "". */
async function barnSperre(env, reg, epost, k) {
  if (!k.server) return "";
  const { barn } = await familieMedlem(env, epost);
  if (!barn) return "";
  const srv = (await (await intern(reg, "/cloud/server-hent", { id: k.server })).json()).server;
  if (srv && medlemmer(srv).some((x) => x.epost === epost)) return "";
  return "Barneprofilen har ikke tilgang til denne tjenesten. Spør en voksen i familien.";
}
/** /api/hjem/familie – se kontrakten, del 5. */
async function familieApi(req, env, epost, url, deler) {
  const reg = registerStub(env), m = req.method;
  const fam = await familieFor(env, epost);
  const vis = async (f, status = 200) => json({ familie: f ? await familieVisning(env, f, epost) : null }, status);
  const navnInn = (n) => String(n || "").replace(/[\r\n]+/g, " ").trim().slice(0, 60);
  if (deler.length === 0) {
    if (m === "GET") return vis(fam);
    if (m === "POST") {
      if (fam) return feil(409, "du er allerede med i en familie");
      const r = await intern(reg, "/familie/lag", { epost, navn: navnInn((await lesJson(req)).navn) || "Familien" });
      if (!r.ok) return r;
      const { familie } = await r.json();
      await logg(env, "familie_ny", epost, { tekst: familie.navn });
      return vis(familie, 201);
    }
    if (!fam) return feil(404, "du er ikke med i en familie");
    if (fam.eier !== epost) return feil(403, "bare eieren kan endre familien");
    if (m === "PATCH") {
      const navn = navnInn((await lesJson(req)).navn);
      if (!navn) return feil(400, "navn mangler");
      const { familie } = await (await intern(reg, "/familie/navn", { id: fam.id, navn })).json();
      await logg(env, "familie_endret", epost, { tekst: navn });
      return vis(familie);
    }
    if (m === "DELETE") {
      await intern(reg, "/familie/slett", { id: fam.id });
      const alle = fam.medlemmer.map((x) => x.epost);
      const sv = (await (await intern(reg, "/cloud/servere", { eier: fam.eier })).json()).servere;
      for (const e of alle) if (e !== fam.eier) await familieDeling(env, fam.eier, e, null, sv);
      for (const e of alle) for (const s of await eideSteder(env, e)) await familieSted(env, s.id, { fjern: alle.filter((x) => x !== e) });
      await logg(env, "familie_slettet", epost, { tekst: fam.navn + " (" + alle.length + " medlemmer)" });
      return json({ ok: true, familie: null });
    }
    return feil(405, "metode ikke støttet");
  }
  if (deler[0] !== "medlemmer") return feil(404, "finnes ikke");
  if (!fam) return feil(404, "du er ikke med i en familie");
  if (deler.length === 1 && m === "POST") {
    if (fam.eier !== epost) return feil(403, "bare eieren kan legge til medlemmer");
    const b = await lesJson(req);
    const ny = String(b.epost || "").trim().toLowerCase();
    if (!gyldigEpost(ny)) return feil(400, "skriv en gyldig e-postadresse");
    // Familiekonto: voksen eller barn, og hvilke tjenester personen får (uten dem: bare hjemmene, som før)
    const t = await lesFamilieTilgang(env, fam, b);
    if (t.feil) return feil(t.status, t.feil);
    const r = await intern(reg, "/familie/legg", { id: fam.id, epost: ny, ...t.tilgang });
    if (!r.ok) return r;
    const { familie } = await r.json();
    await familieInn(env, familie, ny);
    await familieDeling(env, epost, ny, t.tilgang, t.servere);
    await logg(env, "familie_medlem", epost, { tekst: "la til " + post.maskert(ny) + " (" + t.tilgang.type + ", " + t.tilgang.tjenester.length + " tjenester)" });
    // e-post til den nye (samme invitasjon som «Inviter person», én gang); for mange på en time ⇒ ingen e-post, men personen er med
    const ok = (await (await intern(reg, "/cloud/tell", { nokkel: "inv|" + epost, maks: INV_PER_TIME })).json()).ok;
    const ting = ["familien «" + familie.navn + "» og alle hjemmene der",
      ...t.servere.filter((x) => t.tilgang.tjenester.includes(x.id)).map((x) => (servertype(x.kind)?.navn || "Skjold") + (x.name && x.name !== servertype(x.kind)?.navn ? " («" + x.name + "»)" : ""))];
    if (ok) await lagInvitasjon(env, url, epost, ny, ting, String(b.melding || "").slice(0, 500));
    return vis(familie, 201);
  }
  if (deler.length === 2 && m === "PATCH") {   // familiekonto: endre rolle (voksen/barn), tjenester og grenser
    const hvem = decodeURIComponent(deler[1]).toLowerCase();
    if (fam.eier !== epost) return feil(403, "bare eieren kan endre medlemmene");
    if (hvem === fam.eier) return feil(400, "eieren er alltid voksen og har alle tjenestene sine");
    const gml = fam.medlemmer.find((x) => x.epost === hvem);
    if (!gml) return feil(404, "personen er ikke med i familien");
    const t = await lesFamilieTilgang(env, fam, await lesJson(req), gml);
    if (t.feil) return feil(t.status, t.feil);
    const r = await intern(reg, "/familie/oppdater", { id: fam.id, epost: hvem, ...t.tilgang });
    if (!r.ok) return r;
    await familieDeling(env, epost, hvem, t.tilgang, t.servere);
    await logg(env, "familie_endret", epost, { tekst: post.maskert(hvem) + ": " + t.tilgang.type + ", " + t.tilgang.tjenester.length + " tjenester" });
    return vis((await r.json()).familie);
  }
  if (deler.length === 2 && m === "DELETE") {
    const hvem = decodeURIComponent(deler[1]).toLowerCase();
    if (fam.eier !== epost && hvem !== epost) return feil(403, "bare eieren kan fjerne andre");
    if (hvem === fam.eier) return feil(400, "eieren kan ikke gå ut – oppløs familien i stedet");
    const r = await intern(reg, "/familie/fjern", { id: fam.id, epost: hvem });
    if (!r.ok) return r;
    const { familie } = await r.json();
    await familieUt(env, familie.medlemmer.map((x) => x.epost), hvem);
    // tjenestene som kom fra familien, forsvinner (delt for hånd blir stående)
    await familieDeling(env, fam.eier, hvem, null, (await (await intern(reg, "/cloud/servere", { eier: fam.eier })).json()).servere);
    await logg(env, "familie_ut", epost, { tekst: hvem === epost ? "gikk ut" : "fjernet " + post.maskert(hvem) });
    return hvem === epost ? json({ ok: true, familie: null }) : vis(familie);
  }
  return feil(405, "metode ikke støttet");
}

async function api(req, env, epost, url) {
  const deler = url.pathname.split("/").filter(Boolean).slice(2); // etter api/hjem
  const konto = kontoStub(env, epost);
  if (deler[0] === "sync" && deler.length === 1) {
    if (req.method === "GET") return intern(konto, "/sync/oversikt", {});
    if (req.method === "DELETE") return intern(konto, "/sync/slett", {});
    return feil(405, "metode ikke støttet");
  }
  if (deler[0] === "uten-hjem" && deler.length === 1 && req.method === "GET") {
    const id = await egetSted(env, epost);
    const r = await intern(stedStub(env, id), "/admin", {});
    if (!r.ok) return r;
    const d = await r.json();
    return json({ id, enheter: d.enheter.map((e) => ({ id: e.id, navn: e.navn, produkt: e.produkt, rom: e.rom, online: e.online, lagtTil: e.lagtTil || null })) });
  }
  if (deler[0] === "kobl-ny" && deler.length === 1) {
    if (req.method !== "POST") return feil(405, "metode ikke støttet");
    const b = await lesJson(req);
    const valgt = b.sted ? String(b.sted) : "uten-hjem";
    const id = valgt === "uten-hjem" ? await egetSted(env, epost) : valgt;
    if (!/^st_[a-z2-7]+$/.test(id)) return feil(404, "ukjent sted");
    const o = await intern(stedStub(env, id), "/oversikt", { bruker: epost });
    if (!o.ok) return o.status === 403 ? feil(403, "du er ikke medlem av stedet") : feil(404, "ukjent sted");
    const ov = await o.json();
    const k = await intern(stedStub(env, id), "/kode", {});
    if (k.status !== 201) return k;
    const { kode, utloper } = await k.json();
    await logg(env, "koblingskode", epost, { sted: id, tekst: "kobl-ny" + (ov.egen ? " (uten hjem)" : "") });
    return json({ kode, utloper, sted: id, stedNavn: ov.navn, egen: !!ov.egen }, 201);
  }
  if (deler[0] === "familie") return familieApi(req, env, epost, url, deler.slice(1));
  if (deler[0] !== "steder") return feil(404, "finnes ikke");

  if (deler.length === 1) {
    if (req.method === "GET") {
      const { steder } = await (await intern(konto, "/liste")).json();
      const ut = await Promise.all(
        steder.map(async (s) => {
          const r = await intern(stedStub(env, s.id), "/oversikt", { bruker: epost });
          if (r.status === 404 || r.status === 403) {
            await intern(konto, "/fjern", { id: s.id }); // stedet er slettet / tilgang fjernet
            return null;
          }
          return r.ok ? r.json() : { ...s, rolle: "medlem", enheter: 0, online: 0 };
        }),
      );
      const liste = ut.filter(Boolean);
      // registeret (Valhalla) holder oversikt over hjemmene – fyll inn hjem som ble laget før registeret fantes
      await intern(registerStub(env), "/steder", { steder: liste.filter((x) => x.rolle === "eier").map((x) => ({ id: x.id, navn: x.navn, eier: epost, medlemmer: x.medlemmer })) });
      // «Uten hjem» tas med bare når det har enheter (lages ikke her)
      const { id: eget } = await (await intern(konto, "/eget", {})).json();
      if (eget && !liste.some((x) => x.id === eget)) {
        const r = await intern(stedStub(env, eget), "/oversikt", { bruker: epost });
        if (r.ok) { const o = await r.json(); if (o.enheter > 0) liste.push(o); }
      }
      return json(liste);
    }
    if (req.method === "POST") {
      const b = await lesJson(req);
      const navn = String(b.navn || "").trim().slice(0, 60) || "Hjem";
      const id = nyId("st_");
      const r = await intern(stedStub(env, id), "/opprett", { id, navn, eier: epost });
      if (!r.ok) return r;
      await intern(konto, "/legg", { id, navn });
      await intern(registerStub(env), "/steder", { steder: [{ id, navn, eier: epost, medlemmer: [epost], ny: true }] });
      await logg(env, "hjem_nytt", epost, { sted: id, tekst: navn });
      // nye hjem deles straks med familien
      const fam = await familieFor(env, epost);
      if (fam) {
        await familieSted(env, id, { leggTil: fam.medlemmer.map((x) => x.epost).filter((e) => e !== epost) });
        return json(await (await intern(stedStub(env, id), "/oversikt", { bruker: epost })).json(), 201);
      }
      return json(await r.json(), 201);
    }
    return feil(405, "metode ikke støttet");
  }

  const stedId = deler[1];
  if (!/^st_[a-z2-7]+$/.test(stedId)) return feil(404, "ukjent sted");
  if (deler[2] === "enheter" && deler.length === 5 && deler[4] === "flytt") {
    if (req.method !== "POST") return feil(405, "metode ikke støttet");
    return flyttEnhet(env, epost, stedId, decodeURIComponent(deler[3]), await lesJson(req));
  }
  const rest = "/" + deler.slice(2).join("/");
  const h = new Headers(req.headers);
  h.set("x-skjold-bruker", epost);
  const kropp = req.method === "GET" || req.method === "HEAD" ? undefined : await req.text();
  const r = await stedStub(env, stedId).fetch(
    new Request("https://do/u" + (rest === "/" ? "" : rest) + url.search, {
      method: req.method,
      headers: h,
      body: kropp,
    }),
  );
  // hold kontoene i takt etter navneendring / sletting
  if (deler.length === 2 && r.ok && (req.method === "PATCH" || req.method === "DELETE")) {
    const svar = await r.clone().json();
    for (const m of svar.medlemmer || [epost]) {
      if (req.method === "DELETE") await intern(kontoStub(env, m), "/fjern", { id: stedId });
      else await intern(kontoStub(env, m), "/navn", { id: stedId, navn: svar.navn });
    }
    if (req.method === "DELETE") await intern(registerStub(env), "/sted-slett", { id: stedId });
    else await intern(registerStub(env), "/steder", { steder: [{ id: stedId, navn: svar.navn, eier: svar.eier, medlemmer: svar.medlemmer }] });
  }
  // deling: den som ble lagt til / fjernet får hjemmet i / ut av kontoen sin
  if ((deler[2] === "medlemmer" || deler[2] === "eier") && r.ok) await synkMedlemmer(env, stedId, await r.clone().json());
  // «inviter: true»: send også invitasjonen på e-post (samme som «Inviter person»)
  if (deler[2] === "medlemmer" && deler.length === 3 && req.method === "POST" && r.ok) {
    let b = {};
    try { b = JSON.parse(kropp || "{}"); } catch {}
    if (b.inviter === true) {
      const svar = await r.clone().json();
      const ny = String(b.epost || "").trim().toLowerCase();
      const ok = (await (await intern(registerStub(env), "/cloud/tell", { nokkel: "inv|" + epost, maks: INV_PER_TIME })).json()).ok;
      const inv = ok ? await lagInvitasjon(env, url, epost, ny, ["hjemmet «" + svar.navn + "»"], "") : { sendt: false, grunn: "for_mange" };
      await logg(env, "deling", epost, { sted: stedId, tekst: "POST /medlemmer (inviter)" });
      return json({ ...svar, invitasjon: { sendt: inv.sendt, ...(inv.grunn ? { grunn: inv.grunn } : {}), ...(inv.lenke ? { lenke: inv.lenke } : {}) } });
    }
  }
  if (r.ok && req.method !== "GET" && (deler[2] !== "enheter" || (req.method === "DELETE" && deler.length === 4))) {
    const type = deler.length === 2 ? (req.method === "DELETE" ? "hjem_slettet" : "hjem_endret") : deler[2] === "medlemmer" ? "deling" : deler[2] === "eier" ? "eier_overfort"
      : deler[2] === "kobling" ? "koblingskode" : deler[2] === "enheter" ? "enhet_fjernet" : "hjem_endret";
    await logg(env, type, epost, { sted: stedId, ...(deler[2] === "enheter" ? { enhet: decodeURIComponent(deler[3] || "") } : {}), tekst: req.method + " " + (rest === "/" ? "" : rest) });
  }
  return r;
}

// ---------- Konto: brukerens steder ----------
// ---------- Brukernavn og passord (i tillegg til passkey og e-postkode) ----------
const PBKDF2_RUNDER = 100000;   // høyeste Workers tillater
async function passordHash(passord, salt = crypto.getRandomValues(new Uint8Array(16)), runder = PBKDF2_RUNDER) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(passord.normalize("NFC")), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: runder }, k, 256);
  return { hash: b64url(new Uint8Array(bits)), salt: b64url(salt), runder };
}
async function passordLik(passord, lagret) {
  if (!lagret || !lagret.hash) return false;
  const h = await passordHash(passord, fraB64url(lagret.salt), lagret.runder || PBKDF2_RUNDER);
  return likTid(h.hash, lagret.hash);
}
const gyldigBrukernavn = (n) => /^[a-z0-9](?:[a-z0-9._-]{1,30})[a-z0-9]$/.test(n);
/** Passordregler: minst 10 tegn, ikke likt brukernavnet eller e-posten. Gir feiltekst eller null. */
function passordFeil(p, brukernavn, epost) {
  if (typeof p !== "string" || p.length < 10) return "passordet må ha minst 10 tegn";
  if (p.length > 200) return "passordet er for langt";
  const l = p.toLowerCase();
  if (l === String(brukernavn || "").toLowerCase() || l === String(epost || "").toLowerCase() || l === String(epost || "").split("@")[0]) return "passordet kan ikke være likt brukernavnet eller e-posten";
  if (/^(.)\1+$/.test(p) || /^(0123456789|1234567890|passord|password)/i.test(p)) return "velg et passord som er vanskeligere å gjette";
  return null;
}

/**
 * Finnes passordet i kjente datalekkasjer (Have I Been Pwned, Pwned Passwords)? Bare de fem første tegnene av SHA-1
 * sendes (k-anonymitet), aldri passordet eller hele hashen. Svaret fylles opp med falske linjer (Add-Padding).
 * Angripere prøver nettopp slike passord først (passord-spraying, ofte med KI-verktøy). Svarer tjenesten ikke innen tre
 * sekunder, godtas passordet (sjekken skal aldri stenge noen ute). PASSORD_LEKKASJESJEKK = "av" slår den av.
 * → true (lekket), false (ikke funnet) eller null (ikke sjekket).
 */
export async function passordLekket(env, passord) {
  if (String(env.PASSORD_LEKKASJESJEKK || "").toLowerCase() === "av") return null;
  try {
    const h = hex(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(String(passord)))).toUpperCase();
    const r = await fetch("https://api.pwnedpasswords.com/range/" + h.slice(0, 5), { headers: { "add-padding": "true", "user-agent": "SkjoldCloud-passord/1" }, signal: AbortSignal.timeout(3000) });
    if (!r.ok) return null;
    const rest = h.slice(5);
    for (const linje of (await r.text()).split("\n")) {
      const [suffiks, antall] = linje.trim().split(":");
      if (suffiks === rest && Number(antall) > 0) return true;
    }
    return false;
  } catch { return null; }
}

export class Konto extends DurableObject {
  async alarm() { await this.ctx.storage.delete("qr"); await ryddPost(this.ctx.storage); await ryddPakker(this.ctx.storage); }
  async qr(sti, b) {
    const st = this.ctx.storage;
    const r = await st.get("qr");
    if (sti === "/qr/start" && !r) {
      const ut = Date.now() + 120000;
      await st.put("qr", { ...b, ut, feil: 0 });
      await st.setAlarm(ut);
      return json({ ok: true });
    }
    if (!r || r.ut <= Date.now()) return qrUtlopt();
    if (sti === "/qr/app-info" && !r.epost) {
      if (r.valg && !r.vistValg) await st.put("qr", { ...r, vistValg: true });
      return json({ navn: r.navn, sted: r.sted, valg: r.valg });
    }
    if (sti === "/qr/info" && !r.epost) return json({ navn: r.navn, sted: r.sted });
    if (sti === "/qr/svar" && !r.epost) {
      if (b.avvis) { await st.delete("qr"); return json({ ok: true }); }
      if (!likTid(b.tall, r.tall)) {
        if (r.vistValg || ++r.feil >= 3) await st.delete("qr");
        else await st.put("qr", r);
        return feil(400, "Koden stemmer ikke. Kontroller den andre skjermen.");
      }
      await st.put("qr", { ...r, epost: b.epost, sid: b.sid });
      return json({ ok: true });
    }
    if (!b.bevis || !likTid(r.bevis, b.bevis)) return qrUtlopt();
    if (sti === "/qr/status") return json({ epost: r.epost });
    if (sti !== "/qr/fullfor" || !r.epost) return qrUtlopt();
    await st.delete("qr");
    return json({ epost: r.epost, sid: r.sid });
  }

  async fetch(req) {
    const sti = new URL(req.url).pathname;
    const b = await lesJson(req);
    if (sti.startsWith("/i/pakker/")) {
      return this.ctx.blockConcurrencyWhile(() => pakkepost(this.ctx.storage, sti.slice("/i/pakker/".length), b,
        (aad, tekst) => googleLaas(this.env, "pakkepost", this.ctx.id.toString(), aad, tekst),
        (aad, boks) => googleApne(this.env, "pakkepost", this.ctx.id.toString(), aad, boks)));
    }
    if (sti.startsWith("/i/finanspost/")) {
      return this.ctx.blockConcurrencyWhile(() => postkasse(this.ctx, sti.slice("/i/finanspost/".length), b,
        (aad, tekst) => googleLaas(this.env, "finanspost", "bilag", aad, tekst),
        (aad, boks) => googleApne(this.env, "finanspost", "bilag", aad, boks)));
    }
    if (sti.startsWith("/i/qr/")) return this.qr(sti.slice(2), b);
    if (sti.startsWith("/i/sync/")) return this.sync(sti.slice(7), b);
    if (sti.startsWith("/i/konto/")) return this.konto(sti.slice(8), b);
    if (sti.startsWith("/i/okt/")) return this.okt(sti.slice(6), b);
    if (sti.startsWith("/i/nettleser/")) return this.nettleser(sti.slice(12), b);
    if (sti.startsWith("/i/varsel/")) return this.varsel(sti.slice(9), b);
    // «Uten hjem»: kontoens eget, skjulte sted. Første forslag blir id-en; senere kall får den lagrede.
    if (sti === "/i/eget") {
      const har = await this.ctx.storage.get("egetSted");
      if (har || !b.forslag) return json({ id: har || null, ny: false });
      await this.ctx.storage.put("egetSted", b.forslag);
      return json({ id: b.forslag, ny: true });
    }
    let steder = (await this.ctx.storage.get("steder")) || [];
    if (sti === "/i/liste") return json({ steder });
    if (sti === "/i/legg") {
      if (!steder.some((s) => s.id === b.id)) steder.push({ id: b.id, navn: b.navn });
    } else if (sti === "/i/fjern") steder = steder.filter((s) => s.id !== b.id);
    else if (sti === "/i/navn") steder = steder.map((s) => (s.id === b.id ? { ...s, navn: b.navn } : s));
    else return feil(404, "finnes ikke");
    await this.ctx.storage.put("steder", steder);
    return json({ steder });
  }
}

// Profil og totrinnsbekreftelse for kontoen (hemmeligheten forlater aldri kontoen; reservekodene lagres som SHA-256).
const BACKUP_ALFABET = "abcdefghjkmnpqrstuvwxyz23456789";
async function varsleMusikk(env, st, rid, sid, naa, soknad = false) {
  const enheter = (await st.get("musikkPush")) || [];
  const fjern = new Set();
  await Promise.all(enheter.map(async p => {
    if (p.ut <= naa) return fjern.add(p);
    if (p.sid === sid || !sattOpp(env, p.type)) return;
    try {
      const r = await intern(registerStub(env), "/oidc/app-sjekk", { fid: p.fid, klient: p.klient,
        eiere: eierListe(env), nokkel: (soknad ? "soknad|" : "push|") + p.fid, maks: GODKJENN_PER_TIME });
      if (!r.ok) return;
      const svar = await r.json();
      if (svar.grense) return;
      if (!svar.ok) return fjern.add(p);
      if (!soknad && (await st.get("foresp"))?.[rid]?.status !== "venter") return;
      const resultat = await sendPush(env, p, rid, naa + 180, fetch, soknad);
      if (resultat === "slett") fjern.add(p);
      if (resultat === "feil") console.warn("Musikk-push avvist", p.type);
    } catch { console.warn("Musikk-push utilgjengelig", p.type); }
  }));
  if (fjern.size) await st.transaction(async tx => {
    const liste = (await tx.get("musikkPush")) || [];
    await tx.put("musikkPush", liste.filter(p => ![...fjern].some(x => x.fid === p.fid && x.token === p.token && x.ut === p.ut)));
  });
}

Konto.prototype.konto = async function (sti, b) {
  const st = this.ctx.storage, naa = Math.floor(Date.now() / 1000);
  const profil = (await st.get("profil")) || { navn: "", opprettet: naa };
  const t = (await st.get("tofa")) || { aktiv: false, ver: 0, backup: [], brukt: -1 };
  const nokler = (await st.get("passkeys")) || [];
  const lagreT = () => st.put("tofa", t);
  const tofaAktiv = () => !!t.aktiv || nokler.length > 0;   // kodeapp eller passkey/sikkerhetsnøkkel = totrinnsbekreftelse
  const nyeKoder = async () => {
    const koder = Array.from({ length: 10 }, () => tilfeldig(4, BACKUP_ALFABET) + "-" + tilfeldig(4, BACKUP_ALFABET));
    t.backup = await Promise.all(koder.map((k) => sha256hex(k)));
    return koder;
  };
  /** TOTP-kode eller ubrukt reservekode. Låses i 15 min etter 8 feil. */
  const sjekk = async (kode, hemmelighet = t.hemmelighet) => {
    const feilet = (await st.get("feil")) || { n: 0, t: 0 };
    if (feilet.n >= 8 && naa - feilet.t < 900) return "låst";
    if (hemmelighet) {
      const steg = await totpSjekk(hemmelighet, kode, t.brukt);
      if (steg >= 0) { t.brukt = steg; await st.delete("feil"); return "ok"; }
    }
    const h = await sha256hex(String(kode || "").trim().toLowerCase());
    const i = (t.backup || []).indexOf(h);
    if (i >= 0 && hemmelighet === t.hemmelighet) { t.backup.splice(i, 1); await st.delete("feil"); return "ok"; }
    await st.put("feil", { n: (naa - feilet.t < 900 ? feilet.n : 0) + 1, t: naa });
    return "feil";
  };
  const svarFeil = (r) => (r === "låst" ? feil(429, "for mange feil koder – prøv igjen om 15 minutter") : feil(401, "feil kode"));
  const nokkelListe = () => nokler.map((n) => ({ id: n.id, navn: n.navn, type: n.type, opprettet: n.opprettet, sist: n.sist || null, rpId: n.rpId || null }));
  if (sti === "/tidligere-innlogging") {
    // Et profiloppslag, en invitasjon eller en forespørsel om nytt passord er ikke nok.
    return json({ kjent: !!(await st.get("hadde_okt")) || !!Object.keys(await st.get("okter") || {}).length ||
      tofaAktiv() || !!(await st.get("passord")) });
  }
  if (sti === "/info") {
    if (!(await st.get("profil"))) await st.put("profil", profil);
    return json({ navn: profil.navn, bilde: profil.bilde || "", opprettet: profil.opprettet, varselInnlogging: profil.varselInnlogging !== false,
      tofa: { aktiv: tofaAktiv(), kodeapp: !!t.aktiv, reservekoderIgjen: (t.backup || []).length, passkeys: nokkelListe() } });
  }
  if (sti === "/tjenester") return json({ tjenester: (await st.get("tjenester")) || [] });
  if (sti === "/tjenester-sett") { await st.put("tjenester", b.tjenester || []); return json({ tjenester: b.tjenester || [] }); }
  if (sti === "/profil") {
    if (b.navn !== undefined) profil.navn = String(b.navn).trim().slice(0, 60);
    if (b.bilde !== undefined) profil.bilde = String(b.bilde || "");
    if (typeof b.varselInnlogging === "boolean") profil.varselInnlogging = b.varselInnlogging;
    await st.put("profil", profil);
    return json({ navn: profil.navn, bilde: profil.bilde || "", varselInnlogging: profil.varselInnlogging !== false });
  }
  if (sti === "/2fa/start") {
    if (t.aktiv) return feil(409, "kodeappen er allerede satt opp");
    const h = b32(crypto.getRandomValues(new Uint8Array(16)));
    t.ventende = h; await lagreT();
    return json({ hemmelighet: h, uri: `otpauth://totp/Skjold?secret=${h}&issuer=Skjold` });
  }
  if (sti === "/2fa/aktiver") {
    if (!t.ventende) return feil(400, "start oppsettet først");
    const r = await sjekk(b.kode, t.ventende);
    if (r !== "ok") return svarFeil(r);
    t.hemmelighet = t.ventende; delete t.ventende; t.aktiv = true; t.ver = (t.ver || 0) + 1;
    const koder = await nyeKoder(); await lagreT();
    return json({ aktiv: true, tofaAktiv: true, reservekoder: koder });
  }
  if (sti === "/2fa/sjekk") {
    if (!tofaAktiv()) return json({ ok: true });
    if (!t.aktiv && !(t.backup || []).length) return feil(400, "bruk passkeyen eller godkjenn fra en innlogget enhet");
    const r = await sjekk(b.kode); await lagreT();
    return r === "ok" ? json({ ok: true }) : svarFeil(r);
  }
  if (sti === "/2fa/av" || sti === "/2fa/nye-koder") {
    if (!t.aktiv) return feil(400, "kodeappen er ikke satt opp");
    const r = await sjekk(b.kode);
    if (r !== "ok") { await lagreT(); return svarFeil(r); }
    if (sti === "/2fa/av") { t.aktiv = false; delete t.hemmelighet; t.backup = []; await lagreT(); return json({ aktiv: false, tofaAktiv: tofaAktiv() }); }
    const koder = await nyeKoder(); await lagreT();
    return json({ aktiv: true, tofaAktiv: true, reservekoder: koder });
  }
  // --- passord (valgfritt): PBKDF2-SHA256 med eget salt. Låses i 15 min etter 10 feil.
  if (sti.startsWith("/reset/")) {
    // All tidkrevende passordbehandling skjer før den atomiske kontrollen.
    const nytt = sti === "/reset/lagre" ? await passordHash(b.passord) : null;
    const svar = await st.transaction(async (tx) => {
      const tid = Math.floor(Date.now() / 1000);
      const r = await tx.get("reset");
      const nei = { ok: false };
      if (!await tx.get("passord")) return nei;
      if (sti === "/reset/send") {
        if (r && tid - r.sendt < 45) return nei;
        await tx.put("reset", { sendt: tid, ut: tid + 600, signatur: b.signatur, forsok: 0 });
        return { ok: true };
      }
      if (!r || r.ut <= tid) return nei;
      if (sti === "/reset/kode" && r.signatur) {
        if (!likTid(r.signatur, b.signatur)) {
          if (++r.forsok >= 5) await tx.delete("reset");
          else await tx.put("reset", r);
          return nei;
        }
        await tx.put("reset", { sendt: r.sendt, ut: tid + 300, bevis: b.bevis });
        return { ok: true };
      }
      if (!r.bevis || !b.bevis || !likTid(r.bevis, b.bevis)) return nei;
      if (sti === "/reset/sjekk") return { ok: true };
      if (!nytt) return nei;
      const okter = Object.keys((await tx.get("okter")) || {});
      await tx.put("passord", { ...nytt, endret: tid });
      await tx.delete(["reset", "pfeil", "okter", "tallNettlesere", "foresp", "musikkPush"]);
      return { ok: true, okter };
    });
    return json(svar);
  }
  if (sti === "/passord/info") { const p = await st.get("passord"); return json({ harPassord: !!p, endret: p?.endret || null }); }
  if (sti === "/passord/sett") {
    const gml = await st.get("passord");
    if (gml && !b.utenGammelt && !(await passordLik(String(b.gammelt || ""), gml))) return feil(401, "det nåværende passordet er feil");
    const oppdatert = await passordHash(String(b.passord || ""));
    const endret = await st.transaction(async (tx) => {
      if ((await tx.get("passord"))?.salt !== gml?.salt) return false;
      await tx.put("passord", { ...oppdatert, endret: naa });
      await tx.delete("reset");
      return true;
    });
    if (!endret) return feil(409, "Passordet ble endret. Prøv igjen.");
    return json({ ok: true });
  }
  if (sti === "/passord/sjekk") {
    const p = await st.get("passord"), fl = (await st.get("pfeil")) || { n: 0, t: 0 };
    if (fl.n >= 10 && naa - fl.t < 900) return json({ ok: false, laast: true });
    if (p && (await passordLik(String(b.passord || ""), p))) { await st.delete("pfeil"); return json({ ok: true }); }
    await st.put("pfeil", { n: (naa - fl.t < 900 ? fl.n : 0) + 1, t: naa });
    return json({ ok: false });
  }
  if (sti === "/passord/fjern") { await st.delete(["passord", "reset"]); return json({ ok: true }); }
  if (sti === "/2fa/tilbakestill") {   // Valhalla: mistet telefon, nøkler og reservekoder
    t.aktiv = false; delete t.hemmelighet; t.backup = []; await lagreT(); await st.delete("passkeys");
    return json({ aktiv: false, tofaAktiv: false });
  }
  // --- passkeys / sikkerhetsnøkler (WebAuthn). Hver nøkkel husker rpId-en sin (universell = hoveddomenet).
  // b.rpId: rpId for nye nøkler og innlogging (hoveddomenet eller vertsnavnet); b.vert: vertsnavnet (eldre nøkler);
  // b.egne: opphavene Cloud godtar. Kalles bare fra Workeren (intern), aldri direkte fra nettleseren.
  const nokkelRp = (n) => n.rpId || b.vert;
  if (sti === "/passkey/start") {
    const utf = b64url(crypto.getRandomValues(new Uint8Array(32)));
    await st.put("webauthn", { utf, t: naa, type: b.type === "nokkel" ? "nokkel" : "passkey", rpId: b.rpId });
    const brukerId = b64url((await sha256(new TextEncoder().encode(String(b.epost)))).slice(0, 16));
    return json({ challenge: utf, rp: { name: "Skjold", id: b.rpId }, user: { id: brukerId, name: b.epost, displayName: profil.navn || b.epost },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }], timeout: 60000, attestation: "none",
      excludeCredentials: nokler.filter((n) => nokkelRp(n) === b.rpId).map((n) => ({ type: "public-key", id: n.id })),
      authenticatorSelection: b.type === "nokkel" ? { authenticatorAttachment: "cross-platform", residentKey: "discouraged", userVerification: "discouraged" }
        : { residentKey: "required", requireResidentKey: true, userVerification: "required" } });
  }
  if (sti === "/passkey/registrer") {
    const w = await st.get("webauthn");
    if (!w || naa - w.t > 300) return feil(400, "utfordringen er utløpt – prøv igjen");
    await st.delete("webauthn");
    const rp = w.rpId || b.vert;
    try {
      const cdj = fraB64url(b.clientDataJSON);
      sjekkKlient(cdj, "webauthn.create", w.utf, rp, b.egne);
      const att = cbor(fraB64url(b.attestationObject)).v;
      const ad = lesAuthData(att.get("authData"));
      if (!likeBytes(ad.rpIdHash, await sha256(new TextEncoder().encode(rp)))) throw new Error("feil rpId");
      if (!ad.up || !ad.credId) throw new Error("mangler brukerbekreftelse");
      const n = coseTilJwk(ad.cose);
      if (nokler.length >= 10) throw new Error("høyst 10 nøkler");
      const id = b64url(ad.credId);
      nokler.push({ id, ...n, teller: ad.teller, navn: String(b.navn || (w.type === "nokkel" ? "Sikkerhetsnøkkel" : "Passkey")).slice(0, 40), type: w.type, opprettet: naa, rpId: rp });
      await st.put("passkeys", nokler);
      return json({ ok: true, tofaAktiv: true, ny: id, passkeys: nokkelListe() });
    } catch (e) { return feil(400, "kunne ikke registrere nøkkelen: " + e.message); }
  }
  if (sti === "/passkey/login-start") {
    // Én rpId per forsøk (nettleseren tar bare én): universelle nøkler først, eldre (bare vertsnavnet) som reserve.
    const grupper = [b.rpId, b.vert].filter((r, i, a) => r && a.indexOf(r) === i).map((rp) => ({ rpId: rp, allowCredentials: nokler.filter((n) => nokkelRp(n) === rp).map((n) => ({ type: "public-key", id: n.id })) })).filter((g) => g.allowCredentials.length);
    if (!grupper.length) return feil(400, "ingen passkey eller sikkerhetsnøkkel er registrert");
    const utf = b64url(crypto.getRandomValues(new Uint8Array(32)));
    await st.put("webauthn-inn", { utf, t: naa });
    return json({ challenge: utf, ...grupper[0], timeout: 60000, userVerification: "preferred", ...(grupper[1] ? { andre: grupper[1] } : {}) });
  }
  if (sti === "/passkey/login" || sti === "/passkey/verifiser") {
    // /passkey/login: bekreftelse av en økt (utfordringen ligger her). /passkey/verifiser: innlogging uten e-post
    // (Workeren har allerede brukt opp utfordringen i registeret og sender den med; brukerverifisering kreves).
    let utf = b.utf;
    if (sti === "/passkey/login") {
      const w = await st.get("webauthn-inn");
      if (!w || naa - w.t > 300) return feil(400, "utfordringen er utløpt – prøv igjen");
      await st.delete("webauthn-inn");
      utf = w.utf;
    }
    const n = nokler.find((x) => x.id === b.id);
    if (!n) return feil(401, "ukjent nøkkel");
    try {
      const ad = await sjekkPaastand(n, b, utf, nokkelRp(n), b.egne, sti === "/passkey/verifiser");
      n.teller = ad.teller; n.sist = naa;
      await st.put("passkeys", nokler);
      return json({ ok: true, id: n.id });
    } catch (e) { return feil(401, "nøkkelen ble ikke godtatt: " + e.message); }
  }
  if (sti === "/passkey/slett") {
    const før = nokler.length;
    const rest = nokler.filter((x) => x.id !== b.id);
    if (rest.length === før) return feil(404, "ukjent nøkkel");
    await st.put("passkeys", rest);
    return json({ ok: true, tofaAktiv: !!t.aktiv || rest.length > 0, passkeys: rest.map((n) => ({ id: n.id, navn: n.navn, type: n.type, opprettet: n.opprettet, sist: n.sist || null, rpId: n.rpId || null })) });
  }
  if (sti === "/soknad-varsel") {
    this.ctx.waitUntil(varsleMusikk(this.env, st, b.id, null, naa, true));
    return json({ ok:true });
  }
  if (sti === "/musikk-push") {
    const enheter = ((await st.get("musikkPush")) || []).filter(p =>
      p.fid !== b.fid && p.token !== b.token && p.ut > naa).slice(-11);
    await st.put("musikkPush", [...enheter, { ...b, ut: naa + OIDC_RT_SEK }]);
    return json({ ok: true });
  }
  // --- godkjenn innlogging fra en annen enhet («Er det deg?» med tre tall)
  const foresp = (await st.get("foresp")) || {};
  for (const [rid, f] of Object.entries(foresp)) if (naa - f.t > 180) delete foresp[rid];
  if (sti === "/godkjenn/start") {
    const rid = tilfeldig(12, "abcdefghijklmnopqrstuvwxyz0123456789");
    // Tallene og rekkefølgen fra crypto (Math.random kan forutsies)
    const tall = tilfeldigTall(10, 99);
    const valg = new Set([tall]); while (valg.size < 3) valg.add(tilfeldigTall(10, 99));
    const stokket = [...valg];
    for (let i = stokket.length - 1; i > 0; i--) { const j = tilfeldigTall(0, i); [stokket[i], stokket[j]] = [stokket[j], stokket[i]]; }
    for (const [r, f] of Object.entries(foresp)) if (f.sid === b.sid) delete foresp[r];
    // En ny nettleser må alltid vise tallet. Bare godkjenningsenheten kan
    // tillate enklere bekreftelse, og bare etter riktig tall.
    const kjente = (await st.get("tallNettlesere")) || [];
    const trykk = !!b.kjent && kjente.some(x => x.id === b.kjent && x.ut > naa);
    foresp[rid] = { trykk, sid: b.sid, navn: String(b.navn || "").slice(0, 60), sted: String(b.sted || "").slice(0, 60), t: naa, tall, valg: stokket, status: "venter" };
    await st.put("foresp", foresp);
    // Levering kan ta tid. Vent aldri på Apple eller Google i innloggingssvaret.
    this.ctx.waitUntil(varsleMusikk(this.env, st, rid, b.sid, naa).catch(() => console.warn("Musikk-push feilet")));
    return json({ rid, tall, utloper: naa + 180, ...(trykk ? { trykk } : {}) });
  }
  if (sti === "/godkjenn/status") {
    const f = foresp[b.rid];
    if (!f || f.sid !== b.sid) return json({ status: "utlopt" });
    if (f.status === "godkjent" && f.husk && b.kjent) {
      const liste = ((await st.get("tallNettlesere")) || []).filter(x => x.ut > naa).slice(-7);
      liste.push({ id: b.kjent, ut: naa + 86400 });
      delete f.husk;
      await st.put({ tallNettlesere: liste, foresp });
      return json({ status: f.status, husk: true });
    }
    return json({ status: f.status });
  }
  if (sti === "/godkjenn/ventende") return json(Object.entries(foresp).filter(([, f]) => f.status === "venter" && f.sid !== b.sid).map(([rid, f]) => ({ rid, navn: f.navn, sted: f.sted, t: f.t, valg: f.valg, ...(f.trykk ? { trykk: true } : {}) })));
  if (sti === "/godkjenn/svar") {
    const f = foresp[b.rid];
    if (!f || f.status !== "venter") return feil(404, "forespørselen er utløpt");
    if (f.sid === b.av) return feil(400, "en enhet kan ikke godkjenne seg selv");
    if (b.svar === "avvis") f.status = "avvist";
    else if (b.svar === "ja" && !f.trykk) return feil(400, "velg tallet på enheten");
    else if ((b.svar === "ja" && f.trykk) || Number(b.svar) === f.tall) {
      f.husk = b.husk === true && !f.trykk && Number(b.svar) === f.tall;
      f.status = "godkjent";
      const okter = (await st.get("okter")) || {};
      if (okter[f.sid]) { okter[f.sid].bekreftet = true; okter[f.sid].metode = "godkjent fra en annen enhet"; await st.put("okter", okter); }
    } else f.status = "avvist";   // feil tall: avvis (noen prøver å lure deg)
    await st.put("foresp", foresp);
    return json({ status: f.status, sid: f.status === "godkjent" ? f.sid : undefined });
  }
  if (sti === "/slett") { await st.deleteAll(); return json({ ok: true }); }
  return feil(404, "finnes ikke");
};

// Økter, passkeys og godkjenning fra en annen enhet (lagres per konto)
Konto.prototype.okt = async function (sti, b) {
  const st = this.ctx.storage, naa = Math.floor(Date.now() / 1000);
  const okter = (await st.get("okter")) || {};
  const lagre = () => st.put("okter", okter);
  if (sti === "/ny") {
    // aldri logget inn før: kontoen er ny (ingen «Ny innlogging»-e-post). Kontoer fra før flagget fantes har økter.
    const hadde = await st.get("hadde_okt"), forste = !hadde && !Object.keys(okter).length;
    if (!hadde) await st.put("hadde_okt", true);
    const varsel = ((await st.get("profil")) || {}).varselInnlogging !== false;
    const sid = tilfeldig(16, "abcdefghijklmnopqrstuvwxyz0123456789");
    okter[sid] = { navn: String(b.navn || "").slice(0, 60), sted: String(b.sted || "").slice(0, 60), opprettet: naa, sist: naa, fersk: naa, bekreftet: !!b.bekreftet, metode: b.bekreftet ? "" : null };
    // aldri gjenbrukte økter (f.eks. klienter uten cookies) forsvinner først, så de eldste
    const ids = Object.keys(okter).sort((x, y) => ((okter[y].sist > okter[y].opprettet) - (okter[x].sist > okter[x].opprettet)) || okter[x].sist - okter[y].sist);
    while (ids.length > 30) delete okter[ids.shift()];   // høyst 30 økter: de eldste forsvinner
    await lagre();
    return json({ sid, forste, varsel });
  }
  if (sti === "/sjekk") {
    const o = okter[b.sid];
    if (!o) return json({ finnes: false });
    // Glidende utløp: en økt som ikke er brukt på OKT_UBRUKT_DAGER, slettes (cookien virker til OKT_DAGER bare når den brukes)
    if (naa - o.sist > OKT_UBRUKT_DAGER * 86400) { delete okter[b.sid]; await lagre(); return json({ finnes: false, utlopt: true }); }
    if (naa - o.sist > 300) { o.sist = naa; await lagre(); }
    return json({ finnes: true, bekreftet: !!o.bekreftet, sterk: !!o.bekreftet && ["universell passkey","passkey","kode","godkjent fra en annen enhet","qr med bekreftet enhet"].includes(o.metode), fersk: o.fersk || o.opprettet || 0 });
  }
  // Bekreftet (passkey eller kode): økten er også fersk, så viktige endringer kan gjøres de neste FERSK_SEK sekundene
  if (sti === "/bekreft") { if (okter[b.sid]) { okter[b.sid].bekreftet = true; okter[b.sid].metode = String(b.metode || ""); okter[b.sid].fersk = naa; await lagre(); } return json({ ok: true }); }
  if (sti === "/fersk") { if (okter[b.sid]) { okter[b.sid].fersk = naa; await lagre(); } return json({ ok: !!okter[b.sid] }); }
  if (sti === "/liste") return json(Object.entries(okter).map(([sid, o]) => ({ sid, ...o })).sort((a, b) => b.sist - a.sist));
  if (sti === "/slett") { delete okter[b.sid]; await lagre(); return json({ ok: true }); }
  if (sti === "/slett-alle") { await st.delete("okter"); return json({ ok: true }); }
  return feil(404, "finnes ikke");
};

const SYNC_DELER = ["favoritter", "rutiner", "innstillinger", "eq", "wrapped", "historikk", "kassetter", "plugins"];
const SYNC_MAKS = 512 * 1024; // per del, base64 av kryptert innhold

Konto.prototype.sync = async function (sti, b) {
  const st = this.ctx.storage;
  if (sti === "/oversikt") {
    const ut = [];
    for (const del of SYNC_DELER) {
      const x = await st.get("sync:" + del);
      if (x) ut.push({ del, versjon: x.versjon, storrelse: x.blob.length, endret: x.endret, enhet: x.enhet });
    }
    return json({ deler: ut });
  }
  if (sti === "/slett") {
    for (const del of SYNC_DELER) await st.delete("sync:" + del);
    return json({ ok: true });
  }
  const del = String(b.del || "");
  if (sti === "/hent") {
    if (!del) return this.sync("/oversikt", {});
    if (!SYNC_DELER.includes(del)) return feil(400, "ukjent del");
    const x = await st.get("sync:" + del);
    return x ? json({ del, ...x }) : json({ del, versjon: 0, blob: null });
  }
  if (sti === "/lagre") {
    if (!SYNC_DELER.includes(del)) return feil(400, "ukjent del");
    const blob = String(b.blob || "");
    if (!blob || blob.length > SYNC_MAKS || !/^[A-Za-z0-9+/=_-]+$/.test(blob)) return feil(413, "ugyldig eller for stor blob");
    const naa = await st.get("sync:" + del);
    const versjon = naa ? naa.versjon : 0;
    if (Number(b.base ?? -1) !== versjon) {
      // noen andre har lagret i mellomtiden: klienten må hente, flette og prøve igjen
      return json({ konflikt: true, del, versjon, blob: naa ? naa.blob : null, endret: naa ? naa.endret : null }, 409);
    }
    const ny = { versjon: versjon + 1, blob, endret: Math.floor(Date.now() / 1000), enhet: String(b.enhet || "").slice(0, 64) };
    await st.put("sync:" + del, ny);
    return json({ del, versjon: ny.versjon, endret: ny.endret });
  }
  return feil(404, "finnes ikke");
};

// ---------- Koder: kode → sted ----------
export class Koder extends DurableObject {
  async fetch(req) {
    const sti = new URL(req.url).pathname;
    const b = await lesJson(req);
    const naa = Date.now();
    if (sti === "/i/sett") {
      const finnes = await this.ctx.storage.get("k:" + b.kode);
      if (finnes && finnes.utloper > naa) return feil(409, "kode i bruk");
      await this.ctx.storage.put("k:" + b.kode, { sted: b.sted, utloper: b.utloper });
      return json({ ok: true });
    }
    if (sti === "/i/los") {
      const v = await this.ctx.storage.get("k:" + b.kode);
      await this.ctx.storage.delete("k:" + b.kode); // engangs
      if (!v || v.utloper < naa) return feil(404, "ukjent kode");
      return json({ sted: v.sted });
    }
    if (sti === "/i/slett") {
      await this.ctx.storage.delete((b.koder || []).map((k) => "k:" + k));
      return json({ ok: true });
    }
    return feil(404, "finnes ikke");
  }
}

// ---------- Sted ----------
export class Sted extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.data = null; // { id, navn, eier, medlemmer, enheter, hoved, reserve }
    this.ventende = new Map(); // rid → { resolve, enhet, timer }
    this.strommer = new Map(); // rid → { writer, enhet }
    ctx.blockConcurrencyWhile(async () => {
      this.data = (await ctx.storage.get("sted")) || null;
    });
    try {
      ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG)); // svarer uten å vekke objektet
    } catch {}
  }

  async lagre() {
    await this.ctx.storage.put("sted", this.data);
  }

  // --- tilkoblede enheter ---
  sokler(ekskluder) {
    return this.ctx.getWebSockets().filter((ws) => ws !== ekskluder && ws.readyState === 1 && ws.deserializeAttachment());
  }
  tilkoblet(ekskluder) {
    const m = new Map();
    for (const ws of this.sokler(ekskluder)) m.set(ws.deserializeAttachment().id, ws);
    return m;
  }
  velgAktiv(tilk) {
    const d = this.data;
    if (!d) return null;
    if (d.hoved && tilk.has(d.hoved)) return d.hoved;
    for (const id of d.reserve || []) if (tilk.has(id)) return id;
    for (const e of d.enheter) if (tilk.has(e.id)) return e.id;
    return null;
  }
  /** Regn ut aktiv hovedenhet; send «rolle» til alle ved endring (eller alltid til `ny`). */
  async valg(ekskluder, ny, tving = false) {
    const tilk = this.tilkoblet(ekskluder);
    const aktiv = this.velgAktiv(tilk);
    const forrige = (await this.ctx.storage.get("aktiv")) ?? null;
    const msg = JSON.stringify({ t: "rolle", aktiv, hoved: this.data?.hoved ?? null });
    if (aktiv !== forrige || tving) {
      if (aktiv !== forrige) await this.ctx.storage.put("aktiv", aktiv);
      for (const ws of tilk.values()) this.send(ws, msg);
    } else if (ny) this.send(ny, msg);
    return aktiv;
  }
  send(ws, msg) {
    try {
      ws.send(typeof msg === "string" ? msg : JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }
  /** De tilkoblede enhetene i hjemmet med egen LAN-adresse → «naboer» til alle (eller bare `til`). */
  sendNaboer(til) {
    const tilk = this.tilkoblet();
    const enheter = [];
    for (const ws of tilk.values()) {
      const a = ws.deserializeAttachment();
      if (a && a.meg) enheter.push({ id: a.id, navn: a.navn || "", produkt: a.produkt || "", ip: a.meg.ip, port: a.meg.port });
    }
    const msg = JSON.stringify({ t: "naboer", enheter });
    for (const ws of til ? [til] : tilk.values()) this.send(ws, msg);
  }
  lanKart(tilk) {
    // id → { ip, port, via } fra enhetenes «hei»-lister (og deres egen adresse først)
    const m = new Map();
    for (const ws of tilk.values()) {
      const a = ws.deserializeAttachment();
      if (a && a.meg && !m.has(a.id)) m.set(a.id, { ip: a.meg.ip, port: a.meg.port, navn: a.navn, produkt: a.produkt, via: a.id });
    }
    for (const ws of tilk.values()) {
      const a = ws.deserializeAttachment();
      for (const l of a.lan || []) if (l && l.id && !m.has(l.id)) m.set(l.id, { ip: l.ip, port: l.port, navn: l.navn, produkt: l.produkt, via: a.id });
    }
    return m;
  }
  /** Neste alarm: kort med åpne SSE-strømmer, ellers lang. En alarm som allerede kommer tidligere, får stå. */
  async sikreAlarm() {
    const om = this.strommer.size ? ALARM_MS : ALARM_LEDIG_MS;
    const naa = await this.ctx.storage.getAlarm();
    if (naa == null || naa > Date.now() + om) await this.ctx.storage.setAlarm(Date.now() + om);
  }

  // --- HTTP ---
  async fetch(req) {
    const url = new URL(req.url);
    const sti = url.pathname;
    if (sti.startsWith("/i/")) return this.intern(req, sti.slice(2));
    if (!sti.startsWith("/u")) return feil(404, "finnes ikke");
    const d = this.data;
    const epost = req.headers.get("x-skjold-bruker");
    if (!d) return feil(404, "ukjent sted");
    if (!d.medlemmer.includes(epost)) return feil(403, "ingen tilgang til stedet");
    const deler = sti.slice(2).split("/").filter(Boolean);
    const m = req.method;

    // «Uten hjem» kan ikke deles, slettes, gis nytt navn eller meldes inn automatisk
    if (d.egen) {
      if (deler.length === 0 && m === "DELETE") return feil(400, "«Uten hjem» kan ikke slettes");
      if (deler[0] === "medlemmer" && m === "POST") return feil(400, "«Uten hjem» kan ikke deles");
      if (deler[0] === "eier" && m === "POST") return feil(400, "«Uten hjem» kan ikke overføres");
    }
    if (deler.length === 0) {
      if (m === "GET") return json(this.oversikt(epost));
      if (m === "PATCH") {
        const b = await lesJson(req);
        if (d.egen && (typeof b.navn === "string" || b.autoLegg === true)) return feil(400, "«Uten hjem» kan ikke få nytt navn eller automatisk innmelding");
        return this.endre(b, epost);
      }
      if (m === "DELETE") {
        if (d.eier !== epost) return feil(403, "bare eieren kan slette stedet");
        return this.slett();
      }
    }
    if (deler[0] === "medlemmer" && deler.length === 1 && m === "GET") return json(this.medlemsliste());
    if (deler[0] === "medlemmer" && deler.length === 1 && m === "POST") {
      if (d.eier !== epost) return feil(403, "bare eieren kan dele hjemmet");
      const ny = String((await lesJson(req)).epost || "").trim().toLowerCase();
      if (!/^[^@\s]{1,64}@[^@\s]{1,190}\.[a-z]{2,}$/i.test(ny)) return feil(400, "ugyldig e-postadresse");
      if (d.medlemmer.length >= 20) return feil(400, "et hjem kan ha høyst 20 medlemmer");
      return this.medlemEndring({ leggTil: ny }, epost);
    }
    if (deler[0] === "medlemmer" && deler.length === 2 && m === "DELETE") {
      const hvem = decodeURIComponent(deler[1]).toLowerCase();
      if (hvem === d.eier) return feil(400, "eieren kan ikke fjernes – overfør eierskapet eller slett hjemmet");
      if (d.eier !== epost && hvem !== epost) return feil(403, "bare eieren kan fjerne andre");
      return this.medlemEndring({ fjern: hvem }, epost);
    }
    if (deler[0] === "eier" && deler.length === 1 && m === "POST") {
      if (d.eier !== epost) return feil(403, "bare eieren kan overføre eierskapet");
      return this.medlemEndring({ eier: String((await lesJson(req)).epost || "").trim().toLowerCase() }, epost);
    }
    if (deler[0] === "enheter" && deler.length === 1 && m === "GET") return json(this.enhetsliste());
    if (deler[0] === "kobling" && deler.length === 1 && m === "POST") return this.nyKode();
    if (deler[0] === "enheter" && deler.length === 2 && m === "DELETE") return this.fjernEnhet(decodeURIComponent(deler[1]));
    if (deler[0] === "enheter" && deler.length >= 3 && deler[2] === "api") {
      const id = decodeURIComponent(deler[1]);
      const p = "/" + deler.slice(2).join("/") + url.search;
      if (m === "GET" && deler.length === 4 && deler[3] === "events") return this.sse(id, p);
      return this.rele(req, id, p);
    }
    return feil(404, "finnes ikke");
  }

  async intern(req, sti) {
    if (sti === "/ws") return this.koblWs(req);
    const b = await lesJson(req);
    if (sti === "/opprett") {
      if (this.data) return feil(409, "finnes");
      this.data = { id: b.id, navn: b.navn, eier: b.eier, medlemmer: [b.eier], enheter: [], hoved: null, reserve: [], opprettet: Math.floor(Date.now() / 1000) };
      if (b.egen) Object.assign(this.data, { egen: true, autoLegg: false });
      await this.lagre();
      return json(this.oversikt(b.eier));
    }
    if (sti === "/enheter-for") {   // Skjold-enhetene for en koblet tjeneste på kontoen til et medlem (se serverEnheter)
      if (!this.data) return feil(404, "ukjent sted");
      if (!this.data.medlemmer.includes(b.bruker)) return feil(403, "ingen tilgang");
      return json({ id: this.data.id, navn: this.data.navn, egen: !!this.data.egen, enheter: this.enhetsliste() });
    }
    if (sti === "/oversikt") {
      if (!this.data) return feil(404, "ukjent sted");
      if (!this.data.medlemmer.includes(b.bruker)) return feil(403, "ingen tilgang");
      return json(this.oversikt(b.bruker));
    }
    if (sti === "/admin") {
      if (!this.data) return feil(404, "ukjent sted");
      const d = this.data, tilk = this.tilkoblet();
      void tilk;
      const lagt = new Map(d.enheter.map((e) => [e.id, e.lagtTil || null]));
      return json({ id: d.id, navn: d.navn, eier: d.eier, medlemmer: d.medlemmer, opprettet: d.opprettet || null, autoLegg: d.autoLegg !== false,
        enheter: this.enhetsliste().map((e) => ({ ...e, lagtTil: lagt.get(e.id) })) });
    }
    if (sti === "/admin-navn") {
      if (!this.data) return feil(404, "ukjent sted");
      if (this.data.egen) return feil(400, "«Uten hjem» kan ikke få nytt navn");
      const n = String(b.navn || "").trim().slice(0, 60);
      if (!n) return feil(400, "navn mangler");
      this.data.navn = n; await this.lagre();
      return json({ id: this.data.id, navn: n, eier: this.data.eier, medlemmer: this.data.medlemmer });
    }
    if (sti === "/admin-fjern-enhet") { if (!this.data) return feil(404, "ukjent sted"); return this.fjernEnhet(String(b.id || "")); }
    if (sti === "/admin-slett") { if (!this.data) return feil(404, "ukjent sted"); return this.slett(); }
    if (sti === "/admin-endre") {
      if (!this.data) return feil(404, "ukjent sted");
      if (this.data.egen && (b.leggTil || b.eier)) return feil(400, "«Uten hjem» kan ikke deles");
      return this.medlemEndring(b, null);
    }
    if (sti === "/kobl") return this.kobl(b);
    if (sti === "/oppsett-kode") {
      if (!this.data?.medlemmer.includes(b.bruker)) return feil(403, "ingen tilgang");
      return this.nyKode();
    }
    if (sti === "/kode") { if (!this.data) return feil(404, "ukjent sted"); return this.nyKode(); }
    if (sti === "/familie") { if (!this.data) return feil(404, "ukjent sted"); return this.familieEndring(b); }
    if (sti === "/flytt") { if (!this.data) return feil(404, "ukjent sted"); return this.flytt(b); }
    if (sti === "/eier") {
      const d = this.data;
      const id = req.headers.get("x-skjold-enhet");
      const e = d && d.enheter.find((x) => x.id === id);
      if (!e || !likTid(await sha256hex(req.headers.get("x-skjold-noekkel") || ""), e.noekkelHash)) return feil(401, "ugyldig enhetsnøkkel");
      return json({ eier: d.eier, sted: d.id });
    }
    return feil(404, "finnes ikke");
  }

  oversikt(epost) {
    const d = this.data;
    const tilk = this.tilkoblet();
    return {
      id: d.id,
      navn: d.navn,
      rolle: d.eier === epost ? "eier" : "medlem",
      enheter: d.enheter.length,
      online: d.enheter.filter((e) => tilk.has(e.id)).length,
      hoved: d.hoved,
      reserve: d.reserve,
      aktiv: this.velgAktiv(tilk),
      medlemmer: d.medlemmer,
      autoLegg: d.autoLegg !== false,
      egen: !!d.egen,
      familie: (d.familie || []).includes(epost),
    };
  }

  medlemsliste() {
    const d = this.data;
    const fam = new Set(d.familie || []);
    return { eier: d.eier, medlemmer: d.medlemmer.map((e) => ({ epost: e, rolle: e === d.eier ? "eier" : "medlem", ...(fam.has(e) ? { familie: true } : {}) })) };
  }

  /** leggTil / fjern / eier (overfør til et medlem; legges til hvis det ikke er medlem). epost = den som gjør det (null = Valhalla). */
  async medlemEndring(b, epost) {
    const d = this.data, lagtTil = [], fjernet = [];
    const add = (e) => { if (e && !d.medlemmer.includes(e)) { d.medlemmer.push(e); lagtTil.push(e); } };
    // familie-merket fjernes når noen deler for hånd: da er tilgangen ikke lenger bare fra familien
    const avmerk = (e) => { if (d.familie) d.familie = d.familie.filter((x) => x !== e); };
    if (b.leggTil) { const e = String(b.leggTil).toLowerCase(); add(e); avmerk(e); }
    if (b.fjern) {
      const f = String(b.fjern).toLowerCase();
      if (f === d.eier) return feil(400, "eieren kan ikke fjernes");
      if (d.medlemmer.includes(f)) { d.medlemmer = d.medlemmer.filter((x) => x !== f); fjernet.push(f); }
      avmerk(f);
    }
    if (b.eier) {
      const ny = String(b.eier).toLowerCase();
      if (!/^[^@\s]{1,64}@[^@\s]{1,190}\.[a-z]{2,}$/i.test(ny)) return feil(400, "ugyldig e-postadresse");
      add(ny);
      avmerk(ny);
      d.eier = ny;
    }
    await this.lagre();
    return json({ id: d.id, navn: d.navn, eier: d.eier, medlemmer: d.medlemmer, lagtTil, fjernet, liste: this.medlemsliste().medlemmer,
      rolle: epost ? (d.eier === epost ? "eier" : d.medlemmer.includes(epost) ? "medlem" : "ingen") : "valhalla" });
  }

  /** Familien: leggTil / fjern (lister). Bare tilganger merket «familie» fjernes. «Uten hjem» deles aldri. */
  async familieEndring(b) {
    const d = this.data, lagtTil = [], fjernet = [];
    if (!d.egen) {
      d.familie = d.familie || [];
      for (const x of (b.leggTil || []).map((e) => String(e).toLowerCase())) {
        if (x === d.eier || d.medlemmer.includes(x) || d.medlemmer.length >= 20) continue;
        d.medlemmer.push(x); d.familie.push(x); lagtTil.push(x);
      }
      for (const x of (b.fjern || []).map((e) => String(e).toLowerCase())) {
        if (!d.familie.includes(x)) continue;
        d.familie = d.familie.filter((y) => y !== x);
        if (x !== d.eier) { d.medlemmer = d.medlemmer.filter((y) => y !== x); fjernet.push(x); }
      }
      if (lagtTil.length || fjernet.length) await this.lagre();
    }
    return json({ id: d.id, navn: d.navn, eier: d.eier, medlemmer: d.medlemmer, lagtTil, fjernet });
  }

  /** Flytt: send koden til målstedet over enhetens WebSocket, og fjern enheten her. 409 hvis den ikke er på nett. */
  async flytt(b) {
    const d = this.data, id = String(b.id || "");
    if (!d.enheter.some((e) => e.id === id)) return feil(404, "ukjent enhet");
    if (b.sjekk) return this.tilkoblet().has(id) ? json({ ok: true }) : feil(409, "enheten er ikke på nett");
    const ws = this.tilkoblet().get(id);
    if (!ws || !this.send(ws, { t: "flytt", kode: String(b.kode || ""), stedNavn: String(b.stedNavn || "") })) return feil(409, "enheten er ikke på nett");
    return this.fjernEnhet(id, { kode: 4005, grunn: "flyttet" });
  }

  enhetsliste() {
    const d = this.data;
    const tilk = this.tilkoblet();
    const lan = this.lanKart(tilk);
    const aktiv = this.velgAktiv(tilk);
    const naa = Math.floor(Date.now() / 1000);
    return d.enheter.map((e) => {
      const ws = tilk.get(e.id);
      const a = ws ? ws.deserializeAttachment() : null;
      const l = lan.get(e.id);
      const ri = (d.reserve || []).indexOf(e.id);
      return {
        id: e.id,
        navn: (a && a.navn) || e.navn,
        produkt: (a && a.produkt) || e.produkt,
        rom: e.rom || "",
        online: !!ws,
        aktivHoved: aktiv === e.id,
        hoved: d.hoved === e.id,
        reserveNr: ri >= 0 ? ri + 1 : null,
        lan: l ? { ip: l.ip, port: l.port, via: l.via } : null,
        sist: ws ? naa : e.sist || null,
        versjon: (a && a.versjon) || e.versjon || null,
      };
    });
  }

  async endre(b, epost) {
    const d = this.data;
    const ids = new Set(d.enheter.map((e) => e.id));
    if (typeof b.navn === "string" && b.navn.trim()) d.navn = b.navn.trim().slice(0, 60);
    if ("hoved" in b) {
      if (b.hoved !== null && !ids.has(b.hoved)) return feil(400, "ukjent hovedenhet");
      d.hoved = b.hoved;
    }
    if ("reserve" in b) {
      if (!Array.isArray(b.reserve) || b.reserve.some((x) => !ids.has(x))) return feil(400, "ukjent enhet i reserve");
      d.reserve = [...new Set(b.reserve)];
    }
    if (typeof b.autoLegg === "boolean") d.autoLegg = b.autoLegg;
    d.reserve = d.reserve.filter((x) => x !== d.hoved);
    await this.lagre();
    await this.valg(null, null, true); // «hoved» kan ha endret seg uten at aktiv gjorde det – send til alle
    return json(this.oversikt(epost));
  }

  async slett() {
    const d = this.data;
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.close(4002, "sted slettet");
      } catch {}
    }
    const koder = Object.keys((await this.ctx.storage.get("koder")) || {});
    if (koder.length) await intern(koderStub(this.env), "/slett", { koder });
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.data = null;
    return json({ ok: true, id: d.id, medlemmer: d.medlemmer });
  }

  async nyKode() {
    const naa = Date.now();
    const koder = (await this.ctx.storage.get("koder")) || {};
    for (const [k, t] of Object.entries(koder)) if (t < naa) delete koder[k];
    const utloper = naa + KODE_TTL_MS;
    for (let forsok = 0; forsok < 5; forsok++) {
      const kode = tilfeldig(6, KODE_TEGN);
      const r = await intern(koderStub(this.env), "/sett", { kode, sted: this.data.id, utloper });
      if (!r.ok) continue;
      koder[kode] = utloper;
      await this.ctx.storage.put("koder", koder);
      return json({ kode, utloper: new Date(utloper).toISOString() }, 201);
    }
    return feil(503, "fant ingen ledig kode");
  }

  async kobl(b) {
    const d = this.data;
    const koder = (await this.ctx.storage.get("koder")) || {};
    const t = koder[b.kode];
    delete koder[b.kode];
    await this.ctx.storage.put("koder", koder);
    if (!d || !t || t < Date.now()) return feil(404, "ukjent eller utløpt kode");
    const noekkel = d.id + "." + hex(crypto.getRandomValues(new Uint8Array(32)));
    const noekkelHash = await sha256hex(noekkel);
    const navn = String(b.navn || b.id).slice(0, 60);
    const produkt = String(b.produkt || "").slice(0, 20);
    const e = d.enheter.find((x) => x.id === b.id);
    if (e) Object.assign(e, { navn, produkt, noekkelHash });
    else d.enheter.push({ id: b.id, navn, produkt, rom: "", noekkelHash, lagtTil: Math.floor(Date.now() / 1000) });
    if (!d.hoved) d.hoved = b.id; // første enhet blir hovedenhet
    if (d.utelatt) d.utelatt = d.utelatt.filter((x) => x !== b.id);
    await this.lagre();
    await logg(this.env, "enhet_koblet", d.eier, { sted: d.id, enhet: b.id, tekst: navn + (produkt ? " (" + produkt + ")" : "") });
    await this.glemInvitasjon(b.id);
    // ny nøkkel ⇒ gamle tilkoblinger for samme id kastes
    for (const ws of this.ctx.getWebSockets(b.id)) {
      try {
        ws.close(4003, "ny nøkkel");
      } catch {}
    }
    return json({ sted: d.id, stedNavn: d.navn, noekkel });
  }

  // --- automatisk innmelding: enheter den aktive hovedenheten ser på LAN-et, men som ikke er med i stedet ---
  // Skyen lager en vanlig koblingskode og ber hovedenheten levere den til enheten på LAN-et («inviter»). Enheten
  // melder seg så inn selv med /enhet/kobl og får egen nøkkel og egen forbindelse. Enheter brukeren har fjernet
  // («utelatt») inviteres ikke, og en enhet som ikke svarer får stadig lengre pause mellom forsøkene.
  async inviterNye(ws, a) {
    const d = this.data;
    if (!d || d.autoLegg === false) return;
    if (this.velgAktiv(this.tilkoblet()) !== a.id) return; // bare én enhet inviterer, ellers får hver nabo flere koder
    // kandidater: det hovedenheten ser på LAN-et (mDNS), og enheter uten hjem som har meldt seg fra samme internettlinje
    // (andre nett/VLAN i huset) – de siste med LAN-adresse, som hovedenheten må nå for å levere koden
    const kandidater = (Array.isArray(a.lan) ? a.lan : []).map((p) => ({ id: String(p?.id || "") }));
    if (a.linje) {
      try {
        const r = await (await intern(registerStub(this.env), "/oppdag-hent", { linje: a.linje })).json();
        for (const e of r.enheter || []) if (e.id !== a.id && !kandidater.some((k) => k.id === e.id)) kandidater.push({ id: e.id, ip: e.ip, port: e.port });
      } catch {}
    }
    if (!kandidater.length) return;
    const kjent = new Set(d.enheter.map((e) => e.id));
    const utelatt = new Set(d.utelatt || []);
    const logg = (await this.ctx.storage.get("invitert")) || {};
    const naa = Date.now();
    let sendt = 0;
    let endret = false;
    for (const id of Object.keys(logg)) {
      if (kjent.has(id) || naa - logg[id].t > 2 * INVITER_MAKS_PAUSE_MS) {
        delete logg[id];
        endret = true;
      }
    }
    for (const p of kandidater) {
      const id = p.id;
      if (!id || id.length > 64 || kjent.has(id) || utelatt.has(id)) continue;
      const f = logg[id];
      if (f && naa - f.t < Math.min(INVITER_MAKS_PAUSE_MS, INVITER_PAUSE_MS * 2 ** (f.n - 1))) continue;
      if (sendt >= INVITER_PER_RUNDE) break;
      const r = await this.nyKode();
      if (r.status !== 201) break;
      const { kode } = await r.json();
      logg[id] = { t: naa, n: Math.min(20, (f?.n || 0) + 1) };
      endret = true;
      sendt++;
      this.send(ws, p.ip ? { t: "inviter", til: id, kode, ip: p.ip, port: p.port } : { t: "inviter", til: id, kode });
    }
    if (endret) await this.ctx.storage.put("invitert", logg);
  }

  async inviterFraAktiv() {
    const d = this.data;
    if (!d || d.autoLegg === false) return;
    const aktiv = this.velgAktiv(this.tilkoblet());
    if (!aktiv) return;
    const ws = this.ctx.getWebSockets(aktiv)[0];
    const a = ws && ws.deserializeAttachment();
    if (a) await this.inviterNye(ws, a);
  }

  async glemInvitasjon(id) {
    const logg = await this.ctx.storage.get("invitert");
    if (logg && logg[id]) {
      delete logg[id];
      await this.ctx.storage.put("invitert", logg);
    }
  }

  async fjernEnhet(id, { kode = 4001, grunn = "fjernet fra stedet" } = {}) {
    const d = this.data;
    if (!d.enheter.some((e) => e.id === id)) return feil(404, "ukjent enhet");
    d.enheter = d.enheter.filter((e) => e.id !== id);
    d.utelatt = [...new Set([...(d.utelatt || []), id])].slice(-100); // fjernet av brukeren ⇒ meldes ikke inn automatisk igjen
    if (d.hoved === id) d.hoved = d.enheter[0]?.id ?? null;
    d.reserve = d.reserve.filter((x) => x !== id && x !== d.hoved);
    await this.lagre();
    let lukket = null;
    for (const ws of this.ctx.getWebSockets(id)) {
      lukket = ws;
      try {
        ws.close(kode, grunn);
      } catch {}
    }
    this.avbrytFor(id);
    await this.valg(lukket, null);
    return json({ ok: true });
  }

  // --- WebSocket fra enheter ---
  async koblWs(req) {
    const d = this.data;
    const id = req.headers.get("x-skjold-enhet");
    const e = d && d.enheter.find((x) => x.id === id);
    if (!e || !likTid(await sha256hex(req.headers.get("x-skjold-noekkel") || ""), e.noekkelHash)) return feil(401, "ugyldig enhetsnøkkel");
    const gamle = this.ctx.getWebSockets(id);
    for (const ws of gamle) {
      try {
        ws.close(4004, "ny tilkobling");
      } catch {}
    }
    const par = new WebSocketPair();
    const [klient, server] = Object.values(par);
    this.ctx.acceptWebSocket(server, [id]);
    const linje = await sha256hex("skjold-linje:" + (req.headers.get("cf-connecting-ip") || "lokal"));
    server.serializeAttachment({ id, sist: Date.now(), navn: e.navn, produkt: e.produkt, lan: [], linje });
    e.sist = Math.floor(Date.now() / 1000);
    await this.lagre();
    if (!gamle.length) await logg(this.env, "enhet_tilkoblet", d.eier, { sted: d.id, enhet: id, tekst: e.navn, ip: req.headers.get("cf-connecting-ip") || "" });
    await this.sikreAlarm();
    await this.valg(gamle[0] || null, server);
    return new Response(null, { status: 101, webSocket: klient });
  }

  async webSocketMessage(ws, raw) {
    let m;
    try {
      m = JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw));
    } catch {
      return;
    }
    const a = ws.deserializeAttachment();
    if (!a) return;
    a.sist = Date.now();
    if (m.t === "ping") {
      this.send(ws, PONG);
    } else if (m.t === "hei") {
      a.navn = String(m.navn || a.navn || "").slice(0, 60);
      a.produkt = String(m.produkt || a.produkt || "").slice(0, 20);
      a.versjon = String(m.versjon || "").slice(0, 20);
      a.lan = Array.isArray(m.lan) ? m.lan.slice(0, 50) : [];
      // egen LAN-adresse: så enheter i samme hjem finner hverandre også på tvers av nett/VLAN (der mDNS ikke når)
      const meg = m.meg && typeof m.meg === "object" ? m.meg : null;
      const nyMeg = meg && /^\d{1,3}(\.\d{1,3}){3}$/.test(String(meg.ip || "")) ? { ip: String(meg.ip), port: Math.max(1, Math.min(65535, parseInt(meg.port, 10) || 8765)) } : null;
      const megEndret = JSON.stringify(nyMeg) !== JSON.stringify(a.meg || null);
      a.meg = nyMeg;
      const e = this.data?.enheter.find((x) => x.id === a.id);
      if (e && (e.navn !== a.navn || e.produkt !== a.produkt || e.versjon !== a.versjon)) {
        Object.assign(e, { navn: a.navn || e.navn, produkt: a.produkt || e.produkt, versjon: a.versjon });
        await this.lagre();
      }
      ws.serializeAttachment(a);
      if (!this.iRegister && this.data) {   // Valhalla: hjemmet blir synlig så snart en enhet i det er på nett
        this.iRegister = true;
        const d = this.data;
        try { await intern(registerStub(this.env), "/steder", { steder: [{ id: d.id, navn: d.navn, eier: d.eier, medlemmer: d.medlemmer }] }); } catch {}
      }
      await this.inviterNye(ws, a);
      if (megEndret) this.sendNaboer(); else this.sendNaboer(ws);
    } else if (m.t === "res") {
      const v = this.ventende.get(m.rid);
      if (v) {
        this.ventende.delete(m.rid);
        clearTimeout(v.timer);
        v.resolve(m);
      } else if (this.strommer.has(m.rid)) this.lukkStrom(m.rid, false); // enheten avsluttet SSE
    } else if (m.t === "ev") {
      const s = this.strommer.get(m.rid);
      if (s) {
        this.skrivStrom(m.rid, "data: " + String(m.d ?? "") + "\n\n");
      } else this.send(ws, { t: "unsub", rid: m.rid });
    }
    ws.serializeAttachment(a);
  }

  async webSocketClose(ws, code, reason) {
    await this.frakoblet(ws);
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, reason);
    } catch {}
  }
  async webSocketError(ws) {
    await this.frakoblet(ws);
  }
  async frakoblet(ws) {
    const a = ws.deserializeAttachment();
    if (!a) return;
    ws.serializeAttachment(null);
    const e = this.data?.enheter.find((x) => x.id === a.id);
    if (e) {
      e.sist = Math.floor(Date.now() / 1000);
      await this.lagre();
    }
    if (!this.tilkoblet(ws).has(a.id)) { this.avbrytFor(a.id); if (e && this.data) await logg(this.env, "enhet_frakoblet", this.data.eier, { sted: this.data.id, enhet: a.id, tekst: e.navn }); }
    await this.valg(ws, null);
  }

  async alarm() {
    const naa = Date.now();
    let endret = false;
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (!a) continue;
      let sist = a.sist || 0;
      try {
        const t = this.ctx.getWebSocketAutoResponseTimestamp(ws);
        if (t) sist = Math.max(sist, t.getTime());
      } catch {}
      if (naa - sist > STALE_MS) {
        try {
          ws.close(4000, "ingen ping");
        } catch {}
        await this.frakoblet(ws);
        endret = true;
      }
      // Ingen ping herfra: enheten pinger selv, og svaret (pong) ville vekket objektet hver gang.
    }
    // SSE: hold-i-live-kommentar; avdekker klienter som har gått
    for (const [rid, s] of this.strommer) {
      // ingen skriving har gått gjennom siden forrige alarm ⇒ klienten leser ikke lenger
      if (s.ventende > 0 && naa - s.sistLest > ALARM_MS) this.lukkStrom(rid, true);
      else this.skrivStrom(rid, ": ka\n\n");
    }
    if (!endret) await this.valg(null, null);
    await this.inviterFraAktiv();
    if (this.sokler().length || this.strommer.size) await this.ctx.storage.setAlarm(Date.now() + (this.strommer.size ? ALARM_MS : ALARM_LEDIG_MS));
  }

  // --- relé ---
  /** Hvilken WebSocket skal få forespørselen til `id`? Direkte, ellers via aktiv hovedenhet. */
  rute(id) {
    const tilk = this.tilkoblet();
    if (tilk.has(id)) return { ws: tilk.get(id), via: id };
    const kjent = this.data.enheter.some((e) => e.id === id) || this.lanKart(tilk).has(id);
    if (!kjent) return { feil: feil(404, "ukjent enhet") };
    const aktiv = this.velgAktiv(tilk);
    if (!aktiv) return { feil: feil(503, "ingen enheter på stedet er tilkoblet") };
    return { ws: tilk.get(aktiv), via: aktiv };
  }

  avbrytFor(enhet) {
    for (const [rid, v] of this.ventende)
      if (v.via === enhet) {
        this.ventende.delete(rid);
        clearTimeout(v.timer);
        v.resolve({ s: 502, h: { "content-type": "application/json" }, b: tilB64(new TextEncoder().encode('{"feil":"enheten koblet fra"}')) });
      }
    for (const [rid, s] of this.strommer) if (s.via === enhet) this.lukkStrom(rid, false);
  }

  async rele(req, id, p) {
    const r = this.rute(id);
    if (r.feil) return r.feil;
    const rid = crypto.randomUUID();
    const h = {};
    for (const k of ["content-type", "accept", "if-none-match", "range"]) {
      const v = req.headers.get(k);
      if (v) h[k] = v;
    }
    let b = null;
    if (req.method !== "GET" && req.method !== "HEAD") {
      const buf = await req.arrayBuffer();
      if (buf.byteLength > 512 * 1024) return feil(413, "for stor forespørsel");
      if (buf.byteLength) b = tilB64(buf);
    }
    const svar = new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.ventende.delete(rid);
        resolve(null);
      }, RELE_TIMEOUT_MS);
      this.ventende.set(rid, { resolve, timer, via: r.via });
    });
    if (!this.send(r.ws, { t: "req", rid, m: req.method, p, h, b, til: id })) {
      const v = this.ventende.get(rid);
      clearTimeout(v?.timer);
      this.ventende.delete(rid);
      return feil(502, "kunne ikke sende til enheten");
    }
    const m = await svar;
    if (!m) return feil(504, "enheten svarte ikke");
    const ut = new Headers();
    for (const [k, v] of Object.entries(m.h || {})) {
      if (!/^(content-length|transfer-encoding|connection|set-cookie|access-control-.*|content-security-policy.*|refresh|strict-transport-security|clear-site-data)$/i.test(k)) ut.set(k, String(v));
    }
    // Svaret kommer fra en enhet (også et medlems, eller en som ble meldt inn automatisk fra LAN-et), men vises på
    // Cloud sin adresse. HTML eller SVG derfra må aldri kunne kjøre skript her: sandbox og nosniff.
    for (const [k, v] of Object.entries(RELE_HODER)) ut.set(k, v);
    ut.set("x-skjold-via", r.via);
    if (!ut.has("cache-control")) ut.set("cache-control", "no-store");
    const s = Number(m.s) || 502;
    const kropp = m.b && s !== 204 && s !== 304 ? fraB64(m.b) : null;
    return new Response(kropp, { status: s, headers: ut });
  }

  async sse(id, p) {
    const r = this.rute(id);
    if (r.feil) return r.feil;
    const rid = crypto.randomUUID();
    const { readable, writable } = new TransformStream();
    const writer = writable.getWriter();
    this.strommer.set(rid, { writer, via: r.via, ws: r.ws, ventende: 0, sistLest: Date.now() });
    writer.closed.catch(() => this.lukkStrom(rid, true)); // klienten gikk (lesesiden avbrutt)
    if (!this.send(r.ws, { t: "sub", rid, p, til: id })) {
      this.strommer.delete(rid);
      return feil(502, "kunne ikke sende til enheten");
    }
    this.skrivStrom(rid, "retry: 2000\n\n");
    await this.sikreAlarm();
    return new Response(readable, {
      headers: { "content-type": "text/event-stream", "cache-control": "no-cache", "x-accel-buffering": "no", "x-skjold-via": r.via, ...RELE_HODER },
    });
  }

  /** Skriv til SSE-strømmen. Skrivinger som henger (klienten leser ikke / har gått) teller; for mange ⇒ unsub. */
  skrivStrom(rid, tekst) {
    const s = this.strommer.get(rid);
    if (!s) return;
    if (s.ventende > 32) return this.lukkStrom(rid, true);
    s.ventende++;
    s.writer.write(new TextEncoder().encode(tekst)).then(
      () => {
        s.ventende--;
        s.sistLest = Date.now();
      },
      () => this.lukkStrom(rid, true),
    );
  }

  lukkStrom(rid, sendUnsub) {
    const s = this.strommer.get(rid);
    if (!s) return;
    this.strommer.delete(rid);
    if (sendUnsub) this.send(s.ws, { t: "unsub", rid });
    s.writer.abort("lukket").catch(() => {}); // close() ville ventet på ulest data
  }
}


// ---------- Hoyttalere: delte høyttalerprofiler («Skjold Sertifisert») ----------
// Lagrer bare målekurver (1/12-oktav, normalisert), score, gyldig område og en anonym kilde (hash fra enheten).
// Profilen som vises er medianen av innsendingene; EQ-filtrene regnes ut lokalt på Skjold.
// Sertifisert: ≥ 3 ulike kilder innen 2 dB RMS (100 Hz–10 kHz) av medianen, og snittscore ≥ 70 (samme regel som
// pi/skjold_speakerprofiles.py certify()). 3 flagg fra ulike kilder skjuler profilen til en moderator ser på den.
const H_MAKS_PER_DOGN = 20;
const H_MAKS_INNS = 50;
const H_FLAGG_SKJUL = 3;

export function slug(merke, modell) {
  return (String(merke) + " " + String(modell)).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/æ/g, "ae").replace(/ø/g, "o").replace(/å/g, "a").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 64);
}

function interpLog(fra, til) {
  // fra: [{f,db}] → db-verdier på frekvensene i til
  const lf = fra.map((c) => Math.log10(c.f));
  return til.map((t) => {
    const x = Math.log10(t);
    if (x <= lf[0]) return fra[0].db;
    if (x >= lf[lf.length - 1]) return fra[fra.length - 1].db;
    let i = 1;
    while (lf[i] < x) i++;
    const w = (x - lf[i - 1]) / (lf[i] - lf[i - 1]);
    return fra[i - 1].db * (1 - w) + fra[i].db * w;
  });
}

const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

function normaliser(fr, db) {
  const idx = fr.map((f, i) => (f >= 300 && f <= 3000 ? i : -1)).filter((i) => i >= 0);
  const snitt = idx.length ? idx.reduce((a, i) => a + db[i], 0) / idx.length : 0;
  return db.map((d) => d - snitt);
}

function rmsAvvik(fr, a, b) {
  const na = normaliser(fr, a), nb = normaliser(fr, b);
  let s = 0, n = 0;
  fr.forEach((f, i) => { if (f >= 100 && f <= 10000) { s += (na[i] - nb[i]) ** 2; n++; } });
  return n ? Math.sqrt(s / n) : 99;
}

export function sammenstill(p) {
  const inns = p.inns || [];
  if (!inns.length) return null;
  const fr = inns[0].kurve.map((c) => c.f);
  const kurver = inns.map((x) => normaliser(fr, x.kurve.map((c) => c.db)));
  const med = fr.map((_, i) => median(kurver.map((k) => k[i])));
  const enige = inns.filter((x, j) => rmsAvvik(fr, kurver[j], med) <= 2);
  const kilder = new Set(enige.map((x) => x.kilde));
  const score = enige.length ? Math.round(enige.reduce((a, x) => a + (x.score || 0), 0) / enige.length) : 0;
  const tall = (k) => { const v = inns.map((x) => x[k]).filter((v) => typeof v === "number"); return v.length ? median(v) : null; };
  return {
    id: p.id, merke: p.merke, modell: p.modell, antall: inns.length, enige: kilder.size, score,
    sertifisert: kilder.size >= 3 && score >= 70, skjult: !!p.skjult, flagg: (p.flagg || []).length,
    kurve: fr.map((f, i) => ({ f, db: Math.round(med[i] * 100) / 100 })),
    gyldig: [Math.round(median(inns.map((x) => x.gyldig[0]))), Math.round(median(inns.map((x) => x.gyldig[1])))],
    folsomhet: tall("folsomhet"), impedans: tall("impedans"), oppdatert: Math.max(...inns.map((x) => x.t)),
  };
}

function sjekkInnsending(b) {
  const merke = String(b.merke || "").trim().slice(0, 60), modell = String(b.modell || "").trim().slice(0, 80);
  if (!merke || !modell) return [null, "merke og modell må oppgis"];
  const k = Array.isArray(b.kurve) ? b.kurve : [];
  if (k.length < 30 || k.length > 400) return [null, "kurven må ha 30–400 punkter"];
  let forrige = 0;
  for (const c of k) {
    if (!c || typeof c.f !== "number" || typeof c.db !== "number" || !(c.f > forrige) || c.f > 24000 || Math.abs(c.db) > 60) return [null, "ugyldig kurve"];
    forrige = c.f;
  }
  const kilde = String(b.kilde || "").slice(0, 32);
  if (!/^[0-9a-f]{8,32}$/.test(kilde)) return [null, "kilde mangler"];
  const g = Array.isArray(b.gyldig) && b.gyldig.length === 2 ? b.gyldig.map(Number) : [100, 20000];
  const tall = (v, lo, hi) => (typeof v === "number" && v >= lo && v <= hi ? v : null);
  return [{ merke, modell, kurve: k.map((c) => ({ f: c.f, db: c.db })), kilde, score: Math.max(0, Math.min(100, Math.round(Number(b.score) || 0))),
    gyldig: [Math.max(20, g[0] || 20), Math.min(20000, g[1] || 20000)], folsomhet: tall(b.folsomhet, 70, 110), impedans: tall(b.impedans, 1, 32) }, null];
}

export class Hoyttalere extends DurableObject {
  async fetch(req) {
    const url = new URL(req.url);
    const sti = url.pathname.replace(/^\/hoyttaler/, "");
    const ip = req.headers.get("x-ip") || "";
    const mod = req.headers.get("x-mod") === "1";
    const st = this.ctx.storage;

    if (sti === "/sok" && req.method === "GET") {
      const q = (url.searchParams.get("q") || "").toLowerCase().trim();
      const alle = await st.list({ prefix: "p:" });
      const treff = [];
      for (const p of alle.values()) {
        if (p.skjult && !mod) continue;
        if (q && !(p.merke + " " + p.modell).toLowerCase().includes(q) && !p.id.includes(slug(q, ""))) continue;
        const s = sammenstill(p);
        if (s) treff.push({ id: s.id, merke: s.merke, modell: s.modell, antall: s.antall, sertifisert: s.sertifisert, score: s.score, skjult: s.skjult });
      }
      treff.sort((a, b) => (b.sertifisert - a.sertifisert) || (b.antall - a.antall) || a.modell.localeCompare(b.modell));
      return json({ treff: treff.slice(0, 50) }, 200, { "cache-control": "public, max-age=60" });
    }
    const m = /^\/profil\/([a-z0-9-]{1,64})$/.exec(sti);
    if (m && req.method === "GET") {
      const p = await st.get("p:" + m[1]);
      if (!p || (p.skjult && !mod)) return feil(404, "ukjent profil");
      return json(sammenstill(p));
    }
    if (sti === "/send" && req.method === "POST") {
      const [x, f] = sjekkInnsending(await lesJson(req));
      if (f) return feil(400, f);
      const dag = new Date().toISOString().slice(0, 10);
      const rk = "r:" + ip + ":" + dag;
      const n = (await st.get(rk)) || 0;
      if (n >= H_MAKS_PER_DOGN) return feil(429, "for mange innsendinger i dag");
      await st.put(rk, n + 1);
      const id = slug(x.merke, x.modell);
      const p = (await st.get("p:" + id)) || { id, merke: x.merke, modell: x.modell, inns: [], flagg: [] };
      const fr = p.inns.length ? p.inns[0].kurve.map((c) => c.f) : null;
      const kurve = fr ? interpLog(x.kurve, fr).map((db, i) => ({ f: fr[i], db })) : x.kurve;
      // én innsending per kilde og modell (ny måling erstatter den gamle)
      p.inns = p.inns.filter((y) => y.kilde !== x.kilde);
      p.inns.push({ kurve, kilde: x.kilde, score: x.score, gyldig: x.gyldig, folsomhet: x.folsomhet, impedans: x.impedans, t: Date.now() });
      p.inns = p.inns.slice(-H_MAKS_INNS);
      await st.put("p:" + id, p);
      const s = sammenstill(p);
      return json({ id, antall: s.antall, sertifisert: s.sertifisert, score: s.score }, 201);
    }
    if (sti === "/flagg" && req.method === "POST") {
      const b = await lesJson(req);
      const p = await st.get("p:" + String(b.id || ""));
      if (!p) return feil(404, "ukjent profil");
      p.flagg = (p.flagg || []).filter((y) => y.ip !== ip);
      p.flagg.push({ ip, grunn: String(b.grunn || "").slice(0, 200), t: Date.now() });
      if (p.flagg.length >= H_FLAGG_SKJUL) p.skjult = true;
      await st.put("p:" + p.id, p);
      return json({ ok: true, skjult: !!p.skjult });
    }
    if (sti === "/moder" && req.method === "POST") {
      if (!mod) return feil(403, "krever moderatornøkkel");
      const b = await lesJson(req);
      const p = await st.get("p:" + String(b.id || ""));
      if (!p) return feil(404, "ukjent profil");
      if (b.handling === "slett") { await st.delete("p:" + p.id); return json({ ok: true, slettet: true }); }
      if (b.handling === "vis") { p.skjult = false; p.flagg = []; }
      else if (b.handling === "skjul") p.skjult = true;
      else if (b.handling === "fjern_kilde") p.inns = p.inns.filter((y) => y.kilde !== b.kilde);
      else return feil(400, "ukjent handling");
      await st.put("p:" + p.id, p);
      return json({ ok: true, profil: sammenstill(p) });
    }
    return feil(404, "finnes ikke");
  }
}


// ---------- Del en kassett ----------
// Skyen lagrer bare en kryptert blob (AES-GCM, nøkkelen genereres på Skjold-enheten og står bare i delingskoden
// «S<id>.<nøkkel>» som sendes til vennen). Ingen konto, ingen innsyn. Blobben slettes etter 14 dager.
const D_TTL_MS = 14 * 24 * 3600 * 1000;
const D_MAKS_BYTES = 48 * 1024;
const D_MAKS_PER_DOGN = 50;
const D_ALFABET = "abcdefghijkmnpqrstuvwxyz23456789";

function nyDelId() {
  const b = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(b, (x) => D_ALFABET[x % D_ALFABET.length]).join("");
}

export class Delinger extends DurableObject {
  async fetch(req) {
    const url = new URL(req.url);
    const st = this.ctx.storage;
    const ip = req.headers.get("x-ip") || "";
    const naa = Date.now();
    if (url.pathname === "/del" && req.method === "POST") {
      const b = await lesJson(req);
      const blob = typeof b.blob === "string" ? b.blob : "";
      if (!blob || blob.length > D_MAKS_BYTES || !/^[A-Za-z0-9+/=]+$/.test(blob)) return feil(400, "ugyldig deling");
      const dag = new Date(naa).toISOString().slice(0, 10);
      const rk = "r:" + ip + ":" + dag;
      const n = (await st.get(rk)) || 0;
      if (n >= D_MAKS_PER_DOGN) return feil(429, "for mange delinger i dag");
      await st.put(rk, n + 1);
      let id = nyDelId();
      while (await st.get("d:" + id)) id = nyDelId();
      const utloper = naa + D_TTL_MS;
      await st.put("d:" + id, { blob, utloper });
      // rydd utløpte (billig: maks 50 per innsending)
      const gamle = await st.list({ prefix: "d:", limit: 50 });
      for (const [k, v] of gamle) if (v && v.utloper < naa) await st.delete(k);
      return json({ id, utloper }, 201);
    }
    const m = /^\/del\/([a-z0-9]{8,16})$/.exec(url.pathname);
    if (m && req.method === "GET") {
      const d = await st.get("d:" + m[1]);
      if (!d || d.utloper < naa) {
        if (d) await st.delete("d:" + m[1]);
        return feil(404, "delingen finnes ikke eller er utløpt");
      }
      return json({ blob: d.blob, utloper: d.utloper }, 200, { "cache-control": "no-store" });
    }
    return feil(404, "finnes ikke");
  }
}

// ---------- Register: oversikt over kontoer og hjem for Skjold Lab Valhalla (tjenesteadministrasjon) ----------
// Én instans («register»). Kontoer: første og siste innlogging, sperret, Valhalla-admin. Hjem: navn, eier, medlemmer.
const LOGG_MAKS = 20000;   // hendelser som beholdes i Valhalla-loggen

/** Samler innloggingene (vellykkede og mislykkede) siden `fra` per land og per by. Leser loggen bakover, som /statistikk. */
async function innlogginger(st, fra) {
  const byer = new Map(), land = new Map(), kontoer = new Set(), nyeLand = [];
  let innl = 0, feilet = 0, nye = 0, end, n = 0;
  ute: while (n < 50000) {
    const side = await st.list({ prefix: "l:", reverse: true, limit: 1000, ...(end ? { end } : {}) });
    for (const [k, h] of side) {
      end = k; n++;
      if (h.t < fra) break ute;
      const ok = INNLOGGING_OK.has(h.type), mis = INNLOGGING_FEIL.has(h.type), ny = h.type === "nytt_land";
      if (!ok && !mis && !ny) continue;
      const l = String(h.land || "").toUpperCase(), by = h.by || "";
      if (ny) { nye++; if (nyeLand.length < 20) nyeLand.push({ seq: Number(k.slice(2)), t: h.t, epost: h.epost || "", land: l, by, tekst: h.tekst || "" }); }
      else { if (ok) innl++; else feilet++; if (h.epost) kontoer.add(h.epost); }
      const nokkel = l + "|" + by;
      let x = byer.get(nokkel);
      if (!x) { x = { land: l, by, lat: null, lon: null, presis: false, antall: 0, mislykket: 0, nyeLand: 0, sist: 0, kontoer: new Map() }; byer.set(nokkel, x); }
      if (!x.presis && typeof h.lat === "number" && typeof h.lon === "number") { x.lat = h.lat; x.lon = h.lon; x.presis = true; }
      const kx = h.epost ? x.kontoer.get(h.epost) || { epost: h.epost, antall: 0, mislykket: 0, sist: 0, nyttLand: false } : null;
      if (ny) { x.nyeLand++; if (kx) kx.nyttLand = true; }
      else { x.antall++; if (mis) x.mislykket++; if (h.t > x.sist) x.sist = h.t; if (kx) { kx.antall++; if (mis) kx.mislykket++; if (h.t > kx.sist) kx.sist = h.t; } }
      if (kx) x.kontoer.set(h.epost, kx);
    }
    if (side.size < 1000) break;
  }
  const stedListe = [];
  for (const x of byer.values()) {
    if (!x.antall && !x.nyeLand) continue;
    if (!x.presis) { const m = landMidt(x.land); if (m) { x.lat = m[0]; x.lon = m[1]; } }
    const kl = [...x.kontoer.values()].filter((k) => k.antall).sort((a, b) => b.antall - a.antall || b.sist - a.sist);
    stedListe.push({ land: x.land, by: x.by, lat: x.lat, lon: x.lon, presis: x.presis, antall: x.antall, mislykket: x.mislykket, nyeLand: x.nyeLand,
      sist: x.sist || null, unikeKontoer: kl.length, kontoer: kl.slice(0, 100) });
    const y = land.get(x.land) || { land: x.land, antall: 0, mislykket: 0, nyeLand: 0, sist: 0, byer: 0, kontoer: new Set() };
    y.antall += x.antall; y.mislykket += x.mislykket; y.nyeLand += x.nyeLand; y.sist = Math.max(y.sist, x.sist);
    if (x.by && x.antall) y.byer++;
    for (const k of kl) y.kontoer.add(k.epost);
    land.set(x.land, y);
  }
  stedListe.sort((a, b) => b.antall - a.antall || b.sist - a.sist);
  const landListe = [...land.values()].filter((y) => y.antall).map((y) => { const m = landMidt(y.land);
    return { land: y.land, lat: m ? m[0] : null, lon: m ? m[1] : null, antall: y.antall, mislykket: y.mislykket, nyeLand: y.nyeLand, sist: y.sist || null, byer: y.byer, unikeKontoer: y.kontoer.size }; })
    .sort((a, b) => b.antall - a.antall || b.sist - a.sist);
  return {
    fra, totalt: { land: landListe.filter((y) => y.land).length, byer: stedListe.filter((x) => x.by && x.antall).length, innlogginger: innl, mislykkede: feilet,
      nyeLand: nye, kontoer: kontoer.size },
    land: landListe, steder: stedListe.filter((x) => x.antall), nyeLand,
  };
}
/** Hendelser som teller som sikkerhetsavvik (feilede forsøk) i Valhalla. */
const AVVIK = new Set(["bekreft_feil", "sperret_forsok", "vern_sperret", "passord_feil", "passkey_inn_feil", "passkey_avvist", "oidc_token_gjenbrukt", "godkjenn_grense"]);
// ---------- Familie (i registeret): «fam:<id>» → familien, «famk:<epost>» → familie-id ----------
const FAMILIE_MAKS = 12;
/** Feltene for familiekontoen på et medlem (allerede sjekket av familieApi): type, tjenester, admin og grenser. */
function familieTilgangInn(b) {
  const ut = {};
  if (b.type === "voksen" || b.type === "barn") ut.type = b.type;
  if (Array.isArray(b.tjenester)) ut.tjenester = b.tjenester;
  if (Array.isArray(b.admin)) ut.admin = b.admin;
  if (b.grenser && typeof b.grenser === "object") ut.grenser = b.grenser;
  return ut;
}
async function familieRegister(st, sti, b, naa) {
  const e = String(b.epost || "").toLowerCase();
  const hent = async (id) => (id ? (await st.get("fam:" + id)) || null : null);
  if (sti === "/hent") return json({ familie: await hent(await st.get("famk:" + e)) });
  if (sti === "/lag") {
    if (await st.get("famk:" + e)) return feil(409, "du er allerede med i en familie");
    const f = { id: "fa_" + tilfeldig(10, "abcdefghijklmnopqrstuvwxyz234567"), navn: String(b.navn || ""), eier: e, opprettet: naa, medlemmer: [{ epost: e, rolle: "eier", lagtTil: naa }] };
    await st.put({ ["fam:" + f.id]: f, ["famk:" + e]: f.id });
    return json({ familie: f }, 201);
  }
  const f = await hent(String(b.id || ""));
  if (!f) return feil(404, "ukjent familie");
  if (sti === "/navn") { f.navn = String(b.navn || ""); await st.put("fam:" + f.id, f); return json({ familie: f }); }
  if (sti === "/legg") {
    const har = await st.get("famk:" + e);
    if (har === f.id) return feil(409, "personen er allerede med i familien");
    if (har) return feil(409, "personen er med i en annen familie");
    if (f.medlemmer.length >= FAMILIE_MAKS) return feil(400, "en familie kan ha høyst " + FAMILIE_MAKS + " medlemmer");
    f.medlemmer.push({ epost: e, rolle: "medlem", lagtTil: naa, ...familieTilgangInn(b) });
    await st.put({ ["fam:" + f.id]: f, ["famk:" + e]: f.id });
    return json({ familie: f }, 201);
  }
  if (sti === "/oppdater") {   // familiekonto: voksen/barn, tjenestene og grensene for ett medlem
    const m = f.medlemmer.find((x) => x.epost === e);
    if (!m) return feil(404, "personen er ikke med i familien");
    Object.assign(m, familieTilgangInn(b));
    await st.put("fam:" + f.id, f);
    return json({ familie: f });
  }
  if (sti === "/fjern") {
    if (!f.medlemmer.some((m) => m.epost === e)) return feil(404, "personen er ikke med i familien");
    f.medlemmer = f.medlemmer.filter((m) => m.epost !== e);
    await st.put("fam:" + f.id, f);
    await st.delete("famk:" + e);
    return json({ familie: f });
  }
  if (sti === "/slett") {
    await st.delete(["fam:" + f.id, ...f.medlemmer.map((m) => "famk:" + m.epost)]);
    return json({ familie: f });
  }
  return feil(404, "finnes ikke");
}

// Bare for installasjoner som har valgt godkjenning. Søknader gir aldri en økt.
const kreverGodkjenning = env => env.KONTOSOKNADER === "1";
async function soknadRegister(st, sti, b, naa, env) {
  const eiere = eierListe(env);
  if (!kreverGodkjenning(env) || !eiere.length) return feil(403, "Søknader er slått av");
  return st.transaction(async tx => {
    const liste = (await tx.get("soknader") || []).filter(x => x.t > naa - 7 * 86400);
    if (sti === "/sok/ny") {
      const k = await tx.get("k:" + b.epost);
      if (k?.godkjent || k?.sperret || k?.admin || k?.support || eiere.includes(b.epost) ||
          liste.length >= 250 || liste.some(x => x.epost === b.epost)) return json({});
      liste.push({ id: b.id, epost: b.epost, t: naa });
      await tx.put("soknader", liste);
      return json({ ny: true });
    }
    const eier = eiere.includes(b.av), av = await tx.get("k:" + b.av);
    if (!eier && !(av?.admin && av.godkjent && !av.sperret)) return feil(403, "Krever administrator");
    if (sti === "/sok/liste") return json({ liste, eier });
    const x = liste.find(x => x.id === b.id);
    if (!x) return feil(409, "Søknaden er behandlet eller utløpt");
    if (!["avvis","bruker","admin"].includes(b.valg) || (!eier && b.valg === "admin")) return feil(403, "Ugyldig rolle");
    const servere = [];
    if (b.valg !== "avvis") {
      const k = await tx.get("k:" + x.epost);
      if (k?.godkjent || k?.sperret || k?.admin || k?.support || eiere.includes(x.epost)) return feil(409, "Kontostatus er endret");
      for (const id of new Set(b.servere)) {
        const s = await tx.get("sv:" + id);
        if (!s || s.eier !== b.av || s.eier === x.epost) return feil(403, "Du må eie serveren");
        const medlemmer = s.medlemmer || [];
        if (medlemmer.length >= 50 || medlemmer.some(m => m.epost === x.epost)) return feil(409, "Kontroller medlemslisten");
        servere.push({ ...s, medlemmer: [...medlemmer, { epost: x.epost, rolle: "member", lagtTil: naa }] });
      }
      for (const s of servere) await tx.put("sv:" + s.id, s);
      await tx.put("k:" + x.epost, { forst: naa, sist: 0, ...k, godkjent: true, admin: b.valg === "admin" });
    }
    await tx.put("soknader", liste.filter(y => y.id !== b.id));
    return json({ epost: x.epost, servere });
  });
}
async function soknadAdmin(req, env, url, av) {
  const reg = registerStub(env);
  if (req.method === "GET") {
    const r = await intern(reg, "/sok/liste", { av });
    if (!r.ok) return r;
    const { servere } = await (await intern(reg, "/cloud/servere", { eier: av })).json();
    return json({ ...await r.json(), tjenester: servere.map(s => ({ id:s.id, navn:s.name || s.kind })) });
  }
  if (req.method !== "POST") return feil(405, "Bruk POST");
  const { id, valg, servere = [] } = await lesJson(req);
  if (!Array.isArray(servere) || servere.length > 50 || servere.some(x => typeof x !== "string")) return feil(400, "Ugyldige tjenester");
  const r = await intern(reg, "/sok/svar", { av, id, valg, servere });
  if (!r.ok) return r;
  const x = await r.json();
  ROLLE_CACHE.delete(x.epost);
  await logg(env, "admin_soknad_" + valg, x.epost, { av, tekst: x.servere.map(s => s.id).join(", ") });
  if (valg === "avvis") return json({ ok: true });
  for (const s of x.servere) await cloudFlis(env, x.epost, s, false, av);
  const inv = await lagInvitasjon(env, url, av, x.epost, x.servere.map(s => s.name || s.kind), "", true);
  return json({ ok:true, sendt:inv.sendt, ...(!inv.sendt && { lenke:inv.lenke }) });
}

export class Register extends DurableObject {
  // Kun ved overgang fra åpen innlogging. Frys grensen én gang, og sjekk én konto
  // om gangen. Nye kontoer kan aldri bli godkjent ved en senere omstart.
  async viderefor(epost, naa) {
    const st = this.ctx.storage, id = "k:" + epost;
    if (!this.overgang) {
      this.overgang = await st.transaction(async tx => {
        const tid = await tx.get("soknad-start");
        if (tid) return tid;
        await tx.put("soknad-start", naa);
        return naa;
      });
    }
    const gammel = k => k && k.forst > 0 && k.forst <= this.overgang &&
      k.godkjent === undefined && !k.sperret;
    const k = await st.get(id);
    if (!gammel(k)) return;
    const r = await intern(kontoStub(this.env, epost), "/konto/tidligere-innlogging", {});
    if (!r.ok) throw Error("Kunne ikke kontrollere tidligere innlogging");
    const { kjent } = await r.json();
    await st.transaction(async tx => {
      const rad = await tx.get(id);
      if (gammel(rad) && rad.forst === k.forst && (kjent || (rad.admin && k.admin) || (rad.support && k.support)))
        await tx.put(id, { ...rad, godkjent: true });
    });
  }

  async fetch(req) {
    const sti = new URL(req.url).pathname.slice(2);
    const b = await lesJson(req);
    const st = this.ctx.storage, naa = Math.floor(Date.now() / 1000);
    if (kreverGodkjenning(this.env) && this.env.BEVAR_TIDLIGERE_KONTOER === "1" &&
        ["/bruker", "/bruker-les", "/sok/ny", "/bruker-sett"].includes(sti) && b.epost) {
      const e = String(b.epost).toLowerCase();
      if (!eierListe(this.env).includes(e)) await this.viderefor(e, naa);
    }
    if (sti.startsWith("/sok/")) return soknadRegister(st, sti, b, naa, this.env);
    if (sti.startsWith("/oidc/")) { const r = await oidcRegister(st, sti, b); if (r) return r; }
    if (sti.startsWith("/cloud/")) { const r = await cloudRegister(st, sti, b); if (r) return r; }
    if (sti.startsWith("/google/")) { const r = await googleRegister(st, sti, b); if (r) return r; }
    if (sti.startsWith("/nettleser/")) { const r = await nettleserRegister(st, sti, b); if (r) return r; }
    if (sti === "/bruker") {
      const e = String(b.epost || "").toLowerCase();
      const k = (await st.get("k:" + e)) || { forst: naa, sist: 0, sperret: false, admin: false };
      if (kreverGodkjenning(this.env) && !k.godkjent && !eierListe(this.env).includes(e)) return json({ sperret:true });
      if (naa - (k.sist || 0) > 300) { k.sist = naa; await st.put("k:" + e, k); }   // «sist sett», høyst hvert 5. minutt
      return json(k);
    }
    if (sti.startsWith("/familie/")) return familieRegister(st, sti.slice(8), b, naa);
    if (sti === "/bruker-les") {   // som /bruker, men uten å lage eller endre noe
      const k = await st.get("k:" + String(b.epost || "").toLowerCase());
      return json(k || { finnes: false, sperret: false, admin: false });
    }
    // --- vern mot gjetting: «vf:<ip:hash|konto:epost>» → { n, t (vindu), laas (til), runde, sist }
    if (sti === "/vern/sjekk") {
      let til = 0;
      for (const n of (b.nokler || []).slice(0, 4)) { const v = await st.get("vf:" + n); if (v && v.laas > naa) til = Math.max(til, v.laas); }
      return json({ laast: til > 0, til });
    }
    if (sti === "/vern/feil") {
      const laast = [];
      for (const n of (b.nokler || []).slice(0, 4)) {
        const g = VERN[String(n).startsWith("konto:") ? "konto" : "ip"], k = "vf:" + n;
        const v = (await st.get(k)) || { n: 0, t: naa, laas: 0, runde: 0, sist: 0 };
        if (naa - v.t > g.vindu) { v.n = 0; v.t = naa; }
        if (v.runde && naa - Math.max(v.sist, v.laas) > 86400) v.runde = 0;   // et døgn i ro: begynn på nytt
        v.n++; v.sist = naa;
        if (v.n >= g.grense) {
          v.runde++;
          const sek = Math.min(g.maks, 60 * 2 ** Math.min(20, v.runde - 1));
          v.laas = naa + sek; v.n = 0; v.t = naa;
          laast.push({ nokkel: n, sek });
        }
        await st.put(k, v);
      }
      if (Math.random() < 0.05) for (const [k, v] of await st.list({ prefix: "vf:", limit: 200 })) if (naa - Math.max(v.sist || 0, v.laas || 0) > 2 * 86400) await st.delete(k);
      return json({ laast });
    }
    // Valhalla: hva vernet har låst nå (og tellere fra siste døgn), og opphev en lås
    if (sti === "/vern/liste") {
      const ut = [];
      for (const [k, v] of await st.list({ prefix: "vf:", limit: 1000 })) {
        if ((v.laas || 0) > naa || ((v.n || 0) > 0 && naa - (v.sist || 0) < 86400)) ut.push({ nokkel: k.slice(3), n: v.n || 0, laas: v.laas || 0, runde: v.runde || 0, sist: v.sist || 0 });
      }
      return json({ vern: ut.sort((a, x) => x.laas - a.laas || x.sist - a.sist) });
    }
    if (sti === "/vern/opphev") {
      const k = "vf:" + String(b.nokkel || "").slice(0, 300);
      if (!(await st.get(k))) return json({ ok: false });
      await st.delete(k);
      return json({ ok: true });
    }
    if (sti === "/kunngjoring") return json((await st.get("kunngjoring")) || { aktiv: false });
    if (sti === "/kunngjoring-sett") {
      const v = { aktiv: !!b.aktiv && !!String(b.tekst || "").trim(), tekst: String(b.tekst || "").replace(/[\r\n]+/g, " ").trim().slice(0, 300),
        tone: b.tone === "viktig" ? "viktig" : "info", til: Number(b.til) || 0, fra: naa, av: String(b.av || "") };
      await st.put("kunngjoring", v);
      return json(v);
    }
    if (sti === "/hemmelighet") {
      let h = await st.get("hemmelighet");
      if (!h) { h = [...crypto.getRandomValues(new Uint8Array(32))].map((x) => x.toString(16).padStart(2, "0")).join(""); await st.put("hemmelighet", h); }
      return json({ h });
    }
    // App-lenkene fra Valhalla (ikke hemmelige)
    if (sti === "/app-lenker") return json({ verdi: (await st.get("app:lenker")) || null });
    if (sti === "/app-lenker-sett") { await st.put("app:lenker", b.verdi); return json({ ok: true }); }
    if (sti === "/app-lenker-slett") { await st.delete("app:lenker"); return json({ ok: true }); }
    if (sti === "/vedlikehold") return json((await st.get("vedlikehold")) || { aktiv: false });
    if (sti === "/vedlikehold-sett") {
      const v = { aktiv: !!b.aktiv, melding: String(b.melding || "").slice(0, 300), til: Number(b.til) || 0, fra: naa, av: String(b.av || "") };
      await st.put("vedlikehold", v);
      return json(v);
    }
    if (sti === "/oppdag-sett" || sti === "/oppdag-hent") {
      // enheter uten hjem per internettlinje, i 15 minutter (se /enhet/oppdag)
      const k = "o:" + String(b.linje || "").slice(0, 64), na = Date.now();
      const liste = ((await st.get(k)) || []).filter((e) => na - e.t < 15 * 60 * 1000);
      if (sti === "/oppdag-hent") return json({ enheter: liste });
      const ny = [{ ...b.enhet, t: na }, ...liste.filter((e) => e.id !== b.enhet?.id)].slice(0, 10);
      await st.put(k, ny);
      return json({ ok: true });
    }
    if (sti === "/bruker-slett") { await st.delete("k:" + String(b.epost || "").toLowerCase()); return json({ ok: true }); }
    // --- passkeys: credential-id → konto (innlogging uten e-post), og engangsutfordringer for den innloggingen
    if (sti === "/pk-sett") {   // overskriver aldri en id som hører til en annen konto
      if (!b.id || !b.epost) return json({ ok: false });
      const k = "pk:" + String(b.id).slice(0, 400), e = String(b.epost).toLowerCase(), fra = await st.get(k);
      if (fra && fra !== e) return json({ ok: false, opptatt: true });
      await st.put(k, e);
      return json({ ok: true });
    }
    if (sti === "/pk-hent") return json({ epost: (await st.get("pk:" + String(b.id || "").slice(0, 400))) || null });
    if (sti === "/pk-slett") {
      const k = "pk:" + String(b.id || "").slice(0, 400);
      if ((await st.get(k)) === String(b.epost || "").toLowerCase()) await st.delete(k);
      return json({ ok: true });
    }
    // --- invitasjoner («Inviter person»): «iv:<hash>» → {epost, av, laget, exp}. Bare hashen av lenken lagres.
    if (sti === "/inv-ny") {
      const e = String(b.epost || "").toLowerCase(), av = String(b.av || "").toLowerCase();
      for (const [k, v] of await st.list({ prefix: "iv:", limit: 1000 })) if (v.exp < naa || (v.epost === e && v.av === av && (!v.godkjent || b.godkjent))) await st.delete(k);   // én gyldig per person
      await st.put("iv:" + String(b.hash), { godkjent: !!b.godkjent, epost: e, av, laget: naa, exp: Number(b.exp) || naa + 7 * 86400 });
      return json({ ok: true });
    }
    if (sti === "/inv-se" || sti === "/inv-bruk") {
      const k = "iv:" + String(b.hash || ""), v = await st.get(k);
      if (v && sti === "/inv-bruk") await st.delete(k);
      return json(v && v.exp >= naa && (!kreverGodkjenning(this.env) || v.godkjent) ? { ok: true, epost: v.epost, av: v.av } : { ok: false });
    }
    if (sti === "/inv-liste") {
      const av = String(b.av || "").toLowerCase(), ut = [];
      for (const v of (await st.list({ prefix: "iv:", limit: 1000 })).values()) if (v.av === av && v.exp >= naa) ut.push({ epost: v.epost, laget: v.laget, exp: v.exp });
      return json({ invitasjoner: ut });
    }
    if (sti === "/inv-slett") {
      const e = String(b.epost || "").toLowerCase(), av = String(b.av || "").toLowerCase();
      for (const [k, v] of await st.list({ prefix: "iv:", limit: 1000 })) if (v.epost === e && v.av === av) await st.delete(k);
      return json({ ok: true });
    }
    // --- brukernavn: «bn:<navn>» → e-post (unikt)
    if (sti === "/bn-sett") {
      const navn = String(b.navn || "").toLowerCase(), e = String(b.epost || "").toLowerCase(), fra = navn ? await st.get("bn:" + navn) : null;
      if (navn && fra && fra !== e) return json({ ok: false, opptatt: true });
      const gml = await st.get("bnk:" + e);
      if (gml && gml !== navn) await st.delete("bn:" + gml);
      if (navn) { await st.put("bn:" + navn, e); await st.put("bnk:" + e, navn); } else await st.delete("bnk:" + e);
      return json({ ok: true });
    }
    if (sti === "/bn-hent") return json({ epost: (await st.get("bn:" + String(b.navn || "").toLowerCase())) || null });
    if (sti === "/bn-for") return json({ navn: (await st.get("bnk:" + String(b.epost || "").toLowerCase())) || null });
    if (sti === "/pk-utf-ny") {
      await st.put("pu:" + b.utf, naa + 300);
      for (const [k, exp] of await st.list({ prefix: "pu:", limit: 200 })) if (exp < naa) await st.delete(k);   // rydd opp
      return json({ ok: true });
    }
    if (sti === "/pk-utf-bruk") {   // engangs: finnes og ikke utløpt
      const k = "pu:" + String(b.utf || ""), exp = await st.get(k);
      if (exp) await st.delete(k);
      return json({ ok: !!exp && exp >= naa });
    }
    // --- hendelsesloggen (Valhalla): én nøkkel per hendelse, de nyeste LOGG_MAKS beholdes
    const nr = (n) => "l:" + String(n).padStart(12, "0");
    if (sti === "/logg-skriv") {
      const seq = ((await st.get("logg-seq")) || 0) + 1;
      const h = { t: naa, type: String(b.type || "").slice(0, 40) };
      for (const k of ["epost", "sted", "enhet", "av", "ip", "land", "by"]) if (b[k]) h[k] = String(b[k]).slice(0, 120);
      const lat = rundGrad(b.lat, 90), lon = rundGrad(b.lon, 180);
      if (lat !== undefined && lon !== undefined) { h.lat = lat; h.lon = lon; }
      if (b.tekst) h.tekst = String(b.tekst).slice(0, 300);
      await st.put({ "logg-seq": seq, [nr(seq)]: h });
      // første innlogging fra et land kontoen ikke har brukt de siste 90 dagene: egen hendelse «nytt_land»
      if (INNLOGGING_OK.has(h.type) && h.epost && h.land) {
        const lk = "ll:" + h.epost, grense = naa - NYTT_LAND_DAGER * 86400;
        let kjent = await st.get(lk);
        if (!kjent) {   // første gang etter at dette kom: les landene fra loggen, så eldre kontoer ikke får falske varsler
          kjent = {};
          const side = await st.list({ prefix: "l:", reverse: true, limit: 3000, end: nr(seq) });
          for (const x of side.values()) if (x.epost === h.epost && x.land && INNLOGGING_OK.has(x.type) && x.t >= grense) kjent[x.land] = Math.max(kjent[x.land] || 0, x.t);
        }
        const for_ = Object.keys(kjent).filter((l) => kjent[l] >= grense);
        if (for_.length && !for_.includes(h.land)) {
          const ny = { ...h, type: "nytt_land", tekst: "Første innlogging fra " + h.land + " · tidligere " + for_.sort().join(", ") };
          await st.put({ "logg-seq": seq + 1, [nr(seq + 1)]: ny });
        }
        const ut = { [h.land]: naa };
        for (const l of for_) if (l !== h.land) ut[l] = kjent[l];
        await st.put(lk, ut);
      }
      if (seq % 250 === 0 && seq > LOGG_MAKS) {
        const gamle = [...(await st.list({ prefix: "l:", end: nr(seq - LOGG_MAKS), limit: 2000 })).keys()];
        for (let i = 0; i < gamle.length; i += 128) await st.delete(gamle.slice(i, i + 128));
      }
      return json({ ok: true, seq });
    }
    if (sti === "/logg") {
      const grense = Math.min(Number(b.limit) || 100, 1000), ut = [], uten = new Set(b.uten || []);
      const typer = b.type ? new Set(String(b.type).split(",")) : null, q = String(b.q || "").toLowerCase();
      let end = b.for ? nr(Number(b.for)) : undefined, sett = 0, siste = null;
      while (ut.length < grense && sett < 30000) {
        const side = await st.list({ prefix: "l:", reverse: true, limit: 500, ...(end ? { end } : {}) });
        if (!side.size) { siste = null; break; }
        for (const [k, h] of side) {
          sett++; siste = Number(k.slice(2)); end = k;
          if (b.siden && h.t < b.siden) { sett = 1e9; break; }
          if ((b.til && h.t > b.til) || (b.ip && h.ip !== b.ip)) continue;
          if (uten.has(h.type) || (typer && !typer.has(h.type)) || (b.epost && h.epost !== b.epost && h.av !== b.epost) || (b.sted && h.sted !== b.sted) || (b.enhet && h.enhet !== b.enhet)
            || (b.land && h.land !== b.land) || (typeof b.by === "string" && (h.by || "") !== b.by)) continue;
          if (q && !JSON.stringify(h).toLowerCase().includes(q)) continue;
          ut.push({ seq: siste, ...h });
          if (ut.length >= grense) break;
        }
        if (side.size < 500) { if (ut.length < grense) siste = null; break; }
      }
      return json({ hendelser: ut, neste: ut.length >= grense ? siste : null });
    }
    if (sti === "/statistikk") {   // fra loggen: siste døgn per time, eller 7/30 dager per dag – og forrige periode til sammenligning
      const dager = [7, 30].includes(Number(b.dager)) ? Number(b.dager) : 1;
      const lengde = dager === 1 ? 3600 : 86400, antall = dager === 1 ? 24 : dager, fra = naa - dager * 86400, forrigeFra = fra - dager * 86400;
      const perType = {}, forrigeType = {}, bolker = Array(antall).fill(0), avvik = Array(antall).fill(0);
      const kontoer = new Set(), innlogginger = new Set(), forrigeKontoer = new Set();
      let end, n = 0, forrige = 0, forrigeHel = false;
      ute: while (n < 50000) {
        const side = await st.list({ prefix: "l:", reverse: true, limit: 1000, ...(end ? { end } : {}) });
        for (const [k, h] of side) {
          end = k; n++;
          if (h.t < forrigeFra) { forrigeHel = true; break ute; }
          if (h.t < fra) { forrige++; forrigeType[h.type] = (forrigeType[h.type] || 0) + 1; if (h.epost) forrigeKontoer.add(h.epost); continue; }
          const i = Math.min(antall - 1, Math.floor((naa - h.t) / lengde));
          perType[h.type] = (perType[h.type] || 0) + 1;
          bolker[i]++;
          if (AVVIK.has(h.type)) avvik[i]++;
          if (h.epost) kontoer.add(h.epost);
          if (h.type === "innlogging" && h.epost) innlogginger.add(h.epost);
        }
        if (side.size < 1000) break;
      }
      const sum = bolker.reduce((a, x) => a + x, 0);
      return json({ dager, bolk: dager === 1 ? "time" : "dag", perType, forrigeType, bolker: bolker.reverse(), avvik: avvik.reverse(), hendelser: sum, forrige, forrigeHel,
        aktiveKontoer: kontoer.size, forrigeAktive: forrigeKontoer.size, innloggede: innlogginger.size,
        // eldre navn (døgnvisningen)
        ...(dager === 1 ? { perTime: bolker, aktiveKontoer24t: kontoer.size, innloggede24t: innlogginger.size, hendelser24t: sum } : {}),
        totalt: (await st.get("logg-seq")) || 0 });
    }
    if (sti === "/innlogginger") return json(await innlogginger(st, naa - (Number(b.sek) || 7 * 86400)));
    if (sti === "/bruker-sett") {
      const e = String(b.epost || "").toLowerCase();
      const k = (await st.get("k:" + e)) || { forst: naa, sist: 0, sperret: false, admin: false };
      if ("sperret" in b) k.sperret = !!b.sperret;
      if ("admin" in b) k.admin = !!b.admin;
      if ("support" in b) k.support = !!b.support;
      if ("tofa" in b) k.tofa = !!b.tofa;
      if ("bilde" in b) k.bilde = String(b.bilde || "");
      await st.put("k:" + e, k);
      return json({ epost: e, ...k });
    }
    if (sti === "/steder") {
      for (const x of b.steder || []) {
        if (!x || !x.id) continue;
        const gml = (await st.get("s:" + x.id)) || { opprettet: naa };
        await st.put("s:" + x.id, { ...gml, navn: x.navn ?? gml.navn, eier: x.eier ?? gml.eier, medlemmer: x.medlemmer ?? gml.medlemmer ?? [x.eier] });
        for (const m of x.medlemmer || [x.eier]) if (m && !(await st.get("k:" + m))) await st.put("k:" + m, { forst: naa, sist: 0, sperret: false, admin: false });
      }
      return json({ ok: true });
    }
    if (sti === "/sted-slett") { await st.delete("s:" + b.id); return json({ ok: true }); }
    const kontoer = async () => [...(await st.list({ prefix: "k:" })).entries()].map(([k, v]) => ({ epost: k.slice(2), ...v }));
    const steder = async () => [...(await st.list({ prefix: "s:" })).entries()].map(([k, v]) => ({ id: k.slice(2), ...v }));
    if (sti === "/steder-liste") return json({ steder: await steder() });
    if (sti === "/kontoer") {
      const s = await steder();
      return json((await kontoer()).map((k) => ({ ...k, eierAv: s.filter((x) => x.eier === k.epost).map((x) => ({ id: x.id, navn: x.navn })),
        medlemAv: s.filter((x) => x.eier !== k.epost && (x.medlemmer || []).includes(k.epost)).map((x) => ({ id: x.id, navn: x.navn })) }))
        .sort((a, b) => (b.sist || 0) - (a.sist || 0)));
    }
    if (sti === "/oversikt") {
      const k = await kontoer(), s = await steder(), uke = naa - 7 * 86400;
      return json({ kontoer: k.length, aktive7d: k.filter((x) => (x.sist || 0) > uke).length, nye7d: k.filter((x) => (x.forst || 0) > uke).length,
        sperrede: k.filter((x) => x.sperret).length, admins: k.filter((x) => x.admin).map((x) => x.epost), support: k.filter((x) => x.support && !x.admin).map((x) => x.epost),
        medTotrinn: k.filter((x) => x.tofa).length, steder: s.length,
        delte: s.filter((x) => (x.medlemmer || []).length > 1).length, nyeSteder7d: s.filter((x) => (x.opprettet || 0) > uke).length });
    }
    return feil(404, "finnes ikke");
  }
}

// ---------- «Logg inn med Skjold» (OpenID Connect) ----------
// Skjold-kontoen som innlogging for andre tjenester (Skjold Media, Skjold Musikk, egne apper): authorization code +
// PKCE (S256) med klienthemmelighet, id_token signert med ES256. Innloggingen er den vanlige (Access + Skjold-økt med
// totrinn), og brukeren godkjenner hver app første gang. Klientene lages på /konto (Tilkoblede apper).
// Uten Access: /.well-known/*, /oauth/token, /oauth/userinfo, /oauth/jwks og /oauth/bilde/* (kalles server-til-server).
const OIDC_KODE_SEK = 120;
const OIDC_TOKEN_SEK = 3600;
const OIDC_MAKS_KLIENTER = 20;
// «Godkjenn innlogging» i appene (Skjold Drive, Bilder, Media, Musikk …): appserveren får et refresh_token (roteres ved
// hver bruk) og korte access_tokens som kan svare på «Er det deg?» og koble til servere med kode – uten Access.
const OIDC_GODKJENN = "skjold.godkjenn";
const OIDC_OPPSETT = "skjold.oppsett";
const OIDC_SCOPES = ["openid", "profile", "email", OIDC_GODKJENN, OIDC_OPPSETT];
const OIDC_AT_KORT_SEK = 300;            // access_token med skjold.godkjenn: 5 minutter
const OIDC_RT_SEK = 90 * 86400;          // refresh_token: går ut etter 90 dager uten bruk
const OIDC_RT_NAADE_SEK = 60;            // forrige refresh_token godtas i 60 s (svaret kan ha blitt borte på veien)
const OIDC_RT_MAKS = 20;                 // høyst 20 aktive per konto og app (de eldste forsvinner)
const OIDC_APP_LES_PER_TIME = 2400;      // GET /oauth/app/* per innlogging (appen spør hvert 4.–15. sekund)
const OIDC_APP_SVAR_PER_TIME = 30;       // svar og koder per innlogging
const ALFANUM = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const utsteder = (env, url) => String(env.OIDC_ISSUER || url.origin).replace(/\/+$/, "");
const tekstB64url = (o) => b64url(new TextEncoder().encode(JSON.stringify(o)));
/** HTML fra Workeren: streng CSP med nonce (bare våre egne <script>-blokker får den; brukertekst er alltid escapet). */
function html(body, status = 200, headers = {}, { rammer = [] } = {}) {
  const nonce = b64url(crypto.getRandomValues(new Uint8Array(16)));
  const kropp = String(body).replace(/<script>/g, `<script nonce="${nonce}">`);
  // rammer: opphav sidene får vise i <iframe> (bare utloggingssiden: front-channel-utlogging hos tjenestene)
  const csp = CSP_SIDE(nonce) + (rammer.length ? "; frame-src " + rammer.join(" ") : "");
  return new Response(kropp, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...sikkerhetHoder(csp, PERM_SIDE, "same-origin"), ...headers } });
}
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

let OIDC_N = null;   // { kid, priv: CryptoKey, pub: JWK } – lages én gang og lagres i registeret
async function oidcNoekkel(env) {
  if (OIDC_N) return OIDC_N;
  const r = await (await intern(registerStub(env), "/oidc/noekkel", {})).json();
  const priv = await crypto.subtle.importKey("jwk", r.priv, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  OIDC_N = { kid: r.kid, priv, pub: r.pub };
  return OIDC_N;
}
async function jwtLag(env, claims, typ = "JWT") {
  const k = await oidcNoekkel(env);
  const data = tekstB64url({ alg: "ES256", typ, kid: k.kid }) + "." + tekstB64url(claims);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k.priv, new TextEncoder().encode(data));
  return data + "." + b64url(new Uint8Array(sig));
}
async function jwtSjekk(env, tok, iss, { utlopt = false } = {}) {
  const d = String(tok || "").split(".");
  if (d.length !== 3) return null;
  let h, c;
  try { h = JSON.parse(new TextDecoder().decode(fraB64url(d[0]))); c = JSON.parse(new TextDecoder().decode(fraB64url(d[1]))); } catch { return null; }
  const k = await oidcNoekkel(env);
  // Bare vår egen nøkkel og ES256 (ingen «none», HS256 med den offentlige nøkkelen o.l.); typ i hodet er JWT når den står
  if (h.alg !== "ES256" || h.kid !== k.kid || (h.typ !== undefined && h.typ !== "JWT")) return null;
  const pub = await crypto.subtle.importKey("jwk", k.pub, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, fraB64url(d[2]), new TextEncoder().encode(d[0] + "." + d[1]));
  if (!ok || c.iss !== iss || typeof c.exp !== "number" || (!utlopt && c.exp < Date.now() / 1000) || (typeof c.nbf === "number" && c.nbf > Date.now() / 1000 + 60)) return null;
  return c;
}
/** Stabil id per konto som ikke røper e-postadressen (HMAC med tjenestens nøkkel). */
async function oidcSub(env, epost) {
  return (await oktSign(env, "oidc-sub|" + epost)).replace(/[^A-Za-z0-9]/g, "").slice(0, 32);
}
/** Gyldig redirect-URI: https, eller http til lokale adresser (selvhostede tjenester på hjemmenettet). Ingen fragment. */
function gyldigRedirect(u) {
  let x;
  try { x = new URL(String(u || "")); } catch { return false; }
  if (x.hash || x.username || x.password) return false;
  if (x.protocol === "https:") return true;
  // Apper på mobil (RFC 8252 §7.1): eget skjema, enten Skjold-appens («skjoldbilder:», «skjold-musikk:») eller omvendt
  // domene («no.kristo.skjold.bilder:»). Farlige skjemaer (javascript:, data:, file: …) avvises.
  if (x.protocol !== "http:") return /^(skjold[a-z0-9+.-]*|[a-z][a-z0-9-]*(\.[a-z0-9-]+)+):$/.test(x.protocol);
  const h = x.hostname.replace(/^\[|\]$/g, "");
  return h === "localhost" || h === "::1" || /\.(local|lan|home\.arpa|internal)$/i.test(h) || /^127\./.test(h) || privatIp(h) || !h.includes(".");
}
const oidcFeil = (error, beskrivelse, status = 400) => json({ error, error_description: beskrivelse }, status, { "cache-control": "no-store" });
function tilbake(redirect, verdier) {
  const u = new URL(redirect);
  for (const [k, v] of Object.entries(verdier)) if (v !== undefined && v !== null && v !== "") u.searchParams.set(k, v);
  return new Response(null, { status: 302, headers: { location: u.toString(), "cache-control": "no-store" } });
}
const side = (tittel, innhold) => `<!doctype html><html lang="nb"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(tittel)}</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0b0b0c;color:#f2f2ee;font:15px/1.5 Sora,system-ui,sans-serif;padding:20px;box-sizing:border-box}
.k{max-width:420px;width:100%;background:#141415;border:1px solid #242426;border-radius:22px;padding:28px;display:flex;flex-direction:column;gap:14px}
.l{display:flex;gap:3px;align-items:flex-start;height:26px}.l i{width:4px;border-radius:2px;background:#f2f2ee}.l i:nth-child(3){background:#f0c46a}
h1{margin:0;font-size:21px}p{margin:0;color:#a9a9a3}.m{font:11px/1.4 "IBM Plex Mono",monospace;letter-spacing:.14em;color:#f0c46a}
ul{margin:0;padding-left:18px;color:#c9c9c4}button,a.b{height:46px;border-radius:23px;font:600 15px Sora,system-ui;cursor:pointer;border:1px solid #2e2e30;background:#1b1b1c;color:#f2f2ee;padding:0 20px;display:inline-flex;align-items:center;justify-content:center;text-decoration:none}
button.g{background:#f0c46a;border:none;color:#0b0b0c}button:active,a.b:active{transform:scale(.98)}.r{display:flex;gap:10px}.r>*{flex:1}small{color:#8b8b86}
.r.kol{flex-direction:column;gap:12px}.r.kol>*{flex:none}.r.kol button{height:52px;border-radius:16px;font-size:16px}
input.kode{height:60px;border-radius:16px;border:1px solid #2e2e30;background:#0f0f10;color:#f2f2ee;font:600 24px "IBM Plex Mono",monospace;letter-spacing:.2em;text-align:center;text-transform:uppercase;outline:none;padding:0 12px;box-sizing:border-box;width:100%}
input.kode::placeholder{color:#4a4a47}input.kode:focus{border-color:#d9a441;box-shadow:0 0 0 4px rgba(240,196,106,.14)}
.feil{display:flex;gap:10px;align-items:flex-start;padding:12px 14px;border-radius:14px;background:#24120f;border:1px solid #5a2a22;color:#ffb3a7;font-size:13.5px}</style>
<div class="k"><span class="l"><i style="height:14px"></i><i style="height:20px"></i><i style="height:26px"></i><i style="height:20px"></i><i style="height:14px"></i></span>${innhold}</div></html>`;
const feilside = (tekst, status = 400) => html(side("Logg inn med Skjold", `<span class="m">LOGG INN MED SKJOLD</span><h1>Det gikk ikke</h1><p>${esc(tekst)}</p>`), status);

async function oidc(req, env, url, ctx) {
  const p = url.pathname, iss = utsteder(env, url), reg = registerStub(env);
  const cors = { "access-control-allow-origin": "*", "cache-control": "public, max-age=300" };
  if (p === "/.well-known/openid-configuration") {
    return json({
      issuer: iss, authorization_endpoint: iss + "/oauth/authorize", token_endpoint: iss + "/oauth/token",
      userinfo_endpoint: iss + "/oauth/userinfo", jwks_uri: iss + "/.well-known/jwks.json",
      revocation_endpoint: iss + "/oauth/revoke", end_session_endpoint: iss + "/oauth/logout",
      frontchannel_logout_supported: true, frontchannel_logout_session_supported: true,
      backchannel_logout_supported: true, backchannel_logout_session_supported: true, prompt_values_supported: ["none", "consent"],
      response_types_supported: ["code"], response_modes_supported: ["query"], grant_types_supported: ["authorization_code", "refresh_token"],
      subject_types_supported: ["public"], id_token_signing_alg_values_supported: ["ES256"],
      scopes_supported: OIDC_SCOPES, code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post"],
      claims_supported: ["sub", "iss", "aud", "exp", "iat", "auth_time", "nonce", "sid", "email", "email_verified", "name", "picture", ...SKJOLD_CLAIMS],
      ui_locales_supported: ["nb", "en"],
    }, 200, cors);
  }
  if (p === "/.well-known/jwks.json" || p === "/oauth/jwks") {
    const k = await oidcNoekkel(env);
    return json({ keys: [k.pub] }, 200, cors);
  }
  if (p.startsWith("/oauth/bilde/")) {
    const sub = decodeURIComponent(p.slice(13));
    const { epost } = await (await intern(reg, "/oidc/sub-hent", { sub })).json();
    if (!epost) return feil(404, "finnes ikke");
    const info = await (await intern(kontoStub(env, epost), "/konto/info", { epost })).json();
    const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(info.bilde || "");
    if (!m) return feil(404, "ingen bilde");
    return new Response(fraB64(m[2]), { headers: { "content-type": m[1], "cache-control": "public, max-age=3600", "access-control-allow-origin": "*" } });
  }
  // Vern mot gjetting: feil klienthemmelighet, kode, refresh_token eller access_token telles per IP
  const oauthLaast = (t) => json({ error: "slow_down", error_description: t }, 429, { "cache-control": "no-store" });
  if (p === "/oauth/token") return bakVern(env, req, "oauth/token", () => oidcToken(req, env, iss), { lag: oauthLaast, erFeil: (s) => s === 400 || s === 401 });
  if (p === "/oauth/revoke") return bakVern(env, req, "oauth/revoke", () => oidcRevoke(req, env), { lag: oauthLaast });
  if (p.startsWith("/oauth/app/")) return bakVern(env, req, "oauth/app", () => oidcApp(req, env, url, iss), { lag: oauthLaast, erFeil: (s) => s === 401 || s === 404 });
  if (p === "/oauth/userinfo") {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization", "access-control-allow-methods": "GET, POST" } });
    const m = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") || "");
    const c = m ? await jwtSjekk(env, m[1].trim(), iss) : null;
    if (!c || c.typ !== "at" || c.aud !== iss) return new Response(JSON.stringify({ error: "invalid_token" }), { status: 401, headers: { "content-type": "application/json", "www-authenticate": 'Bearer error="invalid_token"' } });
    const { epost } = await (await intern(reg, "/oidc/sub-hent", { sub: c.sub })).json();
    if (!epost || (await kontoRolle(env, epost)).sperret) return oidcFeil("invalid_token", "kontoen finnes ikke eller er sperret", 401);
    const klient = c.client_id ? (await (await intern(reg, "/oidc/klient-hent", { id: c.client_id })).json()).klient : null;
    return json(await oidcClaims(env, epost, c.sub, iss, String(c.scope || "").split(" "), klient), 200, { "cache-control": "no-store", "access-control-allow-origin": "*" });
  }
  if (p === "/oauth/authorize") return oidcAuthorize(req, env, url, iss, ctx);
  if (p === "/oauth/logout") return bakVern(env, req, "oauth/logout", () => oidcLogout(req, env, url, iss), { erFeil: (s) => s === 403 });
  return feil(404, "finnes ikke");
}

/**
 * Hvem står bak appen (OIDC-klienten), sett fra kontoen som logger inn? Avgjør om skjold.godkjenn kan gis.
 *   "egen"   – kontoen registrerte appen selv (Tilkoblede apper)
 *   "skjold" – tjenesteeieren (OWNER_EMAILS) registrerte den: Skjold Lab sine egne apper
 *   "medlem" – innloggingsappen til en koblet server kontoen eier eller er medlem av
 *   "fremmed" – alt annet (en app eller server en annen bruker har laget)
 * Ren funksjon, så registeret kan bruke samme regel (app-sjekk).
 */
export function klientTillit(k, srv, epost, eiere) {
  if (!k) return "fremmed";
  const e = String(epost || "").toLowerCase();
  if (String(k.eier || "").toLowerCase() === e) return "egen";
  if ((eiere || []).includes(String(k.eier || "").toLowerCase())) return "skjold";
  if (k.server && srv && srv.id === k.server && srv.client_id === k.id && medlemmer(srv).some((x) => x.epost === e)) return "medlem";
  return "fremmed";
}
async function oidcKlientTillit(env, reg, k, epost) {
  const srv = k && k.server ? (await (await intern(reg, "/cloud/server-hent", { id: k.server })).json()).server : null;
  return klientTillit(k, srv, epost, eierListe(env));
}

async function oidcClaims(env, epost, sub, iss, scopes, klient) {
  const c = { sub };
  // Familiekonto og tilgang (skjold_rolle, barn, skjold_tilgang, skjold_tjenester): bare i id_token og userinfo
  if (klient !== undefined) Object.assign(c, await skjoldClaims(env, epost, klient));
  if (scopes.includes("email")) { c.email = epost; c.email_verified = true; }
  if (scopes.includes("profile")) {
    const info = await (await intern(kontoStub(env, epost), "/konto/info", { epost })).json();
    c.name = info.navn || epost.split("@")[0];
    if (info.bilde) c.picture = iss + "/oauth/bilde/" + encodeURIComponent(sub) + "?v=" + (await sha256hex(info.bilde)).slice(0, 12);
  }
  return c;
}

async function oidcAuthorize(req, env, url, iss, ctx) {
  const reg = registerStub(env);
  const q = req.method === "POST" ? new URLSearchParams(await req.text()) : url.searchParams;
  const klientId = q.get("client_id") || "", redirect = q.get("redirect_uri") || "";
  const k = (await (await intern(reg, "/oidc/klient-hent", { id: klientId })).json()).klient;
  if (!k) return feilside("Ukjent app (client_id). Appen må registreres under Tilkoblede apper på Skjold-kontoen.");
  if (!k.redirects.includes(redirect)) return feilside("Adressen appen vil sende deg tilbake til (redirect_uri), er ikke registrert for «" + k.navn + "».");
  // Universell passkey: appen ber om den med login_hint=passkey (eller prompt=passkey). Da starter passkeyen med en gang.
  const passkeyHint = q.get("login_hint") === "passkey" || String(q.get("prompt") || "").split(" ").includes("passkey");
  // Et eksplisitt passordbytte skal også åpnes ved aktiv SSO. Bruk hintet bare én gang.
  const reset = q.get("login_hint") === "reset";
  const herfra = "/oauth/authorize?" + new URLSearchParams([...q.entries()].filter(([n]) => !(reset && n === "login_hint") && !["svar", "csrf"].includes(n))).toString();
  const epost = await bruker(req, env);
  // Stille innlogging (prompt=none, OIDC Core 3.1.2.1): aldri en side. Uten økt i Cloud svarer vi login_required, så
  // tjenesten viser sin vanlige «Logg inn med Skjold»-knapp. Med økt går det rett gjennom (én innlogging for alt).
  const stille = String(q.get("prompt") || "").split(" ").includes("none");
  if (!epost || (reset && req.method === "GET" && !stille)) {
    if (stille) return tilbake(redirect, { error: "login_required", state: q.get("state") || "", iss });
    if (req.method === "POST") return feilside("Logg inn på Skjold først, og prøv igjen.", 401);
    return html(innSide({ soknad: kreverGodkjenning(env), tittel: "Logg inn med Skjold", merke: "LOGG INN MED SKJOLD", tjeneste: k.navn, start: innValg(q), neste: herfra, auto: passkeyHint, epostLenke: "/epost-inn?neste=" + encodeURIComponent(herfra),
      tekst: `Du fortsetter til «${esc(k.navn)}» etterpå.` }), 401);
  }
  const rolle = await kontoRolle(env, epost);
  if (rolle.sperret) return stille ? tilbake(redirect, { error: "access_denied", state: q.get("state") || "", iss }) : feilside("Skjold-kontoen er sperret. Kontakt Skjold Lab.", 403);
  const state = q.get("state") || "";
  if (q.get("response_type") !== "code") return tilbake(redirect, { error: "unsupported_response_type", state });
  let scopes = [...new Set(String(q.get("scope") || "").split(/\s+/).filter((s) => OIDC_SCOPES.includes(s)))];
  if (!scopes.includes("openid")) return tilbake(redirect, { error: "invalid_scope", error_description: "openid mangler", state });
  const challenge = q.get("code_challenge") || "";
  if (q.get("code_challenge_method") !== "S256" || !/^[A-Za-z0-9_-]{43,128}$/.test(challenge)) return tilbake(redirect, { error: "invalid_request", error_description: "PKCE (S256) kreves", state });
  const okt = await hentOkt(req, env, epost, rolle, ctx);
  const medOkt = (r) => { if (okt.cookie) r.headers.append("set-cookie", okt.cookie); return r; };
  if (!okt.bekreftet) {
    if (stille) return medOkt(tilbake(redirect, { error: "interaction_required", state, iss }));
    // Universell passkey her og nå, eller de andre måtene (kode, godkjenning fra en annen enhet) på kontosiden
    return medOkt(html(innSide({ soknad: kreverGodkjenning(env), tittel: "Bekreft at det er deg", merke: "LOGG INN MED SKJOLD", tjeneste: k.navn, neste: herfra, auto: passkeyHint, epostLenke: "",
      tekst: `Kontoen din har totrinnsbekreftelse. Bekreft innloggingen først, så fortsetter du til «${esc(k.navn)}». <a style="color:#f0c46a" href="/konto/?neste=${esc(encodeURIComponent(herfra))}">Andre måter</a>` })));
  }
  // Krev eksplisitt godkjenning når tjenesten ber om det. En ordinær økt
  // uten totrinn er ikke tilstrekkelig selv om kontoen kan åpne oversikten.
  const sterk = q.get("acr_values") === "urn:skjold:bekreftet";
  if (sterk) {
    const bevis = await (await intern(kontoStub(env, epost), "/okt/sjekk", {sid: okt.sid})).json();
    if (!bevis.sterk) {
      if (stille) return medOkt(tilbake(redirect, {error:"interaction_required", state, iss}));
      return medOkt(html(innSide({soknad: false, tittel: "Bekreft at det er deg", tjeneste: k.navn,
        neste: herfra, start: innValg(q), tekst: "Bruk passkey eller godkjenn med QR-kode fra en bekreftet enhet."}), 200));
    }
  }
  // skjold.godkjenn («Er det deg?» og koble servere) er nesten like mye som kontoen selv. Bare apper kontoen registrerte,
  // Skjold Lab sine egne, og innloggingen til servere kontoen eier eller er medlem av, kan få det. Andre apper logger inn
  // som vanlig, men uten scopet (ingen refresh_token, /oauth/app svarer insufficient_scope).
  const tillit = await oidcKlientTillit(env, reg, k, epost);
  if (tillit === "fremmed" && scopes.includes(OIDC_GODKJENN)) scopes = scopes.filter((s) => s !== OIDC_GODKJENN);
  // Enhetsoppsett gis bare med eget samtykke til medlemmets Musikk-server.
  if (scopes.includes(OIDC_OPPSETT)) {
    const srv = k.server && (await (await intern(reg, "/cloud/server-hent", { id: k.server })).json()).server;
    if (!srv || srv.client_id !== klientId || !SKY_ENHET_KINDS.includes(srv.kind) ||
        !medlemmer(srv).some(x => x.epost === epost) || (await familieMedlem(env, epost)).barn) {
      scopes = scopes.filter(x => x !== OIDC_OPPSETT);
    }
  }
  const nonce = q.get("nonce") || "", csrf = await oktSign(env, "oidc|" + epost + "|" + klientId + "|" + okt.sid);
  const prompt = String(q.get("prompt") || "");
  // Samtykket må dekke alle scopes appen ber om (f.eks. skjold.godkjenn kommer i tillegg til et eldre samtykke).
  const samtykke = await (await intern(reg, "/oidc/samtykke", { epost, klient: klientId })).json();
  if (stille && !samtykke.scopes?.includes(OIDC_OPPSETT)) scopes = scopes.filter(s => s !== OIDC_OPPSETT);
  let dekket = samtykke.ja && scopes.every((s) => (samtykke.scopes || []).includes(s));
  // Én innlogging for alt: en tjeneste (koblet server) du eier eller er medlem av, har du allerede gitt tilgang i Skjold
  // Cloud. Da trengs ikke samtykkesiden for navn, bilde og e-post. skjold.godkjenn krever fortsatt samtykke.
  if (!dekket && k.server && scopes.every((s) => SSO_SCOPES.includes(s)) && !(samtykke.avslatt)) {
    const srv = (await (await intern(reg, "/cloud/server-hent", { id: k.server })).json()).server;
    if (srv && srv.client_id === klientId && medlemmer(srv).some((x) => x.epost === epost)) {
      await intern(reg, "/oidc/samtykke-sett", { epost, klient: klientId, ja: true, scopes: [...new Set([...(samtykke.ja ? samtykke.scopes || [] : []), ...scopes])], auto: true });
      await logg(env, "oidc_samtykke_auto", epost, { tekst: k.navn });
      dekket = true;
    }
  }
  // Familie: en barneprofil kommer bare inn i tjenestene den har fått
  const sperre = await barnSperre(env, reg, epost, k);
  if (sperre) return medOkt(tilbake(redirect, { error: "access_denied", error_description: sperre, state, iss }));
  if (prompt.split(" ").includes("none") && !dekket) return tilbake(redirect, { error: "consent_required", state });
  if (req.method === "POST") {
    const opphav = skjemaOpphav(req);
    if ((opphav ? opphav !== url.origin : /^(cross-site|same-site)$/i.test(req.headers.get("sec-fetch-site") || "")) || !likTid(q.get("csrf") || "", csrf)) return feilside("Skjemaet var utløpt. Gå tilbake til appen og prøv igjen.", 403);
    const kunInnlogging = q.get("svar") === "uten-oppsett" && scopes.includes(OIDC_OPPSETT);
    if (kunInnlogging) scopes = scopes.filter(x => x !== OIDC_OPPSETT);
    if (!kunInnlogging && q.get("svar") !== "ja") { await logg(env, "oidc_avvist", epost, { tekst: k.navn }); return tilbake(redirect, { error: "access_denied", state }); }
    await intern(reg, "/oidc/samtykke-sett", { epost, klient: klientId, ja: true, scopes: [...new Set([...(samtykke.ja ? samtykke.scopes || [] : []), ...scopes])] });
  } else {
    if (!dekket || prompt.split(" ").includes("consent")) {
      const skjult = [...q.entries()].filter(([n]) => !["svar", "csrf"].includes(n)).map(([n, v]) => `<input type="hidden" name="${esc(n)}" value="${esc(v)}">`).join("");
      const vert = new URL(redirect).host;
      const info = await (await intern(kontoStub(env, epost), "/konto/info", { epost })).json();
      return medOkt(html(side("Logg inn med Skjold", `<span class="m">LOGG INN MED SKJOLD</span><h1>«${esc(k.navn)}» vil logge deg inn</h1>
<p>Som <b style="color:#f2f2ee">${esc(info.navn || epost)}</b> (${esc(epost)}). Appen får:</p><ul>${scopes.includes("profile") ? "<li>navnet og profilbildet ditt</li>" : ""}${scopes.includes("email") ? "<li>e-postadressen din</li>" : ""}<li>en fast id for kontoen din</li>${scopes.includes(OIDC_GODKJENN) ? "<li>å godkjenne innlogginger på dine andre enheter («Er det deg?») og koble til servere med kode</li>" : ""}</ul>
${tillit === "fremmed" ? `<div class="feil" role="note">ⓘ <span>Appen er laget av en annen Skjold-bruker, ikke av Skjold Lab. Fortsett bare hvis du kjenner ${esc(vert)}.</span></div>` : ""}
<small>Du sendes tilbake til ${esc(vert)}. ${scopes.includes(OIDC_OPPSETT) ? "Musikk kan vise navnene på hjemmene dine og koble nye Skjold-enheter til kontoen din under oppsett." : "Appen får ikke tilgang til hjemmene eller enhetene dine."}</small>
<form method="post" action="/oauth/authorize" class="r">${skjult}<input type="hidden" name="csrf" value="${esc(csrf)}"><button name="svar" value="nei">Avbryt</button>${scopes.includes(OIDC_OPPSETT) ? '<button name="svar" value="uten-oppsett">Bare logg inn</button>' : ''}<button class="g" name="svar" value="ja">Fortsett</button></form>`)));
    }
  }
  const kode = tilfeldig(43, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789");
  const naa = Math.floor(Date.now() / 1000);
  // sid i id_token (per app og Skjold-økt) og en oppføring per innlogging, så utlogging kan nå appene (front- og back-channel)
  const rpsid = await rpSid(env, okt.sid, klientId);
  await intern(reg, "/oidc/kode-ny", { kode, data: { klient: klientId, epost, redirect, challenge, nonce, scopes, sterk, sid: okt.sid, rpsid, auth_time: naa, exp: naa + OIDC_KODE_SEK } });
  await intern(reg, "/oidc/innlogging-ny", { epost, okt: okt.sid, klient: klientId, sid: rpsid });
  await logg(env, "oidc_innlogging", epost, { ...kilde(req), tekst: k.navn });
  if (q.get("finn_drive") === "1" && FINN_APPER.has(redirect) && k.server) {
    const { server } = await (await intern(reg, "/cloud/server-hent", { id: k.server })).json();
    if (server?.kind !== FINN_APPER.get(redirect) || server.client_id !== klientId || !offentligAdresse(server))
      return medOkt(tilbake(redirect, { error: "invalid_request", state, iss }));
    return medOkt(tilbake(redirect, { code: kode, state, iss, server: offentligAdresse(server), client_id: klientId }));
  }
  return medOkt(tilbake(redirect, { code: kode, state, iss }));
}

/** Klientautentisering mot /oauth/token og /oauth/revoke: client_secret_basic eller client_secret_post. */
async function oidcKlient(req, reg) {
  const type = req.headers.get("content-type") || "";
  const q = type.includes("json") ? new URLSearchParams(Object.entries(await lesJson(req)).map(([k, v]) => [k, String(v)])) : new URLSearchParams(await req.text());
  let id = q.get("client_id") || "", hemmelighet = q.get("client_secret") || "";
  const basic = /^Basic\s+(.+)$/i.exec(req.headers.get("authorization") || "");
  if (basic) {
    try {
      const [a, ...b] = atob(basic[1].trim()).split(":");
      id = decodeURIComponent(a.replace(/\+/g, " ")); hemmelighet = decodeURIComponent(b.join(":").replace(/\+/g, " "));
    } catch { return { feil: oidcFeil("invalid_client", "ugyldig Authorization-header", 401) }; }
  }
  const k = (await (await intern(reg, "/oidc/klient-hent", { id })).json()).klient;
  if (!k || !hemmelighet || !likTid(await sha256hex(hemmelighet), k.hemmelighet)) return { feil: oidcFeil("invalid_client", "ukjent app eller feil hemmelighet", 401) };
  return { q, id, k };
}

async function oidcToken(req, env, iss) {
  if (req.method !== "POST") return oidcFeil("invalid_request", "bruk POST", 405);
  const reg = registerStub(env);
  const { q, id, k, feil: kf } = await oidcKlient(req, reg);
  if (kf) return kf;
  const grant = q.get("grant_type");
  if (grant === "refresh_token") return oidcRefresh(env, iss, reg, k, q);
  if (grant !== "authorization_code") return oidcFeil("unsupported_grant_type", "bare authorization_code og refresh_token");
  const d = (await (await intern(reg, "/oidc/kode-bruk", { kode: q.get("code") || "" })).json()).data;
  const naa = Math.floor(Date.now() / 1000);
  if (!d || d.klient !== id || d.exp < naa) return oidcFeil("invalid_grant", "koden er ugyldig, brukt eller utløpt");
  if ((q.get("redirect_uri") || "") !== d.redirect) return oidcFeil("invalid_grant", "redirect_uri stemmer ikke");
  const verifier = q.get("code_verifier") || "";
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) || b64url(await sha256(new TextEncoder().encode(verifier))) !== d.challenge) return oidcFeil("invalid_grant", "PKCE-sjekken feilet");
  if ((await kontoRolle(env, d.epost)).sperret) return oidcFeil("invalid_grant", "kontoen er sperret");
  const sub = await oidcSub(env, d.epost);
  await intern(reg, "/oidc/sub-sett", { sub, epost: d.epost });
  if (d.scopes.includes(OIDC_OPPSETT) && d.sid && d.rpsid) {
    await intern(reg, "/oidc/oppsett", { epost: d.epost, okt: d.sid, klient: id, sid: d.rpsid });
  }
  const claims = await oidcClaims(env, d.epost, sub, iss, d.scopes, k);
  const id_token = await jwtLag(env, { iss, aud: id, iat: naa, exp: naa + OIDC_TOKEN_SEK, auth_time: d.auth_time, ...(d.sterk ? {acr:"urn:skjold:bekreftet"} : {}), ...(d.nonce ? { nonce: d.nonce } : {}), ...(d.rpsid ? { sid: d.rpsid } : {}), ...claims });
  // skjold.godkjenn: en ny «familie» av refresh_tokens for denne innloggingen (fid), knyttet til Skjold-økten den kom fra
  let fid = "", refresh_token = "";
  if (d.scopes.includes(OIDC_GODKJENN)) {
    refresh_token = "skr_" + tilfeldig(48, ALFANUM);
    fid = (await (await intern(reg, "/oidc/rt-ny", { hash: await sha256hex(refresh_token), fam: { epost: d.epost, klient: id, scopes: d.scopes, sid: d.sid || "" }, maks: OIDC_RT_MAKS })).json()).fid;
  }
  const sek = fid ? OIDC_AT_KORT_SEK : OIDC_TOKEN_SEK;
  const access_token = await jwtLag(env, { iss, sub, aud: iss, client_id: id, scope: d.scopes.join(" "), iat: naa, exp: naa + sek, typ: "at", jti: tilfeldig(16, "abcdefghijklmnopqrstuvwxyz0123456789"), ...(fid ? { fid } : {}) });
  return json({ access_token, id_token, token_type: "Bearer", expires_in: sek, scope: d.scopes.join(" "), ...(refresh_token ? { refresh_token } : {}) }, 200, { "cache-control": "no-store", pragma: "no-cache" });
}

/** grant_type=refresh_token: rotasjon. Et gammelt token som brukes igjen (etter nådetiden) trekker tilbake hele familien. */
async function oidcRefresh(env, iss, reg, k, q) {
  const rt = q.get("refresh_token") || "";
  if (!/^skr_[A-Za-z0-9]{40,80}$/.test(rt)) return oidcFeil("invalid_grant", "ugyldig refresh_token");
  const nytt = "skr_" + tilfeldig(48, ALFANUM);
  const r = await (await intern(reg, "/oidc/rt-bruk", { hash: await sha256hex(rt), nyHash: await sha256hex(nytt), klient: k.id, naade: OIDC_RT_NAADE_SEK, levetid: OIDC_RT_SEK })).json();
  if (r.gjenbrukt) await logg(env, "oidc_token_gjenbrukt", r.gjenbrukt, { tekst: k.navn + " – innloggingen er trukket tilbake" });
  const fam = r.fam;
  if (!fam) return oidcFeil("invalid_grant", "refresh_token er ugyldig, utløpt eller trukket tilbake");
  const samtykke = await (await intern(reg, "/oidc/samtykke", { epost: fam.epost, klient: k.id })).json();
  if (!samtykke.ja || !fam.scopes.every((s) => (samtykke.scopes || []).includes(s)) || (await kontoRolle(env, fam.epost)).sperret) {
    await intern(reg, "/oidc/rt-slett", { fid: fam.fid });
    return oidcFeil("invalid_grant", "tilgangen er fjernet");
  }
  const naa = Math.floor(Date.now() / 1000), sub = await oidcSub(env, fam.epost);
  const access_token = await jwtLag(env, { iss, sub, aud: iss, client_id: k.id, scope: fam.scopes.join(" "), iat: naa, exp: naa + OIDC_AT_KORT_SEK, typ: "at", jti: tilfeldig(16, "abcdefghijklmnopqrstuvwxyz0123456789"), fid: fam.fid });
  return json({ access_token, token_type: "Bearer", expires_in: OIDC_AT_KORT_SEK, scope: fam.scopes.join(" "), refresh_token: nytt }, 200, { "cache-control": "no-store", pragma: "no-cache" });
}

/** RFC 7009: appserveren trekker tilbake refresh_token når brukeren logger ut. Svarer alltid 200 for gyldig klient. */
async function oidcRevoke(req, env) {
  if (req.method !== "POST") return oidcFeil("invalid_request", "bruk POST", 405);
  const reg = registerStub(env);
  const { q, id, feil: kf } = await oidcKlient(req, reg);
  if (kf) return kf;
  const rt = q.get("token") || "";
  if (/^skr_[A-Za-z0-9]{40,80}$/.test(rt)) await intern(reg, "/oidc/rt-trekk", { hash: await sha256hex(rt), klient: id });
  return json({}, 200, { "cache-control": "no-store" });
}

/**
 * Appene (via appserveren, med access_token som har skjold.godkjenn):
 *   GET  /oauth/app/godkjenn          ventende innlogginger (uten den som laget denne innloggingen)
 *   POST /oauth/app/godkjenn/<rid>    {svar: tall | "avvis"}
 *   GET  /oauth/app/koble?kode=…      hva koden fra en server gjelder
 *   POST /oauth/app/koble             {kode, svar: "ja" | "nei", fjern?: bool}
 * Gjelder bare så lenge innloggingen (fid) finnes og appen har samtykket – «Fjern tilgang» stopper den med en gang.
 */
async function oidcApp(req, env, url, iss) {
  const reg = registerStub(env), p = url.pathname, m = req.method;
  const svar = (data, status = 200) => json(data, status, { "cache-control": "no-store" });
  const ugyldig = (beskrivelse) => new Response(JSON.stringify({ error: "invalid_token", error_description: beskrivelse }), { status: 401, headers: { "content-type": "application/json", "cache-control": "no-store", "www-authenticate": 'Bearer error="invalid_token"' } });
  const b = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") || "");
  const c = b ? await jwtSjekk(env, b[1].trim(), iss) : null;
  if (!c || c.typ !== "at" || c.aud !== iss) return ugyldig("mangler eller ugyldig access_token");
  if (!String(c.scope || "").split(" ").includes(OIDC_GODKJENN)) return new Response(JSON.stringify({ error: "insufficient_scope", error_description: "krever " + OIDC_GODKJENN }), { status: 403, headers: { "content-type": "application/json", "www-authenticate": `Bearer error="insufficient_scope", scope="${OIDC_GODKJENN}"` } });
  if (!c.fid) return ugyldig("access_token mangler innlogging (fid)");
  const skriv = m === "POST";
  const s = await (await intern(reg, "/oidc/app-sjekk", { fid: c.fid, klient: c.client_id, nokkel: (skriv ? "as|" : "al|") + c.fid, maks: skriv ? OIDC_APP_SVAR_PER_TIME : OIDC_APP_LES_PER_TIME, eiere: eierListe(env) })).json();
  if (s.grense) return svar({ error: "slow_down", error_description: "for mange forespørsler – vent litt" }, 429);
  if (!s.ok) return ugyldig("innloggingen er trukket tilbake");
  const epost = s.fam.epost, rolle = await kontoRolle(env, epost);
  if (rolle.sperret) return ugyldig("kontoen er sperret");
  const k = kontoStub(env, epost);
  const av = s.fam.sid || "app:" + c.fid;   // økten appen logget inn fra kan ikke godkjenne seg selv
  if (p === "/oauth/app/godkjenn" && m === "GET") return svar({ ventende: await (await intern(k, "/konto/godkjenn/ventende", { sid: av })).json() });
  // Samme bekreftede mobiløkt, kodekontroll og engangsbruk som på nettsiden.
  if (p === "/oauth/app/qr" && skriv) {
    const b = await lesJson(req);
    if (!qrId(b.id)) return qrUtlopt();
    const mobil = await (await intern(k, "/okt/sjekk", { sid: s.fam.sid })).json();
    if (!mobil.finnes || !mobil.bekreftet) return feil(403, "Bekreft innloggingen på telefonen først.");
    const obj = qrObjekt(env, b.id);
    if (b.handling === "info") return intern(obj, "/qr/app-info", {});
    const avvis = b.handling === "avvis";
    if (!avvis && (b.handling !== "godkjenn" || typeof b.kode !== "string" || !/^\d{6}$/.test(b.kode)))
      return feil(400, "Skriv inn seks sifre.");
    return intern(obj, "/qr/svar", { epost, sid: s.fam.sid, avvis, tall: await oktSign(env, "qr|" + b.id + "|" + b.kode) });
  }
  if (p === "/oauth/app/musikk-push" && skriv) {
    const push = await lesJson(req);
    if (!gyldigPush(push)) return svar({ error: "invalid_request" }, 400);
    await intern(k, "/konto/musikk-push", { token: push.token, type: push.type, fid: c.fid, klient: c.client_id, sid: av });
    return svar({ aktiv: sattOpp(env, push.type) });
  }
  const mg = /^\/oauth\/app\/godkjenn\/([a-z0-9]{6,40})$/.exec(p);
  if (mg && skriv) {
    const bb = await lesJson(req);
    if (bb.svar !== "avvis" && bb.svar !== "ja" && !Number.isInteger(Number(bb.svar))) return svar({ error: "invalid_request", error_description: "svar må være et tall eller «avvis»" }, 400);
    const r = await intern(k, "/konto/godkjenn/svar", { rid: mg[1], svar: bb.svar, husk: bb.husk === true, av });
    const j = await r.json();
    if (!r.ok) return svar({ error: "not_found", error_description: j.feil || "forespørselen er utløpt" }, r.status);
    if (j.sid) OKT_CACHE.delete(epost + "|" + j.sid);
    await logg(env, "godkjenning", epost, { tekst: j.status + " i " + (s.klientNavn || "en app") });
    return svar({ status: j.status });
  }
  if (p === "/oauth/app/koble") {
    const bb = skriv ? await lesJson(req) : {};
    const kode = String((skriv ? bb.kode : url.searchParams.get("kode")) || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^(.{4})(.{4})$/, "$1-$2");
    if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(kode)) return svar({ error: "invalid_request", error_description: "Koden har åtte tegn, for eksempel ABCD-EFGH." }, 400);
    const ko = await (await intern(reg, "/cloud/kobling-kode", { kode })).json();
    if (!ko.data || ko.data.exp < Math.floor(Date.now() / 1000)) return svar({ error: "not_found", error_description: "Koden er ukjent eller utløpt. Be serveren om en ny kode." }, 404);
    if (ko.data.status !== "venter") return svar({ error: "used", error_description: "Denne koden er allerede brukt." }, 409);
    const d = ko.data, liste = koblingServere(d), navn = koblingNavn(d);
    const omEn = (x) => ({ navn: x.name, type: servertype(x.kind)?.navn || x.kind, versjon: x.version || "", adresser: [x.urls.remote, ...x.urls.local].filter(Boolean),
      innlogging: x.redirect_uris.length > 0, fjerntilgang: tilbyTunnel(env, rolle, x) });
    if (!skriv) return svar({ kode, ...omEn(liste[0]), navn, fra: [d.by, d.land].filter(Boolean).join(", "), fjerntilgang: liste.some((x) => tilbyTunnel(env, rolle, x)), servere: liste.map(omEn) });
    const ja = bb.svar === "ja";
    const r = await kobleBeslutt(env, req, reg, iss, epost, ko.device_code, d, ja, { fjern: liste.map((x) => tilbyTunnel(env, rolle, x) && bb.fjern !== false), kilde: s.klientNavn || "en app" });
    const med = r.find((x) => x.srv.remote.enabled);
    return svar(ja ? { status: "koblet", navn, adresse: med ? med.srv.remote.hostname : "", innlogging: r.some((x) => !!x.oidcSvar) } : { status: "avvist", navn });
  }
  return svar({ error: "not_found" }, 404);
}

/** Tilkoblede apper på /konto: klientene brukeren har laget (for egne tjenester) og appene brukeren har godkjent. */
async function apperApi(req, env, epost, del, b) {
  const reg = registerStub(env), m = req.method;
  const lesKlienter = async () => (await (await intern(reg, "/oidc/klienter", { eier: epost })).json()).klienter;
  const rens = (x) => ({ id: x.id, navn: x.navn, redirects: x.redirects, opprettet: x.opprettet,
    ...Object.fromEntries(["backchannel_logout_uri", "frontchannel_logout_uri", "post_logout_redirect_uris", "initiate_login_uri"].filter((f) => x[f]).map((f) => [f, x[f]])) });
  const valg = lesOidcValg(b);
  if (valg.feil && (m === "POST" || m === "PATCH")) return feil(400, valg.feil);
  const sjekk = (navn, redirects) => {
    if (!String(navn || "").trim()) return "appen må ha et navn";
    if (!Array.isArray(redirects) || !redirects.length || redirects.length > MAKS_REDIRECTS) return `oppgi 1–${MAKS_REDIRECTS} redirect-URI-er`;
    const feilaktig = redirects.find((r) => !gyldigRedirect(r));
    return feilaktig ? "ugyldig redirect-URI: " + feilaktig + " (https, eller http til en lokal adresse)" : "";
  };
  if (del === "/apper" && m === "GET") {
    const samtykker = (await (await intern(reg, "/oidc/samtykker", { epost })).json()).samtykker;
    return json({ klienter: (await lesKlienter()).map(rens), samtykker });
  }
  if (del === "/apper" && m === "POST") {
    const f = sjekk(b.navn, b.redirects); if (f) return feil(400, f);
    if ((await lesKlienter()).length >= OIDC_MAKS_KLIENTER) return feil(409, "du har nådd grensen på " + OIDC_MAKS_KLIENTER + " apper");
    const hemmelighet = "skh_" + tilfeldig(40, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789");
    const k = medOidcValg({ id: "skjold_" + tilfeldig(16, "abcdefghijklmnopqrstuvwxyz0123456789"), navn: String(b.navn).trim().slice(0, 60), eier: epost,
      redirects: b.redirects.map(String), hemmelighet: await sha256hex(hemmelighet), opprettet: Math.floor(Date.now() / 1000) }, valg.valg);
    await intern(reg, "/oidc/klient-lagre", { klient: k });
    await logg(env, "oidc_app_ny", epost, { tekst: k.navn });
    return json({ klient: rens(k), hemmelighet }, 201);
  }
  const mm = /^\/apper\/(skjold_[a-z0-9]+)(\/ny-hemmelighet)?$/.exec(del);
  if (mm) {
    const k = (await lesKlienter()).find((x) => x.id === mm[1]);
    if (!k) return feil(404, "ukjent app");
    if (mm[2] && m === "POST") {
      const hemmelighet = "skh_" + tilfeldig(40, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789");
      await intern(reg, "/oidc/klient-lagre", { klient: { ...k, hemmelighet: await sha256hex(hemmelighet) } });
      await logg(env, "oidc_app_hemmelighet", epost, { tekst: k.navn });
      return json({ klient: rens(k), hemmelighet });
    }
    if (!mm[2] && m === "PATCH") {
      const navn = b.navn ?? k.navn, redirects = b.redirects ?? k.redirects;
      const f = sjekk(navn, redirects); if (f) return feil(400, f);
      const ny = medOidcValg({ ...k, navn: String(navn).trim().slice(0, 60), redirects: redirects.map(String) }, valg.valg);
      await intern(reg, "/oidc/klient-lagre", { klient: ny });
      return json({ klient: rens(ny) });
    }
    if (!mm[2] && m === "DELETE") {
      await intern(reg, "/oidc/klient-slett", { id: k.id });
      await logg(env, "oidc_app_slettet", epost, { tekst: k.navn });
      return json({ ok: true });
    }
  }
  const ms = /^\/apper\/samtykke\/(skjold_[a-z0-9]+)$/.exec(del);
  if (ms && m === "DELETE") {
    await intern(reg, "/oidc/samtykke-sett", { epost, klient: ms[1], ja: false });
    await logg(env, "oidc_tilgang_fjernet", epost, { tekst: ms[1] });
    return json({ ok: true });
  }
  return feil(404, "finnes ikke");
}

/** Slett en familie av refresh_tokens (og fjern den fra listen per konto og app, med mindre listen ryddes av kalleren). */
async function rtSlett(st, fid, fraListe = true) {
  const fam = fid ? await st.get("of:" + fid) : null;
  if (!fam) return;
  await st.delete("of:" + fid);
  for (const h of [fam.gjeldende, fam.forrige, ...(fam.gamle || [])]) if (h) await st.delete("or:" + h);
  if (fraListe) {
    const ik = "ofu:" + fam.epost + "|" + fam.klient, l = ((await st.get(ik)) || []).filter((x) => x !== fid);
    if (l.length) await st.put(ik, l); else await st.delete(ik);
  }
}

// ---------- Én innlogging for alt (SSO): stille innlogging, felles utlogging og «Mine tjenester» ----------
// Skjold Cloud er innloggingen for alle tjenestene. Er du logget inn her, går «Logg inn med Skjold» rett gjennom (også
// prompt=none). Logger du ut her (/oauth/logout, «Logg ut» på en enhet eller «Logg ut overalt»), får tjenestene beskjed:
// back-channel (Cloud POSTer et logout_token) og front-channel (usynlige rammer på utloggingssiden).
const SSO_SCOPES = ["openid", "profile", "email"];
const BACKCHANNEL_EVENT = "http://schemas.openid.net/event/backchannel-logout";
const UTLOGGING_SEK = 4;   // tidsgrense per tjeneste for back-channel
/** `sid` i id_token: fast per Skjold-økt og app, men røper ikke øktens id (og er ulik for hver app). */
async function rpSid(env, oktSid, klient) {
  return (await oktSign(env, "oidc-sid|" + oktSid + "|" + klient)).replace(/[^A-Za-z0-9]/g, "").slice(0, 24);
}
/** Økten (sid) i cookien skjold_okt, uten å lage en ny. "" når den mangler eller er ugyldig. */
async function lesOktSid(req, env, epost) {
  const c = cookie(req, "skjold_okt");
  if (!c) return "";
  const [sid, exp, sig] = c.split(".");
  if (!sig || !(Number(exp) > Date.now() / 1000) || !likTid(sig, await oktSign(env, epost + "|" + sid + "|" + exp))) return "";
  return sid;
}
/**
 * Fortell tjenestene at brukeren er logget ut. `okter`: Skjold-øktene (sid) som ble avsluttet, eller "alle".
 * Back-channel sendes her (høyst UTLOGGING_SEK sekunder per tjeneste, samtidig). Gir front-channel-adressene, som
 * utloggingssiden viser i usynlige rammer (de trenger nettleserens cookies hos tjenesten).
 */
async function oidcUtlogging(env, iss, epost, okter) {
  const reg = registerStub(env);
  const { innlogginger } = await (await intern(reg, "/oidc/innlogginger-ut", okter === "alle" ? { epost, alle: true } : { epost, okter })).json();
  if (okter === "alle") await intern(reg, "/oidc/rt-slett-konto", { epost });
  else for (const sid of okter) await intern(reg, "/oidc/rt-slett-okt", { epost, sid });
  const sub = await oidcSub(env, epost), naa = Math.floor(Date.now() / 1000);
  const sendt = await Promise.allSettled(innlogginger.filter((x) => x.back).map(async (x) => {
    const logout_token = await jwtLag(env, { iss, aud: x.klient, iat: naa, exp: naa + 120, jti: tilfeldig(16, "abcdefghijklmnopqrstuvwxyz0123456789"),
      sub, sid: x.sid, events: { [BACKCHANNEL_EVENT]: {} } }, "logout+jwt");
    const r = await fetch(x.back, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "SkjoldCloud-utlogging/1" },
      body: new URLSearchParams({ logout_token }).toString(), redirect: "manual", signal: AbortSignal.timeout(UTLOGGING_SEK * 1000) });
    r.body?.cancel?.();
    if (!r.ok) throw new Error(x.navn + ": " + r.status);
    return x.navn;
  }));
  const feilet = sendt.filter((r) => r.status === "rejected").length;
  if (innlogginger.length) await logg(env, "oidc_utlogging", epost, { tekst: innlogginger.length + " innlogginger" + (feilet ? ", " + feilet + " tjenester svarte ikke" : "") });
  const front = [];
  for (const x of innlogginger) {
    if (!x.front) continue;
    const u = new URL(x.front);
    u.searchParams.set("iss", iss); u.searchParams.set("sid", x.sid);
    if (!front.includes(u.toString())) front.push(u.toString());
  }
  return { front, antall: innlogginger.length, feilet };
}
/** post_logout_redirect_uri: registrert hos appen, eller på samme adresse (origin) som en av redirect-URI-ene. */
function utloggingReturOk(k, u) {
  if (!gyldigTjenesteUri(u)) return false;
  if ((k.post_logout_redirect_uris || []).includes(u)) return true;
  const o = new URL(u).origin;
  return (k.redirects || []).some((r) => { try { return /^https?:$/.test(new URL(r).protocol) && new URL(r).origin === o; } catch { return false; } });
}
const SLETT_COOKIER = ["skjold_okt=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None", ID_COOKIE + "=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax",
  "CF_Authorization=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax"];
/**
 * RP-initiert utlogging (OpenID Connect RP-Initiated Logout 1.0): GET/POST /oauth/logout med id_token_hint,
 * post_logout_redirect_uri, state og client_id. Med et gyldig id_token_hint for den innloggede kontoen logges du ut med
 * en gang; ellers spør siden først («Logg ut av Skjold?»). Utloggingen avslutter Skjold-økten i nettleseren og alle
 * tjenestene som ble logget inn fra den (front- og back-channel).
 */
async function oidcLogout(req, env, url, iss) {
  const reg = registerStub(env);
  const q = req.method === "POST" ? new URLSearchParams(await req.text()) : url.searchParams;
  const hintTok = q.get("id_token_hint") || "";
  const hint = hintTok ? await jwtSjekk(env, hintTok, iss, { utlopt: true }) : null;
  if (hintTok && !hint) return feilside("Utloggingen kom med et ugyldig id_token_hint. Gå tilbake til appen og prøv igjen.");
  const klientId = (hint && hint.aud) || q.get("client_id") || "";
  if (hint && q.get("client_id") && q.get("client_id") !== hint.aud) return feilside("client_id stemmer ikke med id_token_hint.");
  const k = klientId ? (await (await intern(reg, "/oidc/klient-hent", { id: klientId })).json()).klient : null;
  const retur = q.get("post_logout_redirect_uri") || "";
  if (retur && (!k || !utloggingReturOk(k, retur))) return feilside("Adressen appen vil sende deg tilbake til etter utloggingen, er ikke registrert" + (k ? " for «" + k.navn + "»." : ". Send med client_id eller id_token_hint."));
  const state = q.get("state") || "";
  const epost = await bruker(req, env);
  const tilbakeEllerSide = (front, tekst) => {
    const videre = retur ? (() => { const u = new URL(retur); if (state) u.searchParams.set("state", state); return u.toString(); })() : "";
    const rammer = [...new Set(front.map((f) => new URL(f).origin))];
    const r = html(side("Logget ut", `<span class="m">SKJOLD</span><h1>Du er logget ut</h1><p>${esc(tekst)}</p>
${front.map((f) => `<iframe src="${esc(f)}" title="Utlogging" style="display:none" width="0" height="0"></iframe>`).join("")}
${videre ? `<a class="b" id="v" href="${esc(videre)}">Tilbake til ${esc(k ? k.navn : "appen")}</a><script>let n=${front.length};const g=()=>location.replace(document.getElementById('v').href);for(const f of document.querySelectorAll('iframe'))f.addEventListener('load',()=>{if(--n<=0)g();});setTimeout(g,n?3000:0);</script>`
  : `<a class="b" href="/inn">Logg inn igjen</a>`}`), 200, {}, { rammer });
    for (const c of SLETT_COOKIER) r.headers.append("set-cookie", c);
    return r;
  };
  if (!epost) return tilbakeEllerSide([], "Du var ikke logget inn på Skjold i denne nettleseren.");
  const oktSid = await lesOktSid(req, env, epost);
  const csrf = await oktSign(env, "logout|" + epost + "|" + oktSid);
  const hintStemmer = !!hint && hint.sub === (await oidcSub(env, epost));
  if (req.method === "POST") {
    const opphav = skjemaOpphav(req);
    if ((opphav ? opphav !== url.origin : /^(cross-site|same-site)$/i.test(req.headers.get("sec-fetch-site") || "")) || !likTid(q.get("csrf") || "", csrf)) return feilside("Skjemaet var utløpt. Prøv igjen.", 403);
  } else if (!hintStemmer) {
    const skjult = [...q.entries()].filter(([n]) => n !== "csrf").map(([n, v]) => `<input type="hidden" name="${esc(n)}" value="${esc(v)}">`).join("");
    return html(side("Logg ut av Skjold", `<span class="m">SKJOLD</span><h1>Logg ut av Skjold?</h1>
<p>Du logges ut av Skjold Cloud i denne nettleseren${k ? ` og av «${esc(k.navn)}»` : ""}, og av tjenestene du logget inn i herfra.</p>
<form method="post" action="/oauth/logout" class="r">${skjult}<input type="hidden" name="csrf" value="${esc(csrf)}"><a class="b" href="/konto/">Avbryt</a><button class="g">Logg ut</button></form>`));
  }
  let front = [];
  if (oktSid) {
    await intern(kontoStub(env, epost), "/okt/slett", { sid: oktSid });
    OKT_CACHE.delete(epost + "|" + oktSid);
    front = (await oidcUtlogging(env, iss, epost, [oktSid])).front;
  }
  await logg(env, "utlogget", epost, { ...kilde(req), tekst: "Logg ut av Skjold" + (k ? " (fra " + k.navn + ")" : "") });
  return tilbakeEllerSide(front, "Du er logget ut av Skjold Cloud og tjenestene du logget inn i fra denne nettleseren.");
}
/**
 * «Mine tjenester»: serverne du eier eller er med på, med én-klikks åpning. Har tjenesten meldt `initiate_login_uri`
 * (OIDC Core 4, tredjeparts-startet innlogging), går lenken dit med `iss` og `target_link_uri`, og tjenesten logger deg inn
 * stille med prompt=none. Ellers åpnes adressen, og «Logg inn med Skjold» går rett gjennom.
 */
async function mineTjenester(env, epost, iss) {
  const reg = registerStub(env), naa = Math.floor(Date.now() / 1000);
  const { servere } = await (await intern(reg, "/cloud/servere-for", { epost })).json();
  const ut = [];
  for (const srv of servere) {
    const rolle = medlemmer(srv).find((x) => x.epost === epost)?.rolle || "member";
    const lokal = (srv.urls?.local || []).find((u) => { try { return !/^172\.(1[7-9]|2\d|3[01])\./.test(new URL(u).hostname); } catch { return false; } }) || "";
    const url = (srv.remote && srv.remote.enabled ? srv.remote.url : srv.urls?.remote) || lokal;
    const k = srv.client_id ? (await (await intern(reg, "/oidc/klient-hent", { id: srv.client_id })).json()).klient : null;
    let apne = url;
    if (k && k.initiate_login_uri) {
      const u = new URL(k.initiate_login_uri);
      u.searchParams.set("iss", iss);
      if (url) u.searchParams.set("target_link_uri", url);
      apne = u.toString();
    }
    ut.push({ id: srv.id, navn: srv.name || servertype(srv.kind)?.navn || srv.kind, kind: srv.kind, produkt: servertype(srv.kind)?.navn || srv.kind,
      url, apne, lokal, rolle, eier: rolle === "owner", sso: !!k, stille: !!(k && k.initiate_login_uri), utlogging: !!(k && (k.backchannel_logout_uri || k.frontchannel_logout_uri)),
      pa_nett: !!srv.sist && naa - srv.sist < 900, sist: srv.sist || null });
  }
  ut.sort((a, b) => a.produkt.localeCompare(b.produkt, "nb") || a.navn.localeCompare(b.navn, "nb"));
  return { tjenester: ut, utlogging: iss + "/oauth/logout" };
}

// ---------- «Logg inn med Skjold» uten serveradresse: /finn-tjeneste ----------
// Appene (Drive, Kontor, Bilder, Media …) spør Cloud om adressen til serveren kontoen har, i stedet for å be brukeren
// skrive den. Cloud sender appen tilbake til `<redirect_uri>?server=<https-adresse>&navn=<navn>&state=<s>`.
// Bare app-skjemaer (skjold…://finn) godtas, så stien kan aldri bli en åpen viderekobling til et nettsted.
// Bare de innebygde appene med direkte kodebytte hos sin egen server.
const FINN_APPER = new Map([
  ...["drive", "kontor", "dokument", "regneark", "presentasjon"].map(n => ["skjold" + n + "://auth", "skjold-drive"]),
  ["skjoldbilder://auth", "skjold-bilder"],
]);
const FINN_REDIRECT = /^skjold[a-z0-9+.-]*:\/\/finn\/?$/;
/** «drive» og «skjold-drive» er det samme. Gir nøkkelen i SERVERTYPER, eller "". */
function tjenesteKind(t) {
  const x = String(t || "").trim().toLowerCase();
  const kind = x.startsWith("skjold-") ? x : "skjold-" + x;
  return /^[a-z0-9-]{2,30}$/.test(x) && SERVERTYPER[kind] ? kind : "";
}
/** Den offentlige adressen til en koblet server (tunnelen hvis den er på, ellers urls.remote). Bare https, ellers "". */
function offentligAdresse(srv) {
  const u = String((srv.remote && srv.remote.enabled ? srv.remote.url : srv.urls?.remote) || "");
  try { const x = new URL(u); return x.protocol === "https:" && !x.username && !x.password ? u.replace(/\/+$/, "") : ""; } catch { return ""; }
}
/** Tjenestene kontoen eier eller har fått tilgang til (deling, familie), med offentlig adresse. */
async function tjenesteAdresser(env, epost) {
  const { servere } = await (await intern(registerStub(env), "/cloud/servere-for", { epost })).json();
  return servere.map((srv) => ({ id: srv.id, kind: srv.kind, produkt: servertype(srv.kind)?.navn || srv.kind,
    navn: srv.name || servertype(srv.kind)?.navn || srv.kind, adresse: offentligAdresse(srv), eier: srv.eier === epost }))
    .sort((a, b) => a.produkt.localeCompare(b.produkt, "nb") || Number(b.eier) - Number(a.eier) || a.navn.localeCompare(b.navn, "nb"));
}
const appLenke = (redirect, verdier) => {
  const u = new URL(redirect);
  for (const [k, v] of Object.entries(verdier)) if (v !== undefined && v !== null && v !== "") u.searchParams.set(k, v);
  return u.toString();
};

/**
 * GET /finn-tjeneste?tjeneste=<kind>&redirect_uri=<skjold…://finn>&state=<s>
 * Uten økt: innloggingen (passkey) og så tilbake hit. Én server: rett tilbake. Flere: en velger. Ingen: forklaring.
 */
async function finnTjeneste(req, env, url, ctx) {
  if (req.method !== "GET" && req.method !== "HEAD") return feil(405, "bruk GET");
  const q = url.searchParams, redirect = q.get("redirect_uri") || "", state = q.get("state") || "";
  if (!FINN_REDIRECT.test(redirect)) return feilside("Adressen appen vil sende deg tilbake til (redirect_uri), er ikke godkjent. Den må være en Skjold-app (skjold…://finn).");
  const kind = tjenesteKind(q.get("tjeneste"));
  if (!kind) return feilside("Appen ba om en tjeneste Skjold Cloud ikke kjenner.");
  const produkt = SERVERTYPER[kind].navn;
  // Et eksplisitt passordbytte skal også åpnes ved aktiv SSO. Bruk hintet bare én gang.
  const reset = q.get("login_hint") === "reset";
  const herfra = "/finn-tjeneste?" + new URLSearchParams([...q.entries()].filter(([n]) => !(reset && n === "login_hint") && n !== "valg")).toString();
  const epost = await bruker(req, env);
  const auto = !q.get("login_hint") || q.get("login_hint") === "passkey";
  if (!epost || (reset && req.method === "GET")) {
    return html(innSide({ soknad: kreverGodkjenning(env), tittel: "Logg inn med Skjold", merke: "FINN SERVEREN", tjeneste: produkt, start: innValg(q), neste: herfra, auto, epostLenke: "/epost-inn?neste=" + encodeURIComponent(herfra),
      tekst: `Logg inn, så finner Skjold Cloud ${esc(produkt)}-serveren din.` }), 401);
  }
  const rolle = await kontoRolle(env, epost);
  if (rolle.sperret) return feilside("Skjold-kontoen er sperret. Kontakt Skjold Lab.", 403);
  const okt = await hentOkt(req, env, epost, rolle, ctx);
  const medOkt = (r) => { if (okt.cookie) r.headers.append("set-cookie", okt.cookie); return r; };
  if (!okt.bekreftet) {
    return medOkt(html(innSide({ soknad: kreverGodkjenning(env), tittel: "Bekreft at det er deg", merke: "FINN SERVEREN", tjeneste: produkt, neste: herfra, auto, epostLenke: "",
      tekst: `Kontoen din har totrinnsbekreftelse. Bekreft først, så finner Skjold Cloud ${esc(produkt)}-serveren din. <a style="color:#f0c46a" href="/konto/?neste=${esc(encodeURIComponent(herfra))}">Andre måter</a>` })));
  }
  const alle = (await tjenesteAdresser(env, epost)).filter((x) => x.kind === kind);
  const treff = alle.filter((x) => x.adresse);
  const avbryt = appLenke(redirect, { error: "avbrutt", state });
  const velg = async (x) => {
    await logg(env, "finn_tjeneste", epost, { ...kilde(req), tekst: produkt + (x.navn !== produkt ? " («" + x.navn + "»)" : "") });
    // Fortsett direkte i samme private nettleserøkt på iOS. Velg klient fra
    // kontoen, aldri fra parametere sendt av appen.
    const challenge = q.get("code_challenge");
    const appRetur = redirect.replace(/:\/\/finn\/?$/, "://auth");
    if (FINN_APPER.get(appRetur) === kind && state && /^[A-Za-z0-9_-]{43}$/.test(challenge || "")) {
      const reg = registerStub(env);
      const { server } = await (await intern(reg, "/cloud/server-hent", { id: x.id })).json();
      if (server?.client_id) {
        const { klient } = await (await intern(reg, "/oidc/klient-hent", { id: server.client_id })).json();
        if (klient?.server === x.id && klient.redirects.includes(appRetur)) {
          const params = new URLSearchParams({ client_id: server.client_id, redirect_uri: appRetur,
            response_type: "code", scope: "openid profile email " + OIDC_GODKJENN, state,
            code_challenge: challenge, code_challenge_method: "S256", finn_drive: "1" });
          return medOkt(new Response(null, { status: 302, headers: { location: "/oauth/authorize?" + params, "cache-control": "no-store" } }));
        }
      }
    }
    return medOkt(tilbake(redirect, { server: x.adresse, navn: x.navn, state }));
  };
  if (q.has("valg")) {
    const x = treff.find((t) => t.id === q.get("valg"));
    if (!x) return medOkt(feilside("Fant ikke serveren. Gå tilbake til appen og prøv igjen.", 404));
    return velg(x);
  }
  if (treff.length === 1) return velg(treff[0]);
  if (!treff.length) {
    await logg(env, "finn_tjeneste", epost, { ...kilde(req), tekst: "ingen " + produkt });
    const uten = alle.length ? ` Serveren er koblet til, men har ingen offentlig adresse (https) ennå. Slå på fjerntilgang for den i Skjold Cloud.` : "";
    return medOkt(html(side("Finn serveren", `<span class="m">FINN SERVEREN</span><h1>Ingen ${esc(produkt)}-server</h1>
<p>Kontoen din har ikke en ${esc(produkt)}-server koblet til Skjold Cloud.${uten}</p>
<small>Eier du en, kobler du den til fra serveren eller i Skjold Cloud. Har noen andre en, kan de gi deg tilgang.</small>
<a class="b" href="${esc(appLenke(redirect, { error: "ingen", state }))}">Tilbake til appen</a>`)));
  }
  const valg = treff.map((x) => `<a class="b" style="height:auto;min-height:58px;flex-direction:column;align-items:flex-start;gap:2px;padding:10px 18px;border-radius:16px" href="${esc(herfra + "&valg=" + encodeURIComponent(x.id))}">`
    + `<span>${esc(x.navn)}${x.eier ? "" : ' <small style="font-weight:400">· delt med deg</small>'}</span><small style="font:12px/1.4 'IBM Plex Mono',monospace;color:#8b8b86">${esc(new URL(x.adresse).host)}</small></a>`).join("");
  return medOkt(html(side("Velg server", `<span class="m">FINN SERVEREN</span><h1>Velg ${esc(produkt)}-server</h1>
<p>Kontoen din har flere. Velg den appen skal koble til.</p><div class="r kol">${valg}</div>
<a class="b" href="${esc(avbryt)}">Avbryt</a>`)));
}

/** Registeret: nøkkelen, klientene, engangskodene og samtykkene. */
async function oidcRegister(st, sti, b) {
  const naa = Math.floor(Date.now() / 1000);
  if (sti === "/oidc/noekkel") {
    let n = await st.get("oidc-noekkel");
    if (!n) {
      const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
      const kid = "sk" + tilfeldig(10, "abcdefghijklmnopqrstuvwxyz0123456789");
      const priv = await crypto.subtle.exportKey("jwk", par.privateKey), p = await crypto.subtle.exportKey("jwk", par.publicKey);
      n = { kid, priv, pub: { kty: p.kty, crv: p.crv, x: p.x, y: p.y, kid, use: "sig", alg: "ES256" } };
      await st.put("oidc-noekkel", n);
    }
    return json(n);
  }
  if (sti === "/oidc/noekkel-info") { const n = await st.get("oidc-noekkel"); return json(n ? { finnes: true, kid: n.kid, alg: (n.pub && n.pub.alg) || "ES256" } : { finnes: false }); }
  if (sti === "/oidc/alle-klienter") {
    const brukere = {};
    for (const v of (await st.list({ prefix: "oidc-samtykke:" })).values()) brukere[v.klient] = (brukere[v.klient] || 0) + 1;
    return json({ klienter: [...(await st.list({ prefix: "oc:" })).values()].map((k) => ({ ...k, brukere: brukere[k.id] || 0 })) });
  }
  if (sti === "/oidc/klient-hent") return json({ klient: (await st.get("oc:" + String(b.id || ""))) || null });
  if (sti === "/oidc/klienter") return json({ klienter: [...(await st.list({ prefix: "oc:" })).values()].filter((k) => k.eier === b.eier).sort((a, x) => a.opprettet - x.opprettet) });
  if (sti === "/oidc/klient-lagre") { await st.put("oc:" + b.klient.id, b.klient); return json({ ok: true }); }
  if (sti === "/oidc/klient-slett") {
    await st.delete("oc:" + b.id);
    for (const [k, v] of await st.list({ prefix: "oidc-samtykke:" })) if (v.klient === b.id) await st.delete(k);
    for (const [k, l] of await st.list({ prefix: "ofu:" })) if (k.endsWith("|" + b.id)) for (const fid of l) await rtSlett(st, fid);
    return json({ ok: true });
  }
  if (sti === "/oidc/kode-ny") {
    await st.put("oa:" + b.kode, b.data);
    for (const [k, v] of await st.list({ prefix: "oa:", limit: 200 })) if (v.exp < naa) await st.delete(k);   // rydd opp
    return json({ ok: true });
  }
  if (sti === "/oidc/kode-bruk") {
    const k = "oa:" + String(b.kode || "");
    const d = (await st.get(k)) || null;
    if (d) await st.delete(k);   // engangs
    return json({ data: d });
  }
  const sk = "oidc-samtykke:" + String(b.epost || "") + "|" + String(b.klient || "");
  // «oav:» husker at brukeren selv fjernet tilgangen, så den ikke gis av seg selv igjen (én innlogging for alt)
  if (sti === "/oidc/samtykke") { const v = await st.get(sk); return json({ ja: !!v, scopes: v ? v.scopes || [] : [], avslatt: !v && !!(await st.get("oav:" + sk.slice(14))) }); }
  if (sti === "/oidc/samtykke-sett") {
    if (b.ja) { await st.put(sk, { epost: b.epost, klient: b.klient, scopes: b.scopes || [], t: naa, ...(b.auto ? { auto: true } : {}) }); if (!b.auto) await st.delete("oav:" + sk.slice(14)); }
    else {   // «Fjern tilgang»: også innloggingene som kan godkjenne (refresh_tokens) forsvinner
      await st.delete(sk);
      if (b.avslatt !== false) await st.put("oav:" + sk.slice(14), naa);
      for (const fid of (await st.get("ofu:" + b.epost + "|" + b.klient)) || []) await rtSlett(st, fid);
    }
    return json({ ok: true });
  }
  // --- refresh_tokens for skjold.godkjenn: familier (of:<fid>), oppslag fra hash (or:<hash>) og liste per konto og app (ofu:)
  if (sti === "/oidc/rt-ny") {
    const fid = tilfeldig(20, "abcdefghijklmnopqrstuvwxyz0123456789");
    await st.put("of:" + fid, { ...b.fam, fid, laget: naa, sist: naa, gjeldende: b.hash, forrige: "", rotert: 0 });
    await st.put("or:" + b.hash, fid);
    const ik = "ofu:" + b.fam.epost + "|" + b.fam.klient, l = ((await st.get(ik)) || []).concat(fid);
    while (l.length > (b.maks || 20)) await rtSlett(st, l.shift(), false);
    await st.put(ik, l);
    return json({ fid });
  }
  if (sti === "/oidc/rt-bruk") {
    const fid = await st.get("or:" + String(b.hash || "")), fam = fid ? await st.get("of:" + fid) : null;
    if (!fam || fam.klient !== b.klient) return json({ fam: null });
    if (naa - fam.sist > b.levetid) { await rtSlett(st, fid); return json({ fam: null }); }
    // Brukte tokens huskes (de siste 10), så gjenbruk av et av dem kan oppdages.
    const pensjoner = async (h) => {
      fam.gamle = [...(fam.gamle || []), h];
      while (fam.gamle.length > 10) await st.delete("or:" + fam.gamle.shift());
    };
    if (b.hash === fam.gjeldende) {
      await pensjoner(fam.gjeldende);
      fam.forrige = fam.gjeldende; fam.rotert = naa;
    } else if (b.hash === fam.forrige && naa - fam.rotert <= b.naade) {
      await pensjoner(fam.gjeldende);   // svaret på forrige rotasjon kom aldri fram: lag et nytt
    } else {   // et gammelt token brukes igjen: noen kan ha kopiert det – trekk tilbake hele innloggingen
      await rtSlett(st, fid);
      return json({ fam: null, gjenbrukt: fam.epost });
    }
    fam.gjeldende = b.nyHash; fam.sist = naa;
    await st.put("or:" + b.nyHash, fid);
    await st.put("of:" + fid, fam);
    return json({ fam: { fid, epost: fam.epost, klient: fam.klient, scopes: fam.scopes, sid: fam.sid } });
  }
  if (sti === "/oidc/rt-slett") { await rtSlett(st, String(b.fid || "")); return json({ ok: true }); }
  if (sti === "/oidc/rt-trekk") {
    const fid = await st.get("or:" + String(b.hash || "")), fam = fid ? await st.get("of:" + fid) : null;
    if (fam && fam.klient === b.klient) await rtSlett(st, fid);
    return json({ ok: true });
  }
  // Én innlogging for alt: hvilke apper hver Skjold-økt har logget inn i (for front- og back-channel-utlogging)
  if (sti === "/oidc/innlogging-ny") {
    const k = "ol:" + b.epost + "|" + b.okt, l = ((await st.get(k)) || []).filter((x) => x.klient !== b.klient);
    l.push({ klient: b.klient, sid: b.sid, t: naa });
    await st.put(k, l.slice(-30));
    return json({ ok: true });
  }
  if (sti === "/oidc/oppsett") {
    const n = "ol:" + b.epost + "|" + b.okt;
    const liste = await st.get(n) || [];
    const rad = liste.find(x => x.klient === b.klient && x.sid === b.sid);
    const sam = await st.get(sk);
    if (!rad || !sam?.scopes?.includes(OIDC_OPPSETT)) return json({ ok: false });
    if (b.sjekk) return json({ ok: rad.oppsett === true });
    rad.oppsett = true;
    await st.put(n, liste);
    return json({ ok: true });
  }
  if (sti === "/oidc/innlogginger-ut") {   // {epost, okter: [sid]} eller {epost, alle: true} → oppføringene med appenes utloggingsadresser, og glemmer dem
    const nokler = b.alle ? [...(await st.list({ prefix: "ol:" + String(b.epost || "") + "|" })).keys()] : (b.okter || []).map((x) => "ol:" + b.epost + "|" + x);
    const ut = [];
    for (const n of nokler.slice(0, 60)) {
      for (const x of (await st.get(n)) || []) {
        const kl = await st.get("oc:" + x.klient);
        if (kl) ut.push({ klient: x.klient, sid: x.sid, navn: kl.navn, back: kl.backchannel_logout_uri || "", front: kl.frontchannel_logout_uri || "" });
      }
      await st.delete(n);
    }
    return json({ innlogginger: ut });
  }
  if (sti === "/oidc/rt-slett-okt") {   // innloggingene i appene (skjold.godkjenn) som kom fra én Skjold-økt
    for (const [, l] of await st.list({ prefix: "ofu:" + String(b.epost || "") + "|" })) for (const fid of l) {
      const fam = await st.get("of:" + fid);
      if (fam && fam.sid && fam.sid === b.sid) await rtSlett(st, fid);
    }
    return json({ ok: true });
  }
  if (sti === "/oidc/rt-slett-konto") {   // «Logg ut overalt»
    for (const [, l] of await st.list({ prefix: "ofu:" + String(b.epost || "") + "|" })) for (const fid of l) await rtSlett(st, fid);
    return json({ ok: true });
  }
  if (sti === "/oidc/app-sjekk") {   // access_token fra en app: finnes innloggingen, har appen fortsatt samtykke, og er grensen nådd?
    const fam = await st.get("of:" + String(b.fid || ""));
    if (!fam || fam.klient !== b.klient || naa - fam.sist > OIDC_RT_SEK) return json({ ok: false });
    const sam = await st.get("oidc-samtykke:" + fam.epost + "|" + fam.klient);
    if (!sam || !(sam.scopes || []).includes(OIDC_GODKJENN)) return json({ ok: false });
    // Samme regel som ved innlogging (klientTillit): en app en annen bruker har laget, kan ikke godkjenne eller koble,
    // heller ikke med et samtykke fra før regelen kom.
    const kl = await st.get("oc:" + fam.klient), srvK = kl && kl.server ? await st.get("sv:" + kl.server) : null;
    if (klientTillit(kl, srvK, fam.epost, b.eiere) === "fremmed") return json({ ok: false });
    const rk = "rl:" + b.nokkel + "|" + Math.floor(naa / 3600), n = ((await st.get(rk)) || 0) + 1;
    await st.put(rk, n);
    if (n > b.maks) return json({ ok: false, grense: true });
    return json({ ok: true, fam: { fid: fam.fid, epost: fam.epost, klient: fam.klient, sid: fam.sid }, klientNavn: kl ? kl.navn : "" });
  }
  if (sti === "/oidc/samtykker") {
    const ut = [];
    for (const [, v] of await st.list({ prefix: "oidc-samtykke:" + String(b.epost || "") + "|" })) {
      const k = await st.get("oc:" + v.klient);
      ut.push({ klient: v.klient, navn: k ? k.navn : "Slettet app", t: v.t, scopes: v.scopes, vert: k && k.redirects[0] ? new URL(k.redirects[0]).host : "" });
    }
    return json({ samtykker: ut });
  }
  if (sti === "/oidc/sub-sett") { await st.put("oidc-sub:" + b.sub, b.epost); return json({ ok: true }); }
  if (sti === "/oidc/sub-hent") return json({ epost: (await st.get("oidc-sub:" + String(b.sub || ""))) || "" });
  return null;
}

// ---------- Skjold Cloud: koble en server med kode (som innlogging på TV, RFC 8628-stil) ----------
// Serveren (f.eks. Skjold Media) ber om en kode (/api/cloud/pair/start) og viser den med QR. Brukeren godkjenner på
// /koble. Da lages innloggingsappen (OIDC-klient), flisen i Skjold Cloud og serverens egen nøkkel, og serveren henter
// alt med /api/cloud/pair/poll – ingen kopiering. Etterpå holder serveren adressene oppdatert (PUT /api/cloud/servers/<id>).
// /api/cloud/* kalles uten nettleser og må slippes forbi Access; /koble ligger bak Access som resten.
const KOBLE_SEK = 600, KOBLE_INTERVALL = 3, KOBLE_MAKS_PER_TIME = 20;
const SERVERTYPER = { "skjold-media": { navn: "Skjold Media", type: "medier" }, "skjold-musikk": { navn: "Skjold Musikk", type: "musikk" },
  "skjold-skriv": { navn: "Skjold Skriv", type: "dokumenter" }, "skjold-notat": { navn: "Skjold Notat", type: "dokumenter" },
  "skjold-bilder": { navn: "Skjold Bilder", type: "bilder" }, "skjold-stack": { navn: "Skjold Stack", type: "homelab" },
  "skjold-drive": { navn: "Skjold Drive", type: "filer" }, "skjold-backup": { navn: "Skjold Backup", type: "backup" },
  "skjold-kontor": { navn: "Skjold Kontor", type: "dokumenter" }, "skjold-lab": { navn: "Skjold Lab", type: "homelab" },
  "skjold-kalender": { navn: "Skjold Kalender", type: "kalender" }, "skjold-finans": { navn: "Skjold Finans", type: "finans" }, "skjold-glimt": { navn: "Skjold Glimt", type: "ki" },
  "skjold-torden": { navn: "Skjold Torden", type: "vær" }, "skjold-huske": { navn: "Skjold Huske", type: "påminnelser" } };
/** Navn og type for en tjeneste. En ny Skjold-tjeneste som ikke står i SERVERTYPER ennå (kind «skjold-<ord>»), får
 * produktnavnet «Skjold <Ord>» og typen «annet», så den vises som en Skjold-app i stedet for med kind. */
function servertype(kind) {
  if (SERVERTYPER[kind]) return SERVERTYPER[kind];
  const ord = /^skjold-([a-z][a-z0-9]{1,19})$/.exec(String(kind || ""));
  return ord && kind !== "skjold-enhet" ? { navn: "Skjold " + ord[1][0].toUpperCase() + ord[1].slice(1), type: "annet" } : undefined;
}
/** Navnet på flisen: en server som bare heter «Skjold» (standardnavnet i Skjold Media), eller ikke har navn, får produktnavnet. */
const flisNavn = (srv) => (/^\s*skjold\s*$/i.test(srv.name || "") || !srv.name ? servertype(srv.kind)?.navn || srv.name || srv.kind : srv.name);
const gyldigUrl = (u) => { try { const x = new URL(String(u)); return /^https?:$/.test(x.protocol) && !x.username && !x.password; } catch { return false; } };

/** Rens det serveren melder om seg selv (start og oppdatering). Gir feiltekst eller verdiene. */
function serverInfo(b) {
  const kind = String(b.kind || "").toLowerCase();
  if (!/^[a-z0-9-]{2,30}$/.test(kind)) return { feil: "kind mangler eller er ugyldig" };
  if (kind === "skjold-enhet") return { feil: "kind er reservert for Skjold-enhetene" };   // scope musikk.enhet
  const name = String(b.name || servertype(kind)?.navn || kind).trim().slice(0, 60);
  const version = String(b.version || "").slice(0, 30);
  const urls = b.urls || {};
  const remote = urls.remote ? String(urls.remote) : "";
  if (remote && !gyldigUrl(remote)) return { feil: "ugyldig urls.remote" };
  const local = (Array.isArray(urls.local) ? urls.local : []).map(String).slice(0, 5);
  if (local.some((u) => !gyldigUrl(u))) return { feil: "ugyldig adresse i urls.local" };
  const redirects = (Array.isArray(b.redirect_uris) ? b.redirect_uris : []).map(String).filter((r, i, a) => a.indexOf(r) === i).slice(0, MAKS_REDIRECTS);
  const ugyldig = redirects.find((r) => !gyldigRedirect(r));
  if (ugyldig) return { feil: "ugyldig redirect_uri: " + ugyldig };
  const port = b.port === undefined || b.port === null || b.port === "" ? 7979 : Number(b.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return { feil: "ugyldig port" };
  // Hvor tunnelen skal sende trafikken, sett fra containeren som kjører cloudflared: standard 127.0.0.1, eller en
  // annen container på samme Docker-nettverk (f.eks. skjold-notat når API-et kjører tunnelen og web er egen container).
  const upstream = b.upstream === undefined || b.upstream === null || b.upstream === "" ? "127.0.0.1" : String(b.upstream).toLowerCase();
  if (!/^[a-z0-9](?:[a-z0-9.-]{0,61}[a-z0-9])?$/.test(upstream)) return { feil: "ugyldig upstream" };
  // Ønsket om fjerntilgang: {enabled: false} betyr at serveren ikke vil ha Skjold-adresse (da tilbys den ikke på /koble),
  // `name` er ønsket navn, og `path` (eller `sti`) er stien tjenesten ligger under hos serveren, f.eks. «/kalender/».
  const r = b.remote && typeof b.remote === "object" ? b.remote : {};
  const sti = rensSti(r.path ?? r.sti);
  if (sti === null) return { feil: "ugyldig remote.path" };
  const fjernValg = { av: r.enabled === false, navn: r.name ? String(r.name).toLowerCase().trim().slice(0, 30) : "", sti };
  const bolig = lesBolig(b);
  if (bolig && bolig.feil) return bolig;
  // Én innlogging for alt: utlogging og «Åpne» fra Mine tjenester (valgfritt, se README «Én innlogging for alt»)
  const oidcValg = lesOidcValg(b.oidc);
  if (oidcValg.feil) return oidcValg;
  return { kind, name, version, urls: { remote, local }, redirect_uris: redirects, port, upstream, fjernValg, ...(bolig ? { bolig } : {}), ...(oidcValg.valg ? { oidcValg: oidcValg.valg } : {}) };
}
/** Adresse for utlogging eller innlogging fra Cloud: https, eller http til en lokal adresse. Ikke egne app-skjemaer. */
function gyldigTjenesteUri(u) {
  let x;
  try { x = new URL(String(u || "")); } catch { return false; }
  return /^https?:$/.test(x.protocol) && gyldigRedirect(x.toString());
}
/**
 * OIDC-valgene en tjeneste kan melde (server: `oidc: {…}` i pair/start, pair/auto og hjerteslaget; apper: feltene øverst):
 * backchannel_logout_uri, frontchannel_logout_uri, post_logout_redirect_uris (høyst 5) og initiate_login_uri.
 * → {valg} (bare feltene som var med; tom streng fjerner), {} uten noe, eller {feil}.
 */
function lesOidcValg(x) {
  if (!x || typeof x !== "object") return {};
  const valg = {};
  for (const f of ["backchannel_logout_uri", "frontchannel_logout_uri", "initiate_login_uri"]) {
    if (x[f] === undefined || x[f] === null) continue;
    const v = String(x[f]).trim();
    if (v && (v.length > 500 || !gyldigTjenesteUri(v))) return { feil: "ugyldig " + f + " (https, eller http til en lokal adresse)" };
    valg[f] = v;
  }
  if (x.post_logout_redirect_uris !== undefined && x.post_logout_redirect_uris !== null) {
    const l = (Array.isArray(x.post_logout_redirect_uris) ? x.post_logout_redirect_uris : [x.post_logout_redirect_uris]).map((v) => String(v).trim()).filter(Boolean);
    if (l.length > 5 || l.some((v) => v.length > 500 || !gyldigTjenesteUri(v))) return { feil: "ugyldig post_logout_redirect_uris (høyst 5, https eller lokal http)" };
    valg.post_logout_redirect_uris = l;
  }
  return Object.keys(valg).length ? { valg } : {};
}
/** Legg OIDC-valgene inn i klienten (tom streng fjerner et felt). */
function medOidcValg(k, valg) {
  if (!valg) return k;
  const ny = { ...k };
  for (const [f, v] of Object.entries(valg)) { if (v === "" || (Array.isArray(v) && !v.length)) delete ny[f]; else ny[f] = v; }
  return ny;
}
/** Boligen en Skjold Stack står i (Stack per bolig): `bolig: {navn, nett: ["192.168.1.0/24"]}`. null når den ikke er med. */
function lesBolig(b) {
  const x = b.bolig && typeof b.bolig === "object" ? b.bolig : typeof b.bolig === "string" ? { navn: b.bolig } : null;
  if (!x) return null;
  const navn = String(x.navn ?? x.name ?? "").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
  const nett = (Array.isArray(x.nett) ? x.nett : []).map((n) => String(n).trim()).slice(0, 8);
  if (nett.some((n) => !gyldigCidr(n))) return { feil: "ugyldig nett i bolig.nett (bruk CIDR, f.eks. 192.168.1.0/24)" };
  return { navn, nett };
}
/**
 * Helse fra hjerteslaget: `helse: {disk: [{navn, brukt, total}], backup_sist}`. Byte som tall; backup_sist er ISO-tid,
 * sekunder eller millisekunder siden 1970, eller null. → null (ikke med), {feil} eller {disk, backup_sist}.
 */
function lesHelse(h) {
  if (h === undefined || h === null) return null;
  if (typeof h !== "object" || Array.isArray(h)) return { feil: "helse må være et objekt" };
  const ut = {};
  if (h.disk !== undefined && h.disk !== null) {
    if (!Array.isArray(h.disk) || h.disk.length > 10) return { feil: "helse.disk må være en liste med høyst 10 disker" };
    ut.disk = [];
    for (const d of h.disk) {
      const brukt = Number(d && d.brukt), total = Number(d && d.total);
      if (!d || typeof d !== "object" || !Number.isFinite(brukt) || !Number.isFinite(total) || brukt < 0 || total <= 0 || total > 1024 ** 6) return { feil: "helse.disk: brukt og total må være byte (tall), total > 0" };
      ut.disk.push({ navn: String(d.navn ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 40) || "Disk", brukt: Math.min(brukt, total), total });
    }
  }
  if (h.backup_sist !== undefined) {
    if (h.backup_sist === null || h.backup_sist === "") ut.backup_sist = null;
    else {
      const v = h.backup_sist, n = typeof v === "number" ? (v > 1e12 ? v / 1000 : v) : Date.parse(String(v)) / 1000;
      if (!Number.isFinite(n) || n < 1e9 || n > Date.now() / 1000 + 86400) return { feil: "helse.backup_sist må være en tid (ISO 8601 eller sekunder)" };
      ut.backup_sist = Math.floor(n);
    }
  }
  return ut;
}
/** IPv4- eller IPv6-nett i CIDR-form: 192.168.1.0/24, fd00::/64. */
function gyldigCidr(n) {
  const m = /^([^/]+)\/(\d{1,3})$/.exec(n);
  if (!m) return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(m[1])) return m[1].split(".").every((x) => +x <= 255) && +m[2] <= 32;
  return /^[0-9a-f:]{2,39}$/i.test(m[1]) && m[1].includes(":") && +m[2] <= 128;
}
/** Stien en tjeneste ligger under hos serveren («/kalender/»). Tom for roten, ellers /…/ med skråstrek til slutt; null er ugyldig. */
function rensSti(v) {
  if (v === undefined || v === null || v === "" || v === "/") return "";
  const s = String(v).trim();
  if (s.length > 100 || !/^\/[A-Za-z0-9._~\/-]*$/.test(s) || /\/\/|\/\.\.?(\/|$)/.test(s)) return null;
  return s.endsWith("/") ? s : s + "/";
}
const instansId = (v) => (/^[A-Za-z0-9_-]{8,64}$/.test(String(v || "")) ? String(v) : "");
const MAKS_SERVERE = 5;
/** pair/start og pair/auto: én server (feltene øverst, som før) eller flere med én kode (`servers: [...]`, høyst 5).
 * Med `servers` brukes bare lista (feltene øverst er der for eldre versjoner av Skjold Cloud). → {feil} eller {liste, flere} */
function serverListe(b) {
  if (!Array.isArray(b.servers)) {
    const i = serverInfo(b);
    return i.feil ? i : { liste: [{ ...i, instans: instansId(b.instance_id) }], flere: false };
  }
  if (!b.servers.length || b.servers.length > MAKS_SERVERE) return { feil: "servers må ha 1–" + MAKS_SERVERE + " servere" };
  const liste = [];
  for (const [n, x] of b.servers.entries()) {
    const i = serverInfo(x && typeof x === "object" ? x : {});
    if (i.feil) return { feil: "servers[" + n + "]: " + i.feil };
    liste.push({ ...i, instans: instansId(x.instance_id) });
  }
  const sett = liste.filter((x) => x.instans).map((x) => x.kind + "|" + x.instans);
  if (new Set(sett).size !== sett.length) return { feil: "samme instance_id og kind står to ganger i servers" };
  return { liste, flere: true };
}
/** Serverne i en kobling (en kode laget før `servers` fantes, har bare feltene øverst). */
const koblingServere = (d) => (Array.isArray(d.servere) && d.servere.length ? d.servere : [d]);
const koblingNavn = (d) => koblingServere(d).map((x) => x.name).join(" og ");
/** Skal /koble tilby fjerntilgang for denne serveren? Bare administratorer, Skjold-tjenester og når serveren ikke har sagt nei. */
const tilbyTunnel = (env, rolle, x) => tunnelPa(env) && !!rolle.valhalla && !!tunnelPrefiksFor(x.kind) && !(x.fjernValg && x.fjernValg.av);

// navnene i Administrasjon for tjenester som ikke står i SERVERTYPER
const TJENESTENAVN = { "skjold-lab": "Skjoldlab", "skjold-kalender": "Skjold Kalender", "skjold-finans": "Skjold Finans", "skjold-drive": "Skjold Drive", "skjold-bilder": "Skjold Bilder", "skjold-glimt": "Skjold Glimt",
  "skjold-torden": "Skjold Torden", "skjold-huske": "Skjold Huske" };
const SERVER_STILLE = 600;   // en server som ikke har sendt hjerteslag på 10 minutter, regnes som stille
const vertAv = (u) => { try { return new URL(u).host; } catch { return ""; } };

/** Flisen i Skjold Cloud for en koblet server (id = server_id). Legg til/oppdater, eller fjern med fjern=true. */
/** Den offentlige adressen i serverens redirect-URI-er (https, ikke privat IP), eller "". */
async function adresseFraKlient(env, srv) {
  if (!srv.client_id) return "";
  try {
    const k = (await (await intern(registerStub(env), "/oidc/klient-hent", { id: srv.client_id })).json()).klient;
    for (const r of (k && k.redirects) || []) {
      const u = new URL(r);
      if (u.protocol === "https:" && !/^(10|127|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(u.hostname) && !/\.local$/.test(u.hostname)) return u.origin;
    }
  } catch {}
  return "";
}
async function cloudFlis(env, epost, srv, fjern = false, deltAv = "") {
  const k = kontoStub(env, epost);
  const liste = (await (await intern(k, "/konto/tjenester", {})).json()).tjenester || [];
  const uten = liste.filter((t) => t.id !== srv.id);
  if (!fjern) {
    const gml = liste.find((t) => t.id === srv.id);
    // Interne Docker-adresser (172.17–31.x) kan ikke brukes fra hjemmenettet, så de vises ikke.
    const lokal = srv.urls.local.find((u) => { try { return !/^172\.(1[7-9]|2\d|3[01])\./.test(new URL(u).hostname); } catch { return false; } }) || "";
    // Reserve: tjenestens egen adresse fra «Logg inn med Skjold» (f.eks. KLANG_PUBLIC_URL), når den ikke meldte inn noen.
    const url = srv.urls.remote || lokal || await adresseFraKlient(env, srv);
    if (url) uten.splice(gml ? liste.indexOf(gml) : uten.length, 0, { id: srv.id, navn: flisNavn(srv), kind: srv.kind, url, type: servertype(srv.kind)?.type || "annet",
      notat: [servertype(srv.kind)?.navn || srv.kind, srv.version].filter(Boolean).join(" ") + (srv.urls.remote && lokal ? " · hjemme: " + new URL(lokal).host : ""),
      sted: gml ? gml.sted : "", server: true, ...(deltAv ? { deltAv } : {}) });
  }
  await intern(k, "/konto/tjenester-sett", { tjenester: uten.slice(0, 80) });
}

async function pakkeOppsett(env, epost, m, b, url) {
  const reg = registerStub(env), k = kontoStub(env, epost);
  const server = m === "DELETE" ? url.searchParams.get("server") : b?.server;
  if (m === "DELETE" && /^srv_[a-z0-9]+$/.test(server))
    return intern(k, "/pakker/slett", {server});
  const {servere} = await (await intern(reg, "/cloud/servere-for", {epost})).json();
  const lab = servere.filter(x => x.kind === "skjold-lab");
  if (m === "GET") {
    const connections = await (await intern(k, "/pakker/liste")).json();
    return json({servers:lab.map(x => ({id:x.id,name:x.name})), connections},200,{"cache-control":"no-store"});
  }
  if (m !== "POST" || !lab.some(x => x.id === server)) return feil(403,"Velg en tilkoblet Lab-server.");
  if (b.action === "select") return intern(k,"/pakker/velg",{server,data:b});
  if (b.action !== "pair") return feil(400,"Velg handling.");
  const sub = await oidcSub(env,epost), token = tilfeldig(48,ALFANUM);
  await intern(reg,"/oidc/sub-sett",{sub,epost});
  const r = await intern(k,"/pakker/ny",{server,data:b,hash:await sha256hex(token)});
  if (!r.ok) return r;
  return json({kode:server+"."+sub+"."+token},200,{"cache-control":"no-store"});
}

async function pakkeApi(req, env, reg, server, op, svar) {
  if (req.method !== "POST") return svar({error:"method_not_allowed"},405);
  const pull = op === "pull";
  const bearer = req.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9]{32})\.([A-Za-z0-9]{48})$/);
  if (!pull && !bearer) return svar({error:"invalid_client"},401);
  const srv = pull ? await serverFraBasic(req,reg,server) :
    (await (await intern(reg,"/cloud/server-hent",{id:server})).json()).server;
  if (!srv || srv.kind !== "skjold-lab") return svar({error:"invalid_client"},401);
  let data;
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of req.body) {
      size += chunk.byteLength;
      if (size > (op === "config" ? 42000 : 2048)) return svar({error:"size"},413);
      chunks.push(chunk);
    }
    data = JSON.parse(await new Blob(chunks).text());
  } catch { return svar({error:"invalid_request"},400); }
  if (!data || typeof data !== "object" || Array.isArray(data)) return svar({error:"invalid_request"},400);
  const sub = pull ? data.sub : bearer[1];
  if (typeof sub !== "string" || !/^[a-zA-Z0-9]{32}$/.test(sub)) return svar({error:"invalid_subject"},403);
  const {epost} = await (await intern(reg,"/oidc/sub-hent",{sub})).json();
  if (!epost || (epost !== srv.eier && !(srv.medlemmer || []).some(x => x.epost === epost)) ||
      sub !== await oidcSub(env,epost) || (await kontoRolle(env,epost)).sperret ||
      (epost !== srv.eier && (await kontoRolle(env,srv.eier)).sperret)) return svar({error:"access_denied"},403);
  return intern(kontoStub(env,epost),"/pakker/"+op,{server,data,hash:pull ? null : await sha256hex(bearer[2])});
}

async function oppsettApi(env, epost, m, b, url) {
  if (url.searchParams.get("del") === "pakker") return pakkeOppsett(env, epost, m, b, url);
  if (b?.action === "pair" || b?.action === "select") return feil(400,"Ugyldig oppsett.");
  const reg = registerStub(env), k = kontoStub(env, epost);
  const alle = (await (await intern(reg, "/cloud/servere", { eier: epost })).json()).servere || [];
  if (m === "GET") {
    const servere = alle.filter(x => ["skjold-lab", "skjold-drive", "skjold-bilder"].includes(x.kind))
      .map(x => {
        let adresse = null;
        try {
          const u = new URL(x.urls?.remote);
          if (u.protocol === "https:" && !u.username && !u.password) adresse = u.origin + u.pathname;
        } catch { /* Lokal server uten offentlig adresse */ }
        return { id: x.id, navn: x.name, kind: x.kind, adresse, backup: x.helse?.backup_sist || null };
      });
    return json({ servere, post: await (await intern(k, "/finanspost/liste")).json() }, 200, { "cache-control": "no-store" });
  }
  const id = m === "DELETE" ? url.searchParams.get("server") : b?.server;
  if (!/^srv_[a-z0-9]+$/.test(id)) return feil(400, "Velg en server");
  if (m === "DELETE") return intern(k, "/finanspost/slett", { id });
  if (m !== "POST" || (id !== "srv_lokal" && !alle.some(x => x.id === id && x.kind === "skjold-lab"))) return feil(403, "Velg din egen Lab");
  const token = tilfeldig(48, ALFANUM);
  const r = await intern(k, "/finanspost/ny", { id, provider: b.provider, kinds: b.kinds, samtykke: b.samtykke, hash: await sha256hex(token) });
  if (!r.ok) return r;
  return json({ kode: id + "." + token }, 200, { "cache-control": "no-store" });
}

async function finanspostApi(req, env, reg, id, op, svar) {
  if (req.method !== "POST") return svar({ error: "method_not_allowed" }, 405);
  const pull = op === "pull";
  const token = req.headers.get("authorization")?.match(/^Bearer ([a-zA-Z0-9]{48})$/)?.[1];
  if (!pull && !token) return svar({ error: "invalid_client" }, 401);
  // Selvstendig Finans sjekker kun samtykke. Ingen bilag eller servernøkkel går via Lab.
  if (id === "srv_lokal") {
    const epost = req.headers.get("x-skjold-konto")?.trim().toLowerCase();
    if (pull || !epost || epost.length > 254 || !/^[^@\s]+@[^@\s]+$/.test(epost)) return svar({}, 401);
    const k = kontoStub(env, epost), hash = await sha256hex(token);
    if (!(await intern(k, "/finanspost/sjekk", { id, hash })).ok) return svar({}, 401);
    if ((await kontoRolle(env, epost)).sperret) return svar({}, 403);
    return intern(k, "/finanspost/inn", { id, hash, provider: req.headers.get("x-skjold-provider") });
  }
  const srv = pull ? await serverFraBasic(req, reg, id) : (await (await intern(reg, "/cloud/server-hent", { id })).json()).server;
  if (!srv) return svar({ error: "invalid_client" }, 401);
  if (srv.kind !== "skjold-lab" || (await kontoRolle(env, srv.eier)).sperret) return svar({ error: "access_denied" }, 403);
  const k = kontoStub(env, srv.eier);
  const hash = pull ? null : await sha256hex(token);
  if (!pull && !(await intern(k, "/finanspost/sjekk", { id, hash })).ok) return svar({ error: "invalid_client" }, 401);
  const maks = pull ? 8192 : 8 * 1024 * 1024 + 1024;
  let b, lengde = 0;
  try {
    const deler = [];
    for await (const del of req.body) {
      lengde += del.byteLength;
      if (lengde > maks) return svar({ error: "size" }, 413);
      deler.push(del);
    }
    b = JSON.parse(await new Blob(deler).text());
  } catch { return svar({ error: "invalid_request" }, 400); }
  if (!b || typeof b !== "object" || Array.isArray(b)) return svar({ error: "invalid_request" }, 400);
  if (pull && b?.sub !== await oidcSub(env, srv.eier)) return svar({ error: "consent_required" }, 403);
  return intern(k, "/finanspost/" + op, { ...b, id, hash });
}

async function cloudApi(req, env, url) {
  const p = url.pathname, reg = registerStub(env), iss = utsteder(env, url);
  const svar = (data, status = 200) => json(data, status, { "cache-control": "no-store" });
  if (p === "/api/cloud/pair/start" && req.method === "POST") {
    const ip = await sha256hex("skjold-ip:" + (req.headers.get("cf-connecting-ip") || "lokal"));
    const rl = await (await intern(reg, "/cloud/tell", { nokkel: "kp|" + ip, maks: KOBLE_MAKS_PER_TIME })).json();
    if (!rl.ok) return svar({ error: "slow_down", error_description: "for mange forsøk – prøv igjen om en time" }, 429);
    const sl = serverListe(await lesJson(req));
    if (sl.feil) return svar({ error: "invalid_request", error_description: sl.feil }, 400);
    const device_code = tilfeldig(40, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789");
    const kode = tilfeldig(4, KODE_TEGN) + "-" + tilfeldig(4, KODE_TEGN);
    const naa = Math.floor(Date.now() / 1000);
    // Feltene til den første serveren ligger også øverst, så koden ser ut som før for /koble og appene.
    await intern(reg, "/cloud/kobling-ny", { device_code, kode, data: { ...sl.liste[0], servere: sl.liste, flere: sl.flere, status: "venter", exp: naa + KOBLE_SEK, laget: naa, poll: 0,
      ip: req.headers.get("cf-connecting-ip") || "", land: (req.cf && req.cf.country) || "", by: (req.cf && req.cf.city) || "" } });
    // `servers` i svaret forteller serveren at lista ble forstått (en eldre Skjold Cloud svarer uten, og gir koden bare til feltene øverst).
    return svar({ device_code, user_code: kode, verification_uri: iss + "/koble", verification_uri_complete: iss + "/koble?kode=" + kode, expires_in: KOBLE_SEK, interval: KOBLE_INTERVALL,
      ...(sl.flere ? { servers: sl.liste.map((x) => ({ kind: x.kind, name: x.name, instance_id: x.instans || null })) } : {}) });
  }
  // Automatisk kobling: serveren har en koblingsnøkkel fra eieren (SKJOLD_CLOUD_KEY) og kobles med en gang, uten kode.
  // Med samme `instance_id` kobles den samme serveren på nytt (ny hemmelighet, samme navn på fjerntilgangen).
  if (p === "/api/cloud/pair/auto" && req.method === "POST") {
    const ip = await sha256hex("skjold-ip:" + (req.headers.get("cf-connecting-ip") || "lokal"));
    const rl = await (await intern(reg, "/cloud/tell", { nokkel: "ka|" + ip, maks: 60 })).json();
    if (!rl.ok) return svar({ error: "slow_down", error_description: "for mange forsøk – prøv igjen om en time" }, 429);
    const bearer = /^Bearer\s+(skk_[A-Za-z0-9]{20,80})$/.exec(req.headers.get("authorization") || "");
    const hash = bearer ? await sha256hex(bearer[1]) : "";
    const nokkel = hash ? (await (await intern(reg, "/cloud/autonokkel-hent", { hash })).json()).nokkel : null;
    if (!nokkel) return svar({ error: "invalid_client", error_description: "ukjent eller tilbaketrukket koblingsnøkkel" }, 401);
    const rolle = await kontoRolle(env, nokkel.eier);
    if (rolle.sperret) return svar({ error: "access_denied", error_description: "kontoen er sperret" }, 403);
    const sl = serverListe(await lesJson(req));
    if (sl.feil) return svar({ error: "invalid_request", error_description: sl.feil }, 400);
    const ut = [];
    for (const info of sl.liste) {
      const tidligere = info.instans ? (await (await intern(reg, "/cloud/server-instans", { eier: nokkel.eier, instans: info.instans, kind: info.kind })).json()).server : null;
      // Samme server igjen (f.eks. ny container eller ny innlogging): kobleServer flytter tunnelen og fjerner den gamle.
      const fjern = tilbyTunnel(env, rolle, info);
      const { svar: s2 } = await kobleServer(env, reg, iss, nokkel.eier, info, { fjern, navn: info.fjernValg.navn, provFlere: true }, tidligere);   // automatisk kobling skal ikke stoppe på et opptatt navn
      ut.push(sl.flere ? { kind: info.kind, instance_id: info.instans || null, ...s2 } : s2);
      await logg(env, "cloud_server_koblet", nokkel.eier, { ...kilde(req), tekst: info.name + " (automatisk, nøkkel «" + nokkel.navn + "»)" });
    }
    await intern(reg, "/cloud/autonokkel-brukt", { hash });
    return svar(sl.flere ? { servers: ut } : ut[0]);
  }
  if (p === "/api/cloud/pair/poll" && req.method === "POST") {
    const b = await lesJson(req);
    const r = await (await intern(reg, "/cloud/kobling-poll", { device_code: String(b.device_code || ""), intervall: KOBLE_INTERVALL })).json();
    if (r.svar) return svar(r.svar, 200);
    const status = r.error === "authorization_pending" ? 428 : r.error === "slow_down" ? 429 : 400;
    return svar({ error: r.error }, status);
  }
  // Auto-kobling mellom serverne på samme konto (naboer og tjenestetoken): egen blokk nederst i fila.
  // Google-megleren (Google Kalender med ett klikk): egen blokk lenger ned.
  const pakkeRute = /^\/api\/cloud\/servers\/(srv_[a-z0-9]+)\/mail\/packages\/(pull|inn|config)$/.exec(p);
  if (pakkeRute) return pakkeApi(req, env, reg, pakkeRute[1], pakkeRute[2], svar);
  const postRute = /^\/api\/cloud\/servers\/(srv_[a-z0-9]+)\/mail\/finance\/(pull|inn)$/.exec(p);
  if (postRute) return finanspostApi(req, env, reg, postRute[1], postRute[2], svar);
  const gm = /^\/api\/cloud\/servers\/(srv_[a-z0-9]+)\/google\/(start|claim|token|konto-token|gr_[a-z2-7]{16})$/.exec(p);
  if (gm) return googleApi(req, env, url, gm[1], gm[2]);
  const nabo = /^\/api\/cloud\/servers\/(srv_[a-z0-9]+)\/(naboer|tjenestetoken|boliger)$/.exec(p);
  if (nabo) return naboApi(req, env, iss, nabo[1], nabo[2], url);
  // Skjold-enhetene på kontoen for Skjold Musikk (utganger uten oppsett): egen blokk etter auto-koblingen.
  const oppsett = /^\/api\/cloud\/servers\/(srv_[a-z0-9]+)\/enhetsoppsett$/.exec(p);
  if (oppsett) return serverEnheter(req, env, iss, oppsett[1], null, null, null, true);
  const se = /^\/api\/cloud\/servers\/(srv_[a-z0-9]+)\/enheter(?:\/(st_[a-z2-7]+)\/([\w.%-]{1,200})(\/api\/[\w/.-]{1,100}))?$/.exec(p);
  if (se) return serverEnheter(req, env, iss, se[1], se[2], se[3], se[4]);
  const ks = /^\/api\/cloud\/servers\/(srv_[a-z0-9]+)\/kommando\/(kmd_[a-z0-9]+)$/.exec(p);
  if (ks) return kommandoSvar(req, env, reg, ks[1], ks[2], svar);
  const vs = /^\/api\/cloud\/servers\/(srv_[a-z0-9]+)\/varsel$/.exec(p);
  if (vs) return varselFraServer(req, env, reg, vs[1], svar);
  if (p === "/api/cloud/epost/del") return postDel(req, env, url, reg, svar);
  if (p === "/api/cloud/epost/tilbakestill") return postTilbakestill(req, env, reg, svar);
  if (p === "/api/cloud/epost/kalender") return postKalender(req, env, reg, svar);
  const m = /^\/api\/cloud\/servers\/(srv_[a-z0-9]+)(\/remote|\/members|\/app-lenker)?$/.exec(p);
  if (m) {
    const basic = /^Basic\s+(.+)$/i.exec(req.headers.get("authorization") || "");
    let id = "", hemmelighet = "";
    try { [id, hemmelighet] = basic ? atob(basic[1].trim()).split(":") : []; } catch { /* ugyldig */ }
    const hentet = await (await intern(reg, "/cloud/server-hent", { id: m[1], kommandoer: !m[2] && req.method === "PUT" })).json();
    const srv = hentet.server;
    if (!srv || id !== m[1] || !hemmelighet || !likTid(await sha256hex(hemmelighet), srv.hemmelighet)) {
      return new Response(JSON.stringify({ error: "invalid_client" }), { status: 401, headers: { "content-type": "application/json", "www-authenticate": 'Basic realm="Skjold Cloud"' } });
    }
    if (m[2] === "/app-lenker") {   // Apple Team ID og Android-fingeravtrykk fra Valhalla, så serveren ikke trenger dem i env
      if (req.method !== "GET") return svar({ error: "method_not_allowed" }, 405);
      return svar(appLenkerTilServer(await appLenker(env)));
    }
    if (m[2] === "/members") {   // brukerne som skal ha tilgang: eieren og dem eieren har delt med
      if (req.method !== "GET") return svar({ error: "method_not_allowed" }, 405);
      return svar(await medlemslisteHurtig(env, srv, iss));
    }
    if (m[2]) {   // fjerntilgang: på/av/bytt navn (bare når eieren er administrator)
      if (req.method !== "PUT") return svar({ error: "method_not_allowed" }, 405);
      const b = await lesJson(req);
      if (b.enabled) {
        if (!tunnelPa(env)) return svar({ error: "unavailable", error_description: "fjerntilgang er ikke satt opp i Skjold Cloud" }, 503);
        if (!(await kontoRolle(env, srv.eier)).valhalla) return svar({ error: "forbidden", error_description: "fjerntilgang er bare for administratorer" }, 403);
        const navn = tunnelNavnInn(srv.kind, b.name || srv.remote?.navn || tunnelnavnForslag(srv.kind, srv.name));
        if (srv.remote && srv.remote.enabled && srv.remote.navn !== navn) {   // nytt navn, samme tunnel og token
          try { await fjerntilgangNyttNavn(env, reg, srv, navn); } catch (e) { return svar({ error: "remote_failed", error_description: String(e.message || e) }, 400); }
          await intern(reg, "/cloud/server-lagre", { server: srv });
          await alleFliser(env, srv);
        }
        if (srv.remote && srv.remote.enabled && srv.remote.navn === navn) {
          const token = await cf(env, "GET", "/accounts/" + env.CF_ACCOUNT_ID + "/cfd_tunnel/" + srv.remote.tunnel_id + "/token");
          return svar(remoteSvar(srv.remote, token));
        }
        let token;
        try { token = await fjerntilgangPa(env, reg, srv, navn); } catch (e) { return svar({ error: "remote_failed", error_description: String(e.message || e) }, 400); }
        await intern(reg, "/cloud/server-lagre", { server: srv });
        await alleFliser(env, srv);
        await logg(env, "cloud_fjerntilgang_pa", srv.eier, { tekst: srv.name + " → " + srv.remote.hostname });
        return svar(remoteSvar(srv.remote, token));
      }
      await fjerntilgangAv(env, reg, srv);
      await intern(reg, "/cloud/server-lagre", { server: srv });
      await alleFliser(env, srv);
      await logg(env, "cloud_fjerntilgang_av", srv.eier, { tekst: srv.name });
      return svar(remoteSvar(srv.remote));
    }
    if (req.method === "PUT") {
      const inn = await lesJson(req);
      const info = serverInfo({ kind: srv.kind, ...inn });
      if (info.feil) return svar({ error: "invalid_request", error_description: info.feil }, 400);
      // Statussiden: diskplass og siste backup (valgfritt, se README «Statusside for alle boligene»)
      const helse = lesHelse(inn.helse);
      if (helse && helse.feil) return svar({ error: "invalid_request", error_description: helse.feil }, 400);
      // Oppdateringer med ett trykk: siste versjon og hva serveren kan (valgfritt, se README «Oppdateringer med ett trykk»)
      const oppd = lesOppdatering(inn.oppdatering, inn.latest_version);
      if (oppd && oppd.feil) return svar({ error: "invalid_request", error_description: oppd.feil }, 400);
      // Mangler serveren Skjold-adressen (koblet før Skjold Cloud kjente tjenesten, eller tunnelen feilet), og ber den om
      // adressen i hjerteslaget (`remote` uten enabled: false), lages tunnelen nå. Da slipper eieren å koble fra og til.
      // Svaret har `remote` med tunnel-tokenet. Servere som ikke sender `remote`, får ingen tunnel de ikke vet om.
      // Høyst ett forsøk i timen, så hjerteslagene ikke hamrer på Cloudflare når noe er galt (f.eks. opptatt navn).
      let nyttToken = null;
      const naaS = Math.floor(Date.now() / 1000);
      if (inn.remote && typeof inn.remote === "object" && !info.fjernValg.av && !(srv.remote && srv.remote.enabled)
        && naaS - Number((srv.remote && srv.remote.forsok) || 0) >= 3600 && tilbyTunnel(env, await kontoRolle(env, srv.eier), info)) {
        srv.port = info.port; srv.upstream = info.upstream;
        nyttToken = await fjerntilgangAuto(env, reg, srv, srv.eier, info.fjernValg.navn, true);
        if (nyttToken) await logg(env, "cloud_fjerntilgang_pa", srv.eier, { tekst: srv.name + " → " + srv.remote.hostname + " (hjerteslag)" });
        else srv.remote = { ...srv.remote, enabled: false, forsok: naaS };
      }
      // med fjerntilgang er tunneladressen den eksterne, og den må stå blant redirect-URI-ene
      const urls = srv.remote && srv.remote.enabled ? { ...info.urls, remote: srv.remote.url } : info.urls;
      if (srv.remote && srv.remote.enabled && info.redirect_uris.length && !info.redirect_uris.includes(callback(srv.remote.url))) info.redirect_uris.unshift(callback(srv.remote.url));
      const ny = { ...srv, name: info.name, version: info.version, urls, port: info.port, upstream: info.upstream, sist: Math.floor(Date.now() / 1000) };
      // Hvor ofte serveren melder seg: bare servere som sender hjerteslag jevnlig (høyst hvert 10. minutt), overvåkes.
      if (srv.sist && ny.sist > srv.sist) ny.intervall = ny.sist - srv.sist;
      if (helse) ny.helse = { ...helse, t: ny.sist };
      if (oppd) ny.oppdatering = { ...oppd, t: ny.sist };
      // Hvilken bolig serveren står i: samme offentlige IP (hash) som en Skjold Stack, eller navnet serveren melder selv.
      if (srv.kind !== "skjold-stack") {
        Object.assign(ny, await boligIp(req, ny.sist));
        if (info.bolig && info.bolig.navn) ny.boligNavn = info.bolig.navn; else delete ny.boligNavn;
      }
      // Stack per bolig: navnet og nettene fra Stack, og boligens offentlige IP (bare en hash) med tidspunkt, hver gang.
      if (srv.kind === "skjold-stack") ny.bolig = { ...flettBolig(srv.bolig, info.bolig), ...(await boligIp(req, ny.sist)) };
      // Flyttet serveren (ny port eller upstream, f.eks. fra Proxmox til Unraid), må tunnelen sende trafikken dit.
      // Ingress settes ellers bare når adressen lages, og da svarer adressen ikke etter flyttingen.
      const r = srv.remote;
      if (r && r.enabled && r.tunnel_id && tunnelPa(env) && (Number(r.port || srv.port || 7979) !== info.port || (srv.upstream || "127.0.0.1") !== info.upstream)) {
        try {
          await cf(env, "PUT", "/accounts/" + env.CF_ACCOUNT_ID + "/cfd_tunnel/" + r.tunnel_id + "/configurations", { config: { ingress: [{ hostname: r.hostname, service: "http://" + info.upstream + ":" + info.port }, { service: "http_status:404" }] } });
          ny.remote = { ...r, port: info.port };
        } catch (e) { console.log("ingress", String(e)); }
      }
      // Hjerteslaget kommer hvert 5. minutt fra hver server. Innloggingsappen og flisene i kontoene oppdateres bare når
      // noe de viser har endret seg (fingeravtrykk på serveren). Ellers ble det flere kall til Durable Objects per
      // hjerteslag, og gratiskvoten (forespørsler per døgn) ble brukt opp.
      const oidcFp = await sha256hex(JSON.stringify([info.name, info.redirect_uris, info.oidcValg || null, srv.client_id || ""]));
      const flisFp = await sha256hex(JSON.stringify([ny.name, ny.kind, ny.version, ny.urls, medlemmer(ny).map((x) => [x.epost, x.rolle])]));
      if (srv.oidcFp !== oidcFp) {
        const k = (await (await intern(reg, "/oidc/klient-hent", { id: srv.client_id })).json()).klient;
        if (k && (info.redirect_uris.length || info.oidcValg)) await intern(reg, "/oidc/klient-lagre", { klient: medOidcValg({ ...k, navn: info.name, redirects: info.redirect_uris.length ? info.redirect_uris : k.redirects }, info.oidcValg) });
      }
      if (srv.flisFp !== flisFp) await alleFliser(env, ny);
      // Fingeravtrykkene lagres sist, så det som feilet over, prøves igjen ved neste hjerteslag.
      ny.oidcFp = oidcFp; ny.flisFp = flisFp;
      // Serveren lagres bare når noe annet enn tidspunktene er endret, eller når det er gått minst 4 minutter.
      // Hjerteslag hvert 2. minutt gir da én skriving i stedet for to (overvåkingen tåler opptil 10 minutter).
      if (hjerteslagEndret(srv, ny) || !srv.intervall || ny.sist - (srv.sist || 0) >= HJERTESLAG_LAGRE_SEK) await intern(reg, "/cloud/server-lagre", { server: ny });
      // Kommandoene som venter (oppdater, rull tilbake). De sendes igjen til serveren svarer, så serveren må se bort fra id-er den har sett.
      const { kommandoer } = hentet.kommandoer ? await (await intern(reg, "/cloud/kommando-hent", { id: srv.id })).json() : { kommandoer: [] };
      return svar({ ok: true, server_id: srv.id, kommandoer, ...(ny.bolig ? { bolig: { id: ny.bolig.id, navn: boligNavn(ny) } } : {}),
        ...(nyttToken ? { remote: remoteSvar(ny.remote, nyttToken) } : {}) });
    }
    if (req.method === "DELETE") {
      await fjerntilgangAv(env, reg, srv);
      await intern(reg, "/cloud/server-slett", { id: srv.id });
      await intern(reg, "/google/server-slett", { server: srv.id });   // Google-koblingene til serveren
      if (srv.client_id) await intern(reg, "/oidc/klient-slett", { id: srv.client_id });
      await alleFliser(env, srv, true);
      await logg(env, "cloud_server_fjernet", srv.eier, { tekst: srv.name });
      return svar({ ok: true });
    }
    return svar({ error: "method_not_allowed" }, 405);
  }
  return feil(404, "finnes ikke");
}

/** /koble: skriv inn eller bekreft koden fra serveren, og koble den til kontoen. */
async function kobleSide(req, env, url, ctx) {
  const reg = registerStub(env), iss = utsteder(env, url);
  const q = req.method === "POST" ? new URLSearchParams(await req.text()) : url.searchParams;
  const epost = await bruker(req, env);
  if (!epost) return feilside("Logg inn på Skjold-hjem først, og prøv igjen.", 401);
  const rolle = await kontoRolle(env, epost);
  if (rolle.sperret) return feilside("Skjold-kontoen er sperret. Kontakt Skjold Lab.", 403);
  const okt = await hentOkt(req, env, epost, rolle, ctx);
  const medOkt = (r) => { if (okt.cookie) r.headers.append("set-cookie", okt.cookie); return r; };
  const kode = String(q.get("kode") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^(.{4})(.{4})$/, "$1-$2");
  if (!okt.bekreftet) {
    const neste = "/koble" + (kode ? "?kode=" + encodeURIComponent(kode) : "");
    return medOkt(html(side("Bekreft at det er deg", `<span class="m">SKJOLD CLOUD</span><h1>Bekreft at det er deg</h1><p>Kontoen din har totrinnsbekreftelse. Bekreft først, så kobler du til serveren.</p><a class="b" href="/konto/?neste=${encodeURIComponent(neste)}">Bekreft</a>`)));
  }
  const skjemaKode = (melding = "") => medOkt(html(side("Koble til Skjold Cloud", `<span class="m">SKJOLD CLOUD</span><h1>Koble til en server</h1>
<p>Skriv inn koden med åtte tegn som serveren viser, for eksempel i Skjold Media eller Skjold Backup under Innstillinger → Skjold Cloud.</p>${melding ? `<div class="feil" role="alert">ⓘ <span>${esc(melding)}</span></div>` : ""}
<form method="get" action="/koble" class="r kol"><input class="kode" name="kode" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD-EFGH" maxlength="9" aria-label="Koden fra serveren" autofocus required><button class="g">Fortsett</button></form>
<small>Har du mange servere? Lag en koblingsnøkkel under Skjold Cloud → «Koble servere automatisk», så kobler de seg til selv.</small>`)));
  if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(kode)) return skjemaKode(q.get("kode") ? "Koden har åtte tegn, for eksempel ABCD-EFGH." : "");
  const laast = await vernSjekk(env, req, { konto: epost, lag: (t) => html(side("Vent litt", `<span class="m">SKJOLD CLOUD</span><h1>Vent litt</h1><p>${esc(t)}</p>`), 429) });
  if (laast) return medOkt(laast);
  const k = (await (await intern(reg, "/cloud/kobling-kode", { kode })).json());
  const naa = Math.floor(Date.now() / 1000);
  if (!k.data || k.data.exp < naa) { await vernFeil(env, req, "koble", epost); return skjemaKode("Koden er ukjent eller utløpt. Be serveren om en ny kode."); }
  if (k.data.status !== "venter") return skjemaKode("Denne koden er allerede brukt.");
  const d = k.data, csrf = await oktSign(env, "koble|" + epost + "|" + kode + "|" + okt.sid);
  const liste = koblingServere(d), flere = liste.length > 1, navnAlle = koblingNavn(d);
  // Feltnavn per server: «fjern» og «navn» for én server (som før), «fjern0», «navn0» … for flere.
  const felt = (navn, i) => navn + (flere ? String(i) : "");
  // Tilgang til de andre serverne (backup.les): eieren velger dem her. Feltet heter «tilgang|<scope>» («tilgang0|…» for flere).
  const tFelt = (i, sc) => felt("tilgang", i) + "|" + sc;
  const egne = (await (await intern(reg, "/cloud/servere", { eier: epost })).json()).servere;
  const forrige = await Promise.all(liste.map((x) => forrigeServer(reg, epost, x)));
  if (req.method === "POST") {
    const opphav = skjemaOpphav(req);
    if ((opphav ? opphav !== url.origin : /^(cross-site|same-site)$/i.test(req.headers.get("sec-fetch-site") || "")) || !likTid(q.get("csrf") || "", csrf)) return feilside("Skjemaet var utløpt. Prøv igjen.", 403);
    if (q.get("svar") !== "ja") {
      await kobleBeslutt(env, req, reg, iss, epost, k.device_code, d, false);
      return medOkt(html(side("Avvist", `<span class="m">SKJOLD CLOUD</span><h1>Avvist</h1><p>«${esc(navnAlle)}» ble ikke koblet til kontoen din.</p><a class="b" href="/cloud">Til Skjold Cloud</a>`)));
    }
    const tilgang = liste.map((x, i) => {
      const sc = valgteScopes(x.kind);
      if (!sc.length) return undefined;
      return Object.fromEntries(sc.map((s) => { const v = q.getAll(tFelt(i, s)); return [s, v.includes("*") ? "*" : rensTilgang(v, egne, forrige[i] && forrige[i].id)]; }));
    });
    const r = await kobleBeslutt(env, req, reg, iss, epost, k.device_code, d, true, {
      fjern: liste.map((x, i) => tilbyTunnel(env, rolle, x) && q.get(felt("fjern", i)) === "1"), navn: liste.map((x, i) => q.get(felt("navn", i))), tilgang });
    const tunnelTekst = ({ srv }) => srv.remote.enabled ? ` ${flere ? esc(srv.name) : "Den"} blir nådd på <b style="color:#f2f2ee">${esc(srv.remote.hostname)}</b> om et minutt.` : srv.remote.feil ? ` Fjerntilgang ble ikke slått på${flere ? " for " + esc(srv.name) : ""}: ${esc(srv.remote.feil)}` : "";
    const innlogging = r.some((x) => x.oidcSvar);
    const tittel = flere ? `${liste.length} servere er koblet til` : `«${esc(d.name)}» er koblet til`;
    return medOkt(html(side("Koblet til", `<span class="m">SKJOLD CLOUD</span><h1>${tittel}</h1>${flere ? `<ul>${liste.map((x) => `<li>${esc(x.name)}</li>`).join("")}</ul>` : ""}<p>${flere ? "Serverne fyller" : "Serveren fyller"} inn resten selv om noen sekunder.${innlogging ? " Du kan logge inn på den med Skjold-kontoen." : ""}${r.map(tunnelTekst).join("")}</p><a class="b" href="/cloud">Til Skjold Cloud</a>`)));
  }
  const fra = [d.by, d.land].filter(Boolean).join(", ") || d.ip;
  // Typen er det serveren sier om seg selv. Gir typen tjenestetoken til andre servere (f.eks. Backup), sies det tydelig.
  // Scopes som gjelder alle typer (backup.les) velger eieren selv under (tilgangValg); de andre står i advarselen.
  const andre = [...new Set(Object.entries(TJENESTE_SCOPES).filter(([sc, s]) => !VALGTE_SCOPES.includes(sc) && liste.some((x) => s.fra.includes(x.kind))).map(([, s]) => s.tekst))];
  // Er serveren koblet før (samme instans), foreslås navnet tunnelen har nå, så adressen blir den samme.
  const navnNa = (x, i) => { const r = forrige[i] && forrige[i].remote; return r && r.enabled && r.navn ? (r.navn === KORT ? tunnelPrefiks(x.kind) : r.navn) : ""; };
  const tunnelValg = (x, i) => {
    const sfx = flere ? String(i) : "";
    return `<label style="display:flex;flex-direction:column;gap:8px;padding:14px;border-radius:14px;background:#101011;border:1px solid #2e2e30"><span style="display:flex;gap:10px;align-items:center"><input type="checkbox" name="${felt("fjern", i)}" value="1" checked form="koble" style="width:18px;height:18px;accent-color:#f0c46a"><b>Slå på fjerntilgang${flere ? " for " + esc(x.name) : ""}</b></span>
<small>Skjold Cloud lager en sikker tunnel, så serveren nås utenfor hjemmet uten å åpne porter.${rolle.eier ? ` Skriv «${esc(tunnelPrefiks(x.kind))}» for den korte adressen ${esc(tunnelPrefiks(x.kind))}.${esc(tunnelSone(env))}.` : ""}</small>
<span style="display:flex;align-items:center;gap:4px;font:13px 'IBM Plex Mono',monospace;color:#a9a9a3">Navn: <input id="tnavn${sfx}" name="${felt("navn", i)}" form="koble" value="${esc(x.fjernValg?.navn || navnNa(x, i) || (rolle.eier ? tunnelPrefiks(x.kind) : tunnelnavnForslag(x.kind, x.name)))}" maxlength="30" pattern="[a-z0-9-]{3,30}" style="width:9.5em;height:32px;border-radius:8px;border:1px solid #2e2e30;background:#0b0b0c;color:#f2f2ee;font:inherit;padding:0 8px"></span>
<span style="font:13px 'IBM Plex Mono',monospace;color:#f2f2ee">Adresse: <b id="tadr${sfx}"></b></span>
<script>(()=>{const p=${JSON.stringify(tunnelPrefiks(x.kind))},z=${JSON.stringify(tunnelSone(env))},s=${JSON.stringify(x.fjernValg?.sti || "")},i=document.getElementById("tnavn${sfx}"),a=document.getElementById("tadr${sfx}");
const v=()=>{const n=(i.value||"").toLowerCase().trim();a.textContent="https://"+(n===p||n==="@"?p:p+"-"+n)+"."+z+s};i.addEventListener("input",v);v()})()</script></label>`;
  };
  // Eieren velger hvilke servere denne serveren (f.eks. Skjold Backup) kan lese. Uten hake: ingen.
  const tilgangValg = (x, i) => valgteScopes(x.kind).map((sc) => {
    const f = forrige[i], før = f ? (arvetTilgang(env, f) ? "*" : (f.tilgang && f.tilgang[sc]) || []) : null;
    const andreServere = egne.filter((y) => !f || y.id !== f.id);
    const på = (id) => før === null ? true : før === "*" || før.includes(id);
    const boks = (verdi, tekst, hake, liten = "") => `<label style="display:flex;gap:10px;align-items:flex-start"><input type="checkbox" name="${esc(tFelt(i, sc))}" value="${esc(verdi)}"${hake ? " checked" : ""} form="koble" style="width:18px;height:18px;margin-top:2px;accent-color:#f0c46a"><span>${tekst}${liten ? `<br><small>${liten}</small>` : ""}</span></label>`;
    return `<fieldset style="display:flex;flex-direction:column;gap:10px;padding:14px;border-radius:14px;background:#101011;border:1px solid #6b5420;margin:12px 0"><legend style="padding:0 6px;color:#f0c46a"><b>${esc(servertype(x.kind)?.navn || x.kind)} kan ${esc(TJENESTE_SCOPES[sc].tekst)} fra de andre serverne dine du haker av:</b></legend>
${andreServere.map((y) => boks(y.id, esc(y.name || y.kind), på(y.id), esc(servertype(y.kind)?.navn || y.kind))).join("\n") || "<small>Du har ingen andre servere koblet til ennå.</small>"}
${boks("*", "Også servere jeg kobler til senere", før === "*", "Uten denne haken velger du nye servere under Skjold Cloud → Koblede servere.")}
<small>Bare servere du haker av her. Du kan endre det senere under Skjold Cloud → Koblede servere.</small></fieldset>`;
  }).join("");
  const omServer = (x, i) => {
    const adr = [x.urls.remote, ...x.urls.local].filter(Boolean).map((u) => `<li>${esc(u)}</li>`).join("");
    const linje = esc(servertype(x.kind)?.navn || x.kind) + (x.version ? " " + esc(x.version) : "");
    return (flere ? `<h2 style="margin:18px 0 4px;font-size:18px">${esc(x.name)}</h2><p>${linje}</p>` : `<p>${linje}${fra ? " · ba om koden fra " + esc(fra) : ""}</p>`)
      + (adr ? `<ul>${adr}</ul>` : "") + (tilbyTunnel(env, rolle, x) ? tunnelValg(x, i) : "") + tilgangValg(x, i);
  };
  const innlogging = liste.some((x) => x.redirect_uris.length);
  return medOkt(html(side("Koble til Skjold Cloud", `<span class="m">SKJOLD CLOUD · ${esc(kode)}</span><h1>${flere ? `Koble ${liste.length} servere til kontoen din?` : `Koble «${esc(d.name)}» til kontoen din?`}</h1>
${flere ? `<p>Én godkjenning kobler alle${fra ? " · ba om koden fra " + esc(fra) : ""}.</p>` : ""}${liste.map(omServer).join("\n")}
${andre.length ? `<p style="color:#f0c46a">Serveren kan også få tilgang til de andre serverne dine i Skjold Cloud: ${esc(andre.join(", "))}.</p>` : ""}
<small>${flere ? "Serverne får hver sin nøkkel" : "Serveren får en egen nøkkel"}${innlogging ? ", du kan logge inn med Skjold-kontoen," : ""} og vises i Skjold Cloud. ${flere ? "De får" : "Den får"} ikke tilgang til hjemmene eller enhetene dine. Koble bare til servere du kjenner.</small>
<form id="koble" method="post" action="/koble" class="r"><input type="hidden" name="kode" value="${esc(kode)}"><input type="hidden" name="csrf" value="${esc(csrf)}"><button name="svar" value="nei">Avvis</button><button class="g" name="svar" value="ja">Koble til${flere ? " alle" : ""}</button></form>`)));
}

/** Svaret på en kode fra en server: avvis, eller koble den til (fra /koble og fra appene via /oauth/app/koble). */
async function kobleBeslutt(env, req, reg, iss, epost, device_code, d, ja, valg = {}) {
  const fra = valg.kilde ? " (fra " + valg.kilde + ")" : "";
  if (!ja) {
    await intern(reg, "/cloud/kobling-sett", { device_code, data: { ...d, status: "avvist" } });
    await logg(env, "cloud_kobling_avvist", epost, { tekst: koblingNavn(d) + fra });
    return [];
  }
  // Én godkjenning kobler alle serverne i koden. valg.fjern og valg.navn er lister (én per server).
  const ut = [];
  for (const [i, x] of koblingServere(d).entries()) {
    // Samme instans koblet før (med kode eller nøkkel): den gamle byttes ut, og tunnelen flyttes over.
    const tidligere = await forrigeServer(reg, epost, x);
    ut.push({ ...(await kobleServer(env, reg, iss, epost, x, { fjern: !!(valg.fjern && valg.fjern[i]), navn: valg.navn && valg.navn[i], tilgang: valg.tilgang && valg.tilgang[i] }, tidligere)), info: x });
    await logg(env, "cloud_server_koblet", epost, { ...kilde(req), tekst: x.name + fra });
  }
  // Svaret serveren henter med poll: som før for én server, og {servers: [...]} når den ba om flere med `servers`.
  const svarUt = d.flere ? { servers: ut.map((r) => ({ kind: r.info.kind, instance_id: r.info.instans || null, ...r.svar })) } : ut[0].svar;
  await intern(reg, "/cloud/kobling-sett", { device_code, data: { ...d, status: "godkjent", svar: svarUt } });
  return ut;
}

/** Godkjenn en server for kontoen: nøkkel, innloggingsapp (OIDC), fjerntilgang og flis i Skjold Cloud. Brukes av
 * /koble (kode) og /api/cloud/pair/auto (koblingsnøkkel). `tidligere` er en server som kobles på nytt (samme instans). */
async function kobleServer(env, reg, iss, epost, d, valg = {}, tidligere = null) {
  const naa = Math.floor(Date.now() / 1000);
  const server_secret = "sks_" + tilfeldig(40, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789");
  const srv = { id: "srv_" + tilfeldig(16, "abcdefghijklmnopqrstuvwxyz0123456789"), eier: epost, kind: d.kind, name: d.name, version: d.version, urls: d.urls,
    hemmelighet: await sha256hex(server_secret), laget: naa, sist: naa, client_id: "", port: d.port || 7979, upstream: d.upstream || "127.0.0.1", remote: { enabled: false },
    ...(d.instans ? { instans: d.instans } : {}), ...(d.fjernValg && d.fjernValg.sti ? { sti: d.fjernValg.sti } : {}) };
  // Tilgang til de andre serverne (backup.les): det eieren valgte på /koble, ellers det samme som før (samme server koblet
  // på nytt), ellers ingen. En server som kobles automatisk, får ikke tilgang før eieren velger.
  if (valg.tilgang) srv.tilgang = valg.tilgang;
  else if (tidligere) { if (tidligere.tilgang) srv.tilgang = tidligere.tilgang; }
  else srv.tilgang = {};
  // Ved flytting av samme kalender følger også delingen med. forrigeServer
  // krever samme eier, tjenestetype og instans-id.
  if (tidligere?.medlemmer?.length && d.kind === "skjold-kalender") srv.medlemmer = tidligere.medlemmer;
  // Stack per bolig: boligen (id, navn fra Cloud, standard, offentlig IP) følger med når samme Stack kobles på nytt.
  if (d.kind === "skjold-stack") srv.bolig = flettBolig(tidligere && tidligere.bolig, d.bolig);
  // Kobles samme server på nytt, flyttes tunnelen over (samme adresse, DNS og tunnel), så adressen virker hele tiden.
  // Bare hvis det feiler, slettes den gamle tunnelen og en ny lages under (med samme navn).
  let tunnelToken = null, flyttet = false;
  const gmlRemote = tidligere && tidligere.remote && tidligere.remote.enabled ? tidligere.remote : null;
  if (gmlRemote) {
    if (valg.fjern) {
      try { tunnelToken = await fjerntilgangFlytt(env, reg, tidligere, srv); flyttet = true; }
      catch (e) { console.log("tunnel-flytt", String(e.message || e)); }
    }
    if (!flyttet) {
      if (!valg.navn) valg = { ...valg, navn: gmlRemote.navn };
      await fjerntilgangAv(env, reg, tidligere);
    }
  }
  let oidcSvar = null;
  if (d.redirect_uris.length) {
    // Adressen til den flyttede tunnelen må stå blant redirect-URI-ene, ellers virker ikke «Logg inn med Skjold» der.
    if (flyttet && !d.redirect_uris.includes(callback(srv.remote.url))) d = { ...d, redirect_uris: [callback(srv.remote.url), ...d.redirect_uris].slice(0, MAKS_REDIRECTS) };
    const client_secret = "skh_" + tilfeldig(40, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789");
    const klient = medOidcValg({ id: "skjold_" + tilfeldig(16, "abcdefghijklmnopqrstuvwxyz0123456789"), navn: d.name, eier: epost, redirects: d.redirect_uris,
      hemmelighet: await sha256hex(client_secret), opprettet: naa, server: srv.id }, d.oidcValg);
    await intern(reg, "/oidc/klient-lagre", { klient });
    await intern(reg, "/oidc/samtykke-sett", { epost, klient: klient.id, ja: true, scopes: ["openid", "profile", "email"] });
    srv.client_id = klient.id;
    oidcSvar = { issuer: iss, client_id: klient.id, client_secret };
  }
  // Fjerntilgang (administratorer): tunnel og <prefiks>-<navn>.<sone> (media-, skriv-, notat- …). Feiler den, kobles serveren likevel – uten tunnel.
  if (flyttet) {
    // Ba serveren om et annet navn enn det tunnelen har, byttes navnet (samme tunnel og token).
    const onsket = valg.navn ? tunnelNavnInn(d.kind, valg.navn) : "";
    if (onsket && onsket !== srv.remote.navn) {
      try { await fjerntilgangNyttNavn(env, reg, srv, onsket); } catch (e) { console.log("tunnel-navn", String(e.message || e)); }
    }
  } else if (valg.fjern) {
    tunnelToken = await fjerntilgangAuto(env, reg, srv, epost, valg.navn, valg.provFlere);
  }
  await intern(reg, "/cloud/server-lagre", { server: srv });
  await alleFliser(env, srv);
  if (tidligere) {   // den gamle koblingen fjernes (tunnelen er flyttet eller slettet over)
    await intern(reg, "/cloud/server-slett", { id: tidligere.id });
    if (tidligere.client_id) await intern(reg, "/oidc/klient-slett", { id: tidligere.client_id });
    await alleFliser(env, tidligere, true);
    await intern(reg, "/google/server-flytt", { fra: tidligere.id, til: srv.id });   // Google-koblingene følger med
    await tilgangFlytt(reg, epost, tidligere.id, srv.id);   // og eierens valg (f.eks. Backup leser denne serveren)
  }
  const sub = await oidcSub(env, epost);
  await intern(reg, "/oidc/sub-sett", { sub, epost });
  const konto = await oidcClaims(env, epost, sub, iss, ["profile", "email"]);
  if (!tidligere) await sikkerhetsVarsel(env, iss, epost, { tittel: "Ny server koblet til Skjold-kontoen",
    tekst: `${String(d.name || "Server").slice(0, 60)} (${servertype(d.kind)?.navn || String(d.kind || "ukjent type").slice(0, 40)}) kan nå bruke «Logg inn med Skjold» og fjerntilgang.`
      + (valgteScopes(d.kind).length && !Object.keys(srv.tilgang || {}).length ? " Den kan ikke lese de andre serverne dine før du velger dem under Skjold Cloud → Koblede servere." : "") });
  return { srv, oidcSvar, svar: { server_id: srv.id, server_secret, oidc: oidcSvar, account: { sub, email: konto.email, name: konto.name, picture: konto.picture || null }, remote: remoteSvar(srv.remote, tunnelToken) } };
}

/** Serveren med samme instans (samme eier og type) som er koblet fra før, eller null. */
/** Samme server koblet på nytt får ny id: bytt id-en i eierens valg på de andre serverne. */
async function tilgangFlytt(reg, epost, fra, til) {
  const egne = (await (await intern(reg, "/cloud/servere", { eier: epost })).json()).servere;
  for (const x of egne) {
    if (!x.tilgang) continue;
    let endret = false;
    for (const [sc, v] of Object.entries(x.tilgang)) if (Array.isArray(v) && v.includes(fra)) { x.tilgang[sc] = [...new Set(v.map((y) => y === fra ? til : y))]; endret = true; }
    if (endret) await intern(reg, "/cloud/server-lagre", { server: x });
  }
}
async function forrigeServer(reg, epost, x) {
  if (!x.instans) return null;
  return (await (await intern(reg, "/cloud/server-instans", { eier: epost, instans: x.instans, kind: x.kind })).json()).server || null;
}

/** Registeret: koblingene (kode ↔ device_code), serverne og tellere. */
async function cloudRegister(st, sti, b) {
  const naa = Math.floor(Date.now() / 1000);
  if (sti === "/cloud/tell") {
    // vindu (sekunder, standard én time) og antall (standard 1) er valgfrie; uten dem er nøkkelen og tellingen som før.
    const vindu = Number(b.vindu) > 0 ? Math.floor(Number(b.vindu)) : 3600, antall = Number(b.antall) > 0 ? Math.floor(Number(b.antall)) : 1;
    const k = "rl:" + b.nokkel + "|" + (vindu === 3600 ? "" : vindu + ":") + Math.floor(naa / vindu), n = ((await st.get(k)) || 0) + antall;
    await st.put(k, n);
    return json({ ok: n <= b.maks });
  }
  if (sti === "/cloud/kobling-ny") {
    await st.put("cp:" + b.device_code, { ...b.data, kode: b.kode });
    await st.put("cu:" + b.kode, b.device_code);
    for (const [k, v] of await st.list({ prefix: "cp:", limit: 200 })) if (v.exp < naa - 600) { await st.delete(k); await st.delete("cu:" + v.kode); }
    return json({ ok: true });
  }
  if (sti === "/cloud/kobling-kode") {
    const device_code = await st.get("cu:" + String(b.kode || ""));
    return json({ device_code: device_code || null, data: device_code ? (await st.get("cp:" + device_code)) || null : null });
  }
  if (sti === "/cloud/kobling-sett") { await st.put("cp:" + b.device_code, b.data); return json({ ok: true }); }
  if (sti === "/cloud/kobling-poll") {
    const k = "cp:" + String(b.device_code || ""), d = await st.get(k);
    if (!d) return json({ error: "expired_token" });
    if (d.exp < naa && d.status !== "godkjent") { await st.delete(k); await st.delete("cu:" + d.kode); return json({ error: "expired_token" }); }
    if (d.status === "avvist") { await st.delete(k); await st.delete("cu:" + d.kode); return json({ error: "access_denied" }); }
    if (d.status === "godkjent") { await st.delete(k); await st.delete("cu:" + d.kode); return json({ svar: d.svar }); }   // én gang
    const sen = Date.now() - (d.poll || 0) < (b.intervall - 0.5) * 1000;
    await st.put(k, { ...d, poll: Date.now() });
    return json({ error: sen ? "slow_down" : "authorization_pending" });
  }
  if (sti === "/cloud/tunnelnavn") {   // reserver navnet for serveren (unikt)
    const k = "tn:" + b.navn, hvem = await st.get(k);
    if (hvem && hvem !== b.server) return json({ ok: false });
    await st.put(k, b.server);
    return json({ ok: true });
  }
  if (sti === "/cloud/tunnelnavn-flytt") {   // navnet følger serveren når den kobles på nytt (samme instans)
    const k = "tn:" + b.navn, hvem = await st.get(k);
    if (hvem && hvem !== b.fra && hvem !== b.til) return json({ ok: false });
    await st.put(k, b.til);
    return json({ ok: true });
  }
  if (sti === "/cloud/tunnelnavn-fri") { if ((await st.get("tn:" + b.navn)) === b.server) await st.delete("tn:" + b.navn); return json({ ok: true }); }
  // Koblingsnøkler (automatisk kobling): bare SHA-256 av nøkkelen lagres.
  if (sti === "/cloud/autonokkel-ny") { await st.put("ak:" + b.hash, b.nokkel); return json({ ok: true }); }
  if (sti === "/cloud/autonokkel-hent") return json({ nokkel: (await st.get("ak:" + String(b.hash || ""))) || null });
  if (sti === "/cloud/autonokkel-brukt") { const n = await st.get("ak:" + b.hash); if (n) await st.put("ak:" + b.hash, { ...n, sist: Math.floor(Date.now() / 1000), antall: (n.antall || 0) + 1 }); return json({ ok: true }); }
  if (sti === "/cloud/autonokler") return json({ nokler: [...(await st.list({ prefix: "ak:" })).entries()].filter(([, n]) => n.eier === b.eier).map(([k, n]) => ({ ...n, hash: k.slice(3) })).sort((a, x) => a.laget - x.laget) });
  if (sti === "/cloud/autonokkel-slett") {
    for (const [k, n] of await st.list({ prefix: "ak:" })) if (n.eier === b.eier && n.id === b.id) { await st.delete(k); return json({ ok: true }); }
    return json({ ok: false });
  }
  if (sti === "/cloud/server-instans") return json({ server: [...(await st.list({ prefix: "sv:" })).values()].find((x) => x.eier === b.eier && x.instans && x.instans === b.instans && x.kind === b.kind) || null });
  if (sti === "/cloud/servere") return json({ servere: [...(await st.list({ prefix: "sv:" })).values()].filter((x) => x.eier === b.eier).sort((a, x) => a.laget - x.laget) });
  if (sti === "/cloud/servere-alle") return json({ servere: [...(await st.list({ prefix: "sv:" })).values()] });
  if (sti === "/cloud/servere-for") {   // serverne kontoen eier eller er medlem av
    const e = String(b.epost || "").toLowerCase();
    return json({ servere: [...(await st.list({ prefix: "sv:" })).values()].filter((x) => x.eier === e || (x.medlemmer || []).some((m) => m.epost === e)).sort((a, x) => a.laget - x.laget) });
  }
  if (sti === "/cloud/server-hent") {
    const server = (await st.get("sv:" + String(b.id || ""))) || null;
    if (!b.kommandoer) return json({ server });
    // Hjerteslaget: si også om det venter kommandoer, så køen bare hentes (og merkes sendt) når det finnes noe.
    const ko = (await st.get("kq:" + String(b.id || ""))) || [];
    return json({ server, kommandoer: ko.some((x) => x.status === "venter" || x.status === "sendt") });
  }
  if (sti === "/cloud/server-lagre") { await st.put("sv:" + b.server.id, b.server); return json({ ok: true }); }
  if (sti.startsWith("/cloud/kommando")) { const r = await kommandoRegister(st, sti, b, naa); if (r) return r; }
  // Kontoer med varsler som venter på e-postsammendraget
  if (sti === "/cloud/varsel-post") { await st.put("vp:" + b.epost, (await st.get("vp:" + b.epost)) || naa); return json({ ok: true }); }
  if (sti === "/cloud/varsel-post-liste") return json({ kontoer: [...(await st.list({ prefix: "vp:", limit: 500 })).keys()].map((k) => k.slice(3)) });
  if (sti === "/cloud/varsel-post-ferdig") { await st.delete("vp:" + b.epost); return json({ ok: true }); }
  if (sti === "/cloud/server-slett") { await st.delete(["sv:" + b.id, "ts:" + b.id, "kq:" + b.id]); return json({ ok: true }); }
  // Statussiden: tunnelsjekken og varselstatusen fra cron, per server
  if (sti === "/cloud/status-hent") {
    const ider = (b.ider || []).slice(0, 500).map((x) => "ts:" + x), ut = {};
    for (let i = 0; i < ider.length; i += 128) for (const [k, v] of await st.get(ider.slice(i, i + 128))) ut[k.slice(3)] = v;
    return json({ status: ut });
  }
  if (sti === "/cloud/status-sett") { await st.put("ts:" + b.id, b.status); return json({ ok: true }); }
  // Valhalla: alle servere og koblingsnøkler på tvers av kontoene (hashene av nøklene blir i registeret)
  if (sti === "/cloud/alle-servere") return json({ servere: [...(await st.list({ prefix: "sv:" })).values()] });
  if (sti === "/cloud/alle-autonokler") return json({ nokler: [...(await st.list({ prefix: "ak:" })).values()] });
  if (sti === "/cloud/autonokkel-slett-id") {
    for (const [k, n] of await st.list({ prefix: "ak:" })) if (n.id === b.id) { await st.delete(k); return json({ ok: true, nokkel: n }); }
    return json({ ok: false });
  }
  // Skjold Post: mottakere som har meldt seg av delings-e-poster (bare SHA-256 av adressen lagres)
  if (sti === "/cloud/post-avmeld") { await st.put("pa:" + b.hash, naa); return json({ ok: true }); }
  if (sti === "/cloud/post-avmeldt") return json({ avmeldt: !!(await st.get("pa:" + String(b.hash || ""))) });
  return null;
}

// ---------- Skjold Cloud: automatisk fjerntilgang (Cloudflare Tunnel + media-<navn>.<sone>) ----------
// Bare for tjenesteeieren og Valhalla-administratorer. Krever CF_API_TOKEN (Account › Cloudflare Tunnel: Edit og
// Zone › DNS: Edit) og CF_ACCOUNT_ID; sonen er MEDIA_TUNNEL_ZONE (standard skjold-lab.com). Serveren kjører cloudflared
// med tokenet og blir nådd på https://<prefiks>-<navn>.<sone>, f.eks. media-hjemme eller skriv-hjemme (første nivå, så
// Universal SSL dekker det). Prefikset kommer fra tjenesten (TUNNEL_PREFIKS).
const RESERVERT = new Set(["www", "hjem", "api", "admin", "mail", "cloud", "konto", "valhalla", "flasher", "skjold", "media", "musikk", "status",
  "docs", "app", "apps", "dev", "test", "ftp", "smtp", "imap", "ns1", "ns2", "login", "auth", "id", "support", "lab", "styring"]);
const tunnelPa = (env) => !!(env.CF_API_TOKEN && env.CF_ACCOUNT_ID && tunnelSone(env));
const tunnelSone = (env) => String(env.MEDIA_TUNNEL_ZONE || env.PASSKEY_RP_ID || "").toLowerCase();
/** Prefikset i adressen per tjeneste: media-<navn>, skriv-<navn> … Tjenester som ikke står her, får ikke tunnel. */
const TUNNEL_PREFIKS = { "skjold-media": "media", "skjold-skriv": "skriv", "skjold-notat": "notat", "skjold-bilder": "bilder",
  "skjold-musikk": "musikk", "skjold-stack": "stack", "skjold-drive": "drive", "skjold-backup": "backup",
  "skjold-kontor": "kontor", "skjold-lab": "lab", "skjold-kalender": "kalender", "skjold-finans": "finans", "skjold-glimt": "glimt",
  "skjold-torden": "torden", "skjold-huske": "huske" };
/** Prefikset for en tjeneste, eller "" når den ikke kan få tunnel. En ny Skjold-tjeneste som ikke står over ennå
 * (kind «skjold-<ord>»), får <ord> som prefiks (skjold-torden → torden), så lenge ordet ikke er reservert. Før falt
 * slike tilbake til «media» eller fikk ingen adresse. */
function tunnelPrefiksFor(kind) {
  if (TUNNEL_PREFIKS[kind]) return TUNNEL_PREFIKS[kind];
  const ord = /^skjold-([a-z][a-z0-9]{2,19})$/.exec(String(kind || ""));
  return ord && kind !== "skjold-enhet" && !RESERVERT.has(ord[1]) && !Object.values(TUNNEL_PREFIKS).includes(ord[1]) ? ord[1] : "";
}
const tunnelPrefiks = (kind) => tunnelPrefiksFor(kind) || "media";
/** Det korte navnet («@»): bare prefikset, f.eks. musikk.skjold-lab.com. Forbeholdt tjenesteeieren (OWNER_EMAILS). */
const KORT = "@";
const tunnelVert = (env, navn, kind) => (navn === KORT ? tunnelPrefiks(kind) : tunnelPrefiks(kind) + "-" + navn) + "." + tunnelSone(env);
/** Nøkkelen navnet reserveres under. Skjold Media beholder den gamle (bare navnet), så eksisterende navn gjelder fortsatt. */
const tunnelNokkel = (kind, navn) => (navn === KORT ? "kort/" + tunnelPrefiks(kind) : tunnelPrefiks(kind) === "media" ? navn : tunnelPrefiks(kind) + "/" + navn);
/** Gjør om ønsket navn: tomt eller lik prefikset («musikk» for Musikk) betyr det korte navnet. */
const tunnelNavnInn = (kind, navn) => { const n = String(navn || "").toLowerCase().trim(); return n === KORT || n === tunnelPrefiks(kind) ? KORT : n; };
/** Forslag til navn ut fra servernavnet: små bokstaver, a–z, 0–9 og bindestrek. */
const navnForslag = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/æ/g, "ae").replace(/ø/g, "o").replace(/å/g, "a")
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "server";
/** Navneforslag for adressen uten ord som allerede står i prefikset: «Skjold Skriv hjemme» → «hjemme» (skriv-hjemme). */
const tunnelnavnForslag = (kind, navn) => {
  const bort = new Set(["skjold", tunnelPrefiks(kind), ...String(tunnelPrefiksFor(kind) ? servertype(kind)?.navn || "" : "").toLowerCase().split(/\s+/)]);
  const ord = navnForslag(navn).split("-").filter((o) => o && !bort.has(o));
  const n = ord.join("-").slice(0, 30).replace(/-+$/, "");
  return n.length >= 3 ? n : "hjemme";
};
const gyldigTunnelnavn = (n) => /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/.test(n) && !n.includes("--") && !RESERVERT.has(n);

async function cf(env, metode, sti, kropp) {
  const r = await fetch("https://api.cloudflare.com/client/v4" + sti, { method: metode,
    headers: { authorization: "Bearer " + env.CF_API_TOKEN, ...(kropp ? { "content-type": "application/json" } : {}) }, body: kropp ? JSON.stringify(kropp) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.success === false) throw new Error("Cloudflare: " + ((j.errors || []).map((e) => e.message).join(", ") || "HTTP " + r.status));
  return j.result;
}
let CF_SONE = null;
async function cfSone(env) {
  if (CF_SONE && CF_SONE.navn === tunnelSone(env)) return CF_SONE.id;
  const z = await cf(env, "GET", "/zones?name=" + encodeURIComponent(tunnelSone(env)));
  if (!z || !z[0]) throw new Error("fant ikke sonen " + tunnelSone(env) + " i Cloudflare-kontoen");
  CF_SONE = { navn: tunnelSone(env), id: z[0].id };
  return CF_SONE.id;
}
/** Lag tunnel, ingress, DNS og hent token. Gir remote-objektet (med token) til serveren. */
async function tunnelLag(env, srv, navn, port) {
  const acct = "/accounts/" + env.CF_ACCOUNT_ID, vert = tunnelVert(env, navn, srv.kind);
  const t = await cf(env, "POST", acct + "/cfd_tunnel", { name: "skjold-" + tunnelPrefiks(srv.kind) + "-" + srv.id, config_src: "cloudflare" });
  try {
    await cf(env, "PUT", acct + "/cfd_tunnel/" + t.id + "/configurations", { config: { ingress: [{ hostname: vert, service: "http://" + (srv.upstream || "127.0.0.1") + ":" + port }, { service: "http_status:404" }] } });
    const dns = await cf(env, "POST", "/zones/" + (await cfSone(env)) + "/dns_records", { type: "CNAME", name: vert, content: t.id + ".cfargotunnel.com", proxied: true,
      comment: "Skjold Cloud: " + srv.name + " (" + srv.id + ", " + srv.eier + ")" });
    const token = await cf(env, "GET", acct + "/cfd_tunnel/" + t.id + "/token");
    return { lagret: { enabled: true, navn, hostname: vert, url: tunnelUrl(vert, srv), tunnel_id: t.id, dns_id: dns.id, port }, token };
  } catch (e) {
    await cf(env, "DELETE", acct + "/cfd_tunnel/" + t.id + "?cascade=true").catch(() => {});
    throw e;
  }
}
async function tunnelSlett(env, r) {
  if (!r || !r.tunnel_id || !tunnelPa(env)) return;
  if (r.dns_id) await cf(env, "DELETE", "/zones/" + (await cfSone(env)) + "/dns_records/" + r.dns_id).catch((e) => console.log("DNS", String(e)));
  await cf(env, "DELETE", "/accounts/" + env.CF_ACCOUNT_ID + "/cfd_tunnel/" + r.tunnel_id + "?cascade=true").catch((e) => console.log("tunnel", String(e)));
}
const remoteSvar = (r, token) => (r && r.enabled ? { enabled: true, hostname: r.hostname, url: r.url, path: pathAv(r.url), tunnel_id: r.tunnel_id, tunnel_token: token || null } : { enabled: false, ...(r && r.feil ? { error: r.feil } : {}) });
const pathAv = (u) => { try { return new URL(u).pathname || "/"; } catch { return "/"; } };
/** Tunneladressen med stien tjenesten ligger under (srv.sti, f.eks. «/kalender/»). Ingress kan ikke skrive om stier, så
 * tunnelen sender alt til roten av serveren, og serveren sender selv «/» videre til stien når Host er tunnelvertsnavnet. */
const tunnelUrl = (vert, srv) => "https://" + vert + (srv.sti || "");
const callback = (url) => url.replace(/\/+$/, "") + "/api/auth/skjold/callback";

/** Slå på (eller bytt navn) for en server: tunnel + DNS, adressen i /cloud og redirect-URI-en på innloggingsappen. */
async function sjekkTunnelnavn(env, srv, navn) {
  if (navn === KORT) { if (!(await kontoRolle(env, srv.eier)).eier) throw new Error("det korte navnet er forbeholdt eieren av Skjold Cloud"); return; }
  if (!gyldigTunnelnavn(navn)) throw new Error("navnet må være 3–30 tegn (a–z, 0–9, bindestrek) og ikke reservert");
}
/** Bytt navn på adressen uten ny tunnel: samme token, ny vert i ingress og DNS. Serveren trenger ikke gjøre noe. */
async function fjerntilgangNyttNavn(env, reg, srv, navn) {
  const gml = srv.remote;
  if (!gml || !gml.enabled || !gml.tunnel_id) throw new Error("fjerntilgang er ikke på");
  navn = tunnelNavnInn(srv.kind, navn);
  if (navn === gml.navn) return;
  await sjekkTunnelnavn(env, srv, navn);
  const opptatt = (await (await intern(reg, "/cloud/tunnelnavn", { navn: tunnelNokkel(srv.kind, navn), server: srv.id })).json());
  if (!opptatt.ok) throw new Error("navnet er opptatt");
  const acct = "/accounts/" + env.CF_ACCOUNT_ID, vert = tunnelVert(env, navn, srv.kind);
  let dns;
  try {
    await cf(env, "PUT", acct + "/cfd_tunnel/" + gml.tunnel_id + "/configurations", { config: { ingress: [{ hostname: vert, service: "http://" + (srv.upstream || "127.0.0.1") + ":" + (gml.port || srv.port || 7979) }, { service: "http_status:404" }] } });
    dns = await cf(env, "POST", "/zones/" + (await cfSone(env)) + "/dns_records", { type: "CNAME", name: vert, content: gml.tunnel_id + ".cfargotunnel.com", proxied: true,
      comment: "Skjold Cloud: " + srv.name + " (" + srv.id + ", " + srv.eier + ")" });
  } catch (e) { await intern(reg, "/cloud/tunnelnavn-fri", { navn: tunnelNokkel(srv.kind, navn), server: srv.id }); throw e; }
  if (gml.dns_id) await cf(env, "DELETE", "/zones/" + (await cfSone(env)) + "/dns_records/" + gml.dns_id).catch((e) => console.log("DNS", String(e)));
  await intern(reg, "/cloud/tunnelnavn-fri", { navn: tunnelNokkel(srv.kind, gml.navn), server: srv.id });
  srv.remote = { ...gml, navn, hostname: vert, url: tunnelUrl(vert, srv), dns_id: dns.id };
  srv.urls = { ...srv.urls, remote: srv.remote.url };
  if (srv.client_id) {
    const k = (await (await intern(reg, "/oidc/klient-hent", { id: srv.client_id })).json()).klient;
    if (k) await intern(reg, "/oidc/klient-lagre", { klient: { ...k, redirects: [callback(srv.remote.url), ...k.redirects.filter((x) => !x.startsWith(gml.url))].filter((x, i, a) => a.indexOf(x) === i).slice(0, MAKS_REDIRECTS) } });
  }
}
async function fjerntilgangPa(env, reg, srv, navn) {
  navn = tunnelNavnInn(srv.kind, navn);
  await sjekkTunnelnavn(env, srv, navn);
  const opptatt = (await (await intern(reg, "/cloud/tunnelnavn", { navn: tunnelNokkel(srv.kind, navn), server: srv.id })).json());
  if (!opptatt.ok) throw new Error("navnet «" + navn + "» er opptatt");
  const gml = srv.remote && srv.remote.enabled ? srv.remote : null;
  let ny;
  try { ny = await tunnelLag(env, srv, navn, srv.port || 7979); }
  catch (e) { await intern(reg, "/cloud/tunnelnavn-fri", { navn: tunnelNokkel(srv.kind, navn), server: srv.id }); throw e; }
  if (gml) { await tunnelSlett(env, gml); if (gml.navn !== navn) await intern(reg, "/cloud/tunnelnavn-fri", { navn: tunnelNokkel(srv.kind, gml.navn), server: srv.id }); }
  srv.remote = ny.lagret;
  srv.urls = { ...srv.urls, remote: ny.lagret.url };
  if (srv.client_id) {
    const k = (await (await intern(reg, "/oidc/klient-hent", { id: srv.client_id })).json()).klient;
    if (k) {
      const redirects = [callback(ny.lagret.url), ...k.redirects.filter((r) => !gml || !r.startsWith(gml.url))].filter((r, i, a) => a.indexOf(r) === i).slice(0, MAKS_REDIRECTS);
      await intern(reg, "/oidc/klient-lagre", { klient: { ...k, redirects } });
    }
  }
  return ny.token;
}
/** Automatisk fjerntilgang (kobling, og hjerteslag fra en server som mangler adresse): prøv navnet, og så navn-2,
 * navn-3 … hvis det er opptatt. Gir tunnel-tokenet, eller null (da står feilen i srv.remote.feil). */
async function fjerntilgangAuto(env, reg, srv, epost, onsket, provFlere) {
  const grunn = String(onsket || tunnelnavnForslag(srv.kind, srv.name)).toLowerCase().trim();
  // Tjenesteeieren får det korte navnet (musikk.skjold-lab.com) når hen ikke har bedt om noe annet.
  const kandidater = !onsket && (await kontoRolle(env, epost)).eier ? [KORT] : [];
  kandidater.push(grunn);
  // Er navnet det korte (f.eks. «backup» for Skjold Backup) og opptatt av en annen server hos samme eier, får den
  // neste «sted-2», «sted-3» … (backup-sted-2.skjold-lab.com). Navnet kan byttes i Skjold Cloud etterpå.
  const base = tunnelNavnInn(srv.kind, grunn) === KORT ? "sted" : grunn.slice(0, 27);
  if (provFlere) for (let n = 2; n <= 5; n++) kandidater.push(base + "-" + n);
  for (const k of kandidater) {
    try { const token = await fjerntilgangPa(env, reg, srv, k); srv.remote.feil = undefined; return token; }
    catch (e) { srv.remote = { enabled: false, feil: String(e.message || e) }; if (!/opptatt|forbeholdt/.test(String(e.message))) break; }
  }
  return null;
}
/** Flytt tunnelen fra en server som kobles på nytt (samme instans) til den nye koblingen: samme tunnel, vertsnavn,
 * navn og DNS. Ingress oppdateres hvis porten eller upstream er endret. Gir tunnel-tokenet, som serveren lagrer.
 * Kaster ved feil uten å ha endret noe som ikke kan rettes opp (kalleren faller da tilbake til ny tunnel). */
async function fjerntilgangFlytt(env, reg, tidligere, srv) {
  const r = tidligere.remote;
  if (!tunnelPa(env)) throw new Error("fjerntilgang er ikke satt opp");
  if (!r || !r.enabled || !r.tunnel_id || !r.hostname) throw new Error("ingen tunnel å flytte");
  const acct = "/accounts/" + env.CF_ACCOUNT_ID;
  const token = await cf(env, "GET", acct + "/cfd_tunnel/" + r.tunnel_id + "/token");
  if (!token) throw new Error("fikk ikke tunnel-tokenet");
  const port = srv.port || 7979, upstream = srv.upstream || "127.0.0.1";
  if (Number(r.port || tidligere.port || 7979) !== Number(port) || (tidligere.upstream || "127.0.0.1") !== upstream) {
    await cf(env, "PUT", acct + "/cfd_tunnel/" + r.tunnel_id + "/configurations", { config: { ingress: [{ hostname: r.hostname, service: "http://" + upstream + ":" + port }, { service: "http_status:404" }] } });
  }
  const flytt = await (await intern(reg, "/cloud/tunnelnavn-flytt", { navn: tunnelNokkel(srv.kind, r.navn), fra: tidligere.id, til: srv.id })).json();
  if (!flytt.ok) throw new Error("navnet «" + r.navn + "» er tatt av en annen server");
  srv.remote = { ...r, port, url: tunnelUrl(r.hostname, srv) };
  srv.urls = { ...srv.urls, remote: srv.remote.url };
  tidligere.remote = { enabled: false };   // den gamle koblingen eier ikke tunnelen lenger
  return token;
}
async function fjerntilgangAv(env, reg, srv) {
  const r = srv.remote;
  if (r && r.enabled) {
    await tunnelSlett(env, r);
    await intern(reg, "/cloud/tunnelnavn-fri", { navn: tunnelNokkel(srv.kind, r.navn), server: srv.id });
    if (srv.urls.remote === r.url) srv.urls = { ...srv.urls, remote: "" };
    if (srv.client_id) {
      const k = (await (await intern(reg, "/oidc/klient-hent", { id: srv.client_id })).json()).klient;
      if (k) { const red = k.redirects.filter((x) => !x.startsWith(r.url)); if (red.length) await intern(reg, "/oidc/klient-lagre", { klient: { ...k, redirects: red } }); }
    }
  }
  srv.remote = { enabled: false };
}


// ---------- Skjold Cloud: hvem en server er delt med (brukere og profilbilder til Skjold Media) ----------
const medlemmer = (srv) => [{ epost: srv.eier, rolle: "owner", lagtTil: srv.laget }, ...(srv.medlemmer || [])];
/** Flisen hos eieren og alle medlemmene (medlemmene får «Delt av …»). */
async function alleFliser(env, srv, fjern = false) {
  for (const x of medlemmer(srv)) await cloudFlis(env, x.epost, srv, fjern, x.rolle === "owner" ? "" : srv.eier);
}

// Medlemslisten hentes av serverne hvert 5. minutt, og hvert medlem koster flere kall til Durable Objects. Svaret
// huskes derfor i Cloudflare sin cache i 10 minutter. Nøkkelen har medlemmene og rollene i seg, så en ny deling
// eller en fjernet bruker gir ny liste med en gang. Navn og profilbilde kan bruke opptil 10 minutter.
const MEDLEMMER_CACHE_SEK = 600;
async function medlemslisteHurtig(env, srv, iss) {
  const cache = globalThis.caches && globalThis.caches.default;
  if (!cache) return medlemsliste(env, srv, iss);
  const fp = await sha256hex(JSON.stringify([srv.id, srv.eier, iss, medlemmer(srv).map((x) => [x.epost, x.rolle, x.kvote ?? "", !!x.kvoteValgt, x.lagtTil || 0])]));
  const nokkel = new Request("https://cache.skjold.invalid/medlemmer/" + fp);
  try { const r = await cache.match(nokkel); if (r) return await r.json(); } catch { /* cachen er bare en snarvei */ }
  const ut = await medlemsliste(env, srv, iss);
  try { await cache.put(nokkel, new Response(JSON.stringify(ut), { headers: { "content-type": "application/json", "cache-control": "max-age=" + MEDLEMMER_CACHE_SEK } })); } catch { /* ignorer */ }
  return ut;
}

/** Medlemslisten serveren synker brukerne fra: sub, navn, e-post, profilbilde (offentlig lenke med versjon) og rolle. */
async function medlemsliste(env, srv, iss) {
  const reg = registerStub(env), ut = [];
  for (const x of medlemmer(srv)) {
    const sub = await oidcSub(env, x.epost);
    await intern(reg, "/oidc/sub-sett", { sub, epost: x.epost });
    const c = await oidcClaims(env, x.epost, sub, iss, ["profile", "email"]);
    // quota_bytes bare når eieren har satt lagringsgrensen i Cloud (tall, eller null = ingen grense). Mangler feltet,
    // bestemmer serveren selv (Drive/Bilder lar en lokal grense stå).
    const kv = x.rolle === "owner" ? {} : typeof x.kvote === "number" ? { quota_bytes: x.kvote } : x.kvote === null && x.kvoteValgt ? { quota_bytes: null } : {};
    const sc = await skjoldClaims(env, x.epost, null);   // familiekonto: barn og aldersgrense
    ut.push({ sub, name: c.name, email: x.epost, picture: c.picture || null, role: x.rolle, ...kv, added_at: new Date((x.lagtTil || srv.laget) * 1000).toISOString(),
      skjold_rolle: sc.skjold_rolle, ...(sc.barn ? { barn: true } : {}), ...(sc.skjold_grenser ? { grenser: sc.skjold_grenser } : {}) });
  }
  return ut;
}
/** /api/hjem/konto/autokobling: koblingsnøkler, så serverne kobler seg til Skjold Cloud av seg selv (SKJOLD_CLOUD_KEY). */
async function autokoblingApi(req, env, epost, del, b) {
  const reg = registerStub(env), m = req.method;
  const liste = async () => (await (await intern(reg, "/cloud/autonokler", { eier: epost })).json()).nokler
    .map((n) => ({ id: n.id, navn: n.navn, laget: n.laget, sist: n.sist || null, antall: n.antall || 0, slutt: n.slutt }));
  if (del === "/autokobling" && m === "GET") return json({ nokler: await liste(), fjerntilgang: tunnelPa(env) && (await kontoRolle(env, epost)).valhalla });
  if (del === "/autokobling" && m === "POST") {
    if ((await liste()).length >= 10) return feil(400, "høyst 10 nøkler – fjern en du ikke bruker");
    const nokkel = "skk_" + tilfeldig(40, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789");
    const n = { id: "ak_" + tilfeldig(10, "abcdefghijklmnopqrstuvwxyz0123456789"), eier: epost, navn: String(b.navn || "Hjemmeserveren").trim().slice(0, 40) || "Hjemmeserveren",
      laget: Math.floor(Date.now() / 1000), slutt: nokkel.slice(-4) };
    await intern(reg, "/cloud/autonokkel-ny", { hash: await sha256hex(nokkel), nokkel: n });
    await logg(env, "cloud_autonokkel_ny", epost, { tekst: n.navn });
    return json({ ok: true, nokkel, id: n.id, navn: n.navn });
  }
  const mm = /^\/autokobling\/(ak_[a-z0-9]+)$/.exec(del);
  if (mm && m === "DELETE") {
    const r2 = await (await intern(reg, "/cloud/autonokkel-slett", { eier: epost, id: mm[1] })).json();
    if (!r2.ok) return feil(404, "ukjent nøkkel");
    await logg(env, "cloud_autonokkel_slettet", epost, { tekst: mm[1] });
    return json({ ok: true });
  }
  return feil(404, "finnes ikke");
}
/** /api/hjem/konto/servere: eierens koblede servere og deling. */
async function servereApi(req, env, epost, del, b) {
  const reg = registerStub(env), m = req.method;
  const mine = async () => (await (await intern(reg, "/cloud/servere", { eier: epost })).json()).servere;
  const vis = async (srv) => ({ id: srv.id, name: srv.name, kind: srv.kind, version: srv.version, urls: srv.urls, remote: srv.remote && srv.remote.enabled ? { hostname: srv.remote.hostname, url: srv.remote.url } : null,
    sist: srv.sist, laget: srv.laget, ...(valgteScopes(srv.kind).length ? { tilgang: valgteScopes(srv.kind).map((sc) => ({ scope: sc, tekst: TJENESTE_SCOPES[sc].tekst,
      til: arvetTilgang(env, srv) ? "arvet" : (srv.tilgang && srv.tilgang[sc]) || [] })) } : {}),
    medlemmer: await Promise.all(medlemmer(srv).map(async (x) => {
      const info = await (await intern(kontoStub(env, x.epost), "/konto/info", { epost: x.epost })).json();
      return { epost: x.epost, navn: info.navn || "", bilde: info.bilde ? "ja" : "", rolle: x.rolle, lagtTil: x.lagtTil || srv.laget, ...(x.kvote !== undefined ? { kvote: x.kvote } : {}) };
    })) });
  if (del === "/servere" && m === "GET") return json({ servere: await Promise.all((await mine()).map(vis)) });
  // Bytt adressen (fjerntilgang) på en koblet server: samme tunnel, ny vert. «musikk» o.l. gir det korte navnet (eieren).
  const ma = /^\/servere\/(srv_[a-z0-9]+)\/adresse$/.exec(del);
  if (ma && m === "PUT") {
    const srv = (await mine()).find((x) => x.id === ma[1]);
    if (!srv) return feil(404, "ukjent server");
    try { await fjerntilgangNyttNavn(env, reg, srv, b.navn); } catch (e) { return feil(400, String(e.message || e)); }
    await intern(reg, "/cloud/server-lagre", { server: srv });
    await alleFliser(env, srv);
    await logg(env, "cloud_adresse_byttet", epost, { tekst: srv.name + " → " + srv.remote.hostname });
    return json({ ok: true, hostname: srv.remote.hostname, url: srv.remote.url });
  }
  // Hvilke av eierens servere en server (f.eks. Skjold Backup) kan lese: {scope, til: [server-id-er] | "*"}.
  const mt = /^\/servere\/(srv_[a-z0-9]+)\/tilgang$/.exec(del);
  if (mt && m === "PUT") {
    const egne = await mine(), srv = egne.find((x) => x.id === mt[1]);
    if (!srv) return feil(404, "ukjent server");
    const scope = String(b.scope || "");
    if (!valgteScopes(srv.kind).includes(scope)) return feil(400, "serveren kan ikke få «" + scope.slice(0, 40) + "»");
    const til = rensTilgang(b.til, egne, srv.id);
    srv.tilgang = { ...(srv.tilgang || {}), [scope]: til };
    await intern(reg, "/cloud/server-lagre", { server: srv });
    const navn = til === "*" ? "alle servere" : til.map((id) => egne.find((x) => x.id === id)?.name || id).join(", ") || "ingen";
    await logg(env, "cloud_server_tilgang", epost, { tekst: `${srv.name}: ${scope} → ${navn}`.slice(0, 200) });
    return json(await vis(srv));
  }
  // Fjern en server fra kontoen (eieren): samme som når serveren kobler seg fra selv. Adressen (tunnelen),
  // «Logg inn med Skjold» og delingen forsvinner. Serveren kan kobles til igjen med en ny kode.
  const mf = /^\/servere\/(srv_[a-z0-9]+)$/.exec(del);
  if (mf && m === "DELETE") {
    const srv = (await mine()).find((x) => x.id === mf[1]);
    if (!srv) return feil(404, "ukjent server");
    for (const x of medlemmer(srv).filter((y) => y.rolle !== "owner")) await fjernFraServer(env, reg, epost, srv, x.epost).catch(() => {});
    await fjerntilgangAv(env, reg, srv).catch(() => {});
    await intern(reg, "/cloud/server-slett", { id: srv.id });
    if (srv.client_id) await intern(reg, "/oidc/klient-slett", { id: srv.client_id });
    await alleFliser(env, srv, true);
    await logg(env, "cloud_server_fjernet", epost, { tekst: (srv.name || srv.kind) + " (" + srv.id + ")" });
    return json({ ok: true });
  }
  const mm = /^\/servere\/(srv_[a-z0-9]+)\/medlemmer(?:\/(.+))?$/.exec(del);
  if (!mm) return feil(404, "finnes ikke");
  const srv = (await mine()).find((x) => x.id === mm[1]);
  if (!srv) return feil(404, "ukjent server");
  const liste = srv.medlemmer || [];
  if (!mm[2] && m === "POST") {
    const f = await delServer(env, reg, epost, srv, b.epost, !!b.admin, b.kvote);
    if (f) return f;
    return json(await vis(srv));
  }
  if (mm[2] && m === "DELETE") {
    const e = decodeURIComponent(mm[2]).toLowerCase();
    if (!liste.some((x) => x.epost === e)) return feil(404, "ikke delt med " + e);
    await fjernFraServer(env, reg, epost, srv, e);
    return json(await vis(srv));
  }
  return feil(405, "metode ikke støttet");
}
// ---------- Statusside for alle boligene (konto-appen › Status) ----------
// Serverne melder seg med hjerteslaget (PUT /api/cloud/servers/<id>), gjerne med `helse` (disk og backup). Hvert 5. minutt
// (cron) sjekker Cloud at den offentlige adressen svarer (tunnelen), med kort tidsgrense. Statusen grupperes per bolig:
// Stack-boligen med samme offentlige IP, navnet serveren melder (`bolig: {navn}`), ellers «Uten bolig».
const NEDE_SEK = 600;            // en server som sender hjerteslag jevnlig, er nede etter 10 minutter uten
const OVERVAK_INTERVALL = 600;   // bare servere som melder seg minst hvert 10. minutt, overvåkes (eldre servere melder bare ved oppstart)
const TUNNEL_TIMEOUT_MS = 5000;
const TUNNEL_MAKS_PER_RUNDE = 120;
/** Adressen Cloud sjekker for en server: tunnelen (fjerntilgang) eller serverens egen offentlige https-adresse. */
function tunnelAdresse(srv, egenVert = "") {
  const u = srv.remote && srv.remote.enabled && srv.remote.url ? srv.remote.url : srv.urls && srv.urls.remote;
  return u && offentligHttps(u, egenVert) ? u : "";
}
/** Én sjekk: svarer adressen? 520–530 er Cloudflare-feil (tunnelen nede, 1033 osv.), og tidsavbrudd er nede. */
async function sjekkTunnel(u) {
  const start = Date.now();
  try {
    const r = await fetch(u, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(TUNNEL_TIMEOUT_MS), headers: { "user-agent": "SkjoldCloud-status/1" } });
    r.body?.cancel?.();
    return { ok: !(r.status >= 520 && r.status <= 530) && r.status !== 502, status: r.status, ms: Date.now() - start };
  } catch (e) { return { ok: false, status: 0, ms: Date.now() - start, feil: /timeout|abort/i.test(String(e && e.name)) ? "tidsavbrudd" : "ingen kontakt" }; }
}
const overvaket = (srv) => !!srv.intervall && srv.intervall <= OVERVAK_INTERVALL;
/** Tilstanden brukerne ser: oppe, nede (overvåket og borte > 10 min) eller stille (melder seg ikke jevnlig). */
function serverTilstand(srv, naa) {
  const alder = srv.sist ? naa - srv.sist : null;
  if (alder !== null && alder <= NEDE_SEK) return "oppe";
  return overvaket(srv) ? "nede" : "stille";
}
/** Én server i statusen. `st` er tunnelsjekken og varselstatusen fra cron (registeret, «ts:<id>»). */
function statusServer(srv, st, epost, naa) {
  const rolle = medlemmer(srv).find((x) => x.epost === epost)?.rolle || "member";
  const h = srv.helse || {};
  const tu = tunnelAdresse(srv);
  return { id: srv.id, navn: srv.name || servertype(srv.kind)?.navn || srv.kind, kind: srv.kind, produkt: servertype(srv.kind)?.navn || srv.kind,
    versjon: srv.version || "", rolle, deltAv: rolle === "owner" ? "" : srv.eier, sist: srv.sist || null, alder: srv.sist ? naa - srv.sist : null,
    tilstand: serverTilstand(srv, naa), overvaket: overvaket(srv), intervall: srv.intervall || null,
    tunnel: tu ? { vert: new URL(tu).host, ok: st && st.tunnel ? st.tunnel.ok : null, status: st && st.tunnel ? st.tunnel.status : null, t: st && st.tunnel ? st.tunnel.t : null,
      feil: st && st.tunnel ? st.tunnel.feil || "" : "", ms: st && st.tunnel ? st.tunnel.ms : null } : null,
    disk: (h.disk || []).map((d) => ({ ...d, andel: d.total ? Math.round((d.brukt / d.total) * 1000) / 1000 : 0 })),
    backup_sist: h.backup_sist ?? null, backup_alder: h.backup_sist ? naa - h.backup_sist : null, helse_t: h.t || null };
}
/** Grupper serverne per bolig. → [{id, navn, servere: [...]}] */
function statusBoliger(servere, naa) {
  const boliger = new Map(), stacks = servere.filter((x) => x.kind === "skjold-stack");
  const hent = (id, navn) => { if (!boliger.has(id)) boliger.set(id, { id, navn, servere: [] }); return boliger.get(id); };
  for (const st of stacks) hent((st.bolig && st.bolig.id) || st.id, boligNavn(st));
  for (const srv of servere) {
    let b;
    if (srv.kind === "skjold-stack") b = hent((srv.bolig && srv.bolig.id) || srv.id, boligNavn(srv));
    else {
      const st = srv.ip ? stacks.find((x) => x.bolig && x.bolig.ip === srv.ip && Math.abs((x.bolig.ipSett || 0) - (srv.ipSett || 0)) < BOLIG_IP_SEK) : null;
      if (st) b = hent((st.bolig && st.bolig.id) || st.id, boligNavn(st));
      else if (srv.boligNavn) b = [...boliger.values()].find((x) => x.navn.toLowerCase() === srv.boligNavn.toLowerCase()) || hent("navn:" + srv.boligNavn.toLowerCase(), srv.boligNavn);
      else b = hent("", "Uten bolig");
    }
    b.servere.push(srv);
  }
  return [...boliger.values()].filter((b) => b.servere.length)
    .sort((a, b) => (a.id === "") - (b.id === "") || a.navn.localeCompare(b.navn, "nb"));
}
/** GET /api/hjem/konto/status → {boliger: [{id, navn, servere: […]}], oppsummering} for serverne du eier eller er med på. */
async function statusApi(env, epost) {
  const reg = registerStub(env), naa = Math.floor(Date.now() / 1000);
  const { servere } = await (await intern(reg, "/cloud/servere-for", { epost })).json();
  const { status } = await (await intern(reg, "/cloud/status-hent", { ider: servere.map((x) => x.id) })).json();
  const { kommandoer } = await (await intern(reg, "/cloud/kommandoer", { ider: servere.map((x) => x.id) })).json();
  const boliger = statusBoliger(servere, naa).map((b) => ({ ...b, servere: b.servere.map((x) => ({ ...statusServer(x, status[x.id], epost, naa), ...oppdateringVisning(x, kommandoer[x.id]) }))
    .sort((a, c) => a.produkt.localeCompare(c.produkt, "nb") || a.navn.localeCompare(c.navn, "nb")) }));
  const alle = boliger.flatMap((b) => b.servere);
  return { boliger, oppsummering: { servere: alle.length, oppe: alle.filter((x) => x.tilstand === "oppe").length, nede: alle.filter((x) => x.tilstand === "nede").length,
    stille: alle.filter((x) => x.tilstand === "stille").length, tunnelFeil: alle.filter((x) => x.tunnel && x.tunnel.ok === false).length,
    diskFull: alle.filter((x) => x.disk.some((d) => d.andel >= 0.9)).length, nyVersjon: alle.filter((x) => x.ny_versjon).length }, t: naa };
}
/**
 * Cron (hvert 5. minutt): sjekk tunnelene og finn servere som har gått ned eller kommet opp igjen. Endringene gir varsler
 * (statusVarsler). Lagres i registeret som «ts:<id>» = {tunnel: {ok, status, ms, t, feil}, feilRad, nede, tunnelNede}.
 */
async function statusRunde(env, naa = Math.floor(Date.now() / 1000)) {
  const reg = registerStub(env);
  const { servere } = await (await intern(reg, "/cloud/alle-servere", {})).json();
  const { status } = await (await intern(reg, "/cloud/status-hent", { ider: servere.map((x) => x.id) })).json();
  const endringer = [];
  const sjekkes = servere.filter((x) => tunnelAdresse(x)).sort((a, b) => ((status[a.id]?.tunnel?.t) || 0) - ((status[b.id]?.tunnel?.t) || 0)).slice(0, TUNNEL_MAKS_PER_RUNDE);
  const tunneler = new Map();
  for (let i = 0; i < sjekkes.length; i += 10) {
    await Promise.all(sjekkes.slice(i, i + 10).map(async (x) => { tunneler.set(x.id, { ...(await sjekkTunnel(tunnelAdresse(x))), t: naa }); }));
  }
  for (const srv of servere) {
    const gml = status[srv.id] || {}, ny = { ...gml };
    if (tunneler.has(srv.id)) {
      ny.tunnel = tunneler.get(srv.id);
      ny.feilRad = ny.tunnel.ok ? 0 : (gml.feilRad || 0) + 1;
      // To feil på rad før varsel (én treg sjekk skal ikke vekke noen)
      const tunnelNede = ny.feilRad >= 2;
      if (tunnelNede !== !!gml.tunnelNede) endringer.push({ srv, hva: tunnelNede ? "tunnel_nede" : "tunnel_oppe", tunnel: ny.tunnel });
      ny.tunnelNede = tunnelNede;
    } else if (!tunnelAdresse(srv)) { delete ny.tunnel; delete ny.feilRad; ny.tunnelNede = false; }
    const nede = serverTilstand(srv, naa) === "nede";
    if (nede !== !!gml.nede) endringer.push({ srv, hva: nede ? "server_nede" : "server_oppe" });
    ny.nede = nede;
    if (JSON.stringify(ny) !== JSON.stringify(gml)) await intern(reg, "/cloud/status-sett", { id: srv.id, status: ny });
  }
  return { sjekket: sjekkes.length, endringer };
}

// ---------- Varslingssenteret ----------
// Tjenestene (Basic server_id:server_secret) sender varsler med POST /api/cloud/servers/<id>/varsel. Cloud lagrer dem i
// kontoen (Konto-objektet, «varsler»), og leverer etter innstillingene til hver mottaker: Web Push til konto-appen (PWA),
// et e-postsammendrag via Skjold Post (høyst hver 6. time, kritiske etter en time) og valgfritt en Homey- eller
// webhook-adresse. Statussjekken (cron) sender også varsler når en server går ned eller tunnelen svikter.
const VARSEL_NIVAA = { info: 0, advarsel: 1, kritisk: 2 };
const VARSEL_MAKS = 100;                 // lagrede varsler per konto (de eldste går ut)
const VARSEL_PER_TIME = 30;              // per server
const VARSEL_PER_DOGN = 200;             // per server
const VARSEL_TEST_PER_TIME = 10;         // «Send et testvarsel» per konto
const VARSEL_MOTTAKERE = 50;
const PUSH_ABO_MAKS = 10;                // enheter med push per konto
const SAMMENDRAG_SEK = 6 * 3600, SAMMENDRAG_KRITISK_SEK = 3600, SAMMENDRAG_SAMLE_SEK = 15 * 60;
const WEBHOOK_TIMEOUT_MS = 4000;
const VARSEL_VALG = { nivaa: "info", epost: "sammendrag", push: true, stille: null, tz: "Europe/Oslo", tjenester: {}, webhook: null };
const KLOKKE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Er klokka (i tidssonen til brukeren) innenfor de stille timene? «22:00–07:00» går over midnatt. */
export function iStilleTid(valg, ms = Date.now()) {
  const s = valg && valg.stille;
  if (!s || !KLOKKE.test(s.fra || "") || !KLOKKE.test(s.til || "") || s.fra === s.til) return false;
  let hm;
  try { hm = new Intl.DateTimeFormat("en-GB", { timeZone: valg.tz || "Europe/Oslo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(ms)); }
  catch { hm = new Date(ms).toISOString().slice(11, 16); }
  return s.fra < s.til ? hm >= s.fra && hm < s.til : hm >= s.fra || hm < s.til;
}
/** Nye innstillinger fra PUT …/varsler/innstillinger, flettet med de gamle. → {valg} eller {feil} */
function lesVarselValg(b, gml) {
  const v = { ...VARSEL_VALG, ...(gml || {}) };
  if (b.nivaa !== undefined || b.nivå !== undefined) {
    const n = String(b.nivaa ?? b.nivå);
    if (!(n in VARSEL_NIVAA)) return { feil: "nivå må være info, advarsel eller kritisk" };
    v.nivaa = n;
  }
  if (b.epost !== undefined) {
    if (!["sammendrag", "av"].includes(b.epost)) return { feil: "epost må være sammendrag eller av" };
    v.epost = b.epost;
  }
  if (b.push !== undefined) v.push = !!b.push;
  if (b.stille !== undefined) {
    if (b.stille === null || b.stille === false) v.stille = null;
    else if (b.stille && KLOKKE.test(String(b.stille.fra)) && KLOKKE.test(String(b.stille.til)) && b.stille.fra !== b.stille.til) v.stille = { fra: b.stille.fra, til: b.stille.til };
    else return { feil: "stille må være {fra: \"TT:MM\", til: \"TT:MM\"} eller null" };
  }
  if (b.tz !== undefined) {
    try { new Intl.DateTimeFormat("en", { timeZone: String(b.tz) }); v.tz = String(b.tz).slice(0, 60); } catch { return { feil: "ukjent tidssone" }; }
  }
  if (b.tjenester !== undefined) {
    if (!b.tjenester || typeof b.tjenester !== "object" || Array.isArray(b.tjenester)) return { feil: "tjenester må være et objekt" };
    const t = { ...(v.tjenester || {}) };
    for (const [k, på] of Object.entries(b.tjenester).slice(0, 100)) {
      if (!/^[a-z0-9_-]{2,40}$/.test(k)) return { feil: "ugyldig tjeneste: " + k.slice(0, 40) };
      if (på === false) t[k] = false; else delete t[k];
    }
    v.tjenester = t;
  }
  if (b.webhook !== undefined) {
    if (!b.webhook || !b.webhook.url) v.webhook = null;
    else {
      const url = String(b.webhook.url).trim(), type = b.webhook.type === "homey" ? "homey" : "json";
      if (url.length > 500 || !offentligHttps(url)) return { feil: "webhooken må være en offentlig https-adresse" };
      v.webhook = { url, type };
    }
  }
  return { valg: v };
}
/** Skal mottakeren ha varselet i det hele tatt (nivå og tjenester)? */
const varselSlippes = (valg, v) => VARSEL_NIVAA[v.nivå] >= VARSEL_NIVAA[valg.nivaa || "info"]
  && (valg.tjenester || {})[v.server] !== false && (valg.tjenester || {})[v.kind] !== false;

// Varslene i kontoen. Stier under /i/varsel/.
Konto.prototype.varsel = async function (sti, b) {
  const st = this.ctx.storage;
  const varsler = (await st.get("varsler")) || [];
  const valg = { ...VARSEL_VALG, ...((await st.get("varselValg")) || {}) };
  const abo = (await st.get("pushAbo")) || [];
  if (sti === "/ny") {
    const v = b.varsel, naa = Number(b.naa) || Date.now();
    if (!b.tving && !varselSlippes(valg, v)) return json({ lagret: false });
    const ny = { ...v, id: "vs_" + tilfeldig(16, "abcdefghijklmnopqrstuvwxyz0123456789"), lest: false };
    varsler.unshift(ny);
    await st.put("varsler", varsler.slice(0, VARSEL_MAKS));
    const stille = v.nivå !== "kritisk" && iStilleTid(valg, naa);
    let epost = false;
    if (!b.utenPost && valg.epost === "sammendrag" && VARSEL_NIVAA[v.nivå] >= VARSEL_NIVAA.advarsel) {
      const ko = (await st.get("varselPost")) || { sist: 0, ko: [] };
      ko.ko = [...ko.ko, ny.id].slice(-VARSEL_MAKS);
      await st.put("varselPost", ko);
      epost = true;
    }
    return json({ lagret: true, varsel: ny, push: valg.push && !stille ? abo : [], webhook: !stille ? valg.webhook : null, epost });
  }
  if (sti === "/liste") {
    return json({ varsler, ulest: varsler.filter((x) => !x.lest).length, innstillinger: valg,
      abonnementer: abo.map((a) => ({ id: a.id, navn: a.navn, laget: a.laget, vert: new URL(a.endpoint).host })) });
  }
  if (sti === "/les") {
    const ider = new Set(Array.isArray(b.ider) ? b.ider.map(String) : []);
    for (const x of varsler) if (b.alle || ider.has(x.id)) x.lest = true;
    await st.put("varsler", varsler);
    return json({ ok: true, ulest: varsler.filter((x) => !x.lest).length });
  }
  if (sti === "/slett") {
    const igjen = b.alle ? [] : varsler.filter((x) => x.id !== b.id);
    if (!b.alle && igjen.length === varsler.length) return feil(404, "finner ikke varselet");
    await st.put("varsler", igjen);
    return json({ ok: true });
  }
  if (sti === "/valg") return json({ valg });
  if (sti === "/valg-sett") { await st.put("varselValg", b.valg); return json({ valg: b.valg }); }
  if (sti === "/abo-ny") {
    const igjen = abo.filter((a) => a.endpoint !== b.abo.endpoint);
    const ny = { id: "pa_" + tilfeldig(12, "abcdefghijklmnopqrstuvwxyz0123456789"), endpoint: b.abo.endpoint, keys: b.abo.keys, navn: b.abo.navn || "", laget: Math.floor(Date.now() / 1000) };
    await st.put("pushAbo", [ny, ...igjen].slice(0, PUSH_ABO_MAKS));
    return json({ ok: true, id: ny.id });
  }
  if (sti === "/abo-slett") {
    const igjen = abo.filter((a) => !(b.id && a.id === b.id) && !(b.endpoint && a.endpoint === b.endpoint) && !(Array.isArray(b.ider) && b.ider.includes(a.id)));
    await st.put("pushAbo", igjen);
    return json({ ok: true, fjernet: abo.length - igjen.length });
  }
  if (sti === "/abo") return json({ abo });
  // E-postsammendraget: varslene som venter, når det er på tide. Leste varsler sendes ikke på e-post.
  if (sti === "/postko-hent") {
    const naa = Number(b.naa) || Math.floor(Date.now() / 1000);
    const ko = (await st.get("varselPost")) || { sist: 0, ko: [] };
    const ider = new Set(ko.ko);
    const venter = varsler.filter((x) => ider.has(x.id) && !x.lest);
    if (!venter.length || valg.epost !== "sammendrag") {
      await st.put("varselPost", { sist: ko.sist, ko: [] });
      return json({ tom: true, varsler: [] });
    }
    const eldste = Math.min(...venter.map((x) => x.t));
    const kritisk = venter.some((x) => x.nivå === "kritisk");
    const tid = naa - eldste >= SAMMENDRAG_SAMLE_SEK && (naa - ko.sist >= SAMMENDRAG_SEK || (kritisk && naa - ko.sist >= SAMMENDRAG_KRITISK_SEK));
    if (!tid) return json({ tom: false, varsler: [] });
    await st.put("varselPost", { sist: naa, ko: [] });
    return json({ tom: true, varsler: venter.reverse(), navn: ((await st.get("profil")) || {}).navn || "" });
  }
  return feil(404, "finnes ikke");
};

/** Webhook: Homey (tag = tittelen i adressen) eller JSON til en vilkårlig offentlig https-adresse. */
async function sendWebhook(wh, v) {
  try {
    let url = wh.url;
    const kropp = { nivå: v.nivå, tittel: v.tittel, tekst: v.tekst || "", lenke: v.lenke || "", tjeneste: v.tjeneste, server: v.serverNavn || "", t: v.t };
    if (wh.type === "homey") { const u = new URL(url); u.searchParams.set("tag", (v.nivå === "kritisk" ? "Kritisk: " : "") + v.tittel); url = u.toString(); }
    const r = await fetch(url, { method: "POST", redirect: "manual", signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
      headers: { "content-type": "application/json", "user-agent": "Skjold-Cloud-varsel/1" }, body: JSON.stringify(kropp) });
    r.body?.cancel?.();
    return r.status >= 200 && r.status < 300;
  } catch { return false; }
}
/**
 * Lever ett varsel til mottakerne: lagre i kontoen, push til enhetene, webhook og kø for e-postsammendraget.
 * v = {nivå, tittel, tekst, lenke, tjeneste, kind, server, serverNavn, t}. → {mottakere, push, webhook, epost}
 * tving: lagres selv om mottakeren har skrudd ned nivået eller slått av tjenesten (sikkerhetsvarsler).
 * utenPost: ikke med i e-postsammendraget (sikkerhetsvarsler får sin egen e-post).
 */
async function leverVarsel(env, v, mottakere, { tving = false, utenPost = false } = {}) {
  const reg = registerStub(env), ut = { mottakere: 0, push: 0, webhook: 0, epost: 0 };
  const pushKlar = webpush.vapidKlar(env);
  await Promise.all([...new Set(mottakere)].slice(0, VARSEL_MOTTAKERE).map(async (epost) => {
    const k = kontoStub(env, epost);
    const r = await (await intern(k, "/varsel/ny", { varsel: v, tving, utenPost })).json();
    if (!r.lagret) return;
    ut.mottakere++;
    const innhold = { id: r.varsel.id, nivå: v.nivå, tittel: v.tittel, tekst: v.tekst || "", lenke: v.lenke || "", tjeneste: v.tjeneste, tag: v.server || "skjold" };
    const borte = [];
    if (pushKlar) {
      await Promise.all((r.push || []).map(async (a) => {
        const p = await webpush.sendPush(env, a, innhold, { haster: v.nivå === "kritisk" ? "high" : "normal" }).catch(() => ({ ok: false }));
        if (p.ok) ut.push++;
        if (p.borte) borte.push(a.id);
      }));
      if (borte.length) await intern(k, "/varsel/abo-slett", { ider: borte });
    }
    if (r.webhook && await sendWebhook(r.webhook, v)) ut.webhook++;
    if (r.epost) { ut.epost++; await intern(reg, "/cloud/varsel-post", { epost }); }
  }));
  return ut;
}

const NIVA_NAVN = { info: "Info", advarsel: "Advarsel", kritisk: "Kritisk" };
/** POST /api/cloud/servers/<id>/varsel (Basic server_id:server_secret). Se README «Varslingssenter». */
async function varselFraServer(req, env, reg, id, svar) {
  if (req.method !== "POST") return svar({ error: "method_not_allowed" }, 405);
  const { srv, feil: avvist } = await postServer(req, env, reg, svar);
  if (avvist) return avvist;
  if (srv.id !== id) return svar({ error: "invalid_client" }, 401);
  const b = await lesJson(req);
  const nivå = String(b.nivå ?? b.nivaa ?? "info");
  if (!(nivå in VARSEL_NIVAA)) return svar({ error: "invalid_request", error_description: "nivå må være info, advarsel eller kritisk" }, 400);
  const tittel = String(b.tittel || "").replace(/[\r\n]+/g, " ").trim().slice(0, 120);
  if (!tittel) return svar({ error: "invalid_request", error_description: "tittel må oppgis" }, 400);
  const tekst = String(b.tekst || "").trim().slice(0, 500);
  let lenke = "";
  if (b.lenke) {
    const l = serverLenke(srv, b.lenke);
    if (!l) return svar({ error: "invalid_request", error_description: "lenken må peke på en av adressene til serveren" }, 400);
    lenke = l.toString();
  }
  const alle = medlemmer(srv).map((x) => x.epost);
  let til;
  if (b.til === undefined || b.til === "konto") til = [srv.eier];
  else if (b.til === "medlemmer") til = alle;
  else if (Array.isArray(b.til)) {
    const ønsket = b.til.map((x) => String(x).trim().toLowerCase());
    til = alle.filter((e) => ønsket.includes(e));
    if (!til.length) return svar({ error: "invalid_request", error_description: "ingen av mottakerne er med på serveren" }, 400);
  } else return svar({ error: "invalid_request", error_description: "til må være \"konto\", \"medlemmer\" eller en liste med e-postadresser" }, 400);
  const r1 = await (await intern(reg, "/cloud/tell", { nokkel: "vs|" + srv.id, maks: VARSEL_PER_TIME })).json();
  const r2 = r1.ok ? await (await intern(reg, "/cloud/tell", { nokkel: "vsd|" + srv.id, maks: VARSEL_PER_DOGN, vindu: 86400 })).json() : { ok: false };
  if (!r1.ok || !r2.ok) return svar({ error: "slow_down", error_description: "for mange varsler fra denne serveren – prøv igjen senere" }, 429);
  const v = { nivå, tittel, tekst, lenke, tjeneste: servertype(srv.kind)?.navn || srv.name || "Skjold", kind: srv.kind, server: srv.id,
    serverNavn: srv.name || "", t: Math.floor(Date.now() / 1000) };
  const levert = await leverVarsel(env, v, til);
  await logg(env, "varsel", srv.eier, { tekst: v.tjeneste + ": " + NIVA_NAVN[nivå] + " – " + tittel.slice(0, 80) + " (" + levert.mottakere + " mottakere)" });
  return svar({ ok: true, levert }, 202);
}

/** Konto-appen: /api/hjem/konto/varsler … */
async function varslerApi(req, env, epost, del, b) {
  const k = kontoStub(env, epost), m = req.method;
  const push = () => ({ mulig: webpush.vapidKlar(env), offentligNokkel: webpush.vapidKlar(env) ? env.VAPID_PUBLIC_KEY : null });
  if (del === "/varsler" && m === "GET") return json({ ...(await (await intern(k, "/varsel/liste", {})).json()), push: push() });
  if (del === "/varsler" && m === "DELETE") return intern(k, "/varsel/slett", { alle: true });
  if (del === "/varsler/les" && m === "POST") return intern(k, "/varsel/les", { ider: b.ider, alle: !!b.alle });
  if (del === "/varsler/innstillinger" && m === "PUT") {
    const { valg: gml } = await (await intern(k, "/varsel/valg", {})).json();
    const r = lesVarselValg(b, gml);
    if (r.feil) return feil(400, r.feil);
    if (r.valg.webhook && JSON.stringify(r.valg.webhook) !== JSON.stringify(gml.webhook)) await logg(env, "varsel_webhook", epost, { tekst: "ny webhook: " + new URL(r.valg.webhook.url).host });
    return intern(k, "/varsel/valg-sett", { valg: r.valg });
  }
  if (del === "/varsler/push" && m === "POST") {
    if (!webpush.vapidKlar(env)) return feil(409, "push er ikke satt opp på denne Skjold Cloud");
    const endpoint = String(b.endpoint || ""), keys = b.keys || {};
    let ok = endpoint.length <= 800 && offentligHttps(endpoint);
    try { ok = ok && webpush.fraB64u(keys.p256dh).length === 65 && webpush.fraB64u(keys.auth).length >= 16; } catch { ok = false; }
    if (!ok) return feil(400, "ugyldig push-abonnement");
    const navn = String(b.navn || "").replace(/[\r\n]+/g, " ").trim().slice(0, 60);
    const r = await intern(k, "/varsel/abo-ny", { abo: { endpoint, keys: { p256dh: String(keys.p256dh), auth: String(keys.auth) }, navn } });
    await logg(env, "varsel_push", epost, { tekst: "push på: " + (navn || new URL(endpoint).host) });
    return r;
  }
  if (del === "/varsler/push" && m === "DELETE") {
    if (!b.id && !b.endpoint) return feil(400, "id eller endpoint må oppgis");
    return intern(k, "/varsel/abo-slett", { id: b.id ? String(b.id) : undefined, endpoint: b.endpoint ? String(b.endpoint) : undefined });
  }
  if (del === "/varsler/test" && m === "POST") {
    const rl = await (await intern(registerStub(env), "/cloud/tell", { nokkel: "vt|" + epost, maks: VARSEL_TEST_PER_TIME })).json();
    if (!rl.ok) return feil(429, "for mange testvarsler – prøv igjen om en time");
    const levert = await leverVarsel(env, { nivå: "info", tittel: "Testvarsel fra Skjold Cloud", tekst: "Kommer dette fram, virker varslene.", lenke: "",
      tjeneste: "Skjold Cloud", kind: "skjold-cloud", server: "", serverNavn: "", t: Math.floor(Date.now() / 1000) }, [epost]);
    return json({ ok: true, levert });
  }
  const en = /^\/varsler\/(vs_[a-z0-9]+)$/.exec(del);
  if (en && m === "DELETE") return intern(k, "/varsel/slett", { id: en[1] });
  return feil(404, "finnes ikke");
}

/** Varsler fra statussjekken til eieren av serveren. */
async function statusVarsler(env, endringer) {
  const rot = env.OIDC_ISSUER || (env.PASSKEY_RP_ID ? "https://hjem." + env.PASSKEY_RP_ID : "");
  const TEKST = {
    server_nede: (s) => ["kritisk", `${s} svarer ikke`, "Serveren har ikke meldt seg på over 10 minutter."],
    server_oppe: (s) => ["info", `${s} er tilbake`, "Serveren melder seg igjen."],
    tunnel_nede: (s, e) => ["advarsel", `Tunnelen til ${s} svarer ikke`, `Fjerntilgangen svarer ikke${e.tunnel && e.tunnel.status ? " (HTTP " + e.tunnel.status + ")" : e.tunnel && e.tunnel.feil ? " (" + e.tunnel.feil + ")" : ""}. Serveren kan fortsatt være oppe hjemme.`],
    tunnel_oppe: (s) => ["info", `Tunnelen til ${s} virker igjen`, "Fjerntilgangen svarer igjen."],
  };
  let n = 0;
  for (const e of endringer.slice(0, 50)) {
    const navn = e.srv.name || servertype(e.srv.kind)?.navn || e.srv.kind;
    const [nivå, tittel, tekst] = TEKST[e.hva](navn, e);
    await leverVarsel(env, { nivå, tittel, tekst, lenke: rot.replace(/\/$/, "") + "/konto/?side=status", tjeneste: "Skjold Cloud", kind: e.srv.kind,
      server: e.srv.id, serverNavn: navn, t: Math.floor(Date.now() / 1000) }, [e.srv.eier]);
    n++;
  }
  return n;
}
/** E-postsammendragene (cron). Kontoer med varsler i kø står i registeret som «vp:<epost>». */
async function varselSammendrag(env, naa) {
  if (!post.postOppsett(env).aktiv) return 0;
  const reg = registerStub(env), rot = (env.OIDC_ISSUER || (env.PASSKEY_RP_ID ? "https://hjem." + env.PASSKEY_RP_ID : "")).replace(/\/$/, "");
  const { kontoer } = await (await intern(reg, "/cloud/varsel-post-liste", {})).json();
  let sendt = 0;
  for (const epost of kontoer.slice(0, 50)) {
    const r = await (await intern(kontoStub(env, epost), "/varsel/postko-hent", { naa })).json();
    if (r.tom) await intern(reg, "/cloud/varsel-post-ferdig", { epost });
    if (!r.varsler || !r.varsler.length) continue;
    const m = post.MALER.varsler({ navn: r.navn, varsler: r.varsler, lenke: rot + "/konto/?side=varsler" });
    const s = await post.send(env, connect, { til: epost, ...m, mal: "varsler" });
    if (s.sendt) sendt++;
  }
  return sendt;
}

// ---------- Oppdateringer med ett trykk ----------
// Serverne melder versjonen sin og siste tilgjengelige versjon i hjerteslaget («oppdatering»). Eieren (eller en admin)
// trykker «Oppdater» i konto-appen, Cloud legger en kommando i kø, og serveren får den i svaret på neste hjerteslag
// («kommandoer»). Serveren melder resultatet med POST /api/cloud/servers/<id>/kommando/<kid>. Se README «Oppdateringer».
// Køen ligger i registeret som «kq:<server-id>», ved siden av serveren, så hjerteslaget ikke skriver over den.
const KOMMANDO_TYPER = ["oppdater", "rull-tilbake"];
const KOMMANDO_TIDSAVBRUDD = 3600;       // uten svar på en time: «tidsavbrudd»
const KOMMANDO_PER_TIME = 10;            // per server
const KOMMANDO_HISTORIKK = 20;
const VERSJON = /^[0-9A-Za-z][0-9A-Za-z.+_-]{0,39}$/;

/** «oppdatering» i hjerteslaget → {siste, kan, tilbake, forrige} eller {feil}. undefined uten feltet. */
function lesOppdatering(o, alias) {
  if (o === undefined && alias === undefined) return undefined;
  const x = o && typeof o === "object" && !Array.isArray(o) ? o : o === undefined ? {} : null;
  if (!x) return { feil: "oppdatering må være et objekt" };
  const siste = x.siste_versjon ?? alias;
  if (siste !== undefined && siste !== null && !VERSJON.test(String(siste))) return { feil: "oppdatering.siste_versjon er ugyldig" };
  if (x.forrige_versjon != null && !VERSJON.test(String(x.forrige_versjon))) return { feil: "oppdatering.forrige_versjon er ugyldig" };
  return { siste: siste == null ? "" : String(siste), kan: x.kan_oppdatere === true, tilbake: !!x.kan_rulle_tilbake && x.forrige_versjon != null,
    forrige: x.forrige_versjon == null ? "" : String(x.forrige_versjon) };
}
/** Er b nyere enn a? Tall-deler sammenlignes som tall (1.10 > 1.9). Ukjent format: forskjellig = nyere. */
export function nyereVersjon(a, b) {
  if (!b || a === b) return false;
  if (!a) return true;
  const del = (v) => String(v).replace(/^v/i, "").split(/[.+-]/);
  const x = del(a), y = del(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const p = x[i] ?? "0", q = y[i] ?? "0";
    if (/^\d+$/.test(p) && /^\d+$/.test(q)) { if (+p !== +q) return +q > +p; }
    else if (p !== q) return q > p;
  }
  return false;
}
/** Oppdateringsfeltene brukerne ser (statussiden). */
function oppdateringVisning(srv, ko) {
  const o = srv.oppdatering || null;
  const siste = (ko || [])[0] || null;
  return { siste_versjon: o ? o.siste || "" : "", ny_versjon: !!(o && nyereVersjon(srv.version, o.siste)),
    kan_oppdatere: !!(o && o.kan), kan_rulle_tilbake: !!(o && o.tilbake), forrige_versjon: o ? o.forrige || "" : "",
    kommando: siste ? { id: siste.id, type: siste.type, status: siste.status, t: siste.t, ferdig: siste.ferdig || null, melding: siste.melding || "", versjon: siste.versjon || "" } : null };
}

/** Registeret: køen per server. */
async function kommandoRegister(st, sti, b, naa) {
  const k = "kq:" + String(b.id || "");
  const ko = (await st.get(k)) || [];
  const utlop = () => { let e = false; for (const x of ko) if ((x.status === "venter" || x.status === "sendt" || x.status === "startet") && naa - x.t > KOMMANDO_TIDSAVBRUDD) { x.status = "tidsavbrudd"; x.ferdig = naa; e = true; } return e; };
  if (sti === "/cloud/kommando-ny") {
    utlop();
    if (ko.some((x) => ["venter", "sendt", "startet"].includes(x.status))) { await st.put(k, ko); return json({ feil: "venter" }); }
    const ny = { id: "kmd_" + tilfeldig(16, "abcdefghijklmnopqrstuvwxyz0123456789"), type: b.type, versjon: b.versjon || "", av: b.av, t: naa, status: "venter" };
    await st.put(k, [ny, ...ko].slice(0, KOMMANDO_HISTORIKK));
    return json({ kommando: ny });
  }
  if (sti === "/cloud/kommando-hent") {
    let endret = utlop();
    const ut = [];
    for (const x of ko) if (x.status === "venter" || x.status === "sendt") {
      if (x.status === "venter") { x.status = "sendt"; x.sendt = naa; endret = true; }
      ut.push({ id: x.id, type: x.type, ...(x.versjon ? { versjon: x.versjon } : {}) });
    }
    if (endret) await st.put(k, ko);
    return json({ kommandoer: ut });
  }
  if (sti === "/cloud/kommando-svar") {
    utlop();
    const x = ko.find((y) => y.id === b.kid);
    if (!x) return json({ feil: "ukjent" });
    if (["ok", "feil", "tidsavbrudd"].includes(x.status)) return json({ kommando: x, ferdigFor: true });
    x.status = b.status; x.melding = b.melding || ""; if (b.versjon) x.versjon = b.versjon;
    if (b.status !== "startet") x.ferdig = naa; else x.startet = naa;
    await st.put(k, ko);
    return json({ kommando: x });
  }
  if (sti === "/cloud/kommandoer") {
    const ut = {};
    for (const id of (b.ider || []).slice(0, 500)) {
      const l = (await st.get("kq:" + id)) || [];
      for (const x of l) if ((x.status === "venter" || x.status === "sendt" || x.status === "startet") && naa - x.t > KOMMANDO_TIDSAVBRUDD) { x.status = "tidsavbrudd"; x.ferdig = naa; }
      ut[id] = l;
    }
    return json({ kommandoer: ut });
  }
  return null;
}

/** POST /api/hjem/konto/servere/<id>/kommando {type} (eieren eller admin på serveren). */
async function kommandoFraKonto(env, epost, id, b) {
  const reg = registerStub(env);
  const srv = (await (await intern(reg, "/cloud/server-hent", { id })).json()).server;
  const rolle = srv ? medlemmer(srv).find((x) => x.epost === epost)?.rolle : null;
  if (!srv || !rolle) return feil(404, "ukjent server");
  if (rolle !== "owner" && rolle !== "admin") return feil(403, "bare eieren eller en administrator kan oppdatere serveren");
  const type = String(b.type || "");
  if (!KOMMANDO_TYPER.includes(type)) return feil(400, "type må være oppdater eller rull-tilbake");
  const o = srv.oppdatering;
  if (!o || !o.kan) return feil(409, "serveren støtter ikke oppdatering fra Skjold Cloud");
  if (type === "rull-tilbake" && !o.tilbake) return feil(409, "serveren kan ikke rulle tilbake");
  if (type === "oppdater" && !nyereVersjon(srv.version, o.siste)) return feil(409, "serveren har allerede siste versjon");
  const rl = await (await intern(reg, "/cloud/tell", { nokkel: "ko|" + srv.id, maks: KOMMANDO_PER_TIME })).json();
  if (!rl.ok) return feil(429, "for mange kommandoer til denne serveren – prøv igjen om en time");
  const r = await (await intern(reg, "/cloud/kommando-ny", { id: srv.id, type, versjon: type === "oppdater" ? o.siste : o.forrige, av: epost })).json();
  if (r.feil) return feil(409, "serveren har allerede en kommando som venter");
  await logg(env, "cloud_kommando", srv.eier, { tekst: (srv.name || srv.kind) + ": " + type + (r.kommando.versjon ? " til " + r.kommando.versjon : "") + (epost !== srv.eier ? " (av " + epost + ")" : "") });
  return json({ kommando: r.kommando }, 202);
}

/** POST /api/cloud/servers/<id>/kommando/<kid> (Basic): resultatet fra serveren. */
async function kommandoSvar(req, env, reg, id, kid, svar) {
  if (req.method !== "POST") return svar({ error: "method_not_allowed" }, 405);
  const { srv, feil: avvist } = await postServer(req, env, reg, svar);
  if (avvist) return avvist;
  if (srv.id !== id) return svar({ error: "invalid_client" }, 401);
  const b = await lesJson(req);
  const status = String(b.status || "");
  if (!["startet", "ok", "feil"].includes(status)) return svar({ error: "invalid_request", error_description: "status må være startet, ok eller feil" }, 400);
  if (b.versjon != null && !VERSJON.test(String(b.versjon))) return svar({ error: "invalid_request", error_description: "versjon er ugyldig" }, 400);
  const melding = String(b.melding || "").replace(/[\r\n]+/g, " ").trim().slice(0, 300);
  const r = await (await intern(reg, "/cloud/kommando-svar", { id: srv.id, kid, status, melding, versjon: b.versjon == null ? "" : String(b.versjon) })).json();
  if (r.feil) return svar({ error: "not_found" }, 404);
  if (r.ferdigFor) return svar({ ok: true, kommando: { id: kid, status: r.kommando.status } });
  const x = r.kommando, navn = srv.name || servertype(srv.kind)?.navn || srv.kind;
  if (status === "ok" && x.versjon && x.type === "oppdater") {
    // Versjonen vises med en gang; neste hjerteslag bekrefter den.
    const fersk = (await (await intern(reg, "/cloud/server-hent", { id: srv.id })).json()).server;
    if (fersk) await intern(reg, "/cloud/server-lagre", { server: { ...fersk, version: x.versjon } });
  }
  if (status !== "startet") {
    const hva = x.type === "oppdater" ? "oppdatert" : "rullet tilbake";
    await leverVarsel(env, { ...(status === "ok"
      ? { nivå: "info", tittel: `${navn} er ${hva}${x.versjon ? " til " + x.versjon : ""}`, tekst: melding }
      : { nivå: "advarsel", tittel: `${navn} ble ikke ${hva}`, tekst: melding || "Serveren meldte en feil." }),
      lenke: (env.OIDC_ISSUER || (env.PASSKEY_RP_ID ? "https://hjem." + env.PASSKEY_RP_ID : "")).replace(/\/$/, "") + "/konto/?side=status", tjeneste: "Skjold Cloud", kind: srv.kind,
      server: srv.id, serverNavn: navn, t: Math.floor(Date.now() / 1000) }, [...new Set([srv.eier, x.av].filter(Boolean))]);
    await logg(env, "cloud_kommando_svar", srv.eier, { tekst: navn + ": " + x.type + " – " + status + (melding ? " (" + melding.slice(0, 80) + ")" : "") });
  }
  return svar({ ok: true, kommando: { id: x.id, status: x.status } });
}

// ---------- Skjold Stack: én Stack per bolig ----------
// Hver bolig (leiligheten, hytta, foreldrene …) har sin egen Skjold Stack. Stack melder boligens navn, lokale adresser
// og nett (CIDR) i hjerteslaget (PUT /api/cloud/servers/<id>), og Cloud lagrer boligens offentlige IP (bare en hash) med
// tidspunkt. /stack (og GET /api/stack/her) sammenligner den besøkendes IP med boligene og sender til riktig Stack:
// først den lokale adressen (prøves fra nettleseren), ellers tunnelen. Uten treff: sist brukte bolig, så standard.
const BOLIG_IP_SEK = 24 * 3600;   // en IP som ikke er meldt på et døgn, regnes ikke som «her»
const BOLIG_COOKIE = "skjold_stack_bolig";
// Bolig valgt for hånd («Bytt bolig»): Stack sender deg ikke videre til boligen du er i, før valget går ut (12 timer).
const BOLIG_VALGT_COOKIE = "skjold_stack_valgt";
/** Boligen etter et hjerteslag eller en ny kobling: id-en og valgene i Cloud blir stående, navn og nett kommer fra Stack. */
function flettBolig(gml, inn) {
  const b = { ...(gml || {}) };
  if (!b.id) b.id = "bol_" + tilfeldig(12, "abcdefghijklmnopqrstuvwxyz0123456789");
  if (inn) {
    // Har eieren gitt boligen et navn i Cloud, gjelder det til navnet blir byttet i Stack igjen.
    if (b.egetNavn && inn.navn && inn.navn !== b.navnVed) { delete b.egetNavn; delete b.navnVed; }
    if (inn.navn) b.navn = inn.navn;
    b.nett = inn.nett;
  }
  return b;
}
/** Hash av den offentlige IP-en (CF-Connecting-IP) og når den ble sett. Selve adressen lagres ikke. */
async function boligIp(req, naa) {
  const ip = req.headers.get("cf-connecting-ip") || "";
  return ip ? { ip: (await sha256hex("skjold-bolig-ip:" + ip)).slice(0, 40), ipSett: naa } : {};
}
const besokIp = async (req) => (await boligIp(req, 0)).ip || "";
/** Navnet brukerne ser: navnet fra Cloud, navnet fra Stack, servernavnet eller adressen. */
function boligNavn(srv) {
  const b = srv.bolig || {};
  if (b.egetNavn || b.navn) return b.egetNavn || b.navn;
  const n = String(srv.name || "").trim();
  if (n && !/^skjold( stack)?$/i.test(n)) return n;
  return srv.remote && srv.remote.enabled ? srv.remote.hostname.split(".")[0] : "Skjold Stack";
}
/** Én bolig slik appene og /stack ser den. `ip` er den besøkendes hash (tom = ukjent), `sist` er sist brukte bolig-id. */
function visBolig(srv, ip, naa, sist) {
  const b = srv.bolig || {};
  const lokal = ((srv.urls && srv.urls.local) || []).filter((u) => { try { return !/^172\.(1[7-9]|2\d|3[01])\./.test(new URL(u).hostname); } catch { return false; } });
  const url = srv.remote && srv.remote.enabled ? srv.remote.url : (srv.urls && srv.urls.remote) || "";
  return { id: b.id || srv.id, server_id: srv.id, navn: boligNavn(srv), url, lokal, nett: b.nett || [],
    standard: !!b.standard, sist_brukt: !!sist && sist === (b.id || srv.id),
    her: !!ip && b.ip === ip && naa - (b.ipSett || 0) < BOLIG_IP_SEK,
    ip_kjent: !!b.ipSett, sett: srv.sist || null, pa_nett: !!srv.sist && naa - srv.sist < 900 };
}
const boligRekke = (a, b) => (b.her - a.her) || (b.standard - a.standard) || String(a.navn).localeCompare(String(b.navn), "nb");
/**
 * Hvilken bolig skal /stack åpne? → {bolig, grunn, prov}. `prov` er boligene nettleseren skal prøve den lokale adressen til
 * (i rekkefølge) før den bruker tunnelen. grunn: ip (én treff), delt-ip (flere boliger bak samme IP), sist, standard, nyest, ingen.
 */
export function velgBolig(boliger) {
  if (!boliger.length) return { bolig: null, grunn: "ingen", prov: [] };
  const treff = boliger.filter((b) => b.her);
  const blant = (l) => l.find((b) => b.sist_brukt) || l.find((b) => b.standard);
  const nyest = (l) => [...l].sort((a, b) => (b.sett || 0) - (a.sett || 0))[0];
  if (treff.length === 1) return { bolig: treff[0], grunn: "ip", prov: treff };
  if (treff.length > 1) { const v = blant(treff) || nyest(treff); return { bolig: v, grunn: "delt-ip", prov: [v, ...treff.filter((b) => b !== v)] }; }
  const v = boliger.find((b) => b.sist_brukt) || boliger.find((b) => b.standard) || nyest(boliger);
  // Reserve: boliger som aldri har meldt IP-en sin (eldre Stack), prøves lokalt fra nettleseren.
  return { bolig: v, grunn: v.sist_brukt ? "sist" : v.standard ? "standard" : "nyest", prov: boliger.filter((b) => !b.ip_kjent && b.lokal.length) };
}
/**
 * Boligene for en innlogget bruker (konto-appen, /stack og appene). Også under /api/stack/ (CORS for Stack-adressene).
 *   GET    …/stack/boliger           → {boliger:[{id,server_id,navn,url,lokal,nett,standard,sist_brukt,her,ip_kjent,sett,pa_nett}], her}
 *   GET    …/stack/her[?sist=<id>]   → {bolig, grunn, prov, boliger, valgt} (valgt: bolig valgt for hånd de siste 12 timene)
 *   PUT    …/stack/boliger/<id>      {navn?, standard?} → nytt navn (tomt = navnet fra Stack) og standard bolig
 *   DELETE …/stack/boliger/<id>      → fjerner Stack-en fra kontoen (som «Fjern fra kontoen» under Koblede servere)
 */
async function boligApi(req, env, epost, url) {
  const reg = registerStub(env), m = req.method, naa = Math.floor(Date.now() / 1000);
  const del = url.pathname.replace(/^\/api\/(hjem\/)?stack/, "");
  const svar = (d, s = 200) => json(d, s, { "cache-control": "no-store" });
  const mine = async () => (await (await intern(reg, "/cloud/servere", { eier: epost })).json()).servere.filter((x) => x.kind === "skjold-stack");
  const sist = String(url.searchParams.get("sist") || cookie(req, BOLIG_COOKIE) || "").slice(0, 40);
  const alle = async () => { const ip = await besokIp(req); return (await mine()).map((x) => visBolig(x, ip, naa, sist)).sort(boligRekke); };
  if (del === "/boliger" && m === "GET") { const l = await alle(); return svar({ boliger: l, her: (l.find((b) => b.her) || {}).id || null }); }
  if (del === "/her" && m === "GET") {
    const l = await alle(), valgt = cookie(req, BOLIG_VALGT_COOKIE);
    return svar({ ...velgBolig(l), boliger: l, valgt: l.some((b) => b.id === valgt) ? valgt : null });
  }
  const mb = /^\/boliger\/([a-z0-9_]{4,40})$/.exec(del);
  if (!mb) return feil(404, "finnes ikke");
  const liste = await mine();
  const srv = liste.find((x) => (x.bolig && x.bolig.id) === mb[1] || x.id === mb[1]);
  if (!srv) return feil(404, "ukjent bolig");
  if (m === "PUT") {
    const b = await lesJson(req);
    srv.bolig = flettBolig(srv.bolig, null);
    if (b.navn !== undefined) {
      const navn = String(b.navn || "").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
      if (navn) { srv.bolig.egetNavn = navn; srv.bolig.navnVed = srv.bolig.navn || ""; } else { delete srv.bolig.egetNavn; delete srv.bolig.navnVed; }
    }
    if (b.standard !== undefined) {
      for (const x of liste) if (x.id !== srv.id && x.bolig && x.bolig.standard) { delete x.bolig.standard; await intern(reg, "/cloud/server-lagre", { server: x }); }
      if (b.standard) srv.bolig.standard = true; else delete srv.bolig.standard;
    }
    await intern(reg, "/cloud/server-lagre", { server: srv });
    await logg(env, "stack_bolig_endret", epost, { tekst: boligNavn(srv) + (b.standard ? " (standard)" : "") });
    return svar({ ok: true, bolig: visBolig(srv, await besokIp(req), naa, sist) });
  }
  if (m === "DELETE") return servereApi(req, env, epost, "/servere/" + srv.id, {});
  return feil(405, "metode ikke støttet");
}
/**
 * CORS for /api/stack/*: Stack-ene på Skjold-adressene (https://stack.<sone> og https://stack-<navn>.<sone>) kan lese svaret
 * med innloggingen sin. Andre underdomener godtas ikke: fjerntilgangen gir dem ut til andres servere (media-…, drive-… med
 * innhold brukerne laster opp), og cookiene sendes til dem fordi de er samme nettsted (se SIKKERHET.md).
 */
export function stackOpphav(o, sone) {
  if (!sone) return false;
  let u;
  try { u = new URL(String(o || "")); } catch { return false; }
  if (u.protocol !== "https:" || u.port || u.username || u.password) return false;
  const s = String(sone || "").toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp("^stack(-[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])?)?\\." + s + "$").test(u.hostname.toLowerCase());
}
function stackCors(req, env, r) {
  const o = req.headers.get("origin") || "";
  let ok = stackOpphav(o, tunnelSone(env));
  if (!ok && o && String(env.TILLATTE_OPPHAV || "").split(/[,\s]+/).includes(o)) ok = true;
  const ny = new Response(r.body, r);
  ny.headers.append("vary", "origin");
  if (ok) {
    ny.headers.set("access-control-allow-origin", o);
    ny.headers.set("access-control-allow-credentials", "true");
    ny.headers.set("access-control-allow-methods", "GET, OPTIONS");
    ny.headers.set("access-control-max-age", "600");
  }
  return ny;
}
/**
 * /stack: mellomsiden som åpner Stack for boligen du er i. ?velg=1 viser velgeren («Bytt bolig»), ?bolig=<id> åpner den
 * boligen (og husker den som sist brukt). Lokale adresser prøves fra nettleseren (GET <lokal>/api/bolig/ping, 1,5 s).
 */
async function stackSide(req, env, url) {
  if (!(await bruker(req, env))) return new Response(null, { status: 302, headers: { location: "/inn?neste=" + encodeURIComponent("/stack" + url.search), "cache-control": "no-store" } });
  const js = `const Q=new URLSearchParams(location.search),$=(i)=>document.getElementById(i),C=${JSON.stringify(BOLIG_COOKIE)};
const esc=(s)=>String(s??'').replace(/[&<>"']/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const ck=(n,v,s)=>{document.cookie=n+'='+encodeURIComponent(v)+'; Path=/; Max-Age='+s+'; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'');};
const husk=(id,valgt)=>{ck(C,id,31536000);if(valgt)ck(${JSON.stringify(BOLIG_VALGT_COOKIE)},id,43200);};
const siden=(t)=>{if(!t)return'aldri sett';const s=Math.max(0,Date.now()/1000-t);return s<120?'sett nå':s<3600?'sett for '+Math.floor(s/60)+' min siden':s<86400?'sett for '+Math.floor(s/3600)+' t siden':'sett for '+Math.floor(s/86400)+' d siden';};
let D=null,avbrutt=false;
async function ping(b){if(!b.lokal||!b.lokal.length)return'';const v=b.lokal.map((u)=>fetch(u.replace(/\\/+$/,'')+'/api/bolig/ping',{mode:'cors',cache:'no-store',credentials:'omit',targetAddressSpace:'local',signal:AbortSignal.timeout(1500)})
.then((r)=>r.json()).then((j)=>{if(j&&j.bolig===b.id)return u.replace(/\\/+$/,'');throw 0;}));try{return await Promise.any(v);}catch{return'';}}
async function gaa(b,prov){husk(b.id);$('t').textContent='Åpner Stack i '+b.navn+' …';$('s').textContent='Prøver adressen på hjemmenettet først.';
for(const x of prov){const u=await ping(x);if(avbrutt)return;if(u){husk(x.id);location.replace(u+'/');return;}}
if(avbrutt)return;if(b.url){location.replace(b.url);return;}
vis('Stack i '+b.navn+' har ingen Skjold-adresse, og svarte ikke på hjemmenettet.');}
function vis(melding){avbrutt=true;$('t').textContent='Bytt bolig';$('s').textContent=melding||'Velg hvilken Stack du vil åpne.';$('v').style.display='none';
$('l').innerHTML=(D.boliger||[]).map((b)=>'<button class="bo" data-id="'+esc(b.id)+'"><b>'+esc(b.navn)+(b.standard?' <small>· standard</small>':'')+'</b><span class="'+(b.her?'her':'')+'">'+(b.her?'Her nå':siden(b.sett))+(b.url?'':' · bare hjemmenettet')+'</span></button>').join('')||'<p>Ingen Skjold Stack er koblet til kontoen ennå.</p>';
for(const k of document.querySelectorAll('.bo'))k.onclick=()=>{const b=D.boliger.find((x)=>x.id===k.dataset.id);avbrutt=false;$('l').innerHTML='';$('v').style.display='';husk(b.id,1);gaa(b,[b]);};}
$('v').onclick=()=>vis();
(async()=>{const r=await fetch('/api/hjem/stack/her',{credentials:'same-origin'});D=await r.json().catch(()=>({}));
if(r.status===401){$('t').textContent='Bekreft at det er deg';$('s').innerHTML='Åpne <a href="/konto/">Skjold Cloud</a> og bekreft innloggingen, og prøv igjen.';$('v').style.display='none';return;}
if(!r.ok){$('t').textContent='Det gikk ikke';$('s').textContent=D.feil||D.error||'Prøv igjen om litt.';$('v').style.display='none';return;}
const valgt=Q.get('bolig')&&D.boliger.find((b)=>b.id===Q.get('bolig'));
if(valgt){husk(valgt.id,1);return gaa(valgt,[valgt]);}
if(Q.has('velg')||!D.bolig)return vis(D.bolig?'':'Ingen Skjold Stack er koblet til kontoen ennå.');
const prov=D.prov.some((b)=>b.id===D.bolig.id)?D.prov:[...D.prov,D.bolig];
gaa(D.bolig,D.grunn==='ip'||D.grunn==='delt-ip'||!D.bolig.url?prov:D.prov);})().catch((e)=>{$('t').textContent='Det gikk ikke';$('s').textContent=String(e.message||e);});`;
  const innhold = `<span class="m">SKJOLD STACK</span><h1 id="t">Finner boligen din …</h1><p id="s">Ser hvor du er.</p><div id="l" class="r kol"></div>
<button id="v">Bytt bolig</button><small><a href="/konto/?side=cloud" style="color:#8b8b86">Boligene styres i Skjold Cloud</a></small>
<style>.bo{height:auto!important;padding:12px 16px!important;display:flex!important;flex-direction:column;align-items:flex-start!important;gap:2px;text-align:left}.bo span{font-weight:400;font-size:13px;color:#8b8b86}.bo span.her{color:#7fd69b}.bo small{color:#f0c46a}</style>
<script>${js}</script>`;
  const r = html(side("Skjold Stack", innhold));
  // Mellomsiden må kunne spørre Stack på hjemmenettet (http://192.168.1.20:8080/api/bolig/ping).
  r.headers.set("content-security-policy", r.headers.get("content-security-policy").replace("connect-src 'self'", "connect-src 'self' http: https:"));
  return r;
}
/** Tjenestene med lagringsgrense per person (Drive og Bilder følger quota_bytes fra medlemslisten). */
const MED_KVOTE = new Set(["skjold-drive", "skjold-bilder"]);
const KVOTE_MAKS = 1024 ** 5;   // 1 PB
/**
 * kvote fra brukeren: undefined = ikke endre, "tjeneste" = ikke styrt fra Cloud (tjenesten bestemmer, en lokal grense
 * blir stående), null/0/"" = ingen grense, tall = byte. Gir {feil} ved ugyldig verdi.
 */
function lesKvote(v) {
  if (v === undefined) return { kvote: undefined };
  if (v === "tjeneste") return { kvote: "tjeneste" };
  if (v === null || v === "" || v === 0) return { kvote: null };
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < 100 * 1024 ** 2 || n > KVOTE_MAKS) return { feil: "lagringsgrensen må være mellom 100 MB og 1 PB" };
  return { kvote: n };
}
/** Del en koblet server med en person (medlem eller administrator, og evt. lagringsgrense). Gir en feil-Response, eller null. */
async function delServer(env, reg, epost, srv, hvem, admin, kvoteInn) {
  const e = String(hvem || "").trim().toLowerCase(), liste = srv.medlemmer || [];
  if (!gyldigEpost(e)) return feil(400, "skriv en gyldig e-postadresse");
  if (e === srv.eier) return feil(400, "du eier serveren");
  const gml = liste.find((x) => x.epost === e);
  if (!gml && liste.length >= 50) return feil(409, "høyst 50 personer per server");
  const rolle = admin ? "admin" : "member";
  const { kvote, feil: kf } = lesKvote(MED_KVOTE.has(srv.kind) ? kvoteInn : undefined);
  if (kf) return feil(400, kf);
  // kvoteValgt: «Ingen grense» er et bevisst valg (eldre oppføringer med kvote: null kom av en feil i tabellen og
  // skal ikke overskrive en grense satt i tjenesten).
  const kv = kvote !== undefined && kvote !== "tjeneste" ? { kvote, kvoteValgt: true } : {};
  const uendret = gml && gml.rolle === rolle && (kvote === undefined || gml.kvote === kvote || (kvote === "tjeneste" && !("kvote" in gml)));
  if (uendret) return null;
  const utenKvote = ({ kvote: _k, kvoteValgt: _v, ...x }) => x;   // «tjeneste»: Cloud slutter å styre grensen
  srv.medlemmer = gml ? liste.map((x) => (x.epost === e ? { ...(kvote === "tjeneste" ? utenKvote(x) : x), rolle, ...kv } : x)) : [...liste, { epost: e, rolle, ...kv, lagtTil: Math.floor(Date.now() / 1000) }];
  await intern(reg, "/cloud/server-lagre", { server: srv });
  await cloudFlis(env, e, srv, false, srv.eier);
  await logg(env, "cloud_deling", epost, { tekst: srv.name + " → " + e + (admin ? " (administrator)" : "") + (kvote !== undefined ? ", grense: " + (kvote === "tjeneste" ? "styres i tjenesten" : kvote ? Math.round(kvote / 1024 ** 3) + " GB" : "ingen") : "") });
  return null;
}
async function fjernFraServer(env, reg, epost, srv, e) {
  srv.medlemmer = (srv.medlemmer || []).filter((x) => x.epost !== e);
  await intern(reg, "/cloud/server-lagre", { server: srv });
  if (srv.kind === "skjold-lab") await intern(kontoStub(env,e), "/pakker/slett", {server:srv.id});
  await cloudFlis(env, e, srv, true);
  await logg(env, "cloud_deling_fjernet", epost, { tekst: srv.name + " → " + e });
}

// ---------- «Inviter person»: del tjenester og hjem, og send invitasjonen fra noreply@, i ett steg ----------
// Invitasjonen er en engangslenke (/inviter/<token>) som virker i INV_DAGER dager. Bare tokenets hash lagres. Lenken
// logger inn en NY konto (aldri brukt, uten passkey og totrinn); etterpå lager personen en passkey. En konto som
// allerede er i bruk, sendes til den vanlige innloggingen – lenken er aldri en snarvei forbi passkey eller totrinn.
const INV_DAGER = 7;
const INV_PER_TIME = 20;   // invitasjoner per konto i timen
/** Hjemmene personen eier: [{id, navn, medlemmer}] */
async function eideSteder(env, epost) {
  const { steder } = await (await intern(kontoStub(env, epost), "/liste")).json();
  const ut = [];
  for (const s of (steder || []).slice(0, 50)) {
    const r = await intern(stedStub(env, s.id), "/admin", {});
    if (r.ok) { const d = await r.json(); if (d.eier === epost) ut.push({ id: s.id, navn: d.navn, medlemmer: d.medlemmer || [] }); }
  }
  return ut;
}
/** Legg til / fjern et medlem i et hjem som eieren (samme vei som «Delt med» i appen). */
async function hjemMedlem(env, eier, stedId, hvem, fjern) {
  const h = new Headers({ "content-type": "application/json", "x-skjold-bruker": eier });
  const r = await stedStub(env, stedId).fetch(new Request("https://do/u/medlemmer" + (fjern ? "/" + encodeURIComponent(hvem) : ""),
    { method: fjern ? "DELETE" : "POST", headers: h, body: fjern ? undefined : JSON.stringify({ epost: hvem }) }));
  if (r.ok) {
    await synkMedlemmer(env, stedId, await r.clone().json());
    await logg(env, "deling", eier, { sted: stedId, tekst: (fjern ? "DELETE " : "POST ") + "/medlemmer " + hvem });
  }
  return r;
}
async function lagInvitasjon(env, url, eier, e, ting, melding, godkjent = false) {
  const reg = registerStub(env);
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  await intern(reg, "/inv-ny", { godkjent, hash: await sha256hex("inv:" + token), epost: e, av: eier, exp: Math.floor(Date.now() / 1000) + INV_DAGER * 86400 });
  const lenke = utsteder(env, url) + "/inviter/" + token;
  if (!post.postOppsett(env).aktiv) return { lenke, sendt: false, grunn: "ikke_satt_opp" };
  const info = await (await intern(kontoStub(env, eier), "/konto/info", { epost: eier })).json();
  const m = post.MALER.invitasjon({ fraNavn: info.navn || eier, til: e, ting, lenke, melding, dager: INV_DAGER });
  const r = await post.send(env, connect, { til: e, ...m, mal: "invitasjon" });
  await logg(env, "invitasjon", eier, { tekst: post.maskert(e) + (r.sendt ? ": sendt" : ": ikke sendt (" + r.grunn + ")") });
  return { lenke, sendt: !!r.sendt, grunn: r.sendt ? undefined : r.grunn };
}
/**
 * /api/hjem/konto/personer – alle du deler med, samlet:
 *   GET                              → {personer:[{epost,navn,servere:[{id,name,rolle}],steder:[{id,navn}],invitert}], servere, steder, post}
 *   POST {epost, servere:[{id,admin}], steder:[id], melding?}  → deler alt og sender invitasjonen → {ok, sendt, grunn?, lenke}
 *   POST /<epost>/invitasjon         → ny invitasjonslenke (den gamle slutter å virke)
 *   PUT {servere:[{id,rolle,kvote?}], steder:[id]} på /<epost> → endrer tilgangen (det som mangler, fjernes)
 *   DELETE /<epost>                  → fjerner personen fra alle serverne og hjemmene dine, og invitasjonen
 */
async function personerApi(req, env, epost, del, b, url) {
  const reg = registerStub(env), m = req.method;
  const servere = async () => (await (await intern(reg, "/cloud/servere", { eier: epost })).json()).servere;
  if (del === "/personer" && m === "GET") {
    const [sv, st, inv] = await Promise.all([servere(), eideSteder(env, epost), intern(reg, "/inv-liste", { av: epost }).then((r) => r.json())]);
    const p = new Map();
    const hent = (e) => { if (!p.has(e)) p.set(e, { epost: e, navn: "", servere: [], steder: [], invitert: null }); return p.get(e); };
    for (const s of sv) for (const x of s.medlemmer || []) if (x.epost !== epost) hent(x.epost).servere.push({ id: s.id, name: s.name, kind: s.kind, rolle: x.rolle, ...(typeof x.kvote === "number" || (x.kvote === null && x.kvoteValgt) ? { kvote: x.kvote } : {}) });
    for (const s of st) for (const e of s.medlemmer) if (e !== epost) hent(e).steder.push({ id: s.id, navn: s.navn });
    for (const x of inv.invitasjoner || []) if (x.epost !== epost) hent(x.epost).invitert = { laget: x.laget, utloper: x.exp };
    const personer = await Promise.all([...p.values()].slice(0, 200).map(async (x) => {
      const info = await (await intern(kontoStub(env, x.epost), "/konto/info", { epost: x.epost })).json();
      return { ...x, navn: info.navn || "" };
    }));
    personer.sort((a, b2) => (a.navn || a.epost).localeCompare(b2.navn || b2.epost, "nb"));
    return json({ personer, servere: sv.map((s) => ({ id: s.id, name: s.name, kind: s.kind, kvote: MED_KVOTE.has(s.kind) })), steder: st.map((s) => ({ id: s.id, navn: s.navn })),
      post: post.postOppsett(env).aktiv });
  }
  const tell = async () => (await (await intern(reg, "/cloud/tell", { nokkel: "inv|" + epost, maks: INV_PER_TIME })).json()).ok;
  if (del === "/personer" && m === "POST") {
    const e = String(b.epost || "").trim().toLowerCase();
    if (!gyldigEpost(e)) return feil(400, "skriv en gyldig e-postadresse");
    if (e === epost) return feil(400, "du kan ikke invitere deg selv");
    const melding = String(b.melding || "").slice(0, 500);
    const valgteSv = (Array.isArray(b.servere) ? b.servere : []).slice(0, 50), valgteSt = (Array.isArray(b.steder) ? b.steder : []).map(String).slice(0, 50);
    const sv = await servere(), st = valgteSt.length ? await eideSteder(env, epost) : [];
    for (const v of valgteSv) if (!sv.some((s) => s.id === String(v && v.id))) return feil(404, "ukjent server");
    for (const v of valgteSv) { const kf = lesKvote(v.kvote).feil; if (kf) return feil(400, kf); }
    for (const id of valgteSt) if (!st.some((s) => s.id === id)) return feil(404, "ukjent hjem – du kan bare dele hjem du eier");
    if (!(await tell())) return feil(429, "for mange invitasjoner – prøv igjen om en time");
    const ting = [];
    for (const v of valgteSv) {
      const srv = sv.find((s) => s.id === String(v.id));
      const f = await delServer(env, reg, epost, srv, e, !!v.admin, v.kvote);
      if (f) return f;
      ting.push((servertype(srv.kind)?.navn || "Skjold") + (srv.name && srv.name !== servertype(srv.kind)?.navn ? " («" + srv.name + "»)" : ""));
    }
    for (const id of valgteSt) {
      const r = await hjemMedlem(env, epost, id, e, false);
      if (!r.ok) return r;
      ting.push("hjemmet «" + st.find((s) => s.id === id).navn + "»");
    }
    return json({ ok: true, ...(await lagInvitasjon(env, url, epost, e, ting, melding)) });
  }
  const mp = /^\/personer\/([^/]+)(\/invitasjon)?$/.exec(del);
  if (!mp) return feil(404, "finnes ikke");
  const e = decodeURIComponent(mp[1]).toLowerCase();
  if (!gyldigEpost(e)) return feil(400, "ugyldig e-postadresse");
  if (mp[2] && m === "POST") {
    if (!(await tell())) return feil(429, "for mange invitasjoner – prøv igjen om en time");
    const [sv, st] = await Promise.all([servere(), eideSteder(env, epost)]);
    const ting = [...sv.filter((s) => (s.medlemmer || []).some((x) => x.epost === e)).map((s) => servertype(s.kind)?.navn || s.name),
      ...st.filter((s) => s.medlemmer.includes(e)).map((s) => "hjemmet «" + s.navn + "»")];
    return json({ ok: true, ...(await lagInvitasjon(env, url, epost, e, ting, "")) });
  }
  // Endre hva én person har tilgang til: hele ønsket tilstand. Tjenester og hjem som ikke er med, fjernes. Ingen e-post.
  if (!mp[2] && m === "PUT") {
    if (e === epost) return feil(400, "det er deg");
    const [sv, st] = await Promise.all([servere(), eideSteder(env, epost)]);
    const onsket = (Array.isArray(b.servere) ? b.servere : []).slice(0, 50), onsketSt = new Set((Array.isArray(b.steder) ? b.steder : []).map(String));
    for (const v of onsket) if (!sv.some((s) => s.id === String(v && v.id))) return feil(404, "ukjent server");
    for (const v of onsket) { const kf = lesKvote(v.kvote).feil; if (kf) return feil(400, kf); }
    for (const id of onsketSt) if (!st.some((s) => s.id === id)) return feil(404, "ukjent hjem – du kan bare dele hjem du eier");
    for (const s of sv) {
      const v = onsket.find((x) => String(x.id) === s.id), har = (s.medlemmer || []).some((x) => x.epost === e);
      if (v) { const f = await delServer(env, reg, epost, s, e, v.rolle === "admin" || v.admin === true, v.kvote); if (f) return f; }
      else if (har) await fjernFraServer(env, reg, epost, s, e);
    }
    for (const s of st) {
      const har = s.medlemmer.includes(e);
      if (onsketSt.has(s.id) && !har) { const r = await hjemMedlem(env, epost, s.id, e, false); if (!r.ok) return r; }
      if (!onsketSt.has(s.id) && har) await hjemMedlem(env, epost, s.id, e, true);
    }
    return json({ ok: true });
  }
  if (!mp[2] && m === "DELETE") {
    const [sv, st] = await Promise.all([servere(), eideSteder(env, epost)]);
    for (const s of sv) if ((s.medlemmer || []).some((x) => x.epost === e)) await fjernFraServer(env, reg, epost, s, e);
    for (const s of st) if (s.medlemmer.includes(e)) await hjemMedlem(env, epost, s.id, e, true);
    await intern(reg, "/inv-slett", { av: epost, epost: e });
    return json({ ok: true });
  }
  return feil(405, "metode ikke støttet");
}

// ---------- Skjold Post: e-post fra skjold-lab.com via Proton Mail (src/post.js, README «Skjold Post») ----------
// Uten SMTP_TOKEN virker alt som før: e-posten hoppes over og det logges. Innhold og token logges aldri.
const POST_DEL_PER_SERVER = 30;     // delings-e-poster per server per time
const POST_DEL_PER_MOTTAKER = 5;    // per mottaker per time, fra alle servere til sammen
const POST_INNLOGGING_PER_TIME = 6; // «Ny innlogging» per konto per time
const POST_SIKKERHET_PER_TIME = 20; // sikkerhetsvarsler på e-post per konto per time (varselet i kontoen kommer alltid)
const POST_BREV_PER_TIME = 30;      // «Send e-post» per tjenesteeier per time
const POST_PASSORD_PER_SERVER = 30;   // «Tilbakestill passord» og «Passordet er endret» per server per time
const POST_PASSORD_PER_MOTTAKER = 5;  // per mottaker per time, fra alle servere til sammen
const POST_KAL_MAKS_MOTTAKERE = 10;   // kalender-e-post: mottakere per melding
const POST_KAL_PER_SERVER = 60;       // kalender-e-post: mottakere per server per time
const POST_KAL_PER_SERVER_DAG = 300;  // kalender-e-post: mottakere per server per døgn
const POST_KAL_PER_MOTTAKER = 10;     // per mottaker per time, fra alle servere til sammen
const KALENDER_SERVERE = new Set(["skjold-lab", "skjold-kalender"]);

/** Kjør i bakgrunnen (etter svaret) når det går; ellers vent. Feil svelges – e-post skal aldri stoppe en innlogging. */
function bakgrunn(ctx, p) {
  const trygg = Promise.resolve(p).catch((e) => console.log("Skjold Post: bakgrunnsfeil", String(e && e.message || e)));
  if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(trygg);
  return trygg;
}

async function varsleInnlogging(req, env, epost, enhet, venter) {
  if (!post.postOppsett(env).aktiv || !post.gyldigAdresse(epost)) return;
  const rl = await (await intern(registerStub(env), "/cloud/tell", { nokkel: "pi|" + (await sha256hex(epost)), maks: POST_INNLOGGING_PER_TIME })).json();
  if (!rl.ok) { console.log("Skjold Post: for mange innloggingsvarsler til " + post.maskert(epost) + " – hopper over"); return; }
  const lenke = utsteder(env, new URL(req.url)) + "/konto/?side=sikkerhet";
  const m = post.MALER.ny_innlogging({ enhet: enhet.navn, sted: enhet.sted, tid: Date.now(), lenke, venter });
  const r = await post.send(env, connect, { til: epost, ...m, mal: "ny_innlogging" });
  await logg(env, "post_innlogging", epost, { tekst: r.sendt ? "e-post sendt" : "e-post ikke sendt: " + r.grunn });
}

/**
 * Sikkerhetsvarsel når noe viktig endres på kontoen (passkey, passord, totrinn, ny server): varsel i kontoen (og push)
 * og e-post med Skjold Post. Kan ikke slås av. Feil stopper aldri handlingen.
 * d = {tittel, tekst?, req? (enheten som gjorde endringen), notis?}
 */
async function sikkerhetsVarsel(env, iss, epost, d) {
  try {
    const lenke = iss + "/konto/?side=sikkerhet";
    await leverVarsel(env, { nivå: "advarsel", tittel: d.tittel, tekst: d.tekst || "", lenke, tjeneste: "Skjold-konto", kind: "skjold-konto",
      server: "", serverNavn: "", t: Math.floor(Date.now() / 1000) }, [epost], { tving: true, utenPost: true });
    if (!post.postOppsett(env).aktiv || !post.gyldigAdresse(epost)) return;
    const rl = await (await intern(registerStub(env), "/cloud/tell", { nokkel: "ps|" + (await sha256hex(epost)), maks: POST_SIKKERHET_PER_TIME })).json();
    if (!rl.ok) { console.log("Skjold Post: for mange sikkerhetsvarsler til " + post.maskert(epost) + " – hopper over"); return; }
    const e = d.req ? enhetsnavn(d.req) : {};
    const m = post.MALER.sikkerhet({ tittel: d.tittel, tekst: d.tekst, enhet: e.navn, sted: e.sted, tid: Date.now(), lenke, notis: d.notis });
    const r = await post.send(env, connect, { til: epost, ...m, mal: "sikkerhet" });
    await logg(env, "post_sikkerhet", epost, { tekst: (r.sendt ? "e-post sendt: " : "e-post ikke sendt (" + r.grunn + "): ") + String(d.tittel).slice(0, 80) });
  } catch (e) { console.log("Skjold Post: sikkerhetsvarsel feilet", String(e && e.message || e)); }
}

const avmeldSig = async (env, adresse) => (await oktSign(env, "avmeld|" + adresse)).replace(/\+/g, "-").replace(/\//g, "_").slice(0, 32);
async function avmeldLenke(env, iss, adresse) {
  return iss + "/api/post/avmeld?a=" + encodeURIComponent(adresse) + "&s=" + (await avmeldSig(env, adresse));
}

/** GET: bekreftelsesside (lenkeskannere melder ingen av). POST: meld av (også «List-Unsubscribe=One-Click», RFC 8058). */
async function postAvmeld(req, env, url) {
  const adresse = String(url.searchParams.get("a") || "").toLowerCase();
  const sig = String(url.searchParams.get("s") || "");
  if (!post.gyldigAdresse(adresse) || !likTid(sig, await avmeldSig(env, adresse))) return feilside("Lenken for å melde seg av er ugyldig.", 400);
  if (req.method === "POST") {
    await intern(registerStub(env), "/cloud/post-avmeld", { hash: await sha256hex("post:" + adresse) });
    console.log("Skjold Post: " + post.maskert(adresse) + " meldte seg av delings-e-poster");
    return html(side("Meldt av", `<span class="m">SKJOLD POST</span><h1>Du er meldt av</h1><p>${esc(adresse)} får ikke flere e-poster om delinger fra Skjold.</p>`));
  }
  if (req.method !== "GET") return feil(405, "metode ikke støttet");
  return html(side("Meld deg av", `<span class="m">SKJOLD POST</span><h1>Meld deg av</h1><p>Vil du slutte å få e-poster når noen deler filer, notater eller bilder med ${esc(adresse)} via Skjold?</p>
<form method="post"><button class="b" type="submit">Meld meg av</button></form>`));
}

/**
 * POST /api/cloud/epost/del – en koblet server (Basic server_id:server_secret) ber Skjold Cloud sende «Du har fått tilgang».
 * Skyen bygger e-posten selv fra delingsmalen, så serverne kan ikke sende fritt innhold. Lenken må peke på en av
 * adressene serveren har meldt inn (urls.remote, urls.local eller fjerntilgangen).
 * Kropp: {til, fra_navn, tjeneste?, tittel, lenke, melding?, har_passord?, utloper?} → {sendt, grunn?}
 */
/** Serveren bak Basic server_id:server_secret, eller et ferdig feilsvar (401/403). */
async function postServer(req, env, reg, svar) {
  const basic = /^Basic\s+(.+)$/i.exec(req.headers.get("authorization") || "");
  let id = "", hemmelighet = "";
  try { [id, hemmelighet] = basic ? atob(basic[1].trim()).split(":") : []; } catch { /* ugyldig */ }
  const srv = /^srv_[a-z0-9]+$/.test(id || "") ? (await (await intern(reg, "/cloud/server-hent", { id })).json()).server : null;
  if (!srv || !hemmelighet || !likTid(await sha256hex(hemmelighet), srv.hemmelighet)) {
    return { feil: new Response(JSON.stringify({ error: "invalid_client" }), { status: 401, headers: { "content-type": "application/json", "www-authenticate": 'Basic realm="Skjold Cloud"' } }) };
  }
  if ((await kontoRolle(env, srv.eier)).sperret) return { feil: svar({ error: "access_denied", error_description: "kontoen er sperret" }, 403) };
  return { srv };
}
/** Adressene serveren har meldt inn (urls.remote, urls.local og fjerntilgangen), som origin. Lenker i e-post må starte med en av dem. */
const serverOpphav = (srv) => new Set([srv.urls?.remote, ...(srv.urls?.local || []), srv.remote?.enabled ? srv.remote.url : ""].filter(Boolean)
  .map((u) => { try { return new URL(u).origin; } catch { return ""; } }).filter(Boolean));
/** Gyldig lenke til en av serverens egne adresser, eller null. */
function serverLenke(srv, v) {
  let l;
  try { l = new URL(String(v || "")); } catch { return null; }
  return /^https?:$/.test(l.protocol) && !l.username && !l.password && serverOpphav(srv).has(l.origin) ? l : null;
}

async function postDel(req, env, url, reg, svar) {
  if (req.method !== "POST") return svar({ error: "method_not_allowed" }, 405);
  const { srv, feil: avvist } = await postServer(req, env, reg, svar);
  if (avvist) return avvist;
  const b = await lesJson(req);
  const til = String(b.til || "").trim().toLowerCase();
  if (!post.gyldigAdresse(til)) return svar({ error: "invalid_request", error_description: "til må være én gyldig e-postadresse" }, 400);
  const fraNavn = String(b.fra_navn || "").replace(/[\r\n]+/g, " ").trim().slice(0, 60);
  const tittel = String(b.tittel || "").replace(/[\r\n]+/g, " ").trim().slice(0, 120);
  if (!fraNavn || !tittel) return svar({ error: "invalid_request", error_description: "fra_navn og tittel må oppgis" }, 400);
  const melding = b.melding ? String(b.melding).slice(0, 500) : "";
  const lenke = serverLenke(srv, b.lenke);
  if (!lenke) return svar({ error: "invalid_request", error_description: "lenken må peke på en av adressene til serveren" }, 400);
  const tjeneste = servertype(srv.kind)?.navn || "Skjold";
  const mottaker = await sha256hex("post:" + til);
  if ((await (await intern(reg, "/cloud/post-avmeldt", { hash: mottaker })).json()).avmeldt) return svar({ sendt: false, grunn: "avmeldt" });
  if (!post.postOppsett(env).aktiv) { console.log("Skjold Post: ikke satt opp – deling fra " + tjeneste + " sendes ikke"); return svar({ sendt: false, grunn: "ikke_satt_opp" }); }
  const r1 = await (await intern(reg, "/cloud/tell", { nokkel: "ps|" + srv.id, maks: POST_DEL_PER_SERVER })).json();
  const r2 = r1.ok ? await (await intern(reg, "/cloud/tell", { nokkel: "pm|" + mottaker, maks: POST_DEL_PER_MOTTAKER })).json() : { ok: false };
  if (!r1.ok || !r2.ok) return svar({ error: "slow_down", error_description: "for mange e-poster – prøv igjen om en time" }, 429);
  const iss = utsteder(env, url);
  const m = post.MALER.del({ fraNavn, tjeneste, tittel, lenke: lenke.toString(), melding, til, passord: !!b.har_passord,
    utloper: Number(b.utloper) > Date.now() ? Number(b.utloper) : 0 });
  const avmeld = await avmeldLenke(env, iss, til);
  const r = await post.send(env, connect, { til, ...m, fraNavn: fraNavn + " via Skjold", avmeld: { https: avmeld }, mal: "del" });
  await logg(env, "post_deling", srv.eier, { tekst: tjeneste + " → " + post.maskert(til) + (r.sendt ? ": sendt" : ": ikke sendt (" + r.grunn + ")") });
  return svar(r.sendt ? { sendt: true } : { sendt: false, grunn: r.grunn }, r.sendt || r.grunn !== "midlertidig_feil" ? 200 : 502);
}

/**
 * POST /api/cloud/epost/tilbakestill – «Glemt passordet?» for brukerne på en koblet server (Drive, Bilder …).
 * Autentisering som /epost/del (Basic server_id:server_secret). Skyen bygger e-posten fra malen «Tilbakestill passord»
 * med tjenestenavnet fra serverens type, og sender fra standardavsenderen (ikke-svar@ / noreply@). Lenken må peke på en
 * av adressene serveren har meldt inn. Avmelding gjelder ikke (sikkerhets-e-post som brukeren selv ba om).
 * Kropp: {til, navn?, lenke, utloper_min?, hva?: "tilbakestill" | "endret"} → {sendt, grunn?}
 *   hva = "endret": kvitteringen «Passordet ditt er endret» (lenke = innloggingssiden, valgfri).
 * Grenser: 5 per mottaker og 30 per server i timen (begge slagene til sammen).
 */
async function postTilbakestill(req, env, reg, svar) {
  if (req.method !== "POST") return svar({ error: "method_not_allowed" }, 405);
  const { srv, feil: avvist } = await postServer(req, env, reg, svar);
  if (avvist) return avvist;
  const b = await lesJson(req);
  const hva = b.hva === "endret" ? "endret" : "tilbakestill";
  const til = String(b.til || "").trim().toLowerCase();
  if (!post.gyldigAdresse(til)) return svar({ error: "invalid_request", error_description: "til må være én gyldig e-postadresse" }, 400);
  const navn = String(b.navn || "").replace(/[\r\n]+/g, " ").trim().slice(0, 60);
  const lenke = b.lenke || hva === "tilbakestill" ? serverLenke(srv, b.lenke) : null;
  if ((b.lenke || hva === "tilbakestill") && !lenke) return svar({ error: "invalid_request", error_description: "lenken må peke på en av adressene til serveren" }, 400);
  const min = Math.round(Number(b.utloper_min));
  const minutter = Number.isFinite(min) && min >= 5 && min <= 1440 ? min : 30;
  const tjeneste = servertype(srv.kind)?.navn || "Skjold";
  if (!post.postOppsett(env).aktiv) { console.log("Skjold Post: ikke satt opp – e-post om passord fra " + tjeneste + " sendes ikke"); return svar({ sendt: false, grunn: "ikke_satt_opp" }); }
  const r1 = await (await intern(reg, "/cloud/tell", { nokkel: "pp|" + srv.id, maks: POST_PASSORD_PER_SERVER })).json();
  const r2 = r1.ok ? await (await intern(reg, "/cloud/tell", { nokkel: "ppm|" + (await sha256hex("post:" + til)), maks: POST_PASSORD_PER_MOTTAKER })).json() : { ok: false };
  if (!r1.ok || !r2.ok) return svar({ error: "slow_down", error_description: "for mange e-poster – prøv igjen om en time" }, 429);
  const d = { tjeneste, navn, server: srv.name, lenke: lenke ? lenke.toString() : "", minutter, tid: Date.now() };
  const m = hva === "endret" ? post.MALER.passord_endret(d) : post.MALER.tilbakestill(d);
  const r = await post.send(env, connect, { til, ...m, fraNavn: tjeneste, mal: hva === "endret" ? "passord_endret" : "tilbakestill" });
  await logg(env, "post_passord", srv.eier, { tekst: tjeneste + " (" + (hva === "endret" ? "passord endret" : "tilbakestill") + ") → " + post.maskert(til) + (r.sendt ? ": sendt" : ": ikke sendt (" + r.grunn + ")") });
  return svar(r.sendt ? { sendt: true } : { sendt: false, grunn: r.grunn }, r.sendt || r.grunn !== "midlertidig_feil" ? 200 : 502);
}

/**
 * POST /api/cloud/epost/kalender – kalenderinvitasjon fra en koblet kalenderserver (Skjoldlab eller Skjold Kalender).
 * Autentisering som /epost/del (Basic server_id:server_secret). Skyen bygger HTML og tekst fra kalendermalen, så serveren kan
 * ikke sende fritt innhold. Serveren lager selve iCalendar-fila (UID, SEQUENCE, gjester), og skyen sjekker at den er en enkel
 * VCALENDAR med riktig METHOD. Svarlenkene (Ja / Kanskje / Nei), «Legg til i kalender» og «Åpne» må peke på serverens adresser.
 * Kropp: {type: "invitasjon"|"endring"|"avlysning"|"paminnelse", til: string[] (1–10), fra_navn, svar_til?,
 *         hendelse: {tittel, naar, dato?, om?, sted?, beskrivelse?, arrangor?, gjester?: [{navn, status}]}, melding?,
 *         ics? (påkrevd for invitasjon, endring og avlysning), lenker?: {ja?, kanskje?, nei?, legg_til?, apne?}} → {sendt, grunn?}
 * MIME: multipart/mixed med tekst, HTML og text/calendar; method=REQUEST|CANCEL, pluss invite.ics som vedlegg.
 * Grenser: 10 mottakere per melding, 60 per server i timen og 300 i døgnet, 10 per mottaker i timen.
 */
async function postKalender(req, env, reg, svar) {
  if (req.method !== "POST") return svar({ error: "method_not_allowed" }, 405);
  const { srv, feil: avvist } = await postServer(req, env, reg, svar);
  if (avvist) return avvist;
  if (!KALENDER_SERVERE.has(srv.kind)) return svar({ error: "forbidden", error_description: "bare kalenderservere kan sende kalender-e-post" }, 403);
  const b = await lesJson(req);
  const type = ["invitasjon", "endring", "avlysning", "paminnelse"].includes(b.type) ? b.type : "";
  if (!type) return svar({ error: "invalid_request", error_description: "type må være invitasjon, endring, avlysning eller paminnelse" }, 400);
  const til = [...new Set((Array.isArray(b.til) ? b.til : [b.til]).map((x) => String(x || "").trim().toLowerCase()))].filter(Boolean);
  if (!til.length || til.length > POST_KAL_MAKS_MOTTAKERE || !til.every(post.gyldigAdresse)) {
    return svar({ error: "invalid_request", error_description: `til må være 1–${POST_KAL_MAKS_MOTTAKERE} gyldige e-postadresser` }, 400);
  }
  const h = b.hendelse && typeof b.hendelse === "object" ? b.hendelse : {};
  const ren = (v, n) => String(v ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, n);
  const fraNavn = ren(b.fra_navn, 60), tittel = ren(h.tittel, 200), naar = ren(h.naar, 120);
  if (!fraNavn || !tittel || !naar) return svar({ error: "invalid_request", error_description: "fra_navn, hendelse.tittel og hendelse.naar må oppgis" }, 400);
  const metode = type === "avlysning" ? "CANCEL" : type === "paminnelse" ? "" : "REQUEST";
  const ics = metode ? post.rensIcs(b.ics, metode) : null;
  if (metode && !ics) return svar({ error: "invalid_request", error_description: `ics må være en VCALENDAR med METHOD:${metode}` }, 400);
  const l = b.lenker && typeof b.lenker === "object" ? b.lenker : {};
  const lenker = {};
  for (const k of ["ja", "kanskje", "nei", "legg_til", "apne"]) {
    if (!l[k]) continue;
    const x = serverLenke(srv, l[k]);
    if (!x) return svar({ error: "invalid_request", error_description: "lenkene må peke på en av adressene til serveren" }, 400);
    lenker[k] = x.toString();
  }
  const svarTil = b.svar_til && post.gyldigAdresse(String(b.svar_til).toLowerCase()) ? String(b.svar_til).toLowerCase() : undefined;
  const tjeneste = srv.kind === "skjold-kalender" ? "Skjold Kalender" : "Skjoldlab";
  if (!post.postOppsett(env).aktiv) { console.log("Skjold Post: ikke satt opp – kalender-e-post fra " + tjeneste + " sendes ikke"); return svar({ sendt: false, grunn: "ikke_satt_opp" }); }
  const n = til.length;
  const r1 = await (await intern(reg, "/cloud/tell", { nokkel: "pk|" + srv.id, maks: POST_KAL_PER_SERVER, antall: n })).json();
  const r2 = r1.ok ? await (await intern(reg, "/cloud/tell", { nokkel: "pkd|" + srv.id, maks: POST_KAL_PER_SERVER_DAG, antall: n, vindu: 86400 })).json() : { ok: false };
  let r3 = { ok: r2.ok };
  for (const t of til) {
    if (!r3.ok) break;
    r3 = await (await intern(reg, "/cloud/tell", { nokkel: "pkm|" + (await sha256hex("post:" + t)), maks: POST_KAL_PER_MOTTAKER })).json();
  }
  if (!r3.ok) return svar({ error: "slow_down", error_description: "for mange e-poster – prøv igjen senere" }, 429);
  const gjester = (Array.isArray(h.gjester) ? h.gjester : []).slice(0, 30).map((g) => ({ navn: ren(g?.navn, 80), status: String(g?.status || "") }));
  const m = post.MALER.kalender({ type, fraNavn, tittel, naar, dato: /^\d{4}-\d{2}-\d{2}$/.test(String(h.dato || "")) ? h.dato : "", om: ren(h.om, 40),
    sted: ren(h.sted, 200), beskrivelse: String(h.beskrivelse || "").slice(0, 2000), arrangor: ren(h.arrangor, 80), gjester, melding: String(b.melding || "").slice(0, 1000),
    svar: lenker.ja || lenker.kanskje || lenker.nei ? { ja: lenker.ja, kanskje: lenker.kanskje, nei: lenker.nei } : null, leggTil: lenker.legg_til, apne: lenker.apne,
    tjeneste, til: til.join(", ") });
  const r = await post.send(env, connect, { til, ...m, fraNavn: fraNavn + " via Skjold", svarTil, auto: type === "paminnelse",
    ...(ics ? { kalender: { metode, ics } } : {}), mal: "kalender_" + type });
  await logg(env, "post_kalender", srv.eier, { tekst: tjeneste + " (" + type + ") → " + til.map(post.maskert).join(", ") + (r.sendt ? ": sendt" : ": ikke sendt (" + r.grunn + ")") });
  return svar(r.sendt ? { sendt: true } : { sendt: false, grunn: r.grunn }, r.sendt || r.grunn !== "midlertidig_feil" ? 200 : 502);
}

const EKSEMPEL = { fraNavn: "Kari Nordmann", tjeneste: "Skjold Drive", tittel: "Ferieplaner 2027", lenke: "https://drive.eksempel.no/s/eksempel",
  melding: "Her er planene vi snakket om.", til: "ola@eksempel.no", kode: "482 913", enhet: "Safari på iPhone", sted: "Bergen, NO",
  emne: "Hei fra Skjold Lab", tekst: "Hei!\n\nDette er et brev sendt med Skjold Post.\n\nHilsen Skjold Lab",
  // kalender-malen
  type: "invitasjon", naar: "torsdag 17. desember 2026 kl. 18.00–22.00", dato: "2026-12-17", sted: "Storgata 1, 0155 Oslo",
  beskrivelse: "Vi spiser klokka 19. Ta med godt humør.", gjester: [{ navn: "Ola Nordmann", status: "accepted" }, { navn: "Per", status: "" }],
  svar: { ja: "https://kalender.eksempel.no/svar/eksempel?s=ja", kanskje: "https://kalender.eksempel.no/svar/eksempel?s=kanskje", nei: "https://kalender.eksempel.no/svar/eksempel?s=nei" },
  leggTil: "https://kalender.eksempel.no/svar/eksempel/invite.ics",
  // varsler-malen (e-postsammendraget fra varslingssenteret)
  varsler: [{ nivå: "kritisk", tittel: "Hytta svarer ikke", tekst: "Serveren har ikke meldt seg på over 10 minutter.", tjeneste: "Skjold Cloud", t: 1797000000 },
    { nivå: "advarsel", tittel: "Disken er nesten full", tekst: "Bilder: 92 % brukt.", tjeneste: "Skjold Bilder", t: 1796990000 }] };

/** /api/hjem/post – «Send e-post fra skjold-lab.com» (bare tjenesteeieren, OWNER_EMAILS). */
async function postApi(req, env, epost, rolle, url) {
  const del = url.pathname.slice("/api/hjem/post".length) || "/";
  const o = post.postOppsett(env);
  if (del === "/" && req.method === "GET") {
    return json({ aktiv: o.aktiv, kanSende: rolle.eier, navn: o.navn, vert: o.vert, port: o.port, avsendere: rolle.eier ? o.avsendere.map((x) => x.adresse) : [] });
  }
  if (!rolle.eier) return feil(403, "bare tjenesteeieren kan sende e-post fra domenet");
  const mal = /^\/mal\/([a-z_]+)$/.exec(del);
  if (mal && req.method === "GET") {
    if (!post.MALER[mal[1]]) return feil(404, "ukjent mal");
    const sik = mal[1] === "ny_innlogging" || mal[1] === "sikkerhet";
    return html(post.MALER[mal[1]]({ ...EKSEMPEL, ...(mal[1] === "sikkerhet" ? { tittel: "Ny passkey på Skjold-kontoen", tekst: "Navn: iPhone" } : {}),
      lenke: sik ? utsteder(env, url) + "/konto/?side=sikkerhet" : EKSEMPEL.lenke }).html);
  }
  if (del === "/send" && req.method === "POST") {
    if (!o.aktiv) return feil(503, "Skjold Post er ikke satt opp (SMTP_TOKEN mangler)");
    const b = await lesJson(req);
    const til = [...new Set(String(Array.isArray(b.til) ? b.til.join(",") : b.til || "").split(/[,;\s]+/).map((x) => x.trim().toLowerCase()).filter(Boolean))];
    if (!til.length || til.length > 10 || !til.every(post.gyldigAdresse)) return feil(400, "oppgi 1–10 gyldige mottakere");
    const emne = String(b.emne || "").replace(/[\r\n]+/g, " ").trim().slice(0, 200), tekst = String(b.tekst || "").slice(0, 20000);
    if (!emne || !tekst.trim()) return feil(400, "emne og tekst må fylles ut");
    const fra = String(b.fra || o.standard.adresse).toLowerCase();
    if (!o.avsendere.some((x) => x.adresse === fra)) return feil(400, "ukjent avsender – adressen må ha et SMTP-token");
    const svarTil = b.svarTil && post.gyldigAdresse(String(b.svarTil).toLowerCase()) ? String(b.svarTil).toLowerCase() : undefined;
    const rl = await (await intern(registerStub(env), "/cloud/tell", { nokkel: "pb|" + epost, maks: POST_BREV_PER_TIME })).json();
    if (!rl.ok) return feil(429, "for mange e-poster – prøv igjen om en time");
    const m = post.MALER.brev({ emne, tekst });
    const r = await post.send(env, connect, { fra, fraNavn: String(b.fraNavn || "").replace(/[\r\n]+/g, " ").trim().slice(0, 60) || o.navn, til, ...m, svarTil, auto: false, mal: "brev" });
    await logg(env, "post_brev", epost, { tekst: fra + " → " + til.map(post.maskert).join(", ") + (r.sendt ? ": sendt" : ": ikke sendt (" + r.grunn + ")") });
    return r.sendt ? json({ ok: true, sendt: true }) : json({ feil: "E-posten ble ikke sendt: " + (r.melding || r.grunn), grunn: r.grunn }, 502);
  }
  return feil(404, "finnes ikke");
}

// ---------- Skjold Cloud: auto-kobling mellom serverne på samme konto ----------
// Serverne som er koblet til samme Skjold-konto finner og stoler på hverandre uten nøkler eller adresser å skrive inn.
//   GET  /api/cloud/servers/<id>/naboer[?kind=a,b]   de andre serverne på kontoen: id, type, navn, adresser, sist sett
//   POST /api/cloud/servers/<id>/tjenestetoken       { til: <server_id>, scope } → kortlevd JWT (5 min) til den serveren
// Begge krever serverens egen nøkkel (Basic server_id:server_secret). Ingen hemmeligheter i svarene.
// Tokenet signeres med den samme ES256-nøkkelen som OIDC (JWKS på /.well-known/jwks.json), men kan ikke forveksles
// med et OIDC-token: typ = "skjold-tjeneste" og aud = "skjold-server:<til>". Mottakeren sjekker signatur, iss, aud,
// typ, utløp og scope (se docs/tjenestetoken.md i skjold-repoet).
const TJENESTE_TOKEN_SEK = 300;
const TJENESTE_TOKEN_PER_TIME = 240;      // per server (Backup spør høyst noen ganger i timen; Musikk-status hvert 30. s gjenbruker tokenet)
const TJENESTE_TYP = "skjold-tjeneste";
// Faste scopes: hvem som kan be om dem (fra) og hvem de gjelder (til). "*" = alle typer.
const TJENESTE_SCOPES = {
  "backup.les": { fra: ["skjold-backup"], til: "*", tekst: "lese status og databasekopier" },
  "musikk.klynge": { fra: ["skjold-musikk"], til: ["skjold-musikk"], tekst: "klyngen i Skjold Musikk" },
  "drive.snarvei": { fra: ["skjold-notat", "skjold-skriv"], til: ["skjold-drive"], tekst: "snarveier i Skjold Drive" },
  "glimt.chat": { fra: ["skjold-notat", "skjold-skriv", "skjold-drive", "skjold-kontor"], til: ["skjold-glimt"], tekst: "KI fra Skjold Glimt" },
  // Skjold-enhetene (S1, Node, Touch …) i et hjem på kontoen: GET /enhet/musikk. Ikke en servertype, så ingen server kan be om det.
  "musikk.enhet": { fra: ["skjold-enhet"], til: ["skjold-musikk"], tekst: "Skjold-enhetene bruker Skjold Musikk" },
};
const tjenesteScopeOk = (scope, fra, til) => {
  const s = TJENESTE_SCOPES[scope];
  return !!s && s.fra.includes(fra) && (s.til === "*" || s.til.includes(til));
};
// Typen er det serveren sier om seg selv. Scopes som gjelder alle typer (til: "*", f.eks. backup.les) gis derfor bare til
// servere eieren har valgt: srv.tilgang = { "backup.les": [server-id-er] | "*" } (alle, også servere som kobles til senere).
// Eieren velger på /koble eller under Skjold Cloud → Koblede servere. Servere koblet før dette (uten srv.tilgang) beholder
// tilgangen de hadde, til eieren velger (eller BACKUP_ARV=av).
const VALGTE_SCOPES = Object.keys(TJENESTE_SCOPES).filter((x) => TJENESTE_SCOPES[x].til === "*");
/** Scopes serveren bare får når eieren har valgt mottakerne. */
const valgteScopes = (kind) => VALGTE_SCOPES.filter((x) => TJENESTE_SCOPES[x].fra.includes(kind));
const arvetTilgang = (env, srv) => !srv.tilgang && String(env.BACKUP_ARV || "").toLowerCase() !== "av";
/** Har eieren gitt `fra` dette scopet til `til`? */
function eierValgt(env, fra, scope, til) {
  if (!VALGTE_SCOPES.includes(scope)) return true;
  if (arvetTilgang(env, fra)) return true;
  const t = fra.tilgang && fra.tilgang[scope];
  return t === "*" || (Array.isArray(t) && t.includes(til.id));
}
/** Rens et valg fra eieren: "*" eller id-er til eierens egne servere (ikke serveren selv). */
function rensTilgang(verdi, egne, selv) {
  if (verdi === "*") return "*";
  const ok = new Set(egne.filter((x) => x.id !== selv).map((x) => x.id));
  return [...new Set((Array.isArray(verdi) ? verdi : []).map(String))].filter((x) => ok.has(x)).slice(0, 200);
}
/** 100.64.0.0/10 (Tailscale CGNAT) eller *.ts.net. */
function tailscaleUrl(u) {
  try {
    const h = new URL(u).hostname;
    const m = /^100\.(\d+)\.\d+\.\d+$/.exec(h);
    return (m && +m[1] >= 64 && +m[1] <= 127) || /\.ts\.net$/i.test(h);
  } catch { return false; }
}
function naboVisning(srv) {
  const local = (srv.urls && srv.urls.local) || [];
  return { id: srv.id, server_id: srv.id, kind: srv.kind, name: srv.name, navn: srv.name, produkt: servertype(srv.kind)?.navn || srv.kind,
    version: srv.version || "", urls: { remote: (srv.urls && srv.urls.remote) || "", local: local.filter((u) => !tailscaleUrl(u)), tailscale: local.filter(tailscaleUrl) },
    sist_sett: srv.sist ? new Date(srv.sist * 1000).toISOString() : null };
}
async function naboApi(req, env, iss, id, hva, url) {
  const reg = registerStub(env);
  const svar = (data, status = 200) => json(data, status, { "cache-control": "no-store" });
  const basic = /^Basic\s+(.+)$/i.exec(req.headers.get("authorization") || "");
  let bid = "", hemmelighet = "";
  try { [bid, hemmelighet] = basic ? atob(basic[1].trim()).split(":") : []; } catch { /* ugyldig */ }
  const fra = (await (await intern(reg, "/cloud/server-hent", { id })).json()).server;
  if (!fra || bid !== id || !hemmelighet || !likTid(await sha256hex(hemmelighet), fra.hemmelighet)) {
    return new Response(JSON.stringify({ error: "invalid_client" }), { status: 401, headers: { "content-type": "application/json", "www-authenticate": 'Basic realm="Skjold Cloud"' } });
  }
  if ((await kontoRolle(env, fra.eier)).sperret) return svar({ error: "access_denied", error_description: "kontoen er sperret" }, 403);
  const naa = Math.floor(Date.now() / 1000);
  // «Sist sett»: serveren snakker med Skjold Cloud. Skrives høyst hvert 5. minutt.
  if (!fra.sist || naa - fra.sist > 300) { fra.sist = naa; await intern(reg, "/cloud/server-lagre", { server: fra }); }
  const alle = (await (await intern(reg, "/cloud/servere", { eier: fra.eier })).json()).servere.filter((x) => x.id !== fra.id);

  if (hva === "boliger") {   // Stack per bolig: Stack-ene på kontoen («Bytt bolig» øverst i Stack)
    if (req.method !== "GET") return svar({ error: "method_not_allowed" }, 405);
    if (fra.kind !== "skjold-stack") return svar({ error: "invalid_request", error_description: "bare for Skjold Stack" }, 400);
    const boliger = [fra, ...alle].filter((x) => x.kind === "skjold-stack").map((x) => visBolig(x, "", naa, null)).sort(boligRekke);
    return svar({ boliger, denne: visBolig(fra, "", naa, null).id, velger: iss + "/stack?velg=1" });
  }
  if (hva === "naboer") {
    if (req.method !== "GET") return svar({ error: "method_not_allowed" }, 405);
    const kinds = String(url.searchParams.get("kind") || "").split(",").map((x) => x.trim()).filter(Boolean);
    const valgte = valgteScopes(fra.kind);
    return svar({ servers: alle.filter((x) => !kinds.length || kinds.includes(x.kind)).map((x) => ({ ...naboVisning(x),
      ...(valgte.length ? { scopes: valgte.filter((sc) => tjenesteScopeOk(sc, fra.kind, x.kind) && eierValgt(env, fra, sc, x)) } : {}) })) });
  }

  if (req.method !== "POST") return svar({ error: "method_not_allowed" }, 405);
  const b = await lesJson(req);
  const scope = String(b.scope || "");
  if (!TJENESTE_SCOPES[scope]) return svar({ error: "invalid_scope", error_description: "ukjent scope: " + scope.slice(0, 40) }, 400);
  const til = alle.find((x) => x.id === String(b.til || ""));
  // En server på en annen konto (eller som ikke finnes) ser lik ut: 404, så ingen kan prøve seg fram.
  if (!til) return svar({ error: "unknown_server", error_description: "fant ikke serveren på kontoen din" }, 404);
  if (!tjenesteScopeOk(scope, fra.kind, til.kind)) {
    return svar({ error: "invalid_scope", error_description: `${servertype(fra.kind)?.navn || fra.kind} kan ikke få «${scope}» til ${servertype(til.kind)?.navn || til.kind}` }, 403);
  }
  if (!eierValgt(env, fra, scope, til)) {
    return svar({ error: "access_denied", error_description: `Eieren har ikke gitt ${fra.name || servertype(fra.kind)?.navn || fra.kind} tilgang til «${til.name || til.kind}». Eieren velger serverne under Skjold Cloud → Koblede servere.` }, 403);
  }
  const rl = await (await intern(reg, "/cloud/tell", { nokkel: "tt|" + fra.id, maks: TJENESTE_TOKEN_PER_TIME })).json();
  if (!rl.ok) return svar({ error: "slow_down", error_description: "for mange tokens – prøv igjen om en time" }, 429);
  const claims = { iss, aud: "skjold-server:" + til.id, sub: "skjold-server:" + fra.id, typ: TJENESTE_TYP, kind_fra: fra.kind, kind_til: til.kind,
    konto: await oidcSub(env, fra.eier), scope, iat: naa, nbf: naa - 30, exp: naa + TJENESTE_TOKEN_SEK, jti: tilfeldig(16, ALFANUM) };
  const token = await jwtLag(env, claims);
  // Aktivitetsloggen til kontoen: én linje per par og scope i timen (ikke for hvert token).
  const ny = await (await intern(reg, "/cloud/tell", { nokkel: "ttl|" + fra.id + "|" + til.id + "|" + scope, maks: 1 })).json();
  if (ny.ok) await logg(env, "cloud_tjenestetoken", fra.eier, { tekst: `${fra.name} → ${til.name} (${scope})` });
  return svar({ token, token_type: "Bearer", expires_in: TJENESTE_TOKEN_SEK, scope, aud: claims.aud, til: naboVisning(til) });
}

/** GET /enhet/musikk: Musikk-serverne på eierens konto, med et tjenestetoken (5 min) til hver. */
async function enhetMusikk(env, iss, enhetId, eier) {
  const reg = registerStub(env);
  const svar = (data, status = 200) => json(data, status, { "cache-control": "no-store" });
  if ((await kontoRolle(env, eier)).sperret) return svar({ error: "access_denied", error_description: "kontoen er sperret" }, 403);
  const servere = (await (await intern(reg, "/cloud/servere", { eier })).json()).servere
    .filter((x) => tjenesteScopeOk("musikk.enhet", "skjold-enhet", x.kind)).slice(0, 5);
  if (!servere.length) return svar({ servers: [] });
  const rl = await (await intern(reg, "/cloud/tell", { nokkel: "tte|" + enhetId, maks: TJENESTE_TOKEN_PER_TIME })).json();
  if (!rl.ok) return svar({ error: "slow_down", error_description: "for mange tokens – prøv igjen om en time" }, 429);
  const naa = Math.floor(Date.now() / 1000);
  const konto = await oidcSub(env, eier);
  const ut = [];
  for (const til of servere) {
    const claims = { iss, aud: "skjold-server:" + til.id, sub: "skjold-enhet:" + enhetId, typ: TJENESTE_TYP, kind_fra: "skjold-enhet", kind_til: til.kind,
      konto, scope: "musikk.enhet", iat: naa, nbf: naa - 30, exp: naa + TJENESTE_TOKEN_SEK, jti: tilfeldig(16, ALFANUM) };
    ut.push({ ...naboVisning(til), token: await jwtLag(env, claims), token_type: "Bearer", expires_in: TJENESTE_TOKEN_SEK, scope: "musikk.enhet" });
    const ny = await (await intern(reg, "/cloud/tell", { nokkel: "ttl|" + enhetId + "|" + til.id + "|musikk.enhet", maks: 1 })).json();
    if (ny.ok) await logg(env, "cloud_tjenestetoken", eier, { tekst: `Skjold-enhet ${enhetId} → ${til.name} (musikk.enhet)` });
  }
  return svar({ servers: ut });
}

// ---------- Skjold Cloud: Skjold-enhetene som utganger i Skjold Musikk ----------
// Skjold Musikk viser Skjold-enhetene på kontoen som utganger uten oppsett. Musikk spør med sin egen nøkkel
// (Basic server_id:server_secret), og bare en Skjold Musikk-server får svar.
//   GET  /api/cloud/servers/<id>/enheter
//        → {enheter: [{id, navn, produkt, rom, versjon, online, sist, hjem:{id,navn}, lan:{ip,port}|null, rele|null}]}
//        Enhetene i hjemmene kontoen er med i (og «Uten hjem»). lan er adressen enheten har på hjemmenettet.
//        rele er adressen til Cloud-veien (null når ingen enhet i hjemmet er tilkoblet).
//   GET  /api/cloud/servers/<id>/enheter/<sted>/<enhet>/api/status    navn, produkt og Lyrion-spilleren
//   POST /api/cloud/servers/<id>/enheter/<sted>/<enhet>/api/lms/rpc   {player, cmd} – avspilling via enhetens Lyrion
// Reléet slipper bare disse to stiene gjennom, og bare Lyrion-kommandoene for avspilling (SKY_LMS_KOMMANDOER).
// Enheten avviser selv det den aldri skal gjøre via skyen (pi/ki_amp_daemon.py, SKY_BARE_LOKALT og LMS_SPERRET).
const SKY_ENHET_STIER = new Set(["GET /api/status", "POST /api/lms/rpc"]);
const SKY_LMS_KOMMANDOER = new Set(["status", "playlist", "pause", "play", "stop", "time", "mixer", "power", "serverstatus"]);
const SKY_ENHET_KINDS = ["skjold-musikk"];
const SKY_ENHET_MAKS_HJEM = 20;

// Serveren er autentisert, men eieren er ikke nødvendigvis den som setter opp enheten.
// Match den innloggede brukeren mot en aktiv Cloud-økt med uttrykkelig samtykke.
async function musikkOppsett(req, env, reg, fra, svar) {
  const nei = () => svar({ error: "access_denied" }, 403);
  if (req.method !== "POST" || !fra.client_id) return nei();
  const b = await lesJson(req);
  if (!/^[a-zA-Z0-9]{1,32}$/.test(b?.sub || "") || !/^[a-zA-Z0-9_-]{22}$/.test(b?.ss || "")) return nei();
  const { epost } = await (await intern(reg, "/oidc/sub-hent", { sub: b.sub })).json();
  if (!epost || !medlemmer(fra).some(x => x.epost === epost) || (await familieMedlem(env, epost)).barn) return nei();
  const rolle = await kontoRolle(env, epost);
  if (rolle.sperret) return nei();
  const konto = kontoStub(env, epost);
  const okter = await (await intern(konto, "/okt/liste", {})).json();
  let tillatt = false;
  for (const o of okter) {
    if (rolle.tofa && !o.bekreftet || Date.now() / 1000 - o.sist > OKT_UBRUKT_DAGER * 86400) continue;
    const sid = await rpSid(env, o.sid, fra.client_id);
    const ss = b64url(await sha256(new TextEncoder().encode(sid))).slice(0, 22);
    if (!likTid(ss, b.ss)) continue;
    tillatt = (await (await intern(reg, "/oidc/oppsett", { sjekk: true, epost, okt: o.sid, klient: fra.client_id, sid })).json()).ok;
    break;
  }
  if (!tillatt) return nei();
  const { steder } = await (await intern(konto, "/liste")).json();
  const hjem = [];
  for (const { id } of steder) {
    const r = await intern(stedStub(env, id), "/oversikt", { bruker: epost });
    if (r.ok) {
      const h = await r.json();
      if (!h.egen) hjem.push({ id, navn: h.navn });
    } else if (r.status !== 403 && r.status !== 404) return nei();
  }
  if (!hjem.length) hjem.push({ id: "uten-hjem", navn: "Uten hjem" });
  if (b.sted === undefined) return svar({ hjem });
  if (!hjem.some(h => h.id === b.sted)) return nei();
  const grense = await (await intern(reg, "/cloud/tell", { nokkel: "oppsett|" + epost, maks: 30 })).json();
  if (!grense.ok) return svar({ error: "rate_limited" }, 429);
  const id = b.sted === "uten-hjem" ? await egetSted(env, epost) : b.sted;
  const r = await intern(stedStub(env, id), "/oppsett-kode", { bruker: epost });
  if (r.status !== 201) return nei();
  const { kode } = await r.json();
  await logg(env, "koblingskode", epost, { sted: id, tekst: "Skjold Musikk" });
  return svar({ kode });
}

async function serverEnheter(req, env, iss, id, stedId, enhetId, sti, oppsett = false) {
  const reg = registerStub(env);
  const svar = (data, status = 200) => json(data, status, { "cache-control": "no-store" });
  const basic = /^Basic\s+(.+)$/i.exec(req.headers.get("authorization") || "");
  let bid = "", hemmelighet = "";
  try { [bid, hemmelighet] = basic ? atob(basic[1].trim()).split(":") : []; } catch { /* ugyldig */ }
  const fra = (await (await intern(reg, "/cloud/server-hent", { id })).json()).server;
  if (!fra || bid !== id || !hemmelighet || !likTid(await sha256hex(hemmelighet), fra.hemmelighet)) {
    return new Response(JSON.stringify({ error: "invalid_client" }), { status: 401, headers: { "content-type": "application/json", "www-authenticate": 'Basic realm="Skjold Cloud"' } });
  }
  if (!SKY_ENHET_KINDS.includes(fra.kind)) return svar({ error: "invalid_request", error_description: "bare for Skjold Musikk" }, 403);
  if ((await kontoRolle(env, fra.eier)).sperret) return svar({ error: "access_denied", error_description: "kontoen er sperret" }, 403);
  if (oppsett) return musikkOppsett(req, env, reg, fra, svar);
  const eier = fra.eier;
  const base = iss + "/api/cloud/servers/" + fra.id + "/enheter/";

  if (!stedId) {
    if (req.method !== "GET") return svar({ error: "method_not_allowed" }, 405);
    const konto = kontoStub(env, eier);
    const { steder } = await (await intern(konto, "/liste")).json();
    const { id: eget } = await (await intern(konto, "/eget", {})).json();
    const ider = [...new Set([...(steder || []).map((s) => s.id), ...(eget ? [eget] : [])])].slice(0, SKY_ENHET_MAKS_HJEM);
    const ut = [];
    for (const sid of ider) {
      const r = await intern(stedStub(env, sid), "/enheter-for", { bruker: eier });
      if (!r.ok) { await r.arrayBuffer(); continue; }
      const h = await r.json();
      const noen = h.enheter.some((e) => e.online);
      for (const e of h.enheter) {
        ut.push({ id: e.id, navn: e.navn || "", produkt: e.produkt || "", rom: e.rom || "", versjon: e.versjon || null, online: !!e.online,
          sist: e.sist ? new Date(e.sist * 1000).toISOString() : null,
          hjem: { id: h.id, navn: h.egen ? "Uten hjem" : h.navn },
          lan: e.lan && privatIp(e.lan.ip) ? { ip: e.lan.ip, port: Number(e.lan.port) || 8765 } : null,
          rele: noen && (e.online || e.lan) ? base + h.id + "/" + encodeURIComponent(e.id) + "/api" : null });
      }
    }
    return svar({ enheter: ut.slice(0, 100) });
  }

  // Cloud-veien til én enhet: bare status og Lyrion-kommandoene for avspilling.
  if (!SKY_ENHET_STIER.has(req.method + " " + sti)) return svar({ error: "forbidden", error_description: "denne stien kan ikke nås fra Skjold Musikk" }, 403);
  let enhet = "";
  try { enhet = decodeURIComponent(enhetId); } catch { return svar({ error: "invalid_request" }, 400); }
  if (!/^[\w.-]{1,64}$/.test(enhet)) return svar({ error: "invalid_request", error_description: "ugyldig enhet" }, 400);
  let kropp;
  if (req.method === "POST") {
    kropp = await req.text();
    if (kropp.length > 16 * 1024) return svar({ error: "invalid_request", error_description: "for stor forespørsel" }, 413);
    let b = null;
    try { b = JSON.parse(kropp); } catch { /* ugyldig */ }
    const cmd = b && Array.isArray(b.cmd) ? b.cmd : null;
    if (!cmd || !cmd.length || !SKY_LMS_KOMMANDOER.has(String(cmd[0]))) return svar({ error: "forbidden", error_description: "Lyrion-kommandoen er ikke tillatt via Skjold Cloud" }, 403);
  }
  const ny = await (await intern(reg, "/cloud/tell", { nokkel: "sen|" + fra.id + "|" + stedId, maks: 1 })).json();
  if (ny.ok) await logg(env, "cloud_enhet_musikk", eier, { sted: stedId, tekst: `${fra.name || "Skjold Musikk"} spiller på Skjold-enhetene via Skjold Cloud` });
  return stedStub(env, stedId).fetch(new Request("https://do/u/enheter/" + encodeURIComponent(enhet) + sti, {
    method: req.method,
    headers: { "x-skjold-bruker": eier, "content-type": "application/json", accept: "application/json" },
    body: kropp,
  }));
}

// ---------- Skjold Cloud: Google-megler (Google Kalender med ett klikk) ----------
// En koblet server (f.eks. Skjoldlab) kan koble brukerne sine til Google Kalender uten å lage sin egen OAuth-klient i Google Cloud.
// Skjold Cloud har ÉN Google-klient (aldri i koden) med omdirigering til <Cloud>/google/callback. Eieren legger den inn i Valhalla
// (PUT/DELETE /api/valhalla/google-klient; Client Secret lagres kryptert i registeret) eller som GOOGLE_CLIENT_ID og
// GOOGLE_CLIENT_SECRET i Cloudflare, som da vinner. Se googleKlient. Klienthemmeligheten og refresh-tokenet forlater aldri Skjold Cloud; serveren får et håndtak og korte
// tilgangstokens.
//   POST   /api/cloud/servers/<id>/google/start   {return_url, scopes:[…], login_hint?} → {url, expires_in}
//          return_url må ligge på en av adressene serveren har meldt (urls.remote, urls.local eller Skjold-adressen): ingen åpen omdirigering.
//   GET    /google/callback                        Google sender nettleseren hit. Koden byttes (PKCE), refresh-tokenet krypteres og
//          nettleseren sendes til return_url?google_code=<engangskode> (5 min). Feil: return_url?google_error=<kode>.
//   POST   /api/cloud/servers/<id>/google/claim   {code} → {refresh_handle, email, sub, scopes} (én gang, bare for samme server)
//   POST   /api/cloud/servers/<id>/google/token   {refresh_handle} → {access_token, expires_in, scope, token_type}
//          Sier Google invalid_grant (tilgangen er trukket tilbake), slettes håndtaket og svaret er 400 invalid_grant.
//   DELETE /api/cloud/servers/<id>/google/<håndtak-id>  [{refresh_handle}] → trekker tilbake hos Google (når håndtaket følger med) og glemmer det.
// Alle krever serverens nøkkel (Basic server_id:server_secret), som de andre /api/cloud/servers/<id>/…-rutene.
// Lagring i registeret: refresh-tokenet krypteres med AES-GCM. Nøkkelen avledes (HKDF) av Cloud-hemmeligheten OG den hemmelige delen av
// håndtaket (som bare serveren har), med Google-sub som tilleggsdata (serveren sjekkes mot posten). En kopi av registeret alene kan ikke åpne tokenene.
const G_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const G_TOKEN = "https://oauth2.googleapis.com/token";
const G_REVOKE = "https://oauth2.googleapis.com/revoke";
const G_SCOPES = new Set(["openid", "email", "profile", "https://www.googleapis.com/auth/calendar", "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.readonly", "https://www.googleapis.com/auth/calendar.events.readonly"]);
const G_STATE_SEK = 600, G_KODE_SEK = 300;
const G_START_PER_TIME = 60, G_TOKEN_PER_TIME = 600, G_MAKS_PER_SERVER = 200;
const G_HANDTAK = /^gr_([a-z2-7]{16})\.([A-Za-z0-9]{40})$/;
const G_IKKE_OPPSATT = "Google Kalender er ikke satt opp i Skjold Cloud ennå. Eieren av Skjold Cloud må legge inn Google-klienten (Client ID og Client Secret) i Administrasjon › Drift og helse › Google Kalender.";
const G_KLIENT_SEK = 30;   // hvor lenge et isolat husker klienten fra registeret
const G_KLIENT_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,190}\.apps\.googleusercontent\.com$/;
// ---------- App-lenker: universal links (iOS) og App Links (Android) for *.skjold-lab.com ----------
// Appene (Skjoldlab no.kristo.finanshub, Skjold Kalender no.kristo.kalender) har applinks:*.skjold-lab.com og et Android-filter
// for *.skjold-lab.com. Med jokertegn henter både iOS (via Apples CDN) og Android filene fra rotdomenet (skjold-lab.com), ikke
// fra hver undervert. Workeren svarer derfor på de to stiene på rotdomenet (egne ruter i wrangler.toml) og på hjem-verten.
// Tunnelvertene (f.eks. lab.skjold-lab.com) går fortsatt rett til eierens server, som svarer selv (Skjoldlab henter verdiene
// her med GET /api/cloud/servers/<id>/app-lenker). Bare /l/ (QR-innlogging) og /join/ (invitasjoner) åpner appene.
// Verdiene er ikke hemmelige (de står i de offentlige filene), men bare tjenesteeieren kan endre dem i Valhalla.
const AASA_STI = "/.well-known/apple-app-site-association", ASSETLINKS_STI = "/.well-known/assetlinks.json";
const APP_LENKE_STIER = ["/l/*", "/join/*"];
const AL_STANDARD = {
  iosApper: ["no.kristo.finanshub"],                                                      // åpner /l/ og /join/
  iosPassord: ["no.kristo.finanshub", "no.kristo.kalender", "no.kristo.kalender.mac"],    // delt passordutfylling (webcredentials)
  androidPakker: ["no.kristo.finanshub"],
};
const AL_TEAM = /^[A-Z0-9]{10}$/;
const AL_BUNDLE = /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
const AL_PAKKE = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/;
const AL_SHA = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;
const AL_MAKS = 10, AL_SEK = 30;
let AL = { t: 0, v: null };
/** Liste fra skjemaet: tabell eller tekst skilt med komma, mellomrom eller linjeskift. */
const alListe = (x) => (Array.isArray(x) ? x : String(x ?? "").split(/[\s,;]+/)).map((y) => String(y).trim()).filter(Boolean);
/** SHA-256 som AA:BB:…; 64 hex-tegn uten kolon godtas også. Ugyldig gir "". */
function alSha(x) {
  const r = String(x).trim().toUpperCase();
  const h = /^[0-9A-F]{64}$/.test(r) ? r.match(/../g).join(":") : r;
  return AL_SHA.test(h) ? h : "";
}
/** Skjemaet fra Valhalla → {teamId, iosApper, iosPassord, androidPakker, androidSha256} eller {feil}. Tomme lister gir standardverdiene. */
function appLenkerInn(b) {
  const teamId = String(b.teamId ?? "").trim().toUpperCase();
  if (teamId && !AL_TEAM.test(teamId)) return { feil: "Team ID er 10 tegn, bare A–Z og 0–9 (finnes under Membership i Apple Developer)" };
  const liste = (felt, re, navn) => {
    const l = [...new Set(alListe(b[felt]))];
    if (l.length > AL_MAKS) return { feil: `Høyst ${AL_MAKS} ${navn}` };
    const feil = l.find((x) => x.length > 150 || !re.test(x));
    return feil ? { feil: `Ugyldig ${navn.replace(/er$/, "")}: ${feil.slice(0, 60)}` } : { l: l.length ? l : AL_STANDARD[felt] };
  };
  const ios = liste("iosApper", AL_BUNDLE, "bundle-ID-er"), pass = liste("iosPassord", AL_BUNDLE, "bundle-ID-er"), and = liste("androidPakker", AL_PAKKE, "pakkenavn");
  for (const x of [ios, pass, and]) if (x.feil) return { feil: x.feil };
  const sha = alListe(b.androidSha256);
  if (sha.length > AL_MAKS) return { feil: `Høyst ${AL_MAKS} fingeravtrykk` };
  const ugyldig = sha.find((x) => !alSha(x));
  if (ugyldig) return { feil: "Fingeravtrykket må være SHA-256 som AA:BB:… (32 par): " + ugyldig.slice(0, 40) };
  return { teamId, iosApper: ios.l, iosPassord: pass.l, androidPakker: and.l, androidSha256: [...new Set(sha.map(alSha))] };
}
/** Verdiene som gjelder (det eieren har lagret, ellers standardverdiene uten Team ID og fingeravtrykk). Huskes AL_SEK sekunder. */
async function appLenker(env) {
  if (Date.now() - AL.t < AL_SEK * 1000 && AL.v) return AL.v;
  let lagret = null;
  try { lagret = (await (await intern(registerStub(env), "/app-lenker", {})).json()).verdi; } catch { lagret = null; }
  const v = { teamId: "", androidSha256: [], ...AL_STANDARD, ...(lagret || {}), lagret: !!lagret };
  AL = { t: Date.now(), v };
  return v;
}
/** For Valhalla (helse): verdiene og om filene er klare. */
async function appLenkerStatus(env) {
  const v = await appLenker(env);
  return { teamId: v.teamId, iosApper: v.iosApper, iosPassord: v.iosPassord, androidPakker: v.androidPakker, androidSha256: v.androidSha256,
    lagret: v.lagret, av: v.av || "", t: v.t || 0, ios: !!v.teamId, android: v.androidSha256.length > 0, stier: APP_LENKE_STIER };
}
/** apple-app-site-association, eller null uten Team ID. Både det nye (components) og det gamle formatet (paths). */
function aasa(v) {
  if (!AL_TEAM.test(v.teamId || "")) return null;
  const id = (b) => v.teamId + "." + b;
  return {
    applinks: { apps: [], details: v.iosApper.map((b) => ({ appID: id(b), appIDs: [id(b)], paths: APP_LENKE_STIER, components: APP_LENKE_STIER.map((x) => ({ "/": x })) })) },
    webcredentials: { apps: v.iosPassord.map(id) },
  };
}
/** assetlinks.json: [] uten fingeravtrykk. */
const assetlinks = (v) => (v.androidSha256.length ? v.androidPakker.map((pakke) => ({ relation: ["delegate_permission/common.handle_all_urls",
    ...(pakke === "no.kristo.skjold.app" ? ["delegate_permission/common.get_login_creds"] : [])],
  target: { namespace: "android_app", package_name: pakke, sha256_cert_fingerprints: v.androidSha256 } })) : []);
/** Det en koblet server får (GET /api/cloud/servers/<id>/app-lenker). Serverens egne env-verdier vinner der. */
const appLenkerTilServer = (v) => ({ apple_team_id: v.teamId || "", ios_apps: v.iosApper, ios_webcredentials: v.iosPassord,
  android_packages: v.androidPakker, android_sha256_cert_fingerprints: v.androidSha256, paths: APP_LENKE_STIER });
const appDomene = env => env.SKJOLD_APPER === "1" ? env.PASSKEY_RP_ID : null;
async function appLenkerSvar(env, p, host) {
  const v = await appLenker(env);
  const h = { "content-type": "application/json", "cache-control": "public, max-age=300", "access-control-allow-origin": "*", "x-content-type-options": "nosniff" };
  const musikk = !!appDomene(env) && host === "hjem." + appDomene(env);
  const pakke = "no.kristo.skjold.musikk";
  if (p === ASSETLINKS_STI) {
    const links = assetlinks(v);
    if (host === appDomene(env)) {
      for (const package_name of ANDROID_APPS) links.push({
        relation: ["delegate_permission/common.get_login_creds"],
        target: { namespace: "android_app", package_name, sha256_cert_fingerprints: [ANDROID_SHA256] },
      });
    }
    if (musikk) links.push({
      relation: ["delegate_permission/common.handle_all_urls"],
      target: { namespace: "android_app", package_name: pakke,
        sha256_cert_fingerprints: [ANDROID_SHA256] },
    });
    return new Response(JSON.stringify(links), { status: 200, headers: h });
  }
  let a = aasa(v);
  if (musikk) {
    a ??= { applinks: { apps: [], details: [] } };
    a.applinks.details.unshift({ appID: "23A28PYU2U." + pakke, paths: ["/inn/qr"] });
  }
  return new Response(JSON.stringify(a || { error: "Ikke satt opp" }), { status: a ? 200 : 404, headers: h });
}
let GK = { t: 0, v: null };
/** Google-klienten: miljøvariablene (Cloudflare) vinner; ellers den eieren har lagt inn i Valhalla. {id, secret, kilde} eller null. */
async function googleKlient(env) {
  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) return { id: env.GOOGLE_CLIENT_ID, secret: env.GOOGLE_CLIENT_SECRET, kilde: "cloudflare" };
  if (Date.now() - GK.t < G_KLIENT_SEK * 1000) return GK.v;
  let v = null;
  try {
    const k = (await (await intern(registerStub(env), "/google/klient-hent", {})).json()).verdi;
    const secret = k && k.id && k.boks ? await googleApne(env, "skjold-google-klient", "skjold-google-klient", "google-klient|" + k.id, k.boks) : null;
    if (secret) v = { id: k.id, secret, kilde: "valhalla" };
  } catch { v = null; }
  GK = { t: Date.now(), v };
  return v;
}
const googleKlar = async (env) => !!(await googleKlient(env));
const b64u = (bytes) => tilB64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function googleNokkel(env, salt, info) {
  const h = env.GOOGLE_TOKEN_KEY || env.SESSION_SECRET || (await (await intern(registerStub(env), "/hemmelighet", {})).json()).h;
  const ikm = await crypto.subtle.importKey("raw", new TextEncoder().encode(h), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new TextEncoder().encode(salt), info: new TextEncoder().encode(info) },
    ikm, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
async function googleLaas(env, salt, info, aad, tekst) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(aad) }, await googleNokkel(env, salt, info), new TextEncoder().encode(tekst));
  return { iv: tilB64(iv), ct: tilB64(ct) };
}
async function googleApne(env, salt, info, aad, boks) {
  try {
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fraB64(boks.iv), additionalData: new TextEncoder().encode(aad) }, await googleNokkel(env, salt, info), fraB64(boks.ct));
    return new TextDecoder().decode(pt);
  } catch { return null; }
}
/** return_url må ligge på et opphav serveren har meldt (serverOpphav, som Skjold Post bruker). */
function googleRetur(srv, v) {
  let x;
  try { x = new URL(String(v || "")); } catch { return null; }
  if (!/^https?:$/.test(x.protocol) || x.username || x.password || x.hash || String(v).length > 500) return null;
  return serverOpphav(srv).has(x.origin) ? x.toString() : null;
}
const medParam = (u, k, v) => { const x = new URL(u); x.searchParams.set(k, v); return x.toString(); };
async function googleTokenKall(env, params) {
  const k = await googleKlient(env);
  if (!k) return { status: 0, data: { error: "unavailable" } };
  let r;
  try {
    r = await fetch(G_TOKEN, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: new URLSearchParams({ client_id: k.id, client_secret: k.secret, ...params }).toString() });
  } catch { return { status: 0, data: { error: "network" } }; }
  let data = {};
  try { data = (await r.json()) || {}; } catch { /* tomt */ }
  return { status: r.status, data };
}
/** Innholdet i id_token. Det kommer rett fra Googles token-endepunkt over TLS, så signaturen trengs ikke (OIDC Core 3.1.3.7). */
function idTokenInnhold(t) {
  try { return JSON.parse(new TextDecoder().decode(b64urlTilBytes(String(t || "").split(".")[1] || ""))); } catch { return {}; }
}
/** Serveren fra Basic server_id:server_secret, eller null. */
async function serverFraBasic(req, reg, id) {
  const basic = /^Basic\s+(.+)$/i.exec(req.headers.get("authorization") || "");
  let bid = "", hemmelighet = "";
  try { [bid, hemmelighet] = basic ? atob(basic[1].trim()).split(":") : []; } catch { /* ugyldig */ }
  const srv = (await (await intern(reg, "/cloud/server-hent", { id })).json()).server;
  return srv && bid === id && hemmelighet && likTid(await sha256hex(hemmelighet), srv.hemmelighet) ? srv : null;
}

async function googleApi(req, env, url, id, hva) {
  const reg = registerStub(env), iss = utsteder(env, url);
  const svar = (data, status = 200) => json(data, status, { "cache-control": "no-store" });
  const srv = await serverFraBasic(req, reg, id);
  if (!srv) return new Response(JSON.stringify({ error: "invalid_client" }), { status: 401, headers: { "content-type": "application/json", "www-authenticate": 'Basic realm="Skjold Cloud"' } });
  if ((await kontoRolle(env, srv.eier)).sperret) return svar({ error: "access_denied", error_description: "kontoen er sperret" }, 403);
  const metode = hva === "start" || hva === "claim" || hva === "token" || hva === "konto-token" ? "POST" : "DELETE";
  if (req.method !== metode) return svar({ error: "method_not_allowed" }, 405);
  if ((hva === "start" || hva === "token" || hva === "konto-token") && !(await googleKlar(env))) return svar({ error: "unavailable", error_description: G_IKKE_OPPSATT }, 503);
  const b = await lesJson(req);
  if (hva === "konto-token") return googleKontoToken(env, reg, iss, srv, b, svar);

  if (hva === "start") {
    const rl = await (await intern(reg, "/cloud/tell", { nokkel: "gs|" + srv.id, maks: G_START_PER_TIME })).json();
    if (!rl.ok) return svar({ error: "slow_down", error_description: "for mange forsøk – prøv igjen om en time" }, 429);
    const retur = googleRetur(srv, b.return_url);
    if (!retur) return svar({ error: "invalid_request", error_description: "return_url må ligge på en av adressene serveren har meldt til Skjold Cloud" }, 400);
    const scopes = Array.isArray(b.scopes) ? [...new Set(b.scopes.map(String))] : [];
    if (!scopes.length || scopes.length > 8 || scopes.some((s) => !G_SCOPES.has(s)) || !scopes.some((s) => s.includes("/auth/calendar"))) {
      return svar({ error: "invalid_scope", error_description: "scopes må være Google Kalender-tilganger (og eventuelt openid, email og profile)" }, 400);
    }
    if (!scopes.includes("openid")) scopes.unshift("openid");   // sub trengs for å vite hvilken Google-konto tokenet hører til
    const hint = String(b.login_hint || "").trim();
    if (hint && (hint.length > 200 || /[\s<>"']/.test(hint))) return svar({ error: "invalid_request", error_description: "ugyldig login_hint" }, 400);
    const state = tilfeldig(32, ALFANUM), verifier = tilfeldig(64, ALFANUM);
    const naa = Math.floor(Date.now() / 1000);
    await intern(reg, "/google/sett", { nokkel: "gs:" + state, verdi: { server: srv.id, retur, verifier, scopes, hint, exp: naa + G_STATE_SEK } });
    // Først en mellomside på Cloud (/google/fortsett) som viser hvilken server og hvilken eier som ber om kalenderen.
    // Google-samtykket sier bare «Skjold», så uten den kunne hvem som helst med en koblet server sende lenken til andre.
    // Servere som sier `mellomside: true`, får alltid mellomsiden. Eldre servere (Skjoldlab før 2026-12) godtar bare en
    // Google-adresse: de får den direkte til eieren setter GOOGLE_MELLOMSIDE = "alltid" (da får alle mellomsiden).
    const mellom = iss + "/google/fortsett?" + new URLSearchParams({ state });
    if (b.mellomside === true || String(env.GOOGLE_MELLOMSIDE || "").toLowerCase() === "alltid") return svar({ url: mellom, mellomside: true, expires_in: G_STATE_SEK });
    return svar({ url: await googleAuthUrl(env, iss, state, { verifier, scopes, hint }), mellomside: false, mellomside_url: mellom, expires_in: G_STATE_SEK });
  }

  if (hva === "claim") {
    const kode = String(b.code || "");
    const d = /^[A-Za-z0-9]{40}$/.test(kode) ? (await (await intern(reg, "/google/ta", { nokkel: "gk:" + (await sha256hex(kode)) })).json()).verdi : null;
    if (!d || d.server !== srv.id || d.exp < Math.floor(Date.now() / 1000)) return svar({ error: "invalid_grant", error_description: "koden er ukjent, brukt eller utløpt" }, 400);
    const handtak = await googleApne(env, kode, "skjold-google-kode", srv.id, d.handtak);
    if (!handtak) return svar({ error: "invalid_grant", error_description: "koden kunne ikke åpnes" }, 400);
    return svar({ refresh_handle: handtak, email: d.email, sub: d.sub, scopes: d.scopes });
  }

  // token og DELETE: håndtaket må høre til denne serveren
  const hm = G_HANDTAK.exec(String(b.refresh_handle || ""));
  if (hva === "token") {
    const rl = await (await intern(reg, "/cloud/tell", { nokkel: "gt|" + srv.id, maks: G_TOKEN_PER_TIME })).json();
    if (!rl.ok) return svar({ error: "slow_down", error_description: "for mange tokens – prøv igjen om en time" }, 429);
    const rec = hm ? (await (await intern(reg, "/google/hent", { nokkel: "gg:" + hm[1] })).json()).verdi : null;
    if (!rec || rec.server !== srv.id || !likTid(await sha256hex(hm[2]), rec.hash)) return svar({ error: "invalid_grant", error_description: "ukjent håndtak" }, 400);
    const refresh = await googleApne(env, hm[2], "skjold-google-rt", "google|" + rec.sub, rec.boks);
    if (!refresh) return svar({ error: "invalid_grant", error_description: "håndtaket kunne ikke åpnes" }, 400);
    const r = await googleTokenKall(env, { grant_type: "refresh_token", refresh_token: refresh });
    if (r.data.error === "invalid_grant") {
      await intern(reg, "/google/slett", { nokkel: "gg:" + hm[1] });
      await logg(env, "cloud_google_utlopt", srv.eier, { tekst: srv.name + ": Google-tilgangen er trukket tilbake eller utløpt" });
      return svar({ error: "invalid_grant", error_description: "Google-tilgangen er trukket tilbake eller utløpt. Koble til på nytt." }, 400);
    }
    if (r.status !== 200 || !r.data.access_token) return svar({ error: "google_error", error_description: "Google svarte " + (r.status || "ikke") }, 502);
    const naa = Math.floor(Date.now() / 1000);
    if (!rec.sist || naa - rec.sist > 3600) await intern(reg, "/google/sett", { nokkel: "gg:" + hm[1], verdi: { ...rec, sist: naa } });
    return svar({ access_token: r.data.access_token, expires_in: Number(r.data.expires_in) || 3600, scope: String(r.data.scope || rec.scopes.join(" ")), token_type: "Bearer" });
  }

  // DELETE /google/gr_<id>
  const hid = /^gr_([a-z2-7]{16})$/.exec(hva);
  const rec = hid ? (await (await intern(reg, "/google/hent", { nokkel: "gg:" + hid[1] })).json()).verdi : null;
  if (!rec || rec.server !== srv.id) return svar({ ok: true });   // finnes ikke (lenger): ingenting å gjøre
  if (hm && hm[1] === hid[1] && likTid(await sha256hex(hm[2]), rec.hash)) {
    const refresh = await googleApne(env, hm[2], "skjold-google-rt", "google|" + rec.sub, rec.boks);
    await googleTrekkTilbake(reg, refresh, rec.sub, "gg:" + hid[1], true);   // ikke når samme Google-konto er koblet til en Skjold-konto
  }
  await intern(reg, "/google/slett", { nokkel: "gg:" + hid[1] });
  await logg(env, "cloud_google_fjernet", srv.eier, { tekst: srv.name + ": en Google Kalender-kobling er fjernet" });
  return svar({ ok: true });
}

/** Googles samtykkeside for en tilstand (gs:) fra megleren. */
async function googleAuthUrl(env, iss, state, st) {
  const challenge = b64u(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(st.verifier))));
  return G_AUTH + "?" + new URLSearchParams({ client_id: (await googleKlient(env)).id, redirect_uri: iss + "/google/callback", response_type: "code", scope: st.scopes.join(" "),
    access_type: "offline", prompt: "consent", include_granted_scopes: "true", code_challenge: challenge, code_challenge_method: "S256", state, ...(st.hint ? { login_hint: st.hint } : {}) });
}
/** E-post der det meste er skjult: o***@eksempel.no. Nok til å kjenne igjen eieren, uten å røpe adressen til alle. */
const skjultEpost = (e) => { const [a, d] = String(e || "").split("@"); return a && d ? a[0] + "***@" + d : ""; };
/**
 * GET /google/fortsett?state=… – mellomsiden før Google: hvilken tjeneste, hvem som eier den, og hvor du sendes tilbake.
 * Først når brukeren trykker «Fortsett til Google», går nettleseren til Google. «Avbryt» sender google_error=access_denied
 * tilbake til tjenesten. Tilstanden brukes ikke opp her (bare i /google/callback).
 */
async function googleFortsett(req, env, url) {
  if (req.method !== "GET" && req.method !== "HEAD") return feil(405, "bruk GET");
  const reg = registerStub(env), iss = utsteder(env, url), M = "GOOGLE KALENDER";
  const state = String(url.searchParams.get("state") || "");
  const st = /^[A-Za-z0-9]{32}$/.test(state) ? (await (await intern(reg, "/google/hent", { nokkel: "gs:" + state })).json()).verdi : null;
  const srv = st && st.server && st.exp >= Math.floor(Date.now() / 1000) ? (await (await intern(reg, "/cloud/server-hent", { id: st.server })).json()).server : null;
  if (!srv || !(await googleKlar(env))) return html(side("Google Kalender", `<span class="m">${M}</span><h1>Lenken virker ikke lenger</h1><p>Gå tilbake til tjenesten og trykk «Koble til Google Kalender» på nytt.</p>`), 400);
  const info = await (await intern(kontoStub(env, srv.eier), "/konto/info", { epost: srv.eier })).json();
  const skjoldLab = eierListe(env).includes(srv.eier);
  const eier = skjoldLab ? "Skjold Lab" : `${esc(info.navn || "En Skjold-bruker")} (${esc(skjultEpost(srv.eier))})`;
  const produkt = servertype(srv.kind)?.navn || srv.kind;
  const vert = new URL(st.retur).host;
  const lesOgSkriv = st.scopes.some((x) => /calendar(\.events)?$/.test(x) && !/readonly/.test(x));
  const avbryt = medParam(st.retur, "google_error", "access_denied");
  return html(side("Google Kalender", `<span class="m">${M} · SKJOLD CLOUD</span><h1>«${esc(srv.name)}» vil bruke Google Kalender</h1>
<p>${esc(produkt)} som eies av <b style="color:#f2f2ee">${eier}</b> ber om å ${lesOgSkriv ? "lese og endre" : "lese"} kalenderen din hos Google. Etterpå sendes du tilbake til <b style="color:#f2f2ee">${esc(vert)}</b>.</p>
${skjoldLab ? "" : `<div class="feil" role="note">ⓘ <span>Tjenesten drives av en Skjold-bruker, ikke av Skjold Lab. Fortsett bare hvis du kjenner den og har bedt om dette selv.</span></div>`}
<small>Google spør deg om samtykke på neste side. Du kan trekke tilgangen tilbake i Google-kontoen din når som helst.</small>
<div class="r"><a class="b" href="${esc(avbryt)}">Avbryt</a><a class="b g" style="background:#f0c46a;border:none;color:#0b0b0c" id="videre" href="${esc(await googleAuthUrl(env, iss, state, st))}">Fortsett til Google</a></div>`), 200, { "referrer-policy": "no-referrer" });
}

/** GET /google/callback: Google sender nettleseren hit etter samtykket. */
async function googleCallback(req, env, url) {
  const reg = registerStub(env), iss = utsteder(env, url);
  const state = String(url.searchParams.get("state") || "");
  const st = /^[A-Za-z0-9]{32}$/.test(state) ? (await (await intern(reg, "/google/ta", { nokkel: "gs:" + state })).json()).verdi : null;
  const naa = Math.floor(Date.now() / 1000);
  if (!st || st.exp < naa) return html(side("Google Kalender", `<span class="m">SKJOLD CLOUD</span><h1>Koblingen gikk ut</h1><p>Gå tilbake og trykk «Koble til Google Kalender» på nytt.</p>`), 400);
  if (st.konto) return googleKontoCallback(req, env, url, st);
  const tilbake = (k, v) => new Response(null, { status: 302, headers: { location: medParam(st.retur, k, v), "cache-control": "no-store", "referrer-policy": "no-referrer" } });
  const srv = (await (await intern(reg, "/cloud/server-hent", { id: st.server })).json()).server;
  if (!srv) return tilbake("google_error", "server_gone");
  if (url.searchParams.get("error")) return tilbake("google_error", String(url.searchParams.get("error")).replace(/[^a-z_]/gi, "").slice(0, 40) || "access_denied");
  if (!(await googleKlar(env))) return tilbake("google_error", "unavailable");
  const r = await googleTokenKall(env, { grant_type: "authorization_code", code: String(url.searchParams.get("code") || ""), redirect_uri: iss + "/google/callback", code_verifier: st.verifier });
  if (r.status !== 200 || !r.data.access_token) return tilbake("google_error", "token_exchange");
  if (!r.data.refresh_token) return tilbake("google_error", "no_refresh_token");
  const id = idTokenInnhold(r.data.id_token);
  const sub = String(id.sub || "");
  if (!sub) return tilbake("google_error", "no_sub");
  const antall = (await (await intern(reg, "/google/antall", { server: srv.id })).json()).antall;
  if (antall >= G_MAKS_PER_SERVER) return tilbake("google_error", "too_many");
  const hid = tilfeldig(16, "abcdefghijklmnopqrstuvwxyz234567"), hemmelig = tilfeldig(40, ALFANUM);
  const handtak = "gr_" + hid + "." + hemmelig, email = String(id.email || "");
  const scopes = String(r.data.scope || st.scopes.join(" ")).split(/\s+/).filter(Boolean);
  await intern(reg, "/google/sett", { nokkel: "gg:" + hid, verdi: { server: srv.id, sub, email, scopes, hash: await sha256hex(hemmelig),
    boks: await googleLaas(env, hemmelig, "skjold-google-rt", "google|" + sub, r.data.refresh_token), laget: naa, sist: naa } });
  const kode = tilfeldig(40, ALFANUM);
  await intern(reg, "/google/sett", { nokkel: "gk:" + (await sha256hex(kode)), verdi: { server: srv.id, sub, email, scopes,
    handtak: await googleLaas(env, kode, "skjold-google-kode", srv.id, handtak), exp: naa + G_KODE_SEK } });
  await logg(env, "cloud_google_koblet", srv.eier, { ...kilde(req), tekst: srv.name + ": Google Kalender er koblet til" });
  return tilbake("google_code", kode);
}

/** Registeret: tilstand (gs:), engangskoder (gk:) og krypterte refresh-tokens (gg:). */
async function googleRegister(st, sti, b) {
  const naa = Math.floor(Date.now() / 1000);
  if (sti === "/google/antall") return json({ antall: [...(await st.list({ prefix: "gg:" })).values()].filter((v) => v.server === b.server).length });
  // Samme server koblet på nytt (ny server-id, samme instans): koblingene følger med, så brukerne slipper å koble Google igjen.
  // Tilgangene til Google Kalender på Skjold-kontoene (ga:) følger også med, eller forsvinner med serveren.
  if (sti === "/google/server-flytt") {
    for (const [k, v] of await st.list({ prefix: "gg:" })) if (v.server === b.fra) await st.put(k, { ...v, server: b.til });
    for (const [k, v] of await st.list({ prefix: "ga:" })) {
      const t = { ...(v.tjenester || {}) }, a = { ...(v.avslatt || {}) };
      if (!t[b.fra] && !a[b.fra]) continue;
      if (t[b.fra]) { t[b.til] = t[b.fra]; delete t[b.fra]; }
      if (a[b.fra]) { a[b.til] = a[b.fra]; delete a[b.fra]; }
      await st.put(k, { ...v, tjenester: t, avslatt: a });
    }
    return json({ ok: true });
  }
  if (sti === "/google/server-slett") {
    for (const [k, v] of await st.list({ prefix: "gg:" })) if (v.server === b.server) await st.delete(k);
    for (const [k, v] of await st.list({ prefix: "ga:" })) {
      if (!(v.tjenester && v.tjenester[b.server]) && !(v.avslatt && v.avslatt[b.server])) continue;
      const t = { ...(v.tjenester || {}) }, a = { ...(v.avslatt || {}) };
      delete t[b.server]; delete a[b.server];
      await st.put(k, { ...v, tjenester: t, avslatt: a });
    }
    return json({ ok: true });
  }
  // Brukes Google-kontoen (sub) av en annen kobling? Da trekkes ikke tilgangen tilbake hos Google (se googleTrekkTilbake).
  if (sti === "/google/i-bruk") {
    if (!b.bareKonto) for (const [k, v] of await st.list({ prefix: "gg:" })) if (k !== b.unntatt && v.sub === b.gsub) return json({ ja: true });
    for (const [k, v] of await st.list({ prefix: "ga:" })) if (k !== b.unntatt && v.gsub === b.gsub) return json({ ja: true });
    return json({ ja: false });
  }
  // Serverne som hører til OIDC-klientene (tjenester brukeren har logget inn på med «Logg inn med Skjold»)
  if (sti === "/google/servere-for-klienter") {
    const kl = new Set((b.klienter || []).map(String));
    return json({ servere: [...(await st.list({ prefix: "sv:" })).values()].filter((x) => x.client_id && kl.has(x.client_id)) });
  }
  // Google-klienten fra Valhalla: Client ID i klartekst, Client Secret kryptert (boks).
  if (sti === "/google/klient-hent") return json({ verdi: (await st.get("google:klient")) || null });
  if (sti === "/google/klient-sett") { await st.put("google:klient", b.verdi); return json({ ok: true }); }
  if (sti === "/google/klient-slett") { await st.delete("google:klient"); return json({ ok: true }); }
  const nokkel = String(b.nokkel || "");
  if (!/^g[sgka]:[A-Za-z0-9]{8,80}$/.test(nokkel)) return json({ feil: "ugyldig nøkkel" }, 400);
  if (sti === "/google/sett") {
    await st.put(nokkel, b.verdi);
    if ((nokkel.startsWith("gs:") || nokkel.startsWith("gk:")) && Math.random() < 0.1) for (const p of ["gs:", "gk:"]) for (const [k, v] of await st.list({ prefix: p, limit: 200 })) if (v.exp < naa) await st.delete(k);
    return json({ ok: true });
  }
  if (sti === "/google/hent") return json({ verdi: (await st.get(nokkel)) || null });
  if (sti === "/google/ta") { const v = (await st.get(nokkel)) || null; if (v) await st.delete(nokkel); return json({ verdi: v }); }   // én gang
  if (sti === "/google/slett") { await st.delete(nokkel); return json({ ok: true }); }
  return null;
}

// ---------- Google Kalender på Skjold-kontoen (koble én gang, bruk i alle tjenestene) ----------
// Brukeren kobler Google Kalender til Skjold-kontoen sin én gang (/konto › Google Kalender), og bestemmer selv hvilke tjenester
// (Skjoldlab, Skjold Kalender, Skjold Notat …) som får bruke koblingen. Tjenestene slipper da å koble Google hver for seg.
// Samme Google-klient som megleren over (googleKlient), PKCE og /google/callback; tilstanden (gs:) bærer kontoen i stedet for en server.
//   Kontosiden (innlogget, /api/hjem/konto/google):
//     GET    /google                      → {klar, koblet:{email, scopes, laget, sist}|null, tjenester:[…], forslag:[…]}
//     POST   /google/start {neste?}       → {url} (Googles samtykkeside; tilbake til neste på Cloud, standard /konto/?side=google)
//     DELETE /google                      → trekker tilbake hos Google og glemmer koblingen (og alle tilgangene)
//     POST   /google/tjenester {server}   → gir tjenesten tilgang (bare tjenester du eier, er medlem av eller har logget inn på med Skjold)
//     DELETE /google/tjenester/<srv_id>   → «Fjern tilgang» (huskes i avslatt, så tjenesten ikke får tilgang av seg selv igjen)
//   Av seg selv («auto-synk»): bare tjenester kontoen selv eier får tilgang første gang de ber om token, uten samtykkesiden.
//     Ikke når brukeren har fjernet tilgangen for tjenesten (avslatt); gir brukeren tilgang selv igjen (kontosiden eller
//     samtykkesiden), slettes merket. Tjenester andre eier (også dem du har logget inn på med Skjold) må alltid få et ja på
//     samtykkesiden: «Logg inn med Skjold» gir navn og e-post, ikke kalenderen.
//   Samtykkesiden: GET /google/konto?server=<srv_id>&retur=<url> (innlogget). Tjenesten sender brukeren hit; svaret går til
//     retur?google_konto=ok|avvist. retur må ligge på en adresse serveren har meldt (googleRetur), som hos megleren.
//   Tjenesten (Basic server_id:server_secret):
//     POST /api/cloud/servers/<id>/google/konto-token {sub, return_url?} → {access_token, expires_in, scope, token_type, email}
//       sub er Skjold-kontoens OIDC-sub (den tjenesten fikk ved «Logg inn med Skjold»). Uten kobling, eller uten tilgang som
//       heller ikke kan gis av seg selv (se over): 403 consent_required med {connected, url} (samtykkesiden).
//       Refresh-tokenet forlater aldri Skjold Cloud.
// Lagring: ga:<sub> = {epost, gsub, email, scopes, boks, laget, sist, tjenester:{<srv_id>:{navn, gitt, sist, auto?}},
// avslatt:{<srv_id>: tidspunkt}}. Refresh-tokenet er
// kryptert med AES-GCM; nøkkelen avledes (HKDF) av Cloud-hemmeligheten og kontoens sub, og e-posten og Google-kontoen er tilleggsdata.
const GA_SCOPES = ["openid", "email", "https://www.googleapis.com/auth/calendar.events", "https://www.googleapis.com/auth/calendar.readonly"];
const GA_MAKS_TJENESTER = 50;
const GA_STANDARD_NESTE = "/konto/?side=google";
const gaLaas = (env, sub, epost, gsub, rt) => googleLaas(env, "skjold-google-konto", "skjold-google-konto|" + sub, "google-konto|" + epost + "|" + gsub, rt);
const gaApne = (env, sub, rec) => googleApne(env, "skjold-google-konto", "skjold-google-konto|" + sub, "google-konto|" + rec.epost + "|" + rec.gsub, rec.boks);
async function gaHent(env, epost) {
  const sub = await oidcSub(env, epost);
  return { sub, rec: (await (await intern(registerStub(env), "/google/hent", { nokkel: "ga:" + sub })).json()).verdi };
}
/** Trekker tilbake hos Google, men bare når ingen annen kobling bruker samme Google-konto (Google trekker tilbake hele tilgangen
 *  for klienten, så en annen kobling med samme Google-konto ville sluttet å virke). Ellers glemmes tokenet bare her.
 *  bareKonto: se bare etter koblinger på Skjold-kontoer (ga:). Serverkoblingene (gg:) trekkes tilbake som før. */
async function googleTrekkTilbake(reg, refresh, gsub, unntatt, bareKonto = false) {
  if (!refresh) return;
  if (gsub && (await (await intern(reg, "/google/i-bruk", { gsub, unntatt, bareKonto })).json()).ja) return;
  try { await fetch(G_REVOKE, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: refresh }).toString() }); } catch { /* glemmes uansett */ }
}
/** Kan kontoen gi tjenesten (serveren) tilgang? Eier, medlem, eller logget inn der med «Logg inn med Skjold». → "eier" | "medlem" | "innlogget" | "" */
async function gaKanGi(reg, epost, srv) {
  if (!srv) return "";
  if (srv.eier === epost) return "eier";
  if ((srv.medlemmer || []).some((x) => x.epost === epost)) return "medlem";
  if (srv.client_id && (await (await intern(reg, "/oidc/samtykke", { epost, klient: srv.client_id })).json()).ja) return "innlogget";
  return "";
}
/** Ved sletting av kontoen. */
async function googleKontoFjern(env, epost) {
  const reg = registerStub(env), { sub, rec } = await gaHent(env, epost);
  if (!rec) return;
  await googleTrekkTilbake(reg, await gaApne(env, sub, rec), rec.gsub, "ga:" + sub);
  await intern(reg, "/google/slett", { nokkel: "ga:" + sub });
}

async function googleKontoApi(req, env, epost, del, b, url) {
  const reg = registerStub(env), m = req.method, iss = utsteder(env, url);
  const { sub, rec } = await gaHent(env, epost);
  const lagre = (v) => intern(reg, "/google/sett", { nokkel: "ga:" + sub, verdi: v });
  const hentSrv = async (id) => (await (await intern(reg, "/cloud/server-hent", { id })).json()).server;

  if (del === "/google" && m === "GET") {
    const tjenester = [];
    for (const [id, t] of Object.entries((rec && rec.tjenester) || {})) {
      const srv = await hentSrv(id);
      if (srv && !gaHarTilgang(rec, srv)) continue;   // gitt av seg selv av en eldre versjon, men kontoen eier ikke tjenesten: står som forslag
      tjenester.push({ id, navn: srv ? srv.name : t.navn, kind: srv ? srv.kind : "", gitt: t.gitt, sist: t.sist || null, finnes: !!srv, auto: !!t.auto });
    }
    // Forslag: tjenester du eier eller har logget inn på med Skjold, som ikke har tilgang ennå
    const egne = (await (await intern(reg, "/cloud/servere", { eier: epost })).json()).servere || [];
    const samtykker = (await (await intern(reg, "/oidc/samtykker", { epost })).json()).samtykker || [];
    const innlogget = samtykker.length ? (await (await intern(reg, "/google/servere-for-klienter", { klienter: samtykker.map((x) => x.klient) })).json()).servere : [];
    const forslag = [], sett = new Set(tjenester.map((x) => x.id));
    for (const [srv, grunn] of [...egne.map((x) => [x, "eier"]), ...innlogget.map((x) => [x, x.eier === epost ? "eier" : "innlogget"])]) {
      if (sett.has(srv.id)) continue;
      sett.add(srv.id);
      forslag.push({ id: srv.id, navn: srv.name, kind: srv.kind, grunn });
    }
    return json({ klar: await googleKlar(env), koblet: rec ? { email: rec.email, scopes: rec.scopes, laget: rec.laget, sist: rec.sist || null } : null, tjenester, forslag }, 200, { "cache-control": "no-store" });
  }
  if (del === "/google/start" && m === "POST") {
    if (!(await googleKlar(env))) return feil(503, G_IKKE_OPPSATT);
    const rl = await (await intern(reg, "/cloud/tell", { nokkel: "gas|" + epost, maks: G_START_PER_TIME })).json();
    if (!rl.ok) return feil(429, "for mange forsøk – prøv igjen om en time");
    const neste = tryggNeste(b.neste, GA_STANDARD_NESTE);
    const state = tilfeldig(32, ALFANUM), verifier = tilfeldig(64, ALFANUM), naa = Math.floor(Date.now() / 1000);
    await intern(reg, "/google/sett", { nokkel: "gs:" + state, verdi: { konto: epost, neste, verifier, scopes: GA_SCOPES, exp: naa + G_STATE_SEK } });
    const challenge = b64u(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
    const qs = new URLSearchParams({ client_id: (await googleKlient(env)).id, redirect_uri: iss + "/google/callback", response_type: "code", scope: GA_SCOPES.join(" "),
      access_type: "offline", prompt: "consent", include_granted_scopes: "true", code_challenge: challenge, code_challenge_method: "S256", state, ...(rec && rec.email ? { login_hint: rec.email } : {}) });
    return json({ url: G_AUTH + "?" + qs, expires_in: G_STATE_SEK }, 200, { "cache-control": "no-store" });
  }
  if (del === "/google" && m === "DELETE") {
    if (rec) {
      await googleTrekkTilbake(reg, await gaApne(env, sub, rec), rec.gsub, "ga:" + sub);
      await intern(reg, "/google/slett", { nokkel: "ga:" + sub });
      await logg(env, "google_konto_fjernet", epost, { tekst: "Google Kalender er koblet fra Skjold-kontoen" });
    }
    return json({ ok: true });
  }
  if (del === "/google/tjenester" && m === "POST") {
    const id = String(b.server || "");
    const srv = /^srv_[a-z0-9]+$/.test(id) ? await hentSrv(id) : null;
    if (!srv) return feil(404, "ukjent tjeneste");
    if (!(await gaKanGi(reg, epost, srv))) return feil(403, "du kan bare gi tilgang til tjenester du eier, er med i eller har logget inn på med Skjold");
    if (!rec) return feil(409, "koble Google Kalender til Skjold-kontoen først");
    const t = { ...(rec.tjenester || {}) };
    if (!t[srv.id] && Object.keys(t).length >= GA_MAKS_TJENESTER) return feil(409, "du har nådd grensen på " + GA_MAKS_TJENESTER + " tjenester");
    const avslatt = { ...(rec.avslatt || {}) }, varAvslatt = !!avslatt[srv.id];
    delete avslatt[srv.id];   // gitt med vilje: tjenesten er ikke lenger avslått
    if (!t[srv.id] || varAvslatt || t[srv.id].auto) {
      // gitt med vilje: en tilgang som før kom av seg selv (auto), blir en vanlig tilgang
      if (!t[srv.id] || t[srv.id].auto) t[srv.id] = { ...(t[srv.id] || {}), navn: srv.name, gitt: Math.floor(Date.now() / 1000) };
      delete t[srv.id].auto;
      await lagre({ ...rec, tjenester: t, avslatt });
      await logg(env, "google_konto_tilgang", epost, { ...kilde(req), tekst: srv.name + " kan bruke Google Kalender fra Skjold-kontoen" });
    }
    return json({ ok: true });
  }
  const mt = /^\/google\/tjenester\/(srv_[a-z0-9]+)$/.exec(del);
  if (mt && m === "DELETE") {
    if (rec && rec.tjenester && rec.tjenester[mt[1]]) {
      const t = { ...rec.tjenester }, navn = t[mt[1]].navn;
      delete t[mt[1]];
      // Husk at brukeren har sagt nei, så tjenesten ikke får tilgang av seg selv igjen (se gaAutoTilgang)
      await lagre({ ...rec, tjenester: t, avslatt: { ...(rec.avslatt || {}), [mt[1]]: Math.floor(Date.now() / 1000) } });
      await logg(env, "google_konto_tilgang_fjernet", epost, { tekst: (navn || mt[1]) + " kan ikke lenger bruke Google Kalender fra Skjold-kontoen" });
    }
    return json({ ok: true });
  }
  return feil(404, "finnes ikke");
}

/** /google/callback for kontoflyten (st.konto): lagrer refresh-tokenet kryptert på kontoen og sender tilbake til kontosiden. */
async function googleKontoCallback(req, env, url, st) {
  const reg = registerStub(env), iss = utsteder(env, url), naa = Math.floor(Date.now() / 1000);
  const tilbake = (k, v) => new Response(null, { status: 302, headers: { location: medParam(iss + tryggNeste(st.neste, GA_STANDARD_NESTE), k, v), "cache-control": "no-store", "referrer-policy": "no-referrer" } });
  if (url.searchParams.get("error")) return tilbake("google_error", String(url.searchParams.get("error")).replace(/[^a-z_]/gi, "").slice(0, 40) || "access_denied");
  if (!(await googleKlar(env))) return tilbake("google_error", "unavailable");
  if ((await kontoRolle(env, st.konto)).sperret) return tilbake("google_error", "access_denied");
  const r = await googleTokenKall(env, { grant_type: "authorization_code", code: String(url.searchParams.get("code") || ""), redirect_uri: iss + "/google/callback", code_verifier: st.verifier });
  if (r.status !== 200 || !r.data.access_token) return tilbake("google_error", "token_exchange");
  if (!r.data.refresh_token) return tilbake("google_error", "no_refresh_token");
  const id = idTokenInnhold(r.data.id_token);
  const gsub = String(id.sub || "");
  if (!gsub) return tilbake("google_error", "no_sub");
  const { sub, rec: gml } = await gaHent(env, st.konto);
  // Byttet Google-konto: den gamle tilgangen trekkes tilbake. Samme Google-konto: Google har allerede erstattet den.
  if (gml && gml.gsub !== gsub) await googleTrekkTilbake(reg, await gaApne(env, sub, gml), gml.gsub, "ga:" + sub);
  const email = String(id.email || "");
  const scopes = String(r.data.scope || GA_SCOPES.join(" ")).split(/\s+/).filter(Boolean);
  await intern(reg, "/google/sett", { nokkel: "ga:" + sub, verdi: { epost: st.konto, gsub, email, scopes, boks: await gaLaas(env, sub, st.konto, gsub, r.data.refresh_token),
    laget: naa, sist: naa, tjenester: (gml && gml.tjenester) || {}, avslatt: (gml && gml.avslatt) || {} } });
  await logg(env, "google_konto_koblet", st.konto, { ...kilde(req), tekst: "Google Kalender er koblet til Skjold-kontoen" });
  return tilbake("google", "ok");
}

/** Kan tjenesten få tilgang av seg selv? Bare når kontoen selv eier serveren, og brukeren ikke har fjernet tilgangen for
 *  den før. → "eier" | "". En server noen andre eier (også en du har logget inn på med Skjold, eller er medlem av), må få
 *  et eget ja på samtykkesiden: innloggingen med Skjold sier ingenting om Google Kalender. */
function gaAutoTilgang(rec, srv) {
  if (rec.avslatt && rec.avslatt[srv.id]) return "";
  return srv.eier && srv.eier === rec.epost ? "eier" : "";
}
/** Har tjenesten tilgang nå? En tilgang som ble gitt av seg selv før (auto) gjelder bare så lenge kontoen eier serveren.
 *  Eldre versjoner ga tilgang av seg selv til tjenester man hadde logget inn på; de må nå få et ja fra brukeren. */
const gaHarTilgang = (rec, srv) => { const t = rec.tjenester && rec.tjenester[srv.id]; return !!t && (!t.auto || srv.eier === rec.epost); };

/** POST /api/cloud/servers/<id>/google/konto-token: tilgangstoken fra kontoens kobling, bare når kontoen har gitt serveren tilgang. */
async function googleKontoToken(env, reg, iss, srv, b, svar) {
  const rl = await (await intern(reg, "/cloud/tell", { nokkel: "gkt|" + srv.id, maks: G_TOKEN_PER_TIME })).json();
  if (!rl.ok) return svar({ error: "slow_down", error_description: "for mange tokens – prøv igjen om en time" }, 429);
  const sub = String(b.sub || "");
  if (!/^[A-Za-z0-9]{8,80}$/.test(sub)) return svar({ error: "invalid_request", error_description: "sub mangler eller er ugyldig" }, 400);
  let retur = null;
  if (b.return_url !== undefined && b.return_url !== null && b.return_url !== "") {
    retur = googleRetur(srv, b.return_url);
    if (!retur) return svar({ error: "invalid_request", error_description: "return_url må ligge på en av adressene serveren har meldt til Skjold Cloud" }, 400);
  }
  let rec = (await (await intern(reg, "/google/hent", { nokkel: "ga:" + sub })).json()).verdi;
  const samtykke = (connected) => svar({ error: "consent_required", connected,
    error_description: connected ? "Brukeren har ikke gitt denne tjenesten tilgang til Google Kalender fra Skjold-kontoen." : "Brukeren har ikke koblet Google Kalender til Skjold-kontoen.",
    url: iss + "/google/konto?" + new URLSearchParams({ server: srv.id, ...(retur ? { retur } : {}) }) }, 403);
  if (!rec || (await oidcSub(env, rec.epost)) !== sub) return samtykke(false);
  const harTilgang = gaHarTilgang(rec, srv);
  // Uten tilgang: gi den av seg selv bare når kontoen eier tjenesten (ellers samtykkesiden)
  const auto = harTilgang ? "" : gaAutoTilgang(rec, srv);
  if (!harTilgang && (!auto || (!rec.tjenester?.[srv.id] && Object.keys(rec.tjenester || {}).length >= GA_MAKS_TJENESTER))) return samtykke(true);
  if ((await kontoRolle(env, rec.epost)).sperret) return svar({ error: "access_denied", error_description: "kontoen er sperret" }, 403);
  if (!harTilgang) {
    rec = { ...rec, tjenester: { ...(rec.tjenester || {}), [srv.id]: { navn: srv.name, gitt: Math.floor(Date.now() / 1000), auto: true } } };
    await intern(reg, "/google/sett", { nokkel: "ga:" + sub, verdi: rec });
    await logg(env, "google_konto_tilgang", rec.epost, { tekst: srv.name + " kan bruke Google Kalender fra Skjold-kontoen (gitt av seg selv: du eier tjenesten)" });
  }
  const refresh = await gaApne(env, sub, rec);
  if (!refresh) return svar({ error: "invalid_grant", error_description: "Koblingen kan ikke åpnes lenger. Koble Google Kalender til Skjold-kontoen på nytt." }, 400);
  const r = await googleTokenKall(env, { grant_type: "refresh_token", refresh_token: refresh });
  if (r.data.error === "invalid_grant") {
    await intern(reg, "/google/slett", { nokkel: "ga:" + sub });
    await logg(env, "google_konto_utlopt", rec.epost, { tekst: "Google-tilgangen på Skjold-kontoen er trukket tilbake eller utløpt" });
    return svar({ error: "invalid_grant", error_description: "Google-tilgangen er trukket tilbake eller utløpt. Koble Google Kalender til Skjold-kontoen på nytt." }, 400);
  }
  if (r.status !== 200 || !r.data.access_token) return svar({ error: "google_error", error_description: "Google svarte " + (r.status || "ikke") }, 502);
  // Aktivitet: «sist brukt» per tjeneste (høyst én skriving i timen), og en linje i loggen første gang en tjeneste bruker koblingen
  const naa = Math.floor(Date.now() / 1000), t = rec.tjenester[srv.id];
  if (!t.sist || naa - t.sist > 3600) {
    if (!t.sist) await logg(env, "google_konto_brukt", rec.epost, { tekst: srv.name + " bruker Google Kalender fra Skjold-kontoen" });
    await intern(reg, "/google/sett", { nokkel: "ga:" + sub, verdi: { ...rec, sist: naa, tjenester: { ...rec.tjenester, [srv.id]: { ...t, navn: srv.name, sist: naa } } } });
  }
  return svar({ access_token: r.data.access_token, expires_in: Number(r.data.expires_in) || 3600, scope: String(r.data.scope || rec.scopes.join(" ")), token_type: "Bearer", email: rec.email });
}

/** GET /google/konto?server=<srv_id>&retur=<url>: «La <tjeneste> bruke Google Kalender fra Skjold-kontoen?» (innlogget). */
async function googleKontoSide(req, env, url, ctx) {
  if (req.method !== "GET" && req.method !== "HEAD") return feil(405, "bruk GET");
  const reg = registerStub(env);
  const id = String(url.searchParams.get("server") || "");
  const srv = /^srv_[a-z0-9]+$/.test(id) ? (await (await intern(reg, "/cloud/server-hent", { id })).json()).server : null;
  const retur = srv && url.searchParams.get("retur") ? googleRetur(srv, url.searchParams.get("retur")) : null;
  const herfra = "/google/konto?" + new URLSearchParams({ server: id, ...(retur ? { retur } : {}) });
  const M = "GOOGLE KALENDER";
  const epost = await bruker(req, env);
  if (!epost) return html(innSide({ soknad: kreverGodkjenning(env), tittel: "Logg inn på Skjold", merke: M, neste: herfra, epostLenke: "/epost-inn?neste=" + encodeURIComponent(herfra),
    tekst: "Logg inn med Skjold-kontoen for å bruke Google Kalender fra den." }), 401);
  const rolle = await kontoRolle(env, epost);
  if (rolle.sperret) return feilside("Skjold-kontoen er sperret. Kontakt Skjold Lab.", 403);
  const okt = await hentOkt(req, env, epost, rolle, ctx);
  const medOkt = (r) => { if (okt.cookie) r.headers.append("set-cookie", okt.cookie); return r; };
  if (!okt.bekreftet) return medOkt(html(side("Bekreft at det er deg", `<span class="m">${M}</span><h1>Bekreft at det er deg</h1><p>Kontoen din har totrinnsbekreftelse. Bekreft først, så fortsetter du.</p><a class="b" href="/konto/?neste=${esc(encodeURIComponent(herfra))}">Bekreft</a>`)));
  const ugyldig = (tekst) => medOkt(html(side("Google Kalender", `<span class="m">${M}</span><h1>Det gikk ikke</h1><div class="feil" role="alert">ⓘ <span>${esc(tekst)}</span></div><p>Gå tilbake til tjenesten og prøv igjen.</p>`), 400));
  if (!srv) return ugyldig("Tjenesten er ukjent eller ikke koblet til Skjold Cloud lenger.");
  if (!(await gaKanGi(reg, epost, srv))) return ugyldig("Du kan bare gi tilgang til tjenester du eier, er med i eller har logget inn på med Skjold.");
  const { rec } = await gaHent(env, epost);
  const navn = esc(srv.name || "Tjenesten");
  const harTilgang = !!rec && gaHarTilgang(rec, srv);
  const data = JSON.stringify({ S: srv.id, R: retur, H: herfra }).replace(/</g, "\\u003c");
  const js = `const D=${data},m=document.getElementById('f'),v=document.getElementById('v');
const tilbake=(x)=>{if(!D.R)return false;const u=new URL(D.R);u.searchParams.set('google_konto',x);location.href=u.toString();return true;};
const kall=async(sti,kropp)=>{const r=await fetch(sti,{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:JSON.stringify(kropp)});const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.feil||j.melding||'Det gikk ikke');return j;};
const vent=(b)=>{for(const x of v.querySelectorAll('button'))x.disabled=b;};
for(const b of v.querySelectorAll('button'))b.onclick=async()=>{vent(true);m.textContent='';try{
if(b.id==='nei'){if(!tilbake('avvist')){v.style.display='none';document.querySelector('h1').textContent='Avbrutt';}return;}
if(b.id==='koble'){const j=await kall('/api/hjem/konto/google/start',{neste:D.H});location.href=j.url;return;}
await kall('/api/hjem/konto/google/tjenester',{server:D.S});if(!tilbake('ok')){v.style.display='none';document.querySelector('h1').textContent='Ferdig';document.querySelector('p').textContent='Gå tilbake til tjenesten.';}
}catch(e){m.textContent=e.message;vent(false);}};`;
  const kl = await googleKlar(env);
  const innhold = !kl ? `<h1>Google Kalender er ikke klar</h1><div class="feil" role="alert">ⓘ <span>${esc(G_IKKE_OPPSATT)}</span></div>`
    : !rec ? `<h1>Koble Google Kalender til Skjold-kontoen</h1><p>«${navn}» vil bruke Google Kalender fra Skjold-kontoen din. Koble til Google én gang, så kan alle Skjold-tjenestene du velger bruke den.</p>
<div id="v" class="r kol"><button id="koble" class="g" type="button">Koble til Google Kalender</button><button id="nei" type="button">Avbryt</button></div>`
    : `<h1>${harTilgang ? "«" + navn + "» har allerede tilgang" : "La «" + navn + "» bruke Google Kalender?"}</h1>
<p>Fra Skjold-kontoen din (Google-konto <b style="color:#f2f2ee">${esc(rec.email || "ukjent")}</b>). Tjenesten får korte tilgangstokens til kalenderen din, aldri selve Google-innloggingen. Du kan fjerne tilgangen under Skjold-konto › Google Kalender når som helst.</p>
<div id="v" class="r"><button id="nei" type="button">Avbryt</button><button id="ja" class="g" type="button">${harTilgang ? "Fortsett" : "Gi tilgang"}</button></div>`;
  return medOkt(html(side("Google Kalender", `<span class="m">${M} · SKJOLD-KONTO</span>${innhold}<small id="f" role="alert" style="color:#ff9a8a"></small>${kl ? `<script>${js}</script>` : ""}`)));
}

// ---------- Skjold Nettleser: synk av bokmerker, faner og historikk (kontrakt: nettleser/docs/KONTRAKT.md i skjold) ----------
// Nettleseren kobles med kode (som innlogging på TV): start → brukeren godkjenner på /nettleser/koble → token én gang.
// Tokenet (skn_…) lagres bare som SHA-256: i registeret (hash → konto og enhet) og hos enheten i kontoens Durable Object.
// Blokkene er kryptert på enheten. Cloud ser dem aldri i klartekst, og lagrer dem delt i biter under 100 kB.
const NL_HEMMELIG_TEGN = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";   // 64 tegn: ingen skjevhet
const NL_START_PER_TIME = 30;      // nye koder per IP i timen
const NL_DATA_MAKS = 400000;       // tegn per blokk
const NL_BIT = 32000;              // tegn per bit: høyst 64 kB selv om teksten skulle lagres med to byte per tegn
const NL_MAKS_ENHETER = 50;        // nettlesere per konto
const NL_BLOKK = /^(bokmerker|historikk|faner-[a-z0-9]{1,40})$/;
const NL_CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type",
  "access-control-allow-methods": "GET, PUT, DELETE, POST", "access-control-max-age": "86400" };
const nlKode = (v) => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^(.{4})(.{4})$/, "$1-$2");
const nlNavn = (v) => String(v || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);

/** Offentlige kall for nettleseren (/api/nettleser/*). Ingen cookies: CORS * er trygt. */
async function nettleserApi(req, env, url, ctx) {
  const r = await nettleserApiIndre(req, env, url, ctx);
  const ny = new Response(r.body, r);
  for (const [k, v] of Object.entries(NL_CORS)) ny.headers.set(k, v);
  return ny;
}
async function nettleserApiIndre(req, env, url) {
  const p = url.pathname, m = req.method, reg = registerStub(env);
  if (m === "OPTIONS") return new Response(null, { status: 204 });
  if (p === "/api/nettleser/koble/start") {
    if (m !== "POST") return feil(405, "bruk POST");
    const ip = await sha256hex("skjold-ip:" + (req.headers.get("cf-connecting-ip") || "lokal"));
    const rl = await (await intern(reg, "/cloud/tell", { nokkel: "ns|" + ip, maks: NL_START_PER_TIME })).json();
    if (!rl.ok) return json({ feil: "for mange forsøk – prøv igjen om en time" }, 429, { "retry-after": "3600" });
    const b = await lesJson(req);
    const navn = nlNavn(b.navn) || "Skjold Nettleser";
    const hemmelig = tilfeldig(48, NL_HEMMELIG_TEGN), utloper = Date.now() + KODE_TTL_MS;
    for (let i = 0; i < 5; i++) {
      const kode = tilfeldig(4, KODE_TEGN) + "-" + tilfeldig(4, KODE_TEGN);
      const ok = (await (await intern(reg, "/nettleser/kode-ny", { kode, data: { hh: await sha256hex(hemmelig), navn, utloper, status: "venter",
        ip: req.headers.get("cf-connecting-ip") || "", land: (req.cf && req.cf.country) || "", by: (req.cf && req.cf.city) || "" } })).json()).ok;
      if (ok) return json({ kode, hemmelig, utloper, url: utsteder(env, url) + "/nettleser/koble?kode=" + kode });
    }
    return feil(503, "fant ingen ledig kode – prøv igjen");
  }
  if (p === "/api/nettleser/koble/token") {
    if (m !== "POST") return feil(405, "bruk POST");
    const laast = await vernSjekk(env, req);
    if (laast) return laast;
    const b = await lesJson(req);
    const kode = nlKode(b.kode), hemmelig = String(b.hemmelig || "");
    const token = "skn_" + tilfeldig(43, NL_HEMMELIG_TEGN), th = await sha256hex(token);
    const r = await (await intern(reg, "/nettleser/token-ta", { kode, hh: await sha256hex(hemmelig), th })).json();
    if (r.status === "venter") return json({ venter: true }, 202);
    if (r.status !== "ok") {
      if (r.status === "ukjent" || r.status === "feil") await vernFeil(env, req, "nettleser/koble");
      return feil(410, r.status === "avvist" ? "koblingen ble avvist" : "koden er ukjent eller utløpt – start på nytt");
    }
    await intern(kontoStub(env, r.epost), "/nettleser/enhet-token", { enhet: r.enhet, th });
    return json({ token, epost: r.epost, enhet: r.enhet });
  }
  // --- alt under krever tokenet ---
  const t = /^Bearer\s+(skn_[A-Za-z0-9_-]{20,100})$/.exec(req.headers.get("authorization") || "");
  const nekt = () => json({ feil: "mangler eller ugyldig token" }, 401, { "www-authenticate": 'Bearer realm="Skjold Nettleser"' });
  if (!t) return nekt();
  const th = await sha256hex(t[1]);
  const tok = (await (await intern(reg, "/nettleser/token-hent", { th })).json()).token;
  if (!tok) return nekt();
  const k = kontoStub(env, tok.epost);
  const sjekk = await (await intern(k, "/nettleser/sjekk", { enhet: tok.enhet, th })).json();
  if (!sjekk.ok) { await intern(reg, "/nettleser/token-slett", { th }); return nekt(); }   // enheten er koblet fra
  const rolle = await kontoRolle(env, tok.epost);
  if (rolle.sperret) return feil(403, "kontoen er sperret – kontakt Skjold Lab");
  const vh = await vedlikehold(env);
  if (vh.aktiv && !rolle.valhalla) return json({ error: "vedlikehold", vedlikehold: vh }, 503);
  if (p === "/api/nettleser/meg" && m === "GET") {
    const { enheter } = await (await intern(k, "/nettleser/enheter", {})).json();
    return json({ epost: tok.epost, enhet: tok.enhet, navn: sjekk.navn, enheter: enheter.map((x) => ({ id: x.id, navn: x.navn, sist: x.sist })) });
  }
  // Skjold-tjenestene i ny fane: serverne på kontoen med adresser (samme visning som naboene). Ingen hemmeligheter.
  if (p === "/api/nettleser/tjenester" && m === "GET") {
    const { servere } = await (await intern(reg, "/cloud/servere", { eier: tok.epost })).json();
    return json({ cloud_url: utsteder(env, url), servers: (servere || []).map(naboVisning) }, 200, { "cache-control": "no-store" });
  }
  if (p === "/api/nettleser/data" && m === "GET") return intern(k, "/nettleser/data", { bare: url.searchParams.get("bare") === "meta" });
  const d = /^\/api\/nettleser\/data\/([^/]+)$/.exec(p);
  if (d && m === "PUT") {
    let navn = "";
    try { navn = decodeURIComponent(d[1]); } catch { /* ugyldig %-koding: avvises under */ }
    if (!NL_BLOKK.test(navn)) return feil(400, "ukjent blokk – bruk bokmerker, historikk eller faner-<enhet>");
    if (navn.startsWith("faner-") && navn !== "faner-" + tok.enhet) return feil(403, "en enhet kan bare lagre sine egne faner");
    const b = await lesJson(req);
    if (typeof b.data !== "string") return feil(400, "data mangler");
    if (b.data.length > NL_DATA_MAKS) return feil(413, "for stor – høyst " + NL_DATA_MAKS + " tegn");
    if (b.forrige != null && !Number.isFinite(b.forrige)) return feil(400, "forrige må være et tall");
    const r = await (await intern(k, "/nettleser/lagre", { navn, data: b.data, forrige: b.forrige ?? null, enhet: tok.enhet })).json();
    return r.konflikt ? json({ t: r.t }, 409) : json({ ok: true, t: r.t });
  }
  if (p === "/api/nettleser/token" && m === "DELETE") {
    await intern(k, "/nettleser/enhet-slett", { enhet: tok.enhet });
    await intern(reg, "/nettleser/token-slett", { th });
    await logg(env, "nettleser_frakoblet", tok.epost, { ...kilde(req), tekst: sjekk.navn });
    return json({ ok: true });
  }
  return feil(404, "finnes ikke");
}

/**
 * Kontosiden (cookie-økt, inne i /api/hjem-blokken: CSRF, sperring, vedlikehold og totrinn er sjekket):
 *   POST   /api/hjem/nettleser/godkjenn {kode, avvis?}
 *   GET    /api/hjem/nettleser/enheter
 *   DELETE /api/hjem/nettleser/enheter/<id>
 */
async function nettleserKontoApi(req, env, epost, url) {
  const p = url.pathname, m = req.method, reg = registerStub(env), k = kontoStub(env, epost);
  if (p === "/api/hjem/nettleser/godkjenn" && m === "POST") {
    const laast = await vernSjekk(env, req, { konto: epost });
    if (laast) return laast;
    const b = await lesJson(req), kode = nlKode(b.kode);
    const d = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(kode) ? (await (await intern(reg, "/nettleser/kode-hent", { kode })).json()).data : null;
    if (!d) { await vernFeil(env, req, "nettleser/godkjenn", epost); return feil(404, "koden er ukjent eller utløpt"); }
    if (d.status !== "venter") return feil(409, "koden er allerede brukt");
    if (b.avvis === true) {
      await intern(reg, "/nettleser/kode-sett", { kode, status: "avvist" });
      await logg(env, "nettleser_avvist", epost, { ...kilde(req), tekst: d.navn });
      return json({ ok: true, avvist: true });
    }
    const ny = await (await intern(k, "/nettleser/enhet-ny", { navn: d.navn })).json();
    if (!ny.enhet) return feil(409, ny.feil || "kunne ikke koble til");
    const r = await (await intern(reg, "/nettleser/kode-sett", { kode, status: "godkjent", epost, enhet: ny.enhet })).json();
    if (!r.ok) { await intern(k, "/nettleser/enhet-slett", { enhet: ny.enhet }); return feil(409, "koden er utløpt eller allerede brukt"); }
    await logg(env, "nettleser_koblet", epost, { ...kilde(req), tekst: d.navn });
    return json({ ok: true, enhet: ny.enhet, navn: d.navn });
  }
  if (p === "/api/hjem/nettleser/enheter" && m === "GET") {
    const { enheter } = await (await intern(k, "/nettleser/enheter", {})).json();
    return json({ enheter: enheter.map((x) => ({ id: x.id, navn: x.navn, laget: x.laget, sist: x.sist })) });
  }
  const e = /^\/api\/hjem\/nettleser\/enheter\/([a-z0-9]{1,40})$/.exec(p);
  if (e && m === "DELETE") {
    const r = await (await intern(k, "/nettleser/enhet-slett", { enhet: e[1] })).json();
    if (!r.funnet) return feil(404, "fant ikke enheten");
    if (r.th) await intern(reg, "/nettleser/token-slett", { th: r.th });
    await logg(env, "nettleser_frakoblet", epost, { ...kilde(req), tekst: r.navn });
    return json({ ok: true });
  }
  return feil(404, "finnes ikke");
}

/** Godkjenningssiden /nettleser/koble?kode=…: vis navnet og koden, og la brukeren trykke «Koble til» eller «Avbryt». */
async function nettleserSide(req, env, url, ctx) {
  if (req.method !== "GET" && req.method !== "HEAD") return feil(405, "bruk GET");
  const kode = nlKode(url.searchParams.get("kode"));
  const herfra = "/nettleser/koble" + (kode ? "?kode=" + encodeURIComponent(kode) : "");
  const epost = await bruker(req, env);
  if (!epost) return html(innSide({ soknad: kreverGodkjenning(env), tittel: "Logg inn på Skjold", merke: "SKJOLD NETTLESER", neste: herfra, epostLenke: "/epost-inn?neste=" + encodeURIComponent(herfra),
    tekst: "Logg inn for å koble Skjold Nettleser til kontoen din." }), 401);
  const rolle = await kontoRolle(env, epost);
  if (rolle.sperret) return feilside("Skjold-kontoen er sperret. Kontakt Skjold Lab.", 403);
  const vh = await vedlikehold(env);
  if (vh.aktiv && !rolle.valhalla) return html(side("Vedlikehold", `<span class="m">SKJOLD NETTLESER</span><h1>Skjold er under vedlikehold</h1><p>${esc(vh.melding || "Prøv igjen litt senere.")}</p>`), 503);
  const okt = await hentOkt(req, env, epost, rolle, ctx);
  const medOkt = (r) => { if (okt.cookie) r.headers.append("set-cookie", okt.cookie); return r; };
  if (!okt.bekreftet) return medOkt(html(side("Bekreft at det er deg", `<span class="m">SKJOLD NETTLESER</span><h1>Bekreft at det er deg</h1><p>Kontoen din har totrinnsbekreftelse. Bekreft først, så kobler du til nettleseren.</p><a class="b" href="/konto/?neste=${esc(encodeURIComponent(herfra))}">Bekreft</a>`)));
  const ugyldig = (tekst) => medOkt(html(side("Koble til Skjold Nettleser", `<span class="m">SKJOLD NETTLESER</span><h1>Det gikk ikke</h1><div class="feil" role="alert">ⓘ <span>${esc(tekst)}</span></div><p>Start koblingen på nytt i Skjold Nettleser under Innstillinger → Synk.</p>`)));
  if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(kode)) return ugyldig("Lenken mangler koden.");
  const d = (await (await intern(registerStub(env), "/nettleser/kode-hent", { kode })).json()).data;
  if (!d) return ugyldig("Koden er ukjent eller utløpt.");
  if (d.status !== "venter") return ugyldig("Denne koden er allerede brukt.");
  const info = await (await intern(kontoStub(env, epost), "/konto/info", { epost })).json();
  const fra = [d.by, d.land].filter(Boolean).join(", ");
  const js = `const K=${JSON.stringify(kode)},m=document.getElementById('f'),s=document.getElementById('s'),v=document.getElementById('v');
async function svar(avvis){for(const b of v.querySelectorAll('button'))b.disabled=true;m.textContent='';try{
const r=await fetch('/api/hjem/nettleser/godkjenn',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:JSON.stringify({kode:K,avvis})});
const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.feil||j.melding||'Det gikk ikke');
v.style.display='none';s.querySelector('h1').textContent=avvis?'Avbrutt':'Nettleseren er koblet til';
s.querySelector('p').textContent=avvis?'Nettleseren ble ikke koblet til kontoen din.':'Gå tilbake til Skjold Nettleser. Den begynner å synke om et øyeblikk.';
}catch(e){m.textContent=e.message;for(const b of v.querySelectorAll('button'))b.disabled=false;}}
document.getElementById('nei').onclick=()=>svar(true);document.getElementById('ja').onclick=()=>svar(false);`;
  return medOkt(html(side("Koble til Skjold Nettleser", `<span class="m">SKJOLD NETTLESER · ${esc(kode)}</span><div id="s" style="display:flex;flex-direction:column;gap:14px"><h1>Koble «${esc(d.navn)}» til kontoen din?</h1>
<p>Som <b style="color:#f2f2ee">${esc(info.navn || epost)}</b> (${esc(epost)}). Sjekk at koden er den samme som nettleseren viser${fra ? ". Forespørselen kom fra " + esc(fra) : ""}.</p></div>
<div id="v" style="display:flex;flex-direction:column;gap:14px"><small>Nettleseren synker bokmerker, åpne faner og historikk. Alt krypteres på enheten med synkfrasen din, så Skjold Cloud kan ikke lese det. Du kan koble den fra under Konto når som helst.</small>
<div class="r"><button id="nei" type="button">Avbryt</button><button id="ja" class="g" type="button">Koble til</button></div></div>
<small id="f" role="alert" style="color:#ff9a8a"></small><script>${js}</script>`)));
}

/** Registeret: koblingskoder («nk:KODE», 10 minutter) og token-hash → konto og enhet («nt:<sha256>»). */
async function nettleserRegister(st, sti, b) {
  const naa = Date.now();
  const kode = String(b.kode || ""), nk = "nk:" + kode;
  if (sti === "/nettleser/kode-ny") {
    const har = await st.get(nk);
    if (har && har.utloper > naa) return json({ ok: false });
    await st.put(nk, b.data);
    for (const [k, v] of await st.list({ prefix: "nk:", limit: 500 })) if (v.utloper < naa - 600000) await st.delete(k);
    return json({ ok: true });
  }
  if (sti === "/nettleser/kode-hent") {
    const d = await st.get(nk);
    if (!d || d.utloper < naa) return json({ data: null });
    const { hh, ...ut } = d;
    return json({ data: ut });
  }
  if (sti === "/nettleser/kode-sett") {   // bare fra «venter», og bare før koden går ut
    const d = await st.get(nk);
    if (!d || d.utloper < naa || d.status !== "venter") return json({ ok: false });
    await st.put(nk, { ...d, status: b.status, epost: b.epost || "", enhet: b.enhet || "" });
    return json({ ok: true });
  }
  if (sti === "/nettleser/token-ta") {   // nettleseren spør: token én gang etter godkjenning
    const d = await st.get(nk);
    if (!d) return json({ status: "ukjent" });
    if (!likTid(String(b.hh || ""), d.hh)) return json({ status: "feil" });
    if (d.status === "godkjent") {
      await st.put("nt:" + b.th, { epost: d.epost, enhet: d.enhet });
      await st.delete(nk);
      return json({ status: "ok", epost: d.epost, enhet: d.enhet });
    }
    if (d.status === "avvist" || d.utloper < naa) { await st.delete(nk); return json({ status: d.status === "avvist" ? "avvist" : "utlopt" }); }
    return json({ status: "venter" });
  }
  if (sti === "/nettleser/token-hent") return json({ token: (await st.get("nt:" + String(b.th || ""))) || null });
  if (sti === "/nettleser/token-slett") { await st.delete("nt:" + String(b.th || "")); return json({ ok: true }); }
  return null;
}

/**
 * Kontoens Durable Object: enhetene («nl:enheter» → {id: {id, navn, laget, sist, th}}) og blokkene. En blokk er
 * «nb:<navn>» → {t, enhet, biter, lengde} og bitene «nbd:<navn>:<i>» (høyst NL_BIT tegn hver). Alt skrives i én
 * put, så en blokk aldri blir halvveis lagret.
 */
Konto.prototype.nettleser = async function (sti, b) {
  const st = this.ctx.storage, naa = Date.now();
  const enheter = (await st.get("nl:enheter")) || {};
  const slettBlokk = async (navn) => {
    const m = await st.get("nb:" + navn);
    if (!m) return;
    await st.delete(["nb:" + navn, ...Array.from({ length: m.biter }, (_, i) => "nbd:" + navn + ":" + i)]);
  };
  if (sti === "/enhet-ny") {
    if (Object.keys(enheter).length >= NL_MAKS_ENHETER) return json({ feil: "for mange nettlesere – koble fra en først (Konto → Skjold Nettleser)" });
    let id;
    do id = "n" + tilfeldig(11, "abcdefghijklmnopqrstuvwxyz234567"); while (enheter[id]);
    enheter[id] = { id, navn: nlNavn(b.navn) || "Skjold Nettleser", laget: naa, sist: 0, th: "" };
    await st.put("nl:enheter", enheter);
    return json({ enhet: id });
  }
  const id = String(b.enhet || ""), e = Object.hasOwn(enheter, id) ? enheter[id] : null;
  if (sti === "/enhet-token") {
    if (!e || e.th) return json({ ok: false });
    e.th = b.th; e.sist = naa;
    await st.put("nl:enheter", enheter);
    return json({ ok: true });
  }
  if (sti === "/sjekk") {
    if (!e || !e.th || !likTid(String(b.th || ""), e.th)) return json({ ok: false });
    if (naa - (e.sist || 0) > 60000) { e.sist = naa; await st.put("nl:enheter", enheter); }   // «sist sett», høyst hvert minutt
    return json({ ok: true, navn: e.navn });
  }
  if (sti === "/enheter") return json({ enheter: Object.values(enheter).sort((a, x) => a.laget - x.laget) });
  if (sti === "/enhet-slett") {
    if (!e) return json({ funnet: false });
    delete enheter[e.id];
    await st.put("nl:enheter", enheter);
    await slettBlokk("faner-" + e.id);   // fanene til en frakoblet enhet er ikke lenger åpne noe sted
    return json({ funnet: true, th: e.th, navn: e.navn });
  }
  if (sti === "/data") {
    const blokker = {};
    for (const [k, m] of await st.list({ prefix: "nb:" })) {
      const navn = k.slice(3);
      if (b.bare) { blokker[navn] = { t: m.t, enhet: m.enhet }; continue; }
      const biter = await st.get(Array.from({ length: m.biter }, (_, i) => "nbd:" + navn + ":" + i));
      blokker[navn] = { data: Array.from({ length: m.biter }, (_, i) => biter.get("nbd:" + navn + ":" + i) || "").join(""), t: m.t, enhet: m.enhet };
    }
    return json({ blokker });
  }
  if (sti === "/storrelse") {   // bare internt (feilsøking og tester): hvor mange biter og hvor store
    const ut = {};
    for (const [k, m] of await st.list({ prefix: "nb:" })) {
      const biter = [...(await st.list({ prefix: "nbd:" + k.slice(3) + ":" })).values()];
      ut[k.slice(3)] = { biter: biter.length, storste: Math.max(0, ...biter.map((x) => x.length)), lengde: m.lengde };
    }
    return json({ blokker: ut });
  }
  if (sti === "/lagre") {
    const navn = String(b.navn), data = String(b.data), m = await st.get("nb:" + navn);
    if (m && b.forrige != null && Number(b.forrige) < m.t) return json({ konflikt: true, t: m.t });
    const t = Math.max(naa, m ? m.t + 1 : 0), biter = Math.max(1, Math.ceil(data.length / NL_BIT));
    const ut = { ["nb:" + navn]: { t, enhet: String(b.enhet || ""), biter, lengde: data.length } };
    for (let i = 0; i < biter; i++) ut["nbd:" + navn + ":" + i] = data.slice(i * NL_BIT, (i + 1) * NL_BIT);
    await st.put(ut);
    if (m && m.biter > biter) await st.delete(Array.from({ length: m.biter - biter }, (_, i) => "nbd:" + navn + ":" + (biter + i)));
    return json({ ok: true, t });
  }
  return feil(404, "finnes ikke");
};
