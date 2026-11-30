import { useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../../../../src/api';
import { useSidebarLayout } from '../../../../src/components/layout';
import { PersonCircle } from '../../../../src/components/Tiles';
import { Chip, Empty, ErrorView, Header, Loading, Page } from '../../../../src/components/ui';
import { plural } from '../../../../src/format';
import { useQuery } from '../../../../src/hooks';

/** Personer: alle ansiktene serveren har kjent igjen. Trykk for å gi navn, slå sammen eller skjule. */
export default function People() {
  const q = useQuery(() => api.people(), []);
  // ?skjulte=1 (fra Innstillinger → Personvern) viser de skjulte personene.
  const { skjulte } = useLocalSearchParams<{ skjulte?: string }>();
  const [hidden, setHidden] = useState(skjulte === '1');
  const { width } = useWindowDimensions();
  const sidebar = useSidebarLayout();
  const avail = Math.min((sidebar ? width - 262 : width) - 32, 1100);
  const size = avail < 400 ? 84 : 104;
  const cols = Math.max(3, Math.floor(avail / (size + 22)));
  const list = (q.data ?? []).filter((p) => Boolean(p.isHidden) === hidden);
  const named = list.filter((p) => p.name).length;

  return (
    <View style={{ flex: 1 }}>
      <Header back title="Personer" kicker={q.data ? `${plural(named, 'med navn', 'med navn')} · ${list.length - named} uten` : undefined} right={<Chip label="Skjulte" icon="eyeOff" active={hidden} onPress={() => setHidden((v) => !v)} onClear={() => setHidden(false)} />} />
      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : !list.length ? (
        <Empty icon="people" title={hidden ? 'Ingen skjulte personer' : 'Ingen personer ennå'} text={hidden ? undefined : 'Når serveren har funnet ansikter i bildene, samles de her.'} />
      ) : (
        <Page maxWidth={1132}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 18, justifyContent: 'flex-start' }}>
            {list.map((p) => (
              <View key={p.id} style={{ width: avail / cols, alignItems: 'center' }}>
                <PersonCircle person={p} size={size} onPress={() => router.push(`/personer/${encodeURIComponent(p.id)}` as never)} />
              </View>
            ))}
          </View>
        </Page>
      )}
    </View>
  );
}
