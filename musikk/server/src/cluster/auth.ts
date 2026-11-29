import { createHmac, timingSafeEqual } from 'node:crypto';

// Forespørsler mellom stedene signeres med den felles nøkkelen: tidspunkt + metode + sti.
// Gyldig i 2 minutter, så en avlyttet forespørsel ikke kan brukes igjen senere.

const WINDOW_MS = 120_000;

export function sign(key: string, method: string, path: string, now = Date.now()): string {
  const mac = createHmac('sha256', key).update(`${now}\n${method.toUpperCase()}\n${path}`).digest('base64url');
  return `${now}.${mac}`;
}

export function verify(key: string, header: string | undefined, method: string, path: string, now = Date.now()): boolean {
  if (!header) return false;
  const [ts, mac] = header.split('.');
  const t = Number(ts);
  if (!t || !mac || Math.abs(now - t) > WINDOW_MS) return false;
  const want = createHmac('sha256', key).update(`${t}\n${method.toUpperCase()}\n${path}`).digest();
  const got = Buffer.from(mac, 'base64url');
  return got.length === want.length && timingSafeEqual(got, want);
}

export const HEADER = 'x-skjold-cluster';
