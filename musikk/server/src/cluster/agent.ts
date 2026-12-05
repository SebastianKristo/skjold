import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Db } from '../db.js';
import type { SourceConfig } from '../types.js';
import { HEADER, sign, verify } from './auth.js';
import { packBundle, unpackBundle, type BundleHeader } from './bundle.js';
import type { ClusterConfig } from './config.js';
import { NdClient, buildAliases, type NdCatalog, type NdConn, type NdState } from './navidrome.js';
import { saveAliases } from '../aliases.js';
import { startProxy } from './proxy.js';
import { fraHeader } from '../tjenestetoken.js';

export type Role = 'standby' | 'leader' | 'stepping-down';

/** Det hvert sted forteller om seg selv til de andre. */
export interface NodeState {
  node: string;
  role: Role;
  epoch: number;
  /** Hvem dette stedet følger (eller seg selv som leder). */
  leader: string | null;
  /** Lederen: databasens versjon nå. */
  version: string | null;
  /** Reserven: hvilken pakke den har (fra hvem, når). */
  replica: { leader: string; epoch: number; version: string; at: number } | null;
  preferred: string;
  /** Har en database eller en kopi (et tomt sted kan aldri bli leder). */
  hasData: boolean;
  /** Ble leder uten at noen andre steder svarte (taper alltid mot en leder som hadde flertall). */
  alone: boolean;
  startedAt: number;
  at: number;
}

export interface LeaderHandle {
  db: Db;
  /** Stopp hovedserveren (lukker åpne strømmer). Databasen lukkes ikke. */
  close(): Promise<void>;
}

export interface ClusterStatus {
  me: string;
  role: Role;
  leader: string | null;
  preferred: string;
  epoch: number;
  nodes: {
    name: string; priority: number; role: Role | 'offline'; reachable: boolean; lastSeen: number | null; epoch: number | null;
    replicaAt: number | null; replicaBehind: boolean; me: boolean;
  }[];
  navidrome: { lastApply: number | null; lastResult: string | null; lastExport: number | null };
  hytte: unknown;
  log: { at: number; msg: string }[];
}

interface Persisted {
  epoch: number;
  alone?: boolean;
  ledEpoch: number;
  preferred: string;
  replica: NodeState['replica'];
}

export interface AgentOptions {
  dataDir: string;
  mainPort: number;
  mainHost: string;
  startLeader: () => Promise<LeaderHandle>;
  /** Avslutt prosessen (Docker starter den igjen som reserve). */
  exit: () => void;
  fetch?: typeof fetch;
  log?: (msg: string) => void;
  timing?: Partial<typeof DEFAULT_TIMING>;
  /** Navidrome på dette stedet (fra miljøvariabler), brukes når stedet ikke har egne kilder lagret. */
  envSources?: SourceConfig[];
  /**
   * Tjenestetoken fra Skjold Cloud (en annen server på samme konto) i stedet for klyngenøkkelen.
   * Lesing (status) godtar backup.les og musikk.klynge, resten bare musikk.klynge.
   */
  tokenSjekk?: (token: string, scopes: string[]) => Promise<boolean>;
}

const DEFAULT_TIMING = {
  tick: 3000,
  /** Lederen borte så lenge (og flertallet er enig): ta over. */
  failoverMs: 45_000,
  /** Ingen andre steder svarer: vent lenger før vi tar over alene. */
  aloneMs: 180_000,
  /** Hent ny pakke så ofte (når noe er endret). */
  syncMs: 10_000,
  /** Gjør Navidrome her lik lederens så ofte. */
  ndApplyMs: 15 * 60_000,
  /** Den foretrukne må ha vært oppe så lenge før den tar tilbake ledelsen. */
  failbackAfterMs: 60_000,
  peerTimeoutMs: 4000,
};

export class ClusterAgent {
  private t: typeof DEFAULT_TIMING;
  private fetchFn: typeof fetch;
  private dir: string;
  private p: Persisted;
  role: Role = 'standby';
  private leader: LeaderHandle | null = null;
  private proxy: Server | null = null;
  private control: Server | null = null;
  private timer: NodeJS.Timeout | null = null;
  private peers = new Map<string, { state: NodeState | null; lastSeen: number | null }>();
  private leaderMissingSince: number | null = null;
  private lastPull = 0;
  private busy = false;
  private startedAt = Date.now();
  private following: string | null = null;
  private bundleCache: { version: string; data: Buffer; at: number } | null = null;
  private ndExport: { at: number; state: NdState } | null = null;
  private ndCatalog: { at: number; list: NdCatalog } | null = null;
  private aliasSig = '';
  private aliasRun = false;
  private ndApply: { at: number; result: string | null; running: boolean } = { at: 0, result: null, running: false };
  private hytte: { at: number; data: unknown } = { at: 0, data: null };
  private logBuf: { at: number; msg: string }[] = [];
  private stopped = false;

  constructor(readonly cfg: ClusterConfig, private o: AgentOptions) {
    this.t = { ...DEFAULT_TIMING, ...(cfg.aloneMs ? { aloneMs: cfg.aloneMs } : {}), ...o.timing };
    this.fetchFn = o.fetch ?? fetch;
    this.dir = join(o.dataDir, 'cluster');
    mkdirSync(this.dir, { recursive: true });
    this.p = this.load();
    for (const peer of cfg.peers) if (peer.name !== cfg.node) this.peers.set(peer.name, { state: null, lastSeen: null });
  }

  // ---------- oppstart ----------
  async start() {
    this.control = await this.startControl();
    // Alle starter som reserve og finner ut hvem som leder. Proxyen svarer 503 til lederen er kjent.
    this.proxy = await startProxy({ port: this.o.mainPort, host: this.o.mainHost, node: this.cfg.node, target: () => this.leaderMainUrl(), log: (m) => this.log(m) });
    this.log(`startet som reserve (nr. ${this.cfg.peers.findIndex((x) => x.name === this.cfg.node) + 1} av ${this.cfg.peers.length}, foretrukket: ${this.p.preferred})`);
    const loop = async () => {
      if (this.stopped) return;
      try { await this.tick(); } catch (e) { this.log(`feil: ${(e as Error).message}`); }
      if (!this.stopped) this.timer = setTimeout(loop, this.t.tick);
    };
    void loop();
  }

  async stop() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    await new Promise<void>((r) => (this.proxy ? this.proxy.close(() => r()) : r()));
    this.proxy?.closeAllConnections();
    await new Promise<void>((r) => (this.control ? this.control.close(() => r()) : r()));
    this.control?.closeAllConnections();
    if (this.leader) { await this.leader.close().catch(() => undefined); this.leader.db.sql.close(); this.leader = null; }
  }

  // ---------- tilstand ----------
  private load(): Persisted {
    try {
      const j = JSON.parse(readFileSync(join(this.dir, 'state.json'), 'utf8')) as Persisted;
      return { epoch: j.epoch ?? 0, ledEpoch: j.ledEpoch ?? 0, preferred: j.preferred || this.cfg.peers[0]!.name, replica: j.replica ?? null };
    } catch {
      return { epoch: 0, ledEpoch: 0, preferred: this.cfg.peers[0]!.name, replica: null };
    }
  }
  private save() { writeFileSync(join(this.dir, 'state.json'), JSON.stringify(this.p, null, 2)); }

  private priority(name: string) {
    // Den foretrukne først, så rekkefølgen i KLANG_CLUSTER_PEERS.
    if (name === this.p.preferred) return -1;
    return this.cfg.peers.findIndex((x) => x.name === name);
  }

  private version(): string | null {
    if (!this.leader) return null;
    const r = this.leader.db.sql.prepare('SELECT total_changes() AS n').get() as { n: number };
    return `${this.startedAt}:${this.p.epoch}:${r.n}`;
  }

  state(): NodeState {
    return {
      node: this.cfg.node, role: this.role, epoch: this.p.epoch,
      leader: this.role === 'leader' ? this.cfg.node : this.following,
      version: this.version(), replica: this.p.replica, preferred: this.p.preferred, hasData: this.hasData(), alone: Boolean(this.p.alone), startedAt: this.startedAt, at: Date.now(),
    };
  }

  private log(msg: string) {
    this.logBuf.push({ at: Date.now(), msg });
    if (this.logBuf.length > 100) this.logBuf.shift();
    this.o.log?.(`[klynge ${this.cfg.node}] ${msg}`);
  }

  private leaderMainUrl(): string | null {
    if (!this.following) return null;
    return this.cfg.peers.find((x) => x.name === this.following)?.mainUrl ?? null;
  }

  // ---------- kontakt med de andre ----------
  private async req(peer: string, path: string, init: { method?: string; body?: unknown; timeout?: number } = {}): Promise<Response> {
    const p = this.cfg.peers.find((x) => x.name === peer)!;
    const method = init.method ?? 'GET';
    return this.fetchFn(`${p.url}${path}`, {
      method,
      headers: { [HEADER]: sign(this.cfg.key, method, path), 'x-skjold-from': this.cfg.node, ...(init.body ? { 'content-type': 'application/json' } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(init.timeout ?? this.t.peerTimeoutMs),
    });
  }

  private async poll() {
    await Promise.all([...this.peers.keys()].map(async (name) => {
      const e = this.peers.get(name)!;
      try {
        const r = await this.req(name, '/cluster/state');
        if (!r.ok) throw new Error(String(r.status));
        e.state = (await r.json()) as NodeState;
        e.lastSeen = Date.now();
      } catch {
        e.state = null;
      }
    }));
  }

  // ---------- hovedløkka ----------
  private async tick() {
    if (this.busy) return;
    await this.poll();
    const now = Date.now();
    const seen = [...this.peers.values()].map((x) => x.state).filter((x): x is NodeState => Boolean(x));
    // Lederen bestemmer hvem som er foretrukket; følg den.
    const lead = seen.filter((s) => s.role === 'leader').sort((a, b) => b.epoch - a.epoch || this.priority(a.node) - this.priority(b.node))[0];
    if (this.role !== 'leader' && lead && lead.preferred !== this.p.preferred) { this.p.preferred = lead.preferred; this.save(); }

    if (this.role === 'leader') {
      // Alene-leder som nå ser flertallet (og ingen annen leder): da er den en vanlig leder.
      if (this.p.alone && !lead && seen.length + 1 > this.cfg.peers.length / 2) { this.p.alone = false; this.save(); this.log('har kontakt med flertallet igjen'); }
      // To ledere (etter et nettverksbrudd): den med høyest epoke vinner; lik epoke → prioritet.
      if (lead && this.loses(lead)) {
        this.log(`${lead.node} leder også (epoke ${lead.epoch}) – går over til reserve`);
        await this.stepDown();
      }
      return;
    }
    if (this.role !== 'standby') return;

    if (lead) {
      this.leaderMissingSince = null;
      if (this.following !== lead.node) this.log(`følger ${lead.node} (epoke ${lead.epoch})`);
      this.following = lead.node;
      const r = this.p.replica;
      if ((!r || r.version !== lead.version || r.epoch !== lead.epoch) && now - this.lastPull >= this.t.syncMs) await this.pull(lead.node);
      this.maybeApplyNavidrome();
      // Tilbake etter strømbrudd: den foretrukne henter siste nytt og tar over igjen.
      const fresh = Boolean(this.p.replica && this.p.replica.leader === lead.node && this.p.replica.epoch === lead.epoch && this.p.replica.version === lead.version);
      if (this.p.preferred === this.cfg.node && now - this.startedAt >= this.t.failbackAfterMs && fresh) await this.takeOver(lead.node);
      return;
    }

    // Ingen leder synlig.
    const reachable = seen.length + 1;
    if (this.leaderMissingSince == null) {
      const quorumNow = reachable > this.cfg.peers.length / 2;
      this.log(`${this.following ?? 'lederen'} svarer ikke – tar over om ${Math.round((quorumNow ? this.t.failoverMs : this.t.aloneMs) / 1000)} s hvis den ikke kommer tilbake${quorumNow ? '' : ' (ingen andre steder svarer, så det ventes lenger)'}`);
    }
    this.following = null;
    this.leaderMissingSince ??= now;
    // Et sted uten data (verken egen database eller kopi) skal aldri ta over: da ville alt blitt borte.
    // Unntak: helt ny klynge – det første stedet i lista starter med en tom database når ingen har data.
    const fresh = this.cfg.peers[0]!.name === this.cfg.node && !seen.some((x) => x.hasData);
    if (!this.hasData() && !fresh) return;
    const candidates = [this.cfg.node, ...seen.filter((s) => s.role === 'standby' && s.hasData).map((s) => s.node)];
    const best = candidates.sort((a, b) => this.priority(a) - this.priority(b))[0];
    if (best !== this.cfg.node) return;
    const quorum = reachable > this.cfg.peers.length / 2;
    const wait = quorum ? this.t.failoverMs : this.t.aloneMs;
    if (now - this.leaderMissingSince >= wait) {
      const maxEpoch = Math.max(this.p.epoch, this.p.replica?.epoch ?? 0, ...seen.map((s) => s.epoch), ...seen.map((s) => s.replica?.epoch ?? 0));
      this.log(quorum ? `ingen leder på ${Math.round(wait / 1000)} s – tar over` : `ingen andre steder svarer på ${Math.round(wait / 1000)} s – tar over alene`);
      await this.promote(maxEpoch + 1, false, undefined, !quorum);
    }
  }

  private hasData() { return existsSync(join(this.o.dataDir, 'klang.db')) || existsSync(this.bundleFile()); }

  /** To ledere: en med flertall slår en som tok over alene; så høyest epoke; så prioritet. */
  private loses(other: NodeState) {
    const meAlone = Boolean(this.p.alone);
    if (meAlone !== other.alone) return meAlone;
    if (other.epoch !== this.p.epoch) return other.epoch > this.p.epoch;
    return this.priority(other.node) < this.priority(this.cfg.node);
  }

  // ---------- replikering ----------
  private bundleFile() { return join(this.dir, 'replica.bundle'); }

  private async pull(from: string) {
    this.lastPull = Date.now();
    try {
      const r = await this.req(from, '/cluster/bundle', { timeout: 120_000 });
      if (!r.ok) throw new Error(`svarte ${r.status}`);
      const buf = Buffer.from(await r.arrayBuffer());
      const { header } = unpackBundle(buf);
      writeFileSync(`${this.bundleFile()}.tmp`, buf);
      renameSync(`${this.bundleFile()}.tmp`, this.bundleFile());
      this.p.replica = { leader: header.leader, epoch: header.epoch, version: String(header.version), at: Date.now() };
      this.save();
      void this.updateAliases();
    } catch (e) {
      this.log(`fikk ikke hentet kopi fra ${from}: ${(e as Error).message}`);
    }
  }

  /** Lederen: lag en pakke av alt (bufres kort, så flere reserver kan hente samme). */
  private async makeBundle(): Promise<Buffer> {
    if (!this.leader) throw new Error('ikke leder');
    const version = this.version()!;
    if (this.bundleCache && this.bundleCache.version === version && Date.now() - this.bundleCache.at < 5000) return this.bundleCache.data;
    const tmp = join(this.dir, `snap-${Date.now()}.db`);
    this.leader.db.sql.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
    const files = [{ name: 'klang.db', data: readFileSync(tmp) }];
    rmSync(tmp, { force: true });
    const cookies = join(this.o.dataDir, 'youtube-cookies.txt');
    if (existsSync(cookies)) files.push({ name: 'youtube-cookies.txt', data: readFileSync(cookies) });
    const av = join(this.o.dataDir, 'avatars');
    if (existsSync(av)) for (const f of readdirSync(av)) if (statSync(join(av, f)).isFile()) files.push({ name: `avatars/${f}`, data: readFileSync(join(av, f)) });
    // Kildene her lagres for seg (de er lokale for hvert sted og blir ikke med til de andre).
    this.saveLocalSources(this.leader.db.listSources());
    const nav = await this.exportNavidrome();
    const catalog = await this.exportCatalog();
    const data = packBundle({ leader: this.cfg.node, epoch: this.p.epoch, version, createdAt: Date.now(), navidrome: nav ?? undefined, catalog: catalog ?? undefined }, files);
    this.bundleCache = { version, data, at: Date.now() };
    return data;
  }

  private localSourcesFile() { return join(this.dir, 'local-sources.json'); }
  private saveLocalSources(list: SourceConfig[]) { writeFileSync(this.localSourcesFile(), JSON.stringify(list, null, 2)); }
  private localSources(): SourceConfig[] | null {
    try { return JSON.parse(readFileSync(this.localSourcesFile(), 'utf8')) as SourceConfig[]; } catch { /* ingen */ }
    return this.o.envSources?.length ? this.o.envSources : null;
  }
  private localNavidrome(): NdConn | null {
    const s = this.localSources()?.find((x) => x.kind === 'navidrome' && x.enabled);
    return s && s.username && s.password ? { url: s.url, username: s.username, password: s.password } : null;
  }

  /** Alle sangene i Navidrome her (bufres i 10 min; tar noen sekunder med mange tusen sanger). */
  private async exportCatalog(): Promise<NdCatalog | null> {
    if (this.ndCatalog && Date.now() - this.ndCatalog.at < 10 * 60_000) return this.ndCatalog.list;
    const c = this.localNavidrome();
    if (!c) return null;
    try {
      const list = await new NdClient(c, this.fetchFn).catalog();
      this.ndCatalog = { at: Date.now(), list };
      return list;
    } catch (e) {
      this.log(`Navidrome-katalog feilet: ${(e as Error).message}`);
      return this.ndCatalog?.list ?? null;
    }
  }

  /**
   * Lag oversettelsen «id hos lederen → id her» fra katalogen i siste pakke. Kjøres på reserven når en ny
   * katalog kommer, og rett etter overtakelse, så lagrede lister og avspillinger peker på sangene her.
   */
  private async updateAliases(force = false, buf?: Buffer): Promise<void> {
    const c = this.localNavidrome();
    if (!c || (!buf && !existsSync(this.bundleFile())) || this.aliasRun) return;
    let cat: NdCatalog | undefined; let from = '';
    try { const h = unpackBundle(buf ?? readFileSync(this.bundleFile())).header; cat = h.catalog as NdCatalog | undefined; from = h.leader; } catch { return; }
    if (!cat?.length) return;
    const sig = `${from}:${cat.length}:${cat[0]?.[0]}:${cat[cat.length - 1]?.[0]}`;
    if (!force && sig === this.aliasSig) return;
    this.aliasRun = true;
    try {
      const local = await new NdClient(c, this.fetchFn).allSongs();
      const add = buildAliases(cat, local);
      saveAliases(this.o.dataDir, add);
      this.aliasSig = sig;
      const n = Object.keys(add).length;
      this.log(n ? `id-er fra ${from}: ${n} oversatt til Navidrome her` : `id-er fra ${from}: like som her`);
    } catch (e) {
      this.log(`id-oversetting feilet: ${(e as Error).message}`);
    } finally {
      this.aliasRun = false;
    }
  }

  private async exportNavidrome(): Promise<NdState | null> {
    if (this.ndExport && Date.now() - this.ndExport.at < 60_000) return this.ndExport.state;
    const c = this.localNavidrome();
    if (!c) return null;
    try {
      const state = await new NdClient(c, this.fetchFn).export();
      this.ndExport = { at: Date.now(), state };
      return state;
    } catch (e) {
      this.log(`Navidrome-eksport feilet: ${(e as Error).message}`);
      return this.ndExport?.state ?? null;
    }
  }

  private maybeApplyNavidrome(force = false) {
    if (this.ndApply.running || (!force && Date.now() - this.ndApply.at < this.t.ndApplyMs)) return;
    const c = this.localNavidrome();
    if (!c || !existsSync(this.bundleFile())) return;
    let nav: NdState | undefined;
    try { nav = unpackBundle(readFileSync(this.bundleFile())).header.navidrome as NdState | undefined; } catch { return; }
    void this.updateAliases();
    if (!nav) return;
    this.ndApply = { at: Date.now(), result: this.ndApply.result, running: true };
    void new NdClient(c, this.fetchFn).apply(nav)
      .then((r) => { this.ndApply.result = `${r.playlists} spillelister og ${r.stars} favoritter oppdatert${r.missing ? `, ${r.missing} sanger finnes ikke her ennå` : ''}${r.skipped ? `, ${r.skipped} hoppet over (lister fra .m3u-filer styres av Navidrome selv)` : ''}`; this.log(`Navidrome: ${this.ndApply.result}`); })
      .catch((e: Error) => { this.ndApply.result = `feilet: ${e.message}`; this.log(`Navidrome-speiling feilet: ${e.message}`); })
      .finally(() => { this.ndApply.running = false; });
  }

  /** Legg pakken inn som databasen her (før serveren startes som leder). */
  private installReplica(buf: Buffer) {
    const { header, files } = unpackBundle(buf);
    const dbFile = join(this.o.dataDir, 'klang.db');
    if (existsSync(dbFile)) renameSync(dbFile, join(this.dir, `klang-before-${Date.now()}.db`));
    for (const ext of ['-wal', '-shm']) rmSync(dbFile + ext, { force: true });
    for (const [name, data] of files) {
      const target = join(this.o.dataDir, name);
      mkdirSync(join(target, '..'), { recursive: true });
      writeFileSync(target, data);
    }
    // Kildene på dette stedet (Navidrome her, ikke hjemme).
    const local = this.localSources();
    if (local) {
      const db = new Db(this.o.dataDir);
      for (const s of db.listSources()) db.deleteSource(s.id);
      for (const s of local) db.upsertSource(s);
      db.sql.close();
    }
    // Rydd gamle sikkerhetskopier (behold 5).
    const old = readdirSync(this.dir).filter((f) => f.startsWith('klang-before-')).sort();
    for (const f of old.slice(0, -5)) rmSync(join(this.dir, f), { force: true });
    return header;
  }

  // ---------- roller ----------
  private async promote(epoch: number, forceReplica: boolean, bundle?: Buffer, alone = false) {
    this.busy = true;
    try {
      const r = this.p.replica;
      // Bruk kopien hvis den er nyere enn det vi selv hadde da vi sist ledet.
      const useReplica = forceReplica || (r && r.epoch > this.p.ledEpoch) || !existsSync(join(this.o.dataDir, 'klang.db'));
      const buf = bundle ?? (useReplica && existsSync(this.bundleFile()) ? readFileSync(this.bundleFile()) : null);
      if (buf) {
        const h = this.installReplica(buf);
        this.log(`tar over med kopien fra ${h.leader} (epoke ${h.epoch})`);
      } else this.log('tar over med databasen her');
      await new Promise<void>((ok) => (this.proxy ? this.proxy.close(() => ok()) : ok()));
      this.proxy?.closeAllConnections();
      this.proxy = null;
      this.p.epoch = epoch;
      this.p.ledEpoch = epoch;
      this.p.alone = alone;
      this.save();
      this.leader = await this.o.startLeader();
      this.role = 'leader';
      this.following = null;
      this.leaderMissingSince = null;
      this.saveLocalSources(this.leader.db.listSources());
      if (buf) void this.updateAliases(true, buf);
      this.log(`er nå leder (epoke ${epoch})`);
      // Spillelister og favoritter fra forrige leder inn i Navidrome her.
      if (buf) this.maybeApplyNavidrome(true);
    } catch (e) {
      this.log(`klarte ikke å ta over: ${(e as Error).message}`);
      this.o.exit();
    } finally {
      this.busy = false;
    }
  }

  /** Den foretrukne er tilbake: be lederen gi fra seg og ta over med den aller siste pakken. */
  private async takeOver(from: string) {
    this.busy = true;
    this.log(`ber ${from} om å gi fra seg ledelsen`);
    let buf: Buffer;
    try {
      const r = await this.req(from, '/cluster/handover', { method: 'POST', body: { to: this.cfg.node }, timeout: 120_000 });
      if (!r.ok) throw new Error(`svarte ${r.status}: ${await r.text()}`);
      buf = Buffer.from(await r.arrayBuffer());
    } catch (e) {
      this.log(`overtakelse avbrutt: ${(e as Error).message}`);
      this.busy = false;
      return;
    }
    const h = unpackBundle(buf).header;
    writeFileSync(this.bundleFile(), buf);
    this.p.replica = { leader: h.leader, epoch: h.epoch, version: String(h.version), at: Date.now() };
    this.busy = false;
    await this.promote(h.epoch + 1, true, buf);
  }

  /** Lederen gir fra seg: stopp hovedserveren, lag siste pakke, så start på nytt som reserve. */
  private async handOver(to: string): Promise<Buffer> {
    this.role = 'stepping-down';
    this.busy = true;
    this.log(`gir ledelsen til ${to}`);
    await this.leader!.close();
    this.bundleCache = null;
    const data = await this.makeBundle();
    // Musikk lastet ned her mens vi ledet: send den tilbake via Hytte (i bakgrunnen).
    void this.hytteCall('/api/skjold/pushback', 'POST').catch(() => undefined);
    setTimeout(() => void this.stepDown(), 1500);
    return data;
  }

  private async stepDown() {
    this.role = 'stepping-down';
    if (this.leader) {
      await this.leader.close().catch(() => undefined);
      try { this.leader.db.sql.close(); } catch { /* allerede lukket */ }
      this.leader = null;
    }
    this.log('starter på nytt som reserve');
    this.o.exit();
  }

  /** Fra panelet i appen: hvilket sted som skal lede når det er oppe. */
  setPreferred(node: string) {
    if (!this.cfg.peers.some((p) => p.name === node)) throw new Error(`Ukjent sted: ${node}`);
    this.p.preferred = node;
    this.save();
    this.log(`foretrukket leder er nå ${node}`);
  }

  // ---------- Hytte ----------
  private async hytteCall(path: string, method = 'GET'): Promise<unknown> {
    if (!this.cfg.hytteUrl || !this.cfg.hytteKey) return null;
    const r = await this.fetchFn(`${this.cfg.hytteUrl}${path}`, { method, headers: { 'x-hytte-key': this.cfg.hytteKey }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`Hytte svarte ${r.status}`);
    return r.json();
  }

  async status(): Promise<ClusterStatus> {
    if (Date.now() - this.hytte.at > 60_000) {
      this.hytte.at = Date.now();
      this.hytte.data = await this.hytteCall('/api/skjold/status').catch((e: Error) => ({ error: e.message }));
    }
    const me = this.state();
    const leaderState = this.role === 'leader' ? me : [...this.peers.values()].map((x) => x.state).find((s) => s?.role === 'leader') ?? null;
    return {
      me: this.cfg.node, role: this.role, leader: leaderState?.node ?? null, preferred: this.p.preferred, epoch: this.p.epoch,
      nodes: this.cfg.peers.map((peer, i) => {
        const isMe = peer.name === this.cfg.node;
        const e = this.peers.get(peer.name);
        const s = isMe ? me : e?.state ?? null;
        return {
          name: peer.name, priority: i + 1, me: isMe, role: s?.role ?? 'offline', reachable: Boolean(s), lastSeen: isMe ? Date.now() : e?.lastSeen ?? null,
          epoch: s?.epoch ?? null, replicaAt: s?.replica?.at ?? null,
          replicaBehind: Boolean(s && s.role === 'standby' && leaderState && (s.replica?.version !== leaderState.version || s.replica?.epoch !== leaderState.epoch)),
        };
      }),
      navidrome: { lastApply: this.ndApply.at || null, lastResult: this.ndApply.result, lastExport: this.ndExport?.at ?? null },
      hytte: this.hytte.data,
      log: this.logBuf.slice(-30),
    };
  }

  /** Status samlet fra lederen (reservene sender spørsmålet videre). */
  async clusterStatus(): Promise<ClusterStatus> { return this.status(); }

  // ---------- kontrollporten ----------
  private startControl(): Promise<Server> {
    const server = createServer((req, res) => void this.handle(req, res).catch((e: Error) => send(res, 500, { error: e.message })));
    return new Promise((ok, no) => {
      server.once('error', no);
      server.listen(this.cfg.port, this.o.mainHost, () => { server.off('error', no); ok(server); });
    });
  }

  private async handle(req: IncomingMessage, res: ServerResponse) {
    const path = (req.url ?? '/').split('?')[0]!;
    if (path === '/cluster/ping') return send(res, 200, { ok: true, node: this.cfg.node });
    if (!verify(this.cfg.key, req.headers[HEADER] as string | undefined, req.method ?? 'GET', path)) {
      const tok = fraHeader(req.headers);
      const lese = path === '/cluster/state' || path === '/cluster/status';
      const ok = Boolean(tok && this.o.tokenSjekk && await this.o.tokenSjekk(tok, lese ? ['backup.les', 'musikk.klynge'] : ['musikk.klynge']).catch(() => false));
      if (!ok) return send(res, 401, { error: 'ugyldig klyngenøkkel' });
    }
    if (path === '/cluster/state') return send(res, 200, this.state());
    if (path === '/cluster/status') return send(res, 200, await this.status());
    if (path === '/cluster/bundle') {
      if (this.role !== 'leader') return send(res, 409, { error: 'ikke leder' });
      const data = await this.makeBundle();
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': data.length });
      return res.end(data);
    }
    if (path === '/cluster/handover' && req.method === 'POST') {
      if (this.role !== 'leader') return send(res, 409, { error: 'ikke leder' });
      const body = JSON.parse((await readBody(req)) || '{}') as { to?: string };
      if (!body.to || body.to !== this.p.preferred) return send(res, 409, { error: `${body.to} er ikke foretrukket leder` });
      const data = await this.handOver(body.to);
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': data.length });
      return res.end(data);
    }
    if (path === '/cluster/preferred' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)) || '{}') as { node?: string };
      this.setPreferred(String(body.node));
      return send(res, 200, { ok: true });
    }
    send(res, 404, { error: 'ukjent' });
  }

  /** Brukes av testene. */
  get bundleHeader(): BundleHeader | null {
    try { return unpackBundle(readFileSync(this.bundleFile())).header; } catch { return null; }
  }
}

function send(res: ServerResponse, code: number, body: unknown) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((ok, no) => {
    let s = '';
    req.on('data', (c: Buffer) => { s += c.toString(); if (s.length > 1e6) req.destroy(); });
    req.on('end', () => ok(s));
    req.on('error', no);
  });
}
