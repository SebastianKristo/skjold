import { memo } from 'react';
import { usePlayerValue } from '../player';
import { Backdrop } from './Backdrop';

/** Fargene fra omslaget til sangen som spilles, øverst på siden. Uten sang er bakgrunnen som før. */
export const Omslagslys = memo(function Omslagslys() {
  const coverId = usePlayerValue((s) => s.queue[s.index]?.coverId);
  const seed = usePlayerValue((s) => { const t = s.queue[s.index]; return t?.albumId ?? t?.id; });
  return seed ? <Backdrop coverId={coverId} seed={seed} height={420} /> : null;
});
