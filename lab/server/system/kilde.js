// Hvor Skjoldlab henter oppdateringene sine: koden, utgivelsene (APK, DMG, IPA) og endringsloggen.
//
// Fra 11.12.2026 ligger Skjoldlab i samle-repoet SebastianKristo/skjold, i mappa lab/, med tagger som lab-v5.10.8.
// Før det lå den i SebastianKristo/torskenes-verden, på toppnivå, med tagger som v5.10.7. Den brukes som reserve når
// skjold ikke har noen utgivelse for appen ennå, så installerte apper ikke mister oppdateringer i overgangen.
//
// Miljø (alt valgfritt):
//   UPDATE_REPO        eier/repo. Standard SebastianKristo/skjold. Satt til et annet repo: ingen reserve.
//   UPDATE_SUBDIR      mappa Skjoldlab ligger i. Standard lab for skjold, ellers toppnivå.
//   UPDATE_TAG_PREFIX  starten på taggene. Standard lab-v for skjold, ellers v.
// Det samme leser updateren (deploy/updater/updater.sh). Ingenting her kommer fra forespørsler.
export const SKJOLD_REPO = 'SebastianKristo/skjold';
export const GAMMEL_REPO = 'SebastianKristo/torskenes-verden';
const REPO_RE = /^[\w.-]+\/[\w.-]+$/;
const SUBDIR_RE = /^[\w-][\w.-]{0,40}$/;
const PREFIX_RE = /^[\w.-]{1,20}$/;

/** → {repo, subdir, tagPrefix, changelog} */
export function kilde(env = process.env) {
  const repo = REPO_RE.test(env.UPDATE_REPO ?? '') ? env.UPDATE_REPO : SKJOLD_REPO;
  const skjold = repo.toLowerCase() === SKJOLD_REPO.toLowerCase();
  // Tom = standard (lab i skjold, toppnivå ellers), som i updater.sh.
  const subdir = SUBDIR_RE.test(env.UPDATE_SUBDIR ?? '') ? env.UPDATE_SUBDIR : (skjold ? 'lab' : '');
  const tagPrefix = env.UPDATE_TAG_PREFIX && PREFIX_RE.test(env.UPDATE_TAG_PREFIX) ? env.UPDATE_TAG_PREFIX : (skjold ? 'lab-v' : 'v');
  return { repo, subdir, tagPrefix, changelog: subdir ? `${subdir}/CHANGELOG.md` : 'CHANGELOG.md' };
}

/** Det gamle repoet, slik det var før flyttingen. */
export const gammelKilde = () => ({ repo: GAMMEL_REPO, subdir: '', tagPrefix: 'v', changelog: 'CHANGELOG.md' });

/** Kildene for utgivelser, i rekkefølge: hovedkilden, så reserven (bare når hovedkilden er skjold). */
export function kilder(env = process.env) {
  const k = kilde(env);
  return k.repo.toLowerCase() === SKJOLD_REPO.toLowerCase() ? [k, gammelKilde()] : [k];
}

/** Taggen hører til Skjoldlab i denne kilden (lab-v5.10.8 i skjold, v5.10.7 i torskenes-verden). */
export const erVaarTagg = (k, tag) => typeof tag === 'string' && tag.startsWith(k.tagPrefix) && /^\d/.test(tag.slice(k.tagPrefix.length));

/** Adressen til en fil i repoet ved en tagg eller commit, f.eks. CHANGELOG.md. */
export const rawUrl = (k, ref, fil) => `https://raw.githubusercontent.com/${k.repo}/${encodeURIComponent(ref)}/${k.subdir ? `${k.subdir}/` : ''}${fil}`;
