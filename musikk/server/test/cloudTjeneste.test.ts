import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { generateKeyPairSync, randomBytes, sign, type KeyObject } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildApp } from '../src/app.js';
import { Db } from '../src/db.js';
import { Kommandoer, Utlogginger, Varsler, diskHelse, lesSkjoldClaims, sjekkLogoutToken, type Oppdaterer } from '../src/cloudTjeneste.js';

// Skjold Cloud: statussiden (helse), oppdateringer med ett trykk, varsler og felles utlogging, mot en falsk Skjold Cloud.

const KEY = 'skk_testnokkel_123456';
const SECRET = 'hemmelig-server-secret';
const REMOTE = 'https://musikk.eksempel.no';
const HENDELSE = 'http://schemas.openid.net/event/backchannel-logout';

interface FakeCloud {
  app: FastifyInstance;
  url: string;
  puts: { auth?: string; body: Record<string, unknown> }[];
  /** Kommandoene som sendes i svaret på hjerteslaget. */
  kommandoer: { id: string; type: string; versjon?: string }[];
  svar: { id: string; kid: string; body: Record<string, unknown> }[];
  varsler: { auth?: string; body: Record<string, unknown> }[];
  varselStatus: number;
  members: Record<string, unknown>[];
  nonce: string;
  /** Ekstra claims i id_token, per sub. */
  claims: Record<string, Record<string, unknown>>;
  /** Avvis hjerteslag med helse (som en eldre Skjold Cloud). */
  avvisHelse: boolean;
}

// Nøkkelen Skjold Cloud signerer logout_token med (ES256), og en fremmed nøkkel.
const cloudKey = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const fremmedKey = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const jwk = { ...cloudKey.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'ES256', use: 'sig' };

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
function jwt(claims: Record<string, unknown>, o: { key?: KeyObject; header?: Record<string, unknown> } = {}) {
  const h = b64({ alg: 'ES256', kid: 'k1', typ: 'logout+jwt', ...o.header });
  const b = b64(claims);
  const sig = sign('sha256', Buffer.from(`${h}.${b}`), { key: o.key ?? cloudKey.privateKey, dsaEncoding: 'ieee-p1363' });
  return `${h}.${b}.${sig.toString('base64url')}`;
}

async function fakeCloud(): Promise<FakeCloud> {
  const app = Fastify();
  const f: FakeCloud = { app, url: '', puts: [], kommandoer: [], svar: [], varsler: [], varselStatus: 202, members: [], nonce: '', claims: {}, avvisHelse: false };
  const basicOk = (id: string, auth?: string) => auth === `Basic ${Buffer.from(`${id}:${SECRET}`).toString('base64')}`;
  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_r, body, done) => done(null, Object.fromEntries(new URLSearchParams(String(body)))));
  app.post('/api/cloud/pair/auto', async () => ({
    server_id: 'srv_1', server_secret: SECRET,
    oidc: { issuer: `${f.url}/oidc`, client_id: 'klient-1', client_secret: 'cs' },
    account: { sub: 'eier-1', email: 'eier@eksempel.no', name: 'Eier' },
    remote: { enabled: true, hostname: 'musikk.eksempel.no', url: REMOTE, tunnel_id: 't1', tunnel_token: 'tt' },
  }));
  app.put('/api/cloud/servers/:id', async (req, reply) => {
    const body = req.body as Record<string, unknown>;
    f.puts.push({ auth: req.headers.authorization, body });
    if (f.avvisHelse && body.helse) return reply.status(400).send({ error: 'helse.disk er ugyldig' });
    return { ok: true, server_id: 'srv_1', kommandoer: f.kommandoer };
  });
  app.post('/api/cloud/servers/:id/kommando/:kid', async (req, reply) => {
    const { id, kid } = req.params as { id: string; kid: string };
    if (!basicOk(id, req.headers.authorization)) return reply.status(401).send({});
    f.svar.push({ id, kid, body: req.body as Record<string, unknown> });
    if (['ok', 'feil'].includes((req.body as { status: string }).status)) f.kommandoer = f.kommandoer.filter((k) => k.id !== kid);
    return { ok: true };
  });
  app.post('/api/cloud/servers/:id/varsel', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!basicOk(id, req.headers.authorization)) return reply.status(401).send({});
    f.varsler.push({ auth: req.headers.authorization, body: req.body as Record<string, unknown> });
    return reply.status(f.varselStatus).send({ ok: true });
  });
  app.get('/api/cloud/servers/:id/members', async () => ({ members: f.members }));
  app.get('/oidc/.well-known/openid-configuration', async () => ({
    issuer: `${f.url}/oidc`, authorization_endpoint: `${f.url}/oidc/authorize`, token_endpoint: `${f.url}/oidc/token`, jwks_uri: `${f.url}/oidc/jwks`,
  }));
  app.get('/oidc/jwks', async () => ({ keys: [jwk] }));
  app.post('/oidc/token', async (req) => {
    const body = req.body as Record<string, string>;
    // kode-<navn>-<sid> logger inn kontoen <navn>-1 med Skjold-økten <sid>.
    const [, navn, sid] = String(body.code).split('-');
    const sub = `${navn}-1`;
    const claims = { iss: `${f.url}/oidc`, aud: 'klient-1', sub, sid, exp: Math.floor(Date.now() / 1000) + 300, nonce: f.nonce, email: `${sub}@eksempel.no`, name: navn, ...f.claims[sub] };
    return { access_token: 'a', token_type: 'Bearer', id_token: `${b64({ alg: 'ES256' })}.${b64(claims)}.sig` };
  });
  f.url = await app.listen({ port: 0, host: '127.0.0.1' });
  return f;
}

/** Falsk Skjold Oppdaterer (Docker). */
function fakeOppdaterer() {
  const o = {
    kall: [] as string[],
    oppdateringTilgjengelig: true,
    jobb: null as null | { tilstand: string; startet: string; ferdig: string | null; feil: string | null; melding: string | null },
    fetch: (async (url: string | URL, init?: RequestInit) => {
      const sti = new URL(String(url)).pathname;
      o.kall.push(`${init?.method ?? 'GET'} ${sti}`);
      if (sti === '/status/meg') {
        return Response.json({ container: 'skjold-musikk', image: 'ghcr.io/eksempel/musikk:latest', naa: { digest: 'sha256:111', id: 'x', opprettet: null, revisjon: null, versjon: null },
          nyeste: { digest: 'sha256:abcdef1234567890' }, oppdateringTilgjengelig: o.oppdateringTilgjengelig, sistSjekket: new Date().toISOString(), sjekkFeil: null, jobb: o.jobb });
      }
      if (sti === '/oppdater/meg') {
        o.jobb = { tilstand: 'henter', startet: new Date().toISOString(), ferdig: null, feil: null, melding: null };
        return new Response(null, { status: 202 });
      }
      return new Response('', { status: 404 });
    }) as typeof fetch,
  };
  return o;
}

let cloud: FakeCloud;
const dirs: string[] = [];
let timers: { fn: () => void; ms: number }[] = [];

// Hvert forsøk får egen port og egne svar. Et sent svar fra forrige forsøk
// skal aldri kunne telle som en kommando eller et varsel i neste.
const apper = new Set<FastifyInstance>();
beforeEach(async () => {
  cloud = await fakeCloud();
  timers = [];
});
afterEach(async () => {
  try {
    await Promise.all([...apper].map(app => app.close()));
  } finally {
    apper.clear();
    await cloud.app.close();
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  }
});

async function server(opts: { db?: Db; oppdaterer?: ReturnType<typeof fakeOppdaterer> | null; key?: string } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'klang-cloudtj-'));
  dirs.push(dir);
  const built = await buildApp({
    config: {
      port: 4747, host: '127.0.0.1', dataDir: dir, password: 'klang', adminUser: 'admin', ytmusicSearch: false,
      cloudKey: 'key' in opts ? opts.key : KEY, cloudUrl: cloud.url, oppdatererUrl: opts.oppdaterer ? 'http://skjold-oppdaterer:8099' : '',
    },
    db: opts.db ?? new Db(':memory:'),
    oppdatererFetch: opts.oppdaterer?.fetch,
    cloud: {
      localUrls: ['http://192.168.1.20:4747'],
      spawn: () => ({ on: () => undefined, kill: () => undefined }),
      schedule: (fn, ms) => { const t = { fn, ms }; timers.push(t); return () => { timers = timers.filter((x) => x !== t); }; },
    },
  });
  apper.add(built.app);
  built.app.addHook('onClose', async () => { apper.delete(built.app); });
  const login = async (username: string, password: string, device?: string) =>
    built.app.inject({ method: 'POST', url: '/api/auth/login', payload: { username, password, device } });
  const token = (await login('admin', 'klang')).json().token as string;
  return { ...built, dir, login, auth: { authorization: `Bearer ${token}` }, close: () => built.app.close() };
}
type S = Awaited<ReturnType<typeof server>>;

/** «Logg inn med Skjold» i nettleseren. Gir tokenet. */
async function skjoldLogin(s: S, code: string): Promise<string> {
  const start = await s.app.inject({ url: '/api/auth/skjold/start?return=/login' });
  const loc = new URL(start.headers.location as string);
  cloud.nonce = loc.searchParams.get('nonce')!;
  const cb = await s.app.inject({ url: `/api/auth/skjold/callback?code=${code}&state=${loc.searchParams.get('state')}` });
  const one = new URL(cb.headers.location as string, 'http://x').searchParams.get('skjold');
  const ex = await s.app.inject({ method: 'POST', url: '/api/auth/public/skjold/exchange', payload: { code: one } });
  expect(ex.statusCode).toBe(200);
  return ex.json().token as string;
}
const meStatus = async (s: S, token: string) => (await s.app.inject({ url: '/api/me', headers: { authorization: `Bearer ${token}` } })).statusCode;
const logoutToken = (claims: Record<string, unknown> = {}, o: Parameters<typeof jwt>[1] = {}) => {
  const nå = Math.floor(Date.now() / 1000);
  return jwt({ iss: `${cloud.url}/oidc`, aud: 'klient-1', iat: nå, exp: nå + 120, jti: randomBytes(8).toString('hex'), events: { [HENDELSE]: {} }, ...claims }, o);
};
const backchannel = (s: S, token: string) => s.app.inject({
  method: 'POST', url: '/api/auth/skjold/backchannel-logout',
  headers: { 'content-type': 'application/x-www-form-urlencoded' }, payload: new URLSearchParams({ logout_token: token }).toString(),
});
/** Varslene, uten diskvarselet (det avhenger av disken testene kjører på). */
const varsler = () => cloud.varsler.filter((v) => v.body.tittel !== 'Disken er nesten full');
// Behold de ekte kallene, men vent på alle som ble startet under innlogging.
function ventPaVarsler(s: S) {
  const kall = vi.spyOn(s.cloud, 'varsle');
  return async () => {
    await Promise.all(kall.mock.results.map(r => {
      if (r.type === 'throw') throw r.value;
      return r.value;
    }));
  };
}

describe('Skjold Cloud: hjerteslaget', () => {
  it('har helse (disk for datamappen), oppdatering og OIDC-adressene', async () => {
    const opp = fakeOppdaterer();
    const s = await server({ oppdaterer: opp });
    await s.cloud.start();
    const body = cloud.puts.at(-1)!.body;
    expect(body).toMatchObject({ kind: 'skjold-musikk', version: '0.2.0' });
    const helse = body.helse as { disk: { navn: string; brukt: number; total: number }[] };
    expect(helse.disk[0]!.navn).toBe('data');
    expect(helse.disk[0]!.total).toBeGreaterThan(0);
    expect(helse.disk[0]!.brukt).toBeLessThanOrEqual(helse.disk[0]!.total);
    // En ny utgave fra Skjold Oppdaterer meldes som <versjon>+<bildet>, så Cloud ser den som nyere.
    expect(body.oppdatering).toEqual({ kan_oppdatere: true, kan_rulle_tilbake: false, siste_versjon: '0.2.0+abcdef123456' });
    expect(body.oidc).toEqual({
      backchannel_logout_uri: `${REMOTE}/api/auth/skjold/backchannel-logout`,
      frontchannel_logout_uri: `${REMOTE}/api/auth/skjold/frontchannel-logout`,
      post_logout_redirect_uris: [`${REMOTE}/login`],
      initiate_login_uri: `${REMOTE}/api/auth/skjold/initiate`,
    });
    await s.close();
  });

  it('uten oppdaterer: kan_oppdatere er false', async () => {
    const s = await server();
    await s.cloud.start();
    expect(cloud.puts.at(-1)!.body.oppdatering).toEqual({ kan_oppdatere: false, kan_rulle_tilbake: false });
    await s.close();
  });

  it('en eldre Skjold Cloud som avviser de nye feltene: sender uten dem', async () => {
    cloud.avvisHelse = true;
    const s = await server();
    await s.cloud.start();
    expect(cloud.puts).toHaveLength(2);
    expect(cloud.puts[1]!.body.helse).toBeUndefined();
    expect(cloud.puts[1]!.body.redirect_uris).toContain('skjoldklang://skjold-login');
    expect(await s.cloud.updateServer()).toBe(true);
    expect(cloud.puts).toHaveLength(3);
    await s.close();
  });

  it('diskHelse: mapper på samme disk telles én gang, mapper som mangler hoppes over', () => {
    const statfs = (sti: string) => {
      if (sti === '/mangler') throw new Error('ENOENT');
      return sti === '/b' ? { bsize: 4096, blocks: 100, bavail: 10, bfree: 20, type: 2 } : { bsize: 4096, blocks: 1000, bavail: 500, bfree: 600, type: 1 };
    };
    expect(diskHelse([{ navn: 'data', sti: '/a' }, { navn: 'samme', sti: '/a2' }, { navn: 'lydbøker', sti: '/b' }, { navn: 'x', sti: '/mangler' }, { navn: 'y' }], statfs))
      .toEqual([{ navn: 'data', brukt: 500 * 4096, total: 1000 * 4096 }, { navn: 'lydbøker', brukt: 90 * 4096, total: 100 * 4096 }]);
  });
});

describe('Skjold Cloud: oppdatering med ett trykk', () => {
  it('kjører kommandoen én gang, melder startet og så ok når Skjold Oppdaterer er ferdig', async () => {
    const opp = fakeOppdaterer();
    const s = await server({ oppdaterer: opp });
    cloud.kommandoer = [{ id: 'kmd_1', type: 'oppdater', versjon: '0.2.0+abcdef123456' }];
    await s.cloud.start();
    expect(opp.kall.filter((k) => k === 'POST /oppdater/meg')).toHaveLength(1);
    expect(cloud.svar.map((x) => x.body.status)).toEqual(['startet']);
    expect(cloud.svar[0]!.kid).toBe('kmd_1');

    // Samme kommando i neste hjerteslag (Cloud sender den til den er besvart): kjøres ikke igjen.
    await s.cloud.updateServer();
    expect(opp.kall.filter((k) => k === 'POST /oppdater/meg')).toHaveLength(1);

    // Pågår: sjekkes igjen senere.
    expect(timers.map((t) => t.ms)).toContain(10_000);
    await s.cloud.kommandoer.sjekk();
    expect(cloud.svar).toHaveLength(1);

    opp.jobb = { ...opp.jobb!, tilstand: 'ferdig', ferdig: new Date().toISOString(), melding: 'Ny versjon kjører' };
    await s.cloud.kommandoer.sjekk();
    expect(cloud.svar.map((x) => x.body)).toEqual([{ status: 'startet' }, { status: 'ok', melding: 'Ny versjon kjører' }]);
    expect(s.cloud.kommandoer.venter()).toBeNull();
    await s.close();
  });

  it('etter omstart midt i oppdateringen: melder resultatet ved oppstart, og kjører ikke kommandoen på nytt', async () => {
    const opp = fakeOppdaterer();
    const db = new Db(':memory:');
    const s1 = await server({ db, oppdaterer: opp });
    cloud.kommandoer = [{ id: 'kmd_2', type: 'oppdater' }];
    await s1.cloud.start();
    await s1.close();
    expect(s1.cloud.kommandoer.venter()?.k.id).toBe('kmd_2');

    // Containeren er byttet. Oppdatereren sier at det gikk galt og den forrige er tilbake.
    opp.jobb = { ...opp.jobb!, tilstand: 'rullet-tilbake', ferdig: new Date().toISOString(), feil: 'Den nye versjonen startet ikke' };
    const s2 = await server({ db, oppdaterer: opp });
    await s2.cloud.start();
    await vi.waitFor(() => expect(cloud.svar).toHaveLength(2), { timeout: 4000 });
    expect(cloud.svar.map((x) => x.body)).toEqual([{ status: 'startet' }, { status: 'feil', melding: 'Den nye versjonen startet ikke' }]);
    expect(opp.kall.filter((k) => k === 'POST /oppdater/meg')).toHaveLength(1);
    await s2.close();
  });

  it('uten oppdaterer, og rull-tilbake som ikke støttes: melder feil uten å gjøre noe', async () => {
    const s = await server();
    cloud.kommandoer = [{ id: 'kmd_3', type: 'oppdater' }];
    await s.cloud.start();
    expect(cloud.svar).toHaveLength(1);
    expect(cloud.svar[0]!.body).toMatchObject({ status: 'feil', melding: expect.stringMatching(/ingen oppdaterer/) });
    await s.close();

    const opp = fakeOppdaterer();
    const s2 = await server({ oppdaterer: opp });
    cloud.svar = [];
    cloud.kommandoer = [{ id: 'kmd_4', type: 'rull-tilbake', versjon: '0.1.0' }];
    await s2.cloud.start();
    expect(cloud.svar.map((x) => x.body.status)).toEqual(['feil']);
    expect(opp.kall).not.toContain('POST /oppdater/meg');
    await s2.close();
  });

  it('Kommandoer: ukjente typer hoppes over, og Cloud som ikke svarer gir nytt forsøk', async () => {
    const lagret = new Map<string, string>();
    const lagring = { getSetting: (k: string) => lagret.get(k), setSetting: (k: string, v: string) => void lagret.set(k, v) };
    let ferdig = false;
    let feilerMeld = true;
    const meldt: string[] = [];
    const opp: Oppdaterer = {
      info: async () => ({ kan_oppdatere: true, kan_rulle_tilbake: false }),
      start: async () => undefined,
      fremdrift: async () => (ferdig ? { tilstand: 'ok', versjon: '1.1.0' } : { tilstand: 'pågår' }),
    };
    const plan: { ms: number }[] = [];
    const k = new Kommandoer({
      lagring, oppdaterer: () => opp, plan: (_fn, ms) => { plan.push({ ms }); return () => undefined; },
      meld: async (id, status) => { if (status === 'ok' && feilerMeld) throw new Error('nede'); meldt.push(`${id}:${status}`); },
    });
    await k.håndter([{ id: 'x', type: 'slett-alt' }, { id: 'kmd_9', type: 'oppdater' }, null]);
    expect(meldt).toEqual(['kmd_9:startet']);
    ferdig = true;
    await k.sjekk();
    expect(plan.at(-1)!.ms).toBe(60_000);
    expect(k.venter()).not.toBeNull();
    feilerMeld = false;
    await k.sjekk();
    expect(meldt).toEqual(['kmd_9:startet', 'kmd_9:ok']);
    expect(k.venter()).toBeNull();
  });
});

describe('Skjold Cloud: varsler', () => {
  it('sendes med Basic, og samme hendelse sendes ikke igjen med en gang', async () => {
    const s = await server();
    expect(await s.cloud.varsle({ nøkkel: 'a', nivå: 'info', tittel: 'Hei' })).toBe(false); // ikke koblet: ingenting skjer
    expect(varsler()).toHaveLength(0);
    await s.cloud.start();
    expect(await s.cloud.varsle({ nøkkel: 'a', nivå: 'advarsel', tittel: 'Skanningen feilet', tekst: 'Navidrome svarte ikke.' })).toBe(true);
    expect(await s.cloud.varsle({ nøkkel: 'a', nivå: 'advarsel', tittel: 'Skanningen feilet' })).toBe(false);
    expect(varsler()).toHaveLength(1);
    expect(varsler()[0]!.auth).toBe(`Basic ${Buffer.from(`srv_1:${SECRET}`).toString('base64')}`);
    expect(varsler()[0]!.body).toEqual({ nivå: 'advarsel', tittel: 'Skanningen feilet', tekst: 'Navidrome svarte ikke.', lenke: REMOTE, til: 'konto' });
    await s.close();
  });

  it('mange feil passord gir ett varsel', async () => {
    const s = await server();
    const ferdig = ventPaVarsler(s);
    await s.cloud.start();
    for (let i = 0; i < 8; i++) await s.login('admin', 'feil-passord');
    await ferdig();
    expect(varsler()).toHaveLength(1);
    expect(varsler()[0]!.body).toMatchObject({ nivå: 'advarsel', tittel: 'Mange feil passord i Skjold Musikk', tekst: expect.stringContaining('«admin»') });
    await s.close();
  });

  it('ny enhet for en administrator gir varsel, men ikke første innlogging og ikke samme enhet igjen', async () => {
    const s = await server();
    const ferdig = ventPaVarsler(s);
    await s.cloud.start();
    await s.login('admin', 'klang', 'iphone');
    await s.login('admin', 'klang', 'iphone');
    await ferdig();
    expect(varsler()).toHaveLength(0);
    await s.login('admin', 'klang', 'mac');
    await ferdig();
    expect(varsler()).toHaveLength(1);
    expect(varsler()[0]!.body).toMatchObject({ nivå: 'info', tittel: 'Ny innlogging som administrator', tekst: expect.stringContaining('mac') });
    await s.close();
  });

  it('Varsler: grense per time, pause etter 429, og antallet som ble holdt tilbake', async () => {
    let nå = 0;
    let status = 202;
    const sendt: { tittel: string; tekst?: string }[] = [];
    const v = new Varsler({ send: async (x) => { sendt.push(x); return status; }, maksPerTime: 2, nå: () => nå });
    expect(await v.varsle({ nøkkel: 'a', nivå: 'info', tittel: 'A', pause: 1000 })).toBe(true);
    expect(await v.varsle({ nøkkel: 'a', nivå: 'info', tittel: 'A', pause: 1000 })).toBe(false);
    nå = 2000;
    expect(await v.varsle({ nøkkel: 'a', nivå: 'info', tittel: 'A', tekst: 'Igjen.', pause: 1000 })).toBe(true);
    expect(sendt[1]!.tekst).toBe('Igjen. Skjedde 1 gang til siden forrige varsel.');
    expect(await v.varsle({ nøkkel: 'b', nivå: 'info', tittel: 'B' })).toBe(false); // to i timen
    nå = 3600_000 + 3000;
    status = 429;
    expect(await v.varsle({ nøkkel: 'c', nivå: 'info', tittel: 'C' })).toBe(false);
    status = 202;
    expect(await v.varsle({ nøkkel: 'd', nivå: 'info', tittel: 'D' })).toBe(false); // pause etter 429
    nå += 3600_000;
    expect(await v.varsle({ nøkkel: 'd', nivå: 'info', tittel: 'D' })).toBe(true);
  });
});

describe('Skjold Cloud: felles utlogging', () => {
  it('back-channel: gyldig logout_token avslutter Skjold-økten med samme sid, ikke andre økter', async () => {
    const s = await server();
    await s.cloud.start();
    const a = await skjoldLogin(s, 'kode-eier-sidA');
    const b = await skjoldLogin(s, 'kode-eier-sidB');
    expect(await meStatus(s, a)).toBe(200);
    const res = await backchannel(s, logoutToken({ sub: 'eier-1', sid: 'sidA' }));
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(await meStatus(s, a)).toBe(401);
    expect(await meStatus(s, b)).toBe(200);
    // Innlogging med passord berøres ikke.
    expect((await s.app.inject({ url: '/api/me', headers: s.auth })).statusCode).toBe(200);
    await s.close();
  });

  it('back-channel med bare sub: alle Skjold-øktene til kontoen avsluttes, ny innlogging virker', async () => {
    const s = await server();
    await s.cloud.start();
    const a = await skjoldLogin(s, 'kode-eier-sidA');
    const b = await skjoldLogin(s, 'kode-eier-sidB');
    expect((await backchannel(s, logoutToken({ sub: 'eier-1' }))).statusCode).toBe(200);
    expect(await meStatus(s, a)).toBe(401);
    expect(await meStatus(s, b)).toBe(401);
    await new Promise((r) => setTimeout(r, 5));
    const c = await skjoldLogin(s, 'kode-eier-sidC');
    expect(await meStatus(s, c)).toBe(200);
    await s.close();
  });

  it('avviser feil signatur, utsteder, mottaker, hendelse, nonce, gjenbruk og tokens uten sub og sid', async () => {
    const s = await server();
    await s.cloud.start();
    const a = await skjoldLogin(s, 'kode-eier-sidA');
    const nå = Math.floor(Date.now() / 1000);
    const dårlige = [
      logoutToken({ sid: 'sidA' }, { key: fremmedKey.privateKey }),
      logoutToken({ sid: 'sidA', iss: 'https://ond.eksempel.no' }),
      logoutToken({ sid: 'sidA', aud: 'annen-klient' }),
      logoutToken({ sid: 'sidA', events: {} }),
      logoutToken({ sid: 'sidA', nonce: 'n' }),
      logoutToken({ sid: 'sidA', exp: nå - 600 }),
      logoutToken({}),
      logoutToken({ sid: 'sidA' }, { header: { typ: 'JWT' } }),
      logoutToken({ sid: 'sidA' }, { header: { alg: 'none' } }),
      'ikke.en.jwt',
    ];
    for (const t of dårlige) expect((await backchannel(s, t)).statusCode).toBe(400);
    expect((await s.app.inject({ method: 'POST', url: '/api/auth/skjold/backchannel-logout', payload: {} })).statusCode).toBe(400);
    expect(await meStatus(s, a)).toBe(200);
    // Samme token to ganger (jti): bare første gang.
    const t = logoutToken({ sid: 'sidA' });
    expect((await backchannel(s, t)).statusCode).toBe(200);
    expect((await backchannel(s, t)).statusCode).toBe(400);
    await s.close();
  });

  it('front-channel: sid fra riktig Skjold Cloud avslutter økten, og siden kan vises i en ramme fra Cloud', async () => {
    const s = await server();
    await s.cloud.start();
    const a = await skjoldLogin(s, 'kode-eier-sidA');
    const feil = await s.app.inject({ url: `/api/auth/skjold/frontchannel-logout?iss=${encodeURIComponent('https://ond.eksempel.no')}&sid=sidA` });
    expect(feil.statusCode).toBe(200);
    expect(await meStatus(s, a)).toBe(200);
    const res = await s.app.inject({ url: `/api/auth/skjold/frontchannel-logout?iss=${encodeURIComponent(`${cloud.url}/oidc`)}&sid=sidA` });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-security-policy']).toContain(`frame-ancestors ${cloud.url}`);
    expect(await meStatus(s, a)).toBe(401);
    await s.close();
  });

  it('utloggingen huskes etter omstart', async () => {
    const db = new Db(':memory:');
    const s = await server({ db });
    await s.cloud.start();
    const a = await skjoldLogin(s, 'kode-eier-sidA');
    await backchannel(s, logoutToken({ sid: 'sidA' }));
    await s.close();
    const s2 = await server({ db });
    expect(await meStatus(s2, a)).toBe(401);
    await s2.close();
  });

  it('sjekkLogoutToken henter nøklene på nytt når kid er ukjent', async () => {
    let hentet = 0;
    const nøkler = async (ny: boolean) => { hentet++; return ny ? [jwk] : []; };
    const r = await sjekkLogoutToken(logoutToken({ sub: 's', sid: 'x' }), { utstedere: [`${cloud.url}/oidc/`], klientId: 'klient-1', nøkler });
    expect(r).toMatchObject({ sub: 's', sid: 'x' });
    expect(hentet).toBe(2);
  });

  it('Utlogginger: sub avviser også økter fra samme millisekund som utloggingen', () => {
    const m = new Map<string, string>();
    let nå = 1000;
    const u = new Utlogginger({ getSetting: (k) => m.get(k), setSetting: (k, v) => void m.set(k, v) }, 10_000, () => nå);
    u.loggUt({ sub: 'a' });
    expect(u.gyldig({ ia: 999 }, 'a')).toBe(false);
    expect(u.gyldig({ ia: 1000 }, 'a')).toBe(false);
    expect(u.gyldig({ ia: 1001 }, 'a')).toBe(true);
    expect(u.gyldig({ ia: 1 }, 'b')).toBe(true);
    expect(u.brukJti('j', 2)).toBe(true);
    expect(u.brukJti('j', 2)).toBe(false);
    nå = 2000;
    expect(u.gyldig({ ia: 1500 }, 'a')).toBe(true);
  });
});

describe('Skjold Cloud: innlogging startet fra Skjold Cloud', () => {
  it('initiate prøver stille først (prompt=none), og går til vanlig innlogging når Cloud svarer login_required', async () => {
    const s = await server();
    await s.cloud.start();
    const init = await s.app.inject({ url: `/api/auth/skjold/initiate?iss=${encodeURIComponent(`${cloud.url}/oidc`)}&target_link_uri=${encodeURIComponent(REMOTE)}` });
    expect(init.statusCode).toBe(302);
    const start = await s.app.inject({ url: init.headers.location as string });
    const loc = new URL(start.headers.location as string);
    expect(loc.searchParams.get('prompt')).toBe('none');
    const cb = await s.app.inject({ url: `/api/auth/skjold/callback?error=login_required&state=${loc.searchParams.get('state')}` });
    expect(cb.headers.location).toBe('/api/auth/skjold/start?return=%2Flogin');
    const vanlig = new URL((await s.app.inject({ url: cb.headers.location as string })).headers.location as string);
    expect(vanlig.searchParams.get('prompt')).toBeNull();

    // Fra en ukjent Skjold Cloud: ingen innlogging.
    const ond = await s.app.inject({ url: `/api/auth/skjold/initiate?iss=${encodeURIComponent('https://ond.eksempel.no')}` });
    expect(ond.headers.location).toMatch(/^\/login\?skjold_error=/);
    await s.close();
  });

  it('skjold_*-claims lagres, og en barneprofil blir aldri administrator', async () => {
    cloud.members = [{ sub: 'barn-1', email: 'barn-1@eksempel.no', name: 'Barn', role: 'admin', skjold_rolle: 'barn', barn: true, grenser: { alder: 12 } }];
    cloud.claims['barn-1'] = { skjold_rolle: 'barn', barn: true, skjold_grenser: { alder: 12 }, skjold_tilgang: 'admin', skjold_tjenester: ['skjold-musikk'] };
    const s = await server();
    await s.cloud.start();
    expect(s.db.getUserBySub('barn-1')!.role).toBe('user');
    await skjoldLogin(s, 'kode-barn-sidX');
    expect(s.db.getUserBySub('barn-1')!.role).toBe('user');
    expect(s.cloud.claims('barn-1')).toMatchObject({ rolle: 'barn', barn: true, grenser: { alder: 12 }, tilgang: 'admin', tjenester: ['skjold-musikk'] });
    expect(lesSkjoldClaims({ skjold_rolle: 'x', skjold_grenser: { alder: 99 } })).toEqual({});
    await s.close();
  });
});
