import { SafeAreaView } from 'react-native-safe-area-context';
import { android, gruppe, Row, Toggle } from '../../../src/components/MaterialValg';
import { useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useState } from 'react';
import { BackHandler, FlatList, Linking, Modal, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { Pressable } from '../../../src/components/Trykk';
import { api } from '../../../src/api';
import {
  backgroundAvailable, cancelBackup, enableBackup, lyttRest, resetBackup, restDetaljer, runBackup, saveSettings, useBackupStatus,
} from '../../../src/backup/engine';
import { albumTekst, albumTilstand, trykkAlbum, type AlbumValg, type RestRad } from '../../../src/backup/fremdrift';
import { adresseTekst, statusTekst, ventetekst } from '../../../src/backup/nett';
import { setUseLocal, sjekkLokal, useLokal } from '../../../src/lokal';
import { Icon } from '../../../src/components/Icon';
import { Button, Card, Header, IconButton, Kicker, Loading, Page, Progress, T } from '../../../src/components/ui';
import { ago, count, plural, shortDate } from '../../../src/format';
import { toast } from '../../../src/store';
import { colors } from '../../../src/theme';
import { albumNavn } from '../../../src/normalize';
import { useOpplasting, velgOgLastOpp } from '../../../src/backup/webOpplasting';

/** Backup fra telefonen (iPhone, iPad, Android). På web: last opp filer fra datamaskinen. */
export default function Backup() {
  if (Platform.OS === 'web') return <WebUpload />;
  return <PhoneBackup />;
}

type DeviceAlbum = { id: string; title: string; assetCount: number };

function AlbumMotiv() {
  return (
    <Svg width={130} height={90} viewBox="0 0 130 90" accessible={false}>
      <Rect x={12} y={18} width={66} height={56} rx={10} fill={colors.violet} transform="rotate(-16 45 46)" />
      <Rect x={51} y={12} width={66} height={58} rx={10} fill={colors.sand} transform="rotate(13 84 41)" />
      <Rect x={28} y={17} width={74} height={62} rx={11} fill={colors.text} />
      <Rect x={32} y={21} width={66} height={49} rx={8} fill={colors.blue} />
      <Circle cx={77} cy={35} r={8} fill={colors.text} />
      <Path d="M32 54L50 35L83 70H40Q32 70 32 62Z" fill={colors.mintDeep} />
      <Path d="M49 70L82 45L98 56V62Q98 70 90 70Z" fill={colors.teal} />
      <Circle cx={99} cy={64} r={19} fill={colors.mint} />
      <Path d="M99 73V55M91 63L99 55L107 63" stroke={colors.teal} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function BackupMerke({ ferdig }: { ferdig: boolean }) {
  return (
    <View style={{ width: 90, height: 90, alignItems: 'center', justifyContent: 'center' }}>
      {[0, 36, 72, 108, 144].map(v => (
        <View key={v} style={{ position: 'absolute', width: 90, height: 66, borderRadius: 24, backgroundColor: '#9eebcc', transform: [{ rotate: `${v}deg` }] }} />
      ))}
      <SymbolView name={{ android: ferdig ? 'cloud_done' : 'backup' }} tintColor="#133d33" size={44} />
    </View>
  );
}

function PhoneBackup() {
  const b = useBackupStatus();
  const l = useLokal();
  const [albums, setAlbums] = useState<DeviceAlbum[] | null>(null);
  const [perm, setPerm] = useState<'unknown' | 'granted' | 'limited' | 'denied'>('unknown');
  const [bg, setBg] = useState<'available' | 'restricted' | 'unavailable'>('unavailable');
  const [visAlbum, setVisAlbum] = useState(false);
  const [visRest, setVisRest] = useState(false);
  const [visInnst, setVisInnst] = useState(false);

  const innstillinger = android && visInnst;
  useFocusEffect(useCallback(() => {
    if (!innstillinger) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setVisInnst(false); return true; });
    return () => sub.remove();
  }, [innstillinger]));

  const loadAlbums = async (ask: boolean) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const ML = require('expo-media-library/legacy') as typeof import('expo-media-library/legacy');
    const p = ask ? await ML.requestPermissionsAsync(false, ['photo', 'video']) : await ML.getPermissionsAsync(false, ['photo', 'video']);
    setPerm(p.granted ? (p.accessPrivileges === 'limited' ? 'limited' : 'granted') : p.canAskAgain ? 'unknown' : 'denied');
    if (!p.granted) return false;
    const list = await ML.getAlbumsAsync({ includeSmartAlbums: true });
    setAlbums(list.filter((a) => a.assetCount > 0).sort((x, y) => y.assetCount - x.assetCount).map((a) => ({ id: a.id, title: albumNavn(a.title), assetCount: a.assetCount })));
    return true;
  };

  useEffect(() => {
    void loadAlbums(false);
    void backgroundAvailable().then(setBg);
  }, []);

  const enable = async (on: boolean) => {
    if (!on) { await saveSettings({ enabled: false }); return; }
    const ok = await enableBackup();
    await loadAlbums(false);
    if (!ok) toast('Gi Skjold Bilder tilgang til bildene for å ta backup');
  };

  const velgAlbum = async () => {
    if (albums === null && !(await loadAlbums(true))) { toast('Gi Skjold Bilder tilgang til bildene først'); return; }
    setVisAlbum(true);
  };

  useEffect(() => {
    void sjekkLokal(true);
    if (b.enabled && b.state === 'waiting' && (b.message === 'Venter på Wi-Fi' || b.message === 'Venter på nett')) {
      void runBackup();
    }
  }, []);
  const adresse = adresseTekst(l.useLocal ? l.aktiv : null, api.serverUrl);
  const adresseUnder = l.sjekker
    ? 'Ser etter serveren på dette nettet …'
    : l.useLocal && l.aktiv
      ? 'Telefonen er på samme nett som serveren. Opplastingen går rett dit.'
      : !l.useLocal
        ? 'Lokalt nett er slått av'
        : l.kandidater.length
          ? 'Fant ikke serveren på dette nettet. Store videoer (over 95 MB) venter til du er hjemme.'
          : 'Serveren har ikke meldt noen adresse på hjemmenettet ennå. Åpne den én gang i nettleseren hjemme (http://<server>:2283).';

  const running = b.state === 'running' || b.state === 'checking';
  const progress = b.total ? Math.min(1, Math.max(0, b.backedUp / b.total)) : 0;
  const tom = !b.allPhotos && !b.albumIds.length;
  const feil = b.state === 'error';
  const tittel = tom ? 'Hva vil du ta vare på?' : !b.enabled ? 'Klar for backup' : b.state === 'running'
    ? 'Tar backup' : b.state === 'checking' ? 'Sjekker biblioteket' : feil ? 'Backup stoppet'
    : b.state === 'waiting' ? 'Backup venter' : b.remaining ? 'Backup gjenstår' : statusTekst(b);
  const valg = { allPhotos: b.allPhotos, albumIds: b.albumIds, excludedAlbumIds: b.excludedAlbumIds ?? [] };

  return (
    <View style={{ flex: 1 }}>
      {innstillinger ? (
        <Header large={false} title="Backupinnstillinger" back={() => setVisInnst(false)} />
      ) : <Header
        back large={!android}
        title="Backup"
        right={<IconButton icon="settings" style={android ? { borderRadius: 24, backgroundColor: '#383639' } : undefined} label={visInnst ? 'Skjul innstillingene' : 'Vis innstillingene'} active={visInnst} onPress={() => setVisInnst((v) => !v)} />}
      />}
      <Page key={innstillinger ? 'valg' : 'status'} maxWidth={720}>
        {!innstillinger && <>
        <LinearGradient colors={android ? ['#1e3430', '#1e3430'] : [colors.teal, colors.slate, colors.indigo]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hoved}>
          {tom ? <AlbumMotiv /> : android && !feil ? <BackupMerke ferdig={b.enabled && !running && b.state !== 'waiting' && progress === 1 && !b.remaining} /> : <Icon name={feil ? 'info' : 'backup'} size={34} color={feil ? colors.gold : colors.mint} />}
          <T size={android ? 20 : 23} weight="semibold" style={s.sentrert}>{tittel}</T>
          {tom ? (
            <T size={14} color={colors.silver} style={s.sentrert}>Velg hele bildebiblioteket eller bare noen album. Du kan endre valget senere.</T>
          ) : b.total > 0 ? (
            <>
              <T size={android ? 12 : 15} color={android ? colors.silver : colors.mint} style={s.sentrert}>{count(b.backedUp)} av {count(b.total)} bekreftet på serveren</T>
              <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: b.total, now: b.backedUp }} style={s.spor}>
                <View style={{ width: `${progress * 100}%`, height: '100%', backgroundColor: colors.mint, borderRadius: 6 }} />
              </View>
              <View style={s.linje}>
                <T weight="semibold" color={colors.mint}>{Math.floor(progress * 100)} %</T>
                {android && !b.remaining && b.lastRun && !running ? <T size={11} color={colors.silver}>Sist sjekket {ago(b.lastRun)}</T> : null}
                {b.remaining > 0 ? (
                  <Pressable onPress={() => setVisRest(true)} accessibilityRole="button" accessibilityLabel={`${count(b.remaining)} igjen, se detaljer`} hitSlop={10} style={s.detaljer}>
                    <T size={14}>{count(b.remaining)} igjen</T>
                    <Icon name="chevronRight" size={16} />
                  </Pressable>
                ) : null}
              </View>
            </>
          ) : !b.enabled ? <T size={14} color={colors.silver} style={s.sentrert}>Slå på automatisk backup for å starte.</T> : null}
          {b.enabled && b.message ? <T selectable size={13} color={feil ? colors.gold : colors.silver}>{ventetekst(b.message,l.nett)}</T> : null}
          {running && b.current ? (
            <View style={{ gap: 6, width: '100%' }}>
              <T size={13} numberOfLines={1}>{b.current.steg ?? 'Laster opp'} {b.current.name}</T>
              {b.current.steg ? null : <Progress value={b.current.progress} style={{ height: 4 }} />}
            </View>
          ) : (!android || b.remaining || !b.total) && b.lastRun && !running ? <T size={12} color={colors.silver}>Sist sjekket {ago(b.lastRun)}</T> : null}
          {tom || b.enabled ? (
            <Pressable accessibilityRole="button" style={s.start} onPress={() => {
              if (tom) void velgAlbum();
              else if (running) cancelBackup();
              else void runBackup({ manual: true });
            }}>
              <Icon name={tom ? 'album' : running ? 'close' : 'backup'} size={20} color={colors.teal} />
              <T weight="semibold" size={15} color={colors.teal}>{tom ? 'Velg album' : running ? 'Stopp' : b.backedUp && b.remaining ? 'Fortsett backup' : 'Ta backup nå'}</T>
            </Pressable>
          ) : null}
        </LinearGradient>
        {perm === 'denied' ? (
          <Card style={{ padding: 16, marginTop: 14, gap: 10 }}>
            <T size={14}>Skjold Bilder har ikke tilgang til bildene dine.</T>
            <Button title="Åpne Innstillinger" small variant="secondary" onPress={() => void Linking.openSettings()} style={{ alignSelf: 'flex-start' }} />
          </Card>
        ) : null}
        {perm === 'limited' ? (
          <T size={12.5} color={colors.dim} style={{ marginTop: 10, marginHorizontal: 4 }}>Du har gitt tilgang til noen av bildene. Bare de blir tatt backup av.</T>
        ) : null}

        <Card style={[android && gruppe, { marginTop: 16 }]}>
          {!tom ? <Row left={<Icon name="album" color={colors.violet} />} title="Valgte album" subtitle={albumTekst(valg, albums ?? [])} onPress={() => void velgAlbum()} /> : null}
          <Row left={<Icon name="backup" color={colors.mint} />} title="Automatisk backup"
            subtitle={tom ? 'Velg album før du slår på backup' : b.enabled ? 'På' : 'Av'}
            right={<Toggle tint={colors.mintDeep} value={b.enabled} onChange={(on) => on && tom ? void velgAlbum() : void enable(on)} label="Automatisk backup" />} />
          <Row left={<Icon name="sliders" color={colors.blue} />} title={visInnst ? 'Skjul valg' : 'Innstillinger'}
            subtitle={`${b.localOnly ? 'Lokalt nett' : b.wifiOnly ? 'Bare Wi-Fi' : 'Wi-Fi og mobildata'} · ${b.videos ? 'Bilder og videoer' : 'Bare bilder'}`}
            onPress={() => setVisInnst(v => !v)} last />
        </Card>
        <View style={s.server}>
          <Icon name="server" size={16} color={colors.silver} />
          <T selectable size={13} color={colors.silver} style={{ flexShrink: 1 }}>{api.serverUrl.replace(/^https?:\/\//, '')}</T>
        </View>

        </>}
        {!visInnst ? null : (
          <>
            {android ? <T size={16} weight="semibold" style={s.kicker}>Nettverk</T> : <Kicker style={s.kicker}>Nett</Kicker>}
            <Card style={android && gruppe}>
              <Row icon={l.useLocal && l.aktiv ? 'server' : 'cloud'} title={l.sjekker ? 'Sjekker …' : adresse} subtitle={adresseUnder} onPress={() => void sjekkLokal(true)} />
              <Row
                icon="server"
                title={android ? 'Foretrekk lokalt nett' : 'Bruk lokalt nett når mulig'}
                subtitle="Raskere hjemme, og ingen grense for store videoer"
                right={<Toggle tint={colors.mintDeep} value={l.useLocal} onChange={(v) => { void setUseLocal(v); if (!v && b.localOnly) void saveSettings({ localOnly: false }); }} label="Bruk lokalt nett når mulig" />}
              />
              <Row
                icon="server"
                title={android ? 'Bare på lokalt nett' : 'Bare last opp på lokalt nett'}
                subtitle="Venter til telefonen er hjemme"
                right={<Toggle tint={colors.mintDeep} value={b.localOnly} onChange={(v) => { if (v && !l.useLocal) void setUseLocal(true); void saveSettings({ localOnly: v }).then(() => runBackup()); }} label="Bare last opp på lokalt nett" />}
              />
              <Row icon="wifi" title="Bare på Wi-Fi" subtitle="Bruker ikke mobildata" right={<Toggle tint={colors.mintDeep} value={b.wifiOnly} onChange={(v) => { void saveSettings({ wifiOnly: v }).then(() => runBackup()); }} label="Bare på Wi-Fi" />} last />
            </Card>

            {android ? <T size={16} weight="semibold" style={s.kicker}>Når og hva</T> : <Kicker style={s.kicker}>Når</Kicker>}
            <Card style={android && gruppe}>
              <Row icon="battery" title={android ? 'Bare ved lading' : 'Bare når den lader'} right={<Toggle tint={colors.mintDeep} value={b.chargingOnly} onChange={(v) => void saveSettings({ chargingOnly: v })} label="Bare når den lader" />} />
              <Row icon="video" title="Ta med videoer" right={<Toggle tint={colors.mintDeep} value={b.videos} onChange={(v) => void saveSettings({ videos: v })} label="Ta med videoer" />} />
              <Row
                icon="refresh"
                title={android ? 'Kjør i bakgrunnen' : 'I bakgrunnen'}
                subtitle={bg === 'restricted' ? 'Slått av i systemet (Oppdatering i bakgrunnen / batterisparing)' : b.lastBackground ? `Sist i bakgrunnen ${ago(b.lastBackground)}` : 'Når systemet tillater det'}
                right={<Toggle tint={colors.mintDeep} value={b.background} onChange={(v) => void saveSettings({ background: v })} label="Backup i bakgrunnen" />}
              />
              <Row
                icon="refresh"
                title="Sjekk alt på nytt"
                subtitle={android ? 'Kontroller alle filer mot serveren' : 'Glemmer hva som er sjekket, og spør serveren om alt igjen'}
                onPress={async () => { await resetBackup(); void runBackup({ manual: true }); }}
                last
              />
            </Card>

            {android ? <T size={16} weight="semibold" style={s.kicker}>Om bakgrunnen</T> : <Kicker style={s.kicker}>Om bakgrunnen</Kicker>}
            <Card style={{ padding: 16, gap: 8 }}>
              {Platform.OS === 'ios' ? (
                <>
                  <T size={13.5} style={s.p}>iOS bestemmer selv når Skjold Bilder får kjøre i bakgrunnen. Det skjer som regel noen ganger i døgnet, oftest om natten når telefonen lader og er på Wi-Fi, og da får appen et par minutter. Ikke sveip appen bort fra appveksleren: da venter backupen til du åpner den igjen.</T>
                  <T size={13.5} style={s.p}>Sveiper du appen bort fra appveksleren, stopper bakgrunnsbackupen til du åpner appen igjen. Lavstrømsmodus og «Oppdatering i bakgrunnen» av stopper den også.</T>
                  <T size={13.5} style={s.p}>Mens appen er åpen, tas nye bilder med med én gang. En opplasting som er startet, fortsetter selv om du legger appen bort.</T>
                  <T size={13.5} style={s.p}>Vil du ha alt med med én gang (f.eks. første gang), åpne denne siden og la telefonen ligge med appen åpen og skjermen på.</T>
                </>
              ) : (
                <>
                  <T size={13.5} style={s.p}>Android sjekker etter nye bilder omtrent hvert 15. minutt når vilkårene over er oppfylt. Batterisparing og enkelte produsenter (Samsung, Xiaomi, Huawei) kan utsette eller stoppe det.</T>
                  <T size={13.5} style={s.p}>Hvis backupen ikke går av seg selv: gi Skjold Bilder «Ubegrenset» batteribruk i systemets innstillinger.</T>
                </>
              )}
            </Card>
          </>
        )}
      </Page>

      {visAlbum ? (
        <AlbumVelger
          albums={albums ?? []}
          valg={valg}
          onLukk={() => { setVisAlbum(false); if (b.enabled) void runBackup(); }}
        />
      ) : null}
      {visRest ? <RestListe onLukk={() => setVisRest(false)} /> : null}
    </View>
  );
}

/** Velg album: ta med, hold utenfor, eller hele biblioteket. */
function AlbumVelger({ albums, valg, onLukk }: { albums: DeviceAlbum[]; valg: AlbumValg; onLukk: () => void }) {
  const ingen = !valg.allPhotos && !valg.albumIds.length;
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onLukk}>
      <SafeAreaView edges={Platform.OS === 'android' ? ['top', 'left', 'right', 'bottom'] : []} style={s.ark}>
        <View style={s.arkTopp}>
          <T weight="semibold" size={20} style={{ flex: 1 }}>Velg album</T>
          <Button title="Ferdig" small onPress={onLukk} disabled={ingen} />
        </View>
        <T size={13} color={colors.dim} style={{ paddingHorizontal: 16, marginBottom: 12, lineHeight: 19 }}>
          {valg.allPhotos
            ? 'Hele biblioteket er med. Trykk på et album for å holde det utenfor.'
            : 'Trykk én gang for å ta med albumet, to ganger for å holde det utenfor. Et bilde som ligger i et album som er holdt utenfor, tas ikke med.'}
        </T>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}>
          <Card>
            <Pressable onPress={() => void saveSettings({ allPhotos: !valg.allPhotos })} style={[s.album, albums.length > 0 && s.albumLine]} accessibilityRole="checkbox" accessibilityState={{ checked: valg.allPhotos }}>
              <View style={[s.box, valg.allPhotos && s.boxOn]}>{valg.allPhotos ? <Icon name="check" size={14} color={colors.bgDeep} strokeWidth={2.6} /> : null}</View>
              <T size={15} weight="medium" style={{ flex: 1 }} numberOfLines={1}>Alle bilder og videoer</T>
            </Pressable>
            {albums.map((a, i) => {
              const st = albumTilstand(valg, a.id);
              return (
                <Pressable
                  key={a.id}
                  onPress={() => void saveSettings(trykkAlbum(valg, a.id))}
                  style={[s.album, i < albums.length - 1 && s.albumLine]}
                  accessibilityRole="button"
                  accessibilityLabel={`${a.title}: ${st === 'med' ? 'tas med' : st === 'uten' ? 'holdes utenfor' : 'ikke valgt'}`}
                >
                  <View style={[s.box, st === 'med' && s.boxOn, st === 'uten' && s.boxUt]}>
                    {st === 'med' ? <Icon name="check" size={14} color={colors.bgDeep} strokeWidth={2.6} /> : st === 'uten' ? <Icon name="minus" size={14} color={colors.bgDeep} strokeWidth={2.6} /> : null}
                  </View>
                  <View style={{ flex: 1 }}>
                    <T size={15} numberOfLines={1}>{a.title}</T>
                    {st === 'uten' ? <T size={11.5} color={colors.danger}>Holdes utenfor</T> : null}
                  </View>
                  <T size={12} mono color={colors.dim}>{count(a.assetCount)}</T>
                </Pressable>
              );
            })}
          </Card>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

/** Det som ikke er tatt vare på ennå, og hvorfor. */
function RestListe({ onLukk }: { onLukk: () => void }) {
  const [rader, setRader] = useState<RestRad[] | null>(null);
  const [feil, setFeil] = useState<string | null>(null);
  useEffect(() => {
    let levende = true;
    const hent = () => { restDetaljer().then((r) => { if (levende) setRader(r); }, (e: Error) => { if (levende) setFeil(e.message); }); };
    hent();
    const av = lyttRest(hent);
    return () => { levende = false; av(); };
  }, []);
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onLukk}>
      <SafeAreaView edges={Platform.OS === 'android' ? ['top', 'left', 'right', 'bottom'] : []} style={s.ark}>
        <View style={s.arkTopp}>
          <T weight="semibold" size={20} style={{ flex: 1 }}>Igjen{rader ? ` (${count(rader.length)})` : ''}</T>
          <Button title="Lukk" small variant="secondary" onPress={onLukk} />
        </View>
        {feil ? <T size={13.5} color={colors.danger} style={{ paddingHorizontal: 16 }}>{feil}</T> : rader === null ? <Loading /> : (
          <FlatList
            data={rader}
            keyExtractor={(r) => r.id}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}
            ListEmptyComponent={<T size={13.5} color={colors.dim}>Ingenting venter.</T>}
            renderItem={({ item, index }) => (
              <View style={[s.restRad, index < rader.length - 1 && s.albumLine]}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T size={14} numberOfLines={1}>{item.navn}</T>
                  <T size={12} color={item.grunn.startsWith('Feilet') ? colors.danger : colors.dim} numberOfLines={2}>{item.grunn}</T>
                </View>
                <T size={11.5} mono color={colors.faint}>{item.tatt ? shortDate(new Date(item.tatt).toISOString()) : ''}</T>
              </View>
            )}
          />
        )}
      </SafeAreaView>
    </Modal>
  );
}

/** Web: siden finnes fortsatt (lenker og bokmerker), men bruker samme opplasting som «Last opp» i toppen. */
function WebUpload() {
  const t = useOpplasting();
  return (
    <View style={{ flex: 1 }}>
      <Header back title="Last opp" />
      <Page maxWidth={720}>
        <Card style={{ padding: 20, gap: 14 }}>
          <T size={14} color={colors.dim} style={{ lineHeight: 21 }}>
            Velg bilder og videoer fra datamaskinen, eller slipp dem hvor som helst i vinduet. Det som allerede finnes på serveren, hoppes over. Backup som går av seg selv, finnes i appen for iPhone, iPad og Android.
          </T>
          <Button title="Velg filer" icon="upload" onPress={velgOgLastOpp} style={{ alignSelf: 'flex-start' }} />
          {t ? <T size={12.5} mono color={colors.dim}>{t.done} av {t.total}{t.skipped ? `  ·  ${t.skipped} fantes fra før` : ''}</T> : null}
        </Card>
      </Page>
    </View>
  );
}

const s = StyleSheet.create({
  kicker: { marginTop: 24, marginBottom: 10, marginLeft: 4 },
  album: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, height: 52 },
  albumLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  boxUt: { backgroundColor: colors.danger, borderColor: colors.danger },
  hoved: { gap: 12, padding: 22, borderRadius: 26, alignItems: 'center' },
  sentrert: { textAlign: 'center', maxWidth: 350 },
  start: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 22, minHeight: 48, borderRadius: 26, backgroundColor: colors.mint, marginTop: 6 },
  spor: { height: 10, borderRadius: 6, width: '100%', backgroundColor: colors.pine },
  linje: { width: '100%', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  detaljer: { flexDirection: 'row', gap: 4, alignItems: 'center' },
  server: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 16, paddingHorizontal: 12 },
  ark: { flex: 1, backgroundColor: colors.bg },
  arkTopp: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 18, paddingBottom: 10 },
  restRad: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  p: { lineHeight: 20, color: colors.text },
});
