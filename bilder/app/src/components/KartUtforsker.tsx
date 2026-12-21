import type { Marker } from '../types';
import type { kartutsnitt } from '../minPosisjon';

export type KartValg = {
  markers: Marker[];
  maal: ReturnType<typeof kartutsnitt>;
  sentrer: () => void;
  leter: boolean;
};

// MapKit lastes kun av iOS-varianten.
export function KartUtforsker(_props: KartValg) { return null; }
