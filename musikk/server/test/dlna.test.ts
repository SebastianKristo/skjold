import { afterEach, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { Readable } from 'node:stream';
import Fastify, { type FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { Db } from '../src/db.js';
import { didl, dlnaTid, DlnaUtganger, lesBeskrivelse, lesSink, lesTid, velgFormat } from '../src/dlna.js';
import { lesSsdp, mSearch, ssdpSok, type SsdpSocket } from '../src/ssdp.js';
import { PCM_RATE, RAMME, type PcmMotor } from '../src/lyrionSpoling.js';

// «I Musikk, legg til casting til DLNA-spillere.» En falsk DLNA-spiller (HTTP med beskrivelse og SOAP) viser at
// serveren finner den, sender sangen med DIDL-Lite og riktig format, spoler, og går videre til neste sang.

const vent = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function til(f: () => boolean, ms = 3000) {
  const slutt = Date.now() + ms;
  while (!f()) {
    if (Date.now() > slutt) throw new Error('tiden gikk');
    await vent(20);
  }
}

const beskrivelse = (navn = 'Stue-høyttaler') => `<?xml version="1.0"?>
<root xmlns="urn:schemas-upnp-org:device-1-0">
  <specVersion><major>1</major><minor>0</minor></specVersion>
  <device>
    <deviceType>urn:schemas-upnp-org:device:Basic:1</deviceType>
    <friendlyName>Hovedenhet</friendlyName>
    <UDN>uuid:hoved-1</UDN>
    <deviceList>
      <device>
        <deviceType>urn:schemas-upnp-org:device:MediaRenderer:1</deviceType>
        <friendlyName>${navn}</friendlyName>
        <manufacturer>Eksempel AS</manufacturer>
        <modelName>Lydplanke 2</modelName>
        <UDN>uuid:5f1c-renderer-01</UDN>
        <iconList><icon><mimetype>image/png</mimetype><width>48</width><height>48</height><url>/ikon48.png</url></icon><icon><mimetype>image/png</mimetype><width>120</width><height>120</height><url>/ikon120.png</url></icon></iconList>
        <serviceList>
          <service><serviceType>urn:schemas-upnp-org:service:AVTransport:1</serviceType><serviceId>urn:upnp-org:serviceId:AVTransport</serviceId><SCPDURL>/avt.xml</SCPDURL><controlURL>/AVTransport/control</controlURL><eventSubURL>/AVTransport/event</eventSubURL></service>
          <service><serviceType>urn:schemas-upnp-org:service:RenderingControl:1</serviceType><serviceId>urn:upnp-org:serviceId:RenderingControl</serviceId><SCPDURL>/rc.xml</SCPDURL><controlURL>/RenderingControl/control</controlURL><eventSubURL>/RenderingControl/event</eventSubURL></service>
          <service><serviceType>urn:schemas-upnp-org:service:ConnectionManager:1</serviceType><serviceId>urn:upnp-org:serviceId:ConnectionManager</serviceId><SCPDURL>/cm.xml</SCPDURL><controlURL>/ConnectionManager/control</controlURL><eventSubURL>/ConnectionManager/event</eventSubURL></service>
        </serviceList>
      </device>
    </deviceList>
  </device>
</root>`;

interface Kall { handling: string; args: Record<string, string> }

/** Falsk DLNA-spiller: svarer på beskrivelsen og SOAP-kallene, og husker alt den får. */
async function falskSpiller(valg: { gapless?: boolean; sink?: string } = {}) {
  const kall: Kall[] = [];
  const s = { tilstand: 'NO_MEDIA_PRESENT', uri: '', meta: '', neste: '', nesteMeta: '', pos: 0, volum: 12, mute: '0' };
  const ut = (h: string, felt: Record<string, string | number>, type: string) => `<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><u:${h}Response xmlns:u="${type}">${Object.entries(felt).map(([k, v]) => `<${k}>${String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</${k}>`).join('')}</u:${h}Response></s:Body></s:Envelope>`;
  const feil = (kode: number, tekst: string) => `<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><s:Fault><faultcode>s:Client</faultcode><faultstring>UPnPError</faultstring><detail><UPnPError xmlns="urn:schemas-upnp-org:control-1-0"><errorCode>${kode}</errorCode><errorDescription>${tekst}</errorDescription></UPnPError></detail></s:Fault></s:Body></s:Envelope>`;
  const server: Server = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      if (req.method === 'GET' && req.url === '/description.xml') { res.setHeader('content-type', 'text/xml'); return res.end(beskrivelse()); }
      if (req.method !== 'POST') { res.statusCode = 404; return res.end(); }
      const sa = String(req.headers.soapaction ?? '').replace(/"/g, '');
      const [type, handling] = sa.split('#') as [string, string];
      const args: Record<string, string> = {};
      const indre = /<u:\w+[^>]*>([\s\S]*)<\/u:\w+>/.exec(body)?.[1] ?? '';
      for (const m of indre.matchAll(/<(\w+)>([\s\S]*?)<\/\1>/g)) args[m[1]!] = m[2]!.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
      kall.push({ handling, args });
      const svar = (felt: Record<string, string | number> = {}) => { res.setHeader('content-type', 'text/xml; charset="utf-8"'); res.end(ut(handling, felt, type)); };
      switch (handling) {
        case 'GetProtocolInfo': return svar({ Source: '', Sink: valg.sink ?? 'http-get:*:audio/mpeg:*,http-get:*:audio/x-flac:*,http-get:*:audio/wav:*,http-get:*:audio/L16;rate=44100;channels=2:*' });
        case 'SetAVTransportURI': s.uri = args.CurrentURI!; s.meta = args.CurrentURIMetaData!; s.tilstand = 'STOPPED'; s.pos = 0; s.neste = ''; return svar();
        case 'SetNextAVTransportURI':
          if (!valg.gapless) { res.statusCode = 500; res.setHeader('content-type', 'text/xml'); return res.end(feil(401, 'Invalid Action')); }
          s.neste = args.NextURI!; s.nesteMeta = args.NextURIMetaData!; return svar();
        case 'Play': s.tilstand = 'PLAYING'; return svar();
        case 'Pause': s.tilstand = 'PAUSED_PLAYBACK'; return svar();
        case 'Stop': s.tilstand = 'STOPPED'; return svar();
        case 'Seek': s.pos = lesTid(args.Target); return svar();
        case 'GetTransportInfo': return svar({ CurrentTransportState: s.tilstand, CurrentTransportStatus: 'OK', CurrentSpeed: '1' });
        case 'GetPositionInfo': return svar({ Track: 1, TrackDuration: '0:02:00', TrackMetaData: s.meta, TrackURI: s.uri, RelTime: dlnaTid(s.pos), AbsTime: dlnaTid(s.pos), RelCount: 0, AbsCount: 0 });
        case 'SetVolume': s.volum = Number(args.DesiredVolume); return svar();
        case 'GetVolume': return svar({ CurrentVolume: s.volum });
        case 'SetMute': s.mute = args.DesiredMute!; return svar();
        default: res.statusCode = 500; res.setHeader('content-type', 'text/xml'); return res.end(feil(401, 'Invalid Action'));
      }
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const port = (server.address() as { port: number }).port;
  return {
    server, kall, s, url: `http://127.0.0.1:${port}/description.xml`,
    /** Spilleren går selv over til sangen som lå klar (som en ekte spiller med SetNextAVTransportURI). */
    gaVidere() { s.uri = s.neste; s.meta = s.nesteMeta; s.neste = ''; s.pos = 0; s.tilstand = 'PLAYING'; },
    siste: (h: string) => [...kall].reverse().find((k) => k.handling === h),
    alle: (h: string) => kall.filter((k) => k.handling === h),
  };
}

const åpne: (FastifyInstance | Server)[] = [];
afterEach(async () => {
  for (const a of åpne.splice(0)) {
    if ('inject' in a) await a.close();
    else await new Promise((r) => (a as Server).close(r));
  }
});

describe('SSDP', () => {
  it('leser svar og NOTIFY fra spillere, og hopper over alt annet', () => {
    const svar = 'HTTP/1.1 200 OK\r\nCACHE-CONTROL: max-age=1800\r\nLOCATION: http://192.168.1.40:49152/description.xml\r\nST: urn:schemas-upnp-org:device:MediaRenderer:1\r\nUSN: uuid:abc::urn:schemas-upnp-org:device:MediaRenderer:1\r\nSERVER: Linux UPnP/1.0 Test/1\r\n\r\n';
    expect(lesSsdp(svar)).toMatchObject({ location: 'http://192.168.1.40:49152/description.xml', usn: 'uuid:abc::urn:schemas-upnp-org:device:MediaRenderer:1' });
    const notify = 'NOTIFY * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nNT: urn:schemas-upnp-org:service:AVTransport:1\r\nNTS: ssdp:alive\r\nLOCATION: http://192.168.1.41:1400/xml/device_description.xml\r\n\r\n';
    expect(lesSsdp(notify)?.location).toBe('http://192.168.1.41:1400/xml/device_description.xml');
    expect(lesSsdp(notify.replace('ssdp:alive', 'ssdp:byebye'))?.borte).toBe(true);
    // En ruter (InternetGatewayDevice) og en mediaserver er ikke spillere.
    expect(lesSsdp(svar.replace('device:MediaRenderer:1', 'device:InternetGatewayDevice:1').replace('device:MediaRenderer:1', 'x'))).toBeNull();
    expect(lesSsdp(svar.replace(/ST: .*\r\n/, 'ST: urn:schemas-upnp-org:device:MediaServer:1\r\n'))).toBeNull();
    expect(lesSsdp('M-SEARCH * HTTP/1.1\r\n\r\n')).toBeNull();
    expect(mSearch().toString()).toContain('ST: urn:schemas-upnp-org:device:MediaRenderer:1');
  });

  it('søker med M-SEARCH mot 239.255.255.250:1900 og samler svarene', async () => {
    const sendt: { port: number; adr: string; msg: string }[] = [];
    let melding: ((m: Buffer, r: { address: string; port: number }) => void) | undefined;
    const sock: SsdpSocket = {
      on: (ev: string, cb: any) => { if (ev === 'message') melding = cb; return sock; },
      bind: (_o, cb) => { cb?.(); return sock; },
      send: (msg, port, adr) => {
        sendt.push({ port, adr, msg: msg.toString() });
        if (sendt.length === 1) melding?.(Buffer.from('HTTP/1.1 200 OK\r\nLOCATION: http://192.168.1.40:49152/description.xml\r\nST: urn:schemas-upnp-org:device:MediaRenderer:1\r\nUSN: uuid:abc\r\n\r\n'), { address: '192.168.1.40', port: 1900 });
      },
      close: () => undefined,
    };
    const r = await ssdpSok({ ms: 150, lagSocket: () => sock });
    expect(r.map((x) => x.location)).toEqual(['http://192.168.1.40:49152/description.xml']);
    for (const type of ['device:MediaRenderer:1', 'service:AVTransport:1', 'device:MediaRenderer:2', 'service:AVTransport:2']) {
      expect(sendt.some(s => s.msg.includes('ST: urn:schemas-upnp-org:' + type + '\r\n'))).toBe(true);
    }
    expect(sendt[0]).toMatchObject({ port: 1900, adr: '239.255.255.250' });
    expect(sendt[0]!.msg).toMatch(/^M-SEARCH \* HTTP\/1\.1\r\nHOST: 239\.255\.255\.250:1900\r\nMAN: "ssdp:discover"/);
  });
});

describe('beskrivelsen og formatet', () => {
  it('finner spilleren inne i en annen enhet, med navn, tjenester og ikon', () => {
    const r = lesBeskrivelse(beskrivelse(), 'http://192.168.1.40:49152/description.xml')!;
    expect(r).toMatchObject({
      udn: '5f1c-renderer-01', navn: 'Stue-høyttaler', produsent: 'Eksempel AS', modell: 'Lydplanke 2',
      avt: { type: 'urn:schemas-upnp-org:service:AVTransport:1', control: 'http://192.168.1.40:49152/AVTransport/control' },
      rc: { control: 'http://192.168.1.40:49152/RenderingControl/control' },
      cm: { control: 'http://192.168.1.40:49152/ConnectionManager/control' },
      ikon: 'http://192.168.1.40:49152/ikon120.png',
    });
    expect(lesBeskrivelse(beskrivelse().replace(/AVTransport/g, 'ContentDirectory'), 'http://x/')).toBeNull();
    expect(lesBeskrivelse('ikke xml', 'http://x/')).toBeNull();
  });

  it('velger originalen når spilleren tar den, ellers WAV med kjent lengde, ellers MP3', () => {
    const sink = lesSink('http-get:*:audio/mpeg:*,http-get:*:audio/x-flac:DLNA.ORG_PN=FLAC,http-get:*:audio/wav:*,rtsp-rtp-udp:*:audio/L16:*');
    expect(sink).toEqual(['audio/mpeg', 'audio/x-flac', 'audio/wav']);
    expect(velgFormat('audio/flac', true, sink)).toEqual({ maate: 'orig', mime: 'audio/x-flac' });
    expect(velgFormat('audio/mpeg', true, sink)).toEqual({ maate: 'orig', mime: 'audio/mpeg' });
    // Ogg/Opus (YouTube via Yubal) og ukjent lengde: WAV, så spoling virker.
    expect(velgFormat('audio/ogg', true, sink)).toEqual({ maate: 'wav', mime: 'audio/wav' });
    expect(velgFormat('audio/flac', false, sink)).toEqual({ maate: 'wav', mime: 'audio/wav' });
    // Tar spilleren ikke FLAC eller WAV: MP3.
    expect(velgFormat('audio/flac', true, ['audio/mpeg'])).toEqual({ maate: 'mp3', mime: 'audio/mpeg' });
    // Spilleren svarte ikke på GetProtocolInfo: originalen når den er et vanlig format.
    expect(velgFormat('audio/flac', true, [])).toEqual({ maate: 'orig', mime: 'audio/flac' });
    expect(velgFormat('audio/webm', true, [])).toEqual({ maate: 'wav', mime: 'audio/wav' });
  });

  it('DIDL-Lite har tittel, artist, album, omslag og protocolInfo, med tegn gjort ufarlige', () => {
    const d = didl({ url: 'http://192.168.1.20:4747/api/stream/a?t=x&dlna=wav', mime: 'audio/wav', title: 'Rock & <Rull>', artist: 'Band', album: 'Plate', cover: 'http://192.168.1.20:4747/api/cover/c?t=x', durationSec: 185 });
    expect(d).toContain('<dc:title>Rock &amp; &lt;Rull&gt;</dc:title>');
    expect(d).toContain('<upnp:artist>Band</upnp:artist>');
    expect(d).toContain('<upnp:album>Plate</upnp:album>');
    expect(d).toContain('<upnp:albumArtURI dlna:profileID="JPEG_TN">http://192.168.1.20:4747/api/cover/c?t=x</upnp:albumArtURI>');
    expect(d).toContain('protocolInfo="http-get:*:audio/wav:DLNA.ORG_OP=01;DLNA.ORG_FLAGS=01700000000000000000000000000000"');
    expect(d).toContain('duration="0:03:05.000"');
    expect(d).toContain('?t=x&amp;dlna=wav</res>');
    expect(dlnaTid(3725)).toBe('1:02:05');
    expect(lesTid('0:03:05.500')).toBe(185.5);
    expect(lesTid('NOT_IMPLEMENTED')).toBe(0);
  });
});

describe('DlnaUtganger', () => {
  it('samme spiller via to veier står én gang, med hvor den ble funnet', async () => {
    const sp = await falskSpiller();
    åpne.push(sp.server);
    const d = new DlnaUtganger({ manuelle: () => [sp.url], kilder: async () => [{ location: sp.url, kilde: 'finner' }], intervallMs: 0 });
    const ut = await d.utganger();
    expect(ut).toEqual([{ id: 'dlna:5f1c-renderer-01', name: 'Stue-høyttaler', kind: 'dlna', model: 'Eksempel AS Lydplanke 2', connected: true, playing: false, funnet: 'lagt til for hånd' }]);
    expect(d.liste()[0]!.kilder).toEqual(['lagt til for hånd', 'funnet av Skjold-finner']);
  });
});

// ---------- hele veien: Musikk-serveren, en kilde med Ogg og FLAC, og den falske spilleren ----------

const SANG = Buffer.alloc(300_000, 7);
async function kilde() {
  const app = Fastify();
  app.get('/rest/stream', async (req, reply) => {
    const q = req.query as Record<string, string>;
    reply.header('content-type', q.id.includes('ogg') ? 'audio/ogg' : 'audio/flac').header('accept-ranges', 'bytes');
    const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '');
    if (m) {
      const a = Number(m[1]);
      const z = m[2] ? Number(m[2]) : SANG.length - 1;
      reply.status(206).header('content-range', `bytes ${a}-${z}/${SANG.length}`);
      return reply.send(SANG.subarray(a, z + 1));
    }
    return reply.send(SANG);
  });
  const url = await app.listen({ port: 0, host: '127.0.0.1' });
  return { app, url };
}

const motor: PcmMotor = {
  varighet: async () => 120,
  pcm: () => ({ strøm: Readable.from([Buffer.alloc(PCM_RATE * RAMME)]), stopp: () => undefined }),
};

async function oppsett(valg: { gapless?: boolean } = {}) {
  const nd = await kilde();
  åpne.push(nd.app);
  const sp = await falskSpiller(valg);
  åpne.push(sp.server);
  const db = new Db(':memory:');
  db.upsertSource({ id: 'navidrome', kind: 'navidrome', name: 'Navidrome', url: nd.url, enabled: true, priority: 30, username: 'lytter', password: 'x' });
  const { app } = await buildApp({
    config: { port: 4747, host: '127.0.0.1', dataDir: ':memory:', password: 'klang', ytmusicSearch: false, publicUrl: 'https://musikk.eksempel.no' },
    db,
    lyrionFinn: false,
    lyrionPcm: motor,
    dlna: { pollMs: 40 },
    lyd: { svarer: async () => true, vaktMs: 50, testMs: 1500 },
    cloud: { localUrls: [], schedule: () => () => undefined },
  });
  åpne.push(app);
  await app.ready();
  const token = (await app.inject({ method: 'POST', url: '/api/auth/login', payload: { password: 'klang' } })).json().token as string;
  const headers = { authorization: `Bearer ${token}` };
  await app.inject({ method: 'PUT', url: '/api/outputs/settings', headers, payload: { streamBaseEnhet: 'http://192.168.1.20:4747' } });
  const lagt = await app.inject({ method: 'POST', url: '/api/outputs/dlna', headers, payload: { url: sp.url } });
  expect(lagt.statusCode).toBe(200);
  const id = lagt.json().id as string;
  const ctl = (action: string, value?: number) => app.inject({ method: 'POST', url: `/api/outputs/${encodeURIComponent(id)}/control`, headers, payload: { action, value } });
  const status = async () => (await app.inject({ url: `/api/outputs/${encodeURIComponent(id)}/status`, headers })).json();
  const spill = (index = 0, positionSec = 0) => app.inject({
    method: 'POST', url: `/api/outputs/${encodeURIComponent(id)}/play`, headers,
    payload: { tracks: [{ id: 'navidrome:s-ogg', title: 'Første & beste', artist: 'Band', album: 'Plate', coverId: 'navidrome:al-1', durationSec: 120 }, { id: 'navidrome:s-flac', title: 'Andre', artist: 'Band' }], index, positionSec },
  });
  return { app, sp, id, headers, ctl, status, spill, token };
}

describe('DLNA hele veien', () => {
  it('vises i utgangene, og spiller køen med DIDL og formatet spilleren tar', async () => {
    const s = await oppsett({ gapless: true });
    const ut = (await s.app.inject({ url: '/api/outputs', headers: s.headers })).json();
    expect(ut.outputs).toContainEqual(expect.objectContaining({ id: 'dlna:5f1c-renderer-01', kind: 'dlna', name: 'Stue-høyttaler', funnet: 'lagt til for hånd' }));

    const r = await s.spill();
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ ok: true, base: 0 });
    // Ogg: WAV med kjent lengde fra hjemmenett-adressen (ikke den offentlige), med lydtoken.
    const set = s.sp.siste('SetAVTransportURI')!.args;
    expect(set.CurrentURI).toMatch(/^http:\/\/192\.168\.1\.20:4747\/api\/stream\/navidrome%3As-ogg\?t=[\w.%-]+&dlna=wav&ct=audio%2Fwav$/);
    expect(set.CurrentURIMetaData).toContain('<dc:title>Første &amp; beste</dc:title>');
    expect(set.CurrentURIMetaData).toContain('<upnp:album>Plate</upnp:album>');
    expect(set.CurrentURIMetaData).toContain('/api/cover/navidrome%3Aal-1?size=600&amp;t=');
    expect(set.CurrentURIMetaData).toContain('protocolInfo="http-get:*:audio/wav:DLNA.ORG_OP=01');
    expect(set.CurrentURIMetaData).toContain('duration="0:02:00.000"');
    expect(s.sp.siste('Play')).toBeTruthy();
    // Neste sang (FLAC) ligger klar hos spilleren, som original med MIME-typen spilleren bruker (audio/x-flac).
    await til(() => Boolean(s.sp.siste('SetNextAVTransportURI')));
    const neste = s.sp.siste('SetNextAVTransportURI')!.args;
    expect(neste.NextURI).toMatch(/\/api\/stream\/navidrome%3As-flac\?t=.+&dlna=orig&ct=audio%2Fx-flac$/);
    expect(neste.NextURIMetaData).toContain('http-get:*:audio/x-flac:');

    // Spilleren henter WAV-en: audio/wav, Range og DLNA-hodene.
    const lyd = await s.app.inject({ url: set.CurrentURI!.replace('http://192.168.1.20:4747', ''), headers: { 'getcontentfeatures.dlna.org': '1' } });
    expect(lyd.statusCode).toBe(200);
    expect(lyd.headers['content-type']).toBe('audio/wav');
    expect(lyd.headers['accept-ranges']).toBe('bytes');
    expect(lyd.headers['transfermode.dlna.org']).toBe('Streaming');
    expect(Number(lyd.headers['content-length'])).toBe(44 + 120 * PCM_RATE * RAMME);
    // FLAC-en kommer som den er, med typen spilleren ba om.
    const flac = await s.app.inject({ url: neste.NextURI!.replace('http://192.168.1.20:4747', '') });
    expect(flac.headers['content-type']).toBe('audio/x-flac');
    // Omslaget kan hentes med lydtokenet (men ikke noe annet).
    const tok = /[?&]t=([^&]+)/.exec(set.CurrentURI!)![1]!;
    expect((await s.app.inject({ url: `/api/me?t=${tok}` })).statusCode).toBe(401);
    expect((await s.app.inject({ url: `/api/cover/navidrome%3Aal-1?size=600&t=${tok}` })).statusCode).not.toBe(401);

    // Spoling: Seek med REL_TIME.
    expect((await s.ctl('seek', 61)).statusCode).toBe(200);
    expect(s.sp.siste('Seek')!.args).toMatchObject({ Unit: 'REL_TIME', Target: '0:01:01' });
    await til(() => s.sp.s.pos === 61);
    const st = await s.status();
    expect(st).toMatchObject({ playing: true, index: 0, title: 'Første & beste' });

    // Spilleren går selv over til neste sang: index 1, og serveren følger med.
    s.sp.gaVidere();
    await vent(150);
    expect((await s.status()).index).toBe(1);
    expect((await s.status()).title).toBe('Andre');

    // Volum og pause.
    await s.ctl('volume', 30);
    expect(s.sp.siste('SetVolume')!.args).toMatchObject({ Channel: 'Master', DesiredVolume: '30' });
    expect((await s.status()).volume).toBe(30);
    await s.ctl('pause');
    expect(s.sp.s.tilstand).toBe('PAUSED_PLAYBACK');
    expect((await s.status()).playing).toBe(false);
    await s.ctl('release');
    expect(s.sp.s.tilstand).toBe('STOPPED');
  });

  it('spilleren kan ikke SetNextAVTransportURI: serveren sender neste sang når den første er ferdig', async () => {
    const s = await oppsett({ gapless: false });
    await s.spill();
    await til(() => s.sp.s.tilstand === 'PLAYING');
    await vent(150); // serveren har sett at den spiller
    expect(s.sp.alle('SetAVTransportURI')).toHaveLength(1);
    // Sangen er ferdig: spilleren stopper av seg selv.
    s.sp.s.tilstand = 'STOPPED';
    await til(() => s.sp.alle('SetAVTransportURI').length === 2);
    expect(s.sp.siste('SetAVTransportURI')!.args.CurrentURI).toContain('navidrome%3As-flac');
    await til(() => s.sp.s.tilstand === 'PLAYING');
    expect((await s.status()).index).toBe(1);
    // Når du stopper selv, går den ikke videre.
    await s.ctl('stop');
    await vent(150);
    expect(s.sp.alle('SetAVTransportURI')).toHaveLength(2);
  });

  it('starter der du var (Seek etter at sangen har begynt)', async () => {
    const s = await oppsett({ gapless: true });
    await s.spill(1, 42);
    expect(s.sp.siste('SetAVTransportURI')!.args.CurrentURI).toContain('navidrome%3As-flac');
    await til(() => Boolean(s.sp.siste('Seek')), 4000);
    expect(s.sp.siste('Seek')!.args.Target).toBe('0:00:42');
  });

  it('feil adresse gir en norsk feil, og manuelle spillere kan fjernes', async () => {
    const s = await oppsett();
    const feil = await s.app.inject({ method: 'POST', url: '/api/outputs/dlna', headers: s.headers, payload: { url: 'ftp://x' } });
    expect(feil.statusCode).toBe(400);
    const liste = (await s.app.inject({ url: '/api/outputs/dlna', headers: s.headers })).json();
    expect(liste.manuelle).toEqual([s.sp.url]);
    expect(liste.spillere[0]).toMatchObject({ navn: 'Stue-høyttaler', manuell: true, svarer: true });
    await s.app.inject({ method: 'DELETE', url: `/api/outputs/dlna?url=${encodeURIComponent(s.sp.url)}`, headers: s.headers });
    const ut = (await s.app.inject({ url: '/api/outputs', headers: s.headers })).json();
    expect(ut.outputs.some((o: { kind: string }) => o.kind === 'dlna')).toBe(false);
  });
});
