/**
 * Henting fra kildene til Gratis filmer: tidsavbrudd, en tydelig User-Agent (Wikimedia krever det) og norske
 * feilmeldinger. `upstream.fetch` kan byttes ut i testene, så ingen test snakker med nettet.
 */
import { HttpError } from '../util/misc.js';

export const UA = 'SkjoldMedia/1 (+https://github.com/SebastianKristo/skjold)';

export const upstream: { fetch: typeof fetch } = { fetch: (...a) => globalThis.fetch(...a) };

/** Feil fra en kilde, med en melding brukerne kan lese. */
export class UpstreamError extends HttpError {
  constructor(public sourceName: string, message: string, status = 502) {
    super(status, message);
  }
}

async function get(url: string, sourceName: string, opts: { timeoutMs?: number; accept?: string; headers?: Record<string, string> } = {}): Promise<Response> {
  let res: Response;
  try {
    res = await upstream.fetch(url, {
      headers: { Accept: opts.accept ?? 'application/json', 'User-Agent': UA, ...(opts.headers ?? {}) },
      signal: AbortSignal.timeout(opts.timeoutMs ?? 12_000),
      redirect: 'follow',
    });
  } catch (e) {
    const name = (e as Error)?.name;
    if (name === 'TimeoutError' || name === 'AbortError') throw new UpstreamError(sourceName, `${sourceName} svarte ikke i tide`, 504);
    throw new UpstreamError(sourceName, `Får ikke kontakt med ${sourceName}`);
  }
  if (res.status === 404) throw new UpstreamError(sourceName, `Fant ikke filmen hos ${sourceName}`, 404);
  if (!res.ok) throw new UpstreamError(sourceName, `${sourceName} svarte med en feil (${res.status})`);
  return res;
}

export async function getJson<T = any>(url: string, sourceName: string, opts?: { timeoutMs?: number; headers?: Record<string, string> }): Promise<T> {
  const res = await get(url, sourceName, opts);
  try {
    return (await res.json()) as T;
  } catch {
    throw new UpstreamError(sourceName, `${sourceName} sendte et svar Skjold ikke forstår`);
  }
}

export async function getText(url: string, sourceName: string, opts?: { timeoutMs?: number; accept?: string; headers?: Record<string, string> }): Promise<string> {
  const res = await get(url, sourceName, { accept: 'text/html,application/xml;q=0.9,*/*;q=0.8', ...opts });
  try {
    return await res.text();
  } catch {
    throw new UpstreamError(sourceName, `Får ikke lest svaret fra ${sourceName}`);
  }
}

/** Feilmeldingen fra en kilde, klar til å vises. */
export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
