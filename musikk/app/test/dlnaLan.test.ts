// Kjør: node --experimental-strip-types --test test/*.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LokalDlna, didl, dlnaLanId, dlnaUtganger, isLanDlna, lesBeskrivelse, lesSink, lesTid, locationAv, soap, tilDlnaElement } from '../src/cast/dlnaLan.ts';
import { delOpp } from '../src/cast/lanLogikk.ts';
import type { Output } from '../src/types.ts';

const LOC = 'http://192.168.1.20:49152/description.xml';

// En spiller inne i en annen enhet (deviceList), med navnerom-prefiks og URLBase.
const BESKRIVELSE = `<?xml version="1.0"?>
<root xmlns="urn:schemas-upnp-org:device-1-0">
  <URLBase>http://192.168.1.20:49152/</URLBase>
  <device>
    <deviceType>urn:schemas-upnp-org:device:Basic:1</deviceType>
    <friendlyName>Stua (boks)</friendlyName>
    <UDN>uuid:boks-1</UDN>
    <deviceList>
      <device>
        <deviceType>urn:schemas-upnp-org:device:MediaRenderer:1</deviceType>
        <friendlyName>Stue &amp; kjøkken</friendlyName>
        <manufacturer>Eksempel AS</manufacturer>
        <modelName>Høyttaler 2</modelName>
        <UDN>uuid:ABC-123</UDN>
        <serviceList>
          <service><serviceType>urn:schemas-upnp-org:service:AVTransport:1</serviceType><controlURL>/avt/ctl</controlURL></service>
          <service><serviceType>urn:schemas-upnp-org:service:RenderingControl:1</serviceType><controlURL>rc/ctl</controlURL></service>
          <service><serviceType>urn:schemas-upnp-org:service:ConnectionManager:1</serviceType><controlURL>/cm/ctl</controlURL></service>
        </serviceList>
      </device>
    </deviceList>
  </device>
</root>`;

test('id for DLNA-spillere appen fant selv', () => {
  const id = dlnaLanId(LOC);
  assert.equal(id, `landlna:${LOC}`);
  assert.ok(isLanDlna(id));
  assert.ok(!isLanDlna('dlna:abc'));
  assert.equal(locationAv(id), LOC);
});

test('leser beskrivelsen: spilleren inne i en annen enhet, med tjenestene', () => {
  const r = lesBeskrivelse(BESKRIVELSE, LOC)!;
  assert.equal(r.udn, 'ABC-123');
  assert.equal(r.navn, 'Stue & kjøkken');
  assert.equal(r.produsent, 'Eksempel AS');
  assert.equal(r.avt.control, 'http://192.168.1.20:49152/avt/ctl');
  assert.equal(r.rc?.control, 'http://192.168.1.20:49152/rc/ctl');
  assert.equal(r.cm?.control, 'http://192.168.1.20:49152/cm/ctl');
  // Mediaserver uten AVTransport: ikke en spiller.
  assert.equal(lesBeskrivelse('<root><device><friendlyName>NAS</friendlyName><serviceList></serviceList></device></root>', LOC), null);
  // Styringen skal ikke gå til en annen maskin.
  assert.equal(lesBeskrivelse(BESKRIVELSE.replace('/avt/ctl', 'http://192.168.1.99/avt'), LOC), null);
});

test('tid, formater og DIDL-Lite', () => {
  assert.equal(lesTid('0:03:05.500'), 185.5);
  assert.equal(lesTid('NOT_IMPLEMENTED'), 0);
  assert.deepEqual(lesSink('http-get:*:audio/mpeg:*, http-get:*:audio/FLAC:DLNA.ORG_PN=FLAC,rtsp:*:x:*'), ['audio/mpeg', 'audio/flac']);
  const x = didl({ url: 'http://192.168.1.20:4747/a?t=1&b=2', mime: 'audio/flac', title: 'Rock & rull', artist: 'Åse', durationSec: 185 });
  assert.match(x, /<dc:title>Rock &amp; rull<\/dc:title>/);
  assert.match(x, /a\?t=1&amp;b=2<\/res>/);
  assert.match(x, /duration="0:03:05.000"/);
  assert.match(x, /protocolInfo="http-get:\*:audio\/flac:DLNA.ORG_OP=01/);
});

test('serverens lydadresser blir sanger for spilleren, med adressen appen bruker', () => {
  const base = 'https://musikk.eksempel.no';
  const el = tilDlnaElement({ url: 'http://intern:4747/api/stream/x?t=1&dlna=orig', path: '/api/stream/x?t=1&dlna=orig', title: 'Sang', mime: 'audio/flac', durationSec: 200, cover: 'http://intern:4747/api/cover/c', coverPath: '/api/cover/c' }, base);
  assert.deepEqual(el, { url: `${base}/api/stream/x?t=1&dlna=orig`, mime: 'audio/flac', title: 'Sang', cover: `${base}/api/cover/c`, durationSec: 200 });
  // Eldre server: ingen type, gjett ut fra adressen.
  assert.equal(tilDlnaElement({ url: 'x', path: '/api/stream/y.flac?t=1', title: 'S' }, base).mime, 'audio/flac');
  // Radio: rett fra kanalen, uten spoling.
  assert.deepEqual(tilDlnaElement({ url: 'https://radio.eksempel.no/p1.mp3', path: null, title: 'P1', mime: '', live: true }, base), { url: 'https://radio.eksempel.no/p1.mp3', mime: 'audio/mpeg', title: 'P1', live: true });
});

/** En falsk DLNA-spiller: svarer på beskrivelsen og SOAP, og husker kallene. */
function falskSpiller() {
  const kall: { handling: string; body: string }[] = [];
  const t = { state: 'STOPPED', uri: '', rel: '0:00:00', varighet: '0:03:00', volum: '25', kanNeste: true };
  const svar = (status: number, tekst: string) => ({ ok: status >= 200 && status < 300, status, text: async () => tekst });
  const soapSvar = (h: string, felt: Record<string, string>) => svar(200, `<s:Envelope xmlns:s="x"><s:Body><u:${h}Response xmlns:u="y">${Object.entries(felt).map(([k, v]) => `<${k}>${v}</${k}>`).join('')}</u:${h}Response></s:Body></s:Envelope>`);
  const f = async (url: string, init?: { body?: string; headers?: Record<string, string> }) => {
    if (url === LOC) return svar(200, BESKRIVELSE);
    const handling = /#(\w+)"/.exec(init?.headers?.soapaction ?? '')?.[1] ?? '';
    kall.push({ handling, body: init?.body ?? '' });
    const verdi = (k: string) => new RegExp(`<${k}>([\\s\\S]*?)</${k}>`).exec(init?.body ?? '')?.[1] ?? '';
    switch (handling) {
      case 'GetProtocolInfo': return soapSvar(handling, { Source: '', Sink: 'http-get:*:audio/mpeg:*,http-get:*:audio/flac:*' });
      case 'SetAVTransportURI': t.uri = verdi('CurrentURI'); return soapSvar(handling, {});
      case 'SetNextAVTransportURI':
        if (!t.kanNeste) return svar(500, '<s:Envelope><s:Body><s:Fault><detail><UPnPError><errorCode>401</errorCode><errorDescription>Invalid Action</errorDescription></UPnPError></detail></s:Fault></s:Body></s:Envelope>');
        return soapSvar(handling, {});
      case 'Play': t.state = 'PLAYING'; return soapSvar(handling, {});
      case 'Pause': t.state = 'PAUSED_PLAYBACK'; return soapSvar(handling, {});
      case 'Stop': t.state = 'STOPPED'; return soapSvar(handling, {});
      case 'GetTransportInfo': return soapSvar(handling, { CurrentTransportState: t.state, CurrentTransportStatus: 'OK' });
      case 'GetPositionInfo': return soapSvar(handling, { Track: '1', TrackDuration: t.varighet, TrackURI: t.uri, RelTime: t.rel });
      case 'GetVolume': return soapSvar(handling, { CurrentVolume: t.volum });
      case 'SetVolume': t.volum = verdi('DesiredVolume'); return soapSvar(handling, {});
      default: return svar(500, '<Fault/>');
    }
  };
  return { f, kall, t };
}

test('SOAP: feltene i svaret, og feil fra spilleren', async () => {
  const { f } = falskSpiller();
  const r = lesBeskrivelse(BESKRIVELSE, LOC)!;
  assert.deepEqual(await soap(f, r.avt, 'GetTransportInfo', { InstanceID: 0 }), { CurrentTransportState: 'STOPPED', CurrentTransportStatus: 'OK' });
  await assert.rejects(soap(f, r.avt, 'Ukjent', {}), /Ukjent/);
});

test('finner spillerne SSDP fant, og samme spiller (UDN) står bare én gang', async () => {
  const { f } = falskSpiller();
  const ut = await dlnaUtganger(f, [LOC, LOC, 'http://192.168.1.21:1/borte.xml']);
  assert.equal(ut.length, 1);
  assert.deepEqual(ut[0], { id: `landlna:${LOC}`, name: 'Stue & kjøkken', kind: 'dlna', model: 'Eksempel AS Høyttaler 2', connected: true, playing: false, udn: 'ABC-123', lan: true });
  // Serveren ser den samme spilleren hjemme (dlna:<udn>): da står den bare der.
  const hjemme: Output[] = [{ id: 'dlna:abc-123', name: 'Stue', kind: 'dlna', connected: true, playing: false }];
  assert.equal(delOpp(hjemme, ut).lokale.length, 0);
  assert.equal(delOpp([], ut).lokale.length, 1);
});

test('spiller køen: sangen, neste klar hos spilleren, og går videre når en sang er ferdig', async () => {
  const { f, kall, t } = falskSpiller();
  const d = new LokalDlna(f);
  const id = dlnaLanId(LOC);
  assert.deepEqual(await d.formater(id), ['audio/mpeg', 'audio/flac']);
  const sanger = [1, 2, 3].map((n) => ({ url: `http://192.168.1.5:4747/api/stream/${n}`, mime: 'audio/mpeg', title: `Sang ${n}` }));
  // Spilleren kan ikke ha neste sang klar: appen bytter selv.
  t.kanNeste = false;
  await d.playQueue(id, sanger);
  assert.equal(t.uri, sanger[0]!.url);
  assert.ok(kall.some((k) => k.handling === 'Play'));
  let st = await d.status(id);
  assert.deepEqual({ playing: st.playing, index: st.index, durationSec: st.durationSec, volume: st.volume }, { playing: true, index: 0, durationSec: 180, volume: 25 });
  // Sangen er ferdig: spilleren stopper selv, og appen sender neste.
  t.state = 'STOPPED';
  await d.status(id);
  assert.equal(t.uri, sanger[1]!.url);
  st = await d.status(id);
  assert.equal(st.index, 1);
  // Pause og volum.
  await d.control(id, 'pause');
  assert.equal(t.state, 'PAUSED_PLAYBACK');
  await d.control(id, 'volume', 60);
  assert.equal(t.volum, '60');
  // Stoppet du selv, går den ikke videre.
  await d.control(id, 'stop');
  await d.status(id);
  assert.equal(t.uri, sanger[1]!.url);
  // Koble fra: stopp og glem køen.
  await d.control(id, 'release');
  assert.equal(t.state, 'STOPPED');
});

test('spilleren bytter selv når neste sang ligger klar (SetNextAVTransportURI)', async () => {
  const { f, kall, t } = falskSpiller();
  const d = new LokalDlna(f);
  const id = dlnaLanId(LOC);
  const sanger = [1, 2].map((n) => ({ url: `http://192.168.1.5:4747/api/stream/${n}`, mime: 'audio/mpeg', title: `Sang ${n}` }));
  await d.playQueue(id, sanger);
  assert.ok(kall.some((k) => k.handling === 'SetNextAVTransportURI' && k.body.includes('/api/stream/2')));
  t.uri = sanger[1]!.url; // spilleren gikk over selv
  await d.status(id);
  assert.equal((await d.status(id)).index, 1);
});

test('UPnP-radio med AVTransport 2 vises én gang og erstatter frakoblet serveroppføring', async () => {
  const xml = BESKRIVELSE.replace('AVTransport:1', 'AVTransport:2').replace('Eksempel AS', 'Argon Audio');
  const liste = await dlnaUtganger(async url => ({
    ok: true, status: 200, text: async () => url === LOC ? xml : xml.replace('ABC-123', 'abc-123'),
  }), [LOC, LOC, LOC + '?v=2']);
  assert.equal(liste.length, 1);
  assert.match(liste[0].model!, /Argon Audio/);
  const server = { ...liste[0], id: 'dlna:abc-123', udn: undefined, connected: false };
  assert.deepEqual(delOpp([server], liste), { lokale: liste, hjemme: [] });
  server.connected = true;
  assert.deepEqual(delOpp([server], liste), { lokale: [], hjemme: [server] });
});

test('Sonos bruker romnavnet og styrer egen kø og bare kjente grupper', async () => {
  const xml = '<root><device><roomName>Stue</roomName><deviceList><device><UDN>uuid:RINCON_A01400_MR</UDN><serviceList><service><serviceType>urn:schemas-upnp-org:service:AVTransport:1</serviceType><controlURL>/av</controlURL></service></serviceList></device></deviceList></device></root>';
  const r = lesBeskrivelse(xml, LOC)!;
  assert.equal(r.navn, 'Stue');
  r.rc = { type: 'urn:schemas-upnp-org:service:RenderingControl:1', control: LOC };
  const kall: string[] = [];
  const dlna = new LokalDlna(async (_, init) => {
    kall.push(init!.body!);
    return { ok: true, status: 200, text: async () => '' };
  }, new Map([[LOC, r], ['kjokken', { ...r, udn: 'RINCON_B01400_MR' }]]));
  const id = dlnaLanId(LOC);
  await dlna.control(id, 'next');
  await dlna.control(id, 'sonos:join:RINCON_B01400');
  await dlna.control(id, 'sonos:leave');
  await assert.rejects(dlna.control(id, 'sonos:join:RINCON_C01400'));
  await assert.rejects(dlna.control(id, 'sonos:join:RINCON_A01400'));
  assert.equal(kall.length, 3);
  assert.match(kall[0], /u:Next/);
  assert.match(kall[1], /x-rincon:RINCON_B01400</);
  assert.match(kall[2], /BecomeCoordinatorOfStandaloneGroup/);
  await assert.rejects(dlna.control(id, 'sonos:bass', -11));
  await dlna.control(id, 'sonos:bass', -3);
  await dlna.control(id, 'sonos:treble', 8);
  await dlna.control(id, 'sonos:loudness', 1);
  assert.match(kall[3], /<DesiredBass>-3</);
  assert.match(kall[4], /<DesiredTreble>8</);
  assert.match(kall[5], /<DesiredLoudness>1</);
});
