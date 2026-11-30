import { View } from 'react-native';
import { router } from 'expo-router';
import { api } from '../../src/api';
import { MeAvatar } from '../../src/components/SkjoldRing';
import { StorageMeter } from '../../src/components/StorageMeter';
import { Card, Header, Kicker, Page, Row, T } from '../../src/components/ui';
import { useApiVersion } from '../../src/hooks';
import { offlineSupported, useOffline } from '../../src/offline';
import { colors } from '../../src/theme';

/** «Meg» på telefonen: profilen, lagringen og resten av sidene fra sidestolpen. */
export default function Me() {
  useApiVersion();
  const off = useOffline();
  const u = api.user;
  return (
    <View style={{ flex: 1 }}>
      <Header title="Meg" />
      <Page>
        <View style={{ alignItems: 'center', paddingVertical: 12, gap: 10 }}>
          <MeAvatar size={96} />
          <T size={20} weight="semibold">{u?.name || u?.username}</T>
          <T size={13} color={colors.dim} mono>{u?.email || u?.username}</T>
        </View>
        <Card style={{ padding: 16, marginTop: 12, gap: 10 }}>
          <Kicker>Lagring</Kicker>
          <StorageMeter />
        </Card>
        <Card style={{ marginTop: 16 }}>
          <Row icon="bell" title="Aktivitet" onPress={() => router.push('/aktivitet')} />
          <Row icon="star" title="Stjernemerket" onPress={() => router.push('/stjernemerket')} />
          {offlineSupported ? <Row icon="offline" title="Offline" subtitle={off.pins.length ? `${Object.keys(off.files).length} filer på enheten` : undefined} onPress={() => router.push('/offline')} /> : null}
          <Row icon="trash" title="Papirkurv" onPress={() => router.push('/papirkurv')} />
          <Row icon="settings" title="Innstillinger og konto" onPress={() => router.push('/innstillinger')} last />
        </Card>
      </Page>
    </View>
  );
}
