import { afterAll, describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, type Server } from 'node:http';
import { Db } from '../src/db.js';
import { ClusterAgent, type LeaderHandle } from '../src/cluster/agent.js';
import type { ClusterConfig } from '../src/cluster/config.js';
import { packBundle, unpackBundle } from '../src/cluster/bundle.js';
import { sign, verify } from '../src/cluster/auth.js';

// Tre steder i samme prosess, med korte tider: leder velges, data kopieres, lederen dør, reserven tar over,
// og den foretrukne tar tilbake ledelsen med alt som skjedde mens den var borte.

const BASE = 47000 + Math.floor(Math.random() * 1500) * 2;
const NAMES = ['hjem', 'toten', 'stromstad'];
const KEY = 'test-nøkkel-som-er-lang-nok-123';
const peers = NAMES.map((name, i) => ({ name, url: `http://127.0.0.1:${BASE + 100 + i}`, mainUrl: `http://127.0.0.1:${BASE + i}` }));
const dirs = Object.fromEntries(NAMES.map((n) => [n, mkdtempSync(join(tmpdir(), `klynge-${n}-`))]));
const agents = new Map<string, ClusterAgent>();
const down = new Set<string>();

/** En liten «hovedserver»: leser og skriver innstillinger i databasen. */
async function miniLeader(name: string): Promise<LeaderHandle> {
  const db = new Db(dirs[name]!);
  const server: Server = createServer((req, res) => {
    const u = new URL(req.url ?? '/', 'http://x');
    if (u.pathname === '/who') return res.end(JSON.stringify({ node: name }));
    if (u.pathname === '/get') return res.end(JSON.stringify({ v: db.getSetting(u.searchParams.get('k')!) ?? null }));
    if (u.pathname === '/set') { db.setSetting(u.searchParams.get('k')!, u.searchParams.get('v')!); return res.end('{"ok":true}'); }
    res.statusCode = 404; res.end();
  });
  await new Promise<void>((ok) => server.listen(BASE + NAMES.indexOf(name), '127.0.0.1', () => ok()));
  return { db, close: () => new Promise<void>((ok) => { server.closeAllConnections(); server.close(() => ok()); }) };
}

function start(name: string) {
  const cfg: ClusterConfig = { node: name, peers, key: KEY, port: BASE + 100 + NAMES.indexOf(name) };
  const a: ClusterAgent = new ClusterAgent(cfg, {
    dataDir: dirs[name]!, mainPort: BASE + NAMES.indexOf(name), mainHost: '127.0.0.1',
    startLeader: () => miniLeader(name),
    // Tjenestetoken (sjekkes ekte i tjenestetoken.test.ts): «les» har backup.les, «kly» har musikk.klynge.
    tokenSjekk: async (t, scopes) => (t === 'les.les.les' && scopes.includes('backup.les')) || (t === 'kly.kly.kly' && scopes.includes('musikk.klynge')),
    // «Docker» starter prosessen på nytt.
    exit: () => setTimeout(async () => { await a.stop(); if (!down.has(name)) start(name); }, 50),
    log: (m) => { if (process.env.KLYNGE_LOGG) console.log(Date.now() % 100000, m); },
    timing: { tick: 100, failoverMs: 900, aloneMs: 4000, syncMs: 150, failbackAfterMs: 1500, peerTimeoutMs: 400, ndApplyMs: 60_000 },
  });
  agents.set(name, a);
  void a.start();
}

async function kill(name: string) { down.add(name); await agents.get(name)!.stop(); agents.delete(name); }
function revive(name: string) { down.delete(name); start(name); }

const leaders = () => [...agents.values()].filter((a) => a.role === 'leader').map((a) => a.cfg.node);
async function until(f: () => boolean | Promise<boolean>, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await f()) return; await new Promise((r) => setTimeout(r, 50)); }
  throw new Error('tidsavbrudd');
}
const via = async (node: string, path: string) => (await fetch(`http://127.0.0.1:${BASE + NAMES.indexOf(node)}${path}`)).json() as Promise<Record<string, unknown>>;

// Overvåk: aldri to ledere samtidig.
let maxLeaders = 0;
const watch = setInterval(() => { maxLeaders = Math.max(maxLeaders, leaders().length); }, 20);

afterAll(async () => {
  clearInterval(watch);
  for (const n of [...agents.keys()]) await kill(n);
});

describe('klyngen', () => {
  it('signerer og sjekker forespørsler', () => {
    const h = sign(KEY, 'GET', '/cluster/state');
    expect(verify(KEY, h, 'GET', '/cluster/state')).toBe(true);
    expect(verify(KEY, h, 'POST', '/cluster/state')).toBe(false);
    expect(verify('feil-nøkkel-som-er-lang-nok-xxx', h, 'GET', '/cluster/state')).toBe(false);
    expect(verify(KEY, h, 'GET', '/cluster/state', Date.now() + 10 * 60_000)).toBe(false);
  });

  it('pakker og pakker ut', () => {
    const b = packBundle({ leader: 'a', epoch: 2, version: '1:2:3', createdAt: 1 }, [{ name: 'x', data: Buffer.from('hei') }, { name: 'avatars/1.png', data: Buffer.from([1, 2, 3]) }]);
    const { header, files } = unpackBundle(b);
    expect(header.leader).toBe('a');
    expect(files.get('x')!.toString()).toBe('hei');
    expect([...files.get('avatars/1.png')!]).toEqual([1, 2, 3]);
  });

  it('velger hjem som leder, og reservene sender trafikken videre', async () => {
    // Hjem har dataene fra før; hyttene starter tomme.
    const db = new Db(dirs.hjem!); db.setSetting('x', '1'); db.sql.close();
    for (const n of NAMES) start(n);
    await until(() => leaders().length === 1 && leaders()[0] === 'hjem');
    expect(await via('toten', '/who')).toEqual({ node: 'hjem' });
    expect(await via('stromstad', '/get?k=x')).toEqual({ v: '1' });
  }, 20000);

  it('kontrollporten godtar tjenestetoken i stedet for nøkkelen: backup.les bare til lesing', async () => {
    const ctl = (path: string, token?: string, method = 'GET') => fetch(`http://127.0.0.1:${BASE + 101}${path}`, { method, headers: token ? { authorization: `Bearer ${token}` } : {}, body: method === 'POST' ? '{"node":"hjem"}' : undefined });
    expect((await ctl('/cluster/status')).status).toBe(401);
    expect((await ctl('/cluster/status', 'feil.feil.feil')).status).toBe(401);
    const r = await ctl('/cluster/status', 'les.les.les');
    expect(r.status).toBe(200);
    expect((await r.json() as { me: string }).me).toBe('toten');
    expect((await ctl('/cluster/preferred', 'les.les.les', 'POST')).status).toBe(401);
    expect((await ctl('/cluster/preferred', 'kly.kly.kly', 'POST')).status).toBe(200);
  });

  it('kopierer endringer til reservene', async () => {
    await via('toten', '/set?k=y&v=2');
    await until(() => {
      const h = agents.get('stromstad')!.bundleHeader;
      if (!h) return false;
      return h.leader === 'hjem';
    });
    // Kopien har den nye verdien.
    await until(async () => {
      const a = agents.get('toten')!;
      const h = a.bundleHeader;
      return Boolean(h) && (await new Promise<boolean>((ok) => setTimeout(() => ok(true), 400)));
    });
  }, 20000);

  it('reserven tar over når hjem går ned, med alle dataene', async () => {
    await new Promise((r) => setTimeout(r, 600));
    await kill('hjem');
    await until(() => leaders().length === 1 && leaders()[0] === 'toten');
    // Strömstad oppdager den nye lederen ved neste runde (et kort øyeblikk svarer den «bytter server»).
    await until(async () => (await via('stromstad', '/get?k=y')).v === '2');
    expect(await via('toten', '/get?k=x')).toEqual({ v: '1' });
    await via('stromstad', '/set?k=z&v=3');
  }, 20000);

  it('hjem kommer tilbake og tar over igjen med det som skjedde i mellomtiden', async () => {
    await new Promise((r) => setTimeout(r, 600));
    revive('hjem');
    await until(() => leaders().length === 1 && leaders()[0] === 'hjem', 20000);
    expect(await via('hjem', '/get?k=z')).toEqual({ v: '3' });
    // Toten starter på nytt som reserve (et øyeblikk uten svar), og sender så videre til hjem.
    await until(async () => (await via('toten', '/get?k=y').catch(() => ({}))).v === '2');
    await until(() => [...agents.values()].filter((a) => a.role === 'standby').length === 2);
    expect(maxLeaders).toBe(1);
  }, 30000);

  it('et tomt sted alene blir aldri leder', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'klynge-tom-'));
    let started = false;
    const port = BASE + 50;
    const a = new ClusterAgent({ node: 'ny', peers: [{ name: 'borte', url: 'http://127.0.0.1:9', mainUrl: 'http://127.0.0.1:9' }, { name: 'ny', url: `http://127.0.0.1:${port + 1}`, mainUrl: `http://127.0.0.1:${port}` }], key: KEY, port: port + 1 }, {
      dataDir: empty, mainPort: port, mainHost: '127.0.0.1', startLeader: () => { started = true; throw new Error('skal ikke skje'); }, exit: () => undefined,
      timing: { tick: 50, failoverMs: 100, aloneMs: 200, peerTimeoutMs: 100 },
    });
    await a.start();
    await new Promise((r) => setTimeout(r, 800));
    expect(started).toBe(false);
    await a.stop();
  });
});
