import { View } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../../../src/api';
import { useFoldLayout, useSidebarLayout } from '../../../src/components/layout';
import { FileBrowser } from '../../../src/components/FileBrowser';
import { Icon } from '../../../src/components/Icon';
import { Card, ErrorView, Header, Loading, Page, T } from '../../../src/components/ui';
import { LABELS } from '../../../src/core/color';
import type { LabelKey } from '../../../src/core/types';
import { useQuery } from '../../../src/hooks';
import { colors, tint } from '../../../src/theme';

/** Etiketter: de fem fargene med antall, og alt med en etikett (`/etiketter?label=rod`). */
export default function Labels() {
  const p = useLocalSearchParams<{ label?: string }>();
  const fold = useFoldLayout();
  const wide = useSidebarLayout(); // sidepanelet eller sidestolpen vises (bred iPad, nettbrett og web)
  const key = LABELS.find((l) => l.key === p.label)?.key ?? null;
  if (key) return <LabelList k={key} />;
  return <Overview back={!wide || fold} />;
}

function Overview({ back }: { back: boolean }) {
  const q = useQuery(() => api.client.labels(), []);
  return (
    <View style={{ flex: 1 }}>
      <Header title="Etiketter" back={back} />
      {q.error && !q.data ? <ErrorView message={q.error} onRetry={q.reload} /> : !q.data ? <Loading /> : (
        <Page>
          <T size={13.5} color={colors.dim} style={{ marginBottom: 14, lineHeight: 20 }}>Gi filer og mapper en farge fra ⋯ eller ved flervalg. Her finner du alt med samme etikett, også det som er delt med deg.</T>
          <Card>
            {LABELS.map((l, i) => {
              const n = q.data!.find((x) => x.key === l.key)?.count ?? 0;
              return (
                <Pressable key={l.key} onPress={() => router.push({ pathname: '/etiketter', params: { label: l.key } })} accessibilityRole="button" accessibilityLabel={`${l.name}: ${n}`}
                  style={(x) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, minHeight: 58, borderBottomWidth: i === LABELS.length - 1 ? 0 : 1, borderBottomColor: colors.line }, x.pressed && { backgroundColor: colors.card2 }]}>
                  <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: tint(l.color, 0.2), alignItems: 'center', justifyContent: 'center' }}>
                    <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: l.color }} />
                  </View>
                  <T size={15} weight="medium" style={{ flex: 1 }}>{l.name}</T>
                  <T size={13} mono color={colors.dim}>{n}</T>
                  <Icon name="chevronRight" size={18} color={colors.faint} />
                </Pressable>
              );
            })}
          </Card>
        </Page>
      )}
    </View>
  );
}

function LabelList({ k }: { k: LabelKey }) {
  const l = LABELS.find((x) => x.key === k)!;
  return (
    <FileBrowser
      title={l.name}
      kicker="Etikett"
      back
      load={() => api.client.search('', undefined, { label: k, source: 'all' })}
      deps={[k]}
      showPath
      filters={false}
      empty={{ icon: 'tag', title: `Ingenting med «${l.name}»`, text: 'Trykk ⋯ på en fil eller mappe og velg en etikett.' }}
    />
  );
}
