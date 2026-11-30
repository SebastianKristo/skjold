#!/usr/bin/env node
// Gjør en app klar for ekstern testing i TestFlight via App Store Connect-API-et (ingen pakker, bare Node 20+).
//
//   1. Testinformasjon: beskrivelse, e-post for tilbakemeldinger, personvern- og nettside (norsk og engelsk).
//   2. Informasjon til Apples betagjennomgang: kontaktperson, demokonto og merknader.
//   3. Den eksterne testgruppen «Skjold-testere» med offentlig lenke (lages hvis den mangler).
//   4. Siste ferdige bygg legges i gruppen og sendes til betagjennomgang (første bygg i hver versjon må gjennom den).
//
// Miljø (GitHub Secrets/inputs i .github/workflows/testflight-ekstern.yml):
//   ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8          API-nøkkelen (Admin eller App Manager)
//   BUNDLE_ID                                     f.eks. no.kristo.skjold.drive
//   KONTAKT_FORNAVN, KONTAKT_ETTERNAVN, KONTAKT_TELEFON, KONTAKT_EPOST
//   DEMO_BRUKER, DEMO_PASSORD, DEMO_SERVER        valgfritt: demokonto til Apple. Uten den forklarer merknaden at
//                                                 Skjold er selvhostet (hver bruker kjører sin egen server).
//   PERSONVERN_URL, NETTSIDE_URL                  valgfrie (standard: skjold-lab.com)
//   NYTT (valgfri)                                «Hva skal testes» for bygget
import { createPrivateKey, sign } from 'node:crypto';

const E = process.env;
const krev = (n) => { if (!E[n]) { console.error(`Mangler ${n}`); process.exit(2); } return E[n]; };
const API = 'https://api.appstoreconnect.apple.com/v1';
const b64u = (b) => Buffer.from(b).toString('base64url');

function token() {
  const naa = Math.floor(Date.now() / 1000);
  const hode = b64u(JSON.stringify({ alg: 'ES256', kid: krev('ASC_KEY_ID'), typ: 'JWT' }));
  const last = b64u(JSON.stringify({ iss: krev('ASC_ISSUER_ID'), iat: naa, exp: naa + 15 * 60, aud: 'appstoreconnect-v1' }));
  const nokkel = createPrivateKey(krev('ASC_KEY_P8').replace(/\\n/g, '\n'));
  const sig = sign('sha256', Buffer.from(hode + '.' + last), { key: nokkel, dsaEncoding: 'ieee-p1363' });
  return `${hode}.${last}.${b64u(sig)}`;
}
const TOK = token();
async function asc(metode, sti, data, tillat = []) {
  const r = await fetch(sti.startsWith('http') ? sti : API + sti, {
    method: metode, headers: { authorization: 'Bearer ' + TOK, ...(data ? { 'content-type': 'application/json' } : {}) },
    body: data ? JSON.stringify({ data }) : undefined,
  });
  if (r.status === 204) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok && !tillat.includes(r.status)) {
    const f = (j.errors || []).map((e) => `${e.title}: ${e.detail}`).join('; ');
    throw new Error(`${metode} ${sti} → ${r.status} ${f}`);
  }
  return r.ok ? j : { feil: r.status, ...j };
}

const bundle = krev('BUNDLE_ID');
const apper = await asc('GET', `/apps?filter[bundleId]=${encodeURIComponent(bundle)}`);
const app = apper.data.find((a) => a.attributes.bundleId === bundle);
if (!app) { console.error(`Fant ingen app med bundle-ID ${bundle} i App Store Connect. Lag den først (se docs/testflight.md).`); process.exit(1); }
const navn = app.attributes.name;
console.log(`App: ${navn} (${bundle})`);

// 1. Testinformasjon
const personvern = E.PERSONVERN_URL || 'https://skjold-lab.com/personvern';
const nettside = E.NETTSIDE_URL || 'https://skjold-lab.com';
const epost = krev('KONTAKT_EPOST');
const tekst = {
  'no': `${navn} er en del av Skjold Lab: tjenester du kjører selv, hjemme. Appen kobler seg til din egen Skjold-server. Test innlogging, synk og de vanlige funksjonene, og send tilbakemelding med skjermbilde rett fra TestFlight.`,
  'en-US': `${navn} is part of Skjold Lab: self-hosted services you run at home. The app connects to your own Skjold server. Please test sign-in, sync and everyday features, and send feedback with a screenshot from TestFlight.`,
};
const lok = await asc('GET', `/apps/${app.id}/betaAppLocalizations`);
for (const [locale, beskrivelse] of Object.entries(tekst)) {
  const attr = { description: beskrivelse, feedbackEmail: epost, privacyPolicyUrl: personvern, marketingUrl: nettside };
  const fins = lok.data.find((x) => x.attributes.locale === locale);
  if (fins) await asc('PATCH', `/betaAppLocalizations/${fins.id}`, { type: 'betaAppLocalizations', id: fins.id, attributes: attr });
  else await asc('POST', '/betaAppLocalizations', { type: 'betaAppLocalizations', attributes: { ...attr, locale }, relationships: { app: { data: { type: 'apps', id: app.id } } } });
}
console.log('✓ Testinformasjon (norsk og engelsk)');

// 2. Betagjennomgang: kontakt og demokonto
const demo = Boolean(E.DEMO_BRUKER && E.DEMO_PASSORD);
const merknad = demo ? [
  'Skjold apps connect to a self-hosted Skjold server. A demo server and account are provided for review.',
  E.DEMO_SERVER ? `Server address: ${E.DEMO_SERVER}` : '',
  demo ? 'Sign in: tap "Logg inn med Skjold" (Sign in with Skjold), then "Logg inn med brukernavn og passord" and use the demo account below.' : '',
  'The app UI is in Norwegian (Bokmål).',
].filter(Boolean).join('\n') : [
  'Skjold is self-hosted software: each user runs their own Skjold server at home (open source, see https://skjold-lab.com).',
  'The app is a client for that server, like other self-hosted apps (e.g. Nextcloud, Jellyfin, Immich). There is no central service and no shared account.',
  'This beta is for people who run their own Skjold server, or who have been invited by someone who does. The first screen asks for the server address and explains this.',
  'The app UI is in Norwegian (Bokmål).',
].join('\n');
const det = await asc('GET', `/apps/${app.id}/betaAppReviewDetail`);
await asc('PATCH', `/betaAppReviewDetails/${det.data.id}`, { type: 'betaAppReviewDetails', id: det.data.id, attributes: {
  contactFirstName: krev('KONTAKT_FORNAVN'), contactLastName: krev('KONTAKT_ETTERNAVN'), contactPhone: krev('KONTAKT_TELEFON'), contactEmail: epost,
  demoAccountRequired: demo, demoAccountName: demo ? E.DEMO_BRUKER : null, demoAccountPassword: demo ? E.DEMO_PASSORD : null, notes: merknad,
} });
console.log(`✓ Betagjennomgang: kontakt${demo ? ' og demokonto' : ' (uten demokonto)'}`);

// 3. Ekstern gruppe med offentlig lenke
const GRUPPE = 'Skjold-testere';
const grupper = await asc('GET', `/betaGroups?filter[app]=${app.id}&filter[isInternalGroup]=false&limit=50`);
// En ekstern gruppe du har laget selv (f.eks. «Kaniner») brukes; ellers lages «Skjold-testere».
let gruppe = grupper.data.find((g) => g.attributes.name === GRUPPE) ?? grupper.data[0];
if (!gruppe) {
  gruppe = (await asc('POST', '/betaGroups', { type: 'betaGroups', attributes: { name: GRUPPE, publicLinkEnabled: true, publicLinkLimitEnabled: true, publicLinkLimit: 100, feedbackEnabled: true },
    relationships: { app: { data: { type: 'apps', id: app.id } } } })).data;
  console.log(`✓ Laget gruppen «${GRUPPE}»`);
} else if (!gruppe.attributes.publicLinkEnabled) {
  gruppe = (await asc('PATCH', `/betaGroups/${gruppe.id}`, { type: 'betaGroups', id: gruppe.id, attributes: { publicLinkEnabled: true, publicLinkLimitEnabled: true, publicLinkLimit: 100, feedbackEnabled: true } })).data;
}

// 4. Siste ferdige bygg → gruppen → betagjennomgang
const bygg = await asc('GET', `/builds?filter[app]=${app.id}&filter[processingState]=VALID&filter[expired]=false&sort=-uploadedDate&limit=1&include=preReleaseVersion`);
const b = bygg.data[0];
if (!b) { console.log('Ingen ferdig behandlede bygg ennå. Kjør igjen når TestFlight-bygget er ferdig (ca. 10–30 min etter opplasting).'); }
else {
  const versjon = (bygg.included || []).find((x) => x.type === 'preReleaseVersions')?.attributes?.version ?? '?';
  console.log(`Bygg: ${versjon} (${b.attributes.version})`);
  if (E.NYTT) {
    const bl = await asc('GET', `/builds/${b.id}/betaBuildLocalizations`);
    for (const locale of ['no', 'en-US']) {
      const f = bl.data.find((x) => x.attributes.locale === locale);
      if (f) await asc('PATCH', `/betaBuildLocalizations/${f.id}`, { type: 'betaBuildLocalizations', id: f.id, attributes: { whatsNew: E.NYTT } });
      else await asc('POST', '/betaBuildLocalizations', { type: 'betaBuildLocalizations', attributes: { locale, whatsNew: E.NYTT }, relationships: { build: { data: { type: 'builds', id: b.id } } } });
    }
  }
  await asc('POST', `/betaGroups/${gruppe.id}/relationships/builds`, [{ type: 'builds', id: b.id }], [409]);
  const s = await asc('POST', '/betaAppReviewSubmissions', { type: 'betaAppReviewSubmissions', relationships: { build: { data: { type: 'builds', id: b.id } } } }, [409, 422]);
  if (s?.feil) console.log('• Bygget er allerede sendt til (eller godkjent i) betagjennomgang.');
  else console.log('✓ Sendt til Apples betagjennomgang (vanligvis under ett døgn). Senere bygg i samme versjon slipper som regel ventetiden.');
}
const g = (await asc('GET', `/betaGroups/${gruppe.id}`)).data.attributes;
console.log(g.publicLink ? `\nOffentlig TestFlight-lenke: ${g.publicLink}\n(Den virker når bygget er godkjent.)` : '\nOffentlig lenke kommer når første bygg er godkjent.');
if (process.env.GITHUB_STEP_SUMMARY && g.publicLink) {
  const { appendFileSync } = await import('node:fs');
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ${navn}\n\nTestFlight-lenke: ${g.publicLink}\n`);
}
