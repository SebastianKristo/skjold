// Varslet åpner bare en forespørsel. Konto, sted, tall og tilgangsnøkler blir aldri lagt i varselet.
const emne = "no.kristo.skjold.musikk";
const innlogging = { title: "Godkjenn innlogging", body: "Trykk for å se forespørselen i Skjold Musikk." };
const utf8 = new TextEncoder();
const kod = bytes => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const felt = o => kod(utf8.encode(JSON.stringify(o)));
const cache = new Map();

export function gyldigPush(p) {
  return typeof p?.token === "string" && (p.type === "ios" ? /^[a-f0-9]{64,200}$/i.test(p.token)
    : p.type === "android" && /^[a-zA-Z0-9:_-]{50,4096}$/.test(p.token));
}

export function sattOpp(env, type) {
  return !!(type === "ios" ? env.MUSIKK_APNS : env.MUSIKK_FCM);
}

async function tilgang(env, type, hent) {
  const apple = type === "ios", kilde = apple ? env.MUSIKK_APNS : env.MUSIKK_FCM;
  const t = Math.floor(Date.now() / 1000), forrige = cache.get(type);
  if (forrige?.kilde === kilde && forrige?.ut > t) return forrige;
  const k = JSON.parse(kilde);
  const endpoint = "https://oauth2.googleapis.com/token";
  const jwt = apple
    ? felt({ alg: "ES256", kid: k.key_id }) + "." + felt({ iss: k.team_id, iat: t })
    : felt({ alg: "RS256", typ: "JWT" }) + "." + felt({ iss: k.client_email, aud: endpoint, scope: "https://www.googleapis.com/auth/firebase.messaging", iat: t, exp: t + 3600 });
  const metode = apple ? { name: "ECDSA", namedCurve: "P-256", hash: "SHA-256" } : { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
  const pk = Uint8Array.from(atob(k.private_key.replace(/-----[^-]+-----|\s/g, "")), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", pk, metode, false, ["sign"]);
  const signert = jwt + "." + kod(new Uint8Array(await crypto.subtle.sign(metode, key, utf8.encode(jwt))));
  let token = signert;
  if (!apple) {
    const r = await hent(endpoint, { method: "POST", redirect: "manual", signal: AbortSignal.timeout(6000),
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: signert }) });
    token = r.ok && (await r.json()).access_token;
    if (!token || !/^[a-z0-9-]+$/.test(k.project_id)) throw new Error("Firebase er ikke konfigurert");
  }
  const verdi = { token, prosjekt: k.project_id, ut: t + 2400, kilde };
  cache.set(type, verdi);
  return verdi;
}

export async function sendPush(env, p, rid, ut, hent = fetch, soknad = false) {
  if (!gyldigPush(p) || !sattOpp(env, p.type)) return "av";
  const apple = p.type === "ios", data = soknad ? { skjoldSoknad: rid } : { skjoldRid: rid };
  const tekst = soknad ? { title: "Ny kontosøknad", body: "Åpne Administrasjon i Skjold Cloud for å behandle søknaden." } : innlogging;
  const auth = await tilgang(env, p.type, hent);
  const ttl = ut - Math.floor(Date.now() / 1000);
  if (ttl <= 0) return "utlopt";
  const url = apple ? "https://api.push.apple.com/3/device/" + p.token
    : "https://fcm.googleapis.com/v1/projects/" + auth.prosjekt + "/messages:send";
  const body = apple ? { aps: { alert: tekst, sound: "default" }, body: data }
    : { message: { token: p.token, notification: tekst, data: { body: JSON.stringify(data) },
      android: { priority: "HIGH", ttl: ttl + "s", notification: { channel_id: "godkjenn", tag: rid } } } };
  const r = await hent(url, { method: "POST", redirect: "manual", signal: AbortSignal.timeout(8000),
    headers: { authorization: "Bearer " + auth.token, "content-type": "application/json",
      ...(apple ? { "apns-topic": emne, "apns-expiration": String(ut), "apns-push-type": "alert", "apns-priority": "10", "apns-collapse-id": rid } : {}) },
    body: JSON.stringify(body) });
  if (r.ok) return "sendt";
  const feil = await r.json().catch(() => ({}));
  if (apple ? r.status === 410 || ["BadDeviceToken", "DeviceTokenNotForTopic"].includes(feil.reason)
    : feil.error?.details?.some(d => d.errorCode === "UNREGISTERED")) return "slett";
  return "feil";
}
