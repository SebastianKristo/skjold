import { Platform, Pressable, View } from 'react-native';
import Constants from 'expo-constants';
import * as Clipboard from 'expo-clipboard';
import { api } from '../../src/api';
import { confirm } from '../../src/components/Dialog';
import { MeAvatar } from '../../src/components/SkjoldRing';
import { StorageMeter } from '../../src/components/StorageMeter';
import { Card, Header, Kicker, Page, Row, Section, T } from '../../src/components/ui';
import { formatBytes } from '../../src/core/format';
import { offlineBytes } from '../../src/core/offline';
import { useApiVersion, useIsWide, useQuery } from '../../src/hooks';
import { offlineSupported, syncOffline, useOffline } from '../../src/offline';
import { toast } from '../../src/store';
import { colors, setThemeMode, useThemeMode, type ThemeMode } from '../../src/theme';
import { Icon, type IconName } from '../../src/components/Icon';

const TYPE_LABEL: Record<string, string> = { image: 'Bilder', video: 'Video', audio: 'Lyd', text: 'Tekst', application: 'Dokumenter og annet' };

export default function Settings() {
  useApiVersion();
  const wide = useIsWide();
  const off = useOffline();
  const u = api.user;
  const info = useQuery(() => api.client.systemInfo(), []);
  const usage = useQuery(() => api.client.usage(), []);
  const dav = `${api.serverUrl}${info.data?.webdav ?? '/dav'}/`;
  const mode = useThemeMode();
  const THEMES: [ThemeMode, string, IconName][] = [['system', 'System', 'phone'], ['dark', 'Mørk', 'moon'], ['light', 'Lys', 'sun']];

  const logout = async () => {
    if (await confirm('Logge ut?', offlineSupported && off.pins.length ? 'Filene som er tilgjengelige offline, blir liggende på enheten til du logger inn igjen.' : undefined, { ok: 'Logg ut', danger: true })) await api.logout();
  };
  const copy = async (text: string) => { await Clipboard.setStringAsync(text); toast('Kopiert'); };

  return (
    <View style={{ flex: 1 }}>
      <Header title="Innstillinger" back={!wide} />
      <Page>
        <Card style={{ padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <MeAvatar size={64} background={colors.card} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T size={17} weight="semibold" numberOfLines={1}>{u?.name || u?.username}</T>
            <T size={13} color={colors.dim} numberOfLines={1}>{u?.email || u?.username}</T>
            <T size={12} color={u?.skjold_session ? colors.accentText : colors.dim} style={{ marginTop: 4 }}>
              {u?.skjold_session ? 'Logget inn med Skjold' : u?.skjold ? 'Skjold-konto koblet til' : 'Lokal konto'}{u?.role === 'admin' ? ' · administrator' : ''}
            </T>
          </View>
        </Card>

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

        <Section title="Lagring">
          <Card style={{ padding: 16, gap: 12 }}>
            <StorageMeter />
            {usage.data ? Object.entries(usage.data.by_type).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
              <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <T size={13} color={colors.dim}>{TYPE_LABEL[k] ?? k}</T>
                <T size={13} mono>{formatBytes(v)}</T>
              </View>
            )) : null}
          </Card>
        </Section>

        {offlineSupported ? (
          <Section title="Offline">
            <Card>
              <Row icon="offline" title="Filer på enheten" subtitle={`${Object.keys(off.files).length} filer, ${formatBytes(offlineBytes(off))}`} />
              <Row icon="refresh" title={off.syncing ? 'Synker …' : 'Synk nå'} subtitle="Henter endringer fra serveren (/api/changes)." onPress={() => void syncOffline()} last />
            </Card>
          </Section>
        ) : null}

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
            <Row icon="logout" title="Logg ut" danger onPress={() => void logout()} last />
          </Card>
        </Section>
        <Kicker style={{ textAlign: 'center', marginTop: 24 }} color={colors.faint}>SKJOLD LAB</Kicker>
      </Page>
    </View>
  );
}
