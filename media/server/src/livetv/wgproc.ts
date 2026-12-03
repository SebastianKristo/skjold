/**
 * Prosessene for den innebygde VPN-utgangen i Direkte-TV (kind «wireguard», docs/DIREKTE-TV.md § VPN-utgang med Proton VPN).
 *
 * For hver WireGuard-utgang kjører Skjold ett wireproxy-program (ISC, github.com/whyvl/wireproxy, følger med
 * Docker-imaget). Det kjører WireGuard helt i brukerrom og trenger verken NET_ADMIN eller /dev/net/tun. Skjold
 * skriver konfigen til datamappen (tilgang 0600), og wireproxy gir en HTTP-proxy (CONNECT) på 127.0.0.1:<ledig port>
 * med et brukernavn og passord som lages ved hver oppstart. livetv/net.ts bruker den som en vanlig VPN-proxy.
 *
 *  - Startes når serveren starter (syncWgTunnels) og når utgangen lagres. Stoppes når utgangen slettes eller endres.
 *  - Krasjer programmet, startes det på nytt med økende ventetid (2 s, 4 s, … maks 5 min).
 *  - De siste logglinjene holdes i minnet til statusvisningen. Alt som ligner en nøkkel, maskeres.
 *  - Mangler programmet (f.eks. ved lokal utvikling), sier statusen det, og ingenting krasjer.
 *  - Om tunnelen faktisk er oppe, leses fra wireproxys helsesider (-i, /metrics: last_handshake_time_sec).
 */
import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { config } from '../config.js';
import { scrubKeys, wireproxyConfig, type WgConf } from './wireguard.js';

export type TunnelState = 'stoppet' | 'starter' | 'kjører' | 'feil' | 'mangler';

/** Det statusvisningen får (aldri nøkler) */
export interface WgTunnelStatus {
  state: TunnelState;
  /** Kort forklaring på norsk når noe er galt eller ikke klart */
  message: string | null;
  /** Når WireGuard sist fikk kontakt med VPN-serveren (null = aldri, eller ukjent) */
  handshakeAt: string | null;
  startedAt: string | null;
  restarts: number;
  /** De siste logglinjene fra wireproxy (nøkler maskert) */
  log: string[];
}

/** Justerbare tider (testene korter dem ned) */
export const wgTiming = { initialBackoffMs: 2_000, maxBackoffMs: 5 * 60_000, stopGraceMs: 3_000, readyTimeoutMs: 10_000, stableMs: 60_000, handshakeGraceMs: 15_000 };

export const NO_WIREPROXY =
  'wireproxy finnes ikke på serveren. Programmet følger med Docker-imaget til Skjold Media. Kjører du serveren på en annen måte, sett SKJOLD_WIREPROXY til programmet, eller bruk «VPN via egen proxy (Gluetun o.l.)».';
export const TUNNEL_NOT_UP = 'Tunnelen kom ikke opp – sjekk at filen er fra Proton og at abonnementet har Danmark';

const LOG_LINES = 60;

interface Tunnel {
  id: string;
  name: string;
  conf: WgConf;
  fingerprint: string;
  state: TunnelState;
  lastError: string | null;
  log: string[];
  child: ChildProcess | null;
  port: number | null;
  infoPort: number | null;
  username: string;
  password: string;
  backoffMs: number;
  restartTimer: ReturnType<typeof setTimeout> | null;
  startedAt: string | null;
  readyAt: number | null;
  restarts: number;
  /** Økten: øker for hver start, så gamle prosesser ikke rører den nye */
  gen: number;
  stopped: boolean;
}

type Log = { info: (o: object, msg: string) => void; warn: (o: object, msg: string) => void };
let logger: Log | null = null;
/** Hvor tunnelhendelser logges (serverens logg). Aldri nøkler. */
export function setWgLogger(l: Log | null) {
  logger = l;
}

const tunnels = new Map<string, Tunnel>();

const executable = (p: string) => {
  try {
    fs.accessSync(p, fs.constants.X_OK);
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
};

/** SKJOLD_WIREPROXY, så `wireproxy` på PATH, så /usr/local/bin/wireproxy. */
export function findWireproxy(): string | null {
  const env = process.env.SKJOLD_WIREPROXY?.trim();
  if (env) return executable(env) ? env : null;
  for (const dir of (process.env.PATH ?? '').split(path.delimiter).filter(Boolean)) {
    const p = path.join(dir, process.platform === 'win32' ? 'wireproxy.exe' : 'wireproxy');
    if (executable(p)) return p;
  }
  return executable('/usr/local/bin/wireproxy') ? '/usr/local/bin/wireproxy' : null;
}

export const wgDir = () => path.join(config.dataDir, 'livetv', 'wireguard');
const safeId = (id: string) => id.replace(/[^A-Za-z0-9_-]/g, '_');
export const wgConfPath = (id: string) => path.join(wgDir(), `${safeId(id)}.conf`);

/** Det som får tunnelen til å starte på nytt når det endres (navnet gjør ikke det) */
const fingerprintOf = (c: WgConf) => crypto.createHash('sha256').update(JSON.stringify(c)).digest('hex');

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.unref();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const port = (s.address() as net.AddressInfo).port;
      s.close(() => resolve(port));
    });
  });
}

/** «DEBUG: 2026/12/03 13:30:35 peer(…) - Sending handshake» → «13:30:35 peer(…) - Sending handshake» */
function cleanLine(line: string, t: Tunnel): string | null {
  const l = line.trim();
  if (!l) return null;
  // Støy fra wireguard-go, helsesidene og Skjolds egen sjekk av at proxyen svarer
  if (/Routine: |UAPI: |Health metric request|read request failed: EOF/.test(l)) return null;
  const s = l.replace(/^(?:DEBUG|ERROR|INFO): /, '').replace(/^\d{4}\/\d\d\/\d\d (\d\d:\d\d:\d\d) /, '$1 ');
  return scrubKeys(s, [t.conf.privateKey, t.conf.presharedKey, t.password]).slice(0, 300);
}

function pushLog(t: Tunnel, line: string) {
  t.log.push(line);
  if (t.log.length > LOG_LINES) t.log.splice(0, t.log.length - LOG_LINES);
}

function canConnect(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const s = net.connect({ port, host: '127.0.0.1' });
    const done = (ok: boolean) => {
      s.destroy();
      resolve(ok);
    };
    s.once('connect', () => done(true));
    s.once('error', () => done(false));
    s.setTimeout(500, () => done(false));
  });
}

function writeConf(t: Tunnel) {
  fs.mkdirSync(wgDir(), { recursive: true, mode: 0o700 });
  try {
    fs.chmodSync(wgDir(), 0o700);
  } catch {
    /* f.eks. en montert mappe */
  }
  const file = wgConfPath(t.id);
  const text = wireproxyConfig(t.conf, { port: t.port!, username: t.username, password: t.password });
  // Skrives med 0600 fra starten (ikke lesbar for andre et øyeblikk), og 0600 også om filen fantes fra før
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text, { mode: 0o600 });
  fs.chmodSync(tmp, 0o600);
  fs.renameSync(tmp, file);
}

function removeConf(id: string) {
  try {
    fs.rmSync(wgConfPath(id), { force: true });
  } catch {
    /* finnes ikke */
  }
}

async function launch(t: Tunnel) {
  t.restartTimer = null;
  if (t.stopped) return;
  const gen = ++t.gen;
  const bin = findWireproxy();
  if (!bin) {
    t.state = 'mangler';
    t.lastError = NO_WIREPROXY;
    return;
  }
  t.state = 'starter';
  t.readyAt = null;
  try {
    t.port = await freePort();
    t.infoPort = await freePort();
    t.username = `skjold_${crypto.randomBytes(6).toString('hex')}`;
    t.password = crypto.randomBytes(24).toString('hex');
    writeConf(t);
  } catch (e: any) {
    if (gen !== t.gen || t.stopped) return;
    t.state = 'feil';
    t.lastError = `Kunne ikke skrive konfigen for wireproxy: ${String(e?.message ?? e).slice(0, 200)}`;
    return scheduleRestart(t);
  }
  if (gen !== t.gen || t.stopped) return;
  let child: ChildProcess;
  try {
    child = spawn(bin, ['-c', wgConfPath(t.id), '-i', `127.0.0.1:${t.infoPort}`], { stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e: any) {
    t.state = 'feil';
    t.lastError = `Kunne ikke starte wireproxy: ${String(e?.message ?? e).slice(0, 200)}`;
    return scheduleRestart(t);
  }
  t.child = child;
  t.startedAt = new Date().toISOString();
  let buf = '';
  const onData = (chunk: Buffer) => {
    buf += chunk.toString('utf8');
    let i: number;
    while ((i = buf.indexOf('\n')) >= 0) {
      const raw = buf.slice(0, i);
      buf = buf.slice(i + 1);
      const line = cleanLine(raw, t);
      if (!line) continue;
      pushLog(t, line);
      // Feil før proxyen er oppe (f.eks. «lookup … no such host» for Endpoint) er det beste svaret på «hvorfor»
      if (t.state !== 'kjører' && /fatal|error|failed|invalid|panic/i.test(line)) t.lastError = line;
    }
  };
  child.stdout?.on('data', onData);
  child.stderr?.on('data', onData);
  child.on('error', (e) => {
    if (t.child !== child) return;
    t.lastError = `wireproxy: ${e.message}`;
  });
  child.on('close', (code, signal) => {
    if (buf.trim()) {
      const line = cleanLine(buf, t);
      if (line) pushLog(t, line);
      buf = '';
    }
    if (t.child !== child) return; // erstattet eller stoppet
    t.child = null;
    if (t.stopped) return;
    const ranFor = t.readyAt ? Date.now() - t.readyAt : 0;
    t.state = 'feil';
    const why = `wireproxy stoppet (${signal ?? `kode ${code}`})`;
    t.lastError = t.lastError && !t.readyAt ? `${why}: ${t.lastError}` : why;
    // Gikk det fint en stund, begynner ventetiden på nytt
    if (ranFor >= wgTiming.stableMs) t.backoffMs = 0;
    logger?.warn({ utgang: t.name, kode: code, signal }, `direkte-TV: WireGuard-tunnelen «${t.name}» stoppet – starter på nytt`);
    scheduleRestart(t);
  });
  // Klar når proxyen tar imot tilkoblinger
  const deadline = Date.now() + wgTiming.readyTimeoutMs;
  while (gen === t.gen && t.child === child && !t.stopped) {
    if (await canConnect(t.port!)) {
      if (gen !== t.gen || t.child !== child) return;
      t.state = 'kjører';
      t.readyAt = Date.now();
      t.lastError = null;
      logger?.info({ utgang: t.name, port: t.port }, `direkte-TV: WireGuard-tunnelen «${t.name}» kjører`);
      return;
    }
    if (Date.now() > deadline) {
      t.lastError = 'wireproxy startet, men proxyen svarer ikke';
      child.kill('SIGKILL');
      return;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
}

function scheduleRestart(t: Tunnel) {
  if (t.stopped) return;
  t.backoffMs = t.backoffMs ? Math.min(t.backoffMs * 2, wgTiming.maxBackoffMs) : wgTiming.initialBackoffMs;
  t.restarts++;
  t.restartTimer = setTimeout(() => void launch(t), t.backoffMs);
  t.restartTimer.unref();
}

function kill(t: Tunnel) {
  t.gen++;
  if (t.restartTimer) clearTimeout(t.restartTimer);
  t.restartTimer = null;
  const child = t.child;
  t.child = null;
  if (child && child.exitCode === null && child.signalCode === null) {
    child.kill('SIGTERM');
    setTimeout(() => child.exitCode === null && child.signalCode === null && child.kill('SIGKILL'), wgTiming.stopGraceMs).unref();
  }
}

/** Starter tunnelen for utgangen (eller lar den gå hvis den kjører med samme fil). Ny fil = ny start. */
export function ensureWgTunnel(relay: { id: string; name: string; wg?: WgConf | null }) {
  if (!relay.wg) return;
  const fp = fingerprintOf(relay.wg);
  const old = tunnels.get(relay.id);
  if (old && !old.stopped && old.fingerprint === fp) {
    old.name = relay.name;
    // Mangler programmet, prøv igjen (det kan ha kommet på plass)
    if (old.state === 'mangler') void launch(old);
    return;
  }
  if (old) stopWgTunnel(relay.id, { keepFile: true });
  const t: Tunnel = {
    id: relay.id,
    name: relay.name,
    conf: relay.wg,
    fingerprint: fp,
    state: 'starter',
    lastError: null,
    log: [],
    child: null,
    port: null,
    infoPort: null,
    username: '',
    password: '',
    backoffMs: 0,
    restartTimer: null,
    startedAt: null,
    readyAt: null,
    restarts: 0,
    gen: 0,
    stopped: false,
  };
  tunnels.set(relay.id, t);
  void launch(t);
}

/** Stopper tunnelen og sletter konfigen (med nøkkelen) fra datamappen. */
export function stopWgTunnel(id: string, opts: { keepFile?: boolean } = {}) {
  const t = tunnels.get(id);
  if (t) {
    t.stopped = true;
    t.state = 'stoppet';
    kill(t);
    tunnels.delete(id);
  }
  if (!opts.keepFile) removeConf(id);
}

/** Ved avslutning: alle tunnelene stoppes, og konfigene (med nøklene) slettes. De skrives på nytt ved neste start. */
export function stopAllWgTunnels() {
  for (const id of [...tunnels.keys()]) stopWgTunnel(id);
}

/** Ved oppstart og etter endringer: en tunnel per WireGuard-utgang, ingen andre. */
export function syncWgTunnels(list: { id: string; name: string; kind?: string; wg?: WgConf | null }[]) {
  const want = list.filter((r) => r.kind === 'wireguard' && r.wg);
  for (const id of [...tunnels.keys()]) if (!want.some((r) => r.id === id)) stopWgTunnel(id);
  for (const r of want) ensureWgTunnel(r);
}

/** Den lokale proxyen for utgangen, når tunnelen kjører. */
export function wgEndpoint(id: string): { url: string; username: string; password: string } | null {
  const t = tunnels.get(id);
  if (!t || t.state !== 'kjører' || !t.port) return null;
  return { url: `http://127.0.0.1:${t.port}`, username: t.username, password: t.password };
}

/** Venter (litt) på at tunnelen kommer opp; starter den hvis den ikke finnes. */
export async function waitForWgTunnel(relay: { id: string; name: string; wg?: WgConf | null }, ms = wgTiming.readyTimeoutMs) {
  if (!tunnels.has(relay.id)) ensureWgTunnel(relay);
  const deadline = Date.now() + ms;
  for (;;) {
    const t = tunnels.get(relay.id);
    if (!t) return null;
    if (t.state === 'kjører') return wgEndpoint(relay.id);
    if (t.state === 'mangler' || t.state === 'stoppet' || Date.now() > deadline) return null;
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** Når WireGuard sist fikk kontakt med serveren, fra wireproxys /metrics (null = aldri eller ukjent). */
export async function wgHandshake(id: string): Promise<Date | null> {
  const t = tunnels.get(id);
  if (!t || t.state !== 'kjører' || !t.infoPort) return null;
  try {
    const res = await fetch(`http://127.0.0.1:${t.infoPort}/metrics`, { signal: AbortSignal.timeout(1_000) });
    if (!res.ok) return null;
    const sec = Number(/^last_handshake_time_sec=(\d+)$/m.exec(await res.text())?.[1] ?? 0);
    return sec > 0 ? new Date(sec * 1000) : null;
  } catch {
    return null;
  }
}

/** Status til web og «Test forbindelse». Aldri nøkler. */
export async function wgStatus(id: string): Promise<WgTunnelStatus> {
  const t = tunnels.get(id);
  if (!t) {
    const missing = !findWireproxy();
    return { state: missing ? 'mangler' : 'stoppet', message: missing ? NO_WIREPROXY : 'Tunnelen er ikke startet', handshakeAt: null, startedAt: null, restarts: 0, log: [] };
  }
  const hs = await wgHandshake(id);
  let message = t.state === 'kjører' ? null : t.lastError;
  if (t.state === 'kjører' && !hs && t.readyAt && Date.now() - t.readyAt > wgTiming.handshakeGraceMs) message = TUNNEL_NOT_UP;
  else if (t.state === 'kjører' && !hs) message = 'Venter på kontakt med VPN-serveren …';
  else if (t.state === 'starter') message = 'Starter tunnelen …';
  else if (t.state === 'feil' && t.restartTimer) message = `${t.lastError ?? 'wireproxy stoppet'}. Prøver igjen om ${Math.max(1, Math.ceil(t.backoffMs / 1000))} s`;
  return {
    state: t.state,
    message,
    handshakeAt: hs ? hs.toISOString() : null,
    startedAt: t.startedAt,
    restarts: t.restarts,
    log: t.log.slice(-15),
  };
}

/** Bare for testene: prosessen som kjører nå */
export const wgPidForTests = (id: string) => tunnels.get(id)?.child?.pid ?? null;

// Aldri la en wireproxy bli igjen etter serveren
process.once('exit', () => {
  for (const t of tunnels.values()) if (t.child && t.child.exitCode === null) t.child.kill('SIGTERM');
});
