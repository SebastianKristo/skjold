import { useWidgetNames, setWidgetNames } from '../../../src/widgets';
import { ProfilKnapp } from '../../../src/components/ProfilMeny';
import { useState, type ReactNode } from 'react';
import { Platform, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import Constants from 'expo-constants';
import { router, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { api } from '../../../src/api';
import { useFoldLayout, useSidebarLayout } from '../../../src/components/layout';
import { confirm } from '../../../src/components/Dialog';
import { MeAvatar } from '../../../src/components/SkjoldRing';
import { Card, Field, Header, Kicker, Page, Row, Section, T, Toggle } from '../../../src/components/ui';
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
  const dav = `${api.serverUrl}${(info.data?.webdav ?? '/dav').replace(/\/+$/, '')}/`;
  const mode = useThemeMode();
  const kontorApper = useKontorApper();
  const THEMES: [ThemeMode, string, IconName][] = [['system', 'System', 'phone'], ['dark', 'Mørk', 'moon'], ['light', 'Lys', 'sun']];

  const logout = async () => {
    if (await confirm('Logge ut?', offlineSupported && off.pins.length ? 'Filene som er tilgjengelige offline, blir liggende på enheten til du logger inn igjen.' : undefined, { ok: 'Logg ut', danger: true })) await api.logout();
  };
  const copy = async (text: string) => { await Clipboard.setStringAsync(text); toast('Kopiert'); };

  const [query, setQuery] = useState('');
  const { del } = useLocalSearchParams<{ del?: string }>();
  const split = useWindowDimensions().width >= 1000 && wide && !fold;
  const sections: { id: string; title: string; hint: string; icon: IconName; visible: boolean; body?: ReactNode; open?: () => void }[] = [
    { id: 'widget', title: 'Widgeter', hint: 'Filnavn og snarveier', icon: 'phone', visible: Platform.OS !== 'web' && !api.demo, body: (<>
        {Platform.OS !== 'web' && !api.demo && <Section title="Widgeter">
          <Card><Row icon="phone" title="Vis filnavn" subtitle="Vis nylige filer og festede snarveier på hjemskjermen. Låst innhold skjules."
            right={<Toggle value={names} onChange={setWidgetNames} label="Vis filnavn" />} last /></Card>
          <T size={13} color={colors.dim} style={{ marginTop: 10 }}>Slå av hvis andre kan se hjemskjermen din.</T>
        </Section>}
    </>) },
    { id: 'tema', title: 'Utseende', hint: 'Tema, system, lys og mørk', icon: 'sun', visible: true, body: (<>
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
    </>) },
    { id: 'office', title: 'Office-filer', hint: 'Word, Excel og PowerPoint', icon: 'doc', visible: kontorApperStøttes, body: (<>
        {kontorApperStøttes ? (
          <Section title="Office-filer">
            <Card>
              <Row icon="doc" title="Åpne Office-filer i Skjold-appene"
                subtitle="Word, Excel og PowerPoint åpnes i Skjold Dokument, Regneark eller Presentasjon når appen er installert."
                right={<Toggle value={kontorApper} onChange={settKontorApper} label="Åpne Office-filer i Skjold-appene" />} last />
            </Card>
          </Section>
        ) : null}
    </>) },
    { id: 'offline', title: 'Offline', hint: 'Lagring og synkronisering', icon: 'offline', visible: offlineSupported, body: (<>
        {offlineSupported ? (
          <Section title="Offline">
            <Card>
              <Row icon="offline" title="Filer på enheten" onPress={() => router.push('/offline')} subtitle={`${Object.keys(off.files).length} filer, ${formatBytes(offlineBytes(off))}`} />
              <Row icon="refresh" title={off.syncing ? 'Synker …' : 'Synk nå'} subtitle={off.error || (off.pins.length ? 'Henter endringer fra serveren.' : 'Velg en fil eller mappe for offlinebruk først.')} onPress={off.syncing || !off.pins.length ? undefined : () => void syncOffline()} last />
            </Card>
          </Section>
        ) : null}
    </>) },
    { id: 'konto', title: 'Godkjenn innlogging', hint: 'Nye enheter og serverkode', icon: 'lock', visible: true, open: () => router.push('/godkjenn') },
    { id: 'backup', title: 'Skybackup', hint: 'Proton Drive, Google Drive og OneDrive', icon: 'cloud', visible: api.isAdmin, open: () => router.push('/skybackup') },
    { id: 'server', title: 'Server og deling', hint: 'WebDAV, Mac og Windows', icon: 'server', visible: true, body: (<>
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
              Åpne mappen du vil lagre i. Trykk på plussknappen og velg «Last opp filer» eller «Bilder og video».
            </T>
          </Card>
        </Section>
    </>) },
    { id: 'om', title: 'Om Skjold Drive', hint: 'Versjon, lisens og nyheter', icon: 'info', visible: true, body: (<>
        <Section title="Om">
          <Card>
            <Row icon="info" title="Skjold Drive" subtitle={`Versjon ${Constants.expoConfig?.version ?? '0.1.0'} · MIT-lisens`} />
            <Row icon="sparkle" title="Hva er nytt" subtitle="Nyhetene i appen, også de du har sett" onPress={visAlleNyheter} last />

          </Card>
        </Section>
    </>) },
  ];
  const available = sections.filter(item => item.visible);
  const active = available.find(item => item.id === del && item.body);
  const detail = active ?? (split ? available.find(item => item.id === 'tema') : undefined);
  const matches = (value: string) => value.toLowerCase().includes(query.trim().toLowerCase());
  const results = available.filter(item => matches(item.title + ' ' + item.hint));
  const list = (
    <Page maxWidth={680}>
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


      <View style={{ marginTop: 16 }}>
        <Field icon="search" placeholder="Søk i innstillinger" accessibilityLabel="Søk i innstillinger" value={query} onChangeText={setQuery} clearButtonMode="while-editing" />
      </View>
      {['Appen', 'Konto og tjenester'].map((label, i) => {
        const rows = results.filter(item => Number(['konto', 'backup', 'server', 'om'].includes(item.id)) === i);
        return rows.length ? <Section key={label} title={label}>
          <Card>{rows.map((item, index) => (
            <View key={item.id} style={split && detail === item ? { backgroundColor: colors.accentSoft } : undefined}>
              <Row title={item.title} icon={item.icon} subtitle={item.hint} last={index === rows.length - 1}
                onPress={item.open ?? (() => split ? router.setParams({ del: item.id }) : router.push({ pathname: '/innstillinger', params: { del: item.id } }))} />
            </View>
          ))}</Card>
        </Section> : null;
      })}
      {!results.length && !matches('Logg ut') && <T style={{ marginTop: 24 }}>Ingen treff. Prøv et annet søkeord.</T>}
      {matches('Logg ut') && <Card style={{ marginTop: 20 }}><Row icon="logout" title="Logg ut" danger onPress={() => void logout()} last /></Card>}
      <Kicker style={{ textAlign: 'center', marginTop: 24 }} color={colors.faint}>SKJOLD LAB</Kicker>
    </Page>
  );
  return (
    <View style={{ flex: 1 }}>
      <Header title="Innstillinger" back={fold || !wide || (!!active && !split)} />
      <View style={{ flex: 1, flexDirection: 'row' }}>
        {(!detail || split) && <View style={split ? { width: '45%', borderRightWidth: 1, borderColor: colors.line } : { flex: 1 }}>{list}</View>}
        {detail && <View style={{ flex: 1 }}><Page key={detail.id}>{detail.body}</Page></View>}
      </View>
    </View>
  );
}
