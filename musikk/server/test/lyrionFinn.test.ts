import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { buildApp } from '../src/app.js';
import { Db } from '../src/db.js';
import { bekreftLyrion, finnLyrion, lesLyrionSvar, standardGateway, udpFinnLyrion, type UdpSocket } from '../src/lyrionFinn.js';
import { Lyrion, listOutputs, skjoldFraSpillere, spillerIp } from '../src/outputs.js';

// Automatisk oppdagelse av Lyrion og Skjold-enhetene, med falsk fetch og falsk UDP (ingen ekte nett).

const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { 'content-type': 'application/json' } });

/** Lyrion-svar på UDP 3483: «E», så TLV (tagg, lengde, verdi). */
const tlv = (felt: [string, string][]) => Buffer.concat([Buffer.from('E'), ...felt.map(([t, v]) => Buffer.concat([Buffer.from(t, 'latin1'), Buffer.from([Buffer.byteLength(v)]), Buffer.from(v)]))]);

class FalskUdp extends EventEmitter implements UdpSocket {
  sendt: { msg: string; port: number; address: string }[] = [];
  broadcast = false;
  lukket = false;
  constructor(private svar: { msg: Buffer; address: string }[]) { super(); }
  bind(cb?: () => void) { setImmediate(() => cb?.()); return this; }
  setBroadcast(flag: boolean) { this.broadcast = flag; }
  send(msg: Buffer, port: number, address: string, cb?: (err: Error | null) => void) {
    this.sendt.push({ msg: msg.toString('latin1'), port, address });
    cb?.(null);
    for (const s of this.svar) setImmediate(() => this.emit('message', s.msg, { address: s.address, port: 3483 }));
  }
  close() { this.lukket = true; }
}

/** Falsk nett: Lyrion svarer på `lyrionVerter`, Skjold-enheter på `skjold`. Alt annet: feil (som en lukket port). */
function falskFetch(lyrionVerter: string[], skjold: Record<string, Record<string, unknown>> = {}, spillere: unknown[] = []) {
  const kall: string[] = [];
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    kall.push(url);
    const u = new URL(url);
    if (u.pathname === '/jsonrpc.js' && lyrionVerter.includes(u.host)) {
      const [, cmd] = JSON.parse(String(init?.body)).params as [string, string[]];
      if (cmd[0] === 'serverstatus') return json({ result: { version: '9.0.2', 'player count': spillere.length } });
      if (cmd[0] === 'players') return json({ result: { players_loop: spillere } });
      return json({ result: {} });
    }
    if (u.pathname === '/api/status' && skjold[u.host]) return json(skjold[u.host]);
    if (u.pathname === '/api/rom' && skjold[u.host]) return json({ rom: [] });
    throw new TypeError('fetch failed');
  }) as typeof fetch;
  return { f, kall };
}

describe('Lyrions UDP-oppdagelse', () => {
  // Både sokkelen og fristen må følge samme klokke, også når maskinen er opptatt.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setImmediate', 'clearImmediate'] });
  });
  afterEach(() => { vi.useRealTimers(); });

  it('leser TLV-svaret (NAME og JSON-port)', () => {
    expect(lesLyrionSvar(tlv([['NAME', 'Lyrion i stua'], ['JSON', '9002']]))).toEqual({ name: 'Lyrion i stua', port: 9002 });
    expect(lesLyrionSvar(tlv([['NAME', 'Uten port']]))).toEqual({ name: 'Uten port', port: 9000 });
    expect(lesLyrionSvar(Buffer.from('eIPAD\0'))).toBeNull();
  });

  it('kringkaster på 3483 og samler svarene', async () => {
    const sock = new FalskUdp([{ msg: tlv([['NAME', 'Lyrion'], ['JSON', '9000']]), address: '192.168.1.20' }, { msg: Buffer.from('tull'), address: '192.168.1.21' }]);
    const søk = udpFinnLyrion(50, () => sock);
    await vi.advanceTimersByTimeAsync(49);
    expect(sock.lukket).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(sock.lukket).toBe(true);
    const svar = await søk;
    expect(svar).toEqual([{ host: '192.168.1.20', port: 9000, name: 'Lyrion' }]);
    expect(sock.sendt).toEqual([{ msg: 'eIPAD\0NAME\0JSON\0', port: 3483, address: '255.255.255.255' }]);
    expect(sock.broadcast).toBe(true);
  });

  it('gjentar UDP-søket og samler duplikater fra samme Lyrion', async () => {
    const sock = new FalskUdp([{ msg: tlv([['JSON', '9099']]), address: '192.168.1.20' }]);
    const søk = udpFinnLyrion(1000, () => sock);
    await vi.advanceTimersByTimeAsync(499);
    expect(sock.sendt).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(sock.sendt).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(500);
    const svar = await søk;
    expect(sock.sendt).toHaveLength(2);
    expect(svar).toMatchObject([{ host: '192.168.1.20', port: 9099 }]);
  });

  it('gir tom liste når kringkasting ikke går (f.eks. Docker med bridge)', async () => {
    const sock = new FalskUdp([]);
    sock.send = () => { throw new Error('EACCES'); };
    const søk = udpFinnLyrion(50, () => sock);
    await vi.advanceTimersByTimeAsync(1);
    expect(sock.lukket).toBe(true);
    expect(await søk).toEqual([]);
  });

  it('sender ikke når sokkelen først er klar etter fristen', async () => {
    const sock = new FalskUdp([]);
    sock.bind = (cb) => { setTimeout(() => cb?.(), 51); return sock; };
    const søk = udpFinnLyrion(50, () => sock);
    await vi.advanceTimersByTimeAsync(50);
    expect(sock.lukket).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(sock.sendt).toEqual([]);
    expect(await søk).toEqual([]);
  });
});

describe('finn Lyrion selv', () => {
  it('leser standard-gatewayen fra /proc/net/route', () => {
    const route = 'Iface\tDestination\tGateway \tFlags\tRefCnt\tUse\tMetric\tMask\n'
      + 'eth0\t0001A8C0\t00000000\t0001\t0\t0\t0\t00FFFFFF\n'
      + 'eth0\t00000000\t0101A8C0\t0003\t0\t0\t0\t00000000\n';
    expect(standardGateway(route)).toBe('192.168.1.1');
    expect(standardGateway('Iface\tDestination\tGateway\n')).toBeNull();
  });

  it('bekrefter med serverstatus', async () => {
    const { f } = falskFetch(['lyrion:9000']);
    expect(await bekreftLyrion('http://lyrion:9000', f)).toEqual({ version: '9.0.2' });
    expect(await bekreftLyrion('http://lms:9000', f)).toBeNull();
  });

  it('prøver navn, host.docker.internal, gateway, 127.0.0.1 og UDP samtidig, og velger i den rekkefølgen', async () => {
    const { f, kall } = falskFetch(['192.168.1.1:9000', '192.168.1.20:9000']);
    const funnet = await finnLyrion({ fetch: f, gateway: () => '192.168.1.1', udp: async () => [{ host: '192.168.1.20', port: 9000, name: 'Lyrion' }] });
    expect(funnet).toMatchObject({ url: 'http://192.168.1.1:9000', via: 'gateway', version: '9.0.2' });
    expect(kall).toEqual(expect.arrayContaining([
      'http://lyrion:9000/jsonrpc.js', 'http://skjold-lyrion:9000/jsonrpc.js', 'http://lms:9000/jsonrpc.js',
      'http://host.docker.internal:9000/jsonrpc.js', 'http://192.168.1.1:9000/jsonrpc.js', 'http://127.0.0.1:9000/jsonrpc.js',
      'http://192.168.1.20:9000/jsonrpc.js',
    ]));
  });

  it('containernavnet i stacken vinner, og UDP brukes når ingenting annet svarer', async () => {
    expect(await finnLyrion({ fetch: falskFetch(['lyrion:9000', '127.0.0.1:9000']).f, gateway: () => null, udp: async () => [] }))
      .toMatchObject({ url: 'http://lyrion:9000', via: 'navn' });
    expect(await finnLyrion({ fetch: falskFetch(['192.168.1.20:9002']).f, gateway: () => null, udp: async () => [{ host: '192.168.1.20', port: 9002, name: 'Lyrion' }] }))
      .toMatchObject({ url: 'http://192.168.1.20:9002', via: 'udp', name: 'Lyrion' });
    expect(await finnLyrion({ fetch: falskFetch([]).f, gateway: () => null, udp: async () => [] })).toBeNull();
  });
});

describe('Skjold-enhetene blant Lyrion-spillerne', () => {
  const spillere = [
    { playerid: 'aa:bb:cc:00:00:01', name: 'squeezelite', ip: '192.168.1.20:41234', connected: 1 },
    { playerid: '00:04:20:12:34:56', name: 'Kjøkken', modelname: 'Squeezebox Radio', ip: '192.168.1.21:3483', connected: 1 },
    { playerid: 'aa:bb:cc:00:00:03', name: 'squeezelite', ip: '192.168.1.22:50000', connected: 1 },
  ];

  it('leser IP-en til spilleren', () => {
    expect(spillerIp({ ip: '192.168.1.20:41234' })).toBe('192.168.1.20');
    expect(spillerIp({ ip: undefined })).toBeNull();
    expect(spillerIp({ ip: 'tull' })).toBeNull();
  });

  it('spør :8765/api/status på hver spiller og merker de som svarer som Skjold, med navn og rom', async () => {
    const { f, kall } = falskFetch(['lyrion:9000'], {
      '192.168.1.20:8765': { name: 'Stue', product: 's1', lyrion_player: 'AA:BB:CC:00:00:01' },
      '192.168.1.22:8765': { name: 'Kontor', product: 'node' }, // sier ikke hvilken spiller: kjennes igjen på IP
    }, spillere);
    const skjold = await skjoldFraSpillere(spillere, f, 100);
    expect(skjold.map((s) => s.name).sort()).toEqual(['Kontor', 'Stue']);
    expect(kall.filter((u) => u.endsWith(':8765/api/status')).length).toBe(3); // bare spillerne, ingen skanning

    const outs = await listOutputs(new Lyrion('lyrion', f), skjold, spillere);
    expect(outs).toEqual([
      expect.objectContaining({ id: 'lms:aa:bb:cc:00:00:01', name: 'Stue', kind: 'skjold', product: 's1', room: 'Stue', auto: true }),
      expect.objectContaining({ name: 'Kjøkken', kind: 'squeezebox' }),
      expect.objectContaining({ id: 'lms:aa:bb:cc:00:00:03', name: 'Kontor', kind: 'skjold', product: 'node', room: 'Kontor', auto: true }),
    ]);
  });

  it('hopper over enheter som allerede er kjent fra skjoldHosts', async () => {
    const { f, kall } = falskFetch([], { '192.168.1.20:8765': { name: 'Stue', product: 's1' } }, spillere);
    expect(await skjoldFraSpillere(spillere, f, 100, ['http://192.168.1.20:8765'])).toEqual([]);
    expect(kall).not.toContain('http://192.168.1.20:8765/api/status');
  });
});

describe('/api/outputs uten lmsUrl', () => {
  async function server(lyrionVerter: string[], skjold: Record<string, Record<string, unknown>> = {}, spillere: unknown[] = []) {
    const nett = falskFetch(lyrionVerter, skjold, spillere);
    let udpKall = 0;
    const built = await buildApp({
      config: { port: 0, host: '127.0.0.1', dataDir: ':memory:', password: 'klang', ytmusicSearch: false },
      db: new Db(':memory:'),
      outputsFetch: nett.f,
      // Lydadressen sjekkes separat fra outputsFetch. Bruk bare det simulerte nettet.
      lyd: { lan: [], docker: null, svarer: async (url) => url === 'http://192.168.1.1:4747' },
      lyrionFinn: { gateway: () => '192.168.1.1', udp: async () => { udpKall++; return []; } },
    });
    await built.app.ready();
    const token = (await built.app.inject({ method: 'POST', url: '/api/auth/login', payload: { password: 'klang' } })).json().token;
    return { ...built, nett, udpKall: () => udpKall, headers: { authorization: `Bearer ${token}` } };
  }

  it('finner Lyrion på gatewayen og Skjold-enhetene blant spillerne, og husker det', async ({ onTestFinished }) => {
    const ekteNett = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Uventet nettverkskall'));
    onTestFinished(() => { ekteNett.mockRestore(); });
    const s = await server(['192.168.1.1:9000'], { '192.168.1.20:8765': { name: 'Stue', product: 's1', lyrion_player: 'aa:bb:cc:00:00:01' } }, [
      { playerid: 'aa:bb:cc:00:00:01', name: 'squeezelite', ip: '192.168.1.20:41234', connected: 1 },
    ]);
    onTestFinished(() => s.app.close());
    const r = (await s.app.inject({ url: '/api/outputs', headers: s.headers })).json();
    expect(r).toMatchObject({ configured: true, lyrion: { url: 'http://192.168.1.1:9000', auto: true, via: 'gateway' } });
    expect(r.outputs).toEqual([expect.objectContaining({ name: 'Stue', kind: 'skjold', product: 's1', room: 'Stue' })]);
    expect(r.error).toBeUndefined();

    const inn = (await s.app.inject({ url: '/api/outputs/settings', headers: s.headers })).json();
    expect(inn).toMatchObject({ lmsUrl: null, lmsAuto: { url: 'http://192.168.1.1:9000', via: 'gateway' } });
    expect(s.udpKall()).toBe(1); // hurtiglagret: lette ikke på nytt

    // Avspilling bruker den som er funnet.
    const play = await s.app.inject({ method: 'POST', url: '/api/outputs/lms:aa:bb:cc:00:00:01/control', headers: s.headers, payload: { action: 'volume', value: 30 } });
    expect(play.statusCode).toBe(200);

    // lmsUrl overstyrer: da vises ikke «Funnet automatisk».
    await s.app.inject({ method: 'PUT', url: '/api/outputs/settings', headers: s.headers, payload: { lmsUrl: 'http://192.168.1.1:9000' } });
    const inn2 = (await s.app.inject({ url: '/api/outputs/settings', headers: s.headers })).json();
    expect(inn2).toMatchObject({ lmsUrl: 'http://192.168.1.1:9000', lmsAuto: null });
    expect((await s.app.inject({ url: '/api/outputs', headers: s.headers })).json().lyrion).toBeUndefined();
    expect(ekteNett).not.toHaveBeenCalled();
  });

  it('gir appen signerte lydadresser (lydtoken) for enheter den fant på nettet den er på', async () => {
    const s = await server([]);
    const r = await s.app.inject({ method: 'POST', url: '/api/outputs/lydadresser', headers: s.headers, payload: { tracks: [
      { id: 'navidrome:s-1', title: 'Min Hemmelighet', artist: 'Åse' },
      { id: 'radio:nrk', title: 'NRK P1', url: 'https://radio.eksempel.no/p1.mp3' },
    ] } });
    expect(r.statusCode).toBe(200);
    const [sang, radio] = r.json().items;
    expect(sang.title).toBe('Min Hemmelighet – Åse');
    expect(sang.path).toMatch(/^\/api\/stream\/navidrome%3As-1\?t=/);
    expect(sang.url.endsWith(sang.path)).toBe(true);
    expect(radio).toEqual({ url: 'https://radio.eksempel.no/p1.mp3', path: null, title: 'NRK P1' });
    // Lydtokenet gir lyd, ikke resten av kontoen.
    const t = decodeURIComponent(sang.path.split('?t=')[1]);
    expect((await s.app.inject({ url: `/api/me?t=${encodeURIComponent(t)}` })).statusCode).toBe(401);
    expect((await s.app.inject({ method: 'POST', url: '/api/outputs/lydadresser', payload: { tracks: [{ id: 'x', title: 'y' }] } })).statusCode).toBe(401);
    expect((await s.app.inject({ method: 'POST', url: '/api/outputs/lydadresser', headers: s.headers, payload: {} })).statusCode).toBe(400);
    await s.app.close();
  });

  it('gir DLNA-adresser med format for spillere appen fant selv', async () => {
    const s = await server([]);
    const r = await s.app.inject({ method: 'POST', url: '/api/outputs/lydadresser', headers: s.headers, payload: { dlna: { sink: ['audio/mpeg', 'audio/wav'] }, tracks: [
      { id: 'youtube:abcdefghijk', title: 'Fra YouTube', artist: 'Åse' },
      { id: 'ukjent:s-1', title: 'Min Hemmelighet', artist: 'Åse' },
      { id: 'radio:nrk', title: 'NRK P1', url: 'https://radio.eksempel.no/p1.mp3' },
    ] } });
    expect(r.statusCode).toBe(200);
    const [yt, ukjent, radio] = r.json().items;
    expect(yt).toMatchObject({ title: 'Fra YouTube', artist: 'Åse', mime: 'audio/wav' });
    expect(yt.path).toMatch(/^\/api\/yt\/lms\/abcdefghijk\.wav\?t=/);
    expect(yt.url.endsWith(yt.path)).toBe(true);
    // Kilden svarer ikke: samme adresse som Lyrion får, uten type.
    expect(ukjent).toMatchObject({ title: 'Min Hemmelighet', mime: '' });
    expect(ukjent.path).toMatch(/^\/api\/stream\/ukjent%3As-1\?t=/);
    expect(radio).toMatchObject({ url: 'https://radio.eksempel.no/p1.mp3', path: null, live: true });
    await s.app.close();
  });

  it('ingen Lyrion: feiltekst med råd om network_mode: host eller å skrive inn adressen', async () => {
    const s = await server([]);
    const r = (await s.app.inject({ url: '/api/outputs', headers: s.headers })).json();
    expect(r).toMatchObject({ configured: false, outputs: [] });
    expect(r.error).toMatch(/network_mode: host/);
    expect(r.error).toMatch(/192\.168\.1\.20:9000/);
    expect((await s.app.inject({ url: '/api/outputs/settings', headers: s.headers })).json()).toMatchObject({ lmsAuto: null, lmsFeil: expect.stringMatching(/UDP/) });
    await s.app.close();
  });
});
