import { useLocalSearchParams } from 'expo-router';
import { hentOversikt } from '../../../../src/admin';
import { AdminSide } from '../../../../src/components/admin/Skjerm';
import { Tilkoblinger } from '../../../../src/components/admin/Tilkoblinger';
import { useQuery } from '../../../../src/hooks';

/** Tilkoblinger: Skjold Cloud, maskinlæringen, import fra Immich og bibliotekene. */
export default function Connections() {
  const { apne } = useLocalSearchParams<{ apne?: string }>();
  const o = useQuery(() => hentOversikt(), []);
  return (
    <AdminSide tittel="Tilkoblinger" maxWidth={820}>
      {() => <Tilkoblinger data={o.data} onEndret={o.reload} apne={apne === 'ml' ? 'ml' : 'cloud'} />}
    </AdminSide>
  );
}
