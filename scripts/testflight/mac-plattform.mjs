// Sørger for at appen i App Store Connect har plattformen macOS (universelt kjøp: samme app og bundle-ID som på
// iPhone og iPad). Uten den avviser Apple Mac-bygget ved opplasting.
//
//   node scripts/testflight/mac-plattform.mjs <bundle-id> <versjon>
//
// Finnes appen, men ikke macOS-plattformen, legges en macOS-versjon til (det samme som «+ macOS App» i App Store
// Connect). Finnes ikke appen, stopper skriptet med en forklaring: den må lages for hånd første gang.
// Trenger ASC_KEY_ID, ASC_ISSUER_ID og ASC_KEY_P8 (eller ASC_KEY_P8_BASE64).
import { finnApp, lagAsc, nokkel, q } from './asc.mjs';

const [bundle, versjon] = process.argv.slice(2);
if (!bundle || !versjon) {
  console.error('Bruk: node scripts/testflight/mac-plattform.mjs <bundle-id> <versjon>');
  process.exit(2);
}
if (!nokkel().ok) {
  console.log('::warning title=macOS-plattform::Mangler App Store Connect-nøkkelen. Hopper over sjekken.');
  process.exit(0);
}
const asc = lagAsc();
const app = await finnApp(asc, bundle);
if (!app) {
  console.log(`::error title=macOS-plattform::Fant ingen app med bundle-ID ${bundle} i App Store Connect. Lag den (Apps › + › Ny app, kryss av for iOS og macOS), og kjør på nytt.`);
  process.exit(1);
}
const navn = app.attributes.name;
const mac = await asc(`/v1/apps/${app.id}/appStoreVersions?${q({ 'filter[platform]': 'MAC_OS', limit: 1 })}`);
if (mac.data?.length) {
  console.log(`${navn} (${bundle}) har allerede macOS-plattformen.`);
  process.exit(0);
}
try {
  await asc('/v1/appStoreVersions', {
    method: 'POST',
    body: JSON.stringify({
      data: {
        type: 'appStoreVersions',
        attributes: { platform: 'MAC_OS', versionString: versjon },
        relationships: { app: { data: { type: 'apps', id: app.id } } },
      },
    }),
  });
  console.log(`La til macOS-plattformen på ${navn} (${bundle}), versjon ${versjon}.`);
} catch (e) {
  // Ikke stopp: opplastingen sier selv fra hvis plattformen mangler, og da står forklaringen i oppsummeringen.
  console.log(`::warning title=macOS-plattform::Klarte ikke å legge til macOS på ${navn} (${bundle}). Gjør det i App Store Connect: appen › «+» ved siden av iOS-appen › macOS. (${String(e.message).slice(0, 300)})`);
}
