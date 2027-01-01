import { varmOmslag } from './omslagslast';
import { api, ApiError } from './api';
import { bibliotekLager } from './hooks';
import { offline } from './offline';
import { harHjem } from './utenServer';
import type { HomeResponse } from './types';

export async function hentHjem() {
  const svar = await api.home();
  if (!harHjem(svar)) throw new ApiError(502, 'Serveren ga et ufullstendig svar.');
  return svar;
}

// Bruk samme kontolager, bildeidentitet og forespørsel som Hjem.
export function forberedHjem(versjon: number) {
  const { cache } = bibliotekLager(versjon);
  const lagret = cache.les<HomeResponse>('home');
  const jobb = cache.hent('home', hentHjem, api.serverUrl, true);
  void jobb.catch(() => undefined); // Hjem håndterer feil og nytt forsøk.
  if (!Array.isArray(lagret?.quickTracks)) return;
  const sett = new Set<string>();
  for (const spor of lagret.quickTracks.slice(0, 6)) {
    if (!spor?.coverId) continue;
    const uri = offline.localCover(spor.coverId) ?? api.coverUrl(spor.coverId, 300);
    if (!uri || sett.has(uri)) continue;
    sett.add(uri);
    void varmOmslag(uri);
  }
}
