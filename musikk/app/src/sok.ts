import { Platform } from 'react-native';
import { api, ApiError } from './api';
import { egneSpor, sammeSang } from './egneSpor';
import { YUBAL_ENABLED } from './features';
import { logg } from './feilsok';
import { offline } from './offline';
import type { SearchResponse } from './types';
import { manglerServer } from './utenServer';
import { medReserve, sokYouTube } from './ytSok';
import { sporFraYt } from './telefonBibliotek';

/** Et tregt søk hos serveren er vanlig. Først etter dette søker telefonen selv. Var serveren nede sist, ventes det kort. */
const VENT_MS = 6000;
const VENT_NEDE_MS = 1500;

/** Søket i appen. Svarer ikke serveren, vises nedlastede sanger og treff fra YouTube Music. */
export function sok(q: string, remote: boolean): Promise<SearchResponse> {
  // Nettsiden kommer fra serveren, og nettleseren får ikke spørre YouTube direkte.
  if (Platform.OS === 'web' || api.demo) return api.search(q, remote);
  if (api.lokal) return sokUtenServer(q, remote);
  return medReserve({
    server: () => api.search(q, remote),
    nede: (e) => e instanceof ApiError && manglerServer(e.status),
    vent: api.utenServer ? VENT_NEDE_MS : VENT_MS,
    reserve: async () => {
      // Settes først: svarer serveren likevel mens vi søker, slår svaret det av igjen (api.ts).
      api.utenServer = true;
      logg('søk', 'serveren svarer ikke: telefonen søker selv');
      const tracks = egneSpor(q, offline.tracks());
      const treff = remote && YUBAL_ENABLED ? await sokYouTube(q).catch((e: unknown) => { if (tracks.length) return []; throw e; }) : [];
      if (!tracks.length && !treff.length && !(remote && YUBAL_ENABLED)) throw new Error('Ingenting lastet ned som passer');
      return { tracks, albums: [], artists: [], warnings: [], remote: treff.filter((t) => !tracks.some((s) => sammeSang(t, s))) };
    },
  });
}

/** Uten server: det du har lagret på telefonen, så sanger fra YouTube Music. Alle er vanlige sanger med full meny. */
async function sokUtenServer(q: string, remote: boolean): Promise<SearchResponse> {
  const egne = await api.search(q, false);
  const treff = remote ? await sokYouTube(q).catch((e: unknown) => { if (egne.tracks.length) return []; throw e; }) : [];
  const har = new Set(egne.tracks.map((t) => t.id));
  const nye = treff.flatMap((r) => sporFraYt(r) ?? []).filter((t) => !har.has(t.id));
  return { ...egne, tracks: [...egne.tracks, ...nye] };
}
