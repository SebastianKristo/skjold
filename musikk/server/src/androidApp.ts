// Android-appen oppdaterer seg selv: serveren finner siste APK på GitHub og gir den videre til appen.
//
// Fra 11.12.2026 er samle-repoet SebastianKristo/skjold kilden for Skjold Musikk (mappa musikk/). Arbeidsflyten
// «Musikk – Android» legger hver nye APK på utgivelsen «musikk-android-latest». Repoet er offentlig, så det trengs
// ingen GitHub-nøkkel.
// Før det lå appen i SebastianKristo/skjold-klang (privat), på utgivelsen «android-latest». Den brukes som reserve
// når skjold ikke har noe bygg, og bare når en GitHub-nøkkel er lagt inn (Innstillinger → Android-oppdateringer).
//
// Miljø (valgfritt): KLANG_APP_REPO (eier/repo) og KLANG_APP_TAG. Satt til et annet repo enn skjold: ingen reserve.

export const SKJOLD_REPO = 'SebastianKristo/skjold';
export const GAMMEL_REPO = 'SebastianKristo/skjold-klang';
const REPO_RE = /^[\w-][\w.-]{0,99}\/[\w-][\w.-]{0,99}$/;
const TAG_RE = /^[\w.-]{1,60}$/;

export interface AndroidKilde { repo: string; tag: string; trengerNokkel: boolean }

/** Kildene i rekkefølge: hovedkilden, så skjold-klang som reserve (bare når hovedkilden er skjold). */
export function androidKilder(env: NodeJS.ProcessEnv = process.env): AndroidKilde[] {
  const repo = REPO_RE.test(env.KLANG_APP_REPO ?? '') ? env.KLANG_APP_REPO! : SKJOLD_REPO;
  const skjold = repo.toLowerCase() === SKJOLD_REPO.toLowerCase();
  const tag = TAG_RE.test(env.KLANG_APP_TAG ?? '') ? env.KLANG_APP_TAG! : skjold ? 'musikk-android-latest' : 'android-latest';
  const hoved = { repo, tag, trengerNokkel: repo.toLowerCase() === GAMMEL_REPO.toLowerCase() };
  return skjold ? [hoved, { repo: GAMMEL_REPO, tag: 'android-latest', trengerNokkel: true }] : [hoved];
}

export interface AndroidRelease { versionCode: number; name: string; size: number; publishedAt: string; assetUrl: string; repo: string }

let cache: { at: number; token: string; r: AndroidRelease | null } | null = null;

/** Tømmer hurtigminnet (for testene). */
export const glemAndroid = () => { cache = null; };

const gh = (token: string) => ({ ...(token ? { Authorization: `Bearer ${token}` } : {}), 'User-Agent': 'skjold-musikk', 'X-GitHub-Api-Version': '2022-11-28' });

async function fraKilde(k: AndroidKilde, token: string, fetchImpl: typeof fetch): Promise<AndroidRelease | null> {
  if (k.trengerNokkel && !token) return null;
  const res = await fetchImpl(`https://api.github.com/repos/${k.repo}/releases/tags/${k.tag}`, { headers: { ...gh(token), Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(10_000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(res.status === 401 ? 'GitHub-nøkkelen er ugyldig' : `GitHub svarte ${res.status}`);
  const j = (await res.json()) as { name?: string; published_at?: string; assets?: { name: string; size: number; url: string }[] };
  const asset = j.assets?.find((a) => a.name.endsWith('.apk'));
  const code = Number(/bygg\s+(\d+)/i.exec(j.name ?? '')?.[1]);
  return asset && code ? { versionCode: code, name: j.name ?? '', size: asset.size, publishedAt: j.published_at ?? '', assetUrl: asset.url, repo: k.repo } : null;
}

/** Siste Android-bygg (byggnummeret står i tittelen «… (bygg 14)»). Huskes i 5 minutter. Nøkkelen er valgfri. */
export async function latestAndroid(token: string | null | undefined, fetchImpl: typeof fetch = fetch, env: NodeJS.ProcessEnv = process.env): Promise<AndroidRelease | null> {
  const t = token ?? '';
  if (cache && cache.token === t && Date.now() - cache.at < 5 * 60_000) return cache.r;
  let r: AndroidRelease | null = null;
  let feil: Error | null = null;
  for (const k of androidKilder(env)) {
    try {
      r = await fraKilde(k, t, fetchImpl);
    } catch (e) {
      // Feiler hovedkilden, prøver vi reserven. Feilen meldes bare hvis ingen kilde ga noe.
      feil ??= e as Error;
      continue;
    }
    if (r) break;
  }
  if (!r && feil) throw feil;
  cache = { at: Date.now(), token: t, r };
  return r;
}

/** Selve APK-fila (følger GitHubs omdirigering til lagringen). */
export async function downloadAndroid(token: string | null | undefined, assetUrl: string, fetchImpl: typeof fetch = fetch): Promise<Response> {
  // Nøkkelen sendes bare til GitHub, og bare for det gamle, private repoet. Det offentlige trenger den ikke.
  const medNokkel = token && assetUrl.startsWith(`https://api.github.com/repos/${GAMMEL_REPO}/`) ? token : '';
  const res = await fetchImpl(assetUrl, { headers: { ...gh(medNokkel), Accept: 'application/octet-stream' }, redirect: 'follow' });
  if (!res.ok || !res.body) throw new Error(`GitHub svarte ${res.status}`);
  return res;
}
