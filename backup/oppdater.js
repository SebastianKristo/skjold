#!/usr/bin/env node
// Skjold Backup · oppdatering i LXC-en (knappen i GUI-et og «update-backup-gui»)
//
//   1. Finn siste commit som endret backup/ i SebastianKristo/skjold. GitHub-API-et først; er det sperret
//      (60 kall i timen uten nøkkel), brukes commit-feeden (.atom), og til slutt git sin egen ref-liste. Det hentes
//      alltid fra en kjent commit (sha), aldri «main», så raw-cachen ikke kan gi gamle eller blandede filer.
//   2. Last ned alle filene i files.txt til en egen mappe, og sjekk dem (server.js må kunne leses av Node).
//   3. Bytt filene (de gamle tas vare på i .forrige/), skriv VERSION (commit, dato, melding), start tjenesten på nytt.
//   4. Sjekk at den nye versjonen svarer på /api/health med riktig commit. Hvis ikke: legg tilbake de gamle filene.
//
//   node oppdater.js            oppdater til siste versjon
//   node oppdater.js --sjekk    vis bare hva som er nyeste
//   node oppdater.js <sha>      installer en bestemt commit
//   BRANCH=main GITHUB_TOKEN=…  (valgfritt) gren og nøkkel mot sperren
'use strict';
const fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');

const REPO = 'SebastianKristo/skjold', STI = 'backup';
const UA = { 'User-Agent': 'skjold-backup-oppdaterer' };

async function hentTekst(fetchFn, url, headers = {}) {
  const r = await fetchFn(url, { headers: { ...UA, ...headers }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw Object.assign(new Error(`${new URL(url).host} svarte ${r.status}`), { status: r.status });
  return r.text();
}

// Gir { sha, dato, melding, kilde, commits } for siste commit som endret backup/.
async function finnCommit({ branch = 'main', fetchFn = fetch, token = process.env.GITHUB_TOKEN } = {}) {
  const feil = [];
  try {
    const h = { Accept: 'application/vnd.github+json', ...(token ? { Authorization: 'Bearer ' + token } : {}) };
    const list = JSON.parse(await hentTekst(fetchFn, `https://api.github.com/repos/${REPO}/commits?sha=${encodeURIComponent(branch)}&path=${STI}&per_page=30`, h));
    if (Array.isArray(list) && list[0] && /^[0-9a-f]{40}$/.test(list[0].sha))
      return { sha: list[0].sha, dato: list[0].commit.committer.date, melding: list[0].commit.message.split('\n')[0], kilde: 'api',
        commits: list.map(x => ({ sha: x.sha, dato: x.commit.committer.date, melding: x.commit.message.split('\n')[0] })) };
  } catch (e) { feil.push('API: ' + e.message) }
  try {
    // Commit-feeden har ikke samme sperre som API-et, og kan filtreres på mappe.
    const xml = await hentTekst(fetchFn, `https://github.com/${REPO}/commits/${encodeURIComponent(branch)}/${STI}.atom`);
    const commits = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(m => {
      const e = m[1], sha = (/Commit\/([0-9a-f]{40})/.exec(e) || [])[1], dato = (/<updated>([^<]+)<\/updated>/.exec(e) || [])[1];
      const melding = ((/<title>\s*([\s\S]*?)\s*<\/title>/.exec(e) || [])[1] || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
      return sha ? { sha, dato, melding } : null;
    }).filter(Boolean);
    if (commits.length) return { ...commits[0], kilde: 'feed', commits };
    feil.push('feed: ingen commits');
  } catch (e) { feil.push('feed: ' + e.message) }
  try {
    // git sin ref-liste: gir siste commit på grenen (hele repoet), uten dato.
    const t = await hentTekst(fetchFn, `https://github.com/${REPO}.git/info/refs?service=git-upload-pack`);
    const m = new RegExp('([0-9a-f]{40}) refs/heads/' + branch.replace(/[^\w./-]/g, '') + '(?:\\s|\\0|$)').exec(t);
    if (m) return { sha: m[1], dato: null, melding: '', kilde: 'git', commits: [{ sha: m[1], dato: null, melding: '' }] };
    feil.push('git: fant ikke grenen ' + branch);
  } catch (e) { feil.push('git: ' + e.message) }
  throw new Error('Fant ikke siste commit på GitHub (' + feil.join('; ') + ')');
}

// Leser VERSION: ny form er JSON { sha, dato, melding }, gammel form er bare sha-en.
function lesVersjon(dir) {
  let t = ''; try { t = fs.readFileSync(path.join(dir, 'VERSION'), 'utf8').trim() } catch (e) { return { sha: '', dato: null, melding: '' } }
  try { const j = JSON.parse(t); if (j && typeof j === 'object') return { sha: String(j.sha || ''), dato: j.dato || null, melding: j.melding || '', kilde: j.kilde || '', installert: j.installert || null } } catch (e) {}
  return { sha: /^[0-9a-f]{7,40}$/.test(t) ? t : '', dato: null, melding: '' };
}

const RESERVE_LISTE = 'server.js store.js mirror.js auth.js cloud.js skjold-cloud-status.js skjold-login.js steder.js reserve.js reserve-leder.js tjenester.js skjold-tjenestetoken.js drive-disker.js appvelger.js lesetilgang.js jobb.js utpressing.js bekreft.js trygg-url.js oppdater.js videresend.js gjenopprettingstest.js arkivsjekk.js kryss.js friskhet.js public/index.html public/ambient.html public/icon.svg public/icon-180.png public/vendor/lucide.min.js public/vendor/qrcode.js';

// Laster ned alle filene for en commit til mappa ny/. Gir fillista.
async function lastNed({ sha, ny, fetchFn = fetch }) {
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error('Ugyldig commit');
  const raw = `https://raw.githubusercontent.com/${REPO}/${sha}/${STI}`;
  const liste = await hentTekst(fetchFn, raw + '/files.txt').then(t => t.split(/\s+/).filter(Boolean), () => RESERVE_LISTE.split(' '));
  for (const f of liste) if (f.startsWith('/') || f.split('/').includes('..') || !/^[\w./-]+$/.test(f)) throw new Error('Ugyldig filnavn i files.txt: ' + f);
  fs.rmSync(ny, { recursive: true, force: true }); fs.mkdirSync(ny, { recursive: true });
  // Flere samtidig, men ikke alle på en gang.
  const kø = [...liste], feil = [];
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (kø.length) {
      const f = kø.shift();
      try {
        const r = await fetchFn(`${raw}/${f}`, { headers: UA, signal: AbortSignal.timeout(60000) });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const b = Buffer.from(await r.arrayBuffer()); if (!b.length) throw new Error('tom fil');
        fs.mkdirSync(path.dirname(path.join(ny, f)), { recursive: true }); fs.writeFileSync(path.join(ny, f), b);
      } catch (e) { feil.push(`${f}: ${e.message}`) }
    }
  }));
  if (feil.length) throw new Error('Fikk ikke lastet ned alle filene (' + feil.slice(0, 3).join('; ') + '). Ingenting er endret.');
  fs.writeFileSync(path.join(ny, 'files.txt'), liste.join('\n') + '\n');
  return liste;
}

// Bytter filene i dir med de i ny/. De gamle legges i dir/.forrige/ (data/ røres aldri).
function bytt({ dir, ny, liste }) {
  const forrige = path.join(dir, '.forrige'); fs.rmSync(forrige, { recursive: true, force: true }); fs.mkdirSync(forrige, { recursive: true });
  for (const f of [...liste, 'VERSION', 'files.txt']) {
    const gml = path.join(dir, f);
    if (fs.existsSync(gml)) { fs.mkdirSync(path.dirname(path.join(forrige, f)), { recursive: true }); fs.copyFileSync(gml, path.join(forrige, f)) }
  }
  fs.writeFileSync(path.join(forrige, '.liste'), JSON.stringify([...liste, 'VERSION', 'files.txt']));
  for (const f of [...liste, 'files.txt']) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.copyFileSync(path.join(ny, f), path.join(dir, f) + '.ny'); fs.renameSync(path.join(dir, f) + '.ny', path.join(dir, f)) }
}
function tilbake(dir) {
  const forrige = path.join(dir, '.forrige'); let liste;
  try { liste = JSON.parse(fs.readFileSync(path.join(forrige, '.liste'), 'utf8')) } catch (e) { throw new Error('Fant ingen forrige versjon å gå tilbake til') }
  for (const f of liste) { const k = path.join(forrige, f); if (fs.existsSync(k)) { fs.copyFileSync(k, path.join(dir, f) + '.ny'); fs.renameSync(path.join(dir, f) + '.ny', path.join(dir, f)) } }
}

// Hele oppdateringen. restart() og helse() kan byttes ut i testene.
async function oppdater({ dir = path.join(__dirname), branch = process.env.BRANCH || 'main', sha: ønsket, fetchFn = fetch, restart, helse, logg = console.log, vent = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  const nå = lesVersjon(dir);
  const c = ønsket ? { sha: ønsket, dato: null, melding: '', kilde: 'valgt' } : await finnCommit({ branch, fetchFn });
  logg(`✓ Nyeste versjon: ${c.sha.slice(0, 7)}${c.dato ? ' fra ' + c.dato.slice(0, 10) : ''}${c.melding ? ' «' + c.melding + '»' : ''} (fant den via ${c.kilde})`);
  if (!ønsket && nå.sha === c.sha) { logg('✓ Skjold Backup er allerede oppdatert'); return { endret: false, sha: c.sha } }
  const ny = path.join(dir, '.ny');
  const liste = await lastNed({ sha: c.sha, ny, fetchFn });
  try { execFileSync(process.execPath, ['--check', path.join(ny, 'server.js')], { stdio: 'pipe' }) } catch (e) { throw new Error('server.js i den nye versjonen kan ikke leses. Ingenting er endret.') }
  logg(`✓ Lastet ned ${liste.length} filer`);
  bytt({ dir, ny, liste });
  fs.writeFileSync(path.join(dir, 'VERSION'), JSON.stringify({ sha: c.sha, dato: c.dato, melding: c.melding, kilde: c.kilde, installert: new Date().toISOString() }));
  fs.rmSync(ny, { recursive: true, force: true });
  logg('✓ Filene er byttet. Starter Skjold Backup på nytt …');
  await restart();
  for (let i = 0; i < 30; i++) {
    await vent(1000);
    const h = await helse().catch(() => null);
    if (h && h.ok && h.build && c.sha.startsWith(h.build)) { logg(`✓ Skjold Backup ${h.version} (${h.build}) svarer`); return { endret: true, sha: c.sha } }
  }
  logg('✗ Den nye versjonen svarte ikke. Legger tilbake den forrige …');
  tilbake(dir); await restart();
  throw new Error('Oppdateringen ble rullet tilbake: den nye versjonen startet ikke. Se journalctl -u backup-gui.');
}

// Skallet som ligger i /usr/local/bin/update-backup-gui. Peker alltid hit, så oppdateringen alltid kommer fra
// skjold-repoet (eldre installasjoner hadde et skript som hentet fra et annet repo).
const SKALL = `#!/bin/sh
# Skjold Backup: oppdater til siste versjon (skrevet av Skjold Backup selv, se /opt/backup-gui/oppdater.js)
exec /usr/bin/env node /opt/backup-gui/oppdater.js "$@"
`;

module.exports = { finnCommit, lesVersjon, lastNed, bytt, tilbake, oppdater, SKALL, REPO };

if (require.main === module) {
  const arg = process.argv[2] || '', port = process.env.PORT || 8090;
  (async () => {
    if (arg === '--sjekk') { const c = await finnCommit({ branch: process.env.BRANCH || 'main' }); const v = lesVersjon(__dirname); console.log(JSON.stringify({ installert: v, nyeste: { sha: c.sha, dato: c.dato, melding: c.melding, kilde: c.kilde } }, null, 2)); return }
    if (arg === '--tilbake') { tilbake(__dirname); execFileSync('systemctl', ['restart', 'backup-gui']); console.log('✓ Forrige versjon er lagt tilbake'); return }
    await oppdater({
      sha: /^[0-9a-f]{40}$/.test(arg) ? arg : undefined,
      restart: async () => execFileSync('systemctl', ['restart', 'backup-gui'], { stdio: 'inherit' }),
      helse: async () => (await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(3000) })).json(),
    });
    console.log(`${new Date().toISOString()} oppdatering ferdig`);
  })().catch(e => { console.error('✗ ' + e.message); process.exit(1) });
}
