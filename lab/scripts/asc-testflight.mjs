// Venter til Apple har behandlet TestFlight-byggene og deler dem ut til de interne testgruppene, så de dukker opp i
// TestFlight-appen uten at noen gjør noe i App Store Connect. Brukes av jobben «Del ut til testerne» i
// .github/workflows/lab-testflight.yml. Samme mønster som musikk/scripts/asc-testflight.mjs, men for flere apper og
// plattformer (Skjoldlab, Skjold Kalender for iPhone og Mac).
//
// Bruk: node lab/scripts/asc-testflight.mjs <bygg.json> [<bygg.json> …]
//   Hver fil beskriver ett opplastet bygg: {"navn", "bundle", "plattform" (IOS eller MAC_OS), "versjon", "bygg"}.
// Uten filer leses ett bygg fra miljøet: BUNDLE_ID, PLATTFORM (IOS), VERSJON (valgfri) og BUILD.
// Trenger ASC_KEY_ID, ASC_ISSUER_ID og ASC_KEY_P8 (hele .p8-fila) eller ASC_KEY_P8_BASE64. Skriver status til
// $GITHUB_STEP_SUMMARY. Bare node, ingen npm-pakker: JWT-en og kallene ligger i scripts/testflight/asc.mjs (node:crypto).
// Etterpå setter scripts/testflight/hva-er-nytt.mjs «Hva du kan teste» på byggene.
import { appendFileSync, readFileSync } from 'node:fs';
import { finnApp, finnBygg as finn, lagAsc, nokkel, sleep } from '../../scripts/testflight/asc.mjs';

const { GITHUB_STEP_SUMMARY } = process.env;
const WAIT_MIN = Number(process.env.WAIT_MIN ?? 45);
const summary = (s) => { console.log(s); if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, s + '\n'); };

if (!nokkel().ok) {
  summary('### Mangler ASC_KEY_ID, ASC_ISSUER_ID eller ASC_KEY_P8. Kan ikke dele ut byggene. Se lab/docs/testflight.md.');
  process.exit(1);
}

const asc = lagAsc();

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
  if (!apper.has(bundle)) apper.set(bundle, (await finnApp(asc, bundle))?.id ?? null);
  return apper.get(bundle);
}

const finnBygg = (b, id) => finn(asc, id, b);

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
