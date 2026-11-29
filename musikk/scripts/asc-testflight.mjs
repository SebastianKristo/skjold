// Venter til Apple har behandlet et TestFlight-bygg og deler det ut til de interne testgruppene.
// Bruk: BUILD=2611291048 node scripts/asc-testflight.mjs   (uten BUILD: nyeste bygg)
// Trenger ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8 i miljøet. Skriver status til $GITHUB_STEP_SUMMARY.
import { createSign } from 'node:crypto';
import { appendFileSync } from 'node:fs';

const { ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8, BUILD, GITHUB_STEP_SUMMARY } = process.env;
const WAIT_MIN = Number(process.env.WAIT_MIN ?? 40);
const summary = (s) => { console.log(s); if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, s + '\n'); };
const b64 = (x) => Buffer.from(x).toString('base64url');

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
const sleep = (ms) => new Promise((f) => setTimeout(f, ms));

async function findBuild() {
  const q = BUILD
    ? `/v1/builds?filter[version]=${BUILD}&include=app,preReleaseVersion&limit=5`
    : `/v1/builds?sort=-uploadedDate&include=app,preReleaseVersion&limit=1`;
  const res = await asc(q);
  const b = res.data?.[0];
  if (!b) return null;
  const pre = res.included?.find((i) => i.type === 'preReleaseVersions');
  return { ...b, appId: b.relationships.app.data.id, appVersion: pre?.attributes?.version };
}

let build;
const deadline = Date.now() + WAIT_MIN * 60_000;
for (;;) {
  build = await findBuild();
  const state = build?.attributes?.processingState;
  console.log(`bygg ${BUILD ?? '(nyeste)'}: ${state ?? 'ikke synlig ennå'}`);
  if (state && state !== 'PROCESSING') break;
  if (Date.now() > deadline) { summary(`### ⏳ Apple behandler fortsatt bygget etter ${WAIT_MIN} min`); process.exit(0); }
  await sleep(30_000);
}

const a = build.attributes;
summary(`### Bygg ${a.version} (versjon ${build.appVersion}): ${a.processingState}`);
if (a.processingState !== 'VALID') {
  summary('Apple godtok ikke bygget. Sjekk e-posten fra App Store Connect for årsaken.');
  process.exit(1);
}

// Eksportsamsvar (kryptering): uten svar blir bygget stående på «Mangler samsvar».
if (a.usesNonExemptEncryption == null) {
  await asc(`/v1/builds/${build.id}`, { method: 'PATCH', body: JSON.stringify({ data: { type: 'builds', id: build.id, attributes: { usesNonExemptEncryption: false } } }) })
    .catch((e) => summary(`Kunne ikke svare på eksportsamsvar: ${e.message}`));
}

const groups = (await asc(`/v1/apps/${build.appId}/betaGroups?limit=50`)).data ?? [];
const internal = groups.filter((g) => g.attributes.isInternalGroup);
if (!internal.length) {
  summary('⚠️ Appen har ingen intern testgruppe. Lag en i App Store Connect → TestFlight → «Intern testing» (+), legg deg selv til, og slå på automatisk distribusjon.');
}
for (const g of internal) {
  try {
    await asc(`/v1/betaGroups/${g.id}/relationships/builds`, { method: 'POST', body: JSON.stringify({ data: [{ type: 'builds', id: build.id }] }) });
    summary(`✅ Delt ut til den interne gruppa «${g.attributes.name}»`);
  } catch (e) {
    if (g.attributes.hasAccessToAllBuilds) summary(`✅ «${g.attributes.name}» får alle bygg automatisk`);
    else summary(/409|already/i.test(e.message) ? `✅ Allerede i «${g.attributes.name}»` : `Kunne ikke legge til i «${g.attributes.name}»: ${e.message}`);
  }
}

const detail = await asc(`/v1/builds/${build.id}/buildBetaDetail`).catch(() => null);
if (detail?.data) summary(`TestFlight-status: intern ${detail.data.attributes.internalBuildState}`);

// De siste byggene, så det er lett å se hvilket TestFlight regner som nyest (høyeste byggnummer).
const recent = await asc(`/v1/builds?filter[app]=${build.appId}&sort=-version&limit=6&include=preReleaseVersion`).catch(() => null);
if (recent?.data) {
  summary('\n| Byggnummer | Versjon | Lastet opp | Status |\n|---|---|---|---|');
  for (const b of recent.data) {
    const v = recent.included?.find((i) => i.id === b.relationships?.preReleaseVersion?.data?.id)?.attributes?.version ?? '';
    summary(`| ${b.attributes.version} | ${v} | ${b.attributes.uploadedDate?.slice(0, 16).replace('T', ' ')} | ${b.attributes.processingState} |`);
  }
}
