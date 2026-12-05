/**
 * Reserve-servere (klynge): samme Skjold Musikk på flere steder. Én er «leder» og svarer på alt,
 * de andre er reserver som holder en fersk kopi og sender forespørsler videre til lederen.
 * Går lederen ned, tar reserven med høyest prioritet over. Kommer den foretrukne tilbake, tar den over igjen.
 *
 *   KLANG_CLUSTER_NODE=hjem
 *   KLANG_CLUSTER_PEERS=hjem=http://100.64.0.10:4748,toten=http://100.64.0.11:4748,stromstad=http://100.64.0.12:4748
 *   KLANG_CLUSTER_KEY=<lang, tilfeldig nøkkel – lik på alle stedene>
 *
 * Rekkefølgen i KLANG_CLUSTER_PEERS er prioriteten (først = foretrukket leder).
 */
export interface ClusterPeer {
  name: string;
  /** Kontrolladressen (port 4748), f.eks. over Tailscale. */
  url: string;
  /** Hovedadressen (port 4747) som reservene sender trafikken videre til. */
  mainUrl: string;
}

export interface ClusterConfig {
  node: string;
  peers: ClusterPeer[];
  key: string;
  port: number;
  /** Hytte på dette stedet (speiler musikkfilene), for status og tilbakeføring. */
  hytteUrl?: string;
  hytteKey?: string;
  /**
   * Hvor lenge et sted venter før det tar over alene når ingen andre svarer (ms). Med to steder finnes det aldri
   * et tredje som kan bekrefte at lederen er borte, så da venter vi kortere (60 s) enn med tre eller flere (180 s).
   * KLANG_CLUSTER_ALENE_SEK overstyrer (minst 20 s).
   */
  aloneMs?: number;
}

export function loadClusterConfig(env: NodeJS.ProcessEnv = process.env): ClusterConfig | null {
  const node = env.KLANG_CLUSTER_NODE?.trim();
  const list = env.KLANG_CLUSTER_PEERS?.trim();
  if (!node || !list) return null;
  const key = env.KLANG_CLUSTER_KEY ?? '';
  if (key.length < 24) throw new Error('KLANG_CLUSTER_KEY må være minst 24 tegn (lik på alle stedene).');
  const mainPort = Number(env.KLANG_PORT ?? 4747);
  const peers = list.split(',').map((x) => x.trim()).filter(Boolean).map((x) => {
    const [name, rest] = x.split('=');
    if (!name || !rest) throw new Error(`KLANG_CLUSTER_PEERS: «${x}» må være navn=http://adresse:4748`);
    // Valgfri egen hovedadresse: navn=http://ip:4748|http://ip:4747
    const [url, main] = rest.split('|');
    let u: URL;
    try { u = new URL(url!); } catch { throw new Error(`KLANG_CLUSTER_PEERS: «${x}» har en ugyldig adresse. Skriv navn=http://100.x.x.x:4748, alt på én linje.`); }
    const mainUrl = main ? main.replace(/\/+$/, '') : `${u.protocol}//${u.hostname}:${mainPort}`;
    return { name: name.trim(), url: url!.replace(/\/+$/, ''), mainUrl };
  });
  if (!peers.some((p) => p.name === node)) throw new Error(`KLANG_CLUSTER_NODE «${node}» finnes ikke i KLANG_CLUSTER_PEERS.`);
  if (new Set(peers.map((p) => p.name)).size !== peers.length) throw new Error('KLANG_CLUSTER_PEERS har samme navn flere ganger.');
  return {
    node,
    peers,
    key,
    port: Number(env.KLANG_CLUSTER_PORT ?? new URL(peers.find((p) => p.name === node)!.url).port ?? 4748) || 4748,
    hytteUrl: env.KLANG_HYTTE_URL?.replace(/\/+$/, '') || undefined,
    hytteKey: env.KLANG_HYTTE_KEY || undefined,
    aloneMs: aleneMs(env.KLANG_CLUSTER_ALENE_SEK, peers.length),
  };
}

/** Ventetid før et sted tar over alene: KLANG_CLUSTER_ALENE_SEK, ellers 60 s med to steder og 180 s med flere. */
export function aleneMs(sek: string | undefined, steder: number): number {
  const n = Number(sek);
  if (sek?.trim() && Number.isFinite(n)) return Math.max(20, Math.round(n)) * 1000;
  return steder <= 2 ? 60_000 : 180_000;
}
