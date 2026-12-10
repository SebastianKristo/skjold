import { Screen } from '../../../src/components/Screen';
import { OpptakListe } from '../../../src/components/Opptak';

/** Opptak fra radio: pågående, planlagte og lagrede sanger (gruppert etter kategori). */
export default function Opptak() {
  return (
    <Screen title="Opptak" back>
      <OpptakListe />
    </Screen>
  );
}
