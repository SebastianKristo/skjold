// Avslag fra innlogging eller tilgangskontroll må fortsatt håndteres av appen.
export function manglerServer(status?: number) {
  return status === 0 || status === 408 || (status !== undefined && status >= 500 && status < 600);
}

export function lokaleLister<T extends { id: string }>(
  spor: T[], samlinger: { kind: string; id: string; name: string; coverId?: string; trackIds: string[] }[],
) {
  const ferdige = new Map(spor.map(t => [t.id, t]));
  return samlinger.filter(c => c.kind === 'playlist').map(c => ({
    ...c, tracks: c.trackIds.map(id => ferdige.get(id)).filter((t): t is T => t !== undefined),
  })).filter(c => c.tracks.length > 0);
}

/** Forrige innhold fra enheten vises bare når det er helt. Et halvt svar ville stoppet siden hver gang den åpnes. */
export function helSide(key: string, data: unknown) {
  if (key === 'home') return harHjem(data);
  if (key === 'playlists') return Array.isArray((data as { playlists?: unknown } | null)?.playlists);
  return true;
}

// Et mellomledd kan returnere en HTML-feilside med status 200 under serverbytte.
export function harHjem(svar: unknown) {
  if (!svar || typeof svar !== 'object') return false;
  const data = svar as Record<string, unknown>;
  return ['recentlyAdded', 'mostPlayed', 'random', 'playlists'].every(k => Array.isArray(data[k]));
}

const liste = (v: unknown) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);

/** Lister som mangler eller har hull, stopper ikke Hjem. Serveren kan være eldre eller nyere enn appen. */
export function ryddLister<T extends object>(svar: T | null | undefined, felter: readonly (keyof T & string)[]): T | undefined {
  if (!svar || typeof svar !== 'object') return undefined;
  const ut = { ...svar } as Record<string, unknown>;
  for (const f of felter) ut[f] = liste(ut[f]);
  return ut as T;
}
