import { AdminSide } from '../../../../src/components/admin/Skjerm';
import { Brukere } from '../../../../src/components/admin/Brukere';

/** Brukerne på serveren (også på Administrasjon-siden). */
export default function Users() {
  return <AdminSide tittel="Brukere" maxWidth={1000}>{(w) => <Brukere bred={w >= 620} />}</AdminSide>;
}
