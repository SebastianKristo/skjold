import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { Db } from '../src/db.js';
import { FinnerKlient, fraEnheter, nettFra, nettsok, rensFunn } from '../src/spillerSok.js';
// Skjold-finner er ren JavaScript uten avhengigheter (egen container); testene bruker den direkte.
// @ts-expect-error finner.mjs har ingen typer
import { lagFinner, lesLyrion, lesSsdp as finnerLesSsdp } from '../../finner/finner.mjs';

// «Finn en annen løsning for at DLNA-spillere blir funnet automatisk» og «legg til flere Lyrion-servere automatisk».
// Skjold Musikk står i Docker med bridge-nettverk. Skjold-finner (host-nettverk), Skjold-enhetene og et forsiktig
// TCP-søk finner spillerne og Lyrion-serverne i stedet, og Musikk viser hvor hver ble funnet.

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
const NØKKEL = 'a1'.repeat(32);
const BESKRIVELSE = `<?xml version="1.0"?><root xmlns="urn:schemas-upnp-org:device-1-0"><device><deviceType>urn:schemas-upnp-org:device:MediaRenderer:1</deviceType><friendlyName>Kjøkken</friendlyName><manufacturer>Eksempel</manufacturer><modelName>Mini</modelName><UDN>uuid:kjokken-1</UDN><serviceList><service><serviceType>urn:schemas-upnp-org:service:AVTransport:1</serviceType><controlURL>/avt</controlURL></service></serviceList></device></root>`;

const rydd: (() => unknown)[] = [];
afterEach(async () => { for (const r of rydd.splice(0)) await r(); });

async function startFinner(dataDir: string) {
  const f = lagFinner({
    dataDir,
    sokDlna: async () => [{ location: 'http://192.168.1.40:49152/description.xml', usn: 'uuid:kjokken-1::urn:schemas-upnp-org:device:MediaRenderer:1', server: 'Linux UPnP/1.0' }],
    sokLyrion: async () => [{ url: 'http://192.168.1.21:9000', name: 'Kjeller' }],
    lytt: () => () => undefined,
  });
  await new Promise<void>((r) => f.server.listen(0, '127.0.0.1', () => r()));
  f.start(60);
  await f.sok();
  rydd.push(() => f.stopp());
  return { f, url: `http://127.0.0.1:${(f.server.address() as { port: number }).port}` };
}

describe('Skjold-finner', () => {
  it('kobles med nøkkelen Musikk lager (bare første gang), og gir funnene bare med den', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'finner-'));
    rydd.push(() => rmSync(dir, { recursive: true, force: true }));
    const { url } = await startFinner(dir);
    expect(await (await fetch(`${url}/api/finner`)).json()).toMatchObject({ tjeneste: 'skjold-finner', koblet: false });
    expect((await fetch(`${url}/api/funn`)).status).toBe(401);

    const k = new FinnerKlient({ url, nokkel: () => NØKKEL });
    const funn = await k.funn();
    expect(funn).toEqual({
      dlna: [{ location: 'http://192.168.1.40:49152/description.xml', usn: 'uuid:kjokken-1::urn:schemas-upnp-org:device:MediaRenderer:1', server: 'Linux UPnP/1.0' }],
      lyrion: [{ url: 'http://192.168.1.21:9000', name: 'Kjeller' }],
    });
    expect(k.status).toMatchObject({ url, koblet: true });

    // En annen (ny nøkkel) får ikke koble seg på, og får ikke funnene.
    const annen = new FinnerKlient({ url, nokkel: () => 'b2'.repeat(32) });
    expect(await annen.funn()).toBeNull();
    expect(annen.status.feil).toMatch(/annen/);
    expect((await fetch(`${url}/api/koble`, { method: 'POST', body: JSON.stringify({ nokkel: 'c3'.repeat(32) }) })).status).toBe(409);

    // Nøkkelen er lagret (som hash): etter omstart er den fortsatt koblet til Musikk.
    const igjen = await startFinner(dir);
    expect(await (await fetch(`${igjen.url}/api/finner`)).json()).toMatchObject({ koblet: true });
    expect(await new FinnerKlient({ url: igjen.url, nokkel: () => NØKKEL }).funn()).not.toBeNull();
  });

  it('leser SSDP og Lyrions svar som Musikk gjør', () => {
    expect(finnerLesSsdp('HTTP/1.1 200 OK\r\nLOCATION: http://192.168.1.40:49152/description.xml\r\nST: urn:schemas-upnp-org:device:MediaRenderer:1\r\n\r\n')).toMatchObject({ location: 'http://192.168.1.40:49152/description.xml' });
    expect(finnerLesSsdp('HTTP/1.1 200 OK\r\nLOCATION: http://192.168.1.1:5000/rootDesc.xml\r\nST: urn:schemas-upnp-org:device:InternetGatewayDevice:1\r\n\r\n')).toBeNull();
    const svar = Buffer.concat([Buffer.from('ENAME', 'latin1'), Buffer.from([6]), Buffer.from('Kjelle', 'utf8'), Buffer.from('JSON', 'latin1'), Buffer.from([4]), Buffer.from('9000', 'latin1')]);
    expect(lesLyrion(svar)).toEqual({ port: 9000, name: 'Kjelle' });
  });
});

describe('funnene fra andre', () => {
  it('tar bare http-adresser på private IP-er (aldri ut på nettet eller localhost)', () => {
    const r = rensFunn({ dlna: [{ location: 'http://192.168.1.40:1400/xml/device_description.xml' }, { location: 'http://8.8.8.8/x.xml' }, { location: 'http://127.0.0.1:80/' }, { location: 'file:///etc/passwd' }], lyrion: [{ url: 'http://10.0.0.5:9000/' }, { url: 'https://eksempel.no' }] });
    expect(r).toEqual({ dlna: [{ location: 'http://192.168.1.40:1400/xml/device_description.xml' }], lyrion: [{ url: 'http://10.0.0.5:9000' }] });
    expect(rensFunn(null)).toEqual({ dlna: [], lyrion: [] });
  });

  it('spør Skjold-enhetene (GET /api/finn), og hopper over dem uten endepunktet', async () => {
    const f = (async (u: string | URL | Request) => {
      if (String(u) === 'http://192.168.1.50:8765/api/finn?typer=dlna,lyrion') return json({ dlna: [{ location: 'http://192.168.1.41:1400/xml/device_description.xml' }], lyrion: [] });
      return json({ feil: 'finnes ikke' }, 404);
    }) as typeof fetch;
    expect(await fraEnheter(['http://192.168.1.50:8765', 'http://192.168.1.51:8765'], f)).toEqual({ dlna: [{ location: 'http://192.168.1.41:1400/xml/device_description.xml' }], lyrion: [] });
  });

  it('nettsøket leter i hjemmenettets /24 etter UPnP-porter og Lyrion, aldri i Docker-nettet eller utenfor private nett', async () => {
    expect(nettFra(['http://192.168.1.20:4747', '172.17.0.1', '8.8.8.8', 'http://10.0.5.9:9000', '192.168.1.30', undefined])).toEqual(['192.168.1', '10.0.5']);
    const forsøk: string[] = [];
    const apen = async (h: string, p: number) => { forsøk.push(`${h}:${p}`); return (h === '192.168.1.40' && p === 49152) || (h === '192.168.1.21' && p === 9000); };
    const f = (async (u: string | URL | Request) => (String(u) === 'http://192.168.1.40:49152/description.xml' ? new Response(BESKRIVELSE) : new Response('nei', { status: 404 }))) as typeof fetch;
    const r = await nettsok({ nett: ['192.168.1'], fetch: f, apen, erLyrion: async (u) => u === 'http://192.168.1.21:9000', samtidig: 8 });
    expect(r).toEqual({ dlna: [{ location: 'http://192.168.1.40:49152/description.xml' }], lyrion: [{ url: 'http://192.168.1.21:9000' }] });
    expect(forsøk.every((x) => x.startsWith('192.168.1.'))).toBe(true);
    expect(forsøk).not.toContain('192.168.1.0:9000');
    expect(forsøk).not.toContain('192.168.1.255:9000');
  });
});

// ---------- hele veien: to Lyrion-servere (og samme server via to adresser) og en DLNA-spiller fra Skjold-finner ----------

function falskHjemmenett() {
  const kall: { url: string; cmd?: string[] }[] = [];
  const spillere: Record<string, unknown[]> = {
    'http://192.168.1.20:9000': [{ playerid: 'aa:aa:aa:00:00:01', name: 'Stue', model: 'squeezelite', connected: 1, isplaying: 0 }],
    'http://192.168.1.21:9000': [{ playerid: 'bb:bb:bb:00:00:02', name: 'Kjeller', model: 'receiver', modelname: 'Squeezebox Receiver', connected: 1, isplaying: 0 }],
  };
  const uuid: Record<string, string> = { 'http://192.168.1.20:9000': 'uuid-stua', 'http://192.168.1.21:9000': 'uuid-kjeller', 'http://192.168.1.22:9000': 'uuid-stua' };
  let nøkkelSendt = '';
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const m = /^(http:\/\/192\.168\.1\.2\d:9000)\/jsonrpc\.js$/.exec(url);
    if (m) {
      const [, cmd] = JSON.parse(String(init?.body)).params as [string, string[]];
      kall.push({ url: m[1]!, cmd });
      if (!uuid[m[1]!]) throw new TypeError('fetch failed');
      if (cmd[0] === 'serverstatus') return json({ result: { uuid: uuid[m[1]!], version: '9.0.3' } });
      if (cmd[0] === 'players') return json({ result: { players_loop: spillere[m[1]!] ?? [] } });
      return json({ result: {} });
    }
    kall.push({ url });
    if (url === 'http://192.168.1.5:4849/api/finner') return json({ tjeneste: 'skjold-finner', versjon: '1.0.0', koblet: false });
    if (url === 'http://192.168.1.5:4849/api/koble') { nøkkelSendt = String(JSON.parse(String(init?.body)).nokkel); return json({ ok: true }); }
    if (url === 'http://192.168.1.5:4849/api/sok') return json({});
    if (url === 'http://192.168.1.5:4849/api/funn') {
      if (!nøkkelSendt || new Headers(init?.headers).get('authorization') !== `Bearer ${nøkkelSendt}`) return json({ feil: 'Ikke koblet' }, 401);
      return json({ dlna: [{ location: 'http://192.168.1.40:49152/description.xml' }], lyrion: [{ url: 'http://192.168.1.21:9000', name: 'Kjeller' }, { url: 'http://192.168.1.22:9000' }], tid: '2026-12-14T10:00:00.000Z' });
    }
    if (url === 'http://192.168.1.40:49152/description.xml') return new Response(BESKRIVELSE);
    throw new TypeError('fetch failed');
  }) as typeof fetch;
  return { f, kall };
}

describe('Søk etter spillere, hele veien', () => {
  it('viser og styrer spillere fra Skjold-finner uten hovedserver eller manuelt søk', async () => {
    const lan = falskHjemmenett();
    const { app } = await buildApp({
      config: { port: 4747, host: '127.0.0.1', dataDir: ':memory:', password: 'klang', ytmusicSearch: false },
      db: new Db(':memory:'),
      outputsFetch: lan.f,
      lyrionFinn: false,
      spillerSok: { finnerUrl: 'http://192.168.1.5:4849', nettsok: false, vedStart: false },
      lyd: { svarer: async () => true, vaktMs: 60_000 },
      cloud: { localUrls: [], schedule: () => () => undefined },
    });
    rydd.push(() => app.close());
    const tok = (await app.inject({ method: 'POST', url: '/api/auth/login', payload: { password: 'klang' } })).json().token as string;
    const headers = { authorization: `Bearer ${tok}` };
    const ut = (await app.inject({ url: '/api/outputs', headers })).json();
    expect(ut.outputs).toContainEqual(expect.objectContaining({ name: 'Kjeller', id: 'lms:bb:bb:bb:00:00:02' }));
    const svar = await app.inject({ method: 'POST', url: '/api/outputs/lms:bb:bb:bb:00:00:02/control', headers, payload: { action: 'pause' } });
    expect(svar.statusCode).toBe(200);
    expect(lan.kall.find(k => k.cmd?.[0] === 'pause')?.url).toBe('http://192.168.1.21:9000');
  });

  it('Lyrion-serverne fra Skjold-finner legges til av seg selv (samme server bare én gang), og DLNA-spilleren vises med hvor den ble funnet', async () => {
    const lan = falskHjemmenett();
    const { app } = await buildApp({
      config: { port: 4747, host: '127.0.0.1', dataDir: ':memory:', password: 'klang', ytmusicSearch: false },
      db: new Db(':memory:'),
      outputsFetch: lan.f,
      lyrionFinn: false,
      spillerSok: { finnerUrl: 'http://192.168.1.5:4849', nettsok: false, vedStart: false },
      lyd: { svarer: async () => true, vaktMs: 60_000 },
      cloud: { localUrls: [], schedule: () => () => undefined },
    });
    rydd.push(() => app.close());
    const tok = (await app.inject({ method: 'POST', url: '/api/auth/login', payload: { password: 'klang' } })).json().token as string;
    const headers = { authorization: `Bearer ${tok}` };
    await app.inject({ method: 'PUT', url: '/api/outputs/settings', headers, payload: { lmsUrl: '192.168.1.20:9000' } });

    const sok = await app.inject({ method: 'POST', url: '/api/outputs/sok', headers });
    expect(sok.statusCode).toBe(200);
    expect(sok.json()).toMatchObject({ ok: true, dlna: 1, finner: { url: 'http://192.168.1.5:4849', koblet: true } });

    const ut = (await app.inject({ url: '/api/outputs', headers })).json();
    expect(ut.servere).toHaveLength(2);
    expect(ut.servere[1]).toMatchObject({ id: 'uuid-kjeller', navn: 'Kjeller', url: 'http://192.168.1.21:9000', funnet: 'funnet av Skjold-finner' });
    const byId = Object.fromEntries((ut.outputs as { id: string }[]).map((o) => [o.id, o]));
    expect(byId['lms:aa:aa:aa:00:00:01']).toMatchObject({ name: 'Stue', server: { id: 'hoved' } });
    expect(byId['lms:bb:bb:bb:00:00:02']).toMatchObject({ name: 'Kjeller', server: { id: 'uuid-kjeller', navn: 'Kjeller' }, funnet: 'Lyrion funnet av Skjold-finner' });
    expect(byId['dlna:kjokken-1']).toMatchObject({ kind: 'dlna', name: 'Kjøkken', funnet: 'funnet av Skjold-finner' });
    // 192.168.1.22 er samme server som hoved-Lyrion (samme UUID): ingen spillere derfra.
    expect(lan.kall.some((k) => k.url === 'http://192.168.1.22:9000' && k.cmd?.[0] === 'players')).toBe(false);

    // Styring av spilleren i kjelleren går til Lyrion-serveren i kjelleren.
    lan.kall.length = 0;
    expect((await app.inject({ method: 'POST', url: '/api/outputs/lms:bb:bb:bb:00:00:02/control', headers, payload: { action: 'pause' } })).statusCode).toBe(200);
    expect(lan.kall.find((k) => k.cmd?.[0] === 'pause')?.url).toBe('http://192.168.1.21:9000');
    lan.kall.length = 0;
    await app.inject({ method: 'POST', url: '/api/outputs/lms:aa:aa:aa:00:00:01/control', headers, payload: { action: 'pause' } });
    expect(lan.kall.find((k) => k.cmd?.[0] === 'pause')?.url).toBe('http://192.168.1.20:9000');
  });
});
