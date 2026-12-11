// Felles for skriptene som snakker med App Store Connect: JWT (ES256, signert med node:crypto, ingen npm-pakker), et
// lite fetch-omslag, oppslag av app og bygg, og ventingen til Apple har behandlet bygget.
// Brukes av scripts/testflight/hva-er-nytt.mjs og lab/scripts/asc-testflight.mjs.
//
// Trenger ASC_KEY_ID, ASC_ISSUER_ID og ASC_KEY_P8 (hele .p8-fila) eller ASC_KEY_P8_BASE64 i miljøet.
import { createSign } from 'node:crypto';

const b64 = (x) => Buffer.from(x).toString('base64url');
export const sleep = (ms) => new Promise((f) => setTimeout(f, ms));

/** Leser nøkkelen fra miljøet. Tåler også en nøkkel der linjeskiftene er lagret som «\n». */
export function nokkel(env = process.env) {
  const p8 = (env.ASC_KEY_P8 || Buffer.from(env.ASC_KEY_P8_BASE64 ?? '', 'base64').toString('utf8')).replace(/\\n/g, '\n');
  const ok = Boolean(env.ASC_KEY_ID && env.ASC_ISSUER_ID && p8.includes('BEGIN PRIVATE KEY'));
  return { ok, keyId: env.ASC_KEY_ID, issuerId: env.ASC_ISSUER_ID, p8 };
}

/** Lager asc(path, init) som kaller App Store Connect API med en fersk JWT for hvert kall. */
export function lagAsc(env = process.env) {
  const { keyId, issuerId, p8 } = nokkel(env);
  function token() {
    const now = Math.floor(Date.now() / 1000);
    const head = b64(JSON.stringify({ alg: 'ES256', kid: keyId, typ: 'JWT' }));
    const body = b64(JSON.stringify({ iss: issuerId, iat: now, exp: now + 1100, aud: 'appstoreconnect-v1' }));
    const sig = createSign('SHA256').update(`${head}.${body}`).sign({ key: p8, dsaEncoding: 'ieee-p1363' });
    return `${head}.${body}.${b64(sig)}`;
  }
  return async function asc(path, init = {}) {
    const r = await fetch(`https://api.appstoreconnect.apple.com${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    });
    const text = await r.text();
    if (!r.ok) throw new Error(`${init.method ?? 'GET'} ${path} → ${r.status}: ${text.slice(0, 400)}`);
    return text ? JSON.parse(text) : {};
  };
}

/** Spørrestreng uten tomme verdier. */
export const q = (o) => Object.entries(o).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');

/** App-ID-en i App Store Connect for en bundle-id, eller null. */
export async function finnApp(asc, bundle) {
  const res = await asc(`/v1/apps?${q({ 'filter[bundleId]': bundle, limit: 10 })}`);
  return res.data?.find((a) => a.attributes.bundleId === bundle) ?? null;
}

/** Bygget med byggnummeret (og evt. versjon og plattform) i appen, eller null. */
export async function finnBygg(asc, appId, { bygg, versjon, plattform }) {
  const res = await asc(`/v1/builds?${q({
    'filter[app]': appId,
    'filter[version]': bygg,
    'filter[preReleaseVersion.platform]': plattform,
    'filter[preReleaseVersion.version]': versjon,
    limit: 5,
  })}`);
  return res.data?.[0] ?? null;
}

/** Venter til bygget er synlig og ikke lenger PROCESSING, eller til fristen (ms siden 1970) er nådd. */
export async function ventPaaBygg(asc, appId, b, frist, logg = console.log) {
  for (;;) {
    const build = await finnBygg(asc, appId, b);
    const state = build?.attributes?.processingState;
    logg(`${b.bundle ?? appId} ${b.bygg}: ${state ?? 'ikke synlig ennå'}`);
    if (state && state !== 'PROCESSING') return build;
    if (Date.now() > frist) return build;
    await sleep(30_000);
  }
}
