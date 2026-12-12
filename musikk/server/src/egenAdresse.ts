/**
 * Serverens egen adresse når admin ikke har satt KLANG_PUBLIC_URL eller SKJOLD_LOCAL_URL (typisk Docker: maskinen ser
 * bare Docker-nettet sitt). Da brukes adressen nettleseren faktisk nådde serveren på (Host, eller X-Forwarded-Host og
 * X-Forwarded-Proto bak en proxy).
 *
 * Host kan forfalskes. Adressen godtas derfor bare når serveren selv svarer på den: enten kom forespørselen rett inn
 * på den adressen (ingen proxy), eller serveren spør seg selv på adressen og får sin egen engangs-id tilbake.
 * Bare http og https, bare vert og port (ingen sti, brukernavn eller passord). Det hindrer åpen omdirigering.
 */
import { randomBytes } from 'node:crypto';

/** Tilfeldig id for denne prosessen. Serveren kjenner seg selv igjen på den. */
export const INSTANS = randomBytes(18).toString('base64url');
/** Stien som svarer med INSTANS (offentlig, ingen hemmelighet). */
export const INSTANS_STI = '/api/auth/public/skjold/instans';

const VERT = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*|\[[0-9a-f:.]+\])(?::(\d{1,5}))?$/i;

/** Lag en ren adresse av protokoll og vert, eller null hvis noe er galt. */
export function adresseFra(proto: string | undefined, host: string | undefined): string | null {
  const p = String(proto ?? '').toLowerCase().split(',')[0]!.trim();
  const h = String(host ?? '').toLowerCase().split(',')[0]!.trim();
  if (p !== 'http' && p !== 'https') return null;
  const m = VERT.exec(h);
  if (!m) return null;
  if (m[1] !== undefined) {
    const port = Number(m[1]);
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  }
  try {
    const u = new URL(`${p}://${h}`);
    if (u.username || u.password || u.pathname !== '/' || u.search || u.hash) return null;
    return u.origin;
  } catch {
    return null;
  }
}

/** Kom forespørselen rett inn på denne adressen (uten proxy)? Da svarer serveren beviselig der. */
export function rettInn(base: string, lokal: { address?: string; port?: number }, viaProxy: boolean): boolean {
  if (viaProxy || !lokal.address || !lokal.port) return false;
  try {
    const u = new URL(base);
    if (u.protocol !== 'http:') return false;
    const vert = u.hostname.replace(/^\[|\]$/g, '');
    const adr = lokal.address.replace(/^::ffff:/, '');
    return vert === adr && Number(u.port || 80) === lokal.port;
  } catch {
    return false;
  }
}

/** Spør serveren selv på adressen. Sant bare når svaret er vår egen INSTANS. */
export async function svarerSelv(base: string, hent: typeof fetch = fetch, ms = 2500): Promise<boolean> {
  try {
    const res = await hent(`${base}${INSTANS_STI}`, { signal: AbortSignal.timeout(ms), redirect: 'error' });
    if (!res.ok) return false;
    const body = (await res.json().catch(() => ({}))) as { instans?: unknown };
    return body.instans === INSTANS;
  } catch {
    return false;
  }
}
