// Skjold-hjem – sky-relé for Skjold-enheter (Cloudflare Worker + Durable Objects).
// Kontrakt: docs/SKJOLD_HJEM.md. Ingen byggesteg: ren JavaScript (ES-moduler).
//
//  Worker (fetch)        – ruting, brukerinnlogging (Cloudflare Access), web-UI (statiske filer)
//  Sted   (DO per sted)  – stedets data, enhetsnøkler, koblingskoder, WebSocket til enhetene, relé, aktiv hovedenhet
//  Konto  (DO per e-post) – brukerens liste over steder
//  Koder  (DO «koder»)   – liten indeks kode → sted, så /enhet/kobl finner stedet fra koden
import { DurableObject } from "cloudflare:workers";

const KODE_TEGN = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // uten I, O, 0, 1
const KODE_TTL_MS = 10 * 60 * 1000;
// Automatisk innmelding av nye enheter på LAN-et: første forsøk straks, deretter dobles pausen opp til et døgn
const INVITER_PAUSE_MS = KODE_TTL_MS;
const INVITER_MAKS_PAUSE_MS = 24 * 60 * 60 * 1000;
const INVITER_PER_RUNDE = 3;
const RELE_TIMEOUT_MS = 25 * 1000;
const STALE_MS = 45 * 1000;
const ALARM_MS = 30 * 1000;
const PING = '{"t":"ping"}';
const PONG = '{"t":"pong"}';

// ---------- små hjelpere ----------
const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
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

/** Hvem er brukeren? Access-JWT når ACCESS_TEAM_DOMAIN + ACCESS_AUD er satt; ellers bare med DEV_INSECURE=1. */
async function bruker(req, env) {
  if (env.ACCESS_TEAM_DOMAIN && env.ACCESS_AUD) {
    try {
      return await verifiserAccess(req, env);
    } catch (e) {
      console.log("Access-verifisering feilet", String(e));
      return null;
    }
  }
  if (String(env.DEV_INSECURE || "") === "1") {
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

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const p = url.pathname;

    // --- enheter (utenom Access, egen nøkkel) ---
    if (p === "/enhet/kobl" && req.method === "POST") {
      const b = await lesJson(req);
      const kode = String(b.kode || "").trim().toUpperCase().replace(/[\s-]/g, "");
      const id = String(b.id || "").trim();
      if (!/^[A-Z0-9]{6}$/.test(kode) || !id || id.length > 64) return feil(400, "kode og id må oppgis");
      const r = await intern(koderStub(env), "/los", { kode });
      if (!r.ok) return feil(404, "ukjent eller utløpt kode");
      const { sted } = await r.json();
      return intern(stedStub(env, sted), "/kobl", { kode, id, navn: b.navn, produkt: b.produkt });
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

    // --- «Logg inn med Skjold» (OIDC). /oauth/authorize krever Access-innlogging; resten kalles server-til-server ---
    if (p.startsWith("/.well-known/") || p.startsWith("/oauth/")) return oidc(req, env, url);
    // --- Skjold Cloud-dashbordet er roten (/). /cloud er den gamle adressen. Fjernstyringen av høyttalerne ligger på /lyd/ ---
    if (p === "/cloud" || p === "/cloud/") return new Response(null, { status: 302, headers: { location: "/" } });
    const web = await webSide(req, env, url);
    if (web) return web;
    // --- Administrasjon (Valhalla) ligger i Skjold Cloud. Den gamle /valhalla/ sender videre (nettleseren tar med #fanen)
    if (p === "/admin" || p === "/admin/" || p === "/valhalla" || p === "/valhalla/") return new Response(null, { status: 302, headers: { location: "/konto/?side=admin" } });
    // --- Skjold Cloud: koble en server med kode (/api/cloud/* uten Access, /koble bak Access) ---
    if (p.startsWith("/api/cloud/")) return cloudApi(req, env, url);
    if (p === "/koble" || p === "/koble/") return kobleSide(req, env, url);

    // --- brukere (bak Access) ---
    if (p === "/api/hjem" || p.startsWith("/api/hjem/") || p === "/api/valhalla" || p.startsWith("/api/valhalla/")) {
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
      const okt = await hentOkt(req, env, epost, rolle);
      const medOkt = (r) => { if (!okt.cookie) return r; const ny = new Response(r.body, r); ny.headers.append("set-cookie", okt.cookie); return ny; };
      const som = okt.bekreftet && rolle.eier ? await lesSom(req, env, epost) : null;
      if (p === "/api/hjem/meg") {
        if (som) return medOkt(json({ epost: som.epost, valhalla: true, eier: true, adminRolle: "eier", tofa: false, tofaOk: true, vedlikehold: vh.aktiv ? vh : null, som: { admin: epost, utloper: som.utloper } }));
        // adminRolle: «eier» (tjenesteeier), «admin» eller «support» (bare lese) – null uten tilgang til Administrasjon
        return medOkt(json({ epost, valhalla: rolle.valhalla && okt.bekreftet, eier: rolle.eier, adminRolle: okt.bekreftet ? rolle.nivaa : null, tofa: rolle.tofa, tofaOk: okt.bekreftet, vedlikehold: vh.aktiv ? vh : null }));
      }
      const BEKREFT = ["/api/hjem/konto/2fa/bekreft", "/api/hjem/konto/passkey/login-start", "/api/hjem/konto/passkey/login", "/api/hjem/konto/godkjenn/start", "/api/hjem/konto/godkjenn/status"];
      if (BEKREFT.includes(p)) return medOkt(await bekreftApi(req, env, epost, url, okt));
      if (!okt.bekreftet) return medOkt(json({ error: "2fa", tofa: true, melding: "Bekreft at det er deg" }, 401));
      if (som && p.startsWith("/api/hjem")) {   // Valhalla: tjenesteeieren er logget inn som en annen konto
        if (somSperret(p, req.method)) return feil(403, "ikke tillatt mens du er logget inn som en annen konto");
        if (req.method !== "GET") await logg(env, "som_handling", som.epost, { av: epost, tekst: req.method + " " + p });
        if (p === "/api/hjem/konto" || p.startsWith("/api/hjem/konto/")) return medOkt(await kontoApi(req, env, som.epost, url, okt));
        return medOkt(await api(req, env, som.epost, url));
      }
      if (p === "/api/hjem/konto" || p.startsWith("/api/hjem/konto/")) return medOkt(await kontoApi(req, env, epost, url, okt));
      if (p.startsWith("/api/valhalla")) {
        // Rollen sjekkes her på serveren: support kan bare lese, administratorer og tjenesteeieren kan endre
        if (!rolle.innsyn) return feil(403, "bare for Skjold Lab Valhalla-administratorer");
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
      if (r.status !== 404) return r;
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
const LYD_PARAM = ["snarvei", "host", "kiosk"];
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
  const c = ROLLE_CACHE.get(epost);
  if (c && Date.now() - c.t < 60000) return c.rolle;
  let r = { sperret: false, admin: false };
  try { r = await (await intern(registerStub(env), "/bruker", { epost })).json(); } catch {}
  const eier = eierListe(env).includes(epost);
  // Roller i Administrasjon: tjenesteeier (OWNER_EMAILS) > administrator (admin) > support (bare lese)
  const nivaa = eier ? "eier" : r.admin ? "admin" : r.support ? "support" : null;
  const rolle = { sperret: !!r.sperret && !eier, eier, valhalla: eier || !!r.admin, support: nivaa === "support", innsyn: !!nivaa, nivaa, tofa: !!r.tofa };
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
async function hentOkt(req, env, epost, rolle) {
  const c = cookie(req, "skjold_okt");
  if (c) {
    const [sid, exp, sig] = c.split(".");
    if (sig && Number(exp) > Date.now() / 1000 && likTid(sig, await oktSign(env, epost + "|" + sid + "|" + exp))) {
      const n = epost + "|" + sid, hit = OKT_CACHE.get(n);
      // mer enn 30 dager siden cookien ble laget: forny den, så økten aldri går ut mens den er i bruk
      const forny = Number(exp) - Date.now() / 1000 < (OKT_DAGER - 30) * 86400 ? await oktCookie(env, epost, sid) : undefined;
      if (hit && Date.now() - hit.t < 60000) return { sid, bekreftet: hit.bekreftet || !rolle.tofa, cookie: forny };
      const r = await (await intern(kontoStub(env, epost), "/okt/sjekk", { sid })).json();
      if (r.finnes) { OKT_CACHE.set(n, { t: Date.now(), bekreftet: r.bekreftet }); return { sid, bekreftet: r.bekreftet || !rolle.tofa, cookie: forny }; }
    }
  }
  const e = enhetsnavn(req);
  const { sid } = await (await intern(kontoStub(env, epost), "/okt/ny", { ...e, bekreftet: !rolle.tofa })).json();
  await logg(env, "innlogging", epost, { ...kilde(req), tekst: e.navn + (rolle.tofa ? " · venter på totrinn" : "") });
  const cookieV = await oktCookie(env, epost, sid);
  return { sid, bekreftet: !rolle.tofa, cookie: cookieV, ny: true };
}
async function oktBekreftet(env, epost, okt, metode) {
  await intern(kontoStub(env, epost), "/okt/bekreft", { sid: okt.sid, metode });
  OKT_CACHE.delete(epost + "|" + okt.sid);
  await logg(env, "bekreftet", epost, { tekst: metode });
}
const rpId = (url) => url.hostname;
const opphav = (url) => url.origin;

/** Bekreftelse av en ny økt: kode (TOTP/reserve), passkey/sikkerhetsnøkkel, eller godkjenning fra en innlogget enhet. */
async function bekreftApi(req, env, epost, url, okt) {
  const k = kontoStub(env, epost), p = url.pathname.slice("/api/hjem/konto".length), b = req.method === "POST" ? await lesJson(req) : {};
  if (p === "/2fa/bekreft") {
    const r = await intern(k, "/konto/2fa/sjekk", { kode: b.kode });
    if (!r.ok) { await logg(env, "bekreft_feil", epost, { ...kilde(req), tekst: "feil kode" }); return r; }
    await oktBekreftet(env, epost, okt, "kode");
    return json({ ok: true });
  }
  if (p === "/passkey/login-start") return intern(k, "/konto/passkey/login-start", { rpId: rpId(url) });
  if (p === "/passkey/login") {
    const r = await intern(k, "/konto/passkey/login", { ...b, rpId: rpId(url), opphav: opphav(url) });
    if (!r.ok) { await logg(env, "bekreft_feil", epost, { ...kilde(req), tekst: "passkey avvist" }); return r; }
    await oktBekreftet(env, epost, okt, "passkey");
    return json({ ok: true });
  }
  if (p === "/godkjenn/start") return intern(k, "/konto/godkjenn/start", { sid: okt.sid, ...enhetsnavn(req) });
  if (p === "/godkjenn/status") {
    const r = await (await intern(k, "/konto/godkjenn/status", { rid: url.searchParams.get("rid"), sid: okt.sid })).json();
    if (r.status === "godkjent") OKT_CACHE.delete(epost + "|" + okt.sid);
    return json(r);
  }
  return feil(404, "finnes ikke");
}

async function kontoApi(req, env, epost, url, okt) {
  const del = url.pathname.slice("/api/hjem/konto".length) || "/";
  const k = kontoStub(env, epost), m = req.method, reg = registerStub(env);
  const b = m === "GET" || m === "DELETE" ? {} : await lesJson(req);
  const tofaFlagg = async (svar) => { await intern(reg, "/bruker-sett", { epost, tofa: !!svar.tofaAktiv }); ROLLE_CACHE.delete(epost); };
  if (del === "/" && m === "GET") {
    const info = await (await intern(k, "/konto/info", { epost })).json();
    const { steder } = await (await intern(k, "/liste")).json();
    const sync = await (await intern(k, "/sync/oversikt", {})).json();
    return json({ ...info, epost, steder, sync: sync.deler || [] });
  }
  if (del === "/" && m === "PATCH") {
    if (b.bilde !== undefined && b.bilde !== "" && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(String(b.bilde))) return feil(400, "ugyldig bilde");
    if (String(b.bilde || "").length > 90000) return feil(413, "bildet er for stort (maks ca. 60 kB)");
    const r = await intern(k, "/konto/profil", b);
    if (r.ok && b.bilde !== undefined) await intern(reg, "/bruker-sett", { epost, bilde: String(b.bilde || "") });
    if (r.ok) await logg(env, "profil", epost, { tekst: [b.navn !== undefined ? "navn: " + String(b.navn).slice(0, 60) : "", b.bilde !== undefined ? (b.bilde ? "nytt profilbilde" : "fjernet profilbilde") : ""].filter(Boolean).join(", ") });
    return r;
  }
  if (del === "/apper" || del.startsWith("/apper/")) return apperApi(req, env, epost, del, b);
  if (del === "/servere" || del.startsWith("/servere/")) return servereApi(req, env, epost, del, b);
  // Skjold Cloud: dashbordet med lenker til tjenestene dine (homelab, hyttebackup, musikk, medier …)
  if (del === "/tjenester" && m === "GET") return intern(k, "/konto/tjenester", {});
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
  if (del === "/2fa/start" && m === "POST") return intern(k, "/konto/2fa/start", { epost });
  if ((del === "/2fa/aktiver" || del === "/2fa/av" || del === "/2fa/nye-koder") && m === "POST") {
    const r = await intern(k, "/konto" + del, b);
    if (!r.ok) return r;
    const svar = await r.json();
    await tofaFlagg(svar);
    await oktBekreftet(env, epost, okt, "kode");
    await logg(env, del === "/2fa/aktiver" ? "kodeapp_pa" : del === "/2fa/av" ? "kodeapp_av" : "nye_reservekoder", epost);
    return json(svar);
  }
  // passkeys og sikkerhetsnøkler (WebAuthn)
  if (del === "/passkey/start" && m === "POST") return intern(k, "/konto/passkey/start", { epost, rpId: rpId(url), type: b.type });
  if (del === "/passkey/registrer" && m === "POST") {
    const r = await intern(k, "/konto/passkey/registrer", { ...b, rpId: rpId(url), opphav: opphav(url) });
    if (!r.ok) return r;
    const svar = await r.json(); await tofaFlagg(svar);
    await logg(env, "passkey_ny", epost, { tekst: String(b.navn || "") });
    return json(svar);
  }
  if (del.startsWith("/passkey/") && m === "DELETE") {
    const r = await intern(k, "/konto/passkey/slett", { id: decodeURIComponent(del.slice(9)) });
    if (!r.ok) return r;
    const svar = await r.json(); await tofaFlagg(svar);
    await logg(env, "passkey_fjernet", epost);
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
    return json({ ok: true });
  }
  if (del === "/logg-ut-overalt" && m === "POST") {
    const l = await (await intern(k, "/okt/liste", {})).json();
    await intern(k, "/okt/slett-alle", {});
    for (const x of l) OKT_CACHE.delete(epost + "|" + x.sid);
    await logg(env, "logg_ut_overalt", epost, { tekst: l.length + " enheter" });
    return json({ ok: true, antall: l.length });
  }
  if (del === "/" && m === "DELETE") {
    const { steder } = await (await intern(k, "/liste")).json();
    for (const s of steder) {
      const o = await intern(stedStub(env, s.id), "/admin", {});
      if (o.ok && (await o.json()).eier === epost) return feil(409, "du eier fortsatt «" + s.navn + "» – overfør eierskapet eller slett hjemmet først");
    }
    for (const s of steder) {
      const r = await intern(stedStub(env, s.id), "/admin-endre", { fjern: epost });
      if (r.ok) await synkMedlemmer(env, s.id, await r.json());
    }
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
/** Sjekk clientDataJSON: type, utfordring og opphav. */
function sjekkKlient(cdj, type, utfordring, opphavet) {
  const c = JSON.parse(new TextDecoder().decode(cdj));
  if (c.type !== type) throw new Error("feil type");
  if (c.challenge !== utfordring) throw new Error("feil utfordring");
  if (c.origin !== opphavet) throw new Error("feil opphav: " + c.origin);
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
const somSperret = (p, m) => /^\/api\/hjem\/konto\/(2fa|passkey|godkjenn)\b/.test(p) || p === "/api/hjem/konto/logg-ut-overalt"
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
  if (m === "GET" && (deler.length === 0 || deler[0] === "oversikt" || deler[0] === "steder")) await finnHjem(env, epost, url.searchParams.has("synk"));
  if (deler.length === 0 || deler[0] === "oversikt") {
    const o = await (await intern(reg, "/oversikt", {})).json();
    return json({ ...o, meg: epost, eier: rolle.eier, rolle: rolle.nivaa, tjenesteeiere: eierListe(env), access: !!(env.ACCESS_TEAM_DOMAIN && env.ACCESS_AUD), vedlikehold: await (await intern(reg, "/vedlikehold", {})).json() });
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
    return intern(reg, "/logg", { epost: n("epost"), type: n("type"), sted: n("sted"), enhet: n("enhet"), land: n("land"), by: q.has("by") ? q.get("by") : undefined, q: n("q"), for: n("for"), limit: Number(q.get("limit")) || 150, siden: Number(q.get("siden")) || undefined });
  }
  if (deler[0] === "statistikk" && m === "GET") return intern(reg, "/statistikk", {});
  // --- Innlogginger i verden: per land og by, med koordinater (omtrentlige, fra Cloudflare)
  if (deler[0] === "innlogginger" && m === "GET") {
    const periode = url.searchParams.get("periode") || "7d";
    if (!PERIODER[periode]) return feil(400, "periode må være 24t, 7d eller 30d");
    const r = await (await intern(reg, "/innlogginger", { sek: PERIODER[periode] })).json();
    return json({ periode, ...r });
  }
  // --- Tjenester og servere: alle selvhostede tjenester som er koblet til Skjold Cloud (aldri hemmeligheter)
  if (deler[0] === "servere" && deler.length === 1 && m === "GET") {
    const { servere } = await (await intern(reg, "/cloud/servere-alle", {})).json();
    const naa = Math.floor(Date.now() / 1000);
    return json(servere.map((x) => ({ id: x.id, navn: x.name, kind: x.kind, type: SERVERTYPER[x.kind]?.navn || TJENESTENAVN[x.kind] || x.kind, versjon: x.version || "",
      eier: x.eier, medlemmer: (x.medlemmer || []).length, laget: x.laget || null, sist: x.sist || x.laget || null,
      status: !x.sist && !x.laget ? "ukjent" : naa - (x.sist || x.laget) <= SERVER_STILLE ? "oppe" : "stille",
      adresse: x.remote && x.remote.enabled ? x.remote.hostname : x.urls?.remote ? vertAv(x.urls.remote) : "",
      fjerntilgang: !!(x.remote && x.remote.enabled), helse: x.helse || null, oppdatering: x.oppdatering || null }))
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
    return json({ ...reg1, tjenesteeier: eierListe(env).includes(mål), profil: info, okter, steder, sync: sync.deler || [], hendelser: hendelser.hendelser });
  }
  if (deler[0] === "kontoer" && deler.length === 2 && m === "POST") {
    const mål = decodeURIComponent(deler[1]).toLowerCase(), b = await lesJson(req);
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
    if (("admin" in b || "support" in b) && !rolle.eier) return feil(403, "bare tjenesteeieren kan gi eller ta Valhalla-tilgang");
    if (("admin" in b || "support" in b) && eierListe(env).includes(mål)) return feil(400, "tjenesteeieren har alltid full tilgang");
    if (eierListe(env).includes(mål) && b.sperret) return feil(400, "tjenesteeieren kan ikke sperres");
    if (b.tofaAv) {   // brukeren har mistet telefonen og reservekodene: slå av totrinnsbekreftelsen
      await intern(kontoStub(env, mål), "/konto/2fa/tilbakestill", {});
      await intern(reg, "/bruker-sett", { epost: mål, tofa: false });
      ROLLE_CACHE.delete(mål);
      await logg(env, "admin_totrinn_tilbakestilt", mål, { av: epost });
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

async function api(req, env, epost, url) {
  const deler = url.pathname.split("/").filter(Boolean).slice(2); // etter api/hjem
  const konto = kontoStub(env, epost);
  if (deler[0] === "sync" && deler.length === 1) {
    if (req.method === "GET") return intern(konto, "/sync/oversikt", {});
    if (req.method === "DELETE") return intern(konto, "/sync/slett", {});
    return feil(405, "metode ikke støttet");
  }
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
      return json(await r.json(), 201);
    }
    return feil(405, "metode ikke støttet");
  }

  const stedId = deler[1];
  if (!/^st_[a-z2-7]+$/.test(stedId)) return feil(404, "ukjent sted");
  const rest = "/" + deler.slice(2).join("/");
  const h = new Headers(req.headers);
  h.set("x-skjold-bruker", epost);
  const r = await stedStub(env, stedId).fetch(
    new Request("https://do/u" + (rest === "/" ? "" : rest) + url.search, {
      method: req.method,
      headers: h,
      body: req.method === "GET" || req.method === "HEAD" ? undefined : req.body,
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
  if (r.ok && req.method !== "GET" && (deler[2] !== "enheter" || (req.method === "DELETE" && deler.length === 4))) {
    const type = deler.length === 2 ? (req.method === "DELETE" ? "hjem_slettet" : "hjem_endret") : deler[2] === "medlemmer" ? "deling" : deler[2] === "eier" ? "eier_overfort"
      : deler[2] === "kobling" ? "koblingskode" : deler[2] === "enheter" ? "enhet_fjernet" : "hjem_endret";
    await logg(env, type, epost, { sted: stedId, ...(deler[2] === "enheter" ? { enhet: decodeURIComponent(deler[3] || "") } : {}), tekst: req.method + " " + (rest === "/" ? "" : rest) });
  }
  return r;
}

// ---------- Konto: brukerens steder ----------
export class Konto extends DurableObject {
  async fetch(req) {
    const sti = new URL(req.url).pathname;
    const b = await lesJson(req);
    if (sti.startsWith("/i/sync/")) return this.sync(sti.slice(7), b);
    if (sti.startsWith("/i/konto/")) return this.konto(sti.slice(8), b);
    if (sti.startsWith("/i/okt/")) return this.okt(sti.slice(6), b);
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
  const nokkelListe = () => nokler.map((n) => ({ id: n.id, navn: n.navn, type: n.type, opprettet: n.opprettet, sist: n.sist || null }));
  if (sti === "/info") {
    if (!(await st.get("profil"))) await st.put("profil", profil);
    return json({ navn: profil.navn, bilde: profil.bilde || "", opprettet: profil.opprettet,
      tofa: { aktiv: tofaAktiv(), kodeapp: !!t.aktiv, reservekoderIgjen: (t.backup || []).length, passkeys: nokkelListe() } });
  }
  if (sti === "/tjenester") return json({ tjenester: (await st.get("tjenester")) || [] });
  if (sti === "/tjenester-sett") { await st.put("tjenester", b.tjenester || []); return json({ tjenester: b.tjenester || [] }); }
  if (sti === "/profil") {
    if (b.navn !== undefined) profil.navn = String(b.navn).trim().slice(0, 60);
    if (b.bilde !== undefined) profil.bilde = String(b.bilde || "");
    await st.put("profil", profil);
    return json({ navn: profil.navn, bilde: profil.bilde || "" });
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
  if (sti === "/2fa/tilbakestill") {   // Valhalla: mistet telefon, nøkler og reservekoder
    t.aktiv = false; delete t.hemmelighet; t.backup = []; await lagreT(); await st.delete("passkeys");
    return json({ aktiv: false, tofaAktiv: false });
  }
  // --- passkeys / sikkerhetsnøkler (WebAuthn)
  if (sti === "/passkey/start") {
    const utf = b64url(crypto.getRandomValues(new Uint8Array(32)));
    await st.put("webauthn", { utf, t: naa, type: b.type === "nokkel" ? "nokkel" : "passkey" });
    const brukerId = b64url((await sha256(new TextEncoder().encode(String(b.epost)))).slice(0, 16));
    return json({ challenge: utf, rp: { name: "Skjold", id: b.rpId }, user: { id: brukerId, name: b.epost, displayName: profil.navn || b.epost },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }], timeout: 60000, attestation: "none",
      excludeCredentials: nokler.map((n) => ({ type: "public-key", id: n.id })),
      authenticatorSelection: b.type === "nokkel" ? { authenticatorAttachment: "cross-platform", residentKey: "discouraged", userVerification: "discouraged" }
        : { residentKey: "preferred", userVerification: "preferred" } });
  }
  if (sti === "/passkey/registrer") {
    const w = await st.get("webauthn");
    if (!w || naa - w.t > 300) return feil(400, "utfordringen er utløpt – prøv igjen");
    await st.delete("webauthn");
    try {
      const cdj = fraB64url(b.clientDataJSON);
      sjekkKlient(cdj, "webauthn.create", w.utf, b.opphav);
      const att = cbor(fraB64url(b.attestationObject)).v;
      const ad = lesAuthData(att.get("authData"));
      if (!likeBytes(ad.rpIdHash, await sha256(new TextEncoder().encode(b.rpId)))) throw new Error("feil rpId");
      if (!ad.up || !ad.credId) throw new Error("mangler brukerbekreftelse");
      const n = coseTilJwk(ad.cose);
      if (nokler.length >= 10) throw new Error("høyst 10 nøkler");
      nokler.push({ id: b64url(ad.credId), ...n, teller: ad.teller, navn: String(b.navn || (w.type === "nokkel" ? "Sikkerhetsnøkkel" : "Passkey")).slice(0, 40), type: w.type, opprettet: naa });
      await st.put("passkeys", nokler);
      return json({ ok: true, tofaAktiv: true, passkeys: nokkelListe() });
    } catch (e) { return feil(400, "kunne ikke registrere nøkkelen: " + e.message); }
  }
  if (sti === "/passkey/login-start") {
    if (!nokler.length) return feil(400, "ingen passkey eller sikkerhetsnøkkel er registrert");
    const utf = b64url(crypto.getRandomValues(new Uint8Array(32)));
    await st.put("webauthn-inn", { utf, t: naa });
    return json({ challenge: utf, rpId: b.rpId, timeout: 60000, userVerification: "preferred", allowCredentials: nokler.map((n) => ({ type: "public-key", id: n.id })) });
  }
  if (sti === "/passkey/login") {
    const w = await st.get("webauthn-inn");
    if (!w || naa - w.t > 300) return feil(400, "utfordringen er utløpt – prøv igjen");
    await st.delete("webauthn-inn");
    const n = nokler.find((x) => x.id === b.id);
    if (!n) return feil(401, "ukjent nøkkel");
    try {
      const cdj = fraB64url(b.clientDataJSON), adB = fraB64url(b.authenticatorData), sig = fraB64url(b.signature);
      sjekkKlient(cdj, "webauthn.get", w.utf, b.opphav);
      const ad = lesAuthData(adB);
      if (!likeBytes(ad.rpIdHash, await sha256(new TextEncoder().encode(b.rpId)))) throw new Error("feil rpId");
      if (!ad.up) throw new Error("mangler brukerbekreftelse");
      const data = new Uint8Array([...adB, ...(await sha256(cdj))]);
      const ok = n.alg === -7
        ? await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, await crypto.subtle.importKey("jwk", n.jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]), derTilRaa(sig), data)
        : await crypto.subtle.verify({ name: "RSASSA-PKCS1-v1_5" }, await crypto.subtle.importKey("jwk", n.jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]), sig, data);
      if (!ok) throw new Error("ugyldig signatur");
      if (ad.teller && n.teller && ad.teller <= n.teller) throw new Error("telleren gikk ikke opp – mulig kopiert nøkkel");
      n.teller = ad.teller; n.sist = naa;
      await st.put("passkeys", nokler);
      return json({ ok: true });
    } catch (e) { return feil(401, "nøkkelen ble ikke godtatt: " + e.message); }
  }
  if (sti === "/passkey/slett") {
    const før = nokler.length;
    const rest = nokler.filter((x) => x.id !== b.id);
    if (rest.length === før) return feil(404, "ukjent nøkkel");
    await st.put("passkeys", rest);
    return json({ ok: true, tofaAktiv: !!t.aktiv || rest.length > 0, passkeys: rest.map((n) => ({ id: n.id, navn: n.navn, type: n.type, opprettet: n.opprettet, sist: n.sist || null })) });
  }
  // --- godkjenn innlogging fra en annen enhet («Er det deg?» med tre tall)
  const foresp = (await st.get("foresp")) || {};
  for (const [rid, f] of Object.entries(foresp)) if (naa - f.t > 180) delete foresp[rid];
  if (sti === "/godkjenn/start") {
    const rid = tilfeldig(12, "abcdefghijklmnopqrstuvwxyz0123456789");
    const tall = 10 + Math.floor(Math.random() * 90);
    const valg = new Set([tall]); while (valg.size < 3) valg.add(10 + Math.floor(Math.random() * 90));
    for (const [r, f] of Object.entries(foresp)) if (f.sid === b.sid) delete foresp[r];
    foresp[rid] = { sid: b.sid, navn: String(b.navn || "").slice(0, 60), sted: String(b.sted || "").slice(0, 60), t: naa, tall, valg: [...valg].sort(() => Math.random() - 0.5), status: "venter" };
    await st.put("foresp", foresp);
    return json({ rid, tall, utloper: naa + 180 });
  }
  if (sti === "/godkjenn/status") {
    const f = foresp[b.rid];
    if (!f || f.sid !== b.sid) return json({ status: "utlopt" });
    return json({ status: f.status });
  }
  if (sti === "/godkjenn/ventende") return json(Object.entries(foresp).filter(([, f]) => f.status === "venter" && f.sid !== b.sid).map(([rid, f]) => ({ rid, navn: f.navn, sted: f.sted, t: f.t, valg: f.valg })));
  if (sti === "/godkjenn/svar") {
    const f = foresp[b.rid];
    if (!f || f.status !== "venter") return feil(404, "forespørselen er utløpt");
    if (f.sid === b.av) return feil(400, "en enhet kan ikke godkjenne seg selv");
    if (b.svar === "avvis") f.status = "avvist";
    else if (Number(b.svar) === f.tall) {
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
    const sid = tilfeldig(16, "abcdefghijklmnopqrstuvwxyz0123456789");
    okter[sid] = { navn: String(b.navn || "").slice(0, 60), sted: String(b.sted || "").slice(0, 60), opprettet: naa, sist: naa, bekreftet: !!b.bekreftet, metode: b.bekreftet ? "" : null };
    // aldri gjenbrukte økter (f.eks. klienter uten cookies) forsvinner først, så de eldste
    const ids = Object.keys(okter).sort((x, y) => ((okter[y].sist > okter[y].opprettet) - (okter[x].sist > okter[x].opprettet)) || okter[x].sist - okter[y].sist);
    while (ids.length > 30) delete okter[ids.shift()];   // høyst 30 økter: de eldste forsvinner
    await lagre();
    return json({ sid });
  }
  if (sti === "/sjekk") {
    const o = okter[b.sid];
    if (!o) return json({ finnes: false });
    if (naa - o.sist > 300) { o.sist = naa; await lagre(); }
    return json({ finnes: true, bekreftet: !!o.bekreftet });
  }
  if (sti === "/bekreft") { if (okter[b.sid]) { okter[b.sid].bekreftet = true; okter[b.sid].metode = String(b.metode || ""); await lagre(); } return json({ ok: true }); }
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
  async sikreAlarm() {
    if ((await this.ctx.storage.getAlarm()) == null) await this.ctx.storage.setAlarm(Date.now() + ALARM_MS);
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

    if (deler.length === 0) {
      if (m === "GET") return json(this.oversikt(epost));
      if (m === "PATCH") return this.endre(await lesJson(req), epost);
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
      await this.lagre();
      return json(this.oversikt(b.eier));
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
      const n = String(b.navn || "").trim().slice(0, 60);
      if (!n) return feil(400, "navn mangler");
      this.data.navn = n; await this.lagre();
      return json({ id: this.data.id, navn: n, eier: this.data.eier, medlemmer: this.data.medlemmer });
    }
    if (sti === "/admin-fjern-enhet") { if (!this.data) return feil(404, "ukjent sted"); return this.fjernEnhet(String(b.id || "")); }
    if (sti === "/admin-slett") { if (!this.data) return feil(404, "ukjent sted"); return this.slett(); }
    if (sti === "/admin-endre") { if (!this.data) return feil(404, "ukjent sted"); return this.medlemEndring(b, null); }
    if (sti === "/kobl") return this.kobl(b);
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
    };
  }

  medlemsliste() {
    const d = this.data;
    return { eier: d.eier, medlemmer: d.medlemmer.map((e) => ({ epost: e, rolle: e === d.eier ? "eier" : "medlem" })) };
  }

  /** leggTil / fjern / eier (overfør til et medlem; legges til hvis det ikke er medlem). epost = den som gjør det (null = Valhalla). */
  async medlemEndring(b, epost) {
    const d = this.data, lagtTil = [], fjernet = [];
    const add = (e) => { if (e && !d.medlemmer.includes(e)) { d.medlemmer.push(e); lagtTil.push(e); } };
    if (b.leggTil) add(String(b.leggTil).toLowerCase());
    if (b.fjern) {
      const f = String(b.fjern).toLowerCase();
      if (f === d.eier) return feil(400, "eieren kan ikke fjernes");
      if (d.medlemmer.includes(f)) { d.medlemmer = d.medlemmer.filter((x) => x !== f); fjernet.push(f); }
    }
    if (b.eier) {
      const ny = String(b.eier).toLowerCase();
      if (!/^[^@\s]{1,64}@[^@\s]{1,190}\.[a-z]{2,}$/i.test(ny)) return feil(400, "ugyldig e-postadresse");
      add(ny);
      d.eier = ny;
    }
    await this.lagre();
    return json({ id: d.id, navn: d.navn, eier: d.eier, medlemmer: d.medlemmer, lagtTil, fjernet, liste: this.medlemsliste().medlemmer,
      rolle: epost ? (d.eier === epost ? "eier" : d.medlemmer.includes(epost) ? "medlem" : "ingen") : "valhalla" });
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

  async fjernEnhet(id) {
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
        ws.close(4001, "fjernet fra stedet");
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
      } else this.send(ws, PING);
    }
    // SSE: hold-i-live-kommentar; avdekker klienter som har gått
    for (const [rid, s] of this.strommer) {
      // ingen skriving har gått gjennom siden forrige alarm ⇒ klienten leser ikke lenger
      if (s.ventende > 0 && naa - s.sistLest > ALARM_MS) this.lukkStrom(rid, true);
      else this.skrivStrom(rid, ": ka\n\n");
    }
    if (!endret) await this.valg(null, null);
    await this.inviterFraAktiv();
    if (this.sokler().length || this.strommer.size) await this.ctx.storage.setAlarm(Date.now() + ALARM_MS);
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
      if (!/^(content-length|transfer-encoding|connection|set-cookie|access-control-.*)$/i.test(k)) ut.set(k, String(v));
    }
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
      headers: { "content-type": "text/event-stream", "cache-control": "no-cache", "x-accel-buffering": "no", "x-skjold-via": r.via },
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
export class Register extends DurableObject {
  async fetch(req) {
    const sti = new URL(req.url).pathname.slice(2);
    const b = await lesJson(req);
    const st = this.ctx.storage, naa = Math.floor(Date.now() / 1000);
    if (sti.startsWith("/oidc/")) { const r = await oidcRegister(st, sti, b); if (r) return r; }
    if (sti.startsWith("/cloud/")) { const r = await cloudRegister(st, sti, b); if (r) return r; }
    if (sti === "/bruker") {
      const e = String(b.epost || "").toLowerCase();
      const k = (await st.get("k:" + e)) || { forst: naa, sist: 0, sperret: false, admin: false };
      if (naa - (k.sist || 0) > 300) { k.sist = naa; await st.put("k:" + e, k); }   // «sist sett», høyst hvert 5. minutt
      return json(k);
    }
    if (sti === "/hemmelighet") {
      let h = await st.get("hemmelighet");
      if (!h) { h = [...crypto.getRandomValues(new Uint8Array(32))].map((x) => x.toString(16).padStart(2, "0")).join(""); await st.put("hemmelighet", h); }
      return json({ h });
    }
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
    if (sti === "/statistikk") {   // siste døgn fra loggen: per type, per time og unike kontoer
      const fra = naa - 86400, perType = {}, perTime = Array(24).fill(0), kontoer = new Set(), innlogginger = new Set();
      let end, n = 0;
      ute: while (n < 50000) {
        const side = await st.list({ prefix: "l:", reverse: true, limit: 1000, ...(end ? { end } : {}) });
        for (const [k, h] of side) {
          end = k; n++;
          if (h.t < fra) break ute;
          perType[h.type] = (perType[h.type] || 0) + 1;
          perTime[Math.min(23, Math.floor((naa - h.t) / 3600))]++;
          if (h.epost) kontoer.add(h.epost);
          if (h.type === "innlogging" && h.epost) innlogginger.add(h.epost);
        }
        if (side.size < 1000) break;
      }
      return json({ perType, perTime: perTime.reverse(), aktiveKontoer24t: kontoer.size, innloggede24t: innlogginger.size, hendelser24t: perTime.reduce((a, x) => a + x, 0), totalt: (await st.get("logg-seq")) || 0 });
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
const utsteder = (env, url) => String(env.OIDC_ISSUER || url.origin).replace(/\/+$/, "");
const tekstB64url = (o) => b64url(new TextEncoder().encode(JSON.stringify(o)));
const html = (body, status = 200, headers = {}) => new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY", ...headers } });
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

let OIDC_N = null;   // { kid, priv: CryptoKey, pub: JWK } – lages én gang og lagres i registeret
async function oidcNoekkel(env) {
  if (OIDC_N) return OIDC_N;
  const r = await (await intern(registerStub(env), "/oidc/noekkel", {})).json();
  const priv = await crypto.subtle.importKey("jwk", r.priv, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  OIDC_N = { kid: r.kid, priv, pub: r.pub };
  return OIDC_N;
}
async function jwtLag(env, claims) {
  const k = await oidcNoekkel(env);
  const data = tekstB64url({ alg: "ES256", typ: "JWT", kid: k.kid }) + "." + tekstB64url(claims);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k.priv, new TextEncoder().encode(data));
  return data + "." + b64url(new Uint8Array(sig));
}
async function jwtSjekk(env, tok, iss) {
  const d = String(tok || "").split(".");
  if (d.length !== 3) return null;
  let h, c;
  try { h = JSON.parse(new TextDecoder().decode(fraB64url(d[0]))); c = JSON.parse(new TextDecoder().decode(fraB64url(d[1]))); } catch { return null; }
  const k = await oidcNoekkel(env);
  if (h.alg !== "ES256" || h.kid !== k.kid) return null;
  const pub = await crypto.subtle.importKey("jwk", k.pub, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, fraB64url(d[2]), new TextEncoder().encode(d[0] + "." + d[1]));
  if (!ok || c.iss !== iss || typeof c.exp !== "number" || c.exp < Date.now() / 1000) return null;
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
  if (x.protocol !== "http:") return false;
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
button.g{background:#f0c46a;border:none;color:#0b0b0c}.r{display:flex;gap:10px}.r>*{flex:1}small{color:#8b8b86}</style>
<div class="k"><span class="l"><i style="height:14px"></i><i style="height:20px"></i><i style="height:26px"></i><i style="height:20px"></i><i style="height:14px"></i></span>${innhold}</div></html>`;
const feilside = (tekst, status = 400) => html(side("Logg inn med Skjold", `<span class="m">LOGG INN MED SKJOLD</span><h1>Det gikk ikke</h1><p>${esc(tekst)}</p>`), status);

async function oidc(req, env, url) {
  const p = url.pathname, iss = utsteder(env, url), reg = registerStub(env);
  const cors = { "access-control-allow-origin": "*", "cache-control": "public, max-age=300" };
  if (p === "/.well-known/openid-configuration") {
    return json({
      issuer: iss, authorization_endpoint: iss + "/oauth/authorize", token_endpoint: iss + "/oauth/token",
      userinfo_endpoint: iss + "/oauth/userinfo", jwks_uri: iss + "/.well-known/jwks.json",
      response_types_supported: ["code"], response_modes_supported: ["query"], grant_types_supported: ["authorization_code"],
      subject_types_supported: ["public"], id_token_signing_alg_values_supported: ["ES256"],
      scopes_supported: ["openid", "profile", "email"], code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post"],
      claims_supported: ["sub", "iss", "aud", "exp", "iat", "auth_time", "nonce", "email", "email_verified", "name", "picture"],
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
  if (p === "/oauth/token") return oidcToken(req, env, iss);
  if (p === "/oauth/userinfo") {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization", "access-control-allow-methods": "GET, POST" } });
    const m = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") || "");
    const c = m ? await jwtSjekk(env, m[1].trim(), iss) : null;
    if (!c || c.typ !== "at") return new Response(JSON.stringify({ error: "invalid_token" }), { status: 401, headers: { "content-type": "application/json", "www-authenticate": 'Bearer error="invalid_token"' } });
    const { epost } = await (await intern(reg, "/oidc/sub-hent", { sub: c.sub })).json();
    if (!epost || (await kontoRolle(env, epost)).sperret) return oidcFeil("invalid_token", "kontoen finnes ikke eller er sperret", 401);
    return json(await oidcClaims(env, epost, c.sub, iss, String(c.scope || "").split(" ")), 200, { "cache-control": "no-store", "access-control-allow-origin": "*" });
  }
  if (p === "/oauth/authorize") return oidcAuthorize(req, env, url, iss);
  return feil(404, "finnes ikke");
}

async function oidcClaims(env, epost, sub, iss, scopes) {
  const c = { sub };
  if (scopes.includes("email")) { c.email = epost; c.email_verified = true; }
  if (scopes.includes("profile")) {
    const info = await (await intern(kontoStub(env, epost), "/konto/info", { epost })).json();
    c.name = info.navn || epost.split("@")[0];
    if (info.bilde) c.picture = iss + "/oauth/bilde/" + encodeURIComponent(sub) + "?v=" + (await sha256hex(info.bilde)).slice(0, 12);
  }
  return c;
}

async function oidcAuthorize(req, env, url, iss) {
  const reg = registerStub(env);
  const q = req.method === "POST" ? new URLSearchParams(await req.text()) : url.searchParams;
  const epost = await bruker(req, env);
  if (!epost) return feilside("Logg inn på Skjold-hjem først, og prøv igjen.", 401);
  const rolle = await kontoRolle(env, epost);
  if (rolle.sperret) return feilside("Skjold-kontoen er sperret. Kontakt Skjold Lab.", 403);
  const klientId = q.get("client_id") || "", redirect = q.get("redirect_uri") || "";
  const k = (await (await intern(reg, "/oidc/klient-hent", { id: klientId })).json()).klient;
  if (!k) return feilside("Ukjent app (client_id). Appen må registreres under Tilkoblede apper på Skjold-kontoen.");
  if (!k.redirects.includes(redirect)) return feilside("Adressen appen vil sende deg tilbake til (redirect_uri), er ikke registrert for «" + k.navn + "».");
  const state = q.get("state") || "";
  if (q.get("response_type") !== "code") return tilbake(redirect, { error: "unsupported_response_type", state });
  const scopes = String(q.get("scope") || "").split(/\s+/).filter((s) => ["openid", "profile", "email"].includes(s));
  if (!scopes.includes("openid")) return tilbake(redirect, { error: "invalid_scope", error_description: "openid mangler", state });
  const challenge = q.get("code_challenge") || "";
  if (q.get("code_challenge_method") !== "S256" || !/^[A-Za-z0-9_-]{43,128}$/.test(challenge)) return tilbake(redirect, { error: "invalid_request", error_description: "PKCE (S256) kreves", state });
  const okt = await hentOkt(req, env, epost, rolle);
  const medOkt = (r) => { if (okt.cookie) r.headers.append("set-cookie", okt.cookie); return r; };
  if (!okt.bekreftet) {
    const neste = "/oauth/authorize?" + new URLSearchParams([...q.entries()].filter(([n]) => !["svar", "csrf"].includes(n))).toString();
    return medOkt(html(side("Bekreft at det er deg", `<span class="m">LOGG INN MED SKJOLD</span><h1>Bekreft at det er deg</h1><p>Kontoen din har totrinnsbekreftelse. Bekreft innloggingen først, så fortsetter du til «${esc(k.navn)}».</p><a class="b" href="/konto/?neste=${encodeURIComponent(neste)}">Bekreft</a>`)));
  }
  const nonce = q.get("nonce") || "", csrf = await oktSign(env, "oidc|" + epost + "|" + klientId + "|" + okt.sid);
  const prompt = String(q.get("prompt") || "");
  if (prompt.split(" ").includes("none") && !(await (await intern(reg, "/oidc/samtykke", { epost, klient: klientId })).json()).ja) return tilbake(redirect, { error: "consent_required", state });
  if (req.method === "POST") {
    const opphav = req.headers.get("origin");
    if ((opphav && opphav !== url.origin) || !likTid(q.get("csrf") || "", csrf)) return feilside("Skjemaet var utløpt. Gå tilbake til appen og prøv igjen.", 403);
    if (q.get("svar") !== "ja") { await logg(env, "oidc_avvist", epost, { tekst: k.navn }); return tilbake(redirect, { error: "access_denied", state }); }
    await intern(reg, "/oidc/samtykke-sett", { epost, klient: klientId, ja: true, scopes });
  } else {
    const har = (await (await intern(reg, "/oidc/samtykke", { epost, klient: klientId })).json()).ja;
    if (!har || prompt.split(" ").includes("consent")) {
      const skjult = [...q.entries()].filter(([n]) => !["svar", "csrf"].includes(n)).map(([n, v]) => `<input type="hidden" name="${esc(n)}" value="${esc(v)}">`).join("");
      const vert = new URL(redirect).host;
      const info = await (await intern(kontoStub(env, epost), "/konto/info", { epost })).json();
      return medOkt(html(side("Logg inn med Skjold", `<span class="m">LOGG INN MED SKJOLD</span><h1>«${esc(k.navn)}» vil logge deg inn</h1>
<p>Som <b style="color:#f2f2ee">${esc(info.navn || epost)}</b> (${esc(epost)}). Appen får:</p><ul>${scopes.includes("profile") ? "<li>navnet og profilbildet ditt</li>" : ""}${scopes.includes("email") ? "<li>e-postadressen din</li>" : ""}<li>en fast id for kontoen din</li></ul>
<small>Du sendes tilbake til ${esc(vert)}. Appen får ikke tilgang til hjemmene eller enhetene dine.</small>
<form method="post" action="/oauth/authorize" class="r">${skjult}<input type="hidden" name="csrf" value="${esc(csrf)}"><button name="svar" value="nei">Avbryt</button><button class="g" name="svar" value="ja">Fortsett</button></form>`)));
    }
  }
  const kode = tilfeldig(43, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789");
  const naa = Math.floor(Date.now() / 1000);
  await intern(reg, "/oidc/kode-ny", { kode, data: { klient: klientId, epost, redirect, challenge, nonce, scopes, auth_time: naa, exp: naa + OIDC_KODE_SEK } });
  await logg(env, "oidc_innlogging", epost, { ...kilde(req), tekst: k.navn });
  return medOkt(tilbake(redirect, { code: kode, state, iss }));
}

async function oidcToken(req, env, iss) {
  if (req.method !== "POST") return oidcFeil("invalid_request", "bruk POST", 405);
  const type = req.headers.get("content-type") || "";
  const q = type.includes("json") ? new URLSearchParams(Object.entries(await lesJson(req)).map(([k, v]) => [k, String(v)])) : new URLSearchParams(await req.text());
  let id = q.get("client_id") || "", hemmelighet = q.get("client_secret") || "";
  const basic = /^Basic\s+(.+)$/i.exec(req.headers.get("authorization") || "");
  if (basic) {
    try {
      const [a, ...b] = atob(basic[1].trim()).split(":");
      id = decodeURIComponent(a.replace(/\+/g, " ")); hemmelighet = decodeURIComponent(b.join(":").replace(/\+/g, " "));
    } catch { return oidcFeil("invalid_client", "ugyldig Authorization-header", 401); }
  }
  const reg = registerStub(env);
  const k = (await (await intern(reg, "/oidc/klient-hent", { id })).json()).klient;
  if (!k || !hemmelighet || !likTid(await sha256hex(hemmelighet), k.hemmelighet)) return oidcFeil("invalid_client", "ukjent app eller feil hemmelighet", 401);
  if (q.get("grant_type") !== "authorization_code") return oidcFeil("unsupported_grant_type", "bare authorization_code");
  const d = (await (await intern(reg, "/oidc/kode-bruk", { kode: q.get("code") || "" })).json()).data;
  const naa = Math.floor(Date.now() / 1000);
  if (!d || d.klient !== id || d.exp < naa) return oidcFeil("invalid_grant", "koden er ugyldig, brukt eller utløpt");
  if ((q.get("redirect_uri") || "") !== d.redirect) return oidcFeil("invalid_grant", "redirect_uri stemmer ikke");
  const verifier = q.get("code_verifier") || "";
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) || b64url(await sha256(new TextEncoder().encode(verifier))) !== d.challenge) return oidcFeil("invalid_grant", "PKCE-sjekken feilet");
  if ((await kontoRolle(env, d.epost)).sperret) return oidcFeil("invalid_grant", "kontoen er sperret");
  const sub = await oidcSub(env, d.epost);
  await intern(reg, "/oidc/sub-sett", { sub, epost: d.epost });
  const claims = await oidcClaims(env, d.epost, sub, iss, d.scopes);
  const id_token = await jwtLag(env, { iss, aud: id, iat: naa, exp: naa + OIDC_TOKEN_SEK, auth_time: d.auth_time, ...(d.nonce ? { nonce: d.nonce } : {}), ...claims });
  const access_token = await jwtLag(env, { iss, sub, aud: iss, client_id: id, scope: d.scopes.join(" "), iat: naa, exp: naa + OIDC_TOKEN_SEK, typ: "at", jti: tilfeldig(16, "abcdefghijklmnopqrstuvwxyz0123456789") });
  return json({ access_token, id_token, token_type: "Bearer", expires_in: OIDC_TOKEN_SEK, scope: d.scopes.join(" ") }, 200, { "cache-control": "no-store", pragma: "no-cache" });
}

/** Tilkoblede apper på /konto: klientene brukeren har laget (for egne tjenester) og appene brukeren har godkjent. */
async function apperApi(req, env, epost, del, b) {
  const reg = registerStub(env), m = req.method;
  const lesKlienter = async () => (await (await intern(reg, "/oidc/klienter", { eier: epost })).json()).klienter;
  const rens = (x) => ({ id: x.id, navn: x.navn, redirects: x.redirects, opprettet: x.opprettet });
  const sjekk = (navn, redirects) => {
    if (!String(navn || "").trim()) return "appen må ha et navn";
    if (!Array.isArray(redirects) || !redirects.length || redirects.length > 10) return "oppgi 1–10 redirect-URI-er";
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
    const k = { id: "skjold_" + tilfeldig(16, "abcdefghijklmnopqrstuvwxyz0123456789"), navn: String(b.navn).trim().slice(0, 60), eier: epost,
      redirects: b.redirects.map(String), hemmelighet: await sha256hex(hemmelighet), opprettet: Math.floor(Date.now() / 1000) };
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
      const ny = { ...k, navn: String(navn).trim().slice(0, 60), redirects: redirects.map(String) };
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
  if (sti === "/oidc/klient-hent") return json({ klient: (await st.get("oc:" + String(b.id || ""))) || null });
  if (sti === "/oidc/klienter") return json({ klienter: [...(await st.list({ prefix: "oc:" })).values()].filter((k) => k.eier === b.eier).sort((a, x) => a.opprettet - x.opprettet) });
  if (sti === "/oidc/klient-lagre") { await st.put("oc:" + b.klient.id, b.klient); return json({ ok: true }); }
  if (sti === "/oidc/klient-slett") {
    await st.delete("oc:" + b.id);
    for (const [k, v] of await st.list({ prefix: "oidc-samtykke:" })) if (v.klient === b.id) await st.delete(k);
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
  if (sti === "/oidc/samtykke") return json({ ja: !!(await st.get(sk)) });
  if (sti === "/oidc/samtykke-sett") {
    if (b.ja) await st.put(sk, { epost: b.epost, klient: b.klient, scopes: b.scopes || [], t: naa }); else await st.delete(sk);
    return json({ ok: true });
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
  "skjold-bilder": { navn: "Skjold Bilder", type: "medier" }, "skjold-drive": { navn: "Skjold Drive", type: "dokumenter" },
  "skjold-kontor": { navn: "Skjold Kontor", type: "dokumenter" }, "skjold-stack": { navn: "Skjold Stack", type: "homelab" },
  "skjold-backup": { navn: "Skjold Backup", type: "backup" }, "skjold-glimt": { navn: "Skjold Glimt", type: "annet" },
  "skjold-lab": { navn: "Skjoldlab", type: "smarthjem" }, "skjold-kalender": { navn: "Skjold Kalender", type: "annet" } };
/** Navnet på flisen: en server som bare heter «Skjold» (standardnavnet i Skjold Media), får produktnavnet. */
const flisNavn = (srv) => (/^\s*skjold\s*$/i.test(srv.name || "") || !srv.name ? SERVERTYPER[srv.kind]?.navn || srv.name || srv.kind : srv.name);
const gyldigUrl = (u) => { try { const x = new URL(String(u)); return /^https?:$/.test(x.protocol) && !x.username && !x.password; } catch { return false; } };

/** Rens det serveren melder om seg selv (start og oppdatering). Gir feiltekst eller verdiene. */
function serverInfo(b) {
  const kind = String(b.kind || "").toLowerCase();
  if (!/^[a-z0-9-]{2,30}$/.test(kind)) return { feil: "kind mangler eller er ugyldig" };
  const name = String(b.name || SERVERTYPER[kind]?.navn || kind).trim().slice(0, 60);
  const version = String(b.version || "").slice(0, 30);
  const urls = b.urls || {};
  const remote = urls.remote ? String(urls.remote) : "";
  if (remote && !gyldigUrl(remote)) return { feil: "ugyldig urls.remote" };
  const local = (Array.isArray(urls.local) ? urls.local : []).map(String).slice(0, 5);
  if (local.some((u) => !gyldigUrl(u))) return { feil: "ugyldig adresse i urls.local" };
  const redirects = (Array.isArray(b.redirect_uris) ? b.redirect_uris : []).map(String).slice(0, 10);
  const ugyldig = redirects.find((r) => !gyldigRedirect(r));
  if (ugyldig) return { feil: "ugyldig redirect_uri: " + ugyldig };
  const port = b.port === undefined || b.port === null || b.port === "" ? 7979 : Number(b.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return { feil: "ugyldig port" };
  return { kind, name, version, urls: { remote, local }, redirect_uris: redirects, port, drift: driftInfo(b) };
}

/** Helse og oppdatering fra hjerteslaget (valgfritt; se lab/docs/skjold-cloud.md). Bare tall, tid og versjoner lagres. */
function driftInfo(b) {
  const ut = {};
  const h = b.helse;
  if (h && typeof h === "object") {
    const disk = (Array.isArray(h.disk) ? h.disk : []).slice(0, 4).map((d) => ({ navn: String(d?.navn || "").slice(0, 30), brukt: Number(d?.brukt) || 0, total: Number(d?.total) || 0 }))
      .filter((d) => d.total > 0 && d.brukt >= 0);
    const sist = h.backup_sist ? Date.parse(String(h.backup_sist)) : NaN;
    ut.helse = { disk, backup_sist: Number.isFinite(sist) ? Math.floor(sist / 1000) : null };
  }
  const o = b.oppdatering;
  if (o && typeof o === "object") ut.oppdatering = { siste_versjon: String(o.siste_versjon || "").slice(0, 30), kan_oppdatere: !!o.kan_oppdatere };
  return ut;
}
// navnene i Administrasjon for tjenester som ikke står i SERVERTYPER
const TJENESTENAVN = { "skjold-lab": "Skjoldlab", "skjold-kalender": "Skjold Kalender", "skjold-drive": "Skjold Drive", "skjold-bilder": "Skjold Bilder", "skjold-glimt": "Skjold Glimt" };
const SERVER_STILLE = 600;   // en server som ikke har sendt hjerteslag på 10 minutter, regnes som stille
const vertAv = (u) => { try { return new URL(u).host; } catch { return ""; } };

/** Flisen i Skjold Cloud for en koblet server (id = server_id). Legg til/oppdater, eller fjern med fjern=true. */
async function cloudFlis(env, epost, srv, fjern = false, deltAv = "") {
  const k = kontoStub(env, epost);
  const liste = (await (await intern(k, "/konto/tjenester", {})).json()).tjenester || [];
  const uten = liste.filter((t) => t.id !== srv.id);
  if (!fjern) {
    const gml = liste.find((t) => t.id === srv.id);
    const url = srv.urls.remote || srv.urls.local[0] || "";
    if (url) uten.splice(gml ? liste.indexOf(gml) : uten.length, 0, { id: srv.id, navn: flisNavn(srv), kind: srv.kind, url, type: SERVERTYPER[srv.kind]?.type || "annet",
      notat: [SERVERTYPER[srv.kind]?.navn || srv.kind, srv.version].filter(Boolean).join(" ") + (srv.urls.remote && srv.urls.local[0] ? " · hjemme: " + new URL(srv.urls.local[0]).host : ""),
      sted: gml ? gml.sted : "", server: true, ...(deltAv ? { deltAv } : {}) });
  }
  await intern(k, "/konto/tjenester-sett", { tjenester: uten.slice(0, 80) });
}

async function cloudApi(req, env, url) {
  const p = url.pathname, reg = registerStub(env), iss = utsteder(env, url);
  const svar = (data, status = 200) => json(data, status, { "cache-control": "no-store" });
  if (p === "/api/cloud/pair/start" && req.method === "POST") {
    const ip = await sha256hex("skjold-ip:" + (req.headers.get("cf-connecting-ip") || "lokal"));
    const rl = await (await intern(reg, "/cloud/tell", { nokkel: "kp|" + ip, maks: KOBLE_MAKS_PER_TIME })).json();
    if (!rl.ok) return svar({ error: "slow_down", error_description: "for mange forsøk – prøv igjen om en time" }, 429);
    const info = serverInfo(await lesJson(req));
    if (info.feil) return svar({ error: "invalid_request", error_description: info.feil }, 400);
    const device_code = tilfeldig(40, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789");
    const kode = tilfeldig(4, KODE_TEGN) + "-" + tilfeldig(4, KODE_TEGN);
    const naa = Math.floor(Date.now() / 1000);
    await intern(reg, "/cloud/kobling-ny", { device_code, kode, data: { ...info, status: "venter", exp: naa + KOBLE_SEK, laget: naa, poll: 0,
      ip: req.headers.get("cf-connecting-ip") || "", land: (req.cf && req.cf.country) || "", by: (req.cf && req.cf.city) || "" } });
    return svar({ device_code, user_code: kode, verification_uri: iss + "/koble", verification_uri_complete: iss + "/koble?kode=" + kode, expires_in: KOBLE_SEK, interval: KOBLE_INTERVALL });
  }
  if (p === "/api/cloud/pair/poll" && req.method === "POST") {
    const b = await lesJson(req);
    const r = await (await intern(reg, "/cloud/kobling-poll", { device_code: String(b.device_code || ""), intervall: KOBLE_INTERVALL })).json();
    if (r.svar) return svar(r.svar, 200);
    const status = r.error === "authorization_pending" ? 428 : r.error === "slow_down" ? 429 : 400;
    return svar({ error: r.error }, status);
  }
  const m = /^\/api\/cloud\/servers\/(srv_[a-z0-9]+)(\/remote|\/members)?$/.exec(p);
  if (m) {
    const basic = /^Basic\s+(.+)$/i.exec(req.headers.get("authorization") || "");
    let id = "", hemmelighet = "";
    try { [id, hemmelighet] = basic ? atob(basic[1].trim()).split(":") : []; } catch { /* ugyldig */ }
    const srv = (await (await intern(reg, "/cloud/server-hent", { id: m[1] })).json()).server;
    if (!srv || id !== m[1] || !hemmelighet || !likTid(await sha256hex(hemmelighet), srv.hemmelighet)) {
      return new Response(JSON.stringify({ error: "invalid_client" }), { status: 401, headers: { "content-type": "application/json", "www-authenticate": 'Basic realm="Skjold Cloud"' } });
    }
    if (m[2] === "/members") {   // brukerne som skal ha tilgang: eieren og dem eieren har delt med
      if (req.method !== "GET") return svar({ error: "method_not_allowed" }, 405);
      return svar(await medlemsliste(env, srv, iss));
    }
    if (m[2]) {   // fjerntilgang: på/av/bytt navn (bare når eieren er administrator)
      if (req.method !== "PUT") return svar({ error: "method_not_allowed" }, 405);
      const b = await lesJson(req);
      if (b.enabled) {
        if (!tunnelPa(env)) return svar({ error: "unavailable", error_description: "fjerntilgang er ikke satt opp i Skjold Cloud" }, 503);
        if (!(await kontoRolle(env, srv.eier)).valhalla) return svar({ error: "forbidden", error_description: "fjerntilgang er bare for administratorer" }, 403);
        const navn = String(b.name || srv.remote?.navn || navnForslag(srv.name)).toLowerCase();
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
      const info = serverInfo({ kind: srv.kind, ...(await lesJson(req)) });
      if (info.feil) return svar({ error: "invalid_request", error_description: info.feil }, 400);
      // med fjerntilgang er tunneladressen den eksterne, og den må stå blant redirect-URI-ene
      const urls = srv.remote && srv.remote.enabled ? { ...info.urls, remote: srv.remote.url } : info.urls;
      if (srv.remote && srv.remote.enabled && info.redirect_uris.length && !info.redirect_uris.includes(callback(srv.remote.url))) info.redirect_uris.unshift(callback(srv.remote.url));
      const ny = { ...srv, name: info.name, version: info.version, urls, port: info.port, sist: Math.floor(Date.now() / 1000), ...info.drift };
      await intern(reg, "/cloud/server-lagre", { server: ny });
      const k = (await (await intern(reg, "/oidc/klient-hent", { id: srv.client_id })).json()).klient;
      if (k && info.redirect_uris.length) await intern(reg, "/oidc/klient-lagre", { klient: { ...k, navn: info.name, redirects: info.redirect_uris } });
      await alleFliser(env, ny);
      return svar({ ok: true, server_id: srv.id });
    }
    if (req.method === "DELETE") {
      await fjerntilgangAv(env, reg, srv);
      await intern(reg, "/cloud/server-slett", { id: srv.id });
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
async function kobleSide(req, env, url) {
  const reg = registerStub(env), iss = utsteder(env, url);
  const q = req.method === "POST" ? new URLSearchParams(await req.text()) : url.searchParams;
  const epost = await bruker(req, env);
  if (!epost) return feilside("Logg inn på Skjold-hjem først, og prøv igjen.", 401);
  const rolle = await kontoRolle(env, epost);
  if (rolle.sperret) return feilside("Skjold-kontoen er sperret. Kontakt Skjold Lab.", 403);
  const okt = await hentOkt(req, env, epost, rolle);
  const medOkt = (r) => { if (okt.cookie) r.headers.append("set-cookie", okt.cookie); return r; };
  const kode = String(q.get("kode") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^(.{4})(.{4})$/, "$1-$2");
  if (!okt.bekreftet) {
    const neste = "/koble" + (kode ? "?kode=" + encodeURIComponent(kode) : "");
    return medOkt(html(side("Bekreft at det er deg", `<span class="m">SKJOLD CLOUD</span><h1>Bekreft at det er deg</h1><p>Kontoen din har totrinnsbekreftelse. Bekreft først, så kobler du til serveren.</p><a class="b" href="/konto/?neste=${encodeURIComponent(neste)}">Bekreft</a>`)));
  }
  const skjemaKode = (melding = "") => medOkt(html(side("Koble til Skjold Cloud", `<span class="m">SKJOLD CLOUD</span><h1>Koble til en server</h1>
<p>Skriv inn koden som vises på serveren (for eksempel i Skjold Media under Innstillinger).</p>${melding ? `<p style="color:#e8564a">${esc(melding)}</p>` : ""}
<form method="get" action="/koble" class="r" style="flex-direction:column"><input name="kode" autocomplete="off" autocapitalize="characters" placeholder="XXXX-XXXX" maxlength="9" style="height:52px;border-radius:14px;border:1px solid #2e2e30;background:#101011;color:#f2f2ee;font:600 22px 'IBM Plex Mono',monospace;letter-spacing:.16em;text-align:center"><button class="g">Fortsett</button></form>`)));
  if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(kode)) return skjemaKode(q.get("kode") ? "Koden har åtte tegn, for eksempel ABCD-EFGH." : "");
  const k = (await (await intern(reg, "/cloud/kobling-kode", { kode })).json());
  const naa = Math.floor(Date.now() / 1000);
  if (!k.data || k.data.exp < naa) return skjemaKode("Koden er ukjent eller utløpt. Be serveren om en ny kode.");
  if (k.data.status !== "venter") return skjemaKode("Denne koden er allerede brukt.");
  const d = k.data, csrf = await oktSign(env, "koble|" + epost + "|" + kode + "|" + okt.sid);
  const kanTunnel = tunnelPa(env) && rolle.valhalla && d.kind === "skjold-media";
  if (req.method === "POST") {
    const opphav = req.headers.get("origin");
    if ((opphav && opphav !== url.origin) || !likTid(q.get("csrf") || "", csrf)) return feilside("Skjemaet var utløpt. Prøv igjen.", 403);
    if (q.get("svar") !== "ja") {
      await intern(reg, "/cloud/kobling-sett", { device_code: k.device_code, data: { ...d, status: "avvist" } });
      await logg(env, "cloud_kobling_avvist", epost, { tekst: d.name });
      return medOkt(html(side("Avvist", `<span class="m">SKJOLD CLOUD</span><h1>Avvist</h1><p>«${esc(d.name)}» ble ikke koblet til kontoen din.</p><a class="b" href="/cloud">Til Skjold Cloud</a>`)));
    }
    // Godkjent: serverens nøkkel, innloggingsappen og flisen i Skjold Cloud
    const server_secret = "sks_" + tilfeldig(40, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789");
    const srv = { id: "srv_" + tilfeldig(16, "abcdefghijklmnopqrstuvwxyz0123456789"), eier: epost, kind: d.kind, name: d.name, version: d.version, urls: d.urls,
      hemmelighet: await sha256hex(server_secret), laget: naa, sist: naa, client_id: "", port: d.port || 7979, remote: { enabled: false } };
    let oidcSvar = null;
    if (d.redirect_uris.length) {
      const client_secret = "skh_" + tilfeldig(40, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789");
      const klient = { id: "skjold_" + tilfeldig(16, "abcdefghijklmnopqrstuvwxyz0123456789"), navn: d.name, eier: epost, redirects: d.redirect_uris,
        hemmelighet: await sha256hex(client_secret), opprettet: naa, server: srv.id };
      await intern(reg, "/oidc/klient-lagre", { klient });
      await intern(reg, "/oidc/samtykke-sett", { epost, klient: klient.id, ja: true, scopes: ["openid", "profile", "email"] });
      srv.client_id = klient.id;
      oidcSvar = { issuer: iss, client_id: klient.id, client_secret };
    }
    // Fjerntilgang (administratorer): tunnel og media-<navn>.<sone>. Feiler den, kobles serveren likevel – uten tunnel.
    let tunnelToken = null;
    if (kanTunnel && q.get("fjern") === "1") {
      try { tunnelToken = await fjerntilgangPa(env, reg, srv, String(q.get("navn") || navnForslag(d.name)).toLowerCase().trim()); }
      catch (e) { srv.remote = { enabled: false, feil: String(e.message || e) }; }
    }
    await intern(reg, "/cloud/server-lagre", { server: srv });
    await cloudFlis(env, epost, srv);
    const sub = await oidcSub(env, epost);
    await intern(reg, "/oidc/sub-sett", { sub, epost });
    const konto = await oidcClaims(env, epost, sub, iss, ["profile", "email"]);
    await intern(reg, "/cloud/kobling-sett", { device_code: k.device_code, data: { ...d, status: "godkjent",
      svar: { server_id: srv.id, server_secret, oidc: oidcSvar, account: { sub, email: konto.email, name: konto.name, picture: konto.picture || null }, remote: remoteSvar(srv.remote, tunnelToken) } } });
    await logg(env, "cloud_server_koblet", epost, { ...kilde(req), tekst: d.name });
    const tunnelTekst = srv.remote.enabled ? ` Den blir nådd på <b style="color:#f2f2ee">${esc(srv.remote.hostname)}</b> om et minutt.` : srv.remote.feil ? ` Fjerntilgang ble ikke slått på: ${esc(srv.remote.feil)}` : "";
    return medOkt(html(side("Koblet til", `<span class="m">SKJOLD CLOUD</span><h1>«${esc(d.name)}» er koblet til</h1><p>Serveren fyller inn resten selv om noen sekunder.${oidcSvar ? " Du kan logge inn på den med Skjold-kontoen." : ""}${tunnelTekst}</p><a class="b" href="/cloud">Til Skjold Cloud</a>`)));
  }
  const adr = [d.urls.remote, ...d.urls.local].filter(Boolean).map((u) => `<li>${esc(u)}</li>`).join("");
  const fra = [d.by, d.land].filter(Boolean).join(", ") || d.ip;
  return medOkt(html(side("Koble til Skjold Cloud", `<span class="m">SKJOLD CLOUD · ${esc(kode)}</span><h1>Koble «${esc(d.name)}» til kontoen din?</h1>
<p>${esc(SERVERTYPER[d.kind]?.navn || d.kind)}${d.version ? " " + esc(d.version) : ""}${fra ? " · ba om koden fra " + esc(fra) : ""}</p>${adr ? `<ul>${adr}</ul>` : ""}
<small>Serveren får en egen nøkkel${d.redirect_uris.length ? ", du kan logge inn på den med Skjold-kontoen," : ""} og vises i Skjold Cloud. Den får ikke tilgang til hjemmene eller enhetene dine. Koble bare til servere du kjenner.</small>
${kanTunnel ? `<label style="display:flex;flex-direction:column;gap:8px;padding:14px;border-radius:14px;background:#101011;border:1px solid #2e2e30"><span style="display:flex;gap:10px;align-items:center"><input type="checkbox" name="fjern" value="1" checked form="koble" style="width:18px;height:18px;accent-color:#f0c46a"><b>Slå på fjerntilgang</b></span>
<small>Skjold Cloud lager en sikker tunnel, så serveren nås utenfor hjemmet uten å åpne porter.</small>
<span style="display:flex;align-items:center;gap:4px;font:13px 'IBM Plex Mono',monospace;color:#a9a9a3">https://media-<input name="navn" form="koble" value="${esc(navnForslag(d.name))}" maxlength="30" pattern="[a-z0-9-]{3,30}" style="width:9.5em;height:32px;border-radius:8px;border:1px solid #2e2e30;background:#0b0b0c;color:#f2f2ee;font:inherit;padding:0 8px">.${esc(tunnelSone(env))}</span></label>` : ""}
<form id="koble" method="post" action="/koble" class="r"><input type="hidden" name="kode" value="${esc(kode)}"><input type="hidden" name="csrf" value="${esc(csrf)}"><button name="svar" value="nei">Avvis</button><button class="g" name="svar" value="ja">Koble til</button></form>`)));
}

/** Registeret: koblingene (kode ↔ device_code), serverne og tellere. */
async function cloudRegister(st, sti, b) {
  const naa = Math.floor(Date.now() / 1000);
  if (sti === "/cloud/tell") {
    const k = "rl:" + b.nokkel + "|" + Math.floor(naa / 3600), n = ((await st.get(k)) || 0) + 1;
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
  if (sti === "/cloud/tunnelnavn-fri") { if ((await st.get("tn:" + b.navn)) === b.server) await st.delete("tn:" + b.navn); return json({ ok: true }); }
  if (sti === "/cloud/servere") return json({ servere: [...(await st.list({ prefix: "sv:" })).values()].filter((x) => x.eier === b.eier).sort((a, x) => a.laget - x.laget) });
  if (sti === "/cloud/servere-alle") return json({ servere: [...(await st.list({ prefix: "sv:" })).values()] });
  if (sti === "/cloud/server-hent") return json({ server: (await st.get("sv:" + String(b.id || ""))) || null });
  if (sti === "/cloud/server-lagre") { await st.put("sv:" + b.server.id, b.server); return json({ ok: true }); }
  if (sti === "/cloud/server-slett") { await st.delete("sv:" + b.id); return json({ ok: true }); }
  return null;
}

// ---------- Skjold Cloud: automatisk fjerntilgang (Cloudflare Tunnel + media-<navn>.<sone>) ----------
// Bare for tjenesteeieren og Valhalla-administratorer. Krever CF_API_TOKEN (Account › Cloudflare Tunnel: Edit og
// Zone › DNS: Edit) og CF_ACCOUNT_ID; sonen er MEDIA_TUNNEL_ZONE (standard skjold-lab.com). Serveren kjører cloudflared
// med tokenet og blir nådd på https://media-<navn>.<sone> (første nivå, så Universal SSL dekker det).
const RESERVERT = new Set(["www", "hjem", "api", "admin", "mail", "cloud", "konto", "valhalla", "flasher", "skjold", "media", "musikk", "status",
  "docs", "app", "apps", "dev", "test", "ftp", "smtp", "imap", "ns1", "ns2", "login", "auth", "id", "support", "lab", "styring"]);
const tunnelPa = (env) => !!(env.CF_API_TOKEN && env.CF_ACCOUNT_ID);
const tunnelSone = (env) => String(env.MEDIA_TUNNEL_ZONE || "skjold-lab.com").toLowerCase();
const tunnelVert = (env, navn) => "media-" + navn + "." + tunnelSone(env);
/** Forslag til navn ut fra servernavnet: små bokstaver, a–z, 0–9 og bindestrek. */
const navnForslag = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/æ/g, "ae").replace(/ø/g, "o").replace(/å/g, "a")
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "server";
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
  const acct = "/accounts/" + env.CF_ACCOUNT_ID, vert = tunnelVert(env, navn);
  const t = await cf(env, "POST", acct + "/cfd_tunnel", { name: "skjold-media-" + srv.id, config_src: "cloudflare" });
  try {
    await cf(env, "PUT", acct + "/cfd_tunnel/" + t.id + "/configurations", { config: { ingress: [{ hostname: vert, service: "http://127.0.0.1:" + port }, { service: "http_status:404" }] } });
    const dns = await cf(env, "POST", "/zones/" + (await cfSone(env)) + "/dns_records", { type: "CNAME", name: vert, content: t.id + ".cfargotunnel.com", proxied: true,
      comment: "Skjold Cloud: " + srv.name + " (" + srv.id + ", " + srv.eier + ")" });
    const token = await cf(env, "GET", acct + "/cfd_tunnel/" + t.id + "/token");
    return { lagret: { enabled: true, navn, hostname: vert, url: "https://" + vert, tunnel_id: t.id, dns_id: dns.id, port }, token };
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
const remoteSvar = (r, token) => (r && r.enabled ? { enabled: true, hostname: r.hostname, url: r.url, tunnel_id: r.tunnel_id, tunnel_token: token || null } : { enabled: false, ...(r && r.feil ? { error: r.feil } : {}) });
const callback = (url) => url.replace(/\/+$/, "") + "/api/auth/skjold/callback";

/** Slå på (eller bytt navn) for en server: tunnel + DNS, adressen i /cloud og redirect-URI-en på innloggingsappen. */
async function fjerntilgangPa(env, reg, srv, navn) {
  if (!gyldigTunnelnavn(navn)) throw new Error("navnet må være 3–30 tegn (a–z, 0–9, bindestrek) og ikke reservert");
  const opptatt = (await (await intern(reg, "/cloud/tunnelnavn", { navn, server: srv.id })).json());
  if (!opptatt.ok) throw new Error("navnet «" + navn + "» er opptatt");
  const gml = srv.remote && srv.remote.enabled ? srv.remote : null;
  let ny;
  try { ny = await tunnelLag(env, srv, navn, srv.port || 7979); }
  catch (e) { await intern(reg, "/cloud/tunnelnavn-fri", { navn, server: srv.id }); throw e; }
  if (gml) { await tunnelSlett(env, gml); if (gml.navn !== navn) await intern(reg, "/cloud/tunnelnavn-fri", { navn: gml.navn, server: srv.id }); }
  srv.remote = ny.lagret;
  srv.urls = { ...srv.urls, remote: ny.lagret.url };
  if (srv.client_id) {
    const k = (await (await intern(reg, "/oidc/klient-hent", { id: srv.client_id })).json()).klient;
    if (k) {
      const redirects = [callback(ny.lagret.url), ...k.redirects.filter((r) => !gml || !r.startsWith(gml.url))].filter((r, i, a) => a.indexOf(r) === i).slice(0, 10);
      await intern(reg, "/oidc/klient-lagre", { klient: { ...k, redirects } });
    }
  }
  return ny.token;
}
async function fjerntilgangAv(env, reg, srv) {
  const r = srv.remote;
  if (r && r.enabled) {
    await tunnelSlett(env, r);
    await intern(reg, "/cloud/tunnelnavn-fri", { navn: r.navn, server: srv.id });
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
/** Medlemslisten serveren synker brukerne fra: sub, navn, e-post, profilbilde (offentlig lenke med versjon) og rolle. */
async function medlemsliste(env, srv, iss) {
  const reg = registerStub(env), ut = [];
  for (const x of medlemmer(srv)) {
    const sub = await oidcSub(env, x.epost);
    await intern(reg, "/oidc/sub-sett", { sub, epost: x.epost });
    const c = await oidcClaims(env, x.epost, sub, iss, ["profile", "email"]);
    ut.push({ sub, name: c.name, email: x.epost, picture: c.picture || null, role: x.rolle, added_at: new Date((x.lagtTil || srv.laget) * 1000).toISOString() });
  }
  return ut;
}
/** /api/hjem/konto/servere: eierens koblede servere og deling. */
async function servereApi(req, env, epost, del, b) {
  const reg = registerStub(env), m = req.method;
  const mine = async () => (await (await intern(reg, "/cloud/servere", { eier: epost })).json()).servere;
  const vis = async (srv) => ({ id: srv.id, name: srv.name, kind: srv.kind, version: srv.version, urls: srv.urls, remote: srv.remote && srv.remote.enabled ? { hostname: srv.remote.hostname, url: srv.remote.url } : null,
    sist: srv.sist, laget: srv.laget, medlemmer: await Promise.all(medlemmer(srv).map(async (x) => {
      const info = await (await intern(kontoStub(env, x.epost), "/konto/info", { epost: x.epost })).json();
      return { epost: x.epost, navn: info.navn || "", bilde: info.bilde ? "ja" : "", rolle: x.rolle, lagtTil: x.lagtTil || srv.laget };
    })) });
  if (del === "/servere" && m === "GET") return json({ servere: await Promise.all((await mine()).map(vis)) });
  const mm = /^\/servere\/(srv_[a-z0-9]+)\/medlemmer(?:\/(.+))?$/.exec(del);
  if (!mm) return feil(404, "finnes ikke");
  const srv = (await mine()).find((x) => x.id === mm[1]);
  if (!srv) return feil(404, "ukjent server");
  const liste = srv.medlemmer || [];
  if (!mm[2] && m === "POST") {
    const e = String(b.epost || "").trim().toLowerCase();
    if (!gyldigEpost(e)) return feil(400, "skriv en gyldig e-postadresse");
    if (e === srv.eier) return feil(400, "du eier serveren");
    if (liste.length >= 50) return feil(409, "høyst 50 personer per server");
    const rolle = b.admin ? "admin" : "member", gml = liste.find((x) => x.epost === e);
    srv.medlemmer = gml ? liste.map((x) => (x.epost === e ? { ...x, rolle } : x)) : [...liste, { epost: e, rolle, lagtTil: Math.floor(Date.now() / 1000) }];
    await intern(reg, "/cloud/server-lagre", { server: srv });
    await cloudFlis(env, e, srv, false, srv.eier);
    await logg(env, "cloud_deling", epost, { tekst: srv.name + " → " + e + (b.admin ? " (administrator)" : "") });
    return json(await vis(srv));
  }
  if (mm[2] && m === "DELETE") {
    const e = decodeURIComponent(mm[2]).toLowerCase();
    if (!liste.some((x) => x.epost === e)) return feil(404, "ikke delt med " + e);
    srv.medlemmer = liste.filter((x) => x.epost !== e);
    await intern(reg, "/cloud/server-lagre", { server: srv });
    await cloudFlis(env, e, srv, true);
    await logg(env, "cloud_deling_fjernet", epost, { tekst: srv.name + " → " + e });
    return json(await vis(srv));
  }
  return feil(405, "metode ikke støttet");
}
