import { Platform, View } from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { api } from '../../../src/api';
import { confirm } from '../../../src/components/Dialog';
import { Card, Header, Kicker, Page, Row, T, Toggle } from '../../../src/components/ui';
import { setLiveAuto, useLiveAuto } from '../../../src/live';
import { MAX_LEVEL, setGridLevel, useGridLevel } from '../../../src/grid';
import { useApiVersion, useQuery } from '../../../src/hooks';
import { colors } from '../../../src/theme';
import { Button } from '../../../src/components/ui';
import { MeAvatar } from '../../../src/components/SkjoldRing';
import { linkSkjoldAccount } from '../../../src/skjoldLogin';
import { toast } from '../../../src/store';

/** Innstillinger: kontoen, serveren, rutenettet, levende bilder, backup og om appen. */
export default function Settings() {
  useApiVersion();
  const level = useGridLevel();
  const liveAuto = useLiveAuto();
  const health = useQuery(() => api.health(api.serverUrl), []);
  const skjoldCfg = useQuery(() => api.skjoldConfig(api.serverUrl), []);
  const u = api.user;
  const linkSkjold = async () => {
    try {
      if ((await linkSkjoldAccount()) === 'ok' && api.user?.skjold) toast('Skjold-kontoen er koblet til.');
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const logout = async () => {
    if (await confirm('Logge ut?', 'Backup fra denne enheten stopper til du logger inn igjen.', { ok: 'Logg ut', danger: true })) await api.logout();
  };
  return (
    <View style={{ flex: 1 }}>
      <Header back title="Innstillinger" />
      <Page maxWidth={720}>
        <Kicker style={{ marginBottom: 10, marginLeft: 4 }}>Konto</Kicker>
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, padding: 16, borderBottomWidth: 1, borderBottomColor: colors.line }}>
            <MeAvatar size={64} background={colors.card} />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <T size={18} weight="semibold" numberOfLines={1}>{u?.name || u?.email || 'Ukjent'}</T>
              <T size={13} color={colors.dim} numberOfLines={1}>{u?.email}</T>
            </View>
          </View>
          <Row icon="person" title={u?.name || 'Ukjent'} subtitle={[u?.email, u?.role === 'admin' ? 'administrator' : null, u?.skjold ? 'Skjold-konto' : null].filter(Boolean).join('  ·  ')} />
          {!u?.skjold && skjoldCfg.data?.enabled ? (
            <Row icon="link" title="Koble til Skjold-konto" subtitle="Logg inn med Skjold neste gang, med samme navn og profilbilde som i de andre Skjold-tjenestene." onPress={linkSkjold} />
          ) : null}
          <Row icon="lock" title="Godkjenn innlogging" subtitle="«Er det deg?» for nye enheter, og skriv inn kode fra en server" onPress={() => router.navigate('/godkjenn' as never)} />
          <Row icon="server" title="Server" subtitle={`${api.serverUrl.replace(/^https?:\/\//, '')}${health.data?.version ? `  ·  v${health.data.version}` : ''}`} />
          <Row icon="logout" title="Logg ut" danger onPress={logout} last />
        </Card>

        <Kicker style={{ marginTop: 24, marginBottom: 10, marginLeft: 4 }}>Rutenett</Kicker>
        <Card style={{ padding: 16, gap: 12 }}>
          <T size={14} color={colors.dim}>Størrelsen på bildene i tidslinjen. Du kan også knipe med to fingre (eller Ctrl + rullehjul).</T>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {Array.from({ length: MAX_LEVEL + 1 }, (_, i) => (
              <Button key={i} title={['Størst', 'Store', 'Middels', 'Små', 'Mindre', 'Minst'][i]} small variant={i === level ? 'primary' : 'secondary'} onPress={() => setGridLevel(i)} />
            ))}
          </View>
        </Card>

        <Kicker style={{ marginTop: 24, marginBottom: 10, marginLeft: 4 }}>Levende bilder</Kicker>
        <Card style={{ padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
            <T size={15} weight="medium">Spill av levende bilder automatisk</T>
            <T size={12.5} color={colors.dim}>Bevegelsen spilles kort når du åpner bildet. Trykk og hold på bildet for å se den uansett. Samme som LIVE-knappen i visningen.</T>
          </View>
          <Toggle label="Spill av levende bilder automatisk" value={liveAuto} onChange={setLiveAuto} />
        </Card>

        <Kicker style={{ marginTop: 24, marginBottom: 10, marginLeft: 4 }}>Mer</Kicker>
        <Card>
          <Row icon="backup" title={Platform.OS === 'web' ? 'Last opp' : 'Backup'} onPress={() => router.navigate('/backup' as never)} />
          {api.isAdmin ? <Row icon="server" title="Administrasjon" onPress={() => router.navigate('/admin' as never)} /> : null}
          <Row icon="info" title="Om Skjold Bilder" subtitle={`Versjon ${Constants.expoConfig?.version ?? '0.1.0'}  ·  Bygger på Immich  ·  AGPL-3.0`} last />
        </Card>
      </Page>
    </View>
  );
}
