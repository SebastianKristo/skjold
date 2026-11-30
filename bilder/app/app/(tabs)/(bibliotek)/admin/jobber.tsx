import { AdminSide } from '../../../../src/components/admin/Skjerm';
import { Jobber } from '../../../../src/components/admin/Jobber';

/** Jobbene på serveren: fremdrift, kø og feil per type. */
export default function Jobs() {
  return <AdminSide tittel="Jobber" maxWidth={1000}>{(w) => <Jobber bred={w >= 640} />}</AdminSide>;
}
