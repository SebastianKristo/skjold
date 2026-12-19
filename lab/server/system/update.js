// Oppdater systemet fra appen (Innstillinger → System → Oppdatering). Montert under /api/system/update.
//
// Hovedserveren har IKKE Docker-tilgang. Selve jobben gjøres av den lille updater-containeren (deploy/updater), som
// har Docker-socketen. De snakker bare via filer i data/update/:
//   request.json   skrevet her: {id, requestedBy, at} (oppdatering) eller {id, requestedBy, at, action:'rollback'}.
//                  Ingen repo, branch, sha eller kommando – updateren bestemmer det selv.
//   status.json    skrevet av updateren: {id, state, step, action, startedAt, finishedAt, error, sha, version}
//   history.json   skrevet av updateren: {entries:[{sha, version, at}]} (vellykkede installasjoner, nyeste først). Ved rollback
//                  laster updateren ned entries[1].sha. Serveren leser bare versjonene herfra (for «Gjenopprett 2.3.1»).
//   log.txt        updaterens logg for siste kjøring
//   heartbeat      updaterens tidsstempel (sekunder), skrives hvert 5. s
//   installed.json {sha, version, at} etter en vellykket oppdatering
//
// Tilgang: alt krever admin. GET virker også med app-token (appene viser versjonen). Å starte en oppdatering krever
// passordet på nytt, og enten økt i nettleseren eller (prompt 30) et admin-app-token med finance:write eller bredere.
// Samme sperre mot gjentatte forsøk som innloggingen (429). Databasen kopieres til data/backups/pre-update-*.db før
// forespørselen skrives, også ved rollback – men den gjenopprettes ikke automatisk (data-migreringer går bare fremover).
//
// Prompt 30 (SERVER30), claude-code-oppdatering-mobil.md:
//   GET  /api/system/version          → {current, latest, notes[], publishedAt, updateAvailable}
//   GET  /api/system/update/status    → {state, step, action, error, steps:[{key, label, state}], pct, running, id, version}
//        steps: download | backup | install | restart, state: pending | active | done | failed. pct er grove anslag.
//   GET/PUT /api/system/update/settings {auto_update (av), notify_updates (på)} → samme form
//   POST /api/system/update/rollback {password} → {ok, id, backup, target:{version}}  (409 uten tidligere versjon)
//   Bakgrunn: ny versjon sjekkes hver 6. time. Er notify_updates på og versjonen ikke varslet før, sendes realtime
//   «system-update-available» (med title/body for push) til administratorene. auto_update: kl. 03:30–03:40 Europe/Oslo
//   (etter nattlig backup kl. 03:00) skrives en vanlig forespørsel hvis ny versjon finnes og updateren er tilgjengelig.
//
// Prompt 31 (SERVER31), claude-code-system-oppdatering-nordlys.md – Nordlys OS:
//   Brukervalget require_password (av) i /settings. POST /start og /rollback krever fortsatt admin (økt eller admin-token
//   med finance:write), men passord BARE når require_password er på: {password} eller {reauthToken} fra
//   POST /api/auth/reauth (engangstoken, 5 min, bundet til brukeren – for Face ID/fingeravtrykk i appene).
//   Endring av bryteren logges (console + kv update_audit, vises som settingsLog i GET /).
//   GET /api/system/version: + name 'Nordlys OS', codename 'Nordlys', tagline, sizeBytes (release-tarball fra GitHub
//   eller null), notes uten tomme punkter («**Kalender:**» med underpunkter blir «Kalender: a. b.», uten dem hoppes det over).
//   Varsel om ny versjon: «Nordlys 4.22 er klar» (realtime + notifyUser til administratorene: Web Push og kø).
//
// Prompt 46 (SERVER46), claude-code-oppdatering-henger-55.md – «står fast på 55 %» (55 % = steget building):
//   Rotårsak (se også deploy/updater/updater.sh): bygget hadde ikke tidsavbrudd, en updater som døde midt i jobben (OOM/omstart)
//   ble stående i en omstartsløkke på en gammel mappe-lås, og serveren stolte blindt på status.json: state «building» betydde
//   «pågår» for alltid (409 på ny start) selv uten hjerteslag, så eneste vei ut var omstart fra Proxmox.
//   Nå: status har en vakt (watchdog46): ingen fremgang på 3 min (progressAt/stuckSince fra updateren, eller hjerteslaget borte i
//   1 min) → stuck:true med stuckMessage «Oppdateringen står fast på Bygger (4 min uten fremgang)», cause/glimt (OOM, full disk,
//   nett) og actions ['retry','abort','log']. Nye ruter (samme tilgang som /start; serveren skriver BARE {id, requestedBy, at, action}):
//   POST /retry  – kjører jobb: {action:'retry'} (updateren stopper steget og kjører det på nytt). Feilet jobb: ny vanlig start.
//   POST /abort  – kjører jobb: {action:'abort'} (stopp; updateren blir på/går tilbake til forrige versjon). Updateren svarer ikke:
//                  jobben merkes som avbrutt her (kv update_abandoned), så appen aldri blir stående på en gammel prosent.
//   POST /prune  – {action:'prune'}: updateren rydder dinglende bilder og gammel byggcache (aldri volumer). Status i prune.
//   GET  /resources → {diskFreeMb, needDiskMb, ramFreeMb, needRamMb, ok, low:[…]} (sjekkes også før /start: 409 code low_disk).
//   Backupen før oppdateringen har 5 min tidsavbrudd.
import { tjeneste } from './tjenesteoppdatering.js';
import { Hono } from 'hono';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, statfsSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { config } from '../config.js';
import { db, kv, OWNER } from '../db.js';
import { sessionUser, isAdmin, checkPassword, clientIp, loginBlocked, loginFailed, loginSucceeded } from '../auth/session.js';
import { bearerOk } from '../finans/routes.js';
import { broadcast } from '../realtime.js';
import { listUsers } from '../auth/session.js';
import { consumeReauth } from '../auth/reauth.js';
import { notifyUser } from '../notify.js';
import { registerJob } from '../jobs/index.js';
import { kilde, erVaarTagg, rawUrl, SKJOLD_REPO } from './kilde.js';

// Prompt 44: databaseskjemaet til denne versjonen (updateren leser linjen fra kildekoden og lagrer den i historikken).
// Migreringene er additive, så eldre kode tåler en nyere database ned til DB_COMPAT_MIN. Øk DB_SCHEMA når en migrering
// gjør at eldre versjoner IKKE kan bruke databasen, og sett DB_COMPAT_MIN til samme tall.
export const DB_SCHEMA = 44;
export const DB_COMPAT_MIN = 30;
export const OS_NAME = 'Nordlys OS', OS_CODENAME = 'Nordlys', OS_TAGLINE = 'Lys i mørket, kjørt hjemme.';
/** «4.22.0» → «Nordlys 4.22» */
export const shortName = (v) => `${OS_CODENAME}${v ? ' ' + String(v).split('.').slice(0, 2).join('.') : ''}`;

const DATA = resolve(config.dataDir);
const UPD = join(DATA, 'update');
const BACKUPS = join(DATA, 'backups');
const KEEP_BACKUPS = 5;
const BACKUP_TIMEOUT_MS = Math.max(1000, Number(process.env.BACKUP_TIMEOUT_MS ?? 300_000) || 300_000);
const HEARTBEAT_MAX_MS = 30_000;
const LATEST_TTL = 10 * 60_000;
const RUNNING = new Set(['downloading', 'building', 'restarting']);
// Bare til visning. Updateren leser sine egne UPDATE_REPO/UPDATE_SUBDIR/UPDATE_BRANCH og tar aldri imot noe herfra.
// Standard: SebastianKristo/skjold, mappa lab/ og tagger lab-v* (system/kilde.js).
const KILDE = kilde();
const REPO = KILDE.repo;
const BRANCH = /^[\w./-]+$/.test(process.env.UPDATE_BRANCH ?? '') && !process.env.UPDATE_BRANCH.includes('..') ? process.env.UPDATE_BRANCH : 'main';
const CHANGELOG = resolve(process.env.CHANGELOG_PATH || 'CHANGELOG.md');

let fetcher = (...a) => fetch(...a);
/** Bare for tester: bytt ut fetch (GitHub). */
export const _setFetch = (fn) => { fetcher = fn; latest = null; };

/* ---------------- CHANGELOG ---------------- */

export function compareVersions(a, b) {
  const pa = String(a ?? '').split('.').map((n) => parseInt(n, 10) || 0), pb = String(b ?? '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] ?? 0) - (pb[i] ?? 0); if (d) return Math.sign(d); }
  return 0;
}

const clean = (s) => s.replace(/\*\*|__|`/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').trim();

/** «## [4.20.0] – 19.10.2026 · tittel» + punktlister → [{version, date, title, items}]. */
// Prompt 31: et toppunkt som bare er en overskrift («**Kalender:**») er tomt alene. Underpunktene slås da sammen inn i det
// («Kalender: Nytt Nå/Neste-kort. Ukenummer i Måned.»); uten underpunkter hoppes det over.
// Prompt 36 (FEIL «Ingen endringsnotater»): overskriften kan være «## [4.28.0]», «## 4.28.0», «## v4.28.0 – 19.10.2026»,
// «## [v4.28.0] - 2026-10-19» (store/små bokstaver, valgfri v og dato). Underpunkter under et vanlig punkt flates ut
// («Kalender: …» når punktet har en kort fet innledning), tomme punkter og bare-overskrift-linjer hoppes over.
const headingOnly = (t) => /^[^.!?]{1,60}:$/.test(t);
const sentence = (t) => (/[.!?…]$/.test(t) ? t : t + '.');
const HEAD_RE = /^##\s*\[?\s*v?(\d+\.\d+\.\d+)\s*\]?\s*(?:[–—-]\s*([^·]*?))?\s*(?:·\s*(.*))?$/i;
const leadOf = (raw) => { const m = String(raw).match(/^\*\*([^*]{1,40}?)[.:]?\*\*/); return m ? m[1].replace(/[.:]+$/, '').trim() : null; };
export function parseChangelog(text) {
  const out = [];
  let cur = null, head = null, parent = null;
  const push = (t) => { if (cur.items.length < 60) cur.items.push(t.slice(0, 400)); };
  const flush = () => {
    if (!head) return;
    if (head.subs.length) push(`${head.text} ${head.subs.map(sentence).join(' ')}`);
    head = null;
  };
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const h = line.match(HEAD_RE);
    if (h) { if (cur) flush(); parent = null; cur = { version: h[1], date: (h[2] ?? '').trim() || null, title: (h[3] ?? '').trim() || null, items: [] }; out.push(cur); continue; }
    if (/^#{1,2}\s/.test(line)) { if (cur) flush(); cur = null; parent = null; continue; }
    if (!cur) continue;
    const it = line.match(/^[-*]\s+(.*)$/);
    if (it) {
      flush(); parent = null;
      const t = clean(it[1]);
      if (!t || /^[-–:.\s]*$/.test(t)) continue; // tomt punkt
      if (headingOnly(t)) { head = { text: t, subs: [] }; continue; }
      push(t);
      parent = { lead: leadOf(it[1].trim()) };
      continue;
    }
    const sub = line.match(/^\s+[-*]\s+(.*)$/);
    if (!sub) continue;
    const t = clean(sub[1]);
    if (!t || /^[-–:.\s]*$/.test(t) || headingOnly(t)) continue;
    if (head) head.subs.push(t);
    else if (parent) push(parent.lead ? `${parent.lead}: ${t}` : t);
  }
  if (cur) flush();
  return out;
}

export const newerSections = (sections, installed) => sections.filter((s) => !installed || compareVersions(s.version, installed) > 0);

function ownVersion() {
  try { return parseChangelog(readFileSync(CHANGELOG, 'utf8'))[0]?.version ?? null; } catch { return null; }
}

/* ---------------- Filer i data/update ---------------- */

const readJson = (name) => { try { return JSON.parse(readFileSync(join(UPD, name), 'utf8')); } catch { return null; } };

function heartbeatAge() {
  const f = join(UPD, 'heartbeat');
  try {
    const s = Number(String(readFileSync(f, 'utf8')).trim());
    const t = Number.isFinite(s) && s > 0 ? (s < 1e11 ? s * 1000 : s) : statSync(f).mtimeMs;
    return Date.now() - t;
  } catch { return Infinity; }
}
export const updaterAvailable = () => heartbeatAge() < HEARTBEAT_MAX_MS;

/* ---------------- Oppsettet: Proxmox, Unraid eller Docker ---------------- */

// Når updateren mangler, skal meldingen passe oppsettet. INSTALL_MODE (unraid | docker | proxmox) settes i Unraid-malen og
// vinner. Ellers: HOST_OS=Unraid (Unraid legger den på alle containere), eller SKJOLDLAB_IMAGE=ghcr (det ferdige imaget fra
// GitHub, satt i .github/workflows/lab-docker.yml i skjold) = Docker. Bygget fra kildekoden (Proxmox/compose) = proxmox, som før.
// Bare tekst til brukeren: ingenting her sendes til updateren.
// Imagene bygges i skjold (.github/workflows/lab-docker.yml). De gamle (ghcr.io/sebastiankristo/torskenes-verden og
// torskenes-verden-oppdaterer) oppdateres ikke etter flyttingen.
export const APP_IMAGE = 'ghcr.io/sebastiankristo/skjold/lab:latest';
export const UPDATER_IMAGE = 'ghcr.io/sebastiankristo/skjold/lab-oppdaterer:latest';
export const PROXMOX_UPDATE_CMD = `bash -c "$(curl -fsSL https://raw.githubusercontent.com/${SKJOLD_REPO}/main/lab/deploy/proxmox/update.sh)"`;
export function installMode(env = process.env) {
  const m = String(env.INSTALL_MODE ?? '').trim().toLowerCase();
  if (['unraid', 'docker', 'proxmox'].includes(m)) return m;
  if (/unraid/i.test(String(env.HOST_OS ?? ''))) return 'unraid';
  if (env.SKJOLDLAB_IMAGE === 'ghcr') return 'docker';
  return 'proxmox';
}
/** docker run for Skjold Oppdaterer. Datamappen leses fra containeren selv, så den alltid er den samme som Skjoldlab bruker. */
export function oppdatererCmd(name = 'skjoldlab') {
  const n = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}$/.test(String(name ?? '')) ? name : 'skjoldlab';
  return `docker run -d --name skjoldlab-oppdaterer --restart unless-stopped -v /var/run/docker.sock:/var/run/docker.sock `
    + `-v "$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Source}}{{end}}{{end}}' ${n})":/data `
    + `-e UPDATE_MODE=image -e TARGET_CONTAINER=${n} -e IMAGE=${APP_IMAGE} -e TZ=Europe/Oslo ${UPDATER_IMAGE}`;
}
/** → {mode, text, short, command, commandLabel, docs, restart}: hva brukeren gjør når «Oppdater nå» ikke er satt opp. */
export function setupHint(mode = installMode(), env = process.env) {
  if (mode === 'unraid') {
    return { mode, short: 'Check for updates i Docker-fanen på Unraid',
      text: 'Oppdatering fra appen er ikke satt opp på Unraid. Oppdater på Unraid: Docker-fanen → Check for updates → apply update. Eller sett opp Skjold Oppdaterer, så virker «Oppdater nå» (kommandoen under, eller malen skjoldlab-oppdaterer, se docs/flytt-til-unraid.md).',
      command: oppdatererCmd(env.HOST_CONTAINERNAME || 'skjoldlab'), commandLabel: 'Kjør i terminalen på Unraid', docs: 'docs/flytt-til-unraid.md',
      restart: 'Start skjoldlab-oppdaterer i Docker-fanen på Unraid.' };
  }
  if (mode === 'docker') {
    return { mode, short: 'Hent nytt image med docker pull',
      text: `Oppdatering fra appen er ikke satt opp. Hent nytt image (docker pull ${APP_IMAGE}) og lag containeren på nytt, eller sett opp Skjold Oppdaterer, så virker «Oppdater nå» (se docs/installasjon.md).`,
      command: oppdatererCmd(env.HOST_CONTAINERNAME || 'skjoldlab'), commandLabel: 'Skjold Oppdaterer (bytt skjoldlab med navnet på containeren)', docs: 'docs/installasjon.md',
      restart: 'Start containeren skjoldlab-oppdaterer (docker start skjoldlab-oppdaterer).' };
  }
  return { mode: 'proxmox', short: 'Kjør update.sh én gang fra Proxmox',
    text: 'Oppdatering fra appen er ikke satt opp. Kjør update.sh én gang fra Proxmox for å slå det på.',
    command: PROXMOX_UPDATE_CMD, commandLabel: 'Kjør på Proxmox-verten', docs: 'docs/installasjon.md',
    restart: 'Hjelper ikke det: «docker compose up -d updater» i LXC-en.' };
}
export const notSetUpMessage = () => setupHint().text;

export function readStatus() {
  const s = readJson('status.json');
  if (!s || typeof s !== 'object') return { state: 'idle' };
  const str = (v, n = 2000) => (typeof v === 'string' ? v.slice(0, n) : null);
  const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);
  const out = { id: str(s.id, 80), state: str(s.state, 20) || 'idle', step: str(s.step, 200), action: s.action === 'rollback' ? 'rollback' : 'update', startedAt: Number(s.startedAt) || null,
    finishedAt: Number(s.finishedAt) || null, error: str(s.error), sha: str(s.sha, 40), version: str(s.version, 20),
    // Prompt 46: fremdrift og vakt fra updateren (eldre updatere har ikke feltene).
    updatedAt: num(s.updatedAt), progressAt: num(s.progressAt), stuckSince: num(s.stuckSince), lastLine: str(s.lastLine, 200),
    code: /^[a-z_]{1,20}$/.test(String(s.code ?? '')) ? s.code : null, fromVersion: /^\d+\.\d+\.\d+$/.test(String(s.fromVersion ?? '')) ? s.fromVersion : null,
    attempt: num(s.attempt), resources: s.resources && typeof s.resources === 'object' ? { diskFreeMb: num(s.resources.diskFreeMb), ramFreeMb: num(s.resources.ramFreeMb) } : null };
  // Unraid-oppdatereren melder likt image som «failed» selv om hentingen gikk bra.
  // Behold jobb-ID-en så samme forespørsel ikke havner i kø igjen. Versjonssjekken
  // avgjør fortsatt om en nyere utgave på GitHub venter på å bli bygget.
  if (out.action === 'update' && out.state === 'failed' && out.code === 'up_to_date') {
    return { ...out, state: 'idle', step: null, error: null };
  }
  // Prompt 46: jobben ble avbrutt fra appen mens updateren ikke svarte → vises som avbrutt, ikke som en evig prosent.
  const ab = kv.get(OWNER, 'update_abandoned', null);
  if (ab?.id && ab.id === out.id && RUNNING.has(out.state)) {
    Object.assign(out, { state: 'failed', step: 'Avbrutt', code: 'abandoned', finishedAt: Number(ab.at) || Date.now(),
      error: 'Avbrutt fra appen fordi updateren ikke svarte. Den gamle versjonen kjører videre hvis den ikke var startet på nytt. Updateren starter vanligvis av seg selv igjen; prøv på nytt når den svarer.' });
  }
  return out;
}

/* ---------------- Prompt 46: vakt («står fast») ---------------- */

const STALL_MS = 180_000, HB_DOWN_MS = 60_000;
// Eldre updatere uten progressAt: så lenge kan et steg ta før det regnes som fast.
const OLD_MAX_MS = { downloading: 12 * 60_000, building: 25 * 60_000, restarting: 5 * 60_000 };
const STEP_LABEL = { downloading: 'Laster ned', building: 'Bygger', restarting: 'Starter på nytt' };
const CAUSES = {
  oom: 'Serveren gikk tom for minne under bygging.',
  disk_full: 'Disken på serveren ble full under byggingen.',
  low_disk: 'Det er for lite ledig plass på serveren.',
  low_ram: 'Det er for lite ledig minne på serveren.',
  network: 'Nettet falt ut eller GitHub svarte ikke.',
  timeout: 'Steget brukte lengre tid enn tillatt og ble stoppet.',
  updater_down: 'Updateren svarer ikke. Den startes vanligvis på nytt av Docker innen ett minutt.',
};
/** Gjetter årsaken ut fra loggen (samme mønstre som updateren). */
export function causeFromLog(text) {
  const t = String(text ?? '').split('\n').slice(-80).join('\n');
  if (/no space left on device|ENOSPC/i.test(t)) return 'disk_full';
  if (/out of memory|cannot allocate memory|ENOMEM|exit code: 137|signal: killed|OOMKilled|^.*Killed$/im.test(t)) return 'oom';
  if (/ETIMEDOUT|EAI_AGAIN|ENOTFOUND|ECONNRESET|Temporary failure resolving|Could not resolve|i\/o timeout|TLS handshake timeout|network is unreachable/i.test(t)) return 'network';
  return null;
}
const fmtMin = (ms) => Math.max(1, Math.round(ms / 60_000));
/** → {stuck, reason:'no_progress'|'updater_down'|null, since, forMs, message, cause, glimt, actions[], abortLabel} */
export function watchdog46(st, now = Date.now()) {
  const from = st.fromVersion ?? installed().version ?? null;
  const abortLabel = from ? `Avbryt og gå tilbake til ${String(from).split('.').slice(0, 2).join('.')}` : 'Avbryt og gå tilbake';
  const logCause = st.state === 'failed' || RUNNING.has(st.state) ? causeFromLog(readLog(80)) : null;
  const known = st.code && CAUSES[st.code] ? st.code : null;
  if (st.state === 'failed') {
    const cause = known ?? logCause;
    const actions = ['retry', 'log', ...(['low_disk', 'disk_full'].includes(cause) ? ['prune'] : [])];
    return { stuck: false, reason: null, since: null, forMs: 0, message: null, cause, glimt: cause ? CAUSES[cause] : null, actions, abortLabel };
  }
  if (!RUNNING.has(st.state)) return { stuck: false, reason: null, since: null, forMs: 0, message: null, cause: null, glimt: null, actions: [], abortLabel };
  const hb = heartbeatAge();
  const last = st.progressAt ?? st.updatedAt ?? st.startedAt ?? null;
  let reason = null, since = null;
  if (hb > HB_DOWN_MS) { reason = 'updater_down'; since = Number.isFinite(hb) ? now - hb : last; }
  else if (st.stuckSince) { reason = 'no_progress'; since = st.stuckSince; }
  else if (st.progressAt && now - st.progressAt > STALL_MS) { reason = 'no_progress'; since = st.progressAt + STALL_MS; }
  else if (!st.progressAt && st.startedAt && now - st.startedAt > (OLD_MAX_MS[st.state] ?? 25 * 60_000)) { reason = 'no_progress'; since = now; }
  if (!reason) return { stuck: false, reason: null, since: null, forMs: last ? Math.max(0, now - last) : 0, message: null, cause: null, glimt: null, actions: [], abortLabel };
  const forMs = Math.max(0, now - (last ?? since ?? now));
  const label = STEP_LABEL[st.state] ?? 'Oppdaterer';
  const cause = reason === 'updater_down' ? 'updater_down' : known ?? logCause;
  const message = reason === 'updater_down'
    ? `Oppdateringen står fast på ${label}: updateren svarer ikke${Number.isFinite(hb) ? ` (sist hørt for ${fmtMin(hb)} min siden)` : ''}`
    : `Oppdateringen står fast på ${label} (${fmtMin(forMs)} min uten fremgang)`;
  return { stuck: true, reason, since, forMs, message, cause, glimt: cause ? CAUSES[cause] : null, actions: ['retry', 'abort', 'log'], abortLabel };
}

/* ---------------- Prompt 46: ressurser ---------------- */

const NEED_DISK_MB = Math.max(0, Number(process.env.MIN_DISK_MB ?? 3072) || 0), NEED_RAM_MB = Math.max(0, Number(process.env.MIN_RAM_MB ?? 1024) || 0);
const fmtGb = (mb) => (mb / 1024).toFixed(1).replace('.', ',');
export function resources46() {
  let diskFreeMb = null, ramFreeMb = null;
  try { const f = statfsSync(DATA); diskFreeMb = Math.floor((Number(f.bavail) * Number(f.bsize)) / 1048576); } catch { /* ukjent */ }
  try { const m = readFileSync('/proc/meminfo', 'utf8').match(/^MemAvailable:\s+(\d+)/m); if (m) ramFreeMb = Math.floor(Number(m[1]) / 1024); } catch { /* ukjent */ }
  const low = [];
  if (diskFreeMb != null && diskFreeMb < NEED_DISK_MB) low.push('disk');
  if (ramFreeMb != null && ramFreeMb < NEED_RAM_MB) low.push('ram');
  const message = low.includes('disk') ? `Lite plass på serveren (${fmtGb(diskFreeMb)} GB ledig). Rydd gamle bilder?`
    : low.includes('ram') ? `Lite ledig minne på serveren (${fmtGb(ramFreeMb)} GB). Oppdateringen trenger minst ${fmtGb(NEED_RAM_MB)} GB.` : null;
  return { diskFreeMb, needDiskMb: NEED_DISK_MB, ramFreeMb, needRamMb: NEED_RAM_MB, ok: !low.length, low, message, canPrune: low.includes('disk') };
}
const pruneStatus = () => { const m = readJson('maint.json'); return m && m.action === 'prune' ? { id: typeof m.id === 'string' ? m.id.slice(0, 80) : null, state: m.state === 'done' ? 'done' : m.state === 'running' ? 'running' : 'unknown', at: Number(m.at) || null, freedMb: Number.isFinite(+m.freedMb) ? +m.freedMb : null, diskFreeMb: Number.isFinite(+m.diskFreeMb) ? +m.diskFreeMb : null } : null; };

// Fremdrift for banneret: fire steg og en grov prosent. Backupen tas av serveren før forespørselen skrives, så den er
// ferdig når updateren begynner å installere.
const STEP_KEYS = [['download', 'Laster ned'], ['backup', 'Tar backup før oppdatering'], ['install', 'Installerer på hjemmeserveren'], ['restart', 'Starter tjenestene på nytt']];
const STATE_AT = { queued: [0, 3], downloading: [0, 15], building: [2, 55], restarting: [3, 85] };
export function progressOf(status, pending = false) {
  let state = status.state;
  if (pending) state = 'queued';
  const done = state === 'done';
  let at = STATE_AT[state]?.[0] ?? (done ? 4 : -1);
  if (state === 'failed') {
    // Hvor stoppet det? Gjettes fra steg-teksten.
    const t = String(status.step ?? '') + ' ' + String(status.error ?? '');
    at = /start/i.test(t) && !/laster|nedlast|github/i.test(t) ? 3 : /bygg|build|kopier|pakke/i.test(t) ? 2 : 0;
  }
  const steps = STEP_KEYS.map(([key, label], i) => ({ key, label,
    state: done || i < at ? 'done' : i === at ? (state === 'failed' ? 'failed' : 'active') : 'pending' }));
  const pct = done ? 100 : state === 'failed' ? (STATE_AT[['downloading', 'downloading', 'building', 'restarting'][at]]?.[1] ?? 0) : STATE_AT[state]?.[1] ?? 0;
  return { steps, pct };
}

function readLog(lines) {
  let t;
  try { t = readFileSync(join(UPD, 'log.txt'), 'utf8'); } catch { return ''; }
  return lines ? t.split('\n').slice(-lines - 1).join('\n') : t;
}

// Venter updateren på å plukke opp en forespørsel vi allerede har skrevet? (Den sjekker hvert 5. s.)
// Prompt 46: bare ekte oppdateringer/tilbakerullinger – retry/abort/prune er kontrollforespørsler.
// Prompt 51 (OPS51): 'promote' (bytt til versjonen i staging) og 'rollback-image' (forrige image) starter også os på nytt.
const UPDATE_ACTIONS = new Set([undefined, null, 'update', 'rollback', 'promote', 'rollback-image']);
function pendingRequest(status) {
  const r = readJson('request.json');
  // Prompt 45: «Sett opp Docker-tilgang» er ingen oppdatering (os startes ikke på nytt).
  return !!r?.id && r.id !== status.id && UPDATE_ACTIONS.has(r.action) && Date.now() - Number(r.at || 0) < 2 * 60_000;
}
const isRunning = (status = readStatus()) => RUNNING.has(status.state) || pendingRequest(status);
/** Prompt 40: pågår en ekte oppdatering/omstart nå? → {updating, state, version} (for /api/health · restarting). */
// Prompt 44: phase (idle|downloading|installing|restarting|done|failed) – oppstartsskjermen skal BARE vises ved 'restarting'.
const PHASE = { queued: 'downloading', downloading: 'downloading', building: 'installing', restarting: 'restarting', done: 'done', failed: 'failed', idle: 'idle' };
export const phaseOf44 = (st, pending = false) => (pending ? 'downloading' : PHASE[st.state] ?? 'idle');
export function updateNow() {
  try {
    const st = readStatus(), pending = pendingRequest(st), running = RUNNING.has(st.state) || pending;
    return { updating: running, state: st.state, phase: running ? phaseOf44(st, pending) : 'idle', progress: progressOf(st, pending).pct, version: st.version ?? null, from: installed().version, to: st.version ?? null, action: st.action };
  } catch { return { updating: false, state: 'idle', phase: 'idle', progress: 0, version: null }; }
}
// Prompt 36: logg over kjøringer (for TIDLIGERE VERSJONER: installert/feilet). Skrives når serveren ser en ferdig jobb.
export const updateRuns = () => { const v = kv.get(OWNER, 'update_runs', []); return Array.isArray(v) ? v : []; };
function recordRun(status) {
  if (!status?.id || !['done', 'failed'].includes(status.state)) return;
  const runs = updateRuns();
  if (runs.some((r) => r.id === status.id && r.state === status.state)) return;
  kv.set(OWNER, 'update_runs', [{ id: status.id, state: status.state, version: status.version ?? null, sha: status.sha ?? null, action: status.action, at: status.finishedAt ?? Date.now(), error: status.error ? String(status.error).slice(0, 300) : null }, ...runs.filter((r) => r.id !== status.id)].slice(0, 100));
}
export function statusOut(status = readStatus()) {
  try { recordRun(status); } catch { /* logg er valgfri */ }
  const pending = pendingRequest(status);
  const req = pending ? readJson('request.json') : null;
  const pr = progressOf(status, pending);
  // Prompt 46: vakt, årsak og knapper. Klienten leser dette etter omstart (status.json på disk), så den aldri blir stående på en gammel prosent.
  const w = pending ? { stuck: false, reason: null, since: null, forMs: 0, message: null, cause: null, glimt: null, actions: [], abortLabel: null } : watchdog46(status);
  return { ...status, ...(pending ? { state: 'queued', step: 'Venter på updateren', action: req?.action === 'rollback' ? 'rollback' : 'update', error: null } : {}), ...pr, running: RUNNING.has(status.state) || pending,
    phase: phaseOf44(status, pending), progress: pr.pct, from: installed().version, to: pending ? req?.target ?? null : status.version ?? null, ...(pending && req?.target ? { target: req.target } : {}), // prompt 44
    stuck: w.stuck, stuckReason: w.reason, stuckSince: w.since, stuckForSec: Math.round(w.forMs / 1000), stuckMessage: w.message, stuckStep: w.stuck ? STEP_LABEL[status.state] ?? null : null,
    cause: w.cause, glimt: w.glimt, actions: w.actions, abortLabel: w.abortLabel, updaterAlive: updaterAvailable(), prune: pruneStatus(),
    logs: { url: '/api/system/update/log', ct: 'updater', container: 'homelab-updater' } };
}

// Updaterens historikk: bare versjonene leses (sha sendes aldri videre som instruks).
function rollbackTarget() {
  const h = readJson('history.json');
  const e = Array.isArray(h?.entries) ? h.entries.filter((x) => x && /^[0-9a-f]{40}$/.test(String(x.sha ?? ''))) : [];
  return e.length >= 2 ? { version: typeof e[1].version === 'string' ? e[1].version.slice(0, 20) : null, at: Number(e[1].at) || null } : null;
}

function installed() {
  const version = ownVersion();
  const i = readJson('installed.json');
  // installed.json gjelder bare når den hører til versjonen som faktisk kjører (update.sh skriver den ikke).
  const ok = i && (!version || i.version === version);
  return { version, sha: ok && typeof i.sha === 'string' ? i.sha.slice(0, 40) : null, at: ok ? Number(i.at) || null : null };
}

/* ---------------- GitHub ---------------- */

let latest = null; // {at, value, error}
async function gh(url, accept) {
  const r = await fetcher(url, { headers: { 'User-Agent': 'homelab-os', Accept: accept }, signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(`GitHub svarte ${r.status}`);
  return r;
}
// Siste commit som endrer Skjoldlab. I skjold (samle-repoet) endres main av mange andre deler, så bare commits som rører
// mappa (lab/) teller. Uten mappe (eget repo eller torskenes-verden): siste commit på branchen, som før.
const latestCommitUrl = () => KILDE.subdir
  ? `https://api.github.com/repos/${REPO}/commits?sha=${encodeURIComponent(BRANCH)}&path=${encodeURIComponent(KILDE.subdir)}&per_page=1`
  : `https://api.github.com/repos/${REPO}/commits/${encodeURIComponent(BRANCH)}`;
async function fetchLatest() {
  try {
    const svar = await (await gh(latestCommitUrl(), 'application/vnd.github+json')).json();
    const commit = Array.isArray(svar) ? svar[0] : svar;
    if (!/^[0-9a-f]{40}$/.test(commit?.sha ?? '')) throw new Error('Uventet svar fra GitHub');
    let sections = [];
    try { sections = parseChangelog(await (await gh(rawUrl(KILDE, commit.sha, 'CHANGELOG.md'), 'text/plain')).text()); } catch { /* uten endringsliste */ }
    const value = { version: sections[0]?.version ?? null, sha: commit.sha, date: commit.commit?.committer?.date ?? commit.commit?.author?.date ?? null,
      message: String(commit.commit?.message ?? '').split('\n')[0].slice(0, 200), sections };
    // Prompt 36: tomt resultat (CHANGELOG kunne ikke hentes) caches bare 1 min, så notatene kommer når GitHub svarer igjen.
    latest = { at: Date.now(), ttl: sections.length ? LATEST_TTL : 60_000, value, error: null };
  } catch (e) {
    latest = { at: Date.now(), ttl: 60_000, value: latest?.value ?? null, error: e.name === 'TimeoutError' ? 'GitHub svarte ikke' : e.message };
  }
  return latest;
}
// Prompt 31: størrelsen på release-tarballen (GitHub-API, siste release). Egen cache (1 t), null når den ikke finnes.
let release = null; // {at, sizeBytes}
export async function releaseSize(force = false) {
  if (!force && release && Date.now() - release.at < (release.sizeBytes == null ? 10 * 60_000 : 3_600_000)) return release.sizeBytes;
  let sizeBytes = null;
  try {
    const list = await (await gh(`https://api.github.com/repos/${REPO}/releases?per_page=30`, 'application/vnd.github+json')).json();
    const r = (Array.isArray(list) ? list : []).find((x) => !x.draft && !x.prerelease && erVaarTagg(KILDE, x.tag_name));
    const a = (Array.isArray(r?.assets) ? r.assets : []).find((x) => /\.(tar\.gz|tgz)$/i.test(String(x?.name ?? '')));
    sizeBytes = Number.isFinite(Number(a?.size)) && Number(a.size) > 0 ? Number(a.size) : null;
  } catch { sizeBytes = null; }
  release = { at: Date.now(), sizeBytes };
  return sizeBytes;
}
const getLatest = async (force) => { // feil prøves igjen etter 1 min
  const l = !force && latest && Date.now() - latest.at < latest.ttl ? latest : await fetchLatest();
  await sjekkInneholdt(installed(), l?.value);
  return l;
};

/* ---------------- Backup ---------------- */

export async function preUpdateBackup(meta = {}) {
  mkdirSync(BACKUPS, { recursive: true });
  const name = `pre-update-${new Date().toISOString().replace(/[:.]/g, '-')}.db`;
  // Prompt 46: backupen har 5 min tidsavbrudd (BACKUP_TIMEOUT_MS), så «Oppdater nå» aldri henger på den.
  let timer;
  try {
    await Promise.race([db.backup(join(BACKUPS, name)), new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('backupen brukte mer enn 5 min')), BACKUP_TIMEOUT_MS); timer.unref?.(); })]);
  } finally { clearTimeout(timer); }
  // Prompt 44: hvilken versjon backupen er tatt fra (updateren finner backupen for «Gjenopprett backup» med fromVersion).
  const old = readdirSync(BACKUPS).filter((f) => /^pre-update-[\w-]+\.db$/.test(f)).sort().reverse().slice(KEEP_BACKUPS);
  for (const f of old) { try { unlinkSync(join(BACKUPS, f)); } catch { /* prøver igjen neste gang */ } }
  // Indeksen data/backups/update-backups.json: {items:[{name, fromVersion, dbSchema, at, action, target?}]} (bare filer som finnes).
  try {
    const keep = new Set(readdirSync(BACKUPS));
    const items = [{ name, fromVersion: ownVersion(), dbSchema: DB_SCHEMA, at: Date.now(), ...meta }, ...backupIndex().filter((x) => x.name !== name)].filter((x) => keep.has(x.name)).slice(0, 20);
    writeFileSync(join(BACKUPS, 'update-backups.json'), JSON.stringify({ items }), { mode: 0o644 });
  } catch { /* valgfritt */ }
  return name;
}
/** Backupene med metadata (nyeste først): [{name, fromVersion, at}]. */
const backupIndex = () => { try { const j = JSON.parse(readFileSync(join(BACKUPS, 'update-backups.json'), 'utf8')); return Array.isArray(j?.items) ? j.items.filter((x) => x && /^pre-update-[\w-]+\.db$/.test(String(x.name ?? ''))) : []; } catch { return []; } };
export function backupList44() {
  return backupIndex().filter((x) => existsSync(join(BACKUPS, x.name))).map((x) => ({ name: x.name, fromVersion: typeof x.fromVersion === 'string' ? x.fromVersion : null, at: Number(x.at) || null }))
    .sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
}

/* ---------------- Sanntid ---------------- */

let watch = null, lastSent = '';
function watchStatus() {
  if (watch) return;
  const started = Date.now();
  watch = setInterval(() => {
    const s = readStatus();
    // Prompt 46: også «står fast» sendes ut (stuck i status), og vakten følger jobben i opptil 60 min.
    const w = RUNNING.has(s.state) ? watchdog46(s) : null;
    const key = `${s.id}|${s.state}|${s.step}|${s.attempt ?? ''}|${w?.stuck ? w.reason : ''}`;
    if (key !== lastSent) { lastSent = key; broadcast('system-update', { status: statusOut(s) }); }
    if ((!isRunning(s) && Date.now() - started > 10_000) || Date.now() - started > 60 * 60_000) { clearInterval(watch); watch = null; }
  }, 2000);
  watch.unref?.();
}
if (process.env.NODE_ENV !== 'test' && isRunning()) watchStatus();

/* ---------------- Ruter ---------------- */

const api = new Hono();

// Samme form som c.get('access') i FinansHub: økt i nettleseren eller app-token (bare lesing).
api.use('*', async (c, next) => {
  let user = sessionUser(c), session = !!user;
  if (!user && bearerOk(c, 'finance:read')) user = c.get('user');
  if (!user) return c.json({ error: 'Ikke innlogget' }, 401);
  if (!isAdmin(user)) return c.json({ error: 'Bare administratorer kan oppdatere systemet' }, 403);
  c.set('user', user);
  c.set('access', { user, session, admin: true });
  await next();
});

function availability(inst, lv) {
  if (lv && inst.sha && lv.inneholdt?.[inst.sha] === true) return false; // installert commit har allerede siste endring i lab/
  return !!lv && (inst.sha && lv.sha ? inst.sha !== lv.sha : !!lv.version && !!inst.version && compareVersions(lv.version, inst.version) > 0);
}
// I skjold kan den installerte commiten være nyere enn siste commit som endret lab/ (f.eks. når updateren måtte bruke
// git-protokollen og fikk toppen av main). Da er ingenting nytt. GitHub sammenligner: «ahead» eller «identical» betyr at
// den installerte commiten inneholder den siste. Svaret huskes på latest.value. Feil gir ingen endring (som før).
async function sjekkInneholdt(inst, lv) {
  if (!KILDE.subdir || !lv?.sha || !inst?.sha || inst.sha === lv.sha || !/^[0-9a-f]{40}$/.test(inst.sha)) return;
  lv.inneholdt ??= {};
  if (inst.sha in lv.inneholdt) return;
  try {
    const c = await (await gh(`https://api.github.com/repos/${REPO}/compare/${lv.sha}...${inst.sha}`, 'application/vnd.github+json')).json();
    lv.inneholdt[inst.sha] = c?.status === 'ahead' || c?.status === 'identical';
  } catch { /* prøves igjen neste gang */ }
}
// Kan denne forespørselen starte en jobb? Økt i nettleseren, eller admin-app-token med finance:write (eller bredere).
const canWrite = (c) => c.get('access').session || bearerOk(c, 'finance:write');

async function overview(c, force) {
  const status = readStatus();
  const inst = installed();
  const l = await getLatest(force);
  const lv = l.value;
  const available = updaterAvailable();
  const running = isRunning(status);
  const updateAvailable = availability(inst, lv);
  let reason = null;
  const setup = setupHint();
  if (!available) reason = setup.text;
  else if (running) reason = 'En oppdatering pågår allerede.';
  else if (!canWrite(c)) reason = 'Tokenet mangler tilgangen finance:write. Logg inn på nytt i appen, eller oppdater fra nettleseren.';
  const rb = rollbackTarget();
  return c.json({
    available, installed: inst,
    latest: lv ? { version: lv.version, sha: lv.sha, date: lv.date, message: lv.message } : null,
    latestError: l.error, checkedAt: l.at, repo: REPO, branch: BRANCH,
    updateAvailable,
    changes: lv ? newerSections(lv.sections, inst.version).map(({ version, date, title, items }) => ({ version, date, title, items })) : [],
    notes: updateAvailable ? (await notesForUpdate(inst, lv)).notes : [],
    status: statusOut(status), running,
    log: status.state !== 'idle' ? readLog(60) : undefined,
    canStart: !reason, reason, needsPassword: !!updateSettings().require_password,
    name: OS_NAME, codename: OS_CODENAME, tagline: OS_TAGLINE, settingsLog: updateAudit().slice(0, 10),
    rollback: { available: !!rb && available && !running && canWrite(c), version: rb?.version ?? null },
    settings: updateSettings(), pause: updatePause44(), versionsUrl: '/api/update/versions',
    installMode: setup.mode, setup: available ? null : setup,
  });
}

/* ---------------- Endringsnotater (prompt 36) ---------------- */

const notesClean = (list) => [...new Set(list.map((t) => String(t ?? '').trim()).filter((t) => t && !headingOnly(t) && !/^[-–:.\s]*$/.test(t)))].slice(0, 40);
/** Punkter fra en GitHub Release-body (markdown). */
export function releaseBodyNotes(body) {
  const fake = `## [0.0.0]\n${String(body ?? '').replace(/^#{1,6}\s+.*$/gm, '')}`;
  return notesClean(parseChangelog(fake)[0]?.items ?? []);
}
/** Commit-meldinger (første linje), uten chore:/ci:/merge. */
export function commitNotes(messages) {
  return notesClean((messages ?? []).map((m) => String(m ?? '').split('\n')[0].trim()).filter((m) => m && !/^(chore|ci|build)(\([^)]*\))?!?:/i.test(m) && !/^Merge (pull request|branch)/i.test(m)));
}
async function ghReleaseNotes(version) {
  if (!version) return [];
  for (const tag of [`${KILDE.tagPrefix}${version}`, `v${version}`, version]) {
    try { const r = await (await gh(`https://api.github.com/repos/${REPO}/releases/tags/${encodeURIComponent(tag)}`, 'application/vnd.github+json')).json(); const n = releaseBodyNotes(r?.body); if (n.length) return n; } catch { /* neste */ }
  }
  return [];
}
async function ghCommitNotes(base, head) {
  if (!/^[0-9a-f]{40}$/.test(base ?? '') || !/^[0-9a-f]{40}$/.test(head ?? '') || base === head) return [];
  try {
    const r = await (await gh(`https://api.github.com/repos/${REPO}/compare/${base}...${head}`, 'application/vnd.github+json')).json();
    return commitNotes((Array.isArray(r?.commits) ? r.commits : []).map((x) => x?.commit?.message).reverse());
  } catch { return []; }
}
/**
 * Notatene for den NYE versjonen: 1) CHANGELOG.md fra den nye commiten (seksjonene nyere enn installert, ellers seksjonen for
 * den nye versjonen), 2) GitHub Release-body for v<versjon>, 3) commit-meldinger mellom installert og ny sha.
 * Lagres i kv update_notes per sha – men bare når det faktisk finnes notater. → {notes, version, source, label}
 */
export async function notesForUpdate(inst, lv, { force = false } = {}) {
  if (!lv) return { notes: [], version: null, source: null, label: null };
  const key = lv.sha || lv.version;
  const cached = kv.get(OWNER, 'update_notes', null);
  if (!force && cached?.key === key && cached.installed === (inst.sha || inst.version) && cached.notes?.length) return { notes: cached.notes, version: cached.version, source: cached.source, label: cached.label };
  let notes = notesClean(newerSections(lv.sections ?? [], inst.version).flatMap((x) => x.items)), source = 'changelog';
  // Samme versjonsnummer, ny commit (seksjonen er ikke laget ennå): commit-meldingene sier mest om hva som er nytt.
  const same = !!lv.version && compareVersions(lv.version, inst.version) === 0;
  const steps = same ? [['commits', () => ghCommitNotes(inst.sha, lv.sha)], ['release', () => ghReleaseNotes(lv.version)]]
    : [['release', () => ghReleaseNotes(lv.version)], ['commits', () => ghCommitNotes(inst.sha, lv.sha)]];
  for (const [src, fn] of steps) { if (notes.length) break; notes = await fn(); source = src; }
  if (!notes.length && same) { notes = notesClean((lv.sections ?? []).find((x) => x.version === lv.version)?.items ?? []); source = 'changelog'; }
  if (!notes.length && lv.message && availability(inst, lv)) { notes = commitNotes([lv.message]); source = 'commits'; }
  const out = { notes, version: lv.version ?? null, source: notes.length ? source : null, label: !notes.length ? null : source === 'commits' ? 'Generert fra commits' : source === 'release' ? 'Fra GitHub Release' : null };
  if (notes.length) kv.set(OWNER, 'update_notes', { key, installed: inst.sha || inst.version, at: Date.now(), ...out });
  return out;
}

/** GET /api/system/version: kort svar for banneret. */
export async function versionInfo(force = false) {
  const inst = installed();
  const l = await getLatest(force);
  const lv = l.value;
  const updateAvailable = availability(inst, lv);
  const n = updateAvailable ? await notesForUpdate(inst, lv, { force }) : { notes: [], version: null, source: null, label: null };
  const sizeBytes = updateAvailable ? await releaseSize(force) : null;
  const sec = lv?.sections?.find((x) => x.version === lv.version);
  return { current: inst.version, latest: lv?.version ?? null, notes: n.notes, notesVersion: n.version, notesSource: n.source, notesLabel: n.label,
    notesDate: sec?.date ?? null, publishedAt: lv?.date ?? null, updateAvailable, sha: lv?.sha ? lv.sha.slice(0, 7) : null,
    name: OS_NAME, codename: OS_CODENAME, tagline: OS_TAGLINE, sizeBytes, shortName: shortName(lv?.version ?? inst.version) };
}

/**
 * GET /api/system/changelog?limit=20&before=4.28.0 (prompt 36): tidligere versjoner, nyeste først.
 * Seksjonene fra CHANGELOG.md i installert release + (om hentet) den nye, flettet med updaterens historikk og loggen over kjøringer.
 * → {items:[{version, date, title, notes[], count, commit?, installedAt?, installed, current, failed?, error?}], more}
 */
export function changelogPage({ limit = 20, before = null } = {}) {
  let local = [];
  try { local = parseChangelog(readFileSync(CHANGELOG, 'utf8')); } catch { /* ingen fil */ }
  const remote = latest?.value?.sections ?? [];
  const byV = new Map();
  for (const sct of [...remote, ...local]) if (!byV.has(sct.version) || (!byV.get(sct.version).items.length && sct.items.length)) byV.set(sct.version, sct);
  const hist = readJson('history.json'), inst = installed();
  const entries = Array.isArray(hist?.entries) ? hist.entries.filter((x) => x && typeof x === 'object') : [];
  const runs = updateRuns();
  let list = [...byV.values()].sort((a, b) => compareVersions(b.version, a.version));
  if (before) list = list.filter((x) => compareVersions(x.version, before) < 0);
  const items = list.slice(0, limit).map((x) => {
    const h = entries.find((e) => e.version === x.version);
    const fail = runs.find((r) => r.version === x.version && r.state === 'failed');
    const ok = runs.find((r) => r.version === x.version && r.state === 'done');
    const installedAt = Number(h?.at) || (x.version === inst.version ? inst.at : null) || (ok ? ok.at : null);
    const notes = notesClean(x.items);
    return { version: x.version, date: x.date, title: x.title, notes, count: notes.length, commit: h?.sha ? String(h.sha).slice(0, 7) : null,
      ...(installedAt ? { installedAt: new Date(installedAt).toISOString() } : {}), installed: !!installedAt || x.version === inst.version, current: x.version === inst.version,
      ...(fail && !installedAt ? { failed: true, error: fail.error, failedAt: new Date(fail.at).toISOString() } : {}) };
  });
  return { items, more: list.length > limit };
}

/* ---------------- Brukervalg (serveroppsett, bare admin) ---------------- */

const SETTINGS_DEFAULT = { auto_update: false, notify_updates: true, require_password: false };
export const updateSettings = () => ({ ...SETTINGS_DEFAULT, ...(kv.get(OWNER, 'update_settings', {}) ?? {}) });
// Endringer i brukervalgene (hvem, når, hva): nyeste først, maks 50.
export const updateAudit = () => { const v = kv.get(OWNER, 'update_audit', []); return Array.isArray(v) ? v : []; };
function logSettingChange(user, key, from, to, via) {
  const e = { at: Date.now(), user: String(user).slice(0, 64), key, from, to, via };
  kv.set(OWNER, 'update_audit', [e, ...updateAudit()].slice(0, 50));
  console.warn(`[system-update] ${key}: ${from} → ${to} av ${e.user} (${via})`);
}

/* ---------------- Start / rollback ---------------- */

async function startJob(c, action) {
  const a = c.get('access');
  if (!canWrite(c)) return c.json({ error: 'Tokenet mangler tilgangen finance:write' }, 403);
  // JSON-kropp kreves (en vanlig skjema-POST fra et annet nettsted kan ikke sette den uten CORS-forespørsel).
  if (!/^application\/json\b/i.test(c.req.header('content-type') ?? '')) return c.json({ error: 'Forventet JSON' }, 415);
  const ip = clientIp(c), wait = loginBlocked(ip);
  if (wait) return c.json({ error: `For mange forsøk. Prøv igjen om ${Math.ceil(wait / 60)} min.` }, 429);
  const b = await c.req.json().catch(() => ({}));
  // Prompt 31: passord bare når «Krev passord for å oppdatere» er på. Da godtas også et ferskt reauthToken (biometri).
  if (updateSettings().require_password) {
    const viaToken = typeof b?.reauthToken === 'string' && consumeReauth(b.reauthToken, a.user);
    if (!viaToken && !checkPassword(a.user, b?.password)) {
      loginFailed(ip);
      return c.json({ error: b?.reauthToken ? 'Bekreftelsen er utløpt. Prøv igjen.' : 'Feil passord', needsPassword: true }, 403);
    }
    loginSucceeded(ip);
  }
  if (action === 'tjeneste') return tjeneste(c, UPD, updateSettings().require_password);
  if (!updaterAvailable()) return c.json({ error: notSetUpMessage(), setup: setupHint() }, 409);
  if (isRunning()) return c.json({ error: 'En oppdatering pågår allerede' }, 409);
  // Prompt 46: nok plass før start (updateren sjekker også minnet). For lite → 409 med «Rydd».
  const res = resources46();
  if (res.low.includes('disk')) return c.json({ error: res.message, code: 'low_disk', resources: res, canPrune: true }, 409);
  // Prompt 44: {version, restoreBackup, pauseAutoDays} – versjonen MÅ finnes i updaterens egen liste (versions.json).
  if (action === 'rollback' && b?.version !== undefined) {
    const v = String(b.version ?? '').replace(/^v/, '');
    if (!/^\d{1,4}\.\d{1,5}\.\d{1,6}$/.test(v)) return c.json({ error: 'Ugyldig versjon' }, 400);
    const list = versions44();
    const x = list.find((y) => y.version === v);
    if (!x) return c.json({ error: `Versjon ${v} finnes ikke i listen over tidligere versjoner` }, 404);
    if (x.current) return c.json({ error: `Du kjører allerede ${shortName(v)}` }, 409);
    const restore = b.restoreBackup === true;
    if (restore && !x.hasBackup) return c.json({ error: `Det finnes ingen backup fra før oppdateringen fra ${v}`, field: 'restoreBackup' }, 409);
    if (!restore && !x.compatible) return c.json({ error: `${installed().version ?? 'Denne versjonen'} endret databasen. Du må gjenopprette backupen.`, field: 'restoreBackup', needsRestore: true }, 409);
    const days = b.pauseAutoDays === undefined ? 7 : Math.max(0, Math.min(30, Math.round(Number(b.pauseAutoDays) || 0)));
    const until = days ? Date.now() + days * 86400_000 : null;
    kv.set(OWNER, 'update_pause', until ? { until, by: String(a.user), reason: `rollback til ${v}` } : null);
    const r = await writeRequest(String(a.user), 'rollback', `${a.session ? 'økt' : 'app-token'} fra ${ip}`, { target: v, restoreBackup: restore });
    if (r.error) return c.json({ error: r.error }, 500);
    console.warn(`update.rollback from=${installed().version} to=${v} restore=${restore} by=${a.user} result=queued id=${r.id}`);
    return c.json({ ok: true, id: r.id, backup: r.backup, target: { version: v }, restoreBackup: restore, pausedUntil: until ? new Date(until).toISOString() : null,
      message: `Går tilbake til ${shortName(v)}${until ? ` · automatiske oppdateringer er av til ${new Date(until).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', timeZone: 'Europe/Oslo' })}` : ''}` });
  }
  const target = action === 'rollback' ? rollbackTarget() : null;
  if (action === 'rollback' && !target) return c.json({ error: 'Fant ingen tidligere versjon å gå tilbake til' }, 409);
  const r = await writeRequest(String(a.user), action, `${a.session ? 'økt' : 'app-token'} fra ${ip}`);
  if (r.error) return c.json({ error: r.error }, 500);
  return c.json({ ok: true, id: r.id, backup: r.backup, ...(target ? { target: { version: target.version } } : {}) });
}

async function writeRequest(by, action, from, extra = {}) {
  let backup;
  try { backup = await preUpdateBackup({ action, ...(extra.target ? { target: extra.target } : {}) }); } catch (e) {
    console.error('[system-update] backup feilet:', e.message);
    return { error: `Kunne ikke ta backup av databasen, ${action === 'rollback' ? 'tilbakerullingen' : 'oppdateringen'} er ikke startet: ${e.message}` };
  }
  // Bare id, hvem, når (og action ved rollback). Alt annet i kroppen ignoreres.
  // Prompt 44: ved rollback til en valgt versjon også target (semver fra updaterens egen liste) og restoreBackup (true/false).
  const req = { id: randomUUID(), requestedBy: by.slice(0, 64), at: Date.now(), ...(action === 'rollback' ? { action: 'rollback' } : {}),
    ...(action === 'rollback' && extra.target ? { target: extra.target, restoreBackup: !!extra.restoreBackup } : {}) };
  mkdirSync(UPD, { recursive: true });
  const tmp = join(UPD, `.request-${req.id}.tmp`);
  writeFileSync(tmp, JSON.stringify(req), { mode: 0o644 });
  renameSync(tmp, join(UPD, 'request.json'));
  console.warn(`[system-update] ${action === 'rollback' ? 'tilbakerulling' : 'oppdatering'} ${req.id} startet av ${req.requestedBy} (${from}), backup ${backup}`);
  watchStatus();
  return { id: req.id, backup };
}

/* ---------------- Bakgrunn: sjekk hver 6. time og auto-oppdatering 03:30 ---------------- */

const TZ = 'Europe/Oslo';
function osloParts(t) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hh: Number(p.hour), mm: Number(p.minute) };
}

/** Sjekker GitHub og varsler administratorene én gang per ny versjon. → true når et varsel ble sendt. */
export async function checkAndNotify() {
  const l = await getLatest(true);
  const inst = installed(), lv = l.value;
  if (!availability(inst, lv)) return false;
  const st = updateSettings();
  const key = lv.sha || lv.version;
  if (!st.notify_updates || kv.get(OWNER, 'update_notified', null) === key) return false;
  kv.set(OWNER, 'update_notified', key);
  const title = `${shortName(lv.version)} er klar`, body = `${OS_NAME} ${lv.version ?? 'ny versjon'} er klar. Du har ${inst.version ?? 'ukjent'}.`;
  broadcast('system-update-available', { title, body, category: 'system',
    current: inst.version, latest: lv.version, publishedAt: lv.date, url: 'finanshub://innstillinger/system' });
  for (const u of listUsers().filter((x) => x.role === 'admin')) {
    notifyUser(u.id, { title, body, url: '/#/innstillinger/system', tag: `update-${lv.version ?? key.slice(0, 12)}`, category: 'system', data: { kind: 'update', version: lv.version, deepLink: 'finanshub://innstillinger/system' } })
      .catch((e) => console.warn('[system-update] varsel:', e.message));
  }
  return true;
}

/** Kalles hvert minutt. Kl. 03:30–03:40 (Oslo) med auto_update på: start en vanlig oppdatering. → id eller null. */
export const updatePause44 = (t = Date.now()) => { const p = kv.get(OWNER, 'update_pause', null); return p && Number(p.until) > t ? p : null; };
export async function autoUpdateTick(t = Date.now()) {
  const st = updateSettings();
  if (!st.auto_update) return null;
  if (updatePause44(t)) return null; // prompt 44: satt på pause etter en tilbakerulling
  const o = osloParts(t);
  if (o.hh !== 3 || o.mm < 30 || o.mm >= 40) return null;
  if (kv.get(OWNER, 'update_auto_slot', null) === o.date) return null;
  if (!updaterAvailable() || isRunning()) return null;
  // Venter på en nattlig backup som fortsatt kjører.
  try { if (db.prepare("SELECT 1 FROM backup_jobs WHERE state IN ('queued','running') LIMIT 1").get()) return null; } catch { /* ingen tabell */ }
  kv.set(OWNER, 'update_auto_slot', o.date);
  const l = await getLatest(true);
  if (!availability(installed(), l.value)) return null;
  const r = await writeRequest('auto', 'update', 'automatisk oppdatering');
  return r.id ?? null;
}

// Felles planlegger (ikke i test/sandkasse): ny versjon sjekkes 1 min etter oppstart og så hver 6. time; automatisk oppdatering hvert minutt.
registerJob('oppdatering.sjekk', 6 * 3_600_000, () => checkAndNotify().catch((e) => console.warn('[system-update] sjekk:', e.message)), { firstRunAfterMs: 60_000, note: 'Oppdatering: sjekk etter ny versjon og varsel' });
registerJob('oppdatering.auto', 60_000, () => autoUpdateTick().catch((e) => console.warn('[system-update] auto:', e.message)), { note: 'Oppdatering: automatisk oppdatering i valgt tidsrom' });

/* ---------------- Skjold Cloud: «Oppdater» og «Rull tilbake» (server/cloud/drift.js) ---------------- */
// Skjold Cloud oppdaterer ingenting selv: kommandoen kommer i svaret på hjerteslaget, og her skrives den samme forespørselen som
// «Oppdater nå» og «Gå tilbake» i Innstillinger skriver (bare id, hvem, når og action). Updateren bestemmer resten selv.
// «Krev passord for å oppdatere» på: Skjold Cloud kan ikke oppdatere (knappen vises ikke, og en kommando avvises).

/** Den tidligere versjonen «Rull tilbake» går til, når databasen tåler den uten å gjenopprette backup. → versjon eller null */
function cloudForrige() {
  const t = rollbackTarget();
  if (!t?.version) return null;
  const v = versions44().find((x) => x.version === t.version);
  return v && !v.compatible ? null : t.version;
}
/**
 * Oppdateringsfeltene i hjerteslaget. siste_versjon er den sjekken hver 6. time fant (aldri et nytt kall til GitHub her).
 * → {siste_versjon?, kan_oppdatere, kan_rulle_tilbake, forrige_versjon?}
 */
export function cloudOppdatering() {
  const kan = updaterAvailable() && !updateSettings().require_password;
  const forrige = kan ? cloudForrige() : null;
  const siste = latest?.value?.version ?? null;
  return { ...(siste ? { siste_versjon: siste } : {}), kan_oppdatere: kan, kan_rulle_tilbake: !!forrige, ...(forrige ? { forrige_versjon: forrige } : {}) };
}
/** Starter en kommando fra Skjold Cloud. type: oppdater | rull-tilbake. → {id, target?} (id-en til jobben hos updateren). Kaster med en norsk feil. */
export async function startFraCloud(type) {
  if (updateSettings().require_password) throw new Error('«Krev passord for å oppdatere» er på i Skjoldlab. Oppdater fra Skjoldlab.');
  if (!updaterAvailable()) throw new Error(setupHint().text);
  if (isRunning()) throw new Error('En oppdatering pågår allerede');
  const res = resources46();
  if (res.low.includes('disk')) throw new Error(res.message);
  let target = null;
  if (type === 'rull-tilbake') {
    target = cloudForrige();
    if (!target) throw new Error('Fant ingen tidligere versjon å gå tilbake til uten å gjenopprette backup. Gjør det i Skjoldlab.');
    // Som «Gå tilbake» i Innstillinger: automatiske oppdateringer settes på pause i 7 dager, så natten ikke oppdaterer igjen.
    kv.set(OWNER, 'update_pause', { until: Date.now() + 7 * 86400_000, by: 'skjold-cloud', reason: `rollback til ${target}` });
  } else if (type === 'oppdater') {
    const l = await getLatest(true);
    if (!availability(installed(), l.value)) throw new Error(l.error ? `Fant ikke ny versjon: ${l.error}` : 'Skjoldlab har allerede nyeste versjon');
  } else throw new Error('Ukjent kommando');
  const r = await writeRequest('skjold-cloud', type === 'rull-tilbake' ? 'rollback' : 'update', 'Skjold Cloud');
  if (r.error) throw new Error(r.error);
  return { id: r.id, ...(target ? { target } : {}) };
}

/* ---------------- Tidligere versjoner (prompt 44) ---------------- */

/**
 * Versjonslista kommer fra updateren (data/update/versions.json, skrevet bare av updateren: installerte + tagger den selv har lest).
 * Serveren legger bare til notater (CHANGELOG), backup og kompatibilitet. → [{version, date, notes, hasBackup, backupAt, dbSchema,
 * compatible, current, previous, installed, source}] (nyeste først, maks 10)
 */
export function versions44() {
  const v = readJson('versions.json');
  const inst = installed(), cur = inst.version;
  let list = Array.isArray(v?.versions) ? v.versions.filter((x) => x && /^\d+\.\d+\.\d+$/.test(String(x.version ?? ''))) : [];
  // Eldre updater uten versions.json: historikken (bare installerte).
  if (!list.length) { const h = readJson('history.json'); list = (Array.isArray(h?.entries) ? h.entries : []).filter((x) => x && /^\d+\.\d+\.\d+$/.test(String(x.version ?? ''))).map((x) => ({ version: x.version, date: x.at ?? null, installed: true, dbSchema: x.dbSchema ?? null, source: 'installed' })); }
  if (cur && !list.some((x) => x.version === cur)) list.unshift({ version: cur, date: inst.at, installed: true, dbSchema: DB_SCHEMA, source: 'installed' });
  let sections = [];
  try { sections = parseChangelog(readFileSync(CHANGELOG, 'utf8')); } catch { /* */ }
  const remote = latest?.value?.sections ?? [];
  const sec = (ver) => remote.find((x) => x.version === ver) ?? sections.find((x) => x.version === ver);
  const backups = backupList44();
  const h = readJson('history.json'), hist = Array.isArray(h?.entries) ? h.entries : [];
  const prev = hist.find((x) => x?.version && x.version !== cur)?.version ?? null;
  return list.sort((a, b) => compareVersions(b.version, a.version)).slice(0, 10).map((x) => {
    const s = sec(x.version), b = backups.find((y) => y.fromVersion === x.version);
    const dbSchema = Number.isFinite(+x.dbSchema) && x.dbSchema !== null ? +x.dbSchema : x.version === cur ? DB_SCHEMA : null;
    const date = x.date ? new Date(Number(x.date) || Date.parse(x.date)).toISOString() : s?.date ?? null;
    return { version: x.version, name: shortName(x.version), date, notes: notesClean(s?.items ?? []).slice(0, 1)[0] ?? s?.title ?? null, allNotes: notesClean(s?.items ?? []).slice(0, 12),
      hasBackup: !!b, backupAt: b?.at ? new Date(b.at).toISOString() : null, dbSchema, compatible: dbSchema == null ? true : dbSchema >= DB_COMPAT_MIN,
      current: x.version === cur, previous: x.version === prev, installed: !!x.installed, source: x.source ?? (x.installed ? 'installed' : 'release') };
  });
}

/* ---------------- Ruter ---------------- */

api.get('/versions', (c) => c.json(versions44(), 200, { 'Cache-Control': 'no-store' }));
api.get('/pause', (c) => c.json({ pause: updatePause44() }));
api.delete('/pause', (c) => { if (!canWrite(c)) return c.json({ error: 'Tokenet mangler tilgangen finance:write' }, 403); kv.set(OWNER, 'update_pause', null); return c.json({ ok: true, pause: null }); });
api.get('/', (c) => overview(c, false));
api.post('/check', (c) => overview(c, true));
api.get('/log', (c) => c.text(readLog(0), 200, { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' }));
api.get('/status', (c) => c.json({ ...statusOut(), current: installed().version }, 200, { 'Cache-Control': 'no-store' }));
api.get('/version', async (c) => c.json(await versionInfo(c.req.query('force') === '1')));
api.get('/changelog', (c) => {
  const limit = Math.max(1, Math.min(50, parseInt(c.req.query('limit') ?? '20', 10) || 20));
  const before = /^v?\d+\.\d+\.\d+$/.test(c.req.query('before') ?? '') ? c.req.query('before').replace(/^v/, '') : null;
  return c.json(changelogPage({ limit, before }));
});
api.get('/settings', (c) => c.json(updateSettings()));
api.put('/settings', async (c) => {
  if (!canWrite(c)) return c.json({ error: 'Tokenet mangler tilgangen finance:write' }, 403);
  const b = await c.req.json().catch(() => null);
  if (!b || typeof b !== 'object' || Array.isArray(b)) return c.json({ error: 'Forventet {auto_update, notify_updates, require_password}' }, 400);
  const prev = updateSettings(), next = { ...prev };
  for (const k of Object.keys(b)) {
    if (!(k in SETTINGS_DEFAULT)) return c.json({ error: `Ukjent nøkkel ${k}` }, 400);
    if (typeof b[k] !== 'boolean') return c.json({ error: `${k} må være true eller false` }, 400);
    next[k] = b[k];
  }
  kv.set(OWNER, 'update_settings', next);
  const a = c.get('access');
  for (const k of Object.keys(SETTINGS_DEFAULT)) if (prev[k] !== next[k]) logSettingChange(a.user, k, prev[k], next[k], `${a.session ? 'økt' : 'app-token'} fra ${clientIp(c)}`);
  return c.json(next);
});
api.get('/tjeneste/:app', c => tjeneste(c, UPD, updateSettings().require_password));
api.post('/tjeneste/:app', c => startJob(c, 'tjeneste'));
api.post('/start', (c) => startJob(c, 'update'));
api.post('/rollback', (c) => startJob(c, 'rollback'));

/* ---------------- Prompt 46: Prøv igjen · Avbryt og gå tilbake · Rydd ---------------- */

// Kontrollforespørsel til updateren: bare {id, requestedBy, at, action}. Ingen backup (jobben har allerede tatt en).
function writeControl(by, action) {
  const req = { id: randomUUID(), requestedBy: String(by).slice(0, 64), at: Date.now(), action };
  mkdirSync(UPD, { recursive: true });
  const tmp = join(UPD, `.request-${req.id}.tmp`);
  writeFileSync(tmp, JSON.stringify(req), { mode: 0o644 });
  renameSync(tmp, join(UPD, 'request.json'));
  console.warn(`[system-update] ${action} ${req.id} av ${req.requestedBy}`);
  watchStatus();
  return req.id;
}
const jsonOnly = (c) => /^application\/json\b/i.test(c.req.header('content-type') ?? '');
api.get('/resources', (c) => c.json({ ...resources46(), prune: pruneStatus() }, 200, { 'Cache-Control': 'no-store' }));
api.post('/retry', async (c) => {
  if (!canWrite(c)) return c.json({ error: 'Tokenet mangler tilgangen finance:write' }, 403);
  if (!jsonOnly(c)) return c.json({ error: 'Forventet JSON' }, 415);
  const st = readStatus();
  if (RUNNING.has(st.state) && !pendingRequest(st)) {
    if (!updaterAvailable()) return c.json({ error: `Updateren svarer ikke. Den startes vanligvis på nytt av Docker innen ett minutt – prøv igjen da. ${setupHint().restart}`, code: 'updater_down' }, 409);
    const id = writeControl(c.get('user'), 'retry');
    return c.json({ ok: true, id, mode: 'step', message: `Prøver ${STEP_LABEL[st.state]?.toLowerCase() ?? 'steget'} på nytt` }, 202);
  }
  // Ingen jobb som kjører (feilet/avbrutt): vanlig ny start med samme regler som /start.
  return startJob(c, st.action === 'rollback' && st.state === 'failed' ? 'rollback' : 'update');
});
api.post('/abort', async (c) => {
  if (!canWrite(c)) return c.json({ error: 'Tokenet mangler tilgangen finance:write' }, 403);
  if (!jsonOnly(c)) return c.json({ error: 'Forventet JSON' }, 415);
  const st = readStatus();
  if (!RUNNING.has(st.state)) return c.json({ error: 'Ingen oppdatering kjører' }, 409);
  const w = watchdog46(st);
  if (!updaterAvailable()) {
    // Updateren er borte: jobben kan ikke fortsette uansett. Merk den som avbrutt, så appen viser riktig status.
    kv.set(OWNER, 'update_abandoned', { id: st.id, at: Date.now(), by: String(c.get('user')) });
    console.warn(`[system-update] jobb ${st.id} merket avbrutt (updateren svarte ikke) av ${c.get('user')}`);
    return c.json({ ok: true, mode: 'abandoned', status: statusOut() });
  }
  const id = writeControl(c.get('user'), 'abort');
  return c.json({ ok: true, id, mode: 'abort', message: w.abortLabel }, 202);
});
api.post('/prune', async (c) => {
  if (!canWrite(c)) return c.json({ error: 'Tokenet mangler tilgangen finance:write' }, 403);
  if (!jsonOnly(c)) return c.json({ error: 'Forventet JSON' }, 415);
  if (!updaterAvailable()) return c.json({ error: notSetUpMessage(), setup: setupHint() }, 409);
  if (isRunning()) return c.json({ error: 'En oppdatering pågår allerede' }, 409);
  const id = writeControl(c.get('user'), 'prune');
  return c.json({ ok: true, id, message: 'Rydder gamle bilder og byggcache …' }, 202);
});

// Prompt 44: GET /api/version (uten innlogging) → {version, name, codename, api, dbSchema, features:[…]}. Appene skjuler det serveren ikke støtter.
export const FEATURES44 = ['logs', 'containers', 'study.documents', 'study.overview', 'calendar.attendees', 'calendar.invite', 'users.directory', 'geo.address', 'tasks.subs', 'tasks.sync', 'tasks.deadline',
  'media.servers', 'media.search.jobs', 'media.files.delete', 'media.library.search', 'media.fanart', 'integrations.status', 'playback', 'playback.plex.pin', 'impersonate', 'users.layout', 'server.owner', 'update.versions',
  'update.rollback.target', 'web_theme', 'health.state',
  // Prompt 45 (SERVER45)
  'docker.setup', 'gsc.serviceAccount', 'study.reanalyze', 'study.thumb', 'ai.import', 'ai.import.chatgpt', 'ai.import.gemini', 'ai.import.chunked', 'media.unmonitored', 'playback.summary',
  'zone.alerts', 'zone.icon', 'health.ha.mobileapp', 'ruter.recoCount', 'weather.here', 'tasks.ha.summary', 'settings.sections', 'notify.systemOnly',
  // Prompt 46 (SERVER46)
  'update.watchdog', 'update.retry', 'update.abort', 'update.prune'];
// Q19: versjonssjekken for klientene. Appene (Fase 3–5) sammenligner sin egen versjon og den laveste serverversjonen de trenger
// med svaret her, og viser «Oppdater serveren» (server for gammel) eller «Oppdater appen» (app eldre enn minClient).
//   minClient: den eldste appversjonen (iOS, Android, Kalender, Watch/Wear) denne serveren fortsatt svarer riktig for.
//              Heves bare når en eldre svarform eller rute faktisk fjernes. 4.0.0 = alle utgitte apper (ingen reserver fjernet ennå).
//   contract:  versjonen av kontrakten i shared/schemas (README.md der). Øker når et skjema endres på en måte klientene merker.
export const MIN_CLIENT = '4.0.0';
export const CONTRACT_VERSION = 1;
export const versionApi44 = new Hono();
versionApi44.get('/', (c) => c.json({ version: ownVersion(), minClient: MIN_CLIENT, contract: CONTRACT_VERSION, name: OS_NAME, codename: OS_CODENAME, shortName: shortName(ownVersion()), api: 44, dbSchema: DB_SCHEMA, features: FEATURES44 }, 200, { 'Cache-Control': 'no-store' }));

export const _paths = { UPD, BACKUPS };
export const _hasRequest = () => existsSync(join(UPD, 'request.json'));
export default api;
