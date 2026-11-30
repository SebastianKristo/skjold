/**
 * Slår opp direktestrømmen til en ferdig kanal når Jellyfin åpner den. NRK og SVT gir adresser med tidsbegrensede
 * nøkler, så de hentes fra kringkasterens API ved avspilling (bufret i noen minutter), ikke lagret i spillelisten.
 */
import type { PresetChannel } from './presets.js';
import { NRK_PSAPI } from './epg.js';

type J = Record<string, any>;
type FetchJson = (url: string) => Promise<{ status: number; json: unknown }>;

const UA = 'SkjoldMedia/1 (+https://github.com/SebastianKristo/skjold)';

const defaultFetchJson: FetchJson = async (url) => {
  const res = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': UA }, signal: AbortSignal.timeout(10_000) });
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    /* ikke JSON */
  }
  return { status: res.status, json };
};

export class StreamUnavailable extends Error {}

/** NRK psapi playback/manifest → HLS-adresse. Kaster med NRKs egen grunn (f.eks. geosperre). */
export function nrkManifestUrl(json: unknown): string {
  const j = (json ?? {}) as J;
  const assets: J[] = j.playable?.assets ?? j.assets ?? [];
  const hls = assets.find((a) => /hls/i.test(String(a.format ?? a.mimeType ?? ''))) ?? assets.find((a) => /\.m3u8/i.test(String(a.url ?? '')));
  if (hls?.url) return String(hls.url);
  const reason = j.nonPlayable?.endUserMessage ?? j.nonPlayable?.reason ?? j.playability ?? 'ukjent grunn';
  throw new StreamUnavailable(`NRK: strømmen er ikke tilgjengelig (${reason})`);
}

/** SVT video-API → HLS-adresse (format «hls» foretrekkes, ellers en annen HLS-variant). */
export function svtManifestUrl(json: unknown): { url: string | null; resolve: string | null } {
  const refs: J[] = ((json ?? {}) as J).videoReferences ?? [];
  const pick = refs.find((r) => r.format === 'hls') ?? refs.find((r) => /^hls/i.test(String(r.format ?? '')));
  if (!pick) throw new StreamUnavailable('SVT: fant ingen HLS-strøm (kanalen kan være sperret utenfor Sverige)');
  return { url: pick.url ? String(pick.url) : null, resolve: pick.resolve ? String(pick.resolve) : null };
}

const cache = new Map<string, { url: string; at: number }>();
const TTL_MS = 5 * 60_000;

export function forgetResolved(id?: string) {
  if (id) cache.delete(id);
  else cache.clear();
}

export async function resolveStream(p: PresetChannel, fetchJson: FetchJson = defaultFetchJson): Promise<string> {
  const c = cache.get(p.id);
  if (c && Date.now() - c.at < TTL_MS) return c.url;
  let url: string;
  const s = p.stream;
  if (s.kind === 'hls') url = s.url;
  else if (s.kind === 'nrk') {
    let lastErr: Error | null = null;
    url = '';
    // Først NRKs «muxed»-strøm: bilde og lyd i samme spor, så Jellyfin ikke kan koble feil (svart bilde).
    if (s.muxed) {
      const r = await fetchJson(s.muxed).catch(() => null);
      if (r && r.status >= 200 && r.status < 300) url = s.muxed;
    }
    for (const id of url ? [] : s.ids) {
      try {
        const r = await fetchJson(`${NRK_PSAPI}/playback/manifest/channel/${encodeURIComponent(id)}`);
        if (r.status === 404) {
          lastErr = new StreamUnavailable(`NRK: fant ikke kanalen «${id}»`);
          continue;
        }
        url = nrkManifestUrl(r.json);
        break;
      } catch (e: any) {
        lastErr = e;
      }
    }
    if (!url) throw lastErr ?? new StreamUnavailable('NRK: strømmen er ikke tilgjengelig');
  } else {
    const r = await fetchJson(`https://api.svt.se/video/ch-${encodeURIComponent(s.id)}`);
    if (r.status >= 400) throw new StreamUnavailable(`SVT svarte ${r.status}`);
    const m = svtManifestUrl(r.json);
    if (m.url) url = m.url;
    else {
      const rr = await fetchJson(m.resolve!);
      const loc = ((rr.json ?? {}) as J).location;
      if (!loc) throw new StreamUnavailable('SVT: kunne ikke slå opp strømmen');
      url = String(loc);
    }
  }
  cache.set(p.id, { url, at: Date.now() });
  return url;
}
