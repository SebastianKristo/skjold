import { describe, expect, it } from 'vitest';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { hvileServer } from '../src/reserve.js';

// Hvile-serveren (reserven venter): nettleseren får Skjold-statussiden, helsesjekker og apper JSON som før.
function hent(port: number, headers: Record<string, string>) {
  return new Promise<{ status: number; type: string; body: string }>((ok, no) => {
    const r = request({ host: '127.0.0.1', port, path: '/', headers }, (res) => {
      let body = '';
      res.setEncoding('utf8').on('data', (d) => { body += d; }).on('end', () => ok({ status: res.statusCode ?? 0, type: String(res.headers['content-type']), body }));
    });
    r.on('error', no);
    r.end();
  });
}

describe('statussiden på hvile-serveren', () => {
  it('HTML til nettleser, JSON til alle andre', async () => {
    const s = await hvileServer(0, '127.0.0.1', 'Skjold Bilder', 'hytta');
    const port = (s.address() as AddressInfo).port;
    try {
      const html = await hent(port, { accept: 'text/html,*/*;q=0.8', 'sec-fetch-mode': 'navigate' });
      expect(html.status).toBe(503);
      expect(html.type).toMatch(/text\/html/);
      expect(html.body).toContain('Skjold Bilder');
      expect(html.body).not.toContain('hytta');
      const json = await hent(port, { accept: 'application/json' });
      expect(json.status).toBe(503);
      expect(JSON.parse(json.body)).toMatchObject({ reserve: { sted: 'hytta', hviler: true } });
    } finally {
      s.closeAllConnections();
      await new Promise((r) => s.close(r));
    }
  });
});
