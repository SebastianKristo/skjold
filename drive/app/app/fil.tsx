import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { seen, sendTo, toggleStar } from '../src/actions';
import { åpneDelArk } from '../src/components/DelArk';
import { showActions } from '../src/components/EntrySheet';
import { api } from '../src/api';
import { Medievisning } from '../src/components/Medievisning';
import { erMedium } from '../src/core/medievisning';
import { Preview } from '../src/components/Preview';
import { ErrorView, IconButton, Loading, T } from '../src/components/ui';
import { formatBytes, formatDate } from '../src/core/format';
import type { Entry } from '../src/core/types';
import { useQuery } from '../src/hooks';
import { localUri } from '../src/offline';
import { colors } from '../src/theme';
import { kanÅpnes, åpneIKontor } from '../src/kontor';

/** Forhåndsvisningen i full skjerm (`/fil?id=`). */
export default function FileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const cached = seen.get(String(id));
  const q = useQuery<Entry>(async () => {
    try { return await api.client.info({ id: String(id) }); } catch (e) {
      // Uten nett: bruk det vi vet om filen hvis den er lagret offline.
      if (cached && localUri(cached)) return cached;
      throw e;
    }
  }, [id]);
  const e = q.data ?? cached;
  // Filer på en ekstern disk (`disk:<id>:<sti>`) kan forhåndsvises og lastes ned, men ikke stjernemerkes eller deles.
  const mine = e && !e.id.startsWith('disk:') ? !e.owner || e.owner.id === api.user?.id : false;
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  if (e && erMedium(e)) return <Medievisning key={e.id} start={e} lukk={close} />;
  return (
    <View style={{ flex: 1, backgroundColor: colors.bgDeep }}>
      <View style={{ paddingTop: insets.top + 4, paddingHorizontal: 8, paddingBottom: 6, flexDirection: 'row', alignItems: 'center', gap: 2, borderBottomWidth: 1, borderBottomColor: colors.line, backgroundColor: colors.bg }}>
        <IconButton icon="close" label="Lukk" onPress={close} />
        <View style={{ flex: 1, minWidth: 0, paddingHorizontal: 4 }}>
          <T size={15} weight="semibold" numberOfLines={1}>{e?.name ?? ''}</T>
          {e ? <T size={11.5} color={colors.dim} numberOfLines={1}>{formatBytes(e.size)} · {formatDate(e.mtime)}{localUri(e) ? ' · offline' : ''}</T> : null}
        </View>
        {e && mine ? <IconButton icon={e.starred ? 'starFilled' : 'star'} label={e.starred ? 'Fjern stjerne' : 'Stjernemerk'} color={e.starred ? colors.gold : colors.text} onPress={() => void toggleStar(e).then(q.reload)} /> : null}
        {e && kanÅpnes(e) ? <IconButton icon="edit" label="Rediger i Skjold Kontor" color={colors.gold} onPress={() => void åpneIKontor(e)} /> : null}
        {e && mine ? <IconButton icon="link" label="Del" onPress={() => åpneDelArk(e)} /> : null}
        {e ? <IconButton icon="share" label="Send til" onPress={() => void sendTo(e)} /> : null}
        {e ? <IconButton icon="more" label="Mer" onPress={() => void showActions(e)} /> : null}
      </View>
      <View style={{ flex: 1, paddingBottom: insets.bottom }}>
        {e ? <Preview entry={e} /> : q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : <Loading />}
      </View>
    </View>
  );
}
