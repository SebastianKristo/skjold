// Setter «Hva du kan teste» (whatsNew) på et TestFlight-bygg, laget av commit-meldingene siden forrige opplasting.
//
// Bruk:
//   node scripts/testflight/hva-er-nytt.mjs <bygg.json> [<bygg.json> …]
//     Hver fil: {"navn", "bundle", "plattform" (IOS eller MAC_OS), "versjon" (valgfri), "bygg"}, som i Lab – TestFlight.
//   BUNDLE_ID=no.kristo.skjold.drive BUILD=2612111432 [PLATTFORM=IOS] [VERSJON=1.2.0] node scripts/testflight/hva-er-nytt.mjs
//   node scripts/testflight/hva-er-nytt.mjs --bare-tekst no.kristo.skjold.drive   (skriver bare teksten, uten Apple)
//
// Slik lages teksten:
// 1. Appens mapper (stier) og arbeidsflyt står i scripts/testflight/apper.json.
// 2. Forrige opplasting: den nyeste fullførte kjøringen av arbeidsflyten på main der jobben for appen og steget
//    «Last opp … TestFlight» gikk bra (GitHub API med GITHUB_TOKEN, trenger «actions: read»). Dens head_sha er startpunktet.
//    FRA=<sha> overstyrer startpunktet, TIL=<sha> sluttpunktet. Finnes ingen, brukes de siste commitene.
// 3. git log fra den committen til GITHUB_SHA (eller HEAD), bare for appens mapper. Trenger hele historikken
//    (actions/checkout med fetch-depth: 0; filter: blob:none holder).
// 4. Har appen en CHANGELOG, kommer øverste seksjon først.
// 5. Teksten settes på locale «no» (lages hvis den mangler, ellers «en-US» som reserve) og på andre lokaliseringer
//    bygget allerede har. Maks 4000 tegn.
//
// Trenger ASC_KEY_ID, ASC_ISSUER_ID og ASC_KEY_P8 (eller ASC_KEY_P8_BASE64). Venter til Apple har behandlet bygget
// (WAIT_MIN, standard 45). Går det galt, avslutter skriptet med 1; arbeidsflytene gjør det om til en advarsel.
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { finnApp, lagAsc, nokkel, ventPaaBygg } from './asc.mjs';
import { endringslogg, lagTekst } from './tekst.mjs';

const E = process.env;
const HER = dirname(fileURLToPath(import.meta.url));
const APPER = JSON.parse(readFileSync(join(HER, 'apper.json'), 'utf8'));
const WAIT_MIN = Number(E.WAIT_MIN ?? 45);
const summary = (s) => { console.log(s); if (E.GITHUB_STEP_SUMMARY) appendFileSync(E.GITHUB_STEP_SUMMARY, s + '\n'); };
const advarsel = (s) => console.log(`::warning title=Hva du kan teste::${s.replace(/\n/g, ' ')}`);

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 32 << 20 }).trim();
const ROT = (() => { try { return git('rev-parse', '--show-toplevel'); } catch { return process.cwd(); } })();
const gitRot = (...args) => git('-C', ROT, ...args);
// TIL overstyrer når commitene ligger i et annet repo enn arbeidsflyten (Notat bygges fra notat-program).
const TIL = E.TIL || E.GITHUB_SHA || 'HEAD';

function oppsett(b) {
  return APPER[`${b.bundle}@${b.plattform}`] ?? APPER[b.bundle] ?? null;
}

async function gh(path) {
  const r = await fetch(`${E.GITHUB_API_URL || 'https://api.github.com'}${path}`, {
    headers: { Authorization: `Bearer ${E.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
  });
  if (!r.ok) throw new Error(`GitHub ${path} → ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

const finnes = (sha) => { try { gitRot('cat-file', '-e', `${sha}^{commit}`); return true; } catch { return false; } };
const forfar = (sha) => { try { gitRot('merge-base', '--is-ancestor', sha, TIL); return true; } catch { return false; } };

/** head_sha for forrige vellykkede opplasting av appen, eller null. */
async function forrigeOpplasting(app) {
  if (E.FRA) return E.FRA;
  if (!app?.arbeidsflyt || !app.jobb || !E.GITHUB_TOKEN || !E.GITHUB_REPOSITORY) return null;
  const steg = new RegExp(app.steg ?? 'last opp.*testflight', 'i');
  const naa = gitRot('rev-parse', TIL);
  const { workflow_runs: kjoringer = [] } = await gh(`/repos/${E.GITHUB_REPOSITORY}/actions/workflows/${app.arbeidsflyt}/runs?branch=main&status=completed&per_page=30`);
  for (const k of kjoringer) {
    if (String(k.id) === String(E.GITHUB_RUN_ID) || k.head_sha === naa) continue;
    const { jobs = [] } = await gh(`/repos/${E.GITHUB_REPOSITORY}/actions/runs/${k.id}/jobs?filter=latest&per_page=100`);
    const jobb = jobs.find((j) => j.name === app.jobb);
    const lastetOpp = jobb?.conclusion === 'success' && jobb.steps?.some((s) => steg.test(s.name) && s.conclusion === 'success');
    if (!lastetOpp) continue;
    if (!finnes(k.head_sha) || !forfar(k.head_sha)) {
      console.log(`Forrige opplasting (${k.head_sha.slice(0, 7)}) finnes ikke i historikken her. Bruker de siste commitene.`);
      return null;
    }
    console.log(`Forrige opplasting: kjøring ${k.run_number} (${k.head_sha.slice(0, 7)})`);
    return k.head_sha;
  }
  return null;
}

async function lagTekstFor(b) {
  const app = oppsett(b);
  const stier = app?.stier ?? (E.STIER ? E.STIER.split(/\s+/).filter(Boolean) : []);
  if (!app) console.log(`${b.bundle} står ikke i scripts/testflight/apper.json.${stier.length ? '' : ' Uten STIER blir teksten tom.'}`);
  if (gitRot('rev-parse', '--is-shallow-repository') === 'true') {
    advarsel('Repoet er hentet uten full historikk (fetch-depth: 0 mangler). Teksten kan bli ufullstendig.');
  }
  let fra = null;
  try { fra = await forrigeOpplasting(app); } catch (e) { console.log(`Fant ikke forrige opplasting: ${e.message}`); }
  if (fra && !finnes(fra)) { console.log(`Fant ikke ${fra} i historikken. Bruker de siste commitene.`); fra = null; }
  const commits = !stier.length ? [] : (fra
    ? gitRot('log', '--no-merges', '--format=%s', `${fra}..${TIL}`, '--', ...stier)
    : gitRot('log', '--no-merges', '--format=%s', '-n', '20', TIL, '--', ...stier)).split('\n').filter(Boolean);
  const fil = app?.changelog ? join(ROT, app.changelog) : null;
  const logg = fil && existsSync(fil) ? endringslogg(readFileSync(fil, 'utf8')) : null;
  return lagTekst({ commits, logg, forrige: Boolean(fra) });
}

async function settTekst(asc, build, tekst) {
  const lok = (await asc(`/v1/builds/${build.id}/betaBuildLocalizations?limit=50`)).data ?? [];
  const sett = async (locale) => {
    const f = lok.find((x) => x.attributes.locale === locale);
    if (f) {
      await asc(`/v1/betaBuildLocalizations/${f.id}`, { method: 'PATCH', body: JSON.stringify({ data: { type: 'betaBuildLocalizations', id: f.id, attributes: { whatsNew: tekst } } }) });
    } else {
      await asc('/v1/betaBuildLocalizations', { method: 'POST', body: JSON.stringify({ data: { type: 'betaBuildLocalizations', attributes: { locale, whatsNew: tekst }, relationships: { build: { data: { type: 'builds', id: build.id } } } } }) });
    }
    return locale;
  };
  const satt = [];
  try {
    satt.push(await sett('no'));
  } catch (e) {
    console.log(`Kunne ikke sette norsk tekst (${e.message}). Prøver en-US.`);
    satt.push(await sett('en-US'));
  }
  // Andre lokaliseringer bygget har (f.eks. en-US), så ingen testere ser et tomt felt.
  for (const l of lok) {
    if (satt.includes(l.attributes.locale)) continue;
    try { satt.push(await sett(l.attributes.locale)); } catch (e) { console.log(`Hoppet over ${l.attributes.locale}: ${e.message}`); }
  }
  return satt;
}

// Byggene
const args = process.argv.slice(2);
const bare = args.includes('--bare-tekst');
const rest = args.filter((a) => a !== '--bare-tekst');
const bygg = bare
  ? [{ bundle: rest[0] ?? E.BUNDLE_ID, plattform: E.PLATTFORM || 'IOS', bygg: E.BUILD ?? '' }]
  : rest.length
    ? rest.map((f) => JSON.parse(readFileSync(f, 'utf8')))
    : [{ bundle: E.BUNDLE_ID, plattform: E.PLATTFORM || 'IOS', versjon: E.VERSJON, bygg: E.BUILD }];
if (!bygg.length || bygg.some((b) => !b.bundle || (!bare && !b.bygg))) {
  console.error('Mangler bundle-id eller byggnummer. Se toppen av scripts/testflight/hva-er-nytt.mjs.');
  process.exit(1);
}

if (bare) {
  console.log(await lagTekstFor(bygg[0]));
  process.exit(0);
}

if (!nokkel().ok) {
  advarsel('Mangler ASC_KEY_ID, ASC_ISSUER_ID eller ASC_KEY_P8. Hopper over «Hva du kan teste».');
  process.exit(0);
}
const asc = lagAsc();
const frist = Date.now() + WAIT_MIN * 60_000;
let feil = false;
for (const b of bygg) {
  const navn = b.navn ?? oppsett(b)?.navn ?? b.bundle;
  try {
    const tekst = await lagTekstFor(b);
    summary(`\n### Hva du kan teste: ${navn} ${b.versjon ?? ''} (${b.bygg})\n\n\`\`\`\n${tekst}\n\`\`\``);
    const app = await finnApp(asc, b.bundle);
    if (!app) throw new Error(`fant ingen app med bundle-id ${b.bundle} i App Store Connect`);
    const build = await ventPaaBygg(asc, app.id, b, frist);
    if (!build) throw new Error(`fant ikke bygg ${b.bygg} i App Store Connect innen ${WAIT_MIN} minutter`);
    const satt = await settTekst(asc, build, tekst);
    summary(`Satt for ${satt.join(', ')}.`);
  } catch (e) {
    feil = true;
    advarsel(`${navn} (${b.bygg}): ${e.message}`);
    summary(`Kunne ikke sette «Hva du kan teste» for ${navn}: ${e.message}`);
  }
}
process.exit(feil ? 1 : 0);
