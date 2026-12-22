import { Platform, ScrollView, View, useWindowDimensions } from 'react-native';
import { ipadOppsettMulig, useBottomInset, useSidebarLayout, useSidepanelPlass } from '../../../src/components/layout';
import { MemoryCard, useMemories } from '../../../src/components/Memories';
import { Empty, ErrorView, Header, Loading } from '../../../src/components/ui';

/** Alle minnene som store kort: høydepunktene og «n år siden». */
export default function MemoriesScreen() {
  const q = useMemories();
  const { width } = useWindowDimensions();
  const sidebar = useSidebarLayout();
  const plass = useSidepanelPlass();
  const bottom = useBottomInset();
  // iPad: sidepanelet sier selv hvor mye plass det tar. Web og Android: den faste sidemenyen.
  if (Platform.OS === 'web' && q.data?.length) return <section className="m3 bside">
    <h1>Minner</h1><div className="covers">{q.data.map((m,i) =>
      <MemoryCard key={i} m={m} liste={q.data!} index={i}/>)}</div>
  </section>;
  const avail = Math.min((plass || ipadOppsettMulig ? width - plass : sidebar ? width - 318 : width) - 32, Platform.OS === 'web' ? width : 1100);
  const cols = Math.max(2, Math.floor(avail / 230));
  const w = (avail - (cols - 1) * 12) / cols;
  return (
    <View style={{ flex: 1 }}>
      <Header back title="Minner" />
      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : !q.data?.length ? (
        <Empty icon="sparkle" title="Ingen minner i dag" text="Her dukker høydepunkter og bilder fra samme dag tidligere år opp." />
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: bottom + 24, flexDirection: 'row', flexWrap: 'wrap', gap: 12, maxWidth: Platform.OS === 'web' ? undefined : 1132 }}>
          {q.data.map((m, i) => <MemoryCard key={`${m.title}-${i}`} m={m} liste={q.data!} index={i} width={w} height={w * (Platform.OS === 'web' ? .8 : 1.36)} titleSize={w > 200 ? 21 : 18} />)}
        </ScrollView>
      )}
    </View>
  );
}
