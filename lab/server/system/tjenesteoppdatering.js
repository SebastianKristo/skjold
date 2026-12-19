import http from 'node:http';
import { mkdirSync, chmodSync } from 'node:fs';
import { join } from 'node:path';

const apper = new Set('backup bilder bilder-ml drive glimt huske kontor media musikk notat notat-api skriv stack torden'.split(' '));

// Lab ser bare den avgrensede tjenesten, aldri Docker-socketen.
export async function tjeneste(c, mappe, passord) {
  if (!c.get('access')?.session) return c.json({ error: 'Logg inn som administrator i Skjoldlab.' }, 403);
  const app = c.req.param('app');
  if (!apper.has(app)) return c.json({ error: 'Ukjent tjeneste' }, 404);
  const dir = join(mappe, 'skjold');
  try {
    mkdirSync(dir, { recursive: true, mode: 0o770 });
    chmodSync(dir, 0o2770);
    const method = c.req.method;
    const { status, data } = await new Promise((resolve, reject) => {
      const req = http.request({ socketPath: join(dir, 'oppdater.sock'), path: '/' + app, method, signal: AbortSignal.timeout(10000) }, res => {
        let tekst = '';
        res.on('data', bit => { tekst += bit; });
        res.on('error', reject);
        res.on('end', () => {
          try { resolve({ status: res.statusCode, data: JSON.parse(tekst) }); } catch (e) { reject(e); }
        });
      });
      req.on('error', reject);
      req.end();
    });
    if (method === 'POST') console.info('[system-update]', c.get('user'), app, status);
    return c.json({ ...data, passord }, status, { 'Cache-Control': 'no-store' });
  } catch {
    return c.json({ error: 'Ingen kontakt med Skjold Oppdaterer. Sjekk at den er startet og koblet til denne Skjoldlab-serveren.' }, 503);
  }
}
