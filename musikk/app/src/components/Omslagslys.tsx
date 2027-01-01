import { memo } from 'react';
import { useReduceMotion } from '../motion';
import { usePlayerValue } from '../player';
import { Backdrop } from './Backdrop';

// La bildevisningen beholde forrige omslag til det neste er klart.
const overgang = { duration: 850, timing: 'ease-in-out', effect: 'cross-dissolve' } as const;

/** Fargene fra omslaget til sangen som spilles, øverst på siden. Uten sang er bakgrunnen som før. */
export const Omslagslys = memo(function Omslagslys() {
  const rolig = useReduceMotion();
  const coverId = usePlayerValue((s) => s.queue[s.index]?.coverId);
  const seed = usePlayerValue((s) => { const t = s.queue[s.index]; return t?.albumId ?? t?.id; });
  return seed ? <Backdrop coverId={coverId} seed={seed} height={420} overgang={rolig ? 0 : overgang} /> : null;
});
