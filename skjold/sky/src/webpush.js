// Web Push fra Skjold Cloud (varslingssenteret): VAPID (RFC 8292) og kryptert innhold med aes128gcm (RFC 8291 og 8188).
// Bare WebCrypto, ingen avhengigheter. Nøklene er hemmeligheter i Workeren (README «Varslingssenter»):
//   VAPID_PUBLIC_KEY  – offentlig nøkkel, P-256 ukomprimert punkt (65 byte), base64url
//   VAPID_PRIVATE_KEY – privat nøkkel (d, 32 byte), base64url
//   VAPID_SUBJECT     – (valgfri) mailto:… eller https://…, standard https://skjold-lab.com
// Lag nøklene én gang, f.eks. med «npx web-push generate-vapid-keys», og legg dem inn med «npx wrangler secret put».

const enc = new TextEncoder();
export const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export function fraB64u(s) {
  const t = String(s || "").replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(t + "=".repeat((4 - (t.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
const samle = (...deler) => {
  const ut = new Uint8Array(deler.reduce((n, d) => n + d.length, 0));
  let i = 0;
  for (const d of deler) { ut.set(d, i); i += d.length; }
  return ut;
};

/** Er Web Push satt opp (begge nøklene, og riktig lengde)? */
export function vapidKlar(env) {
  try { return fraB64u(env.VAPID_PUBLIC_KEY).length === 65 && fraB64u(env.VAPID_PRIVATE_KEY).length === 32; } catch { return false; }
}

let NOKKEL = null;   // { pub, priv: CryptoKey } per isolat
async function vapidNokkel(env) {
  if (NOKKEL && NOKKEL.pub === env.VAPID_PUBLIC_KEY) return NOKKEL;
  const pub = fraB64u(env.VAPID_PUBLIC_KEY), d = fraB64u(env.VAPID_PRIVATE_KEY);
  const jwk = { kty: "EC", crv: "P-256", x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), d: b64u(d), ext: false };
  const priv = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  NOKKEL = { pub: env.VAPID_PUBLIC_KEY, priv };
  return NOKKEL;
}

/** VAPID-JWT for push-tjenesten (aud = opphavet til endpoint, 12 timer). */
async function vapidHode(env, endpoint) {
  const k = await vapidNokkel(env);
  const naa = Math.floor(Date.now() / 1000);
  const data = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" }))) + "." +
    b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: naa + 12 * 3600, sub: env.VAPID_SUBJECT || env.OIDC_ISSUER || "https://" + (env.PASSKEY_RP_ID || "localhost") })));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k.priv, enc.encode(data));
  return `vapid t=${data}.${b64u(sig)}, k=${env.VAPID_PUBLIC_KEY}`;
}

async function hkdf(salt, ikm, info, lengde) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, lengde * 8));
}

/** Krypter innholdet til ett abonnement (aes128gcm, én post). → Uint8Array (hodet og chifferteksten). */
export async function krypter(abonnement, innhold) {
  const uaPub = fraB64u(abonnement.keys.p256dh), auth = fraB64u(abonnement.keys.auth);
  if (uaPub.length !== 65 || auth.length < 16) throw new Error("ugyldig abonnement");
  const par = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const delt = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, par.privateKey, 256));
  const ikm = await hkdf(auth, delt, samle(enc.encode("WebPush: info\0"), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const nokkel = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const klar = samle(typeof innhold === "string" ? enc.encode(innhold) : innhold, new Uint8Array([2]));   // 0x02: siste post
  const chiffer = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, nokkel, klar));
  const rs = new Uint8Array([0, 0, 16, 0]);   // postlengde 4096
  return samle(salt, rs, new Uint8Array([asPub.length]), asPub, chiffer);
}

/**
 * Send ett push-varsel. → {ok, status, borte}. `borte` er true når push-tjenesten sier at abonnementet ikke finnes
 * lenger (404/410); da skal det glemmes.
 */
export async function sendPush(env, abonnement, innhold, { ttl = 86400, haster = "normal", tidsgrense = 5000 } = {}) {
  const kropp = await krypter(abonnement, typeof innhold === "string" ? innhold : JSON.stringify(innhold));
  try {
    const r = await fetch(abonnement.endpoint, { method: "POST", body: kropp, redirect: "manual", signal: AbortSignal.timeout(tidsgrense),
      headers: { authorization: await vapidHode(env, abonnement.endpoint), "content-encoding": "aes128gcm", "content-type": "application/octet-stream",
        ttl: String(ttl), urgency: haster } });
    r.body?.cancel?.();
    return { ok: r.status >= 200 && r.status < 300, status: r.status, borte: r.status === 404 || r.status === 410 };
  } catch { return { ok: false, status: 0, borte: false }; }
}
