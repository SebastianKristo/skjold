import { AdminSide } from '../../../../src/components/admin/Skjerm';
import { Biblioteker } from '../../../../src/components/admin/Biblioteker';

/** Eksterne biblioteker: mapper på serveren som skannes (skrivebeskyttet). */
export default function Libraries() {
  return <AdminSide tittel="Biblioteker" maxWidth={900}>{(w) => <Biblioteker bred={w >= 600} />}</AdminSide>;
}
