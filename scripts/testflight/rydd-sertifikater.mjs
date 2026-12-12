// Trekker tilbake utviklersertifikatene som Xcode lager på byggemaskinene (Lab – TestFlight).
//
// Xcode signerer arkivet med et «Apple Development»-sertifikat. Byggemaskinen har en ny, tom nøkkelring hver gang, så
// Xcode lager et nytt sertifikat via API-nøkkelen på hver kjøring, og kontoen når taket («maximum number of
// certificates»). Selve TestFlight-bygget signeres i eksporten med Apples skybaserte distribusjonssertifikat, så
// utviklersertifikatet trengs ikke etter at jobben er ferdig.
//
// Skriptet trekker bare tilbake utviklersertifikater som er laget via API-et (navnet «Created via API»). Sertifikatene
// du har laget selv i Xcode på Macen, får navnet til Macen og røres ikke.
//
// Bruk: node scripts/testflight/rydd-sertifikater.mjs [--prov]   (--prov viser bare hva som ville blitt trukket tilbake)
// Trenger ASC_KEY_ID, ASC_ISSUER_ID og ASC_KEY_P8 (eller ASC_KEY_P8_BASE64). En feil her gir bare en advarsel.
import { appendFileSync } from 'node:fs';
import { lagAsc, nokkel } from './asc.mjs';

const E = process.env;
const prov = process.argv.includes('--prov');
const summary = (s) => { console.log(s); if (E.GITHUB_STEP_SUMMARY) appendFileSync(E.GITHUB_STEP_SUMMARY, s + '\n'); };
const UTVIKLER = new Set(['DEVELOPMENT', 'IOS_DEVELOPMENT', 'MAC_APP_DEVELOPMENT']);

/** Sant for et utviklersertifikat som Xcode laget med API-nøkkelen. */
export function fraApi(c) {
  const a = c.attributes ?? {};
  return UTVIKLER.has(a.certificateType) && /created via api/i.test(`${a.name ?? ''} ${a.displayName ?? ''}`);
}

async function main() {
  if (!nokkel().ok) { console.log('::warning title=Sertifikater::Mangler ASC-nøkkelen. Hopper over ryddingen.'); return; }
  const asc = lagAsc();
  const res = await asc('/v1/certificates?limit=200&fields[certificates]=name,displayName,certificateType,expirationDate');
  const alle = res.data ?? [];
  const borte = alle.filter(fraApi);
  console.log(`${alle.length} sertifikater, ${borte.length} utviklersertifikater laget via API-et.`);
  for (const c of borte) {
    const a = c.attributes;
    if (prov) { console.log(`Ville trukket tilbake: ${a.certificateType} «${a.name}» (utløper ${a.expirationDate})`); continue; }
    try {
      await asc(`/v1/certificates/${c.id}`, { method: 'DELETE' });
      console.log(`Trakk tilbake ${a.certificateType} «${a.name}» (utløper ${a.expirationDate})`);
    } catch (e) {
      console.log(`::warning title=Sertifikater::Kunne ikke trekke tilbake «${a.name}»: ${e.message}`);
    }
  }
  if (borte.length && !prov) summary(`Trakk tilbake ${borte.length} utviklersertifikat(er) fra byggemaskinene.`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.log(`::warning title=Sertifikater::${e.message}`); });
}
