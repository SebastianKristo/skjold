import { Platform, View } from 'react-native';
import { router } from 'expo-router';
import { api } from '../../src/api';
import { useBackupStatus } from '../../src/backup/engine';
import { Card, Header, Kicker, Page, Row } from '../../src/components/ui';
import { useApiVersion } from '../../src/hooks';

const go = (p: string) => () => router.navigate(p as never);

/** Bibliotek-fanen: favoritter, arkiv, papirkurv, delte lenker, videoer, personer og innstillinger. */
export default function Library() {
  useApiVersion();
  const b = useBackupStatus();
  const backupSub = Platform.OS === 'web'
    ? 'Last opp bilder fra datamaskinen'
    : !b.enabled ? 'Av' : b.remaining ? `${b.remaining} igjen` : 'Alt er tatt vare på';
  return (
    <View style={{ flex: 1 }}>
      <Header title="Bibliotek" />
      <Page maxWidth={720}>
        <Card>
          <Row icon="heart" title="Favoritter" onPress={go('/favoritter')} />
          <Row icon="people" title="Personer" onPress={go('/personer')} />
          <Row icon="video" title="Videoer" onPress={go('/videoer')} />
          <Row icon="link" title="Delte lenker" subtitle="Lenker du har delt med andre" onPress={go('/delt')} />
          <Row icon="archive" title="Arkiv" onPress={go('/arkiv')} />
          <Row icon="trash" title="Papirkurv" onPress={go('/papirkurv')} last />
        </Card>
        <Kicker style={{ marginTop: 26, marginBottom: 10, marginLeft: 4 }}>Mer</Kicker>
        <Card>
          <Row icon="backup" title={Platform.OS === 'web' ? 'Last opp' : 'Backup'} subtitle={backupSub} onPress={go('/backup')} />
          {api.isAdmin ? <Row icon="server" title="Administrasjon" subtitle="Jobber, biblioteker, brukere, Immich-import og Skjold Cloud" onPress={go('/admin')} /> : null}
          <Row icon="settings" title="Innstillinger" subtitle={api.user?.email} onPress={go('/innstillinger')} last />
        </Card>
      </Page>
    </View>
  );
}
