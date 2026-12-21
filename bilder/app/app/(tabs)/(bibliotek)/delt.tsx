import * as Clipboard from 'expo-clipboard';
import { useFold } from '../../../src/components/layout';
import { AssetImage } from '../../../src/components/Thumb';
import { T } from '../../../src/components/ui';
import { choose } from '../../../src/components/Dialog';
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
  const fold = useFold();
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
          {fold ? <>
            <T weight="semibold" size={17} style={{ marginVertical: 14 }}>{plural(q.data.length, 'lenke', 'lenker')}</T>
            <View style={{ borderRadius: 22, overflow: 'hidden', gap: 3 }}>
              {q.data.map(l => {
                const url = api.shareUrl(l);
                const cover = l.assetIds?.[0];
                return <View key={l.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 13, backgroundColor: colors.card }}>
                  <View style={{ width: 66, height: 66, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.card2 }}>
                    {cover ? <AssetImage id={cover} /> : <IconButton icon="album" label="Del albumlenke" onPress={() => void shareUrl(url)} />}
                  </View>
                  <View style={{ flex: 1 }}>
                    <T weight="semibold" numberOfLines={1}>{l.albumName || (l.albumId ? 'Album' : plural(l.assetIds?.length ?? 0, 'bilde', 'bilder'))}</T>
                    <T color={colors.dim} numberOfLines={1} size={12}>{url.split('/')[2]}/…{url.slice(-4)}</T>
                    <T color={colors.dim} size={12}>{[l.expiresAt ? 'Utløp ' + shortDate(l.expiresAt) : 'Ingen utløpsdato', l.hasPassword && 'Passord', !l.allowDownload && 'Uten nedlasting'].filter(Boolean).join(' · ')}</T>
                  </View>
                  <IconButton icon="copy" label="Kopier lenke" style={{ backgroundColor: '#57332c', borderRadius: 24 }} color="#ffc7bb" onPress={async () => {
                    try { await Clipboard.setStringAsync(url); toast('Lenken er kopiert'); } catch { toast('Kunne ikke kopiere lenken'); }
                  }} />
                  <IconButton icon="share" label="Del lenken" onPress={() => void shareUrl(url)} />
                  <IconButton icon="more" label="Flere valg" onPress={async () => {
                    if (await choose('Deling', [{ value: 'slett', icon: 'trash', label: 'Slett lenken' }])) await remove(l.id);
                  }} />
                </View>;
              })}
            </View>
          </> : <Card>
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
          </Card>}
        </Page>
      )}
    </View>
  );
}
