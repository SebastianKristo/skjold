#!/usr/bin/env node
// Lager katalog.json for Skjold Torget (app-butikken for Android).
//
//   node butikk/katalog/lag-katalog.mjs <ut-mappe>
//
// Leser butikk/apper.json, finner APK-en til hver app i utgivelsene på GitHub, og skriver <ut-mappe>/katalog.json og
// ikonene (<ut-mappe>/ikon-<navn>.png). Arbeidsflyten .github/workflows/butikk-katalog.yml legger dem i «butikk-latest».
//
// Pakkenavn, versionCode og versjon leses fra selve APK-en med aapt2, og sertifikatet med apksigner (Android SDK på
// runneren, ANDROID_HOME). Uten SDK brukes byggnummeret i tittelen («bygg N»). SHA-256 regnes ut fra fila.
// En APK som er lik den i forrige katalog (samme fil-id og tidspunkt), lastes ikke ned på nytt.
//
// Trenger gh (GitHub-API-et, med GH_TOKEN) og curl, som på GitHub-runnerne. GITHUB_REPOSITORY: standard SebastianKristo/skjold.
import { arkiver, endringslogg, importer } from './arkiv.mjs';
import { historikk } from './lib.mjs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  appendFileSync, closeSync, copyFileSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  byggFraTittel, kanGjenbrukes, kommer, lesBadging, lesSertifikat, oppforing, sjekkApper, velgFil, velgUtgivelse,
} from './lib.mjs';

const lagre = process.env.TORGET_ARKIV === '1';
const HER = dirname(fileURLToPath(import.meta.url));
const BUTIKK = join(HER, '..');
const REPO = process.env.GITHUB_REPOSITORY || 'SebastianKristo/skjold';
const UTGIVELSE = 'butikk-latest';
const UT = process.argv[2] || join(tmpdir(), 'torget-katalog');

mkdirSync(UT, { recursive: true });

/** GET mot GitHub-API-et med gh (finnes på runnerne, og bruker GH_TOKEN). null ved 404. */
function api(sti) {
  try {
    return JSON.parse(execFileSync('gh', ['api', '-H', 'Accept: application/vnd.github+json', sti], {
      encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'],
    }));
  } catch (e) {
    if (/HTTP 404|Not Found/.test(String(e.stderr || '') + String(e.stdout || ''))) return null;
    throw new Error(`gh api ${sti} feilet: ${String(e.stderr || e.message).trim()}`);
  }
}

/** Utgivelsene i et repo (tagger slås opp direkte, prefikser med lista over de siste 100). */
const lister = new Map();
function utgivelserFor(app) {
  const repo = app.repo || REPO;
  if (!app.utgivelse.includes('*')) {
    const u = api(`repos/${repo}/releases/tags/${encodeURIComponent(app.utgivelse)}`);
    return u ? [u] : [];
  }
  if (!lister.has(repo)) lister.set(repo, api(`repos/${repo}/releases?per_page=100`) || []);
  return lister.get(repo);
}

function forrigeKatalog() {
  try {
    const tekst = execFileSync('gh', ['release', 'download', UTGIVELSE, '--repo', REPO, '--pattern', 'katalog.json', '--output', '-'], {
      encoding: 'utf8', maxBuffer: 8 << 20, stdio: ['ignore', 'pipe', 'ignore'],
    });
    const apper = JSON.parse(tekst).apper;
    if (!apper?.length) throw new Error('Forrige katalog er tom.');
    return new Map(apper.map((a) => [a.id, a]));
  } catch (e) {
    // Ikke publiser tom historikk ved en midlertidig feil.
    if (lagre) throw e;
    return new Map();
  }
}

function byggverktoy() {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  if (!sdk || !existsSync(join(sdk, 'build-tools'))) return null;
  const versjoner = readdirSync(join(sdk, 'build-tools')).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  if (!versjoner.length) return null;
  const bt = join(sdk, 'build-tools', versjoner.at(-1));
  return { aapt2: join(bt, 'aapt2'), apksigner: join(bt, 'apksigner') };
}

/** Last ned med curl (følger videresendingen til GitHubs lagring, prøver igjen ved nettfeil) og regn ut SHA-256. */
function lastNed(url, fil) {
  execFileSync('curl', ['-fsSL', '--retry', '3', '-o', fil, url], { stdio: ['ignore', 'inherit', 'inherit'] });
  return sjekksum(fil);
}

function sjekksum(fil) {
  const sha = createHash('sha256');
  const fd = openSync(fil, 'r');
  try {
    const buf = Buffer.alloc(1 << 20);
    let n;
    while ((n = readSync(fd, buf, 0, buf.length, null)) > 0) sha.update(buf.subarray(0, n));
  } finally {
    closeSync(fd);
  }
  return sha.digest('hex');
}

function lesApk(fil, verktoy) {
  if (!verktoy) return {};
  const badging = lesBadging(execFileSync(verktoy.aapt2, ['dump', 'badging', fil], { encoding: 'utf8', maxBuffer: 64 << 20 }));
  let sertifikat = null;
  try {
    sertifikat = lesSertifikat(execFileSync(verktoy.apksigner, ['verify', '--print-certs', fil], { encoding: 'utf8' }));
  } catch (e) {
    if (lagre) throw e;
    sertifikat = lesSertifikat(String(e.stdout || ''));
  }
  return { ...badging, sertifikat };
}

function oppsummer(linje) {
  console.log(linje);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, linje + '\n');
}

const apper = JSON.parse(readFileSync(join(BUTIKK, 'apper.json'), 'utf8'));
const feil = sjekkApper(apper);
if (feil.length) {
  for (const f of feil) console.error(`::error::apper.json: ${f}`);
  process.exit(1);
}

const forrige = forrigeKatalog();
const verktoy = byggverktoy();
if (!verktoy) console.log('::warning::Fant ikke Android SDK (ANDROID_HOME). Byggnummeret tas fra tittelen på utgivelsen.');
const midlertidig = join(tmpdir(), `torget-apk-${process.pid}`);
mkdirSync(midlertidig, { recursive: true });

const ut = [];
oppsummer('### Katalogen til Skjold Torget\n');
oppsummer('| App | Pakke | Byggnummer | Størrelse | Status |');
oppsummer('|---|---|---|---|---|');
for (const app of apper.apper) {
  const ikonFil = join(BUTIKK, 'ikoner', app.ikon);
  if (!existsSync(ikonFil)) throw new Error(`Mangler ikonet butikk/ikoner/${app.ikon}`);
  copyFileSync(ikonFil, join(UT, `ikon-${app.ikon}`));
  const ikonUrl = `https://github.com/${REPO}/releases/download/${UTGIVELSE}/ikon-${app.ikon}`;

  // Eldre enhetsapper finnes bare i den gamle kilden. Bruk den fram til første APK i skjold.
  const utgivelse = velgUtgivelse(utgivelserFor(app), app)
    ?? (app.reserveRepo ? velgUtgivelse(utgivelserFor({ ...app, repo: app.reserveRepo }), app) : null);
  const fil = utgivelse && velgFil(utgivelse, app);
  const gammel = forrige.get(app.id);
  if (!fil && gammel?.arkiv && gammel.pakke === app.pakke) {
    ut.push({ ...gammel, apk: gammel.arkiv });
    continue;
  }
  if (!fil) {
    ut.push(kommer(app, ikonUrl));
    oppsummer(`| ${app.navn} | \`${app.pakke}\` | – | – | kommer (fant ingen ${app.fil} i ${app.utgivelse}) |`);
    continue;
  }

  let info;
  let status;
  const apk = join(midlertidig, `${app.id}.apk`);
  if (kanGjenbrukes(gammel, fil) && gammel.pakke === app.pakke && (!lagre || gammel.arkiv)) {
    info = { versjonskode: gammel.versjonskode, versjon: gammel.versjon, sha256: gammel.sha256, sertifikat: gammel.sertifikat };
    status = 'uendret';
  } else {
    const sha256 = lastNed(fil.browser_download_url, apk);
    const lest = lesApk(apk, verktoy);

    if (lagre && (!lest.sertifikat || !lest.versjonskode || lest.pakke !== app.pakke)) {
      throw new Error(`Kan ikke verifisere ${app.navn}`);
    }
    if (lest.pakke && lest.pakke !== app.pakke) {
      console.log(`::warning::${fil.name} har pakkenavnet ${lest.pakke}, men apper.json sier ${app.pakke}. Appen står som «kommer».`);
      ut.push(kommer(app, ikonUrl));
      oppsummer(`| ${app.navn} | \`${app.pakke}\` | – | – | feil pakkenavn i APK-en (${lest.pakke}) |`);
      continue;
    }
    const versjonskode = lest.versjonskode ?? byggFraTittel(utgivelse.name);
    if (!versjonskode) {
      console.log(`::warning::Fant ikke byggnummeret til ${fil.name}. Appen står som «kommer».`);
      ut.push(kommer(app, ikonUrl));
      oppsummer(`| ${app.navn} | \`${app.pakke}\` | – | – | mangler byggnummer |`);
      continue;
    }
    info = { versjonskode, versjon: lest.versjon, sha256, sertifikat: lest.sertifikat };
    status = 'ny';
  }
  const ny = oppforing(app, { utgivelse, fil, info, ikonUrl });
  const lik = gammel?.sha256 === ny.sha256 && gammel.pakke === ny.pakke;
  ny.arkiv = lik && gammel.arkiv || (lagre ? arkiver(REPO, ny, apk, api) : null);
  ny.historikk = historikk(ny, gammel);
  if (lagre && !gammel?.arkiv && !ny.historikk.length) {
    try {
      ny.historikk = importer(REPO, ny, app.fil, midlertidig, api, sti => ({
        ...lesApk(sti, verktoy), sha256: sjekksum(sti), storrelse: statSync(sti).size,
      }));
    } catch (e) {
      console.warn(`Kunne ikke hente arkivet for ${app.navn}: ${e.message}`);
    }
  }
  ny.endringer = app.endringer?.[ny.versjonskode] || (lik && gammel.endringer) ||
    endringslogg(utgivelse, fil.browser_download_url.split('/').slice(3, 5).join('/'), api);
  ny.bilder = (app.bilder || []).map(sti => `https://raw.githubusercontent.com/${REPO}/main/${sti}`);
  ut.push(ny);
  const mb = (fil.size / 1e6).toFixed(1).replace('.', ',');
  oppsummer(`| ${app.navn} | \`${app.pakke}\` | ${info.versjonskode} | ${mb} MB | ${status} |`);
}
rmSync(midlertidig, { recursive: true, force: true });

// Sertifikatene: alle appene i dette repoet skal ha samme nøkkel. Si fra hvis ikke (bare i sammendraget).
const sertifikater = new Set(ut.filter((a) => a.sertifikat && !a.kommer).map((a) => a.sertifikat));
if (sertifikater.size > 1) {
  oppsummer(`\n**Merk:** appene er signert med ${sertifikater.size} forskjellige nøkler. Torget ber brukeren avinstallere én gang der nøkkelen ikke stemmer.`);
}

const katalog = { format: 1, laget: new Date().toISOString(), repo: REPO, apper: ut };
writeFileSync(join(UT, 'katalog.json'), JSON.stringify(katalog, null, 2) + '\n');
console.log(`Skrev ${join(UT, 'katalog.json')} med ${ut.length} apper.`);
