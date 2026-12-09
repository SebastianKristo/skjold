/**
 * Synk av lyttehistorikken mellom Skjold Musikk og Podme (begge veier).
 *
 * - Inn: fremdriften Podme sender med episodene (episodelista, «Fortsett å lytte», feeden) lagres her når den
 *   er nyere enn det vi har (playInfoUpdatedAt mot vårt updated_at). Da vises det du har hørt i Podme-appen.
 * - Ut: det du hører her sendes til Podme med en gang. Feiler det, står raden som «ikke sendt» og prøves igjen
 *   ved neste synk (når podkastsiden åpnes eller via POST /api/podme/sync).
 *
 * Lokalt er databasen fasiten: svarene til appen bygges fra den etter at Podme-fremdriften er tatt inn.
 */
import type { Db, EpisodeProgress } from './db.js';
import { PODME_PREFIX, PodmeError, podmeEpisodeId, type PodmeClient, type PodmeProgress } from './podme.js';

/** Ta inn fremdriften fra Podme-episoder. Gir antallet som ble oppdatert her. */
export function importPodmeProgress(db: Db, userId: number, episodes: { guid: string; feedUrl: string; progress: PodmeProgress | null }[]): number {
  let n = 0;
  for (const e of episodes) if (e.progress && db.importPodcastProgress(userId, e.guid, e.feedUrl, e.progress)) n++;
  return n;
}

/** Send én fremdrift til Podme og merk den som sendt. */
export async function pushPodmeProgress(db: Db, pm: PodmeClient, userId: number, p: { guid: string; feedUrl: string } & EpisodeProgress): Promise<void> {
  const id = podmeEpisodeId(p.guid);
  if (!Number.isFinite(id)) return db.markPodcastProgressSynced(userId, p.guid, p.updatedAt);
  try {
    // Hørt ferdig → «completed». Ellers sendes plassen, og «uncompleted» hvis den er satt tilbake til start.
    await pm.saveProgress(id, p.positionSec, p.completed ? true : p.positionSec < 1 ? false : undefined);
  } catch (err) {
    // Finnes ikke lenger hos Podme: ikke prøv igjen.
    if (err instanceof PodmeError && err.status === 404) return db.markPodcastProgressSynced(userId, p.guid, p.updatedAt);
    throw err;
  }
  db.markPodcastProgressSynced(userId, p.guid, p.updatedAt);
}

/** Send det som ikke kom fram til Podme tidligere. Gir antallet som ble sendt. */
export async function pushPendingPodme(db: Db, pm: PodmeClient, userId: number, limit = 10): Promise<number> {
  let n = 0;
  for (const p of db.unsyncedPodcastProgress(userId, PODME_PREFIX, limit)) {
    try {
      await pushPodmeProgress(db, pm, userId, p);
      n++;
    } catch {
      // Podme svarer ikke nå; neste synk prøver igjen.
      break;
    }
  }
  return n;
}
