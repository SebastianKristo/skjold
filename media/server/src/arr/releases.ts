import { randomUUID } from 'node:crypto';
import { badRequest, HttpError } from '../util/misc.js';
import { arr, arrConfigured, type ArrKind } from './client.js';
import { seriesEpisodes } from './catalog.js';
import { addMovie, addShow } from './requests.js';

// Indekserens GUID kan inneholde en privat URL. Klienten får bare et kortvarig valg.
interface Choice {
  owner: string; kind: ArrKind; guid: string; indexerId: number; expires: number;
}
const choices = new Map<string, Choice>();
interface Release {
  guid: string; indexerId: number; title: string; indexer: string; protocol: string;
  languages?: { name?: string }[];
  size: number; seeders?: number; leechers?: number; approved?: boolean;
  quality?: { quality?: { name?: string } }; rejected?: boolean;
}

export function presentReleases(owner: string, kind: ArrKind, results: Release[]) {
  for (const [id, choice] of choices) if (choice.expires <= Date.now()) choices.delete(id);
  return results.filter(r => r.guid && r.indexerId > 0 && r.title).slice(0, 200).map(r => {
    const id = randomUUID();
    const rejected = !!r.rejected || r.approved === false;
    if (!rejected) {
      if (choices.size >= 4000) choices.delete(choices.keys().next().value!);
      choices.set(id, { owner, kind, guid: r.guid, indexerId: r.indexerId, expires: Date.now() + 300_000 });
    }
    return { id, title: r.title, indexer: r.indexer, protocol: r.protocol, size: r.size,
      languages: (r.languages ?? []).flatMap(l => l?.name && l.name !== 'Unknown' ? [l.name] : []),
      quality: r.quality?.quality?.name, seeders: r.seeders, leechers: r.leechers, rejected };
  });
}

export async function grab(owner: string, id: string) {
  const choice = choices.get(id);
  if (!choice || choice.owner !== owner || choice.expires <= Date.now()) {
    throw new HttpError(409, 'Valget er ikke tilgjengelig. Søk på nytt.');
  }
  choices.delete(id);
  const { kind, indexerId, guid } = choice;
  await arr(kind, 'POST', '/api/v3/release', { body: { indexerId, guid } })
    .catch(() => { throw new HttpError(502, 'Utgivelsen ble ikke bekreftet. Sjekk køen før du prøver igjen.'); });
  return { ok: true };
}

export async function releases(owner: string, body: Record<string, unknown>) {
  const { kind, externalId, season, episode } = body;
  if ((kind !== 'radarr' && kind !== 'sonarr') || typeof externalId !== 'number' ||
      !Number.isSafeInteger(externalId) || externalId <= 0) throw badRequest('Ugyldig tittel');
  if (!arrConfigured(kind)) throw new HttpError(409, 'Nedlasteren er ikke satt opp');
  let query: Record<string, number>;
  if (kind === 'radarr') {
    if (season != null || episode != null) throw badRequest('Filmer har ikke sesonger');
    query = { movieId: (await addMovie(externalId, false)).id };
  } else {
    if (typeof season !== 'number' || !Number.isSafeInteger(season) || season < 0 ||
        (episode != null && (typeof episode !== 'number' || !Number.isSafeInteger(episode) || episode < 1))) {
      throw badRequest('Velg en sesong eller episode');
    }
    const series = await addShow(externalId, 'none');
    query = { seriesId: series.id, seasonNumber: season };
    if (episode != null) {
      const episodes = await seriesEpisodes(series.id, true);
      const ep = episodes.find(e => e.seasonNumber === season && e.episodeNumber === episode);
      if (!ep?.id) throw new HttpError(409, 'Sonarr har ikke hentet episoden ennå. Prøv igjen om litt.');
      query = { episodeId: ep.id };
    }
  }
  const results = await arr<Release[]>(kind, 'GET', '/api/v3/release', { query, timeoutMs: 55_000 });
  return presentReleases(owner, kind, results);
}
