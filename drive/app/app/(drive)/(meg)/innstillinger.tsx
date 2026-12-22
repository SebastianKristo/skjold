import { useWidgetNames, setWidgetNames } from '../../../src/widgets';
import { ProfilKnapp } from '../../../src/components/ProfilMeny';
import { Platform, View } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { api } from '../../../src/api';
import { useFoldLayout, useSidebarLayout } from '../../../src/components/layout';
import { confirm } from '../../../src/components/Dialog';
import { MeAvatar } from '../../../src/components/SkjoldRing';
import { Card, Header, Kicker, Page, Row, Section, T, Toggle } from '../../../src/components/ui';
import { formatBytes } from '../../../src/core/format';
import { offlineBytes } from '../../../src/core/offline';
import { useApiVersion, useQuery } from '../../../src/hooks';
import { offlineSupported, syncOffline, useOffline } from '../../../src/offline';
import { toast } from '../../../src/store';
import { kontorApperStøttes, settKontorApper, useKontorApper } from '../../../src/kontor';
import { colors, setThemeMode, useThemeMode, type ThemeMode } from '../../../src/theme';
import { Icon, type IconName } from '../../../src/components/Icon';
import { visAlleNyheter } from '../../../src/components/NyheterArk';


export default function Settings() {
  useApiVersion();
  const fold = useFoldLayout();
  const wide = useSidebarLayout(); // sidepanelet eller sidestolpen vises (bred iPad, nettbrett og web)
  const off = useOffline();
  const names = useWidgetNames();
  const u = api.user;
  const info = useQuery(() => api.client.systemInfo(), []);
  const dav = `${api.serverUrl}${info.data?.webdav ?? '/dav'}/`;
  const mode = useThemeMode();
  const kontorApper = useKontorApper();
  const THEMES: [ThemeMode, string, IconName][] = [['system', 'System', 'phone'], ['dark', 'Mørk', 'moon'], ['light', 'Lys', 'sun']];

  const logout = async () => {
    if (await confirm('Logge ut?', offlineSupported && off.pins.length ? 'Filene som er tilgjengelige offline, blir liggende på enheten til du logger inn igjen.' : undefined, { ok: 'Logg ut', danger: true })) await api.logout();
  };
  const copy = async (text: string) => { await Clipboard.setStringAsync(text); toast('Kopiert'); };

  return (
    <View style={{ flex: 1 }}>
      <Header title="Innstillinger" back={fold || !wide} />
      <Page>
        <Card style={{ padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <ProfilKnapp><MeAvatar size={64} background={colors.card} /></ProfilKnapp>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T size={17} weight="semibold" numberOfLines={1}>{u?.name || u?.username}</T>
            <T size={13} color={colors.dim} numberOfLines={1}>{u?.email || u?.username}</T>
            <T size={12} color={u?.skjold_session ? colors.accentText : colors.dim} style={{ marginTop: 4 }}>
              {u?.skjold_session ? 'Logget inn med Skjold' : u?.skjold ? 'Skjold-konto koblet til' : 'Lokal konto'}{u?.role === 'admin' ? ' · administrator' : ''}
            </T>
          </View>
        </Card>

        {Platform.OS !== 'web' && !api.demo && <Section title="Widgeter">
          <Row title="Vis filnavn" subtitle="Vis nylige filer og festede snarveier på hjemskjermen. Låst innhold skjules."
            right={<Toggle value={names} onChange={setWidgetNames} label="Vis filnavn" />} last />
        </Section>}
        <Section title="Utseende">
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {THEMES.map(([m, label, icon]) => {
              const on = mode === m;
              return (
                <Pressable key={m} onPress={() => setThemeMode(m)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`Tema: ${label}`}
                  style={{ flex: 1, alignItems: 'center', gap: 8, paddingVertical: 14, borderRadius: 14, borderWidth: on ? 2 : 1, borderColor: on ? colors.accent : colors.line, backgroundColor: on ? colors.accentSoft : colors.card }}>
                  <Icon name={icon} size={22} color={on ? colors.accentText : colors.dim} />
                  <T size={13.5} weight={on ? 'semibold' : 'medium'}>{label}</T>
                </Pressable>
              );
            })}
          </View>
        </Section>


        {kontorApperStøttes ? (
          <Section title="Office-filer">
            <Card>
              <Row icon="doc" title="Åpne Office-filer i Skjold-appene"
                subtitle="Word, Excel og PowerPoint åpnes i Skjold Dokument, Regneark eller Presentasjon når appen er installert."
                right={<Toggle value={kontorApper} onChange={settKontorApper} label="Åpne Office-filer i Skjold-appene" />} last />
            </Card>
          </Section>
        ) : null}

        {offlineSupported ? (
          <Section title="Offline">
            <Card>
              <Row icon="offline" title="Filer på enheten" subtitle={`${Object.keys(off.files).length} filer, ${formatBytes(offlineBytes(off))}`} />
              <Row icon="refresh" title={off.syncing ? 'Synker …' : 'Synk nå'} subtitle="Henter endringer fra serveren (/api/changes)." onPress={() => void syncOffline()} last />
            </Card>
          </Section>
        ) : null}

        <Section title="Skjold-kontoen">
          <Card>
            <Row icon="lock" title="Godkjenn innlogging" subtitle="«Er det deg?» for nye enheter, og skriv inn kode fra en server" onPress={() => router.push('/godkjenn')} last />
          </Card>
        </Section>

        {api.isAdmin && <Section title="Sikkerhetskopiering">
          <Card><Row icon="cloud" title="Skybackup" subtitle="Proton Drive, Google Drive og OneDrive" onPress={() => router.push('/skybackup')} last /></Card>
        </Section>}

        <Section title="Server">
          <Card>
            <Row icon="server" title={api.serverUrl.replace(/^https?:\/\//, '')} subtitle={info.data ? `${info.data.name} ${info.data.version}` : info.error ?? 'Kobler til …'} onPress={() => void copy(api.serverUrl)} right={<T size={12} color={colors.accentText}>Kopier</T>} />
            <Row icon="folder" title="WebDAV" subtitle={`${dav} · bruk et app-passord fra web-appen`} onPress={() => void copy(dav)} right={<T size={12} color={colors.accentText}>Kopier</T>} last />
          </Card>
        </Section>

        <Section title="Mac og Windows">
          <Card>
            <Row icon="laptop" title="Skjold Drive for skrivebordet" subtitle="Synker en mappe på maskinen (~/Skjold Drive). Logg inn med serveradressen." onPress={() => void copy(api.serverUrl)} right={<T size={12} color={colors.accentText}>Kopier adressen</T>} last />
          </Card>
        </Section>

        <Section title="Del til Drive">
          <Card style={{ padding: 16 }}>
            <T size={13.5} color={colors.dim} style={{ lineHeight: 20 }}>
              {Platform.OS === 'ios'
                ? 'Fra Filer-appen: legg til Drive som WebDAV-tjener (Filer → ⋯ → Koble til tjener) med adressen over. Deling rett fra andre apper til Skjold Drive kommer i en senere versjon.'
                : 'Deling rett fra andre apper til Skjold Drive kommer i en senere versjon. Til da: åpne Skjold Drive og trykk + → Filer.'}
            </T>
          </Card>
        </Section>

        <Section title="Om">
          <Card>
            <Row icon="info" title="Skjold Drive" subtitle={`Versjon ${Constants.expoConfig?.version ?? '0.1.0'} · MIT-lisens`} />
            <Row icon="sparkle" title="Hva er nytt" subtitle="Nyhetene i appen, også de du har sett" onPress={visAlleNyheter} />
            <Row icon="logout" title="Logg ut" danger onPress={() => void logout()} last />
          </Card>
        </Section>
        <Kicker style={{ textAlign: 'center', marginTop: 24 }} color={colors.faint}>SKJOLD LAB</Kicker>
      </Page>
    </View>
  );
}
