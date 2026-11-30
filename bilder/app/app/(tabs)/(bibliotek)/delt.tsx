import { View } from 'react-native';
import { shareUrl } from '../../../src/actions';
import { api } from '../../../src/api';
import { confirm } from '../../../src/components/Dialog';
import { Card, Empty, ErrorView, Header, IconButton, Loading, Page, Row } from '../../../src/components/ui';
import { plural, shortDate } from '../../../src/format';
import { useQuery } from '../../../src/hooks';
import { toast } from '../../../src/store';
import { colors } from '../../../src/theme';

/** Delte lenker: det du har delt, når lenken går ut, og om den har passord. */
export default function SharedLinks() {
  const q = useQuery(() => api.sharedLinks(), []);
  const remove = async (id: string) => {
    if (!(await confirm('Slette lenken?', 'De som har lenken, kommer ikke inn lenger.', { ok: 'Slett', danger: true }))) return;
    try { await api.deleteSharedLink(id); q.reload(); } catch (e) { toast((e as Error).message); }
  };
  return (
    <View style={{ flex: 1 }}>
      <Header back title="Delte lenker" />
      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : !q.data?.length ? (
        <Empty icon="link" title="Ingen delte lenker" text="Del et album eller noen bilder, så dukker lenken opp her." />
      ) : (
        <Page maxWidth={760}>
          <Card>
            {q.data.map((l, i) => (
              <Row
                key={l.id}
                icon={l.albumId ? 'album' : 'image'}
                title={l.albumName ?? (l.albumId ? 'Album' : plural(l.assetIds?.length ?? 0, 'bilde', 'bilder'))}
                subtitle={[api.shareUrl(l).replace(/^https?:\/\//, ''), l.expiresAt ? `går ut ${shortDate(l.expiresAt)}` : 'går ikke ut', l.hasPassword ? 'passord' : null, l.allowDownload ? null : 'uten nedlasting'].filter(Boolean).join('  ·  ')}
                last={i === q.data!.length - 1}
                right={
                  <View style={{ flexDirection: 'row' }}>
                    <IconButton icon="share" label="Del lenken" onPress={() => void shareUrl(api.shareUrl(l))} />
                    <IconButton icon="trash" label="Slett lenken" color={colors.danger} onPress={() => remove(l.id)} />
                  </View>
                }
              />
            ))}
          </Card>
        </Page>
      )}
    </View>
  );
}
