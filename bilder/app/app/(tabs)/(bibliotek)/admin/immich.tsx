import { AdminSide } from '../../../../src/components/admin/Skjerm';
import { Import } from '../../../../src/components/admin/Import';

/** Hent et eksisterende Immich-bibliotek, med det som allerede er sortert der. */
export default function ImmichImport() {
  return <AdminSide tittel="Import" maxWidth={900}>{(w) => <Import bred={w >= 600} />}</AdminSide>;
}
