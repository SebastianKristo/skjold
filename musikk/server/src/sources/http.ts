import { HttpError } from '../types.js';

export interface FetchJsonOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
}

/** fetch med tidsavbrudd og tydelige feilmeldinger. */
export async function fetchJson<T>(url: string, opts: FetchJsonOptions = {}): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 10_000);
  try {
    const res = await fetch(url, {
      method: opts.method ?? 'GET',
      headers: {
        Accept: 'application/json',
        ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...opts.headers,
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new HttpError(res.status === 401 || res.status === 403 ? 502 : res.status >= 500 ? 502 : res.status,
        `${new URL(url).host} svarte ${res.status}${text ? `: ${shortError(text)}` : ''}`);
    }
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    if ((err as Error).name === 'AbortError') throw new HttpError(504, `${safeHost(url)} svarte ikke i tide`);
    throw new HttpError(502, `Fikk ikke kontakt med ${safeHost(url)}: ${(err as Error).message}`);
  } finally {
    clearTimeout(timer);
  }
}

function safeHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export function joinUrl(base: string, path: string): string {
  return base.replace(/\/+$/, '') + (path.startsWith('/') ? path : `/${path}`);
}

export function qs(params: Record<string, string | number | boolean | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined) p.set(k, String(v));
  return p.toString();
}

/** Plukk ut en kort, lesbar feilmelding fra et feilsvar (JSON eller tekst). */
function shortError(text: string): string {
  try {
    const j = JSON.parse(text);
    const msg = j.error?.message ?? j.message ?? j.error ?? j.detail;
    if (typeof msg === 'string') return msg.slice(0, 120);
  } catch {
    // ikke JSON
  }
  return text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
}
