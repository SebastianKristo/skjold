import { StyleSheet, View } from 'react-native';
import { api } from '../../../../src/api';
import { Button, Card, ErrorView, Header, Loading, Page, Progress, T } from '../../../../src/components/ui';
import { count } from '../../../../src/format';
import { useInterval, useQuery } from '../../../../src/hooks';
import { toast } from '../../../../src/store';
import { colors } from '../../../../src/theme';

const NAMES: Record<string, string> = {
  thumbnail: 'Miniatyrer', 'face-cluster': 'Personer (gruppering)', 'library-scan': 'Skanning av biblioteker', thumbs: 'Miniatyrer', thumb: 'Miniatyrer', thumbnails: 'Miniatyrer', metadata: 'Metadata (EXIF og GPS)', faces: 'Ansikter',
  objects: 'Ting (objekter)', clip: 'Smart søk (CLIP)', video: 'Videobilder', transcode: 'Omkoding av video', live: 'Levende bilder', people: 'Personer (gruppering)', library: 'Biblioteker',
};
const COUNTS: Record<string, string> = { pending: 'venter', running: 'i gang', waiting: 'venter', active: 'i gang', failed: 'feilet', done: 'ferdig', completed: 'ferdig', delayed: 'utsatt' };

/** Jobbstatus: køene på serveren, med knapper for å kjøre det som mangler eller alt på nytt. */
export default function Jobs() {
  const q = useQuery(() => api.jobs(), []);
  useInterval(() => q.reload(), 4000);
  const run = async (type: string, what: 'missing' | 'all') => {
    try { await api.runJob(type, what); toast(what === 'all' ? 'Kjører alt på nytt' : 'Kjører det som mangler'); q.reload(); } catch (e) { toast((e as Error).message); }
  };
  return (
    <View style={{ flex: 1 }}>
      <Header back title="Jobber" />
      {q.loading && !q.data ? <Loading /> : q.error && !q.data ? <ErrorView message={q.error} onRetry={q.reload} /> : (
        <Page maxWidth={760}>
          <View style={{ gap: 12 }}>
            {(q.data ?? []).map((j) => {
              const c = j.counts;
              const done = c.done ?? c.completed ?? 0;
              const total = done + (c.waiting ?? c.pending ?? 0) + (c.active ?? c.running ?? 0) + (c.failed ?? 0);
              return (
                <Card key={j.type} style={{ padding: 16, gap: 10 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={[s.dot, { backgroundColor: c.active || c.running ? colors.gold : c.failed ? colors.danger : colors.ok }]} />
                    <T weight="semibold" size={15.5} style={{ flex: 1 }}>{NAMES[j.type] ?? j.type}</T>
                    <Button title="Mangler" small variant="secondary" onPress={() => run(j.type, 'missing')} />
                    <Button title="Alle" small variant="ghost" onPress={() => run(j.type, 'all')} />
                  </View>
                  {total && done ? <Progress value={done / total} /> : null}
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
                    {Object.entries(c).map(([k, v]) => (
                      <T key={k} size={12.5} mono color={k === 'failed' && v ? colors.danger : colors.dim}>{count(v)} {COUNTS[k] ?? k}</T>
                    ))}
                  </View>
                </Card>
              );
            })}
          </View>
        </Page>
      )}
    </View>
  );
}

const s = StyleSheet.create({ dot: { width: 9, height: 9, borderRadius: 5 } });
