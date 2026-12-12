// Gjør en ny app klar for TestFlight før første opplasting:
// 1. Registrerer bundle-ID-en hos Apple (Certificates, Identifiers & Profiles) hvis den mangler.
// 2. Sjekker at appen finnes i App Store Connect. Den kan ikke lages med API-et, så mangler den, skriver skriptet
//    hva du må gjøre, og avslutter med 2. Arbeidsflyten hopper da over opplastingen i stedet for å feile.
//
// Bruk: BUNDLE_ID=no.kristo.skjold.notat NAVN="Skjold Notat" node scripts/testflight/forbered-app.mjs
// Trenger ASC_KEY_ID, ASC_ISSUER_ID og ASC_KEY_P8 (eller ASC_KEY_P8_BASE64).
import { appendFileSync } from 'node:fs';
import { finnApp, lagAsc, nokkel, q } from './asc.mjs';

const E = process.env;
const summary = (s) => { console.log(s); if (E.GITHUB_STEP_SUMMARY) appendFileSync(E.GITHUB_STEP_SUMMARY, s + '\n'); };
const bundle = E.BUNDLE_ID;
const navn = E.NAVN || bundle;

if (!bundle) { console.error('Mangler BUNDLE_ID'); process.exit(1); }
if (!nokkel().ok) { console.error('Mangler ASC_KEY_ID, ASC_ISSUER_ID eller ASC_KEY_P8'); process.exit(1); }
const asc = lagAsc();

const ider = await asc(`/v1/bundleIds?${q({ 'filter[identifier]': bundle, limit: 10 })}`);
if (ider.data?.some((b) => b.attributes.identifier === bundle)) {
  console.log(`Bundle-ID ${bundle} er registrert.`);
} else {
  await asc('/v1/bundleIds', {
    method: 'POST',
    body: JSON.stringify({ data: { type: 'bundleIds', attributes: { identifier: bundle, name: navn.replace(/[^A-Za-z0-9 ]/g, ''), platform: 'IOS' } } }),
  });
  summary(`Registrerte bundle-ID ${bundle} hos Apple.`);
}

if (await finnApp(asc, bundle)) {
  console.log(`${navn} finnes i App Store Connect.`);
} else {
  summary(`### ${navn} finnes ikke i App Store Connect ennå`);
  // Hjelp til å finne feil bundle-ID: apper med et navn som ligner.
  const ord = navn.split(/\s+/).pop().toLowerCase();
  const apper = (await asc('/v1/apps?limit=200&fields[apps]=name,bundleId')).data ?? [];
  const like = apper.filter((x) => `${x.attributes.name} ${x.attributes.bundleId}`.toLowerCase().includes(ord));
  if (like.length) summary(`Fant disse som ligner: ${like.map((x) => `«${x.attributes.name}» (${x.attributes.bundleId})`).join(', ')}. Bundle-ID-en må være ${bundle}.`);
  else summary(`Fant ingen app med «${ord}» i navnet blant de ${apper.length} appene API-nøkkelen ser.`);
  summary(`Lag appen én gang: appstoreconnect.apple.com → Apper → + → Ny app. Plattform iOS, navn «${navn}», bundle-ID ${bundle}, SKU for eksempel ${bundle.split('.').pop()}. Kjør arbeidsflyten på nytt etterpå.`);
  console.log(`::warning title=TestFlight::${navn} finnes ikke i App Store Connect. Lag appen med bundle-ID ${bundle}, og kjør på nytt.`);
  process.exit(2);
}
