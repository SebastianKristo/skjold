import { View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { api } from '../../../src/api';
import { prompt } from '../../../src/components/Dialog';
import { useSidebarLayout } from '../../../src/components/layout';
import { CoverTile } from '../../../src/components/Tiles';
import { Button, Empty, ErrorView, Header, Loading, Page } from '../../../src/components/ui';
import { plural } from '../../../src/format';
import { useQuery } from '../../../src/hooks';
import { toast } from '../../../src/store';

/** Album-fanen: albumene dine og de som er delt med deg. */
export default function Albums() {
  const q = useQuery(() => api.albums(), []);
  const { width } = useWindowDimensions();
  const sidebar = useSidebarLayout();
  const avail = Math.min((sidebar ? width - 262 : width) - 32, 1100);
  const cols = Math.max(2, Math.floor(avail / 190));
  const tileW = (avail - (cols - 1) * 14) / cols;

  const create = async () => {
    const name = await prompt('Nytt album', { placeholder: 'Navn på albumet', ok: 'Lag album' });
    if (!name) return;
    try {
      const a = await api.createAlbum(name);
      router.push(`/album/${encodeURIComponent(a.id)}` as never);
    } catch (e) { toast((e as Error).message); }
  };

  return (
    <View style={{ flex: 1 }}>
      <Header title="Album" right={<Button title="Nytt album" icon="plus" small onPress={create} />} />
      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : !q.data?.length ? (
        <Empty icon="album" title="Ingen album ennå" text="Samle bilder fra en tur, en fest eller et prosjekt i et album, og del det med andre.">
          <Button title="Lag det første albumet" icon="plus" onPress={create} style={{ marginTop: 8 }} />
        </Empty>
      ) : (
        <Page maxWidth={1132}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, paddingTop: 4 }}>
            {q.data.map((a) => (
              <CoverTile
                key={a.id}
                cover={a.coverAssetId}
                title={a.name}
                subtitle={`${plural(a.count, 'bilde', 'bilder')}${a.shared ? '  ·  delt' : ''}`}
                width={tileW}
                icon="album"
                onPress={() => router.push(`/album/${encodeURIComponent(a.id)}` as never)}
              />
            ))}
          </View>
        </Page>
      )}
    </View>
  );
}
