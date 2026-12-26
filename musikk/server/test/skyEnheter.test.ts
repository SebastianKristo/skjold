import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { Db } from '../src/db.js';
import { rensEnheter, SkyEnheter, type SkyKobling } from '../src/skyEnheter.js';

// Skjold-enhetene fra Skjold Cloud dukker opp som utganger av seg selv: direkte på hjemmenettet når enheten svarer der,
// ellers via Skjold Cloud, ellers utilgjengelig.

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
const CLOUD = 'https://hjem.eksempel.no';
const OFFENTLIG = 'https://musikk.eksempel.no';
const KOBLING: SkyKobling = { url: CLOUD, server_id: 'srv_test1', server_secret: 'hemmelig-test' };
const RELE = `${CLOUD}/api/cloud/servers/srv_test1/enheter/st_abc`;
const BASIC = `Basic ${Buffer.from('srv_test1:hemmelig-test').toString('base64')}`;

/** Enhetene i Cloud: Stue svarer på hjemmenettet, Hytta bare via Cloud, Kjeller er av. */
const ENHETER = [
  { id: 'stue-s1', navn: 'Stue', produkt: 's1', rom: '', online: true, hjem: { id: 'st_abc', navn: 'Hjem' }, lan: { ip: '192.168.1.50', port: 8765 }, rele: `${RELE}/stue-s1/api` },
  { id: 'hytte-node', navn: 'Hytta', produkt: 'node', rom: 'Peisestua', online: true, hjem: { id: 'st_abc', navn: 'Hjem' }, lan: { ip: '192.168.1.59', port: 8765 }, rele: `${RELE}/hytte-node/api` },
  { id: 'kjeller-core', navn: 'Kjeller', produkt: 'core', rom: '', online: false, hjem: { id: 'st_abc', navn: 'Hjem' }, lan: null, rele: null },
];

function falskCloud(enheter: unknown[] = ENHETER) {
  const kall: { url: string; auth: string | null; body?: any }[] = [];
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const auth = new Headers(init?.headers).get('authorization');
    kall.push({ url, auth, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (auth !== BASIC) return json({ error: 'invalid_client' }, 401);
    if (url === `${CLOUD}/api/cloud/servers/srv_test1/enheter`) return json({ enheter });
    if (url === `${RELE}/hytte-node/api/status`) return json({ name: 'Hytta', product: 'node', lyrion_player: 'AA:BB:CC:00:00:09' });
    if (url === `${RELE}/hytte-node/api/lms/rpc`) {
      const b = JSON.parse(String(init?.body));
      return json({ result: b.cmd[0] === 'status' ? { mode: 'play', time: 12, duration: 200, playlist_cur_index: '0', 'mixer volume': 30 } : {} });
    }
    return json({ feil: 'finnes ikke' }, 404);
  }) as typeof fetch;
  return { f, kall };
}

/** Hjemmenettet: Lyrion på 192.168.1.20 og Stue på 192.168.1.50. Alt annet svarer ikke. */
function falskLan(spillere: unknown[] = []) {
  const kall: { url: string; body?: any }[] = [];
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    kall.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url === 'http://192.168.1.20:9000/jsonrpc.js') {
      const [, cmd] = JSON.parse(String(init?.body)).params as [string, string[]];
      if (cmd[0] === 'players') return json({ result: { players_loop: spillere } });
      return json({ result: {} });
    }
    if (url === 'http://192.168.1.50:8765/api/status') return json({ name: 'Stue', product: 's1', lyrion_player: 'aa:bb:cc:00:00:01', rom: 'Stua' });
    if (url === 'http://192.168.1.50:8765/api/lms/rpc') return json({ result: {} });
    throw new TypeError('fetch failed');
  }) as typeof fetch;
  return { f, kall };
}

describe('rensEnheter', () => {
  it('tar bare private LAN-adresser og relé-adresser hos samme Cloud og server', () => {
    const r = rensEnheter({ enheter: [
      { id: 'a', navn: 'A', online: true, lan: { ip: '8.8.8.8', port: 8765 }, rele: 'https://ond.eksempel.no/api/cloud/servers/srv_test1/enheter/st_abc/a/api' },
      { id: 'b', navn: 'B', online: true, lan: { ip: '10.0.0.5', port: 8765 }, rele: `${RELE}/b/api` },
      { id: '../x', navn: 'X' },
      { id: 'c', navn: 'C', rele: `${CLOUD}/api/cloud/servers/srv_annen/enheter/st_abc/c/api` },
    ] }, KOBLING);
    expect(r.map((e) => e.id)).toEqual(['a', 'b', 'c']);
    expect(r[0]).toMatchObject({ lan: null, rele: null });
    expect(r[1]).toMatchObject({ lan: { ip: '10.0.0.5', port: 8765 }, rele: `${RELE}/b/api` });
    expect(r[2]!.rele).toBeNull();
    expect(rensEnheter(null, KOBLING)).toEqual([]);
  });
});

describe('SkyEnheter', () => {
  it('velger hjemmenettet når enheten svarer der, ellers Cloud-veien, ellers utilgjengelig', async () => {
    const cloud = falskCloud(), lan = falskLan();
    const sky = new SkyEnheter({ kobling: () => KOBLING, fetch: cloud.f, lokalFetch: lan.f, intervallMs: 0, lokalMs: 50 });
    const ut = await sky.utganger();
    const av = (id: string) => ut.find((o) => o.id === `sky:${id}`)!;
    expect(av('stue-s1')).toMatchObject({ name: 'Stue', room: 'Stua', kind: 'skjold', product: 's1', vei: 'lokalt', tilgjengelig: true, connected: true, merke: 'Via Skjold Cloud', hjem: 'Hjem' });
    expect(av('hytte-node')).toMatchObject({ name: 'Hytta', room: 'Peisestua', vei: 'sky', tilgjengelig: true, connected: true, merke: 'Via Skjold Cloud' });
    expect(av('kjeller-core')).toMatchObject({ name: 'Kjeller', vei: null, tilgjengelig: false, connected: false, merke: 'Via Skjold Cloud' });
    // Nøkkelen går bare til Skjold Cloud, aldri til enhetene på hjemmenettet.
    expect(cloud.kall.every((k) => k.url.startsWith(CLOUD) && k.auth === BASIC)).toBe(true);
    expect(lan.kall.some((k) => k.url.includes('192.168.1.50'))).toBe(true);
    // Stue ble ikke spurt via Cloud: den svarte hjemme.
    expect(cloud.kall.some((k) => k.url.includes('/stue-s1/'))).toBe(false);
  });

  it('henter lista jevnlig, ikke for hver forespørsel', async () => {
    const cloud = falskCloud(), lan = falskLan();
    const sky = new SkyEnheter({ kobling: () => KOBLING, fetch: cloud.f, lokalFetch: lan.f, intervallMs: 60_000, lokalMs: 50 });
    await sky.utganger();
    await sky.utganger();
    expect(cloud.kall.filter((k) => k.url.endsWith('/enheter')).length).toBe(1);
    await sky.oppdater(true);
    expect(cloud.kall.filter((k) => k.url.endsWith('/enheter')).length).toBe(2);
    sky.stopp();
  });

  it('enheter Lyrion her allerede kjenner, står bare én gang', async () => {
    const sky = new SkyEnheter({ kobling: () => KOBLING, fetch: falskCloud().f, lokalFetch: falskLan().f, intervallMs: 0, lokalMs: 50 });
    const ut = await sky.utganger([{ playerid: 'aa:bb:cc:00:00:01', name: 'Stue' }]);
    expect(ut.map((o) => o.id).sort()).toEqual(['sky:hytte-node', 'sky:kjeller-core']);
  });

  it('uten kobling til Skjold Cloud: ingen enheter og ingen kall', async () => {
    const cloud = falskCloud();
    const sky = new SkyEnheter({ kobling: () => null, fetch: cloud.f, intervallMs: 0 });
    expect(await sky.utganger()).toEqual([]);
    expect(cloud.kall).toEqual([]);
  });

  it('eldre Skjold Cloud uten ruten (404): ingen enheter', async () => {
    const f = (async () => json({ feil: 'finnes ikke' }, 404)) as typeof fetch;
    const sky = new SkyEnheter({ kobling: () => KOBLING, fetch: f, intervallMs: 0 });
    expect(await sky.utganger()).toEqual([]);
  });
});

const åpne: FastifyInstance[] = [];
afterEach(async () => { for (const a of åpne.splice(0)) await a.close(); });

async function server(spillere: unknown[] = []) {
  const cloud = falskCloud(), lan = falskLan(spillere);
  const db = new Db(':memory:');
  db.setSetting('skjoldCloud.pairing', JSON.stringify({ server_id: 'srv_test1', server_secret: 'hemmelig-test', cloudUrl: CLOUD, auto: true, pairedAt: '2026-12-13T00:00:00Z' }));
  const { app } = await buildApp({
    config: { port: 4747, host: '127.0.0.1', dataDir: ':memory:', password: 'klang', ytmusicSearch: false, publicUrl: OFFENTLIG },
    db,
    outputsFetch: lan.f,
    lyrionFinn: false,
    lyd: { svarer: async (u) => u === 'http://192.168.1.20:4747', vaktMs: 5, testMs: 300 },
    cloud: { localUrls: [], schedule: () => () => undefined, fetch: cloud.f },
    skyEnheter: { intervallMs: 0, lokalMs: 50 },
  });
  åpne.push(app);
  await app.ready();
  const token = (await app.inject({ method: 'POST', url: '/api/auth/login', payload: { password: 'klang' } })).json().token as string;
  return { app, cloud, lan, headers: { authorization: `Bearer ${token}` } };
}

const SANGER = [{ id: 'navidrome:s-1', title: 'Min Hemmelighet', artist: 'Åse' }, { id: 'navidrome:s-2', title: 'Mormor' }];

describe('/api/outputs med Skjold Cloud', () => {
  it('viser enhetene uten oppsett, også når Lyrion ikke er satt opp her', async () => {
    const s = await server();
    const r = (await s.app.inject({ url: '/api/outputs', headers: s.headers })).json();
    expect(r.outputs.map((o: { id: string }) => o.id).sort()).toEqual(['sky:hytte-node', 'sky:kjeller-core', 'sky:stue-s1']);
    expect(r.outputs.every((o: { merke: string }) => o.merke === 'Via Skjold Cloud')).toBe(true);
  });

  it('kommer i tillegg til Lyrion-spillerne, uten å stå to ganger', async () => {
    const s = await server([{ playerid: 'aa:bb:cc:00:00:01', name: 'Stue', connected: 1, ip: '192.168.1.50:41234' }]);
    await s.app.inject({ method: 'PUT', url: '/api/outputs/settings', headers: s.headers, payload: { lmsUrl: '192.168.1.20:9000' } });
    const ids = (await s.app.inject({ url: '/api/outputs', headers: s.headers })).json().outputs.map((o: { id: string }) => o.id).sort();
    expect(ids).toEqual(['lms:aa:bb:cc:00:00:01', 'sky:hytte-node', 'sky:kjeller-core']);
  });

  it('spiller direkte på hjemmenettet når enheten svarer der', async () => {
    const s = await server();
    // Lyrion her (en annen enn Stue sin): serveren velger adressen på hjemmenettet for lyden, som for de andre utgangene.
    await s.app.inject({ method: 'PUT', url: '/api/outputs/settings', headers: s.headers, payload: { lmsUrl: '192.168.1.20:9000' } });
    const r = await s.app.inject({ method: 'POST', url: '/api/outputs/sky:stue-s1/play', headers: s.headers, payload: { tracks: SANGER, index: 0 } });
    expect(r.statusCode).toBe(200);
    const play = s.lan.kall.find((k) => k.url === 'http://192.168.1.50:8765/api/lms/rpc' && k.body.cmd[0] === 'playlist' && k.body.cmd[1] === 'play')!;
    expect(play.body.player).toBe('aa:bb:cc:00:00:01');
    // Lyden hentes fra serveren på hjemmenettet, ikke den offentlige adressen.
    expect(play.body.cmd[2]).toMatch(/^http:\/\/192\.168\.1\.20:4747\/api\/stream\//);
    expect(s.cloud.kall.some((k) => k.url.includes('/lms/rpc'))).toBe(false);
  });

  it('bruker Cloud-veien når enheten ikke svarer hjemme, med den offentlige adressen for lyden', async () => {
    const s = await server();
    const r = await s.app.inject({ method: 'POST', url: '/api/outputs/sky:hytte-node/play', headers: s.headers, payload: { tracks: SANGER, index: 0 } });
    expect(r.statusCode).toBe(200);
    const play = s.cloud.kall.find((k) => k.url === `${RELE}/hytte-node/api/lms/rpc` && k.body.cmd[1] === 'play')!;
    expect(play.auth).toBe(BASIC);
    expect(play.body.player).toBe('aa:bb:cc:00:00:09');
    expect(play.body.cmd[2]).toMatch(new RegExp(`^${OFFENTLIG}/api/stream/`));
    // Lydtokenet (bare lyd) står i adressen, aldri innloggingsnøkkelen.
    expect(play.body.cmd[2]).not.toContain(s.headers.authorization.slice(7));
    const st = await s.app.inject({ url: '/api/outputs/sky:hytte-node/status', headers: s.headers });
    expect(st.json()).toMatchObject({ playing: true, positionSec: 12, volume: 30 });
    const c = await s.app.inject({ method: 'POST', url: '/api/outputs/sky:hytte-node/control', headers: s.headers, payload: { action: 'pause' } });
    expect(c.statusCode).toBe(200);
  });

  it('enheten som er av, er utilgjengelig', async () => {
    const s = await server();
    const r = await s.app.inject({ method: 'POST', url: '/api/outputs/sky:kjeller-core/play', headers: s.headers, payload: { tracks: SANGER, index: 0 } });
    expect(r.statusCode).toBe(503);
    expect(r.json().error).toMatch(/utilgjengelig/);
    expect((await s.app.inject({ method: 'POST', url: '/api/outputs/sky:finnes-ikke/play', headers: s.headers, payload: { tracks: SANGER } })).statusCode).toBe(404);
  });
});
