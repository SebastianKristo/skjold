import { it, expect } from 'vitest';
import { DlnaSpiller, lesBeskrivelse } from '../src/dlna.js';

it('Sonos får romnavn og styrer en ekstern kø uten å ta den over', async () => {
  const r = lesBeskrivelse('<root><device><roomName>Stue</roomName><deviceList><device><UDN>uuid:RINCON_A01400_MR</UDN><serviceList><service><serviceType>urn:schemas-upnp-org:service:AVTransport:1</serviceType><controlURL>/av</controlURL></service></serviceList></device></deviceList></device></root>', 'http://192.168.1.20:1400/xml/device_description.xml')!;
  expect(r.navn).toBe('Stue');
  r.rc = { type: 'urn:schemas-upnp-org:service:RenderingControl:1', control: r.location };
  const kall: string[] = [];
  const sp = new DlnaSpiller(r, { kjentSonos: id => id === 'RINCON_B01400', fetch: async (_, init) => {
    kall.push(String(init?.body));
    return new Response('<Envelope><Body><GetPositionInfoResponse><TrackMetaData>&lt;DIDL-Lite&gt;&lt;item&gt;&lt;title&gt;Morgengry&lt;/title&gt;&lt;/item&gt;&lt;/DIDL-Lite&gt;</TrackMetaData></GetPositionInfoResponse></Body></Envelope>');
  } });
  await sp.control('', 'previous');
  await sp.control('', 'sonos:join:RINCON_B01400');
  await sp.control('', 'sonos:leave');
  await expect(sp.control('', 'sonos:join:RINCON_X')).rejects.toThrow();
  expect(kall).toHaveLength(3);
  expect(kall[0]).toContain('u:Previous');
  expect(kall[1]).toContain('x-rincon:RINCON_B01400<');
  expect(kall[2]).toContain('BecomeCoordinatorOfStandaloneGroup');
  await expect(sp.control('', 'sonos:bass', 15)).rejects.toThrow();
  await sp.control('', 'sonos:treble', -4);
  expect(kall[3]).toContain('<DesiredTreble>-4<');
  expect((await sp.status()).title).toBe('Morgengry');
});
