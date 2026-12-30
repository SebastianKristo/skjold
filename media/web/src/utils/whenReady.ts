/** Medie-motoren (Jellyfin) bruker gjerne 10–20 sekunder etter en omstart. Så lenge svarer serveren 503. */
export const READY_WAIT_MS = 60_000;

/** Kjør `load` til serveren er klar. Andre feil, og 503 etter `limit`, går videre. Stanser når `alive` er falsk. */
export async function whenReady<T>(load: () => Promise<T>, alive: () => boolean, onWait?: () => void, step = 1500, limit = READY_WAIT_MS): Promise<T> {
  for (let left = limit; ; left -= step) {
    try {
      return await load();
    } catch (e) {
      if ((e as { status?: number } | null)?.status !== 503 || left <= 0 || !alive()) throw e;
      onWait?.();
      await new Promise((done) => setTimeout(done, step));
    }
  }
}
