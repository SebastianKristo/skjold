import { T } from '../components/ui';
import type { Qr } from './logikk';

export function QrSkanner(_props: { hjem?: boolean; funnet: (qr: Qr) => void }) {
  return <T>Bruk kameraet i mobilappen, eller velg Manuelt og lim inn QR-teksten.</T>;
}
