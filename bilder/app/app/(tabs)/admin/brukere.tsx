import { View } from 'react-native';
import { api } from '../../../src/api';
import { choose } from '../../../src/components/Dialog';
import { Card, ErrorView, Header, Loading, Page, Row, T } from '../../../src/components/ui';
import { useQuery } from '../../../src/hooks';
import { UserAvatar } from '../../../src/components/SkjoldRing';
import { toast } from '../../../src/store';
import { colors } from '../../../src/theme';

/** Brukerne på serveren. Brukere med Skjold-konto kommer fra Skjold Cloud når serveren deles der. */
export default function Users() {
  const q = useQuery(() => api.users(), []);
  const edit = async (id: string, name: string) => {
    if (id === api.user?.id) { toast('Du kan ikke endre din egen rolle.'); return; }
    const role = await choose(name, [
      { value: 'admin', label: 'Administrator', icon: 'server', subtitle: 'Kan se jobber, biblioteker, brukere og importere' },
      { value: 'user', label: 'Vanlig bruker', icon: 'person' },
    ]);
    if (!role) return;
    try { await api.updateUser(id, { role }); q.reload(); } catch (e) { toast((e as Error).message); }
  };
  return (
    <View style={{ flex: 1 }}>
      <Header back title="Brukere" />
      <Page maxWidth={760}>
        {q.loading && !q.data ? <Loading /> : q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : (
          <Card>
            {(q.data ?? []).map((u, i) => (
              <Row
                key={u.id}
                left={<UserAvatar size={34} name={u.name} email={u.email} uri={u.avatarUrl} ring={u.skjold} background={colors.card} />}
                title={u.name || u.email}
                subtitle={[u.email, u.skjold ? 'Skjold-konto' : 'passord'].join('  ·  ')}
                onPress={() => edit(u.id, u.name || u.email)}
                last={i === (q.data?.length ?? 0) - 1}
                right={<T size={12} mono color={u.role === 'admin' ? colors.accent : colors.dim}>{u.role === 'admin' ? 'ADMIN' : 'BRUKER'}</T>}
              />
            ))}
          </Card>
        )}
        <T size={12.5} color={colors.dim} style={{ marginTop: 14, marginHorizontal: 4, lineHeight: 19 }}>
          Nye brukere kommer inn med «Logg inn med Skjold» når du deler serveren i Skjold Cloud (Koblede servere → Del med …).
        </T>
      </Page>
    </View>
  );
}
