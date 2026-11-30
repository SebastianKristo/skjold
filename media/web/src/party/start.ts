// «Se sammen» entry points shared by the card menu, the detail page and the «Se sammen» page.
import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/endpoints';
import { party, type PartyMode } from '../api/party';
import type { ItemSummary } from '../api/types';
import { useToast } from '../components/Toast';
import { errorMessage } from '../utils/hooks';
import { applyRoom, getActiveParty, setActiveParty } from './store';

/** Make `code` the tab's room; leave the previous one (one room at a time). */
export function enterRoom(code: string) {
  const prev = getActiveParty();
  if (prev && prev !== code) party.leave(prev).catch(() => undefined);
  setActiveParty(code);
}

/** Film / episode to watch for a card: shows and seasons use their next episode. */
export async function playableFor(item: Pick<ItemSummary, 'id' | 'type'>): Promise<string | null> {
  if (item.type === 'movie' || item.type === 'episode') return item.id;
  const d = await api.item(item.id);
  if (d.nextUp) return d.nextUp.id;
  const eps = (await api.children(item.id)).filter((x) => x.type === 'episode');
  return eps[0]?.id ?? null;
}

/** Open a new room (optionally with a title) and go to it. */
export function useStartParty() {
  const navigate = useNavigate();
  const notify = useToast();
  return useCallback(
    async (opts: { item?: Pick<ItemSummary, 'id' | 'type'> | null; mode?: PartyMode } = {}) => {
      try {
        const itemId = opts.item ? await playableFor(opts.item) : null;
        if (opts.item && !itemId) return notify('Fant ingen episode å se', 'error');
        const room = await party.create(opts.mode ?? 'host', itemId);
        applyRoom(room.code, room);
        enterRoom(room.code);
        navigate(`/se-sammen/${room.code}`);
      } catch (e) {
        notify(errorMessage(e), 'error');
      }
    },
    [navigate, notify],
  );
}
