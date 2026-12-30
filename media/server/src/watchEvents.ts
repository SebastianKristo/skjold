/**
 * Endringer i visningsstatus (sett / ikke sett / hvor langt du har kommet) som andre deler av serveren vil vite om.
 * Plex-synken (plex/sync.ts) lytter og sender endringen til Plex med en gang. Lytterne må aldri stoppe avspillingen:
 * feil fanges her.
 */
export type WatchReason = 'stop' | 'played' | 'unplayed' | 'progress' | 'plex-import' | 'jf-import';
type Listener = (userId: string, itemId: string, reason: WatchReason) => void;

const listeners = new Set<Listener>();

export function onWatchChange(fn: Listener) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function emitWatchChange(userId: string, itemId: string, reason: WatchReason) {
  for (const fn of listeners) {
    try {
      fn(userId, itemId, reason);
    } catch {
      /* lytteren skal ikke stoppe avspillingen */
    }
  }
}
