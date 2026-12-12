import { useEffect, useState } from 'react';
import { FlatList, Linking, Modal, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import { api } from '../../../src/api';
import {
  backgroundAvailable, cancelBackup, enableBackup, lyttRest, resetBackup, restDetaljer, runBackup, saveSettings, useBackupStatus,
} from '../../../src/backup/engine';
import { albumTekst, albumTilstand, trykkAlbum, type AlbumValg, type RestRad } from '../../../src/backup/fremdrift';
import { adresseTekst, statusTekst } from '../../../src/backup/nett';
import { setUseLocal, sjekkLokal, useLokal } from '../../../src/lokal';
import { Icon } from '../../../src/components/Icon';
import { Button, Card, Header, IconButton, Kicker, Loading, Page, Progress, Row, T, Toggle } from '../../../src/components/ui';
import { ago, count, plural, shortDate } from '../../../src/format';
import { toast } from '../../../src/store';
import { colors } from '../../../src/theme';
import { albumNavn } from '../../../src/normalize';

/** Backup fra telefonen (iPhone, iPad, Android). På web: last opp filer fra datamaskinen. */
export default function Backup() {
  if (Platform.OS === 'web') return <WebUpload />;
  return <PhoneBackup />;
}

type DeviceAlbum = { id: string; title: string; assetCount: number };

function PhoneBackup() {
  const b = useBackupStatus();
  const l = useLokal();
  const [albums, setAlbums] = useState<DeviceAlbum[] | null>(null);
  const [perm, setPerm] = useState<'unknown' | 'granted' | 'limited' | 'denied'>('unknown');
  const [bg, setBg] = useState<'available' | 'restricted' | 'unavailable'>('unavailable');
  const [visAlbum, setVisAlbum] = useState(false);
  const [visRest, setVisRest] = useState(false);
  const [visInnst, setVisInnst] = useState(false);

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

  useEffect(() => { void sjekkLokal(); }, []);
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
  const progress = b.total ? b.backedUp / b.total : 0;
  const valg = { allPhotos: b.allPhotos, albumIds: b.albumIds, excludedAlbumIds: b.excludedAlbumIds ?? [] };

  return (
    <View style={{ flex: 1 }}>
      <Header
        back
        title="Backup"
        right={<IconButton icon="settings" label={visInnst ? 'Skjul innstillingene' : 'Vis innstillingene'} active={visInnst} onPress={() => setVisInnst((v) => !v)} />}
      />
      <Page maxWidth={720}>
        {/* 1. Album som tas med */}
        <Card style={s.kort}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, gap: 4 }}>
              <Kicker>Album som tas med</Kicker>
              <T size={15} weight="medium" numberOfLines={2}>{albumTekst(valg, albums ?? [])}</T>
            </View>
            <Button title="Velg" small variant="secondary" onPress={() => void velgAlbum()} />
          </View>
        </Card>

        {/* 2–4. Totalt, tatt vare på, igjen */}
        <View style={s.tall}>
          <Card style={[s.kort, s.tallKort]}>
            <Kicker>Totalt</Kicker>
            <T weight="semibold" size={26} style={s.tallTekst}>{count(b.total)}</T>
            <T size={12} color={colors.dim}>Unike bilder og videoer i albumene</T>
          </Card>
          <Card style={[s.kort, s.tallKort]}>
            <Kicker>Tatt vare på</Kicker>
            <T weight="semibold" size={26} color={colors.ok} style={s.tallTekst}>{count(b.backedUp)}</T>
            <T size={12} color={colors.dim}>Finnes på serveren</T>
          </Card>
          <Card style={[s.kort, s.tallKort]}>
            <Kicker>Igjen</Kicker>
            <T weight="semibold" size={26} color={b.remaining ? colors.accent : colors.text} style={s.tallTekst}>{count(b.remaining)}</T>
            {b.remaining ? (
              <Pressable onPress={() => setVisRest(true)} accessibilityRole="button" accessibilityLabel="Se detaljer" hitSlop={8}>
                <T size={12.5} weight="semibold" color={colors.accent}>Se detaljer</T>
              </Pressable>
            ) : <T size={12} color={colors.dim}>Ingenting venter</T>}
          </Card>
        </View>

        {perm === 'denied' ? (
          <Card style={{ padding: 16, marginTop: 14, gap: 10 }}>
            <T size={14}>Skjold Bilder har ikke tilgang til bildene dine.</T>
            <Button title="Åpne Innstillinger" small variant="secondary" onPress={() => void Linking.openSettings()} style={{ alignSelf: 'flex-start' }} />
          </Card>
        ) : null}
        {perm === 'limited' ? (
          <T size={12.5} color={colors.dim} style={{ marginTop: 10, marginHorizontal: 4 }}>Du har gitt tilgang til noen av bildene. Bare de blir tatt backup av.</T>
        ) : null}

        {/* 5. Slå på backup, med fremdrift */}
        <Card style={[s.kort, { marginTop: 14, gap: 12 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={[s.status, { backgroundColor: b.state === 'error' ? 'rgba(231,115,95,0.15)' : colors.accentSoft }]}>
              <Icon name="backup" size={22} color={b.state === 'error' ? colors.danger : b.state === 'done' ? colors.ok : colors.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <T weight="semibold" size={16}>Slå på backup</T>
              <T size={12.5} color={colors.dim}>{statusTekst(b)}{b.state !== 'waiting' && b.message ? ` · ${b.message}` : !b.message && b.lastRun ? ` · sjekket ${ago(b.lastRun)}` : ''}</T>
            </View>
            <Toggle value={b.enabled} onChange={enable} label="Slå backup av eller på" />
          </View>
          {b.enabled ? (
            <>
              <Progress value={progress} />
              <T size={12.5} mono color={colors.dim}>{Math.floor(progress * 100)} % · {count(b.backedUp)} av {count(b.total)}</T>
              {b.current ? (
                <View style={{ gap: 6 }}>
                  <T size={13} numberOfLines={1}>{b.current.steg ?? 'Laster opp'} {b.current.name}</T>
                  {b.current.steg ? null : <Progress value={b.current.progress} style={{ height: 4 }} />}
                </View>
              ) : null}
              <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                {running ? <Button title="Stopp" variant="secondary" small icon="close" onPress={cancelBackup} /> : <Button title="Ta backup nå" small icon="upload" onPress={() => void runBackup({ manual: true })} />}
              </View>
            </>
          ) : (
            <T size={13.5} color={colors.dim} style={{ lineHeight: 20 }}>
              Nye bilder og videoer lastes opp til {api.serverUrl.replace(/^https?:\/\//, '')} av seg selv. Det som alt finnes på serveren, lastes ikke opp på nytt.
            </T>
          )}
        </Card>

        {!visInnst ? (
          <Pressable onPress={() => setVisInnst(true)} style={s.innstLenke} accessibilityRole="button" accessibilityLabel="Innstillinger for backup">
            <Icon name="settings" size={16} color={colors.dim} />
            <T size={13} color={colors.dim}>Nett, tidspunkt og videoer</T>
          </Pressable>
        ) : (
          <>
            <Kicker style={s.kicker}>Nett</Kicker>
            <Card>
              <Row icon={l.useLocal && l.aktiv ? 'server' : 'cloud'} title={l.sjekker ? 'Sjekker …' : adresse} subtitle={adresseUnder} onPress={() => void sjekkLokal(true)} />
              <Row
                icon="server"
                title="Bruk lokalt nett når mulig"
                subtitle="Raskere hjemme, og ingen grense for store videoer"
                right={<Toggle value={l.useLocal} onChange={(v) => { void setUseLocal(v); if (!v && b.localOnly) void saveSettings({ localOnly: false }); }} label="Bruk lokalt nett når mulig" />}
              />
              <Row
                icon="server"
                title="Bare last opp på lokalt nett"
                subtitle="Venter til telefonen er hjemme"
                right={<Toggle value={b.localOnly} onChange={(v) => { if (v && !l.useLocal) void setUseLocal(true); void saveSettings({ localOnly: v }).then(() => runBackup()); }} label="Bare last opp på lokalt nett" />}
              />
              <Row icon="wifi" title="Bare på Wi-Fi" subtitle="Bruker ikke mobildata" right={<Toggle value={b.wifiOnly} onChange={(v) => { void saveSettings({ wifiOnly: v }).then(() => runBackup()); }} label="Bare på Wi-Fi" />} last />
            </Card>

            <Kicker style={s.kicker}>Når</Kicker>
            <Card>
              <Row icon="battery" title="Bare når den lader" right={<Toggle value={b.chargingOnly} onChange={(v) => void saveSettings({ chargingOnly: v })} label="Bare når den lader" />} />
              <Row icon="video" title="Ta med videoer" right={<Toggle value={b.videos} onChange={(v) => void saveSettings({ videos: v })} label="Ta med videoer" />} />
              <Row
                icon="refresh"
                title="I bakgrunnen"
                subtitle={bg === 'restricted' ? 'Slått av i systemet (Oppdatering i bakgrunnen / batterisparing)' : b.lastBackground ? `Sist i bakgrunnen ${ago(b.lastBackground)}` : 'Når systemet tillater det'}
                right={<Toggle value={b.background} onChange={(v) => void saveSettings({ background: v })} label="Backup i bakgrunnen" />}
              />
              <Row
                icon="refresh"
                title="Sjekk alt på nytt"
                subtitle="Glemmer hva som er sjekket, og spør serveren om alt igjen"
                onPress={async () => { await resetBackup(); void runBackup({ manual: true }); }}
                last
              />
            </Card>

            <Kicker style={s.kicker}>Om bakgrunnen</Kicker>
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
      <View style={s.ark}>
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
      </View>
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
      <View style={s.ark}>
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
      </View>
    </Modal>
  );
}

/** Web: velg filer og last dem opp. Sjekksummene sendes først, så det som finnes, hoppes over. */
function WebUpload() {
  const [state, setState] = useState<{ total: number; done: number; skipped: number; current: string | null; error: string | null } | null>(null);

  const pick = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = 'image/*,video/*';
    input.onchange = () => void upload([...(input.files ?? [])]);
    input.click();
  };

  const upload = async (files: File[]) => {
    if (!files.length) return;
    setState({ total: files.length, done: 0, skipped: 0, current: null, error: null });
    try {
      const sums: string[] = [];
      for (const f of files) {
        const d = await crypto.subtle.digest('SHA-1', await f.arrayBuffer());
        sums.push([...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join(''));
      }
      const existing = await api.checkChecksums(sums);
      let done = 0, skipped = 0;
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        if (existing.has(sums[i])) { skipped++; done++; setState((s0) => s0 && { ...s0, done, skipped }); continue; }
        setState((s0) => s0 && { ...s0, current: f.name });
        const form = new FormData();
        form.append('file', f, f.name);
        form.append('device_asset_id', `${f.name}-${f.size}-${f.lastModified}`);
        form.append('device_id', 'web');
        form.append('taken_at', new Date(f.lastModified).toISOString());
        form.append('checksum', sums[i]);
        const res = await fetch(`${api.serverUrl}/api/assets`, { method: 'POST', body: form, headers: api.authHeaders, credentials: 'include' });
        if (!res.ok) throw new Error(`${f.name}: serveren svarte ${res.status}.`);
        done++;
        setState((s0) => s0 && { ...s0, done });
      }
      setState((s0) => s0 && { ...s0, current: null });
      toast(`Lastet opp ${plural(done - skipped, 'fil', 'filer')}${skipped ? `, ${skipped} fantes fra før` : ''}`);
      api.changed();
    } catch (e) {
      setState((s0) => s0 && { ...s0, error: (e as Error).message, current: null });
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <Header back title="Last opp" />
      <Page maxWidth={720}>
        <Card style={{ padding: 20, gap: 14 }}>
          <T size={14} color={colors.dim} style={{ lineHeight: 21 }}>
            Velg bilder og videoer fra datamaskinen. Det som allerede finnes på serveren, hoppes over. Backup som går av seg selv, finnes i appen for iPhone, iPad og Android.
          </T>
          <Button title="Velg filer" icon="upload" onPress={pick} style={{ alignSelf: 'flex-start' }} />
          {state ? (
            <View style={{ gap: 8 }}>
              <Progress value={state.total ? state.done / state.total : 0} />
              <T size={12.5} mono color={colors.dim}>{state.done} av {state.total}{state.skipped ? `  ·  ${state.skipped} fantes fra før` : ''}</T>
              {state.current ? <T size={13} numberOfLines={1}>Laster opp {state.current}</T> : null}
              {state.error ? <T size={13} color={colors.danger}>{state.error}</T> : null}
            </View>
          ) : null}
        </Card>
      </Page>
    </View>
  );
}

const s = StyleSheet.create({
  status: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  kicker: { marginTop: 24, marginBottom: 10, marginLeft: 4 },
  album: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, height: 52 },
  albumLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  boxUt: { backgroundColor: colors.danger, borderColor: colors.danger },
  kort: { padding: 16 },
  tall: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 },
  tallKort: { flexGrow: 1, flexBasis: 140, gap: 4 },
  tallTekst: { letterSpacing: -0.6 },
  innstLenke: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'center', marginTop: 18, padding: 8 },
  ark: { flex: 1, backgroundColor: colors.bg },
  arkTopp: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 18, paddingBottom: 10 },
  restRad: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  p: { lineHeight: 20, color: colors.text },
});
