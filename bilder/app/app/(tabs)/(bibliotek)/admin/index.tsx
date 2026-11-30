import { View } from 'react-native';
import { router } from 'expo-router';
import { api } from '../../../../src/api';
import { Card, Empty, Header, Page, Row } from '../../../../src/components/ui';
import { useApiVersion } from '../../../../src/hooks';

const go = (p: string) => () => router.push(p as never);

/** Administrasjon (bare for administratorer). */
export default function Admin() {
  useApiVersion();
  if (!api.isAdmin) {
    return <View style={{ flex: 1 }}><Header back title="Administrasjon" /><Empty icon="lock" title="Bare for administratorer" /></View>;
  }
  return (
    <View style={{ flex: 1 }}>
      <Header back title="Administrasjon" />
      <Page maxWidth={720}>
        <Card>
          <Row icon="activity" title="Jobber" subtitle="Miniatyrer, metadata, ansikter, ting, smart søk og video" onPress={go('/admin/jobber')} />
          <Row icon="library" title="Biblioteker" subtitle="Mapper på serveren som skannes" onPress={go('/admin/biblioteker')} />
          <Row icon="people" title="Brukere" onPress={go('/admin/brukere')} />
          <Row icon="import" title="Hent fra Immich" subtitle="Bilder, album, personer, favoritter og stikkord" onPress={go('/admin/immich')} />
          <Row icon="cloud" title="Skjold Cloud" subtitle="Koble serveren til Skjold-kontoen med nøkkel eller kode" onPress={go('/admin/cloud')} last />
        </Card>
      </Page>
    </View>
  );
}
