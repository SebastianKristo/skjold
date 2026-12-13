import { afterAll, describe, expect, it } from 'vitest';
import { request, type Server } from 'node:http';
import { startProxy } from '../src/cluster/proxy.js';
import { statusside, vilHaHtml } from '../src/statusside.js';

// Reserveproxyen uten leder: nettleseren får Skjold-statussiden, appene og API-et får JSON som før.
const PORT = 46000 + Math.floor(Math.random() * 900);
let proxy: Server;
const url = `http://127.0.0.1:${PORT}`;
const NETTLESER = { accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'sec-fetch-mode': 'navigate' };

// fetch() i Node setter alltid Sec-Fetch-Mode: cors, så vi bruker node:http for å late som vi er en nettleser.
function hent(sti: string, opt: { method?: string; headers?: Record<string, string>; body?: string } = {}) {
  return new Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: string }>((ok, no) => {
    const r = request(`${url}${sti}`, { method: opt.method ?? 'GET', headers: opt.headers }, (res) => {
      let body = '';
      res.setEncoding('utf8').on('data', (d) => { body += d; }).on('end', () => ok({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    r.on('error', no);
    r.end(opt.body);
  });
}

afterAll(() => new Promise<void>((ok) => { proxy?.closeAllConnections(); proxy?.close(() => ok()); }));

describe('statussiden', () => {
  it('nettleser får HTML med Retry-After når serveren byttes', async () => {
    proxy = await startProxy({ port: PORT, host: '127.0.0.1', node: 'toten', target: () => null, waitMs: 300, waitHtmlMs: 300 });
    const r = await hent('/', { headers: NETTLESER });
    expect(r.status).toBe(503);
    expect(r.headers['content-type']).toMatch(/text\/html/);
    expect(r.headers['retry-after']).toBe('5');
    expect(r.headers['x-skjold-node']).toBe('toten');
    const html = r.body;
    expect(html).toContain('Bytter server');
    expect(html).toContain('Skjold Musikk');
    expect(html).toContain('Prøv nå');
    expect(html).not.toContain('toten'); // ingen interne detaljer på siden
  });

  it('API-kall og apper får JSON som før', async () => {
    for (const [sti, headers] of [['/api/library/artists', NETTLESER], ['/', { accept: 'application/json' }], ['/', { accept: '*/*' }], ['/', { accept: 'text/html', 'sec-fetch-mode': 'cors' }]] as const) {
      const r = await hent(sti, { headers: { ...headers } });
      expect(r.status).toBe(503);
      expect(r.headers['content-type']).toMatch(/application\/json/);
      expect(r.headers['retry-after']).toBe('5');
      expect(JSON.parse(r.body)).toEqual({ error: 'Skjold Musikk bytter server akkurat nå. Prøv igjen om noen sekunder.' });
    }
    const post = await hent('/', { method: 'POST', headers: NETTLESER, body: 'x' });
    expect(post.headers['content-type']).toMatch(/application\/json/);
  });

  it('HEAD fra nettleser gir HTML-hoder uten innhold', async () => {
    const r = await hent('/', { method: 'HEAD', headers: NETTLESER });
    expect(r.headers['content-type']).toMatch(/text\/html/);
    expect(r.body).toBe('');
  });

  it('malen escaper tekst og viser nedtelling bare med slutt i framtiden', () => {
    const html = statusside({ tjeneste: 'musikk', variant: 'vedlikehold', tekst: '<script>x</script>', slutt: Date.now() + 60_000, ref: 'MUS-ABC123' });
    expect(html).not.toContain('<script>x</script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('id="ned"');
    expect(html).toContain('MUS-ABC123');
    expect(statusside({ tjeneste: 'musikk', variant: 'vedlikehold', slutt: Date.now() - 1000 })).not.toContain('id="ned"');
    expect(vilHaHtml({ method: 'GET', url: '/rest/ping.view', headers: { accept: 'text/html' } })).toBe(false);
  });
});
