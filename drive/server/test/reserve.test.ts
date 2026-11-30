import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SpawnLike } from '../src/cloud.js';
import { spør, ventPåLedelse, vaktFraMiljø, type VaktConfig } from '../src/reserve.js';
import { makeApp } from './helpers.js';

/** Reserve på hytta: vakten ved oppstart, og reserve-modus i Skjold Cloud-koblingen (samme server og tunnel som hjemme). */

const cfg = (sted: 'hjem' | 'hytta', ventUkjentMs = 1000): VaktConfig => ({ url: 'http://vakt', nøkkel: 'n', sted, tjeneste: 'drive', ventUkjentMs, intervallMs: 10 });
const svar = (list: (object | Error)[]) => {
  const kall: string[] = [];
  const f = (async (u: string) => {
    kall.push(String(u));
    const x = list.length > 1 ? list.shift()! : list[0]!;
    if (x instanceof Error) throw x;
    return new Response(JSON.stringify(x), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;
  return { f, kall };
};
const klokke = () => { let t = 0; return { now: () => t, sleep: async (ms: number) => { t += ms; } }; };

describe('vakten', () => {
  it('leses fra miljøet, og er av uten SKJOLD_RESERVE_VAKT', () => {
    expect(vaktFraMiljø({}, 'drive')).toBeNull();
    const c = vaktFraMiljø({ SKJOLD_RESERVE_VAKT: 'http://100.64.0.3:8090/', SKJOLD_RESERVE_NOKKEL: 'k', SKJOLD_RESERVE_STED: 'hytta' }, 'drive')!;
    expect(c.url).toBe('http://100.64.0.3:8090');
    expect(c.sted).toBe('hytta');
  });

  it('spør med nøkkelen, tjenesten og stedet', async () => {
    const s = svar([{ svar: 'leder', leder: 'hjem' }]);
    expect((await spør(cfg('hjem'), s.f)).svar).toBe('leder');
    expect(s.kall[0]).toBe('http://vakt/api/reserve/vakt?tjeneste=drive&sted=hjem');
  });

  it('hjem venter mens hytta leder, og starter når hjem leder igjen', async () => {
    const s = svar([{ svar: 'hvile', leder: 'hytta' }, { svar: 'hvile', leder: 'ingen' }, { svar: 'leder', leder: 'hjem' }]);
    const logg: string[] = [];
    expect(await ventPåLedelse(cfg('hjem'), { fetch: s.f, ...klokke(), log: (m) => logg.push(m) })).toBe('leder');
    expect(s.kall.length).toBe(3);
    expect(logg.join('\n')).toMatch(/hytta leder/);
  });

  it('hjem starter likevel når vakten ikke svarer (hytta kan være nede)', async () => {
    const s = svar([new Error('ECONNREFUSED')]);
    expect(await ventPåLedelse(cfg('hjem', 1000), { fetch: s.f, ...klokke() })).toBe('ukjent');
  });

  it('reserven på hytta starter aldri uten at vakten sier at hytta leder', async () => {
    const s = svar([new Error('ECONNREFUSED'), new Error('ECONNREFUSED'), new Error('ECONNREFUSED'), { svar: 'hvile', leder: 'hjem' }, { svar: 'leder', leder: 'hytta' }]);
    const k = klokke();
    expect(await ventPåLedelse(cfg('hytta', 10), { fetch: s.f, ...k })).toBe('leder');
    expect(s.kall.length).toBe(5);
  });
});

describe('reserve-modus i Skjold Cloud-koblingen', () => {
  let f: FastifyInstance, url = '';
  const st = { auto: 0, puts: 0 };
  beforeAll(async () => {
    f = Fastify();
    f.post('/api/cloud/pair/auto', async () => {
      st.auto++;
      return { server_id: 'srv-drive', server_secret: 'srv-hemmelig', oidc: null, account: { sub: 's', email: 'eier@eksempel.no' },
        remote: { enabled: true, hostname: 'drive.eksempel.no', url: 'https://drive.eksempel.no', tunnel_id: 't-1', tunnel_token: 'tunnel-token' } };
    });
    f.put('/api/cloud/servers/:id', async () => { st.puts++; return { ok: true }; });
    f.get('/api/cloud/servers/:id/members', async () => ({ members: [] }));
    url = await f.listen({ port: 0, host: '127.0.0.1' });
  });
  afterAll(async () => { await f.close(); });

  const tunnel = () => {
    const tokens: string[] = [];
    const spawn: SpawnLike = (_c, _a, o) => { tokens.push(String(o.env.TUNNEL_TOKEN)); return { on: () => undefined, kill: () => undefined }; };
    return { spawn, tokens };
  };

  it('kopien starter på hytta med samme instance_id og tunnel, uten ny kobling og uten å melde adresser', async () => {
    const hjemDir = mkdtempSync(join(tmpdir(), 'drive-hjem-'));
    const t1 = tunnel();
    const hjem = await makeApp({ dir: hjemDir, keep: true, env: { SKJOLD_CLOUD_URL: url, SKJOLD_CLOUD_KEY: 'skk_nokkel', SKJOLD_RESERVE_STED: 'hjem' }, cloud: { spawn: t1.spawn, schedule: () => () => undefined } });
    expect(st.auto).toBe(1);
    const id = await hjem.app.cloud.instanceId();
    const h = await hjem.api('GET', '/api/health', undefined, '');
    expect(h.headers['x-skjold-sted']).toBe('hjem');
    await hjem.stop();

    // Kopien (som Skjold Backup lager) – her en vanlig filkopi av den stoppede databasen
    const hyttaDir = mkdtempSync(join(tmpdir(), 'drive-hytta-'));
    cpSync(join(hjemDir, 'data'), join(hyttaDir, 'data'), { recursive: true });
    const putsFør = st.puts;
    const t2 = tunnel();
    // Uten SKJOLD_CLOUD_KEY (slik docker-compose.reserve.yml gjør), og med en nøkkel: ingen ny kobling i noen av tilfellene.
    const hytta = await makeApp({ dir: hyttaDir, keep: true, env: { SKJOLD_CLOUD_URL: url, SKJOLD_CLOUD_KEY: 'skk_nokkel', SKJOLD_RESERVE_STED: 'hytta' }, cloud: { spawn: t2.spawn, schedule: () => () => undefined } });
    expect(await hytta.app.cloud.instanceId()).toBe(id);
    expect(st.auto).toBe(1);
    expect(st.puts).toBe(putsFør);
    expect(t2.tokens).toEqual(['tunnel-token']);
    const r = await hytta.api('GET', '/api/health', undefined, '');
    expect(r.headers['x-skjold-sted']).toBe('hytta');
    await hytta.stop();
    rmSync(hjemDir, { recursive: true, force: true });
    rmSync(hyttaDir, { recursive: true, force: true });
  });

  it('reserve uten kobling i kopien kobler ikke til på nytt', async () => {
    const autoFør = st.auto;
    const t = tunnel();
    const app = await makeApp({ env: { SKJOLD_CLOUD_URL: url, SKJOLD_CLOUD_KEY: 'skk_nokkel', SKJOLD_RESERVE_STED: 'hytta' }, cloud: { spawn: t.spawn, schedule: () => () => undefined } });
    expect(st.auto).toBe(autoFør);
    expect(t.tokens).toEqual([]);
    await app.stop();
  });
});
