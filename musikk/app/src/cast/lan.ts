import { api } from '../api';
import type { Output, Track } from '../types';
import { browse, udpLyrion, LAN_SOK } from '../../modules/klang-lan';
import { LokalLyrion, LYRION_MDNS, SKJOLD_MDNS, utgangerPaNettet } from './lanLogikk';

// «På dette nettet»: Skjold-enhetene og Lyrion-spillerne der telefonen er (også borte fra hjemmet), som Cast og
// Spotify Connect. Appen finner dem selv (klang-lan: Bonjour/mDNS, og Lyrions UDP-oppdagelse på Android) og styrer
// Lyrion direkte. Lyden hentes fra Musikk-serveren med lydtoken, på adressen appen selv bruker til serveren.
export { LAN_SOK };

const lokal = new LokalLyrion((u, init) => fetch(u, init));
let cache: { at: number; list: Output[] } | null = null;
let leter: Promise<Output[]> | null = null;

/** Let på nettet telefonen er på (hurtiglagret i 20 sekunder). Tom liste i nettleseren. */
export function finnPaNettet(): Promise<Output[]> {
  if (!LAN_SOK) return Promise.resolve([]);
  if (cache && Date.now() - cache.at < 20_000) return Promise.resolve(cache.list);
  leter ??= (async () => {
    const [tjenester, udp] = await Promise.all([browse([SKJOLD_MDNS, LYRION_MDNS], 2500), udpLyrion(1500)]);
    const list = await utgangerPaNettet((u, init) => fetch(u, init), tjenester, udp);
    cache = { at: Date.now(), list };
    return list;
  })().catch(() => [] as Output[]).finally(() => { leter = null; });
  return leter;
}

/** Lydadressene: relativ sti fra serveren + adressen appen bruker nå (den virker fra nettet appen er på). */
async function lydadresser(tracks: Track[]) {
  const r = await api.lydadresser(tracks);
  const base = api.serverUrl.replace(/\/+$/, '');
  return r.items.map((it) => ({ url: it.path && base ? `${base}${it.path}` : it.url, title: it.title }));
}

export const lanOut = {
  play: async (id: string, q: Track[], i: number, pos = 0): Promise<{ base?: number }> => {
    const start = Math.max(0, Math.min(i, q.length - 1));
    const items = await lydadresser(q.slice(start, start + 300));
    await lokal.playQueue(id, items, pos);
    return { base: start };
  },
  add: async (id: string, t: Track, next: boolean) => {
    const [item] = await lydadresser([t]);
    if (item) await lokal.add(id, item, next);
  },
  control: (id: string, action: string, value?: number) => lokal.control(id, action, value),
  status: (id: string) => lokal.status(id),
};
