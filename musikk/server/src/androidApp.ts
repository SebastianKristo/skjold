// Android-appen oppdaterer seg selv: GitHub Actions legger hver nye APK på utgivelsen «android-latest».
// Repoet er privat, så serveren henter den med en GitHub-nøkkel (kun lesetilgang) og gir den videre til appen.

const REPO = process.env.KLANG_APP_REPO ?? 'SebastianKristo/skjold-klang';
const TAG = 'android-latest';

export interface AndroidRelease { versionCode: number; name: string; size: number; publishedAt: string; assetUrl: string }

let cache: { at: number; token: string; r: AndroidRelease | null } | null = null;

const gh = (token: string) => ({ Authorization: `Bearer ${token}`, 'User-Agent': 'skjold-musikk', 'X-GitHub-Api-Version': '2022-11-28' });

/** Siste Android-bygg (byggnummeret står i tittelen «… (bygg 14)»). Huskes i 5 minutter. */
export async function latestAndroid(token: string, fetchImpl: typeof fetch = fetch): Promise<AndroidRelease | null> {
  if (cache && cache.token === token && Date.now() - cache.at < 5 * 60_000) return cache.r;
  const res = await fetchImpl(`https://api.github.com/repos/${REPO}/releases/tags/${TAG}`, { headers: { ...gh(token), Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(10_000) });
  if (res.status === 404) { cache = { at: Date.now(), token, r: null }; return null; }
  if (!res.ok) throw new Error(res.status === 401 ? 'GitHub-nøkkelen er ugyldig' : `GitHub svarte ${res.status}`);
  const j = (await res.json()) as { name?: string; published_at?: string; assets?: { name: string; size: number; url: string }[] };
  const asset = j.assets?.find((a) => a.name.endsWith('.apk'));
  const code = Number(/bygg\s+(\d+)/i.exec(j.name ?? '')?.[1]);
  const r = asset && code ? { versionCode: code, name: j.name ?? '', size: asset.size, publishedAt: j.published_at ?? '', assetUrl: asset.url } : null;
  cache = { at: Date.now(), token, r };
  return r;
}

/** Selve APK-fila (følger GitHubs omdirigering til lagringen). */
export async function downloadAndroid(token: string, assetUrl: string, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const res = await fetchImpl(assetUrl, { headers: { ...gh(token), Accept: 'application/octet-stream' }, redirect: 'follow' });
  if (!res.ok || !res.body) throw new Error(`GitHub svarte ${res.status}`);
  return res;
}
