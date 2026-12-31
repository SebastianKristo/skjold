import { ApiError, type DriveClient } from './core/client';
import { entry } from './core/normalize';
import { joinPath } from './core/paths';

export async function nyMappe(client: DriveClient, dir: string, name: string) {
  const path = joinPath(dir, name);
  try {
    return entry(await client.req('/api/files/folder', { method: 'POST', body: { path, conflict: 'rename' } }));
  } catch (error) {
    // Eldre servere og demoen svarer 409. Bekreft navnekollisjon før vi prøver igjen.
    if (!(error instanceof ApiError && error.status === 409)) throw error;
    const taken = new Set((await client.list(dir)).entries.map(e => e.name));
    if (!taken.has(name)) throw error;
    const stem = name.replace(/ \([1-9]\d*\)$/, '');
    let i = 1;
    while (taken.has(`${stem} (${i})`)) i++;
    return client.mkdir(joinPath(dir, `${stem} (${i})`));
  }
}
