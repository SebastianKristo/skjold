import { useToppfeltAktiv } from '../../../src/toppfelt';
import { ProfilKnapp } from '../../../src/components/ProfilMeny';
import { oppdateringsside } from '../../../src/core/oppdatering';
import { toast } from '../../../src/store';
import { Linking } from 'react-native';
import { View } from 'react-native';
import { router } from 'expo-router';
import { api } from '../../../src/api';
import { useFoldLayout, useSidebarLayout } from '../../../src/components/layout';
import { MeAvatar } from '../../../src/components/SkjoldRing';
import { StackedBar, usedShare } from '../../../src/components/Storage';
import { Card, IconButton, Header, Kicker, Page, Row, T } from '../../../src/components/ui';
import { STORAGE_PARTS, sumTypes } from '../../../src/core/color';
import { formatBytes } from '../../../src/core/format';
import { useApiVersion, useQuery } from '../../../src/hooks';
import { offlineSupported, useOffline } from '../../../src/offline';
import { useGodkjenn } from '../../../src/godkjenn';
import { colors, radius } from '../../../src/theme';

/** Meg: kontoen med Skjold-ringen, planen, lagring per filtype og resten av sidene. */
export default function Me() {
  useApiVersion();
  const ipad = useToppfeltAktiv();
  const fold = useFoldLayout();
  const wide = useSidebarLayout(); // toppfeltet eller sidestolpen vises (bred iPad, nettbrett og web)
  const off = useOffline();
  const u = api.user;
  const home = useQuery(() => api.client.home(), []);
  const projects = useQuery(() => api.client.projects(), []);
  const s = home.data?.storage;
  const gk = useGodkjenn();
  const godkjennTekst = gk?.ventende.length ? `${gk.ventende.length} venter på svar` : gk?.trengerNyInnlogging ? 'Logg inn med Skjold for å bruke det' : 'Ingen venter nå · skriv inn kode';
  const plan = u?.skjold_session ? 'Skjold-konto' : u?.skjold ? 'Skjold-konto koblet til' : 'Lokal konto';
  return (
    <View style={{ flex: 1 }}>
      <Header title="Meg" back={fold} right={<IconButton icon="settings" label="Innstillinger" onPress={() => router.push('/innstillinger')} />} />
      <Page maxWidth={760}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: 4, paddingBottom: 18, gap: 16 }}>
          <ProfilKnapp><MeAvatar size={74} /></ProfilKnapp>
          <View style={{ flex: 1, gap: 4 }}>
          <T size={22} weight="semibold" style={{ marginTop: 8, letterSpacing: -0.4 }}>{u?.name || u?.username}</T>
          <T size={13} color={colors.dim}>{u?.email || u?.username}</T>
          </View>
        </View>

        <View style={{ borderRadius: radius.xl, padding: 16, backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accentLine, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={{ flex: 1 }}>
            <Kicker color={colors.accentText}>Din plan</Kicker>
            <T size={17} weight="semibold" style={{ marginTop: 4 }}>{plan}{u?.role === 'admin' ? ' · administrator' : ''}</T>
            <T size={12.5} color={colors.dim} style={{ marginTop: 3 }}>
              {u?.quota_bytes ? `Kvote ${formatBytes(u.quota_bytes)} på ${api.serverUrl.replace(/^https?:\/\//, '')}` : `Ingen kvote på ${api.serverUrl.replace(/^https?:\/\//, '')}`}
            </T>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <T size={24} weight="bold" style={{ letterSpacing: -0.6 }}>{s ? `${Math.round(usedShare(s) * 100)} %` : '–'}</T>
            <T size={11.5} color={colors.dim}>brukt</T>
          </View>
        </View>

        {s ? (
          <Card style={{ marginTop: 16, padding: 16, gap: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
              <Kicker>Lagring per type</Kicker>
              <T size={12.5} mono color={colors.dim}>{formatBytes(s.used_bytes)}{s.quota_bytes ? ` av ${formatBytes(s.quota_bytes)}` : s.free_bytes != null ? ` · ${formatBytes(s.free_bytes)} ledig` : ''}</T>
            </View>
            <StackedBar s={s} height={10} />
            {STORAGE_PARTS.map((p) => {
              const v = sumTypes(s.by_type, p.types);
              const share = s.used_bytes ? v.bytes / s.used_bytes : 0;
              return (
                <View key={p.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: p.color }} />
                  <T size={14} style={{ width: 98 }}>{p.name}</T>
                  <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.card3, overflow: 'hidden' }}>
                    <View style={{ width: `${Math.max(v.bytes ? 2 : 0, share * 100)}%`, height: '100%', backgroundColor: p.color }} />
                  </View>
                  <T size={12.5} mono color={colors.dim} style={{ width: 70, textAlign: 'right' }}>{formatBytes(v.bytes)}</T>
                </View>
              );
            })}
          </Card>
        ) : null}

        <Card style={{ marginTop: 16 }}>
          {offlineSupported ? <Row icon="offline" title="Offline" subtitle={off.pins.length ? `${Object.keys(off.files).length} filer på enheten` : 'Ingenting lagret på enheten ennå'} onPress={() => router.push('/offline')} /> : null}
          <Row icon="project" title="Prosjekter" subtitle={projects.data ? `${projects.data.length} ${projects.data.length === 1 ? 'prosjekt' : 'prosjekter'}` : undefined} onPress={() => router.push('/prosjekter')} />
          <Row icon="activity" title="Aktivitet" onPress={() => router.push('/aktivitet')} />
          {!wide || ipad ? <Row icon="star" title="Stjernemerket" onPress={() => router.push('/stjernemerket')} /> : null}
          {!wide || fold || ipad ? <Row icon="tag" title="Etiketter" onPress={() => router.push('/etiketter')} /> : null}
          <Row icon="trash" title="Papirkurv" onPress={() => router.push('/papirkurv')} last />
        </Card>
        <Kicker style={{ marginTop: 24, marginBottom: 8 }}>Konto og sikkerhet</Kicker>
        <Card>
          <Row icon="lock" title="Godkjenn innlogging" subtitle={godkjennTekst} onPress={() => router.push('/godkjenn')} />
          <Row icon="settings" title="Oppdater Drive-serveren" subtitle="Bekreft i Skjoldlab" onPress={() => {
            void oppdateringsside(api.client, 'drive').then(url => Linking.openURL(url)).catch(() => toast('Kunne ikke åpne Skjoldlab. Sjekk tilkoblingen i Skjold Cloud.'));
          }} />
          <Row icon="settings" title="Innstillinger" subtitle="Tema, WebDAV, Mac og Windows, logg ut" onPress={() => router.push('/innstillinger')} last />
        </Card>
        <Kicker style={{ textAlign: 'center', marginTop: 24 }} color={colors.faint}>SKJOLD LAB</Kicker>
      </Page>
    </View>
  );
}
