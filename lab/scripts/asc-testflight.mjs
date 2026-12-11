// Venter til Apple har behandlet TestFlight-byggene og deler dem ut til de interne testgruppene, så de dukker opp i
// TestFlight-appen uten at noen gjør noe i App Store Connect. Brukes av jobben «Del ut til testerne» i
// .github/workflows/lab-testflight.yml. Samme mønster som musikk/scripts/asc-testflight.mjs, men for flere apper og
// plattformer (Skjoldlab, Skjold Kalender for iPhone og Mac).
//
// Bruk: node lab/scripts/asc-testflight.mjs <bygg.json> [<bygg.json> …]
//   Hver fil beskriver ett opplastet bygg: {"navn", "bundle", "plattform" (IOS eller MAC_OS), "versjon", "bygg"}.
// Uten filer leses ett bygg fra miljøet: BUNDLE_ID, PLATTFORM (IOS), VERSJON (valgfri) og BUILD.
// Trenger ASC_KEY_ID, ASC_ISSUER_ID og ASC_KEY_P8 (hele .p8-fila) eller ASC_KEY_P8_BASE64. Skriver status til
// $GITHUB_STEP_SUMMARY. Bare node, ingen npm-pakker: JWT-en signeres med node:crypto.
import { createSign } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';

const { ASC_KEY_ID, ASC_ISSUER_ID, GITHUB_STEP_SUMMARY } = process.env;
// Tåler også en nøkkel der linjeskiftene er lagret som «\n».
const ASC_KEY_P8 = (process.env.ASC_KEY_P8 || Buffer.from(process.env.ASC_KEY_P8_BASE64 ?? '', 'base64').toString('utf8')).replace(/\\n/g, '\n');
const WAIT_MIN = Number(process.env.WAIT_MIN ?? 45);
const summary = (s) => { console.log(s); if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, s + '\n'); };
const b64 = (x) => Buffer.from(x).toString('base64url');
const sleep = (ms) => new Promise((f) => setTimeout(f, ms));

if (!ASC_KEY_ID || !ASC_ISSUER_ID || !ASC_KEY_P8.includes('BEGIN PRIVATE KEY')) {
  summary('### Mangler ASC_KEY_ID, ASC_ISSUER_ID eller ASC_KEY_P8. Kan ikke dele ut byggene. Se lab/docs/testflight.md.');
  process.exit(1);
}

function token() {
  const now = Math.floor(Date.now() / 1000);
  const head = b64(JSON.stringify({ alg: 'ES256', kid: ASC_KEY_ID, typ: 'JWT' }));
  const body = b64(JSON.stringify({ iss: ASC_ISSUER_ID, iat: now, exp: now + 1100, aud: 'appstoreconnect-v1' }));
  const sig = createSign('SHA256').update(`${head}.${body}`).sign({ key: ASC_KEY_P8, dsaEncoding: 'ieee-p1363' });
  return `${head}.${body}.${b64(sig)}`;
}

async function asc(path, init = {}) {
  const r = await fetch(`https://api.appstoreconnect.apple.com${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`${init.method ?? 'GET'} ${path} → ${r.status}: ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : {};
}

const q = (o) => Object.entries(o).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');

// Byggene som skal deles ut.
const filer = process.argv.slice(2);
const bygg = filer.length
  ? filer.map((f) => JSON.parse(readFileSync(f, 'utf8')))
  : [{ navn: process.env.BUNDLE_ID, bundle: process.env.BUNDLE_ID, plattform: process.env.PLATTFORM || 'IOS', versjon: process.env.VERSJON, bygg: process.env.BUILD }];
if (!bygg.length || bygg.some((b) => !b.bundle || !b.bygg)) {
  summary('### Ingen bygg å dele ut.');
  process.exit(0);
}

const apper = new Map();
async function appId(bundle) {
  if (!apper.has(bundle)) {
    const res = await asc(`/v1/apps?${q({ 'filter[bundleId]': bundle, limit: 10 })}`);
    const app = res.data?.find((a) => a.attributes.bundleId === bundle);
    apper.set(bundle, app?.id ?? null);
  }
  return apper.get(bundle);
}

async function finnBygg(b, id) {
  const res = await asc(`/v1/builds?${q({
    'filter[app]': id,
    'filter[version]': b.bygg,
    'filter[preReleaseVersion.platform]': b.plattform,
    'filter[preReleaseVersion.version]': b.versjon,
    limit: 5,
  })}`);
  return res.data?.[0] ?? null;
}

async function delUt(b, build, id) {
  // Eksportsamsvar (kryptering): appene har ITSAppUsesNonExemptEncryption = NO, men svar her også hvis det mangler.
  // Uten svar blir bygget stående på «Mangler samsvar».
  if (build.attributes.usesNonExemptEncryption == null) {
    await asc(`/v1/builds/${build.id}`, { method: 'PATCH', body: JSON.stringify({ data: { type: 'builds', id: build.id, attributes: { usesNonExemptEncryption: false } } }) })
      .catch((e) => summary(`Kunne ikke svare på eksportsamsvar: ${e.message}`));
  }
  const grupper = (await asc(`/v1/apps/${id}/betaGroups?limit=50`)).data ?? [];
  const interne = grupper.filter((g) => g.attributes.isInternalGroup);
  if (!interne.length) {
    summary(`Appen ${b.bundle} har ingen intern testgruppe. Lag en i App Store Connect → appen → TestFlight → Intern testing (+), legg deg selv til, og slå på automatisk distribusjon.`);
    return false;
  }
  for (const g of interne) {
    try {
      await asc(`/v1/betaGroups/${g.id}/relationships/builds`, { method: 'POST', body: JSON.stringify({ data: [{ type: 'builds', id: build.id }] }) });
      summary(`- Delt ut til den interne gruppa «${g.attributes.name}»`);
    } catch (e) {
      if (g.attributes.hasAccessToAllBuilds) summary(`- «${g.attributes.name}» får alle bygg automatisk`);
      else if (/409|already/i.test(e.message)) summary(`- Allerede i «${g.attributes.name}»`);
      else summary(`- Kunne ikke legge bygget i «${g.attributes.name}»: ${e.message}`);
    }
  }
  const detalj = await asc(`/v1/builds/${build.id}/buildBetaDetail`).catch(() => null);
  if (detalj?.data) summary(`- TestFlight-status: intern ${detalj.data.attributes.internalBuildState}`);
  return true;
}

// Apple behandler byggene samtidig, så alle deler samme frist.
const frist = Date.now() + WAIT_MIN * 60_000;
let feil = false;
for (const b of bygg) {
  summary(`\n### ${b.navn ?? b.bundle} ${b.versjon ?? ''} (${b.bygg}), ${b.plattform}`);
  const id = await appId(b.bundle);
  if (!id) {
    summary(`Fant ingen app med bundle-id ${b.bundle} i App Store Connect. Lag den (lab/docs/testflight.md, steg 2).`);
    feil = true;
    continue;
  }
  let build;
  for (;;) {
    build = await finnBygg(b, id);
    const state = build?.attributes?.processingState;
    console.log(`${b.bundle} ${b.bygg}: ${state ?? 'ikke synlig ennå'}`);
    if (state && state !== 'PROCESSING') break;
    if (Date.now() > frist) break;
    await sleep(30_000);
  }
  const state = build?.attributes?.processingState;
  if (!state || state === 'PROCESSING') {
    summary(`Apple behandler fortsatt bygget etter ${WAIT_MIN} minutter. Kjør jobben «Del ut til testerne» på nytt senere, eller legg det i gruppa for hånd.`);
    continue;
  }
  if (state !== 'VALID') {
    summary(`Apple godtok ikke bygget (${state}). Sjekk e-posten fra App Store Connect for årsaken.`);
    feil = true;
    continue;
  }
  await delUt(b, build, id);
}
process.exit(feil ? 1 : 0);
