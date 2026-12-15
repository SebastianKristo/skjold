// Broen til Mac-appen, uten React Native (testes i Node: test/klangLanMac.test.ts).
import type { LanLyrion, LanTjeneste } from './typer';

/**
 * Mac-appen (musikk/desktop, src-tauri/src/lan.rs) gir serverens web-app `window.__skjoldMac.lan`: søket (mDNS, Lyrion
 * på UDP og SSDP for DLNA) og en mellomtjener til enhetene på hjemmenettet. Nettleseren kan ikke dette selv.
 */
export type MacLan = {
  sok(ms: number): Promise<{ tjenester?: LanTjeneste[]; udp?: LanLyrion[]; ssdp?: string[] }>;
  http(req: { url: string; method?: string; headers?: Record<string, string>; body?: string; ms?: number }): Promise<{ status: number; headers?: Record<string, string>; body: string }>;
};

/** Svar fra en enhet (det som trengs av fetch-svaret). */
export type LanSvar = { ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> };
export type LanInit = { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal };
export type LanFetch = (url: string, init?: LanInit) => Promise<LanSvar>;

/** Mac-appens bro, når web-appen kjører der. */
export function macLanFra(w: unknown): MacLan | null {
  const lan = (w as { __skjoldMac?: { lan?: MacLan } } | undefined)?.__skjoldMac?.lan;
  return lan && typeof lan.sok === 'function' && typeof lan.http === 'function' ? lan : null;
}
/**
 * fetch mot en enhet via Mac-appens mellomtjener (nettleseren stopper kallene ellers: CORS og blandet innhold).
 * Tidsgrensen (signal) gjelder også her.
 */
export function lanFetchVia(m: MacLan): LanFetch {
  return async (url, init) => {
    const svar = m.http({ url, method: init?.method, headers: init?.headers, body: init?.body });
    const sig = init?.signal;
    const r = await (sig
      ? Promise.race([svar, new Promise<never>((_, nei) => {
        if (sig.aborted) nei(new Error('Tidsavbrudd'));
        sig.addEventListener?.('abort', () => nei(new Error('Tidsavbrudd')));
      })])
      : svar);
    return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => JSON.parse(r.body), text: async () => r.body };
  };
}
