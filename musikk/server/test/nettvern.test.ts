// SSRF-vernet: podkastfeeder, episoder og podkastvideo skal aldri hentes fra hjemmenettet.
import { lookup as dnsLookup } from 'node:dns';
import { createServer, type Server } from 'node:http';
import type { AddressInfo, LookupFunction } from 'node:net';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { tryggStromApner } from '../src/mediefiler.js';
import { erPrivatAdresse, hentMedOppslag, lagTryggFetch, lagTryggOppslag, LokalAdresseFeil, sjekkOffentligAdresse } from '../src/nettvern.js';

const oppslag = async (vert: string) => (vert === 'ruter.eksempel.no' ? ['192.168.1.1'] : vert === 'blandet.eksempel.no' ? ['93.184.216.34', '10.0.0.5'] : ['93.184.216.34']);

describe('nettvern', () => {
  it('kjenner igjen private og reserverte adresser', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.20', '172.16.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1', '::ffff:a9fe:a9fe', '::ffff:7f00:1', 'fe80::1', 'fc00::1', '100.64.0.1', '224.0.0.1', 'ff02::1', '0.0.0.0', 'ikke-ip']) expect(erPrivatAdresse(ip)).toBe(true);
    for (const ip of ['93.184.216.34', '1.1.1.1', '2606:4700:4700::1111']) expect(erPrivatAdresse(ip)).toBe(false);
  });

  it('nekter private adresser, rare protokoller og innlogging i adressen', async () => {
    await expect(sjekkOffentligAdresse('http://192.168.1.20:4533/rest', { oppslag })).rejects.toThrow(/lokalt eller privat/);
    await expect(sjekkOffentligAdresse('http://[::1]/', { oppslag })).rejects.toThrow(/lokalt eller privat/);
    await expect(sjekkOffentligAdresse('http://ruter.eksempel.no/', { oppslag })).rejects.toThrow(/lokalt eller privat/);
    await expect(sjekkOffentligAdresse('http://blandet.eksempel.no/', { oppslag })).rejects.toThrow(/lokalt eller privat/);
    await expect(sjekkOffentligAdresse('file:///etc/passwd', { oppslag })).rejects.toThrow(/http/);
    await expect(sjekkOffentligAdresse('https://a:b@podkast.eksempel.no/', { oppslag })).rejects.toThrow(/passord/);
    await expect(sjekkOffentligAdresse('https://podkast.eksempel.no/feed.xml', { oppslag })).resolves.toBeInstanceOf(URL);
    await expect(sjekkOffentligAdresse('http://192.168.1.20/feed.xml', { oppslag, tillatLokale: true })).resolves.toBeInstanceOf(URL);
  });

  it('følger omdirigeringer selv og stopper dem som går til hjemmenettet', async () => {
    const hentet: string[] = [];
    const f = (async (url: string) => {
      hentet.push(url);
      if (url.includes('/flytt')) return new Response(null, { status: 302, headers: { location: 'http://192.168.1.1/admin' } });
      if (url.includes('/videre')) return new Response(null, { status: 301, headers: { location: '/feed.xml' } });
      return new Response('ok');
    }) as typeof fetch;
    const trygg = lagTryggFetch({ oppslag, fetch: f, tillatLokale: false });
    await expect(trygg('https://podkast.eksempel.no/flytt')).rejects.toThrow(/lokalt eller privat/);
    expect(hentet).toEqual(['https://podkast.eksempel.no/flytt']);
    expect(await (await trygg('https://podkast.eksempel.no/videre')).text()).toBe('ok');
    expect(hentet.at(-1)).toBe('https://podkast.eksempel.no/feed.xml');
  });

  describe('ved tilkoblingen (DNS-rebinding)', () => {
    let server: Server;
    let port = 0;
    let treff = 0;
    beforeAll(async () => {
      server = createServer((req, res) => {
        treff++;
        if (req.url === '/gz') {
          res.writeHead(200, { 'content-type': 'text/plain', 'content-encoding': 'gzip' });
          return res.end(gzipSync('pakket ut'));
        }
        res.writeHead(200, { 'content-type': 'text/plain', 'x-test': 'ja' });
        res.end(req.method === 'POST' ? 'post' : 'hei');
      });
      await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
      port = (server.address() as AddressInfo).port;
    });
    afterAll(() => new Promise<void>((r) => server.close(() => r())));

    it('avviser et navn som er offentlig ved sjekken og 127.0.0.1 ved tilkoblingen', async () => {
      let kall = 0;
      const vippe = async () => (kall++ === 0 ? ['93.184.216.34'] : ['127.0.0.1']);
      const før = treff;
      const trygg = lagTryggFetch({ oppslag: vippe, tillatLokale: false });
      await expect(trygg(`http://rebind.eksempel.no:${port}/`)).rejects.toBeInstanceOf(LokalAdresseFeil);
      expect(kall).toBe(2);
      expect(treff).toBe(før);
    });

    it('radiostrømmer: ingen private adresser, heller ikke ved tilkoblingen', async () => {
      const før = treff;
      await expect(tryggStromApner({ tillatLokale: false })(`http://127.0.0.1:${port}/`)).rejects.toBeInstanceOf(LokalAdresseFeil);
      await expect(tryggStromApner({ tillatLokale: false, oppslag })(`http://ruter.eksempel.no:${port}/`)).rejects.toBeInstanceOf(LokalAdresseFeil);
      let kall = 0;
      const vippe = async () => (kall++ === 0 ? ['93.184.216.34'] : ['127.0.0.1']);
      await expect(tryggStromApner({ tillatLokale: false, oppslag: vippe })(`http://rebind.eksempel.no:${port}/`)).rejects.toBeInstanceOf(LokalAdresseFeil);
      expect(kall).toBe(2);
      expect(treff).toBe(før);
      // KLANG_TILLAT_LOKALE_FEEDER=1: radio på eget nett virker.
      const s = await tryggStromApner({ tillatLokale: true })(`http://127.0.0.1:${port}/`);
      expect(s.status).toBe(200);
      s.close();
    });

    it('avviser IPv4 pakket i IPv6 ved tilkoblingen', async () => {
      const oppslag = lagTryggOppslag({ oppslag: async () => ['::ffff:a9fe:a9fe'] });
      const feil = await new Promise<Error | null>((r) => oppslag('metadata.eksempel.no', { all: true }, (e) => r(e)));
      expect(feil).toBeInstanceOf(LokalAdresseFeil);
      await expect(lagTryggFetch({ oppslag: async () => ['::ffff:169.254.169.254'], tillatLokale: false })('http://metadata.eksempel.no/')).rejects.toThrow(/lokalt eller privat/);
    });

    it('gir vanlige offentlige adresser videre til tilkoblingen', async () => {
      const oppslag = lagTryggOppslag({ oppslag: async () => ['93.184.216.34', '2606:4700:4700::1111'] });
      const alle = await new Promise<unknown>((r) => oppslag('podkast.eksempel.no', { all: true }, (_e, a) => r(a)));
      expect(alle).toEqual([{ address: '93.184.216.34', family: 4 }, { address: '2606:4700:4700::1111', family: 6 }]);
      const én = await new Promise<unknown[]>((r) => oppslag('podkast.eksempel.no', { family: 6 }, (_e, a, f) => r([a, f])));
      expect(én).toEqual(['2606:4700:4700::1111', 6]);
    });

    it('henter som fetch når oppslaget godtar adressen (status, headere, kropp, gzip)', async () => {
      const åpent = ((h: string, o: object, cb: never) => dnsLookup(h, o, cb)) as unknown as LookupFunction;
      const r = await hentMedOppslag(`http://localhost:${port}/`, undefined, åpent);
      expect(r.status).toBe(200);
      expect(r.headers.get('x-test')).toBe('ja');
      expect(await r.text()).toBe('hei');
      const gz = await hentMedOppslag(`http://localhost:${port}/gz`, undefined, åpent);
      expect(gz.headers.get('content-encoding')).toBeNull();
      expect(await gz.text()).toBe('pakket ut');
      const p = await hentMedOppslag(`http://localhost:${port}/`, { method: 'POST', body: 'x' }, åpent);
      expect(await p.text()).toBe('post');
    });
  });
});
