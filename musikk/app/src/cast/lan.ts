import { api } from '../api';
import type { Output, Track } from '../types';
import { browse, lanFetch, ssdp, udpLyrion, LAN_SOK } from '../../modules/klang-lan';
import { LokalLyrion, LYRION_MDNS, SKJOLD_MDNS, utgangerPaNettet } from './lanLogikk';
import { LokalDlna, dlnaUtganger, isLanDlna, tilDlnaElement } from './dlnaLan';

// «På dette nettet»: Skjold-enhetene, Lyrion-spillerne og DLNA-spillerne der telefonen eller Mac-en er (også borte
// fra hjemmet), som Cast og Spotify Connect. Appen finner dem selv (klang-lan: Bonjour/mDNS, Lyrions UDP-oppdagelse
// og SSDP på Android og Mac) og styrer dem direkte. Lyden hentes fra Musikk-serveren med lydtoken, på adressen appen selv
// bruker til serveren. I Mac-appen går kallene til enhetene via programmet (lanFetch), ellers rett fra appen.
export { LAN_SOK };

const lokal = new LokalLyrion(lanFetch);
const dlna = new LokalDlna(lanFetch);
let cache: { at: number; list: Output[] } | null = null;
let leter: Promise<Output[]> | null = null;

/** Let på nettet appen er på (hurtiglagret i 20 sekunder). Tom liste i en vanlig nettleser. */
export function finnPaNettet(): Promise<Output[]> {
  if (!LAN_SOK) return Promise.resolve([]);
  if (cache && Date.now() - cache.at < 20_000) return Promise.resolve(cache.list);
  leter ??= (async () => {
    const [tjenester, udp, steder] = await Promise.all([browse([SKJOLD_MDNS, LYRION_MDNS], 2500), udpLyrion(1500), ssdp(2500)]);
    const [lyrion, dlnaListe] = await Promise.all([
      utgangerPaNettet(lanFetch, tjenester, udp),
      steder.length ? dlnaUtganger(lanFetch, steder, dlna.beskrivelser).catch(() => [] as Output[]) : Promise.resolve([] as Output[]),
    ]);
    const list = [...lyrion, ...dlnaListe];
    cache = { at: Date.now(), list };
    return list;
  })().catch(() => [] as Output[]).finally(() => { leter = null; });
  return leter;
}

/** Lydadressene for Lyrion: relativ sti fra serveren + adressen appen bruker nå (den virker fra nettet appen er på). */
async function lydadresser(tracks: Track[]) {
  const r = await api.lydadresser(tracks);
  const base = api.serverUrl.replace(/\/+$/, '');
  return r.items.map((it) => ({ url: it.path && base ? `${base}${it.path}` : it.url, title: it.title }));
}

/** Lydadressene for en DLNA-spiller: formatet velges av serveren ut fra hva spilleren tar. */
async function dlnaAdresser(id: string, tracks: Track[]) {
  const sink = await dlna.formater(id).catch(() => [] as string[]);
  const r = await api.lydadresser(tracks, { sink });
  const base = api.serverUrl.replace(/\/+$/, '');
  return r.items.map((it) => tilDlnaElement(it, base));
}

export const lanOut = {
  play: async (id: string, q: Track[], i: number, pos = 0): Promise<{ base?: number }> => {
    const start = Math.max(0, Math.min(i, q.length - 1));
    const utvalg = q.slice(start, start + 300);
    if (isLanDlna(id)) await dlna.playQueue(id, await dlnaAdresser(id, utvalg), pos);
    else await lokal.playQueue(id, await lydadresser(utvalg), pos);
    return { base: start };
  },
  add: async (id: string, t: Track, next: boolean) => {
    if (isLanDlna(id)) {
      const [el] = await dlnaAdresser(id, [t]);
      if (el) await dlna.add(id, el, next);
      return;
    }
    const [item] = await lydadresser([t]);
    if (item) await lokal.add(id, item, next);
  },
  control: (id: string, action: string, value?: number) => (isLanDlna(id) ? dlna.control(id, action, value) : lokal.control(id, action, value)),
  status: (id: string) => (isLanDlna(id) ? dlna.status(id) : lokal.status(id)),
};
