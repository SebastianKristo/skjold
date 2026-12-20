// Eget månedsarkiv. Filnavnet inneholder hele sjekksummen og overskrives aldri.
import { execFileSync } from 'node:child_process';
import { renameSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';

const arkivfiler = new Map();
export function arkiver(repo, app, fil, api) {
  const tagg = 'torget-arkiv-' + app.oppdatert.slice(0, 7);
  const navn = `${app.id}-${app.versjonskode}-${app.sha256}.apk`;
  const gh = (...args) => execFileSync('gh', ['release', ...args, '--repo', repo], { stdio: 'inherit' });
  if (!arkivfiler.has(tagg)) {
    const utgave = api(`repos/${repo}/releases/tags/${tagg}`);
    if (!utgave) gh('create', tagg, '--prerelease', '--latest=false', '--title', 'Torget · ' + tagg.slice(-7),
      '--notes', 'Tidligere Android-bygg for Skjold Torget.');
    arkivfiler.set(tagg, new Set((utgave?.assets || []).map(a => a.name)));
  }
  if (!arkivfiler.get(tagg).has(navn)) {
    const sti = join(dirname(fil), navn);
    renameSync(fil, sti);
    gh('upload', tagg, sti);
    arkivfiler.get(tagg).add(navn);
  }
  return `https://github.com/${repo}/releases/download/${tagg}/${navn}`;
}

export function endringslogg(utgivelse, repo, api) {
  const tekst = utgivelse.body || '';
  const sha = /Bygget fra ([a-f0-9]{7,40})\b/i.exec(tekst)?.[1];
  if (!sha) return tekst.split(/\r?\n/)[0].slice(0, 500);
  try {
    const melding = api(`repos/${repo}/commits/${sha}`)?.commit?.message;
    return melding?.split('\n')[0].replace(/ \(#\d+\)$/, '') || '';
  } catch {
    return '';
  }
}

/** Hent bare publiserbare bygg fra vellykkede kjøringer på hovedgrenen. */
export function kandidater(artefakter, app, filnavn) {
  const felles = { kalender: 'Skjoldlab', huske: 'Skjoldlab', 'media-tv': 'SkjoldMedia' };
  const navn = felles[app.id] || filnavn.replace(/\.apk$/, '');
  return artefakter.filter(a => !a.expired && a.workflow_run?.head_branch === 'main' &&
    a.name.startsWith(navn + '-android-') && Date.parse(a.created_at) < Date.parse(app.oppdatert))
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, 4);
}

let artefakter;
export function importer(repo, app, filnavn, mappe, api, lesApk) {
  if (app.selv || filnavn.includes('*')) return [];
  artefakter ??= [1, 2, 3].flatMap(side =>
    api(`repos/${repo}/actions/artifacts?per_page=100&page=${side}`)?.artifacts || []);
  const bygg = [];
  for (const a of kandidater(artefakter, app, filnavn)) {
    const id = a.workflow_run.id;
    const jobb = api(`repos/${repo}/actions/runs/${id}`);
    if (jobb?.event !== 'push' || jobb.head_branch !== 'main' || jobb.conclusion !== 'success' ||
        jobb.head_repository?.full_name !== repo || jobb.head_sha !== a.workflow_run.head_sha) continue;
    const ut = join(mappe, String(a.id), app.id);
    try {
      execFileSync('gh', ['run', 'download', String(id), '--repo', repo, '--name', a.name, '--dir', ut]);
      const sti = join(ut, filnavn);
      const info = lesApk(sti);
      if (info.pakke !== app.pakke || info.sertifikat !== app.sertifikat ||
          !(info.versjonskode > 0 && info.versjonskode < app.versjonskode) ||
          bygg.some(b => b.versjonskode === info.versjonskode)) continue;
      const rad = {
        versjon: info.versjon || String(info.versjonskode), versjonskode: info.versjonskode,
        sertifikat: info.sertifikat, sha256: info.sha256, storrelse: info.storrelse, oppdatert: a.created_at,
        endringer: jobb.display_title?.replace(/ \(#\d+\)$/, '') || '',
      };
      rad.apk = arkiver(repo, { ...rad, id: app.id }, sti, api);
      bygg.push(rad);
      if (bygg.length === 2) break;
    } catch (e) {
      console.warn(`Kunne ikke hente tidligere bygg av ${app.navn} fra kjøring ${id}: ${e.message}`);
    } finally {
      rmSync(ut, { recursive: true, force: true });
    }
  }
  return bygg;
}
