// Skjold Backup 3 (tidligere Hytte) – selvhostet backup over Tailscale.
// Internt heter mye fortsatt «hytte» (app-id i /api/health, .hytte-store, HYTTE_*-variabler, KLANG_HYTTE_KEY) så
// installasjonene som finnes fortsetter å virke.
// Henter filer fra noder over SSH (tar-strøm), lagrer dem som zstd-komprimerte, deduplisert 4 MiB-blokker,
// og lar deg bla i og gjenopprette fra hvert snapshot uten å pakke ut arkivet.
// Ingen avhengigheter: Node 22.15+, ssh, tailscale (valgfritt).
// Kjører enten i en LXC med systemd (hytta) eller i Docker (hjemme på Unraid). I Docker kan jobbene også ha en
// lokal kilde: en mappe montert inn i containeren (SOURCE_ROOT, f.eks. /kilde = /mnt/user), uten SSH.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { spawn, execFile } = require('child_process');
const { Store, TarReader, tarHeader, tarPad, BLOCK } = require('./store');
const LT = require('./lesetilgang');
const { kjørJobb } = require('./jobb');
const { sjekkUrl, vask, tryggFetch } = require('./trygg-url');

const VERSION = '3.7.0';
const PORT = +process.env.PORT || 8090;
const DATA = process.env.DATA_DIR || '/opt/backup-gui/data';
const DEST_ROOT = process.env.DEST_ROOT || '/mnt/unraid';
const PUB = path.join(__dirname, 'public');
// Lokal kilde: mappa her på maskinen som jobber og speil kan hente fra uten SSH. Vises som noden «Denne serveren».
// Mappa må finnes (er den ikke montert inn, vises ikke noden).
const SOURCE_ROOT = (() => { const r = process.env.SOURCE_ROOT || '/kilde'; return fs.existsSync(r) ? path.resolve(r) : '' })();
const LOCAL = SOURCE_ROOT ? 'Denne serveren' : null;
const isLocal = name => !!LOCAL && name === LOCAL;
const under = (p, root) => { const r = path.resolve(String(p || '/')); return r === root || r.startsWith(root === '/' ? '/' : root + '/') };
// I Docker oppdateres Skjold Backup ved å hente et nytt image, ikke med update-backup-gui.
const IN_DOCKER = process.env.HYTTE_DOCKER === '1' || fs.existsSync('/.dockerenv');
const UNRAID_NOTIFY = '/usr/local/emhttp/webGui/scripts/notify';
const KEY = path.join(DATA, 'id_ed25519'), KNOWN = path.join(DATA, 'known_hosts');
const CFG_F = path.join(DATA, 'config.json');
fs.mkdirSync(DATA, { recursive: true }); try { fs.chmodSync(DATA, 0o700) } catch (e) {}   // SSH-nøkkelen og innstillingene
const store = new Store(path.join(DEST_ROOT, '.hytte-store'));

const rd = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch (e) { return d } };
const wr = (f, o) => { fs.writeFileSync(f + '.tmp', JSON.stringify(o, null, 2)); fs.renameSync(f + '.tmp', f) };
let cfg = rd(CFG_F, {});
cfg.nodes = cfg.nodes || {};                       // navn → {user, port, loc, host?}
cfg.jobs = cfg.jobs || [];
cfg.settings = { emailSummary: false, notifyOnFail: true, verifyAfterRun: true, autoPrune: true, stagger: false, defaultLevel: 6, låsDager: 7, varselUrl: '', helsePingUrl: '', maksAlderTimer: 0, leseRøtter: ['/mnt/user'], ...(cfg.settings || {}) };
const LÅS_VALG = [1, 7, 14, 30, 90];
cfg.history = cfg.history || [];
let newKey = false; if (!cfg.apiKey) { cfg.apiKey = crypto.randomBytes(18).toString('hex'); newKey = true }
const saveCfg = () => { cfg.history = cfg.history.slice(-500); wr(CFG_F, cfg) };
if (!cfg.oppsett && (cfg.jobs.length || cfg.mirrors && cfg.mirrors.length)) { cfg.oppsett = { done: true, auto: true }; newKey = true }   // installasjoner fra før: ingen veiviser
if (newKey) saveCfg();
const slug = s => String(s).toLowerCase().normalize('NFKD').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'jobb';

// ── Logg (koordineringslogg) + SSE ──────────────────────────────────────────
const logBuf = [], clients = new Set();
function emit(type, data) { const s = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`; for (const c of clients) c.write(s) }
const LOGF = () => path.join(DATA, 'hytte.log');
function log(node, msg, kind = 'info') {
  const l = { t: Date.now(), node, msg: vask(msg), kind }; logBuf.push(l); if (logBuf.length > 200) logBuf.shift(); emit('coord.log', l);
  try { fs.appendFileSync(LOGF(), JSON.stringify(l) + '\n'); const st = fs.statSync(LOGF()); if (st.size > 4e6) { fs.renameSync(LOGF(), LOGF() + '.1') } } catch (e) {}
}
function tailFile(f, n) { try { const st = fs.statSync(f), len = Math.min(st.size, 1.5e6), fd = fs.openSync(f, 'r'), b = Buffer.alloc(len); fs.readSync(fd, b, 0, len, st.size - len); fs.closeSync(fd); return b.toString('utf8').split('\n').filter(Boolean).slice(-n) } catch (e) { return [] } }
// ── Oppdatering fra GUI ──
const REPO = 'SebastianKristo/skjold', UPD_PATH = 'backup', UPD_BRANCH = process.env.HYTTE_BRANCH || 'main', UPD_LOG = '/var/log/hytte-update.log', UPD_BIN = '/usr/local/bin/update-backup-gui';
const OPP = require('./oppdater');
const INSTALLERT = OPP.lesVersjon(__dirname), BUILD = INSTALLERT.sha;
let updCache = null, updRunning = 0;
async function updateInfo(force) {
  if (!force && updCache && Date.now() - updCache.at < 5 * 60e3) return updCache;
  const out = { at: Date.now(), current: BUILD, currentDate: INSTALLERT.dato, currentMsg: INSTALLERT.melding, version: VERSION, branch: UPD_BRANCH, latest: null, latestDate: null, behind: null, commits: [],
    canUpdate: !IN_DOCKER && (fs.existsSync(UPD_BIN) || fs.existsSync(path.join(__dirname, 'oppdater.js'))), docker: IN_DOCKER, error: null, kilde: null };
  if (IN_DOCKER) return (updCache = out);   // imaget oppdateres av Docker/Unraid, ikke herfra
  try {
    // Bare commits som endret backup/ teller. API → commit-feed → git-refs, så en sperret API ikke stopper noe.
    const c = await OPP.finnCommit({ branch: UPD_BRANCH });
    out.latest = c.sha; out.latestDate = c.dato; out.kilde = c.kilde;
    const mine = BUILD ? c.commits.findIndex(x => x.sha.startsWith(BUILD)) : -1;
    out.behind = mine >= 0 ? mine : (BUILD && c.sha.startsWith(BUILD) ? 0 : (BUILD && c.kilde !== 'git' ? c.commits.length : null));
    out.commits = (mine >= 0 ? c.commits.slice(0, mine) : c.commits.slice(0, BUILD ? 30 : 1)).filter(x => !BUILD || !x.sha.startsWith(BUILD)).map(x => ({ sha: x.sha.slice(0, 7), msg: x.melding, date: x.dato }));
  } catch (e) { out.error = e.message }
  return (updCache = out);
}
// Oppdateringsskallet peker alltid på oppdater.js her (eldre installasjoner hadde et som hentet fra et annet repo).
if (!IN_DOCKER && process.getuid && process.getuid() === 0 && fs.existsSync('/usr/local/bin') && fs.existsSync(path.join(__dirname, 'oppdater.js')) && __dirname === '/opt/backup-gui') {
  try { if ((() => { try { return fs.readFileSync(UPD_BIN, 'utf8') } catch (e) { return '' } })() !== OPP.SKALL) { fs.writeFileSync(UPD_BIN, OPP.SKALL, { mode: 0o755 }); console.log('Oppdateringsskallet er skrevet på nytt (' + UPD_BIN + ')') } } catch (e) {}
}
// Navnet på backupstedet: valgt i oppsettet, ellers navnet i tailnetet, ellers HYTTE_NAME.
const siteName = () => String((cfg.oppsett && cfg.oppsett.name) || '').trim();
let selfName = siteName() || process.env.HYTTE_NAME || 'hytte';

// ── Tailscale ────────────────────────────────────────────────────────────────
let tailnet = { ok: false, self: null, peers: [], version: null, suffix: null, t: 0 };
const pings = {};                                    // ip → {ms, tunnel, t}
function tsJSON() {
  return new Promise(ok => execFile('tailscale', ['status', '--json'], { timeout: 8000, maxBuffer: 8e6 }, (e, out) => { try { ok(e ? null : JSON.parse(out)) } catch (x) { ok(null) } }));
}
const shortName = p => (p.DNSName || '').split('.')[0] || p.HostName;
function tunnelOf(p) { if (!p.Online) return 'Frakoblet'; if (p.CurAddr) return 'Direkte'; return p.Relay ? 'DERP · ' + p.Relay : 'Direkte' }
async function refreshTailnet() {
  const j = await tsJSON(); if (!j || !j.Self) { tailnet.ok = false; return }
  const mk = (p, isSelf) => ({ name: shortName(p), host: p.HostName, dns: (p.DNSName || '').replace(/\.$/, ''), ip: (p.TailscaleIPs || [])[0] || '', ips: p.TailscaleIPs || [], os: p.OS || '', online: isSelf ? true : !!p.Online,
    lastSeen: p.LastSeen && !p.LastSeen.startsWith('0001') ? Date.parse(p.LastSeen) : null, tunnel: isSelf ? 'Lokal' : tunnelOf(p), relay: p.Relay || '', self: !!isSelf });
  const prevOnline = Object.fromEntries(tailnet.peers.map(p => [p.name, p.online]));
  tailnet = { ok: true, self: mk(j.Self, true), peers: Object.values(j.Peer || {}).map(p => mk(p)), version: (j.Version || '').split('-')[0], suffix: j.MagicDNSSuffix || '', t: Date.now() };
  selfName = siteName() || tailnet.self.name;
  for (const p of tailnet.peers) if (p.name in prevOnline && prevOnline[p.name] !== p.online) { log(p.name, p.online ? 'kom online' : 'gikk offline', p.online ? 'ok' : 'warn'); emit('node.status', { name: p.name, online: p.online, lastSeen: p.lastSeen, tunnel: p.tunnel }) }
}
function tsPing(ip) {
  return new Promise(ok => execFile('tailscale', ['ping', '--c', '1', '--timeout', '5s', ip], { timeout: 9000 }, (e, out) => {
    const m = /via (\S+) in ([\d.]+)ms/.exec(out || ''); if (!m) return ok(null);
    const derp = /^DERP\((\w+)\)/.exec(m[1]); const r = { ms: Math.round(+m[2]), tunnel: derp ? 'DERP · ' + derp[1] : 'Direkte', t: Date.now() }; pings[ip] = r; ok(r);
  }));
}
async function pingAll() { for (const p of tailnet.peers) if (p.online) await tsPing(p.ip) }
setInterval(refreshTailnet, 30000); setInterval(pingAll, 180000);
refreshTailnet().then(pingAll);

// Alle kjente noder: tailnet-peers + manuelt lagt til (host uten tailscale)
function nodeList() {
  const peers = tailnet.peers.map(p => ({ ...p, ...(cfg.nodes[p.name] || {}), ping: pings[p.ip] || null }));
  if (LOCAL) peers.unshift({ name: LOCAL, host: 'lokal', dns: '', ip: '', os: 'linux', online: true, tunnel: 'Lokal', lastSeen: null, loc: (cfg.nodes[LOCAL] || {}).loc, ping: null, local: true, root: SOURCE_ROOT });
  for (const [name, n] of Object.entries(cfg.nodes)) if (n.host && !peers.some(p => p.name === name)) peers.push({ name, host: n.host, dns: n.host, ip: n.host, os: n.os || '', online: n.online ?? true, tunnel: 'Uten tailscale', lastSeen: null, ...n, ping: null, manual: true });
  return peers;
}
function classify(n) {
  if (n.local) return 'server';
  const os = (n.os || '').toLowerCase(), h = ((n.host || '') + ' ' + (n.name || '')).toLowerCase();
  if (/android|ios|ipados/.test(os) || /iphone|ipad|pixel|galaxy|phone|tablet/.test(h)) return /ipad|tablet|tab\b/.test(h) || os === 'ipados' ? 'tablet' : 'mobile';
  if (/homeassistant|hass|esp|shelly|tasmota|iot|pikvm|octo/.test(h)) return 'iot';
  if (/macbook|mbp|mba|laptop|thinkpad/.test(h)) return 'laptop';
  if (/windows|macos/.test(os)) return 'desktop';
  return 'server';
}
const nodeByName = n => nodeList().find(x => x.name === n);

// ── SSH ──────────────────────────────────────────────────────────────────────
if (!fs.existsSync(KEY)) execFile('ssh-keygen', ['-t', 'ed25519', '-N', '', '-C', 'hytte', '-f', KEY], () => {});
const pubKey = () => { try { return fs.readFileSync(KEY + '.pub', 'utf8').trim() } catch (e) { return '' } };
const q = s => "'" + String(s).replace(/'/g, "'\\''") + "'";
// Brukernavn, vert og port sjekkes, så ingenting fra GUI-et kan bli et ssh-valg (f.eks. «-oProxyCommand=…»).
const GYLDIG_BRUKER = /^[a-z_][a-z0-9_.-]{0,31}$/i, GYLDIG_VERT = /^[A-Za-z0-9][A-Za-z0-9.:_%-]{0,252}$/;
function sshTarget(name) {
  const n = nodeByName(name) || { name, ip: name }, c = cfg.nodes[name] || {};
  const user = c.user || 'root', host = String(n.ip || n.host || name), port = +(c.port || 22);
  if (!GYLDIG_BRUKER.test(user)) throw new Error(`Ugyldig brukernavn for ${name}`);
  if (!GYLDIG_VERT.test(host)) throw new Error(`Ugyldig adresse for ${name}`);
  if (!(Number.isInteger(port) && port > 0 && port < 65536)) throw new Error(`Ugyldig port for ${name}`);
  // Over internett (DERP-relé eller en maskin uten Tailscale) lønner komprimering seg. På hjemmenettet og direkte
  // Tailscale gjør den bare CPU-en til flaskehalsen.
  const wan = !!(n.manual || /^DERP/.test(n.tunnel || '') || (n.ping && /^DERP/.test(n.ping.tunnel || '')));
  return { addr: user + '@' + host, port: String(port), wan };
}
// aes128-gcm er raskest med AES-NI (x86), chacha20 på ARM uten. Klienten foreslår begge; serveren velger første felles.
const SSH_CIPHERS = 'aes128-gcm@openssh.com,chacha20-poly1305@openssh.com,aes256-gcm@openssh.com';
const sshArgs = t => ['-i', KEY, '-p', t.port, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', '-o', 'ServerAliveInterval=30', '-o', 'StrictHostKeyChecking=accept-new', '-o', 'UserKnownHostsFile=' + KNOWN,
  '-o', 'Ciphers=' + SSH_CIPHERS, '-o', 'Compression=' + (t.wan ? 'yes' : 'no'), '-o', 'IPQoS=throughput', '-T', t.addr];
// rsync: -z bare over internett, ellers -W (hele filer, ingen delta-regning når nettet er raskere enn CPU-en).
// Aldri --inplace: versjonene og speilene skal skrives som nye filer.
const rsyncValg = node => { if (!node || isLocal(node)) return ['-W']; try { return sshTarget(node).wan ? ['-z'] : ['-W'] } catch (e) { return [] } };
// Kjører en kommando på noden: over SSH, eller rett her med sh når noden er den lokale kilden.
const nodeCmd = (node, cmd) => isLocal(node) ? ['sh', ['-c', cmd]] : ['ssh', [...sshArgs(sshTarget(node)), cmd]];
function ssh(node, cmd, ms = 20000) {
  let bin, args; try { [bin, args] = nodeCmd(node, cmd) } catch (e) { return Promise.reject(e) }
  return new Promise((ok, no) => execFile(bin, args, { timeout: ms, maxBuffer: 64e6 }, (e, out, err) =>
    e ? no(new Error((err || e.message).trim().split('\n').pop() || (isLocal(node) ? 'Kommandoen feilet' : 'SSH feilet'))) : ok(out)));
}
const nodeSpawn = (node, cmd) => { const [bin, args] = nodeCmd(node, cmd); return spawn(bin, args) };
// Varsler går via Unraid sitt notify-skript på valgt node. Finnes det ikke (f.eks. i Docker), havner varselet i loggen.
// I tillegg kan varselet gå til en webhook (ntfy eller lignende, Innstillinger → Varsler).
function notify(subject, desc, level = 'normal') {
  const n = cfg.settings.notifyNode, cmd = LT.kmd.varsel(subject, desc, level);
  if (cfg.settings.varselUrl) {
    try {
      const u = sjekkUrl(cfg.settings.varselUrl), t = '=?UTF-8?B?' + Buffer.from(subject).toString('base64') + '?=';
      tryggFetch(u, { method: 'POST', redirect: 'manual', headers: { Title: t, Priority: level === 'alert' ? '5' : level === 'warning' ? '4' : '3', Tags: level === 'alert' ? 'rotating_light' : 'floppy_disk', 'content-type': 'text/plain; charset=utf-8' }, body: desc, signal: AbortSignal.timeout(10000) })
        .then(r => r.arrayBuffer()).catch(e => log(selfName, 'Varsel til webhook feilet: ' + e.message, 'warn'));
    } catch (e) { log(selfName, 'Varseladressen er ugyldig: ' + e.message, 'warn') }
  }
  const fallback = why => log(selfName, `Varsel (${why}): ${subject} – ${desc}`, level === 'alert' ? 'fail' : level === 'warning' ? 'warn' : 'info');
  if (!n) { if (IN_DOCKER) fallback('ingen varslingsnode'); return Promise.resolve() }
  if (isLocal(n) && !fs.existsSync(UNRAID_NOTIFY)) { fallback('Unraid-varsler finnes ikke i containeren'); return Promise.resolve() }
  return ssh(n, cmd).catch(e => fallback(`kunne ikke sende via ${n}: ${e.message}`));
}

// ── Speil (vanlige filkopier) og Skjold Musikk ───────────────────────────────
let tjenester = null;   // Skjold-tjenestene på samme konto (lages etter Skjold Cloud, under)
const mirrors = require('./mirror')({ cfg, saveCfg, log, emit, sshArgs, sshTarget, nodeByName, DEST_ROOT, isLocal, SOURCE_ROOT, under, selfName: () => selfName, rsyncValg, storeRoot: store.root,
  autoMusikk: () => (tjenester ? tjenester.musikkStatus() : null) });

// ── Reserve på hytta: kopi av Skjold-tjenestene hjemme, overtakelse og tilbakeføring (reserve.js) ──
const reserve = require('./reserve')({ cfg, saveCfg, log, emit, DEST_ROOT, DATA, isLocal, port: PORT, vaktPort: () => (process.env.VAKT_PORT === undefined ? 8091 : +process.env.VAKT_PORT) || PORT, nodeCmd, sshArgs, sshTarget, rsyncValg, storeRoot: store.root,
  notify: (s, d, l) => notify(s, d, l), tailnet: () => tailnet });
reserve.start();

// ── Innlogging ───────────────────────────────────────────────────────────────
const hash = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
const sessions = new Map(), sessionInfo = new Map();   // økt → utløp, og hvordan økten ble startet (passord, passkey, qr, skjold)
const sessTok = req => { const m = /(?:^|;\s*)bsid=([a-f0-9]+)/.exec(req.headers.cookie || ''); return m ? m[1] : '' };
const authed = req => { const t = sessions.get(sessTok(req)); return !!(t && t > Date.now()) };
const me = req => authed(req) ? (sessionInfo.get(sessTok(req)) || { via: 'passord' }) : null;
let login = null;   // «Logg inn med Skjold» (skjold-login.js), når Skjold Cloud-koden finnes
const auth = require('./auth')({ cfg, saveCfg, sessions, sessionInfo, hash, log, selfName: () => selfName, skjoldReady: () => !!(login && login.ready()), qrBase: () => login ? login.qrBase() : '',
  musikkUrl: () => { const sk = mirrors.state().skjold; return sk.auto && !sk.error ? sk.autoUrl : '' } });

// ── Videresending for Skjold Media (videresend.js): TV-kanaler hentet gjennom denne noden, med token og tillatte verter ──
// Mangler fila (en LXC som har oppdatert seg fra en eldre fil-liste), finnes ikke videresendingen.
let videresend = { publicRoute: async () => false, route: async () => false };
try {
  videresend = require('./videresend')({ cfg, saveCfg, log: (m, k) => log(selfName, m, k), navn: () => siteName() || selfName, versjon: VERSION,
    adresse: () => (tailnet.self ? `http://${tailnet.self.dns || tailnet.self.ip}:${VAKT_PORT || PORT}` : '') });
} catch (e) { console.error('Videresendingen er ikke tilgjengelig: ' + e.message) }

// Ekstra bekreftelse (slette-PIN, passkey eller passord) før noe kan slette eller svekke versjonene (bekreft.js)
const bekreft = require('./bekreft')({ cfg, saveCfg, auth, log: (m, k) => log(selfName, m, k) });

// ── Lesetilgang hjemme: linjen til authorized_keys («Kopier til Unraid») ──
function lesetilgang() {
  const self = tailnet.self || {}, ips = [];
  if (tailnet.ok && tailnet.self) ips.push(...(tailnet.self.ips || [tailnet.self.ip]).filter(Boolean));
  if (Array.isArray(cfg.settings.ekstraFra)) ips.push(...cfg.settings.ekstraFra);
  const R = require('./reserve');
  let linje = '', feil = '';
  try { linje = LT.authorizedKeysLinje({ pubkey: pubKey(), fra: ips, røtter: cfg.settings.leseRøtter, sqliteSh: R.SQLITE_SH, sqliteJs: R.SQLITE_JS }) } catch (e) { feil = e.message }
  return { linje, feil, fra: ips, låst: ips.length > 0, røtter: cfg.settings.leseRøtter, versjon: LT.VERSJON, navn: self.name || selfName };
}

// ── ZFS-snapshots på verten (Proxmox): synlige inne i LXC-en i .zfs/snapshot, men kan ikke slettes herfra ──
function zfsSnapshots() {
  const kald = (() => { try { return JSON.parse(fs.readFileSync(path.join(DEST_ROOT, '.kaldkopi.json'), 'utf8')) } catch (e) { return null } })();
  return { ...zfsSnap(), kald };
}
function zfsSnap() {
  const d = path.join(DEST_ROOT, '.zfs', 'snapshot');
  try {
    const navn = fs.readdirSync(d).filter(n => !n.startsWith('.'));
    const tider = navn.map(n => { const m = /(\d{4})-(\d\d)-(\d\d)[_T](\d\d)[:.]?(\d\d)/.exec(n); return m ? Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00`) : 0 }).filter(Boolean).sort();
    return { finnes: true, antall: navn.length, siste: tider.length ? tider[tider.length - 1] : null, eldste: tider.length ? tider[0] : null };
  } catch (e) { return { finnes: false, antall: 0 } }
}

// ── Skjold Cloud ─────────────────────────────────────────────────────────────
// Kobling med SKJOLD_CLOUD_KEY eller kode, Skjold-adressen (cloudflared) og «Logg inn med Skjold».
// Mangler filene (f.eks. en LXC som har oppdatert seg fra en eldre fil-liste), kjører Backup som før.
let cloud = null;
// Naboene kommer fra cloud.naboer('') (alle typer), og huskes i fem minutter.
const appvelger = require('./appvelger').lagAppvelger({ her: 'backup',
  cloudUrl: () => { const s = cloud && cloud.status(); return s && s.connected ? s.cloudUrl : null },
  naboer: () => cloud.naboer('') });
try {
  const C = require('./cloud');
  const tunnel = C.createTunnel({ log: m => log(selfName, 'Skjold Cloud: ' + m, 'info') });
  cloud = C.createCloud({ dataDir: DATA, tunnel, version: VERSION, port: PORT, log: m => log(selfName, 'Skjold Cloud: ' + m, /feilet|avvist|ugyldig/i.test(m) ? 'warn' : 'info'),
    retryMs: +process.env.SKJOLD_CLOUD_RETRY_MS || 30000, hjerteslagMs: +process.env.SKJOLD_CLOUD_HJERTESLAG_MS || 3 * 60000 });
  login = require('./skjold-login')({ cfg, saveCfg, cloud, auth, log: m => log(selfName, m, /feilet|avviste/i.test(m) ? 'warn' : 'ok') });
} catch (e) { console.error('Skjold Cloud er ikke tilgjengelig: ' + e.message) }

// ── Backupstedene (nedtrekkslista oppe til høyre) ───────────────────────────
const steder = require('./steder')({ cfg, tailnet: () => tailnet, cloud: () => cloud,
  meg: () => ({ navn: siteName() || selfName, url: cloud ? cloud.publicUrl() : '', ip: tailnet.self ? tailnet.self.ip : '', tailnetUrl: tailnet.self ? `http://${tailnet.self.dns || tailnet.self.ip}:${PORT}` : '' }) });
// ── Skjold-tjenestene på samme konto (tjenester.js): funnet via Skjold Cloud, forslag i veiviseren ──
// Mangler fila (en LXC som har oppdatert seg fra en eldre fil-liste), kjører Backup som før uten forslagene.
try {
  tjenester = require('./tjenester')({ cfg, saveCfg, log: (m, k) => log(selfName, m, k), emit, cloud: () => cloud, tailnet: () => tailnet,
    LOCAL, SOURCE_ROOT, DEST_ROOT, slug, upsertJob: b => upsertJob(b), reserveTjenester: reserve.TJENESTER, startReserve: () => reserve.start() });
} catch (e) {
  console.error('Skjold-tjenestene er ikke tilgjengelige: ' + e.message);
  const tom = () => ({ cloud: false, at: 0, feil: 'Oppdater Skjold Backup', tjenester: [], forslag: [] });
  tjenester = { oppdater: async () => [], visning: tom, settOpp: () => ({ laget: [], feil: [] }), musikkStatus: async () => null };
}
if (cloud) cloud.onPaired(() => { tjenester.oppdater().then(() => mirrors.pollSkjold()).catch(() => {}) });

// ── Statussiden, varslingssenteret og «Oppdater» i Skjold Cloud (skjold-cloud-status.js) ──
// Varsler: backup feilet, vakten stoppet en jobb, gjenopprettingstesten feilet og disken er nesten full. Samlet og begrenset
// i skjold-cloud-status.js; uten Skjold Cloud skjer ingenting. Mangler fila (eldre fil-liste), kjører Backup som før.
let CS = null;
try { CS = require('./skjold-cloud-status') } catch (e) { console.error('Statussiden i Skjold Cloud er ikke tilgjengelig: ' + e.message) }
const skyVarsler = CS ? CS.lagVarsler({ send: v => (cloud ? cloud.varsel(v) : { status: 0 }), tjeneste: 'Skjold Backup', samleMs: +process.env.SKJOLD_CLOUD_VARSEL_MS || 30e3, log: m => log(selfName, 'Skjold Cloud: ' + m, 'warn') })
  : { varsle: () => false, glem() {}, stopp() {} };
const skyLenke = () => (cloud ? cloud.lenke('/') : '');
const PROSESS = crypto.randomBytes(6).toString('hex');   // denne kjøringen (en ny prosess etter omstart får en ny)
const likSha = (a, b) => !!a && !!b && (a.startsWith(b) || b.startsWith(a));
const forrigeVersjon = () => OPP.lesVersjon(path.join(__dirname, '.forrige'));
const oppdKommando = () => fs.existsSync(UPD_BIN) ? UPD_BIN : fs.existsSync(path.join(__dirname, 'oppdater.js')) ? `${process.execPath} ${path.join(__dirname, 'oppdater.js')}` : '';
// Oppdateringen kjører utenfor tjenesten (systemd-run), så den overlever at tjenesten startes på nytt. arg: '' (siste) eller '--tilbake'.
function startOppdatering(arg, hvem) {
  const oppd = oppdKommando();
  updRunning = Date.now(); log(selfName, (arg === '--tilbake' ? 'Tilbakerulling' : 'Oppdatering') + ' startet fra ' + hvem, 'info');
  try { fs.appendFileSync(UPD_LOG, `\n=== ${new Date().toISOString()} ${arg === '--tilbake' ? 'tilbakerulling' : 'oppdatering'} startet fra ${hvem} ===\n`) } catch (e) {}
  const cmd = `BRANCH=${q(UPD_BRANCH)} PORT=${PORT} ${oppd}${arg ? ' ' + arg : ''} >> ${UPD_LOG} 2>&1`;
  let fell = false; const fallback = () => { if (fell) return; fell = true; spawn('setsid', ['/bin/bash', '-c', cmd], { detached: true, stdio: 'ignore' }).unref() };
  const child = spawn('systemd-run', ['--unit=hytte-update-' + Date.now(), '--collect', '--quiet', '/bin/bash', '-c', cmd], { stdio: 'ignore' });
  child.on('error', fallback); child.on('exit', code => { if (code) fallback() });
}
let skyKommandoer = { håndter() {}, ventende: () => null, ferdig: async () => {} };
// Etter omstart (eller når oppdateringen aldri startet tjenesten på nytt): meld «ok» eller «feil» til Skjold Cloud.
function sjekkVentende(tidsavbrudd = false) {
  const v = skyKommandoer.ventende();
  if (!v) return;
  const byttet = BUILD && !likSha(v.fra, BUILD) && (!v.mål || likSha(v.mål, BUILD));
  if (byttet) return skyKommandoer.ferdig(v.id, { versjon: VERSION, melding: (v.type === 'rull-tilbake' ? 'Rullet tilbake til ' : 'Oppdatert til ') + VERSION + ' (' + BUILD.slice(0, 7) + ')' });
  if (v.prosess === PROSESS && !tidsavbrudd) return;   // samme prosess: oppdateringen kjører fortsatt
  const linjer = tailFile(UPD_LOG, 20), siste = linjer.filter(l => /^✗/.test(l)).pop() || linjer.pop() || '';
  skyKommandoer.ferdig(v.id, { feil: (v.type === 'rull-tilbake' ? 'Tilbakerullingen' : 'Oppdateringen') + ' ble ikke installert' + (siste ? ': ' + siste.replace(/^✗\s*/, '') : '. Se oppdateringsloggen i Skjold Backup.') });
}
let utlogging = null;
if (cloud && CS) {
  const kanSelv = () => !IN_DOCKER && !!oppdKommando();
  skyKommandoer = CS.lagKommandoer({ fil: path.join(DATA, 'cloud-kommandoer.json'), meld: (id, st, e) => cloud.meldKommando(id, st, e), log: m => log(selfName, 'Skjold Cloud: ' + m, 'warn'),
    async utfor(k, { husk }) {
      if (IN_DOCKER) throw new Error('Skjold Backup kjører i Docker. Oppdater imaget i Unraid (Docker → Check for Updates) eller med docker compose pull.');
      if (!kanSelv()) throw new Error('Fant ikke oppdateringen. Kjør installeren én gang fra Proxmox.');
      if (Date.now() - updRunning < 60e3) throw new Error('En oppdatering kjører allerede.');
      const tilbake = k.type === 'rull-tilbake', f = forrigeVersjon();
      if (tilbake && (!f.sha || likSha(f.sha, BUILD))) throw new Error('Fant ingen forrige versjon å gå tilbake til.');
      husk({ fra: BUILD, mål: tilbake ? f.sha : '', prosess: PROSESS });   // før omstarten
      startOppdatering(tilbake ? '--tilbake' : '', 'Skjold Cloud');
      // Startes ikke tjenesten på nytt (feil før filene ble byttet), meldes feilen etter ti minutter.
      setTimeout(() => sjekkVentende(true), 10 * 60e3).unref();
      return { omstart: true };
    } });
  cloud.koble({ kommandoer: l => skyKommandoer.håndter(l), felt: async ({ offentlig, lokal }) => {
    const disk = CS.diskHelse([{ navn: 'arkiv', sti: DEST_ROOT }, { navn: 'data', sti: DATA }]);
    for (const d of CS.fulleDisker(disk, 90)) skyVarsler.varsle({ nivå: d.prosent >= 97 ? 'kritisk' : 'advarsel', nøkkel: 'disk:' + d.navn + ':' + (d.prosent >= 97 ? 'k' : 'a'),
      tittel: 'Disken til Skjold Backup er nesten full', tekst: (d.navn === 'arkiv' ? 'Arkivet' : 'Datamappa') + ': ' + d.prosent + ' % brukt. Kort ned lagringstiden eller gi disken mer plass.', lenke: skyLenke() });
    const sist = cfg.history.filter(h => h.status === 'ok' || h.status === 'warn').slice(-1)[0];
    let oppdatering = { kan_oppdatere: false, kan_rulle_tilbake: false };
    if (!IN_DOCKER) {
      // GitHub spørres høyst hver halvtime herfra (knappen i GUI-et har sin egen cache på fem minutter).
      const u = updCache && Date.now() - updCache.at < 30 * 60e3 ? updCache : await updateInfo(true).catch(() => null);
      const f = forrigeVersjon(), harForrige = !!f.sha && !likSha(f.sha, BUILD);
      // Versjonene er commits: «3.7.0+2» betyr to nye commits etter 3.7.0, og er nyere enn 3.7.0 i Skjold Cloud.
      const ny = !!(u && u.latest && BUILD && !likSha(u.latest, BUILD));
      oppdatering = { siste_versjon: ny ? VERSION + '+' + Math.max(1, u.behind || 1) : VERSION, kan_oppdatere: kanSelv(), kan_rulle_tilbake: kanSelv() && harForrige,
        ...(harForrige ? { forrige_versjon: f.sha.slice(0, 7) } : {}) };
    }
    return { helse: { disk, backup_sist: sist ? new Date(sist.end || sist.start).toISOString() : null }, oppdatering,
      ...(cloud.oidc() ? { oidc: CS.oidcFelt({ offentlig, lokal }) } : {}) };
  } });
  // Felles utlogging fra Skjold Cloud: avslutter øktene som ble startet med «Logg inn med Skjold».
  utlogging = CS.lagUtlogging({ issuer: () => (cloud.oidc() || {}).issuer || '', klient: () => (cloud.oidc() || {}).client_id || '',
    log: m => log(selfName, m, /Avviste/.test(m) ? 'warn' : 'info'),
    avslutt({ sub, sid }) {
      let n = 0;
      for (const [t, m] of sessionInfo) {
        if (!m || m.via !== 'skjold') continue;
        if (sid ? m.sid === sid && (!sub || m.sub === sub) : sub && m.sub === sub) { sessions.delete(t); sessionInfo.delete(t); n++ }
      }
      return n;
    } });
}
setTimeout(() => { tjenester.oppdater().then(() => mirrors.pollSkjold()).catch(() => {}) }, 5000).unref();
// Nodene som er relevante for Backup: kilder for jobber og speil, de andre backupstedene og nodene reserven bruker.
function relevante() {
  const s = new Set([...cfg.jobs.map(j => j.node), ...(cfg.mirrors || []).map(m => m.node), ...steder.noder()]);
  const r = cfg.reserve || {}; for (const n of [r.hjemNode, r.dockerNode, r.hjemTailscale]) if (n) s.add(n);
  for (const t of Object.values(r.tjenester || {})) if (t && t.hjemNode) s.add(t.hjemNode);
  if (cfg.settings.notifyNode) s.add(cfg.settings.notifyNode);
  return [...s];
}

// ── Unntak ───────────────────────────────────────────────────────────────────
// Unntak: «*.tmp» gjelder i alle undermapper, «cache/» er en mappe. Med / i mønsteret, eller / først (som i .gitignore),
// gjelder det fra toppen av jobbmappa: «/*.db» er bare databasene øverst, ikke kopiene i hytte/db/.
function excluder(list) {
  const rx = (list || []).filter(Boolean).map(p => {
    const dir = p.endsWith('/'), topp = p.startsWith('/'), pat = p.replace(/^\/+/, '').replace(/\/$/, ''), re = pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]');
    return topp || pat.includes('/') ? new RegExp('^' + re + (dir ? '(/|$)' : '$')) : new RegExp('(^|/)' + re + (dir ? '(/|$)' : '$'));
  });
  return p => rx.some(r => r.test(p));
}

// ── Kjøring ──────────────────────────────────────────────────────────────────
let running = null; const queue = [];
function enqueue(job, why) {
  if ((running && running.id === job.id) || queue.some(x => x.id === job.id)) return false;
  if (job.blokkert) { if (why !== 'plan') log(selfName, `${job.id} venter på at du ser på versjonen vakten stoppet`, 'warn'); return 'blokkert' }
  const n = nodeByName(job.node); if (n && !n.online) { job.waiting = true; saveCfg(); log(job.node, `${job.id} venter på node`, 'warn'); return 'waiting' }
  job.waiting = false; queue.push({ id: job.id, why }); setImmediate(next); emit('job.status', { id: job.id, status: 'queued' }); return true;
}
const snapId = d => { const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}` };
// Eksterne disker i Skjold Drive (drive-disker.js): leses gjennom Drive med tjenestetoken, ikke over SSH.
let diskJobb = null, disker = { erDisk: () => false, vaskKilde: () => null };
try { disker = require('./drive-disker') } catch (e) { /* eldre fil-liste: ingen diskjobber */ }
async function runJob(job, run) {
  if (disker.erDisk(job)) {
    if (!diskJobb) diskJobb = disker.lagDiskJobb({ store, BLOCK, DATA, excluder, snapId, tilgang: id => tjenester.tilgang(id) });
    return diskJobb.kjør(job, run);
  }
  return kjørJobb(job, run, { store, ssh, nodeSpawn, excluder, snapId, isLocal, under, SOURCE_ROOT });
}
// sha256 for noen filer i kilden (: skjold-les sjekksum). Gir sti → sha.
async function sjekksummer(node, src, stier) {
  const outp = await new Promise(ok => {
    let p; try { p = nodeSpawn(node, LT.kmd.sjekksum(src)) } catch (e) { return ok('') }
    let out = ''; p.stdout.on('data', d => out += d); p.on('error', () => ok('')); p.on('close', () => ok(out));
    const t = setTimeout(() => { try { p.kill() } catch (e) {} }, 180000); p.on('close', () => clearTimeout(t));
    p.stdin.on('error', () => {}); p.stdin.end(stier.join('\0') + '\0');
  });
  const remote = {}; for (const l of outp.split('\n')) { const r = /^([a-f0-9]{64})\s+\*?(.+)$/.exec(l); if (r) remote[r[2]] = r[1] }
  return remote;
}
async function verify(job, m) {
  if (disker.erDisk(job)) return { checked: 0, bad: 0 };   // disken nås bare gjennom Drive (ingen sha256sum der)
  const files = m.entries.filter(e => e[1] === 'f' && e[2] > 0 && e[2] < 200e6); if (!files.length) return { checked: 0, bad: 0 };
  const pick = []; for (let i = 0, n = Math.min(25, files.length); i < n; i++) pick.push(files.splice(Math.floor(Math.random() * files.length), 1)[0]);
  const remote = await sjekksummer(job.node, m.src.path, pick.map(e => e[0]));
  // Sjekk også at blokkene i arkivet gir samme sjekksum
  let bad = 0, checked = 0;
  for (const e of pick) { if (!remote[e[0]]) continue; checked++; const h = crypto.createHash('sha256'); for (const b of store.readFile(e)) h.update(b); const d = h.digest('hex'); if (d !== e[6] || remote[e[0]] !== e[6]) bad++ }
  return { checked, bad };
}
// ── Ukentlig gjenopprettingstest (gjenopprettingstest.js) ──
// Kilden: på denne serveren leses fila direkte (størrelse, endringstid og sha256). Over SSH bare sha256 (lesetilgangen
// gir ikke mer), og da teller et avvik som «endret i kilden». Diskjobber (Skjold Drive) sjekkes bare mot arkivet.
async function kildeSjekk(job, filer, m) {
  if (disker.erDisk(job)) return null;
  const src = String((m.src && m.src.path) || job.path).replace(/\/+$/, '') || '/';
  if (isLocal(job.node)) {
    if (!under(src, SOURCE_ROOT)) return null;
    const ut = new Map();
    for (const e of filer) {
      const f = path.join(src, e[0]); if (!under(f, src)) continue;
      try {
        const st = fs.statSync(f); if (!st.isFile()) continue;
        const h = crypto.createHash('sha256');
        await new Promise((ok, no) => fs.createReadStream(f).on('data', d => h.update(d)).on('end', ok).on('error', no));
        ut.set(e[0], { sha: h.digest('hex'), size: st.size, mtime: Math.floor(st.mtimeMs / 1000) });
      } catch (x) { /* borte eller låst: ukjent */ }
    }
    return ut;
  }
  const n = nodeByName(job.node); if (n && n.online === false) return null;
  const r = await sjekksummer(job.node, src, filer.map(e => e[0]));
  return new Map(Object.entries(r).map(([k, v]) => [k, { sha: v }]));
}
let gjt = { kjør: async () => null, tikk: () => false, sistFor: () => null, visning: () => null, settInnstillinger: () => null, kjører: () => false };
try {
  gjt = require('./gjenopprettingstest')({ store, jobber: () => cfg.jobs, fil: path.join(DATA, 'gjenopprettingstest.json'), tmpRot: path.join(DEST_ROOT, '.skjold-gjenopprettingstest'),
    kilde: kildeSjekk, log: (m, k) => log(selfName, m, k), emit, navn: () => siteName() || selfName,
    varsle: (s, d, l) => { if (l === 'alert' || l === 'warning') skyVarsler.varsle({ nivå: l === 'alert' ? 'kritisk' : 'advarsel', nøkkel: 'gjt:' + s, tittel: s.replace(/^Skjold Backup: /, ''), tekst: d, lenke: skyLenke() }); return notify(s, d, l) } });
} catch (e) { console.error('Gjenopprettingstesten er ikke tilgjengelig: ' + e.message) }
// ── Arkivsjekken (arkivsjekk.js): litt av arkivet hver natt, til alle blokkene er sjekket mot sha256 ──
let ark = { kjør: async () => null, tikk: () => false, visning: () => null, settInnstillinger: () => null, kjører: () => false };
try {
  ark = require('./arkivsjekk')({ store, fil: path.join(DATA, 'arkivsjekk.json'), log: (m, k) => log(selfName, m, k), emit, navn: () => siteName() || selfName,
    varsle: (s, d, l) => { skyVarsler.varsle({ nivå: 'kritisk', nøkkel: 'ark:' + s, tittel: s.replace(/^Skjold Backup: /, ''), tekst: d, lenke: skyLenke() }); return notify(s, d, l) } });
} catch (e) { console.error('Arkivsjekken er ikke tilgjengelig: ' + e.message) }

// ── Kryss-kopi mellom boliger (kryss.js): kryptert kopi til den andre Skjold Backup-en, og mottak fra den ──
// En versjon som hentes tilbake fra den andre boligen, får en jobb (av) hvis den ikke finnes her, så den vises under Filer.
function sikreJobb(m) {
  if (cfg.jobs.some(j => j.id === m.job)) return;
  cfg.jobs.push({ id: m.job, node: String((m.src && m.src.node) || ''), path: String((m.src && m.src.path) || '/'), level: m.level || 6, retentionDays: 30, excludes: [], enabled: false, vakt: true,
    created: Date.now(), fraKryss: true, schedule: { type: 'daily', time: '02:00', day: 0 } });
  saveCfg();
}
let kryss = { publicRoute: async () => false, route: async () => false, tikk: () => 0, opptatt: () => false, visning: () => null };
try {
  kryss = require('./kryss')({ cfg, saveCfg, store, rot: path.join(DEST_ROOT, '.skjold-kryss'), nøkkelFil: path.join(DATA, 'kryss-nokkel'), log: (m, k) => log(selfName, m, k),
    varsle: (s, d, l) => notify(s, d, l), emit, navn: () => siteName() || selfName, låsDager: () => cfg.settings.låsDager, sikreJobb });
} catch (e) { console.error('Kryss-kopi er ikke tilgjengelig: ' + e.message) }

async function next() {
  if (running || !queue.length) return;
  const { id, why } = queue.shift(), job = cfg.jobs.find(j => j.id === id); if (!job) return next();
  const run = { id: job.id, why, start: Date.now(), pct: 0, done: 0, total: 0, phase: 'liste' }; running = run;
  log(selfName, `starter ${job.id} (${job.node} → ${selfName})`, 'run'); emit('job.status', { id: job.id, status: 'running' });
  let status = 'ok', msg = '', m = null;
  try {
    const r = await runJob(job, run);
    if (job.godkjennNeste) { delete job.godkjennNeste; saveCfg() }
    if (r.ventende) {
      // Vakten slo til: forrige versjon står urørt, den nye er lagt til side, og jobben står til noen har sett på det.
      const v = r.ventende; status = 'blokkert';
      job.blokkert = { snap: v.id, at: Date.now(), grunner: r.vurdering.grunner, tall: r.vurdering.tall };
      msg = 'Stoppet: mulig løsepengevirus. ' + r.vurdering.grunner.join('. ') + '. Forrige versjon er tatt vare på.';
      notify(`Skjold Backup stoppet ${job.id}: mulig løsepengevirus`, r.vurdering.grunner.join('. ') + `. Ingen ny versjon er lagret. Se på det i Skjold Backup (${siteName() || selfName}) og godkjenn eller forkast.`, 'alert');
      skyVarsler.varsle({ nivå: 'kritisk', nøkkel: 'vakt:' + job.id, tittel: `Vakten stoppet ${job.id}: mulig løsepengevirus`,
        tekst: r.vurdering.grunner.join('. ') + '. Forrige versjon er tatt vare på. Godkjenn eller forkast i Skjold Backup.', lenke: skyLenke() });
      throw Object.assign(new Error(msg), { blokkert: true });
    }
    m = r.m;
    msg = `${fmtB(m.stats.newBytes)} nye data · ${m.stats.changed} endrede filer`;
    if (r.vanished) { status = 'warn'; msg = `${r.vanished} ${r.vanished === 1 ? 'fil' : 'filer'} kunne ikke leses (låst eller slettet underveis). Resten er sikret.` }
    if (cfg.settings.verifyAfterRun) { run.phase = 'verifiserer'; const v = await verify(job, m); if (v.bad) { status = 'warn'; msg = `Verifisering: ${v.bad} av ${v.checked} filer avviker` } else if (v.checked) msg += ` · ${v.checked} sjekksummer OK` }
  } catch (e) { status = e.blokkert ? 'blokkert' : 'fail'; msg = e.message }
  const rec = { id: crypto.randomBytes(4).toString('hex'), job: job.id, start: run.start, end: Date.now(), status, message: msg, snap: m && m.id, newBytes: m ? m.stats.newBytes : 0 };
  cfg.history.push(rec); job.last = { status, end: rec.end, message: msg }; saveCfg();
  log(selfName, status === 'fail' ? `${job.id} feilet: ${msg}` : status === 'blokkert' ? `${job.id}: ${msg}` : `${job.id} ferdig · snapshot ${m.id} · ${fmtB(m.stats.newBytes)} nye blokker`, status === 'blokkert' ? 'fail' : status);
  if (status === 'fail' && cfg.settings.notifyOnFail) {
    notify(`Backup feilet: ${job.id}`, msg, 'alert');
    skyVarsler.varsle({ nivå: 'advarsel', nøkkel: 'jobb:' + job.id, tittel: `Backup feilet: ${job.id}`, tekst: msg, lenke: skyLenke() });
  }
  if (status === 'ok' || status === 'warn') skyVarsler.glem('jobb:' + job.id);   // neste feil varsles igjen
  running = null; emit('job.status', { id: job.id, status });
  if (cfg.settings.autoPrune && status !== 'fail' && status !== 'blokkert') prune();
  next();
}
const fmtB = b => b == null ? '—' : b >= 1e12 ? (b / 1e12).toFixed(2) + ' TB' : b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b >= 1e6 ? Math.round(b / 1e6) + ' MB' : b >= 1e3 ? Math.round(b / 1e3) + ' kB' : b + ' B';

// ── Opprydding ───────────────────────────────────────────────────────────────
// Den eneste som sletter versjoner. Den nyeste beholdes alltid, og ingen versjon slettes før den er eldre enn både
// lagringstiden og versjonslåsen. Jobber som venter på godkjenning (vakten) ryddes ikke.
function prune() {
  // Venter mens gjenopprettingstesten eller kryss-kopien leser blokkene
  if (running || gjt.kjører() || kryss.opptatt() || ark.kjører()) return; let removed = 0; const lås = Math.max(1, +cfg.settings.låsDager || 7);
  for (const j of cfg.jobs) { if (j.blokkert) continue; const snaps = store.listSnaps(j.id), keep = Math.max(j.retentionDays || 30, lås) * 864e5;
    for (const s of snaps.slice(0, -1)) if (Date.now() - s.createdAt > keep) { try { if (store.dropSnap(j.id, s.id, { låsDager: lås })) removed++ } catch (e) { log(selfName, e.message, 'warn') } } }
  if (removed) { const g = store.gc(); log(selfName, `opprydding: ${removed} snapshots og ${g.blocks} blokker fjernet (${fmtB(g.bytes)})`, 'ok') }
}

// ── Friskhetsvakten (friskhet.js): varsel når en jobb ikke har fått en ny versjon på for lenge ──
// Og en ping til en ekstern overvåker (Uptime Kuma push, Healthchecks) når alt er ferskt, så du får vite det også
// når Skjold Backup selv har stoppet.
let friskhet = { tikk: () => null, status: () => null };
try {
  friskhet = require('./friskhet')({ jobber: () => cfg.jobs, innstillinger: () => cfg.settings,
    sisteOk: j => { const s = store.listSnaps(j.id); const ok = j.last && (j.last.status === 'ok' || j.last.status === 'warn') ? +j.last.end || 0 : 0;
      return Math.max(s.length ? s[s.length - 1].createdAt : 0, ok) },
    varsle: (tittel, tekst, id) => { skyVarsler.varsle({ nivå: 'advarsel', nøkkel: 'gammel:' + id, tittel: tittel.replace(/^Skjold Backup: /, ''), tekst, lenke: skyLenke() }); return notify(tittel, tekst, 'warning') },
    glem: id => skyVarsler.glem('gammel:' + id),
    ping: url => tryggFetch(sjekkUrl(url), { redirect: 'manual', signal: AbortSignal.timeout(10000) }).then(r => r.arrayBuffer()),
    log: (m, k) => log(selfName, m, k || 'info') });
} catch (e) { console.error('Friskhetsvakten er ikke tilgjengelig: ' + e.message) }

// ── Planlegging ──────────────────────────────────────────────────────────────
const stamp = d => { const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}` };
function slotKey(job, d) {
  const s = job.schedule || {}; if (job.enabled === false) return null;
  const [h, m] = String(s.time || '02:00').split(':').map(Number);
  if (s.type === 'hourly') return d.getMinutes() >= (m || 0) ? 'h' + stamp(d).slice(0, 13) : null;
  if (s.type === '6h') { const back = ((d.getHours() - (h % 6)) % 6 + 6) % 6, st = new Date(d.getTime() - back * 3600e3); st.setMinutes(m, 0, 0); return st > d ? null : 's' + stamp(st).slice(0, 13) }
  if (d.getHours() < h || (d.getHours() === h && d.getMinutes() < m)) return null;
  if (s.type === 'weekly' && d.getDay() !== +(s.day || 0)) return null;
  return 'd' + stamp(d).slice(0, 10);
}
function nextRun(job) {
  if (job.enabled === false) return null; const now = Date.now(), cur = slotKey(job, new Date(now));
  for (let i = 1; i <= 8 * 24 * 60; i++) { const t = new Date(now + i * 60000); t.setSeconds(0, 0); const k = slotKey(job, t); if (k && k !== cur && k !== job.lastKey) return t.getTime() }
  return null;
}
setInterval(() => {
  const d = new Date(); let ch = false;
  for (const j of cfg.jobs) { const k = slotKey(j, d); if (k && j.lastKey !== k) { j.lastKey = k; ch = true; if (cfg.settings.stagger) setTimeout(() => enqueue(j, 'plan'), Math.floor(Math.random() * 600e3)); else enqueue(j, 'plan') }
    if (j.waiting) { const n = nodeByName(j.node); if (n && n.online) { log(j.node, `${j.id}: noden er tilbake`, 'ok'); enqueue(j, 'plan'); ch = true } } }
  const today = stamp(d).slice(0, 10);
  if (cfg.settings.emailSummary && d.getHours() === 7 && cfg.lastSummary !== today) {
    cfg.lastSummary = today; ch = true; const h = cfg.history.filter(x => x.start > Date.now() - 864e5), bad = h.filter(x => x.status !== 'ok');
    notify(bad.length ? `Skjold Backup: ${bad.length} med advarsel/feil` : 'Skjold Backup: alt OK siste døgn', `${h.length} kjøringer, ${fmtB(h.reduce((a, x) => a + (x.newBytes || 0), 0))} nye data.`, bad.length ? 'warning' : 'normal');
  }
  gjt.tikk(d); kryss.tikk(d); friskhet.tikk(); ark.tikk(d, !!running || gjt.kjører() || kryss.opptatt());
  if (ch) saveCfg();
}, 30000);
for (const j of cfg.jobs) if (!j.lastKey) j.lastKey = slotKey(j, new Date());

// ── Migrering fra v2 (rsync-jobber) ──────────────────────────────────────────
if (cfg.remote && cfg.remote.host && !cfg.migratedV3) {
  const name = cfg.remote.host; cfg.nodes[name] = { ...(cfg.nodes[name] || {}), user: cfg.remote.user || 'root', port: cfg.remote.port || 22 };
  cfg.jobs = cfg.jobs.map(j => j.node ? j : { id: slug(j.dest || j.name), node: name, path: j.src, schedule: j.schedule, level: 6, retentionDays: j.retentionDays || 30, excludes: j.excludes || [], enabled: j.enabled !== false, created: j.created || Date.now() });
  cfg.settings.notifyNode = cfg.settings.notifyNode || name; cfg.migratedV3 = true; saveCfg();
}
// Når tailscale har svart: bytt IP-navn på noder til tailnet-navn
setTimeout(() => { let ch = false; for (const j of cfg.jobs) { const p = tailnet.peers.find(x => x.ip === j.node); if (p) { cfg.nodes[p.name] = { ...(cfg.nodes[j.node] || {}), ...(cfg.nodes[p.name] || {}) }; if (cfg.settings.notifyNode === j.node) cfg.settings.notifyNode = p.name; j.node = p.name; ch = true } } if (ch) saveCfg() }, 5000);

// ── Visningsdata ─────────────────────────────────────────────────────────────
function jobView(j) {
  const snaps = store.listSnaps(j.id), last = snaps[snaps.length - 1], r = running && running.id === j.id;
  return { id: j.id, node: j.node, path: j.path, kilde: j.kilde || null, dests: [selfName], schedule: j.schedule, level: j.level || 6, retentionDays: j.retentionDays, excludes: j.excludes || [], enabled: j.enabled !== false,
    orig: last ? last.stats.orig : null, stored: last ? last.stats.stored : null, snapshots: snaps.length, last: j.last || null, nextRun: nextRun(j),
    status: r ? 'running' : queue.some(x => x.id === j.id) ? 'queued' : j.blokkert ? 'blokkert' : j.waiting ? 'waiting' : j.last ? j.last.status : 'scheduled',
    progress: r ? running.pct : null, phase: r ? running.phase : null, vakt: j.vakt !== false, blokkert: j.blokkert || null, testet: gjt.sistFor(j.id), fraKryss: !!j.fraKryss, utdatert: friskhet.status(j.id) };
}
function disk() { return new Promise(ok => execFile('df', ['-B1', '--output=size,used,avail', DEST_ROOT], (e, out) => { if (e) return ok(null); const [s, u, a] = out.trim().split('\n').pop().trim().split(/\s+/).map(Number); ok({ size: s, used: u, avail: a }) })) }

// Lager eller endrer en jobb. Gir { job } eller { error }. Brukes av jobbdialogen og oppsettsveiviseren.
function upsertJob(b) {
  if (!b.node || !b.path) return { error: 'Velg node og mappe' };
  if (typeof b.path !== 'string' || !b.path.startsWith('/') || /[\0\n\r]/.test(b.path)) return { error: 'Mappa må være en absolutt sti' };
  if (/[\0\n\r]/.test(String(b.node))) return { error: 'Ugyldig node' };
  const kilde = b.kilde ? disker.vaskKilde(b.kilde) : null;
  if (b.kilde && !kilde) return { error: 'Ugyldig kilde' };
  if (!kilde && isLocal(b.node) && !under(b.path, SOURCE_ROOT)) return { error: `Mappa må ligge under ${SOURCE_ROOT} på denne serveren` };
  let j = b.orig && cfg.jobs.find(x => x.id === b.orig); const id = slug(b.id || (b.node + '-' + path.basename(b.path)));
  if (cfg.jobs.some(x => x !== j && x.id === id)) return { error: `Jobb-id «${id}» finnes allerede` };
  if (j && j.id !== id && store.listSnaps(j.id).length) return { error: 'Id kan ikke endres når jobben har snapshots' };
  if (!j) { j = { created: Date.now() }; cfg.jobs.push(j) }
  const sc = b.schedule || {};
  Object.assign(j, { id, node: String(b.node), path: String(b.path), level: [1, 3, 6, 9, 19].includes(+b.level) ? +b.level : 6, retentionDays: [7, 30, 90, 365].includes(+b.retentionDays) ? +b.retentionDays : 30,
    excludes: (b.excludes || []).map(String).filter(Boolean).slice(0, 50), enabled: b.enabled !== false, vakt: 'vakt' in b ? b.vakt !== false : j.vakt !== false,
    schedule: { type: ['hourly', '6h', 'daily', 'weekly'].includes(sc.type) ? sc.type : 'daily', time: /^\d\d:\d\d$/.test(sc.time) ? sc.time : '02:00', day: +(sc.day || 0) } });
  // Kilden følger jobben (jobbdialogen sender den ikke, så den beholdes når jobben endres der).
  if (kilde) j.kilde = { ...(j.kilde || {}), ...kilde };
  j.lastKey = slotKey(j, new Date()); saveCfg(); log(selfName, `jobb ${id} lagret (${j.node}:${j.path})`);
  return { job: j };
}

// ── Skjold Cloud: API for innstillingene (krever innlogging; svarene har aldri hemmeligheter i seg) ──
//   GET /api/cloud · PUT /api/cloud/key {key} · POST /api/cloud/connect · POST /api/cloud/code · POST /api/cloud/code/poll
//   DELETE /api/cloud/code · DELETE /api/cloud (koble fra)
async function cloudRoute(p, req, res) {
  if (p !== '/api/cloud' && !p.startsWith('/api/cloud/')) return false;
  if (!cloud) return json(res, 503, { error: 'Skjold Cloud finnes ikke i denne installasjonen. Oppdater Skjold Backup.' }), true;
  if (p === '/api/cloud' && req.method === 'GET') return json(res, 200, cloud.status()), true;
  // Endringer bare fra Backup selv: andre nettsider skal ikke kunne bytte nøkkelen.
  const origin = req.headers.origin;
  if (origin) { let h = ''; try { h = new URL(origin).host } catch (e) {} if (h !== req.headers.host) return json(res, 403, { error: 'Ikke tillatt' }), true }
  try {
    if (p === '/api/cloud/key' && req.method === 'PUT') { const r = await cloud.setKey((await body(req)).key); return json(res, r.error ? r.status || 400 : 200, r.error ? { error: r.error } : r.status), true }
    if (p === '/api/cloud/connect' && req.method === 'POST') return json(res, 200, await cloud.connect()), true;
    if (p === '/api/cloud/code' && req.method === 'POST') return json(res, 200, await cloud.startCode()), true;
    if (p === '/api/cloud/code/poll' && req.method === 'POST') return json(res, 200, await cloud.pollCode()), true;
    if (p === '/api/cloud/code' && req.method === 'DELETE') return json(res, 200, cloud.cancelCode()), true;
    if (p === '/api/cloud' && req.method === 'DELETE') {
      // Uten passord og passkey er Skjold eneste vei inn. Da låser «Koble fra» eieren ute.
      if (!auth.hasPassword() && !auth.hasPasskeys()) return json(res, 409, { error: 'Sett et passord først (Innstillinger → Bytt passord). Ellers kommer du ikke inn igjen etter at Skjold Cloud er koblet fra.' }), true;
      const r = await cloud.disconnect();
      for (const [t, m] of sessionInfo) if (m && m.via === 'skjold' && t !== sessTok(req)) { sessions.delete(t); sessionInfo.delete(t) }
      return json(res, 200, r), true;
    }
  } catch (e) { return json(res, 502, { error: e.message }), true }
  return json(res, 404, { error: 'Ukjent' }), true;
}

// ── Oppsettsveiviseren: navn og rolle, Tailscale, noder og de første jobbene ──
const TS_SOCKS = ['/var/run/tailscale/tailscaled.sock', '/run/tailscale/tailscaled.sock'];
const which = bin => { for (const d of String(process.env.PATH || '').split(path.delimiter)) if (d && fs.existsSync(path.join(d, bin))) return path.join(d, bin); return '' };
let tsUp = { url: '', running: false, error: '', at: 0 };
async function tsDiag() {
  const bin = which('tailscale'), sock = TS_SOCKS.find(f => fs.existsSync(f)) || '';
  const j = bin ? await tsJSON() : null;
  let daemon = null;
  if (!IN_DOCKER && bin) daemon = await new Promise(ok => execFile('systemctl', ['is-active', 'tailscaled'], { timeout: 4000 }, (e, out) => ok(String(out || '').trim() || 'ukjent')));
  const st = (j && j.BackendState) || '';
  const self = j && j.Self ? { name: shortName(j.Self), ip: (j.Self.TailscaleIPs || [])[0] || '', dns: (j.Self.DNSName || '').replace(/\.$/, '') } : null;
  return { installed: !!bin, socket: sock, docker: IN_DOCKER, daemon, answers: !!j, state: st, loggedIn: st === 'Running',
    authUrl: (j && j.AuthURL) || (st === 'NeedsLogin' ? tsUp.url : '') || '', tailnet: (j && j.CurrentTailnet && j.CurrentTailnet.Name) || (j && j.MagicDNSSuffix) || '',
    self, peers: j ? Object.keys(j.Peer || {}).length : 0, version: j ? String(j.Version || '').split('-')[0] : '', upRunning: tsUp.running, upError: tsUp.error };
}
// tailscale up (bare i LXC): med auth-nøkkel blir maskinen logget inn med en gang, ellers gir den en innloggingslenke.
function tailscaleUp(authKey) {
  return new Promise(ok => {
    const args = ['up']; if (authKey) args.push('--authkey=' + authKey);
    let out = '', done = false; tsUp = { url: '', running: true, error: '', at: Date.now() };
    const finish = () => { if (done) return; done = true; ok({ ...tsUp }) };
    let proc; try { proc = spawn('tailscale', args, { stdio: ['ignore', 'pipe', 'pipe'] }) } catch (e) { tsUp = { ...tsUp, running: false, error: e.message }; return finish() }
    const onData = d => { out += d; const m = /https:\/\/login\.tailscale\.com\/\S+/.exec(out); if (m && !tsUp.url) { tsUp.url = m[0]; finish() } };
    proc.stdout.on('data', onData); proc.stderr.on('data', onData);
    proc.on('error', e => { tsUp = { ...tsUp, running: false, error: e.message }; finish() });
    proc.on('close', code => { tsUp.running = false; if (code) tsUp.error = (out.trim().split('\n').pop() || 'tailscale up feilet').slice(0, 300).split(authKey || '\0').join('••••'); else tsUp.url = ''; refreshTailnet(); finish() });
    setTimeout(finish, 20000).unref();
  });
}
// Forslag til de første jobbene ut fra det som finnes i den lokale kilden (hjemme: /kilde = /mnt/user).
function suggestions() {
  if (!LOCAL) return [];
  const ls = d => { try { return fs.readdirSync(d, { withFileTypes: true }).filter(x => x.isDirectory() && !x.name.startsWith('.')).map(x => x.name).sort() } catch (e) { return [] } };
  const out = [], have = new Set(cfg.jobs.map(j => j.node + ':' + j.path));
  const add = (rel, label, why, excludes = []) => { const p = path.join(SOURCE_ROOT, rel); out.push({ node: LOCAL, path: p, id: slug('lokal-' + rel.replace(/\//g, '-')), label, why, excludes, exists: have.has(LOCAL + ':' + p) }) };
  const top = ls(SOURCE_ROOT), app = top.find(n => /^appdata$/i.test(n));
  if (app) for (const n of ls(path.join(SOURCE_ROOT, app))) if (/^skjold/i.test(n)) add(app + '/' + n, app + '/' + n, 'Innstillingene og databasene til ' + n, ['cache/', '*.tmp']);
  const RX = [[/^(musikk|music)$/i, 'Musikkbiblioteket'], [/^(bilder|photos|pictures|foto)$/i, 'Bildene', ['thumbs/', 'encoded-video/']], [/^drive$/i, 'Filene i Skjold Drive', ['.skjold/thumbs/']], [/^(dokumenter|documents)$/i, 'Dokumentene']];
  for (const n of top) for (const [rx, why, ex] of RX) if (rx.test(n)) add(n, n, why, ex || []);
  return out;
}
// Forklaring av vanlige SSH-feil i «Test tilkobling».
function sshHint(msg) {
  const m = String(msg || '');
  if (/ENOENT/.test(m)) return 'SSH-klienten mangler der Skjold Backup kjører. Installer den (apt install openssh-client).';
  if (/Permission denied/i.test(m)) return 'Nøkkelen er ikke lagt inn på maskinen, eller brukeren er feil. Kjør kommandoen over på maskinen og prøv igjen.';
  if (/Connection refused/i.test(m)) return 'SSH kjører ikke på maskinen, eller porten er feil. Slå på SSH (Unraid: Settings → Management Access).';
  if (/timed out|No route|unreachable/i.test(m)) return 'Maskinen svarer ikke. Sjekk at den er på, og at den er på tailnetet (eller i samme nett).';
  if (/resolve|not known|nodename/i.test(m)) return 'Fant ikke vertsnavnet. Bruk IP-adressen eller navnet maskinen har i Tailscale.';
  if (/Host key verification|IDENTIFICATION HAS CHANGED/i.test(m)) return 'Maskinen har fått en ny vertsnøkkel (installert på nytt?). Fjern linjen for den i known_hosts i datamappa, og prøv igjen.';
  if (/tar/i.test(m)) return 'tar mangler på maskinen. Installer det (Debian/Ubuntu: apt install tar).';
  return '';
}
const ROLES = ['denne', 'andre', 'begge'];
async function setupRoute(p, req, res, url) {
  if (p === '/api/oppsett' && req.method === 'GET') {
    return json(res, 200, { ...(cfg.oppsett || {}), name: siteName(), suggestedName: (tailnet.self && tailnet.self.name) || process.env.HYTTE_NAME || '', docker: IN_DOCKER,
      local: LOCAL ? { name: LOCAL, root: SOURCE_ROOT } : null, tailscale: await tsDiag(), suggestions: suggestions(), pubkey: pubKey(), user: process.env.USER || 'root',
      jobs: cfg.jobs.length, cloud: cloud ? cloud.status() : null, tjenester: tjenester.visning() }), true;
  }
  // Skjold-tjenestene: GET viser det som er funnet og forslagene, ?oppdater spør Skjold Cloud på nytt.
  if (p === '/api/tjenester' && req.method === 'GET') { if (url.searchParams.has('oppdater')) { await tjenester.oppdater(); mirrors.pollSkjold().catch(() => {}) } return json(res, 200, tjenester.visning()), true }
  if (p === '/api/tjenester/sett-opp' && req.method === 'POST') {
    const b = await body(req), valgt = Array.isArray(b.valgt) ? b.valgt.map(String).slice(0, 50) : [];
    const time = /^\d\d:\d\d$/.test(b.time) ? b.time : '03:15', retentionDays = [7, 30, 90, 365].includes(+b.retentionDays) ? +b.retentionDays : 30;
    const r = tjenester.settOpp(valgt, { time, retentionDays });
    return json(res, 200, { ok: !r.feil.length || !!r.laget.length, ...r, ...tjenester.visning() }), true;
  }
  if (p === '/api/oppsett' && req.method === 'POST') {
    const b = await body(req); cfg.oppsett = { ...(cfg.oppsett || {}) };
    if ('name' in b) { const n = String(b.name || '').trim().slice(0, 40); if (n && !/^[\wæøåÆØÅ .'-]+$/.test(n)) return json(res, 400, { error: 'Bruk bokstaver, tall, mellomrom og bindestrek i navnet' }), true; cfg.oppsett.name = n || undefined; selfName = siteName() || (tailnet.self && tailnet.self.name) || process.env.HYTTE_NAME || 'hytte' }
    if ('role' in b) { if (!ROLES.includes(b.role)) return json(res, 400, { error: 'Ukjent rolle' }), true; cfg.oppsett.role = b.role }
    if (b.done) { cfg.oppsett.done = true; cfg.oppsett.doneAt = Date.now(); log(selfName, 'oppsettet er fullført', 'ok') }
    saveCfg(); return json(res, 200, { ok: true, oppsett: cfg.oppsett, name: siteName() }), true;
  }
  if (p === '/api/tailscale' && req.method === 'GET') return json(res, 200, await tsDiag()), true;
  if (p === '/api/tailscale/up' && req.method === 'POST') {
    if (IN_DOCKER) return json(res, 400, { error: 'I Docker bruker Skjold Backup Tailscale på verten. Installer Tailscale-pluginen på Unraid, logg inn der, og monter /var/run/tailscale inn i containeren (feltet «Tailscale» i malen).' }), true;
    if (!which('tailscale')) return json(res, 400, { error: 'Tailscale er ikke installert. Kjør curl -fsSL https://tailscale.com/install.sh | sh i containeren (LXC-en trenger /dev/net/tun).' }), true;
    const b = await body(req), key = String(b.authKey || '').trim();
    if (key && !/^tskey-[\w-]{10,200}$/.test(key)) return json(res, 400, { error: 'En auth-nøkkel starter med tskey-' }), true;
    const r = await tailscaleUp(key); log(selfName, key ? 'tailscale up med auth-nøkkel' : 'tailscale up startet' + (r.url ? ' – venter på innlogging' : ''), r.error ? 'warn' : 'info');
    return json(res, r.error ? 502 : 200, { ...r, error: r.error || undefined, status: await tsDiag() }), true;
  }
  if (p === '/api/oppsett/jobber' && req.method === 'POST') {
    const b = await body(req), list = Array.isArray(b.jobs) ? b.jobs.slice(0, 30) : [], made = [], errors = [];
    const time = /^\d\d:\d\d$/.test(b.time) ? b.time : '03:15', retentionDays = [7, 30, 90, 365].includes(+b.retentionDays) ? +b.retentionDays : 30;
    for (const x of list) {
      if (cfg.jobs.some(j => j.node === x.node && j.path === x.path)) { errors.push({ path: x.path, error: 'Finnes allerede' }); continue }
      const r = upsertJob({ node: x.node, path: x.path, id: x.id, excludes: x.excludes, level: cfg.settings.defaultLevel || 6, retentionDays, schedule: { type: 'daily', time } });
      if (r.error) errors.push({ path: x.path, error: r.error }); else made.push(jobView(r.job));
    }
    return json(res, 200, { ok: !errors.length || !!made.length, made, errors }), true;
  }
  return false;
}

// Oppføringene som trygt kan pakkes ut: ingen absolutte stier eller .., og ingenting under en symbolsk lenke (en lenke
// «a → /etc» etterfulgt av «a/passwd» ville ellers skrevet utenfor målmappa).
function trygRestoreListe(list) {
  const lenker = new Set(list.filter(e => e[1] === 'l').map(e => e[0]));
  return list.filter(e => {
    if (!e[0] || e[0].startsWith('/') || e[0].split('/').includes('..') || /[\0\n]/.test(e[0])) return false;
    const deler = e[0].split('/'); for (let i = 1; i < deler.length; i++) if (lenker.has(deler.slice(0, i).join('/'))) return false;
    return true;
  });
}

// Mapper på denne serveren som gjenopprettingen aldri skriver i eller rundt: arkivet, kryss-kopiene, ZFS-snapshotene,
// gjenopprettingstesten og datamappa (nøkler og innstillinger). Gir sann når målet er en av dem, under en av dem, eller
// en mappe de ligger i (som DEST_ROOT selv).
function vernetMål(mål) {
  const m = path.resolve(mål);
  if (m === '/' || m === path.resolve(DEST_ROOT)) return true;
  const vernet = [store.root, path.join(DEST_ROOT, '.skjold-kryss'), path.join(DEST_ROOT, '.zfs'), path.join(DEST_ROOT, '.skjold-gjenopprettingstest'), DATA].map(x => path.resolve(x));
  return vernet.some(v => m === v || m.startsWith(v + path.sep) || v.startsWith(m + path.sep));
}

// ── HTTP ─────────────────────────────────────────────────────────────────────
const json = (res, code, o) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)) };
const body = req => new Promise(r => { let b = ''; req.on('data', d => { b += d; if (b.length > 1e6) req.destroy() }); req.on('end', () => { try { r(JSON.parse(b || '{}')) } catch (e) { r({}) } }) });
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8' };
const rest = {}; // gjenoppretting-progresjon

// Sikkerhetshoder på alle svar: ingen innholdsgjetting, ingen adresse i Referer til andre sider, og ingen innramming
// fra andre sider (ambient.html rammes inn av Backup selv).
const SIKKERHET = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'SAMEORIGIN' };
// Ferdige gjenopprettinger huskes i et døgn (fremdriften i GUI-et), så lista ikke vokser for alltid.
setInterval(() => { for (const [k, r] of Object.entries(rest)) if (r.status !== 'running' && Date.now() - r.start > 864e5) delete rest[k] }, 3600e3).unref();

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), p = url.pathname;
  for (const [k, v] of Object.entries(SIKKERHET)) res.setHeader(k, v);
  try {
    if (!p.startsWith('/api/')) {
      const f = path.join(PUB, /^\/(backupsteder|synk|filer|logg|reserve|innstillinger)?\/?$/.test(p) ? 'index.html' : path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
      if (!f.startsWith(PUB + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end() }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': (f.includes('/vendor/') || f.includes('/fonts/')) ? 'max-age=604800' : 'no-cache' }); return fs.createReadStream(f).pipe(res);
    }
    if (p === '/api/health') return json(res, 200, { ok: true, app: 'hytte', version: VERSION, build: BUILD.slice(0, 7), name: siteName() || selfName, url: cloud ? cloud.publicUrl() : '' });
    if (p === '/api/whoami') return json(res, 200, { authed: authed(req), setup: !cfg.auth, twoFactor: auth.has2fa(), passkeys: auth.hasPasskeys(), qr: auth.canQr(),
      qrMusikk: auth.canQrMusikk(), qrSkjold: auth.canQrSkjold(), skjold: !!(login && login.ready()), password: auth.hasPassword(), https: auth.isHttps(req), tunnel: auth.viaTunnel(req),
      skjoldUrl: cloud ? cloud.publicUrl() : '', me: me(req), oppsett: !!(cfg.oppsett && cfg.oppsett.done) });
    if (utlogging && await utlogging.handle(req, res, url)) return;
    if (login && await login.handle(req, res, url)) return;
    if (await auth.publicRoute(p, req, res, json, body)) return;
    if (p === '/api/widget') {
      const k = req.headers['x-api-key'] || url.searchParams.get('key') || '';
      if (!cfg.apiKey || k.length !== cfg.apiKey.length || !crypto.timingSafeEqual(Buffer.from(k), Buffer.from(cfg.apiKey))) return json(res, 401, { error: 'Feil API-nøkkel' });
      const d = await disk(), jobs = cfg.jobs.map(jobView), now = Date.now(), day = cfg.history.filter(h => h.start > now - 864e5);
      const orig = jobs.reduce((a, j) => a + (j.orig || 0), 0), last = cfg.history.filter(h => h.status === 'ok').slice(-1)[0];
      const next = jobs.filter(j => j.enabled && j.nextRun).sort((a, b) => a.nextRun - b.nextRun)[0];
      return json(res, 200, { app: 'hytte', version: VERSION, node: selfName,
        jobs: { total: jobs.length, ok: jobs.filter(j => j.status === 'ok').length, fail: jobs.filter(j => j.status === 'fail').length, running: jobs.filter(j => j.status === 'running').length },
        lastOk: last ? last.end || last.start : null, next: next ? { id: next.id, at: next.nextRun } : null,
        orig, stored: store.bytes, saved: (() => { const d = jobs.filter(j => j.orig > 0), o = d.reduce((a, j) => a + j.orig, 0), st = d.reduce((a, j) => a + (j.stored || 0), 0); return o ? Math.max(0, 1 - st / o) : 0 })(),
        disk: { used: d.used, size: d.size }, today: { runs: day.length, fail: day.filter(h => h.status === 'fail').length, bytes: day.reduce((a, h) => a + (h.newBytes || 0), 0) },
        nodes: { total: nodeList().length, online: nodeList().filter(n => n.online).length },
        list: jobs.map(j => ({ id: j.id, node: j.node, status: j.status, last: j.last ? j.last.end : null })) });
    }
    if (await mirrors.publicRoute(p, req, res, json)) return;
    if (await reserve.publicRoute(p, req, res, json, url)) return;
    if (await videresend.publicRoute(p, req, res, json, url)) return;
    if (await kryss.publicRoute(p, req, res)) return;
    if (!authed(req)) return json(res, 401, { error: 'Ikke logget inn' });
    // Endringer bare fra Skjold Backup selv: en annen side (også på samme maskin, annen port) skal ikke kunne sende dem.
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers.origin) {
      let h = ''; try { h = new URL(req.headers.origin).host } catch (e) {}
      if (h !== req.headers.host) return json(res, 403, { error: 'Ikke tillatt fra en annen side' });
    }
    if (await bekreft.route(p, req, res, json, body)) return;
    if (await mirrors.route(p, req, res, json, body)) return;
    if (await reserve.route(p, req, res, json, body)) return;
    if (await videresend.route(p, req, res, json, body)) return;
    if (await kryss.route(p, req, res, json, body, (...a) => bekreft.krev(...a))) return;
    if (await auth.route(p, req, res, json, body)) return;
    // Gjenopprettingstesten: GET viser resultatene, POST …/kjor starter («Test nå»), POST …/innstillinger endrer planen
    if (p === '/api/gjenopprettingstest' && req.method === 'GET') return json(res, 200, gjt.visning());
    if (p === '/api/gjenopprettingstest/kjor' && req.method === 'POST') {
      const b = await body(req), jobb = b.jobb ? String(b.jobb) : null;
      if (jobb && !cfg.jobs.some(j => j.id === jobb)) return json(res, 404, { error: 'Ukjent jobb' });
      if (gjt.kjører()) return json(res, 409, { error: 'En test kjører alt', ...gjt.visning() });
      gjt.kjør('manuell', jobb).catch(e => log(selfName, 'Gjenopprettingstesten stoppet: ' + e.message, 'fail'));
      return json(res, 202, gjt.visning());
    }
    // Arkivsjekken: GET viser resultatet, POST …/kjor starter (alt: true = hele arkivet nå), POST …/innstillinger
    if (p === '/api/arkivsjekk' && req.method === 'GET') return json(res, 200, ark.visning());
    if (p === '/api/arkivsjekk/kjor' && req.method === 'POST') {
      const b = await body(req);
      if (ark.kjører()) return json(res, 409, { error: 'Arkivsjekken kjører alt', ...ark.visning() });
      if (running) return json(res, 409, { error: 'Vent til jobben er ferdig' });
      ark.kjør('manuell', { alt: !!b.alt }).catch(e => log(selfName, 'Arkivsjekken stoppet: ' + e.message, 'fail'));
      return json(res, 202, ark.visning());
    }
    if (p === '/api/arkivsjekk/innstillinger' && req.method === 'POST') { try { return json(res, 200, ark.settInnstillinger(await body(req))) } catch (e) { return json(res, 400, { error: e.message }) } }
    if (p === '/api/gjenopprettingstest/innstillinger' && req.method === 'POST') { try { return json(res, 200, gjt.settInnstillinger(await body(req))) } catch (e) { return json(res, 400, { error: e.message }) } }
    if (p === '/api/logout') { const t = sessTok(req); sessions.delete(t); sessionInfo.delete(t); return json(res, 200, { ok: true }) }
    // Appvelgeren («Skjold-tjenestene»): lenker rett til de andre tjenestene på kontoen (appvelger.js).
    if (p === '/api/apps' && req.method === 'GET') return json(res, 200, await appvelger.liste());
    if (await cloudRoute(p, req, res)) return;
    if (await setupRoute(p, req, res, url)) return;

    if (p === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' }); res.write(': ok\n\n');
      clients.add(res); const iv = setInterval(() => { res.write(': ping\n\n'); if (running) emit('job.progress', { id: running.id, pct: running.pct, phase: running.phase }) }, 2000);
      req.on('close', () => { clearInterval(iv); clients.delete(res) }); return;
    }
    if (p === '/api/steder') { if (url.searchParams.has('oppdater')) await steder.oppdater(); return json(res, 200, { steder: steder.liste() }) }
    if (p === '/api/tailnet/devices') return json(res, 200, nodeList().map(n => ({ name: n.name, host: n.host, ip: n.ip, os: n.os, online: n.online, lastSeen: n.lastSeen, tunnel: n.tunnel, ping: n.ping, loc: n.loc || '', manual: !!n.manual, local: !!n.local, root: n.root, kind: classify(n) })));
    if (p === '/api/state') {
      const d = await disk(), jobs = cfg.jobs.map(jobView);
      return json(res, 200, {
        version: VERSION, self: tailnet.self || { name: selfName, ip: '', os: 'linux', online: true, tunnel: 'Lokal' }, tailnet: { ok: tailnet.ok, version: tailnet.version, suffix: tailnet.suffix },
        nodes: nodeList(), jobs, disk: d, store: { bytes: store.bytes, blocks: store.have.size }, settings: cfg.settings, apiKey: cfg.apiKey, pubkey: pubKey(), destRoot: DEST_ROOT, local: LOCAL ? { name: LOCAL, root: SOURCE_ROOT } : null, docker: IN_DOCKER,
        running: running && { id: running.id, pct: running.pct, phase: running.phase, done: running.done, total: running.total }, log: logBuf.slice(-40), history: cfg.history.slice(-500),
        restores: rest, ...mirrors.state(), security: { ...auth.settings(), password: auth.hasPassword() }, me: me(req), cloud: cloud ? cloud.status() : null, site: siteName(), oppsett: cfg.oppsett || {}, relevante: relevante(), stedNoder: steder.noder(), reserve: reserve.status(),
        låsDager: cfg.settings.låsDager, bekreft: bekreft.metoder(), blokkert: cfg.jobs.filter(j => j.blokkert).map(j => ({ id: j.id, ...j.blokkert })),
        gjenopprettingstest: gjt.visning(), arkivsjekk: ark.visning(), kryss: kryss.visning(),
      });
    }
    if (p === '/api/update' && req.method === 'GET') return json(res, 200, { ...(await updateInfo(url.searchParams.has('force'))), running: Date.now() - updRunning < 5 * 60e3 });
    if (p === '/api/update' && req.method === 'POST') {
      if (IN_DOCKER) return json(res, 400, { error: 'Skjold Backup kjører i Docker. Oppdater imaget i Unraid (Docker → Check for Updates) eller med docker compose pull.' });
      const oppd = fs.existsSync(UPD_BIN) ? UPD_BIN : fs.existsSync(path.join(__dirname, 'oppdater.js')) ? `${process.execPath} ${path.join(__dirname, 'oppdater.js')}` : '';
      if (!oppd) return json(res, 400, { error: 'Fant ikke oppdateringen. Kjør installeren én gang fra Proxmox.' });
      if (Date.now() - updRunning < 60e3) return json(res, 409, { error: 'En oppdatering kjører allerede' });
      // systemd-run gjør at skriptet overlever at tjenesten restartes
      startOppdatering('', 'GUI');
      return json(res, 200, { ok: true });
    }
    if (p === '/api/logs') {
      const src = url.searchParams.get('src') || 'app', n = Math.min(2000, +url.searchParams.get('n') || 400);
      if (src === 'app') { const lines = [...tailFile(LOGF() + '.1', n), ...tailFile(LOGF(), n)].slice(-n).map(l => { try { return JSON.parse(l) } catch (e) { return null } }).filter(Boolean); return json(res, 200, { src, lines }) }
      if (src === 'update') return json(res, 200, { src, text: tailFile(UPD_LOG, n).join('\n') });
      if (src === 'service' && IN_DOCKER) return json(res, 200, { src, text: 'Skjold Backup kjører i Docker. Tjenesteloggen ligger i Docker: Unraid → Docker → skjold-backup → Logs, eller docker logs skjold-backup.' });
      if (src === 'service') return execFile('journalctl', ['-u', 'backup-gui', '-n', String(n), '--no-pager', '-o', 'short-iso'], { timeout: 8000, maxBuffer: 8e6 }, (e, out, err) => json(res, 200, { src, text: e ? 'journalctl er ikke tilgjengelig her: ' + (err || e.message) : out }));
      return json(res, 400, { error: 'ukjent kilde' });
    }
    if (p === '/api/settings' && req.method === 'POST') { const b = await body(req);
      if ('låsDager' in b) {
        if (!LÅS_VALG.includes(+b.låsDager)) return json(res, 400, { error: 'Velg 1, 7, 14, 30 eller 90 dager' });
        if (+b.låsDager < (+cfg.settings.låsDager || 7) && bekreft.krev(req, res, json, b, 'las')) return;
      }
      if ('varselUrl' in b && b.varselUrl) { try { sjekkUrl(b.varselUrl) } catch (e) { return json(res, 400, { error: e.message }) } }
      if ('helsePingUrl' in b && b.helsePingUrl) { try { sjekkUrl(b.helsePingUrl) } catch (e) { return json(res, 400, { error: e.message }) } }
      if ('maksAlderTimer' in b && !(Number.isInteger(+b.maksAlderTimer) && +b.maksAlderTimer >= 0 && +b.maksAlderTimer <= 24 * 60)) return json(res, 400, { error: 'Grensen er 0 (automatisk) til 1440 timer' });
      if ('leseRøtter' in b) { const r = (Array.isArray(b.leseRøtter) ? b.leseRøtter : String(b.leseRøtter || '').split(/[\s,]+/)).map(String).filter(Boolean).slice(0, 10);
        try { LT.skript({ røtter: r }) } catch (e) { return json(res, 400, { error: e.message }) } cfg.settings.leseRøtter = r }
      if ('låsDager' in b) { cfg.settings.låsDager = +b.låsDager; log(selfName, `versjonslåsen er ${b.låsDager} dager`, 'info') }
      if ('varselUrl' in b) cfg.settings.varselUrl = String(b.varselUrl || '').trim();
      if ('helsePingUrl' in b) cfg.settings.helsePingUrl = String(b.helsePingUrl || '').trim();
      if ('maksAlderTimer' in b) cfg.settings.maksAlderTimer = +b.maksAlderTimer;
      for (const k of ['emailSummary', 'notifyOnFail', 'verifyAfterRun', 'autoPrune', 'stagger']) if (k in b) cfg.settings[k] = !!b[k]; if ([1, 3, 6, 9, 19].includes(+b.defaultLevel)) cfg.settings.defaultLevel = +b.defaultLevel; if ('notifyNode' in b) cfg.settings.notifyNode = b.notifyNode || null; saveCfg(); return json(res, 200, { ok: true }) }
    if (p === '/api/lesetilgang' && req.method === 'GET') return json(res, 200, lesetilgang());
    if (p === '/api/sikkerhet' && req.method === 'GET') return json(res, 200, { låsDager: cfg.settings.låsDager, zfs: zfsSnapshots(), bekreft: bekreft.metoder(), lesetilgang: lesetilgang(),
      vakt: cfg.jobs.map(j => ({ id: j.id, vakt: j.vakt !== false, blokkert: j.blokkert || null, venter: store.listPending(j.id) })) });
    if (p === '/api/password' && req.method === 'POST') { const b = await body(req); if (!b.password || b.password.length < 6) return json(res, 400, { error: 'Minst 6 tegn' });
      // Har det vært et passord, må det gamle oppgis. Ellers kan en stjålet økt låse eieren ute.
      if (auth.hasPassword() && !auth.passwordOk(String(b.current || ''))) return json(res, 401, { error: 'Skriv inn det nåværende passordet' }); const salt = crypto.randomBytes(16).toString('hex'); cfg.auth = { ...(cfg.auth || {}), salt, hash: hash(b.password, salt) }; saveCfg();
      for (const t of [...sessions.keys()]) if (t !== sessTok(req)) { sessions.delete(t); sessionInfo.delete(t) }   // andre økter logges ut
      log(selfName, 'passordet er byttet (andre økter er logget ut)', 'ok'); return json(res, 200, { ok: true }) }
    let m;
    if ((m = /^\/api\/nodes\/([^/]+)\/ping$/.exec(p)) && req.method === 'POST') {
      const n = nodeByName(decodeURIComponent(m[1])); if (!n) return json(res, 404, { error: 'Ukjent node' });
      if (n.local) return json(res, 200, { ms: 0, loss: 0, via: 'lokal' });
      if (n.manual) { const t = Date.now(); try { await ssh(n.name, 'true', 10000); return json(res, 200, { ms: Date.now() - t, loss: 0, via: 'ssh' }) } catch (e) { return json(res, 200, { ms: null, loss: 100, error: e.message }) } }
      const r = await tsPing(n.ip); log(n.name, r ? `ping ${r.ms} ms · ${r.tunnel}` : 'ping: ingen svar', r ? 'info' : 'warn'); return json(res, 200, r ? { ms: r.ms, loss: 0, tunnel: r.tunnel } : { ms: null, loss: 100 });
    }
    if ((m = /^\/api\/nodes\/([^/]+)$/.exec(p)) && req.method === 'PATCH') {
      const name = decodeURIComponent(m[1]), b = await body(req); cfg.nodes[name] = { ...(cfg.nodes[name] || {}) };
      if (isLocal(name)) { cfg.nodes[name] = { loc: String(b.loc || '').trim() || undefined }; saveCfg(); return json(res, 200, { ok: true }) }
      for (const k of ['user', 'loc', 'host', 'os']) if (k in b) cfg.nodes[name][k] = String(b[k] || '').trim() || undefined; if ('port' in b) cfg.nodes[name].port = +b.port || 22; saveCfg(); return json(res, 200, { ok: true });
    }
    if ((m = /^\/api\/nodes\/([^/]+)\/test$/.exec(p)) && req.method === 'POST') {
      const name = decodeURIComponent(m[1]);
      try { const o = await ssh(name, LT.kmd.info()), info = o.trim().split('\n').filter(l => !/^skjold-les/.test(l)), lese = /skjold-les (\d+)/.exec(o);
        if (!/tar/i.test(info[1] || '') || /not found/i.test(info[1] || '')) return json(res, 200, { ok: false, error: 'tar mangler på ' + name, hint: sshHint('tar') });
        return json(res, 200, { ok: true, info, lesetilgang: lese ? +lese[1] : 0, oppdatert: !lese || +lese[1] >= LT.VERSJON }) }
      catch (e) { return json(res, 200, { ok: false, error: e.message, hint: sshHint(e.message) }) }
    }
    if (p === '/api/browse') {
      const node = url.searchParams.get('node'); let dir = (url.searchParams.get('path') || '/').replace(/\/+$/, '') || '/';
      if (isLocal(node) && !under(dir, SOURCE_ROOT)) dir = SOURCE_ROOT;   // mappevelgeren holder seg innenfor den monterte kilden
      try { const o = await ssh(node, LT.kmd.mapper(dir)); const dirs = o.split('\n').filter(Boolean); return json(res, 200, { path: dir, dirs: dirs.map(d => ({ name: d, path: (dir === '/' ? '' : dir) + '/' + d })) }) }
      catch (e) { return json(res, 200, { path: dir, dirs: [], error: e.message }) }
    }
    if (p === '/api/jobs' && req.method === 'POST') {
      const b = await body(req), før = b.orig && cfg.jobs.find(x => x.id === b.orig);
      if (før && 'retentionDays' in b && +b.retentionDays < (før.retentionDays || 30) && bekreft.krev(req, res, json, b, 'kortere-lagring')) return;
      if (før && b.vakt === false && før.vakt !== false && bekreft.krev(req, res, json, b, 'vakt-av')) return;
      const r = upsertJob(b); if (r.error) return json(res, 400, { error: r.error });
      if (b.runNow) enqueue(r.job, 'manuell'); return json(res, 200, { ok: true, job: jobView(r.job) });
    }
    if ((m = /^\/api\/jobs\/([\w-]+)$/.exec(p)) && req.method === 'DELETE') { cfg.jobs = cfg.jobs.filter(j => j.id !== m[1]); saveCfg(); log(selfName, `jobb ${m[1]} slettet (arkivet beholdes)`); return json(res, 200, { ok: true }) }
    if ((m = /^\/api\/jobs\/([\w-]+)\/run$/.exec(p)) && req.method === 'POST') { const j = cfg.jobs.find(x => x.id === m[1]); if (!j) return json(res, 404, { error: 'Fant ikke jobben' }); return json(res, 200, { ok: enqueue(j, 'manuell') }) }
    // Vakten: godkjenn (versjonen blir vanlig og jobben går videre), forkast (den ventende versjonen slettes, forrige
    // står), eller godta-neste (neste kjøring lagres selv om den ser mistenkelig ut, f.eks. etter en stor omorganisering).
    if ((m = /^\/api\/jobs\/([\w-]+)\/vakt$/.exec(p)) && req.method === 'POST') {
      const j = cfg.jobs.find(x => x.id === m[1]); if (!j) return json(res, 404, { error: 'Fant ikke jobben' });
      const b = await body(req), h = String(b.handling || '');
      if (h === 'forkast') {
        for (const v of store.listPending(j.id)) store.dropPending(j.id, v.id);
        delete j.blokkert; saveCfg(); log(selfName, `${j.id}: den mistenkelige versjonen er forkastet. Jobben går som før.`, 'warn');
        return json(res, 200, { ok: true });
      }
      if (h === 'godkjenn' || h === 'godta-neste') {
        if (bekreft.krev(req, res, json, b, 'godkjenn')) return;
        if (h === 'godkjenn') for (const v of store.listPending(j.id)) store.approvePending(j.id, v.id);
        else { for (const v of store.listPending(j.id)) store.dropPending(j.id, v.id); j.godkjennNeste = true }
        delete j.blokkert; saveCfg(); log(selfName, h === 'godkjenn' ? `${j.id}: versjonen er godkjent` : `${j.id}: neste kjøring lagres selv om den ser mistenkelig ut`, 'ok');
        if (h === 'godta-neste') enqueue(j, 'manuell');
        return json(res, 200, { ok: true });
      }
      return json(res, 400, { error: 'Ukjent handling' });
    }
    if (p === '/api/jobs/run-all' && req.method === 'POST') { let n = 0, w = 0; for (const j of cfg.jobs) if (j.enabled !== false) { const r = enqueue(j, 'manuell'); if (r === true) n++; else if (r === 'waiting') w++ } return json(res, 200, { ok: true, queued: n, waiting: w }) }
    if (p === '/api/stop' && req.method === 'POST') { if (running && running.proc) { running.stopped = true; running.proc.kill('SIGTERM') } queue.length = 0; return json(res, 200, { ok: true }) }
    if ((m = /^\/api\/jobs\/([\w-]+)\/snapshots$/.exec(p))) {
      const list = store.listSnaps(m[1]);
      return json(res, 200, list.map(s => ({ id: s.id, createdAt: s.createdAt, level: s.level, stats: s.stats, warnings: s.warnings, src: s.src })).reverse());
    }
    // Arkiv: ls / stat / file
    if ((m = /^\/api\/archive\/([\w-]+)\/([\w-]+)\/(ls|stat|file|tar)$/.exec(p))) {
      const [, job, sid, op] = m; let man; try { man = store.loadSnap(job, sid) } catch (e) { return json(res, 404, { error: 'Fant ikke snapshotet' }) }
      const rel = (url.searchParams.get('path') || '').replace(/^\/+|\/+$/g, '');
      if (op === 'ls') {
        const d = man.dirs.get(rel); if (!d) return json(res, 404, { error: 'Fant ikke mappen' });
        const items = [...d.kids].map(name => { const fp = rel ? rel + '/' + name : name, e = man.byPath.get(fp), sub = man.dirs.get(fp);
          if (sub && (!e || e[1] === 'd')) return { name, dir: true, size: sub.size, csize: sub.csize, children: sub.kids.size, mtime: sub.mtime || (e && e[3]) };
          if (!e) return null; return { name, dir: false, link: e[1] === 'l' ? e[5] : undefined, size: e[2], csize: store.csize(e), mtime: e[3] } }).filter(Boolean)
          .sort((a, b) => (b.dir - a.dir) || a.name.localeCompare(b.name, 'nb'));
        return json(res, 200, { path: rel, items, blocks: man.stats.blocks, level: man.level, src: man.src });
      }
      if (op === 'tar') {
        // Last ned en hel mappe som tar. Med lesetilgang hjemme er dette veien tilbake: hytta skriver aldri dit.
        const list = trygRestoreListe(man.entries.filter(e => rel === '' || e[0] === rel || e[0].startsWith(rel + '/')));
        if (!list.length) return json(res, 404, { error: 'Fant ikke mappen' });
        const strip = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/') + 1) : '';
        res.writeHead(200, { 'Content-Type': 'application/x-tar', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent((path.basename(rel) || job) + '.tar')}` });
        const w = async b => { if (!res.write(b)) await new Promise(r => res.once('drain', r)) };
        for (const e of list) {
          const name = e[0].slice(strip.length);
          if (e[1] === 'd') await w(tarHeader(name, { type: '5', mode: e[4], mtime: e[3] }));
          else if (e[1] === 'l') await w(tarHeader(name, { type: '2', mode: e[4], mtime: e[3], link: e[5] }));
          else { await w(tarHeader(name, { size: e[2], mode: e[4], mtime: e[3] })); for (const b of store.readFile(e)) await w(b); await w(tarPad(e[2])) }
        }
        await w(Buffer.alloc(1024)); return res.end();
      }
      const e = man.byPath.get(rel); if (!e || e[1] !== 'f') return json(res, 404, { error: 'Fant ikke filen' });
      if (op === 'stat') return json(res, 200, { size: e[2], csize: store.csize(e), blocks: e[5].length, sha256: e[6], mtime: e[3], mode: e[4] });
      const head = +url.searchParams.get('head') || 0, dl = url.searchParams.has('download');
      res.writeHead(200, { 'Content-Type': dl ? 'application/octet-stream' : 'text/plain; charset=utf-8', 'Content-Length': head ? Math.min(head, e[2]) : e[2],
        ...(dl ? { 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(rel))}` } : {}) });
      for (const b of store.readFile(e, head || Infinity)) { if (!res.write(b)) await new Promise(r => res.once('drain', r)) }
      return res.end();
    }
    if (p === '/api/restore' && req.method === 'POST') {
      const b = await body(req); let man; try { man = store.loadSnap(b.job, b.snap) } catch (e) { return json(res, 404, { error: 'Fant ikke snapshotet' }) }
      const rel = String(b.path || '').replace(/^\/+|\/+$/g, ''), target = String(b.targetPath || '').trim(), node = String(b.node || '');
      if (!node || !target.startsWith('/')) return json(res, 400, { error: 'Velg node og en absolutt målsti' });
      if (isLocal(node) && !under(target, path.resolve(DEST_ROOT)) && !under(target, SOURCE_ROOT)) return json(res, 400, { error: `På denne serveren kan du gjenopprette til en mappe under ${DEST_ROOT} eller ${SOURCE_ROOT}` });
      if (/[\0\n\r]/.test(target) || target.split('/').includes('..')) return json(res, 400, { error: 'Ugyldig målsti' });
      // Aldri i (eller rundt) arkivet, kryss-kopiene, snapshotene eller datamappa: en stjålet økt skal ikke kunne
      // overskrive versjonene eller nøklene ved å «gjenopprette» oppå dem.
      if (isLocal(node) && vernetMål(target)) return json(res, 400, { error: `Målmappa kan ikke være arkivet eller en mappe rundt det. Bruk f.eks. ${path.join(DEST_ROOT, 'gjenopprettet')}` });
      const list = trygRestoreListe(man.entries.filter(e => rel === '' || e[0] === rel || e[0].startsWith(rel + '/')));
      if (!list.length) return json(res, 404, { error: 'Ingenting å gjenopprette' });
      const single = list.length === 1 && list[0][1] === 'f' && list[0][0] === rel;
      const total = list.reduce((a, e) => a + (e[1] === 'f' ? e[2] : 0), 0), key = crypto.randomBytes(4).toString('hex');
      rest[key] = { job: b.job, path: rel, node, target, pct: 0, done: 0, total, status: 'running', start: Date.now() };
      json(res, 200, { ok: true, key });
      // Målmappe: for én fil er target full filsti, ellers mappen innholdet legges i
      const base = single ? path.posix.dirname(target) : target, strip = single ? path.posix.dirname(rel) : rel;
      const proc = nodeSpawn(node, `mkdir -p ${q(base)} && tar -xf - -C ${q(base)}`);
      let err = '', lukket = false; proc.stderr.on('data', d => err += d); proc.stdin.on('error', () => {});
      const done = new Promise(r => proc.on('close', c => { lukket = true; r(c) }));
      const w = async buf => { if (lukket || proc.stdin.destroyed) throw new Error('avbrutt'); if (!proc.stdin.write(buf)) await Promise.race([new Promise(r => proc.stdin.once('drain', r)), done]) };
      try {
        log(selfName, `gjenoppretter ${b.job}:${rel || '/'} → ${node}:${target}`, 'run');
        for (const e of list) {
          let name = strip && strip !== '.' ? e[0].slice(strip.length + 1) : e[0]; if (single) name = path.posix.basename(target); if (!name) continue;
          if (e[1] === 'd') await w(tarHeader(name, { type: '5', mode: e[4], mtime: e[3] }));
          else if (e[1] === 'l') await w(tarHeader(name, { type: '2', mode: e[4], mtime: e[3], link: e[5] }));
          else { await w(tarHeader(name, { size: e[2], mode: e[4], mtime: e[3] })); for (const buf of store.readFile(e)) { await w(buf); rest[key].done += buf.length; rest[key].pct = total ? Math.floor(rest[key].done / total * 100) : 100; emit('restore.progress', { key, pct: rest[key].pct }) } await w(tarPad(e[2])) }
        }
        await w(Buffer.alloc(1024)); proc.stdin.end(); const code = await done;
        if (code) { const lines = err.trim().split('\n'), hit = lines.find(l => /Read-only file system|Permission denied|No space left/.test(l));
          if (LT.avvist(err)) throw new Error(`${node} gir Skjold Backup bare lesetilgang (slik det skal være). Gjenopprett til en mappe her (under ${DEST_ROOT}), eller last ned mappa som tar og legg filene på plass hjemme.`);
          throw new Error(hit && /Read-only/.test(hit) ? 'Målmappa er skrivebeskyttet. Velg en mappe der Skjold Backup kan skrive (f.eks. under ' + DEST_ROOT + ').' : (hit || lines.pop() || 'tar feilet på noden')) }
        let check = '';
        if (single && list[0][6]) { const o = await ssh(node, `sha256sum -- ${q(target)}`).catch(() => ''); check = o.startsWith(list[0][6]) ? 'sjekksum OK' : 'sjekksum avviker' }
        Object.assign(rest[key], { status: 'ok', pct: 100, check }); log(node, `gjenopprettet ${fmtB(total)} fra ${selfName}${check ? ' · ' + check : ''}`, 'ok');
      } catch (e) {
        try { proc.kill() } catch (x) {} await Promise.race([done, new Promise(r => setTimeout(r, 2000))]);
        const msg = LT.avvist(err) ? `${node} gir Skjold Backup bare lesetilgang (slik det skal være). Gjenopprett til en mappe her (under ${DEST_ROOT}), eller last ned mappa som tar og legg filene på plass hjemme.` : e.message === 'avbrutt' ? (err.trim().split('\n').pop() || 'tar stoppet på noden') : e.message;
        Object.assign(rest[key], { status: 'fail', error: msg }); log(node, `gjenoppretting feilet: ${msg}`, 'fail') }
      emit('restore.progress', { key, pct: rest[key].pct, status: rest[key].status }); return;
    }
    if (p === '/api/prune' && req.method === 'POST') { prune(); return json(res, 200, { ok: true }) }
    json(res, 404, { error: 'Ukjent' });
  } catch (e) { if (!res.headersSent) json(res, 500, { error: e.message }); else res.end() }
}).listen(PORT, () => { console.log('Skjold Backup ' + VERSION + ' på port ' + PORT + ', arkiv i ' + store.root + (LOCAL ? ', lokal kilde ' + SOURCE_ROOT : '') + (IN_DOCKER ? ' (Docker)' : '')); log(selfName, `Skjold Backup ${VERSION} startet · ${store.have.size} blokker i arkivet`, 'ok'); if (cloud) cloud.start().catch(e => log(selfName, 'Skjold Cloud: ' + e.message, 'warn')).then(() => sjekkVentende()) });

// ── Egen port for maskin-til-maskin (vakten, «Gi tilbake», Skjold Musikk og videresendingen for Skjold Media) ──
// Hjemme (Unraid) trenger bare disse. På en egen port (standard 8091) kan Tailscale-ACL-en og brannmuren slippe
// hjem inn hit, uten at hjem når innloggingssiden og resten av Skjold Backup på 8090. VAKT_PORT=0 slår den av.
// Rutene finnes også på hovedporten, så eldre oppsett (vakt på :8090) virker til de er flyttet.
const VAKT_PORT = process.env.VAKT_PORT === undefined ? (IN_DOCKER ? 0 : 8091) : +process.env.VAKT_PORT;   // hjemme (Docker) trengs den ikke
if (VAKT_PORT && VAKT_PORT !== PORT) {
  const vs = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x'), p = url.pathname;
    try {
      if (p === '/api/health') return json(res, 200, { ok: true, app: 'hytte', vakt: true });
      if (await mirrors.publicRoute(p, req, res, json)) return;
      if (await reserve.publicRoute(p, req, res, json, url)) return;
      if (await videresend.publicRoute(p, req, res, json, url)) return;
      if (await kryss.publicRoute(p, req, res)) return;
      json(res, 404, { error: 'Bare vakten, «Gi tilbake», Skjold Musikk og videresendingen er her. Skjold Backup er på port ' + PORT + '.' });
    } catch (e) { if (!res.headersSent) json(res, 500, { error: e.message }); else res.end() }
  });
  vs.on('error', e => log(selfName, `Fikk ikke åpnet vakt-porten ${VAKT_PORT}: ${e.message}`, 'warn'));
  vs.listen(VAKT_PORT);
}
