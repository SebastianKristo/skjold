import { spillerAllerede } from './hjemValg';
import { åpneSpiller } from './nav';
import { player } from './player';
import type { Track } from './types';

export function spillFraHjem(spor: Track[], indeks: number) {
  const { playing, queue, index } = player.state;
  const valgt = spor[indeks];
  const aktiv = queue[index];
  if (spillerAllerede(playing, aktiv, valgt)) {
    åpneSpiller();
    return;
  }
  return player.playList(spor, indeks);
}
