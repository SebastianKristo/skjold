import { View } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import { api } from '../../../src/api';
import { useSidebarLayout } from '../../../src/components/layout';
import { openEntry } from '../../../src/actions';
import { FileIcon } from '../../../src/components/FileIcon';
import { Icon } from '../../../src/components/Icon';
import { UserAvatar } from '../../../src/components/SkjoldRing';
import { Card, Empty, ErrorView, Header, Loading, Page, T } from '../../../src/components/ui';
import { formatDate } from '../../../src/core/format';
import type { ActivityItem } from '../../../src/core/types';
import { useQuery } from '../../../src/hooks';
import { colors } from '../../../src/theme';

const folderName = (p: string | null) => {
  if (!p) return 'Min Drive';
  const dir = p.slice(0, p.lastIndexOf('/'));
  return dir ? dir.slice(dir.lastIndexOf('/') + 1) : 'Min Drive';
};

/** «Du lastet opp 5 filer i Ferie» osv. Samme tekster som i web-appen. */
export function describe(a: ActivityItem, meId?: string): string {
  const who = !a.actor || a.actor.id === meId ? 'Du' : a.actor.name;
  const what = a.count > 1 ? `${a.count} elementer` : `«${a.name}»`;
  switch (a.type) {
    case 'created': return `${who} lastet opp ${a.count > 1 ? `${a.count} filer` : what} i ${folderName(a.path)}`;
    case 'folder_created': return `${who} laget ${a.count > 1 ? `${a.count} mapper` : `mappa ${what}`} i ${folderName(a.path)}`;
    case 'edited': return `${who} endret ${what}`;
    case 'renamed': return `${who} ga ${what} nytt navn`;
    case 'moved': return `${who} flyttet ${what} til ${folderName(a.path)}`;
    case 'trashed': return `${who} la ${what} i papirkurven`;
    case 'shared_link': return `${who} laget en lenke til ${what}`;
    case 'shared_user': return `${who} delte ${what} med ${a.target?.name ?? 'en annen'}`;
    case 'shared_with_you': return `${who} delte ${what} med deg`;
  }
}

/** Aktivitet: det som har skjedd med filene dine, og det andre har delt med deg. */
export default function Activity() {
  const wide = useSidebarLayout(); // sidepanelet eller sidestolpen vises (bred iPad, nettbrett og web)
  const q = useQuery(() => api.client.activity(), []);
  return (
    <View style={{ flex: 1 }}>
      <Header title="Aktivitet" back={!wide} right={<Pressable onPress={q.reload} accessibilityLabel="Oppdater" hitSlop={10}><Icon name="refresh" size={22} color={colors.accent} /></Pressable>} />
      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : !q.data?.length ? (
        <Empty icon="bell" title="Du er à jour" text="Når du laster opp, endrer eller deler noe, eller noen deler noe med deg, kommer det her." />
      ) : (
        <Page>
          <Card>
            {q.data.map((a, i) => (
              <Pressable key={a.id} onPress={() => a.entry && openEntry(a.entry)} disabled={!a.entry}
                style={{ flexDirection: 'row', gap: 12, padding: 14, borderBottomWidth: i === q.data!.length - 1 ? 0 : 1, borderBottomColor: colors.line }}>
                <UserAvatar size={36} name={a.actor?.name ?? api.user?.name} uri={a.actor?.avatar_url ?? api.user?.avatar_url} ring={a.actor?.ring} />
                <View style={{ flex: 1, gap: 4 }}>
                  <T size={14.5}>{describe(a, api.user?.id)}</T>
                  <T size={11.5} color={colors.dim} mono>{formatDate(a.at)}</T>
                </View>
                {a.entry ? <FileIcon entry={a.entry} size={36} /> : null}
              </Pressable>
            ))}
          </Card>
        </Page>
      )}
    </View>
  );
}
