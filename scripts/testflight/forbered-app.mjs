// Gjør en app klar for TestFlight før opplastingen, og finner bundle-ID-en appen faktisk har i App Store Connect.
// 1. Finnes appen med BUNDLE_ID, brukes den.
// 2. Ellers letes det etter appen ved navn (NAVN og NAVN_ALT, kommaseparert). Finnes den, brukes bundle-ID-en den har.
//    Da trenger du ikke lage appen på nytt hvis den fikk en annen bundle-ID enn arbeidsflyten forventet.
// 3. Finnes ingen app, registreres BUNDLE_ID hos Apple (så den kan velges når appen lages), og skriptet sier hva du må
//    gjøre og avslutter med 2. Arbeidsflyten hopper da over opplastingen i stedet for å feile.
// Bundle-ID-en som skal brukes, skrives til $GITHUB_ENV (BUNDLE_ID) og $GITHUB_OUTPUT (bundle).
//
// Bruk: BUNDLE_ID=no.kristo.skjold.notat NAVN="Skjold Notat" NAVN_ALT="Skjold Notes" node scripts/testflight/forbered-app.mjs
// Trenger ASC_KEY_ID, ASC_ISSUER_ID og ASC_KEY_P8 (eller ASC_KEY_P8_BASE64).
import { appendFileSync } from 'node:fs';
import { finnApp, lagAsc, nokkel, q } from './asc.mjs';

const E = process.env;
const summary = (s) => { console.log(s); if (E.GITHUB_STEP_SUMMARY) appendFileSync(E.GITHUB_STEP_SUMMARY, s + '\n'); };
const bundle = E.BUNDLE_ID;
const navn = E.NAVN || bundle;
const navnene = [navn, ...(E.NAVN_ALT ?? '').split(',')].map((s) => s.trim().toLowerCase()).filter(Boolean);

if (!bundle) { console.error('Mangler BUNDLE_ID'); process.exit(1); }
if (!nokkel().ok) { console.error('Mangler ASC_KEY_ID, ASC_ISSUER_ID eller ASC_KEY_P8'); process.exit(1); }
const asc = lagAsc();

function bruk(id) {
  if (E.GITHUB_ENV) appendFileSync(E.GITHUB_ENV, `BUNDLE_ID=${id}\n`);
  if (E.GITHUB_OUTPUT) appendFileSync(E.GITHUB_OUTPUT, `bundle=${id}\n`);
}

if (await finnApp(asc, bundle)) {
  console.log(`${navn} finnes i App Store Connect med bundle-ID ${bundle}.`);
  bruk(bundle);
  process.exit(0);
}

const apper = (await asc('/v1/apps?limit=200&fields[apps]=name,bundleId')).data ?? [];
const treff = apper.find((x) => navnene.includes(x.attributes.name.trim().toLowerCase()));
if (treff) {
  summary(`Fant «${treff.attributes.name}» i App Store Connect med bundle-ID ${treff.attributes.bundleId}. Bygger med den.`);
  bruk(treff.attributes.bundleId);
  process.exit(0);
}

const ider = await asc(`/v1/bundleIds?${q({ 'filter[identifier]': bundle, limit: 10 })}`);
if (!ider.data?.some((b) => b.attributes.identifier === bundle)) {
  await asc('/v1/bundleIds', {
    method: 'POST',
    body: JSON.stringify({ data: { type: 'bundleIds', attributes: { identifier: bundle, name: navn.replace(/[^A-Za-z0-9 ]/g, ''), platform: 'IOS' } } }),
  });
  summary(`Registrerte bundle-ID ${bundle} hos Apple.`);
}
summary(`### ${navn} finnes ikke i App Store Connect ennå`);
summary(`Fant ingen app med bundle-ID ${bundle} eller navnet ${navnene.map((n) => `«${n}»`).join(' / ')} blant de ${apper.length} appene API-nøkkelen ser: ${apper.map((x) => `«${x.attributes.name}»`).join(', ')}.`);
summary(`Lag appen én gang: appstoreconnect.apple.com → Apper → + → Ny app. Plattform iOS, bundle-ID ${bundle}. Kjør arbeidsflyten på nytt etterpå.`);
console.log(`::warning title=TestFlight::${navn} finnes ikke i App Store Connect. Lag appen med bundle-ID ${bundle}, og kjør på nytt.`);
process.exit(2);
