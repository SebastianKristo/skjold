// SSRF-vernet: podkastfeeder, episoder og podkastvideo skal aldri hentes fra hjemmenettet.
import { describe, expect, it } from 'vitest';
import { erPrivatAdresse, lagTryggFetch, sjekkOffentligAdresse } from '../src/nettvern.js';

const oppslag = async (vert: string) => (vert === 'ruter.eksempel.no' ? ['192.168.1.1'] : vert === 'blandet.eksempel.no' ? ['93.184.216.34', '10.0.0.5'] : ['93.184.216.34']);

describe('nettvern', () => {
  it('kjenner igjen private og reserverte adresser', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.20', '172.16.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1', '0.0.0.0', 'ikke-ip']) expect(erPrivatAdresse(ip)).toBe(true);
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
});
