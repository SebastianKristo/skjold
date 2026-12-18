import { DEFAULT_LOGO } from '../../../src/logos';
import { WATCH } from '../../../src/watch';
import { go } from '../../../src/nav';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ActivityIndicator, Linking, Platform, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import * as ImagePicker from 'expo-image-picker';
import { SvgXml } from 'react-native-svg';
import { Avatar } from '../../../src/components/Avatar';
import { router, useLocalSearchParams } from 'expo-router';
import { bareEndret } from '../../../src/bareEndret';
import { EKSEMPEL_EKSTERN, api, type ClusterInfo, type LydBaseAuto } from '../../../src/api';
import { currentIcon } from '../../../src/appIcon';
import { useIsWide, useQuery } from '../../../src/hooks';
import { LOGOS } from '../../../src/logos';
import { Screen } from '../../../src/components/Screen';
import { Icon, type IconName } from '../../../src/components/Icon';
import { ANDROID_UPDATES, checkAndroidUpdate, currentBuild, installAndroidUpdate } from '../../../src/androidUpdate';
import { showMenu } from '../../../src/components/Menu';
import { Button, Card, Chip, Logo, Row, T } from '../../../src/components/ui';
import { toast } from '../../../src/toast';
import { newText, updateLabel, useServerUpdate } from '../../../src/serverUpdate';
import { colors, fonts, radius, sourceColor } from '../../../src/theme';
import type { LyricsScanState, PlaylistSyncState, PredictState, SourceKind, SourceInfo, User } from '../../../src/types';
import { YUBAL_ENABLED } from '../../../src/features';
import { RADIO_NIVAER, settRadioNiva, useRadioNiva } from '../../../src/radioValg';
import { OFFLINE_SUPPORTED, formatBytes, useOffline } from '../../../src/offline';
import { OfflineStorage } from '../../../src/components/OfflineButton';
import { APP_NAME } from '../../../src/brand';
import { PodkastLagringKort, RadioKort } from '../../../src/components/PodkastLagring';
import { visNyheter } from '../../../src/components/Nyheter';

/** Serveren: versjon, og (for admin) se etter og installer oppdateringer rett fra appen. */
const SLAG_NAVN = { lokal: 'lokal', tailscale: 'Tailscale', ekstern: 'ekstern' } as const;

/**
 * Lokal (hjemme) og ekstern (ute) adresse. Appen bruker den beste som svarer: lokal, så Tailscale, så ekstern.
 * «Glem server» fjerner adressene og innloggingen, så du kan velge serveren på nytt.
 */
function AddressCard() {
  const [local, setLocal] = useState(api.localUrl);
  const [external, setExternal] = useState(api.externalUrl);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [glem, setGlem] = useState(false);
  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await api.setAddresses(local, external);
      await api.pickAddress();
      const naa = api.serverUrl.replace(/^https?:\/\//, '');
      const svarer = Boolean(api.serverUrl && (await api.probe(api.serverUrl, 2500)));
      setMsg(svarer
        ? { ok: true, text: `Lagret. Bruker nå ${naa} (${SLAG_NAVN[api.adresseSlag()]}).` }
        : { ok: false, text: `Lagret, men ingen av adressene svarer nå. Sjekk adressene, eller trykk «Glem server».` });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const findHome = async () => {
    setBusy(true);
    setMsg({ ok: true, text: 'Søker i hjemmet ditt …' });
    let hit = '';
    await api.discover((x) => { if (!hit) { hit = x.url; setLocal(x.url); } });
    setBusy(false);
    setMsg(hit ? { ok: true, text: `Fant ${hit.replace(/^https?:\/\//, '')}. Trykk Lagre.` } : { ok: false, text: 'Fant ingen server på hjemmenettet.' });
  };
  return (
    <Card style={{ marginHorizontal: 16, padding: 14, gap: 8, marginTop: 10 }}>
      <T weight="bold">Adresser</T>
      <T size={13} color={colors.textDim}>Appen bruker den adressen som svarer: lokal først, så Tailscale, så ekstern. Nå: {api.serverUrl.replace(/^https?:\/\//, '')} ({SLAG_NAVN[api.adresseSlag()]})</T>
      <T size={12} weight="bold" color={colors.textDim}>LOKAL (HJEMME)</T>
      <TextInput keyboardAppearance="dark" value={local} onChangeText={setLocal} placeholder="http://192.168.1.20:4747" placeholderTextColor={colors.textFaint} autoCapitalize="none" autoCorrect={false} keyboardType="url" style={s.input} accessibilityLabel="Lokal adresse" />
      <T size={12} weight="bold" color={colors.textDim}>EKSTERN (UTE)</T>
      <TextInput keyboardAppearance="dark" value={external} onChangeText={setExternal} placeholder={EKSEMPEL_EKSTERN} placeholderTextColor={colors.textFaint} autoCapitalize="none" autoCorrect={false} keyboardType="url" style={s.input} accessibilityLabel="Ekstern adresse" />
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
        <Button title="Lagre" onPress={save} loading={busy} />
        <Button title="Finn hjemme" variant="secondary" onPress={findHome} disabled={busy} />
      </View>
      {msg ? <T size={13} color={msg.ok ? colors.ok : colors.danger}>{msg.text}</T> : null}
      <Row onPress={() => (glem ? void api.forgetServer() : setGlem(true))} style={{ paddingHorizontal: 0, marginTop: 4 }} accessibilityRole="button" accessibilityLabel="Glem server">
        <Icon name="logout" size={18} color={colors.danger} />
        <View style={{ flex: 1 }}>
          <T color={colors.danger}>{glem ? 'Trykk igjen for å glemme serveren' : 'Glem server'}</T>
          <T size={12} color={colors.textDim}>Fjerner adressene og logger deg ut. Du velger serveren på nytt.</T>
        </View>
      </Row>
    </Card>
  );
}

/** Android: se om det finnes en nyere versjon, og installer den rett fra appen. */
function AndroidUpdateRow() {
  const q = useQuery(() => checkAndroidUpdate(), []);
  const [p, setP] = useState<number | null>(null);
  const u = q.data;
  const detail = q.loading ? 'Sjekker …' : !u ? 'Fikk ikke sjekket' : !u.configured ? 'Admin må legge inn en GitHub-nøkkel' : u.error ? u.error : u.available ? `Bygg ${u.latest!.versionCode} er klart (du har ${currentBuild() || '?'})` : `Du har nyeste versjon (bygg ${currentBuild() || '?'})`;
  return (
    <Row
      onPress={() => (u?.available ? void installAndroidUpdate((x) => setP(x)).finally(() => setP(null)) : q.reload())}
      style={s.divider}
      accessibilityRole="button"
    >
      <Icon name="download" size={20} color={u?.available ? colors.accent : colors.textDim} />
      <View style={{ flex: 1 }}>
        <T>{u?.available ? 'Oppdater appen' : 'Se etter oppdatering'}</T>
        <T size={12} color={colors.textDim}>{p !== null ? `Laster ned … ${Math.round(p * 100)} %` : detail}</T>
      </View>
      {p !== null ? <ActivityIndicator color={colors.text} /> : null}
    </Row>
  );
}

/** Admin: GitHub-nøkkel (bare lesetilgang til repoet), så serveren kan hente nye Android-bygg til appen. */
/** Passkeys (bare i nettleseren over https): logg inn med Face ID / Touch ID / passordbehandler i stedet for passord. */
const PASSKEYS = Platform.OS === 'web' && typeof window !== 'undefined' && 'PublicKeyCredential' in window && (window.location?.protocol === 'https:' || window.location?.hostname === 'localhost');
/**
 * Passkeys. Koblet til Skjold Cloud: den universelle Skjold-passkeyen øverst (virker i alle Skjold-tjenestene, lages og
 * administreres i Skjold Cloud). De lokale passkeyene («Bare for denne serveren») er valgfrie, som reserve.
 */
function PasskeysSection() {
  const info = useQuery(() => (api.serverUrl ? api.skjoldInfo(api.serverUrl) : Promise.resolve(null)), []);
  const universal = info.data?.passkey ? info.data : null;
  if (!universal && !PASSKEYS) return null;
  const manage = () => {
    const url = universal?.passkeyAccountUrl;
    if (!url) return;
    if (Platform.OS === 'web') window.open(url, '_blank', 'noopener');
    else void Linking.openURL(url);
  };
  return (
    <>
      <T size={13} weight="semibold" color={colors.textDim} style={{ paddingHorizontal: 20, paddingTop: 22, paddingBottom: 8 }}>PASSKEYS</T>
      {universal ? (
        <Card style={{ marginHorizontal: 16, padding: 14, gap: 10, borderWidth: 1, borderColor: 'rgba(217,164,65,0.35)' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Icon name="lock" size={18} color={colors.gold} />
            <T weight="semibold" style={{ flex: 1 }}>Skjold-passkey (universell)</T>
          </View>
          <T size={13} color={colors.textDim} style={{ lineHeight: 19 }}>
            Én passkey for alle Skjold-tjenestene: Musikk, Media, Drive, Bilder og resten. «Logg inn med passkey» bruker den, med ett trykk på Face ID eller Touch ID.
          </T>
          {universal.passkeyAccountUrl ? (
            <View style={{ flexDirection: 'row' }}>
              <Button title="Administrer i Skjold Cloud" icon="globe" onPress={manage} />
            </View>
          ) : null}
        </Card>
      ) : null}
      {PASSKEYS ? <PasskeyCard universal={Boolean(universal)} /> : null}
    </>
  );
}

function PasskeyCard({ universal }: { universal: boolean }) {
  const list = useQuery(() => api.passkeys(), []);
  const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    try {
      await api.passkeyRegister(navigator.userAgent.includes('Mac') ? 'Mac' : navigator.userAgent.includes('iPhone') ? 'iPhone' : 'Nettleser');
      toast('Passkey lagt til – neste gang kan du logge inn uten passord');
      list.reload();
    } catch (e) {
      const n = (e as Error).name;
      if (n !== 'NotAllowedError' && n !== 'AbortError') toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Card style={{ marginHorizontal: 16, marginTop: universal ? 10 : 0, padding: 14, gap: 10 }}>
        {universal ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <T weight="semibold" style={{ flex: 1 }}>Bare for denne serveren</T>
            <T size={12} weight="semibold" color={colors.textFaint}>Valgfritt</T>
          </View>
        ) : null}
        <T size={13} color={colors.textDim} style={{ lineHeight: 19 }}>
          {universal
            ? 'Lokale passkeys virker bare her. Du trenger dem ikke når du har Skjold-passkeyen.'
            : 'Logg inn med Face ID, Touch ID eller passordbehandleren din i stedet for passord. Passkeyen lagres på enheten (og i iCloud-nøkkelringen), ikke på serveren.'}
        </T>
        {(list.data?.passkeys ?? []).map((p) => (
          <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Icon name="lock" size={16} color={colors.textDim} />
            <View style={{ flex: 1 }}>
              <T weight="semibold">{p.name ?? 'Passkey'}</T>
              <T size={12} color={colors.textFaint}>Lagt til {new Date(p.created_at).toLocaleDateString('nb-NO')}{p.last_used ? ` · sist brukt ${new Date(p.last_used).toLocaleDateString('nb-NO')}` : ''}</T>
            </View>
            <Pressable onPress={() => void api.removePasskey(p.id).then(() => list.reload())} hitSlop={8} accessibilityRole="button" accessibilityLabel="Fjern passkey">
              <Icon name="trash" size={18} color={colors.textDim} />
            </Pressable>
          </View>
        ))}
        <View style={{ flexDirection: 'row' }}>
          <Button title={busy ? 'Venter …' : universal ? 'Legg til lokal passkey' : 'Legg til passkey'} onPress={() => void add()} disabled={busy} />
        </View>
      </Card>
    </>
  );
}

function GitHubTokenCard() {
  const st = useQuery(() => api.settings(), []);
  const [v, setV] = useState('');
  const save = (token: string | null) => api.saveSettings({ githubToken: token }).then(() => { setV(''); st.reload(); toast(token ? 'GitHub-nøkkelen er lagret' : 'GitHub-nøkkelen er fjernet'); });
  return (
    <>
      <T size={13} weight="semibold" color={colors.textDim} style={{ paddingHorizontal: 20, paddingTop: 22, paddingBottom: 8 }}>ANDROID-OPPDATERINGER</T>
      <Card style={{ marginHorizontal: 16, padding: 14, gap: 10 }}>
        <T size={13} color={colors.textDim} style={{ lineHeight: 19 }}>
          {st.data?.githubToken
            ? 'Android-appen henter nye bygg fra det offentlige skjold-repoet via serveren. Nøkkelen trengs ikke lenger, den brukes bare for eldre bygg i skjold-klang. Du kan fjerne den.'
            : 'Android-appen henter nye bygg fra det offentlige skjold-repoet via serveren. Det trengs ingen GitHub-nøkkel.'}
        </T>
        <TextInput keyboardAppearance="dark" value={v} onChangeText={setV} placeholder={st.data?.githubToken ? 'Ny nøkkel (valgfritt)' : 'github_pat_…'} placeholderTextColor={colors.textFaint} autoCapitalize="none" autoCorrect={false} secureTextEntry style={s.input} accessibilityLabel="GitHub-nøkkel" />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button title="Lagre" onPress={() => v.trim() && void save(v.trim())} disabled={!v.trim()} />
          {st.data?.githubToken ? <Button title="Fjern" variant="secondary" onPress={() => void save(null)} /> : null}
        </View>
      </Card>
    </>
  );
}

function ServerCard({ admin, version }: { admin: boolean; version?: string }) {
  const { d, st, working, restarting } = useServerUpdate(admin);
  const behind = st?.behind ?? 0;
  const status = !admin || !d ? null
    : !d.installed ? (d.docker ? 'Installer Skjold Oppdaterer for å oppdatere herfra' : 'Slå på oppdatering fra appen')
    : restarting ? 'Starter på nytt …'
    : working ? (updateLabel(d, st?.state ?? '') ?? 'Oppdaterer …')
    : st?.state === 'failed' ? 'Siste oppdatering feilet'
    : behind > 0 ? (d.mode === 'docker' ? newText(d, behind) : `${newText(d, behind)} klar`)
    : 'Du har nyeste versjon';
  return (
    <Card style={{ marginHorizontal: 16 }}>
      <View style={{ padding: 14, gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={[s.dot, { backgroundColor: restarting ? colors.gold : colors.ok }]} />
          <T weight="bold" style={{ flex: 1 }}>{APP_NAME}-serveren</T>
          <T size={12} color={colors.textFaint}>{version ? `v${version}` : ''}{st?.current.hash ? ` · ${st.current.hash}` : ''}</T>
        </View>
        <T size={12} color={colors.textDim} style={{ fontFamily: fonts.mono }}>{api.serverUrl}</T>
      </View>
      {admin ? (
        <Row onPress={() => go('/updates')} style={s.divider} accessibilityRole="button" accessibilityLabel="Oppdateringer">
          <Icon name="download" size={20} color={behind > 0 ? colors.accent : colors.textDim} />
          <View style={{ flex: 1 }}>
            <T>Oppdateringer og endringslogg</T>
            {status ? <T size={12} color={behind > 0 ? colors.teal : st?.state === 'failed' ? colors.danger : colors.textDim}>{status}</T> : null}
          </View>
          {behind > 0 ? <View style={s.badge}><T size={12} weight="bold" color={colors.bgDeep}>{behind}</T></View> : null}
          <Icon name="chevronRight" size={16} color={colors.textFaint} />
        </Row>
      ) : null}
    </Card>
  );
}

/**
 * DLNA-spillerne og «Søk etter spillere»: hvor hver ble funnet (serveren selv, Skjold-finner, en Skjold-enhet,
 * nettsøket), «Legg til DLNA-spiller» for hånd, og Lyrion-serverne som er lagt til av seg selv.
 */
function DlnaDel({ etterSøk }: { etterSøk: () => void }) {
  const st = useQuery(() => api.dlnaInnstillinger(), []);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState<'legg' | 'sok' | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const legg = async () => {
    setBusy('legg');
    setMsg(null);
    try {
      const r = await api.leggTilDlna(url.trim());
      setMsg({ ok: true, text: `La til ${r.navn}.` });
      setUrl('');
      st.reload();
      etterSøk();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };
  const søk = async () => {
    setBusy('sok');
    setMsg(null);
    try {
      const r = await api.outputsSok();
      setMsg({ ok: true, text: `Fant ${r.dlna} DLNA-spiller${r.dlna === 1 ? '' : 'e'} og ${r.lyrion} Lyrion-server${r.lyrion === 1 ? '' : 'e'}.${r.nettsok && r.nett.length ? ` Nettsøket så i ${r.nett.map((n) => `${n}.0/24`).join(', ')}.` : ''}` });
      st.reload();
      etterSøk();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };
  const d = st.data;
  return (
    <>
      <T size={12} weight="semibold" color={colors.textDim}>DLNA-SPILLERE</T>
      <T size={12} color={colors.textFaint}>TV-er, forsterkere og høyttalere med DLNA/UPnP. Serveren holder køen, og spilleren henter sangene fra hjemmenettet (samme adresse som Skjold-enhetene).</T>
      {d?.spillere.length ? d.spillere.map((p) => (
        <Row key={p.id} style={{ alignItems: 'center', gap: 10 }}>
          <Icon name="dlna" size={18} color={p.svarer ? colors.text : colors.textFaint} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T weight="semibold" numberOfLines={1}>{p.navn}</T>
            <T size={11} color={colors.textFaint} numberOfLines={2}>{[p.kilder.join(', '), p.svarer ? null : 'svarer ikke', p.gapless === true ? 'uten pause mellom sangene' : null].filter(Boolean).join(' · ')}</T>
          </View>
          {p.manuell ? <Button title="Fjern" variant="ghost" onPress={() => void api.fjernDlna(p.location).then(() => { st.reload(); etterSøk(); })} /> : null}
        </Row>
      )) : <T size={12} color={colors.textDim}>{st.loading && !d ? 'Leter …' : 'Ingen DLNA-spillere funnet ennå.'}</T>}
      {d?.finner ? (
        <T size={12} color={d.finner.koblet ? colors.ok : colors.textDim}>
          {d.finner.koblet ? `Skjold-finner er koblet til (${d.finner.url}).` : d.finner.feil ?? 'Skjold-finner er ikke koblet til.'}
        </T>
      ) : null}
      {d && !d.ssdp && !d.finner?.koblet ? (
        <T size={12} color={colors.textFaint}>I Docker med vanlig nettverk finner ikke serveren spillerne selv. Installer Skjold-finner (malen skjold-finner), så finnes de av seg selv. Ellers: legg dem til under.</T>
      ) : null}
      <Row style={{ gap: 10, alignItems: 'center' }}>
        <TextInput keyboardAppearance="dark" value={url} onChangeText={setUrl} placeholder="http://192.168.1.40:49152/description.xml" placeholderTextColor={colors.textFaint} autoCapitalize="none" autoCorrect={false} style={[s.input, { flex: 1 }]} accessibilityLabel="Adressen til DLNA-spillerens beskrivelse" onSubmitEditing={() => void legg()} />
        <Button title="Legg til" variant="secondary" loading={busy === 'legg'} disabled={!/^https?:\/\//i.test(url.trim()) || Boolean(busy)} onPress={() => void legg()} />
      </Row>
      <T size={11} color={colors.textFaint}>«Legg til DLNA-spiller»: adressen til spillerens beskrivelse (description-XML). Den står ofte i spillerens app eller på ruteren.</T>
      {d && d.lyrion.length > 1 ? (
        <>
          <T size={12} weight="semibold" color={colors.textDim}>LYRION-SERVERE</T>
          {d.lyrion.map((l) => <T key={l.url} size={12} color={colors.textDim}>{l.navn} · {l.url} · {l.funnet}</T>)}
        </>
      ) : null}
      <Button title="Søk etter spillere" variant="secondary" loading={busy === 'sok'} disabled={Boolean(busy)} onPress={() => void søk()} />
      {d?.sok.nettsok ? <T size={11} color={colors.textFaint}>Nettsøket kjørte sist {new Date(d.sok.nettsok).toLocaleString('nb-NO')}.</T> : null}
      {msg ? <T size={13} color={msg.ok ? colors.ok : colors.danger}>{msg.text}</T> : null}
    </>
  );
}

/** Lyrion og Skjold: hvor Klang finner Squeezebox-, Skjold- og Røst-spillerne. */
function OutputsCard() {
  const st = useQuery(() => api.outputSettings(), []);
  const [lms, setLms] = useState('');
  const [skjold, setSkjold] = useState('');
  const [base, setBase] = useState('');
  const [enhetBase, setEnhetBase] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const spillere = useQuery(() => api.outputs(), []);
  const [tester, setTester] = useState<string | null>(null);
  const [testSvar, setTestSvar] = useState<{ id: string; ok: boolean; tekst: string; råd?: string; prøvd?: string[] } | null>(null);
  const testEnhet = async (id: string) => {
    setTester(id);
    setTestSvar(null);
    try {
      const r = await api.outputTest(id);
      setTestSvar({ id, ok: r.ok, tekst: r.ok ? r.melding : `${r.melding}. ${r.årsak ?? ''}`.trim(), råd: r.ok ? undefined : r.råd, prøvd: r.prøvd });
      // Testen kan ha funnet og lagret en adresse som virker: vis den.
      if (r.byttet || r.prøvd?.length) st.reload();
    } catch (e) {
      setTestSvar({ id, ok: false, tekst: (e as Error).message });
    } finally {
      setTester(null);
    }
  };
  useEffect(() => {
    if (!st.data) return;
    setLms(st.data.lmsUrl ?? '');
    setSkjold(st.data.skjoldHosts ?? '');
    setBase(st.data.streamBase ?? '');
    setEnhetBase(st.data.streamBaseEnhet ?? '');
  }, [st.data]);
  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      // Bare feltene du har endret. Da sendes aldri en verdi tilbake som du ikke har skrevet inn selv.
      const r = await api.saveOutputSettings(bareEndret({ lmsUrl: lms, skjoldHosts: skjold, streamBase: base, streamBaseEnhet: enhetBase }, st.data));
      setMsg({ ok: true, text: `Fant ${r.players} spillere i Lyrion${r.skjold ? ` og ${r.skjold} Skjold-enheter` : ''}${r.merknad ? `. ${r.merknad}` : ''}` });
      st.reload();
      spillere.reload();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  /** «Brukes nå: …», og adressene som ble prøvd og ikke svarte. */
  const brukesNå = (a?: LydBaseAuto) => (a ? (
    <>
      <T size={12} color={a.sjekket ? colors.ok : colors.textDim}>Brukes nå: {a.url} ({a.tekst})</T>
      {!a.sjekket && a.prøvd?.length ? a.prøvd.map((p) => <T key={p} size={11} color={colors.textFaint}>Svarte ikke: {p}</T>) : null}
    </>
  ) : null);
  return (
    <Card style={{ marginHorizontal: 16, padding: 14, gap: 10 }}>
      <T size={13} color={colors.textDim}>
        Spill på Skjold S1, Node, Touch og Røst, og på Squeezebox-spillere. De styres gjennom Lyrion Music Server, så køen fortsetter selv om telefonen sover.
      </T>
      <T size={12} weight="semibold" color={colors.textDim}>LYRION</T>
      {/* Tomt felt: serveren finner Lyrion selv (stacken, verten, gatewayen, UDP 3483). Det du skriver inn, overstyrer. */}
      {!lms.trim() && st.data?.lmsAuto ? (
        <T size={12} color={colors.ok}>Funnet automatisk: {st.data.lmsAuto.url}{st.data.lmsAuto.name ? ` (${st.data.lmsAuto.name})` : ''}</T>
      ) : !lms.trim() && st.data?.lmsFeil ? (
        <T size={12} color={colors.textDim}>{st.data.lmsFeil}</T>
      ) : null}
      <TextInput keyboardAppearance="dark" value={lms} onChangeText={setLms} placeholder={st.data?.lmsAuto ? `Tomt = ${st.data.lmsAuto.url}` : 'Tomt = finn selv, eller 192.168.1.20:9000 (flere med komma)'} placeholderTextColor={colors.textFaint} autoCapitalize="none" autoCorrect={false} style={s.input} accessibilityLabel="Lyrion-adresse" />
      <T size={12} weight="semibold" color={colors.textDim}>EN SKJOLD-ENHET (FINNER DE ANDRE)</T>
      <TextInput keyboardAppearance="dark" value={skjold} onChangeText={setSkjold} placeholder="192.168.1.30 (valgfritt: de som spiller via Lyrion, finnes selv)" placeholderTextColor={colors.textFaint} autoCapitalize="none" autoCorrect={false} style={s.input} accessibilityLabel="Skjold-adresse" />
      <T size={12} weight="semibold" color={colors.textDim}>ADRESSEN LYRION HENTER MUSIKK FRA</T>
      {/* Tomt felt: serveren velger selv adressen på hjemmenettet som svarer (ikke den offentlige). */}
      {!base.trim() ? brukesNå(st.data?.streamBaseAuto) : null}
      <TextInput keyboardAppearance="dark" value={base} onChangeText={setBase} placeholder={st.data?.streamBaseAuto ? `Tomt = ${st.data.streamBaseAuto.url}` : 'Tomt = finn selv, eller http://192.168.1.20:4747'} placeholderTextColor={colors.textFaint} autoCapitalize="none" autoCorrect={false} style={s.input} accessibilityLabel="Serveradresse for Lyrion" />
      <T size={12} weight="semibold" color={colors.textDim}>ADRESSEN SKJOLD-ENHETENE HENTER MUSIKK FRA</T>
      {!enhetBase.trim() ? brukesNå(st.data?.streamBaseEnhetAuto) : null}
      <TextInput keyboardAppearance="dark" value={enhetBase} onChangeText={setEnhetBase} placeholder={st.data?.streamBaseEnhetAuto ? `Tomt = ${st.data.streamBaseEnhetAuto.url}` : 'Tomt = finn selv, eller http://192.168.1.20:4747'} placeholderTextColor={colors.textFaint} autoCapitalize="none" autoCorrect={false} style={s.input} accessibilityLabel="Serveradresse for Skjold-enhetene" />
      <T size={12} color={colors.textFaint}>La feltene stå tomme, så velger serveren adressen sin på hjemmenettet, og testen under finner den som virker. Det ene feltet overstyrer ikke det andre. Skriv inn en adresse bare hvis enhetene ikke får spilt.</T>
      {st.data?.streamBaseFjernet ? <T size={12} color={colors.textDim}>Den offentlige adressen {st.data.streamBaseFjernet} er fjernet fra feltet. Den brukes bare når ingen adresse på hjemmenettet virker.</T> : null}
      <Button title="Lagre og finn enheter" onPress={save} loading={busy} disabled={!lms.trim() && !st.data?.lmsAuto} />
      {msg ? <T size={13} color={msg.ok ? colors.ok : colors.danger}>{msg.text}</T> : null}
      <DlnaDel etterSøk={() => spillere.reload()} />
      {spillere.data?.outputs.length ? (
        <>
          <T size={12} weight="semibold" color={colors.textDim}>TEST AVSPILLING PÅ ENHETEN</T>
          <T size={12} color={colors.textFaint}>Enheten spiller en kort tone fra Skjold Musikk. Kommer den ikke fram, prøves de andre adressene etter tur, og den første som virker, brukes.</T>
          {spillere.data.outputs.map((o) => (
            <View key={o.id} style={{ gap: 4 }}>
              <Row style={{ alignItems: 'center', gap: 10 }}>
                <T weight="semibold" style={{ flex: 1 }} numberOfLines={1}>{o.name}</T>
                <Button title="Test avspilling på enheten" variant="secondary" loading={tester === o.id} disabled={Boolean(tester)} onPress={() => void testEnhet(o.id)} />
              </Row>
              {testSvar?.id === o.id ? (
                <>
                  <T size={13} color={testSvar.ok ? colors.ok : colors.danger}>{testSvar.tekst}</T>
                  {testSvar.råd ? <T size={12} color={colors.textDim}>{testSvar.råd}</T> : null}
                  {testSvar.prøvd?.length ? testSvar.prøvd.map((p) => <T key={p} size={11} color={colors.textFaint}>Prøvd: {p}</T>) : null}
                </>
              ) : null}
            </View>
          ))}
        </>
      ) : null}
    </Card>
  );
}

/** Podme-abonnementet: podkastene du følger der, med premium-episoder, vises under Podkaster. */
function PodmeCard() {
  const st = useQuery(() => api.podme(), []);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [editing, setEditing] = useState(false);
  useEffect(() => { if (st.data?.email) setEmail(st.data.email); }, [st.data?.email]);
  const configured = Boolean(st.data?.configured);
  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api.setPodme(email.trim(), password);
      setMsg({ ok: true, text: `Logget inn${r.username ? ` som ${r.username}` : ''}${r.subscriptions ? ' · abonnement funnet' : ''}` });
      setPassword('');
      setEditing(false);
      st.reload();
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card style={{ marginHorizontal: 16, padding: 14, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ paddingHorizontal: 6, height: 20, borderRadius: 4, backgroundColor: '#E5004B', justifyContent: 'center' }}>
          <T size={11} weight="extrabold" color="#fff">PODME</T>
        </View>
        <T weight="bold" style={{ flex: 1 }} numberOfLines={1}>{configured ? st.data?.email : 'Ikke koblet til'}</T>
        {configured && !editing ? <View style={[s.dot, { backgroundColor: st.data?.loggedIn ? colors.ok : colors.gold }]} /> : null}
      </View>
      <T size={13} color={colors.textDim}>
        Podkastene du følger i Podme, også premium-episodene i abonnementet ditt, kommer under Podkaster og kan lastes ned. Logg inn med Schibsted-kontoen du bruker i Podme. Bare du (admin) ser dem. Det du hører synkes begge veier: plassen og «hørt» sendes til Podme, og det du har hørt i Podme-appen vises her.
      </T>
      {!configured || editing ? (
        <>
          <TextInput keyboardAppearance="dark" value={email} onChangeText={setEmail} placeholder="E-post" placeholderTextColor={colors.textFaint} autoCapitalize="none" keyboardType="email-address" autoComplete="email" style={s.input} accessibilityLabel="Podme e-post" />
          <TextInput keyboardAppearance="dark" value={password} onChangeText={setPassword} placeholder={configured ? 'Nytt passord (tomt = behold)' : 'Passord'} placeholderTextColor={colors.textFaint} secureTextEntry autoComplete="password" style={s.input} accessibilityLabel="Podme passord" onSubmitEditing={save} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title="Logg inn og test" onPress={save} loading={busy} disabled={!email.trim() || (!configured && !password)} />
            {editing ? <Button title="Avbryt" variant="ghost" onPress={() => setEditing(false)} /> : null}
          </View>
        </>
      ) : (
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <Button title="Test innlogging" variant="secondary" loading={busy} onPress={async () => {
            setBusy(true);
            setMsg(null);
            try {
              const r = await api.podme(true);
              setMsg(r.error ? { ok: false, text: r.error } : { ok: true, text: `Logget inn${r.username ? ` som ${r.username}` : ''}` });
              st.reload();
            } catch (err) {
              setMsg({ ok: false, text: (err as Error).message });
            } finally {
              setBusy(false);
            }
          }} />
          <Button title="Synk historikk" variant="secondary" loading={busy} onPress={async () => {
            setBusy(true);
            setMsg(null);
            try {
              const r = await api.podmeSync();
              setMsg({ ok: true, text: `Synket med Podme: ${r.imported} hentet, ${r.pushed} sendt` });
            } catch (err) {
              setMsg({ ok: false, text: (err as Error).message });
            } finally {
              setBusy(false);
            }
          }} />
          <Button title="Endre" variant="ghost" onPress={() => setEditing(true)} />
          <Button title="Koble fra" variant="ghost" onPress={() => api.removePodme().then(() => { setMsg(null); st.reload(); })} />
        </View>
      )}
      {msg ? <T size={13} color={msg.ok ? colors.ok : colors.danger}>{msg.text}</T> : null}
      {!msg && st.data?.error ? <T size={13} color={colors.danger}>Siste feil: {st.data.error}</T> : null}
    </Card>
  );
}

/** Bøker: mappene på serveren og Audiobookshelf (valgfritt), og «Let etter nye bøker». */
function BooksCard() {
  const st = useQuery(() => api.bookSettings(), []);
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState<'lagre' | 'skann' | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { if (st.data?.absUrl) setUrl(st.data.absUrl); }, [st.data?.absUrl]);
  const save = async () => {
    setBusy('lagre');
    setMsg(null);
    try {
      const r = await api.saveBookSettings({ absUrl: url.trim(), ...(token ? { absToken: token.trim() } : {}) });
      const a = r.audiobookshelf;
      setMsg(!a ? { ok: true, text: 'Audiobookshelf er slått av.' } : a.ok ? { ok: true, text: `Koblet til · ${a.libraries} bibliotek${a.libraries === 1 ? '' : 'er'}. Bøkene hentes nå.` } : { ok: false, text: a.error ?? 'Fikk ikke kontakt' });
      setToken('');
      st.reload();
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(null);
    }
  };
  const scan = async () => {
    setBusy('skann');
    setMsg(null);
    try {
      const r = await api.scanBooks();
      setMsg({ ok: !r.errors.length, text: `${r.audiobooks} lydbøker og ${r.ebooks} e-bøker${r.errors.length ? `. Feil: ${r.errors.slice(0, 2).join('; ')}` : ''}` });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(null);
    }
  };
  const d = st.data;
  return (
    <Card style={{ marginHorizontal: 16, padding: 14, gap: 10 }}>
      <T weight="bold">Mapper på serveren</T>
      <T size={13} color={colors.textDim}>Lydbøker: {d?.audioDir ?? 'ikke satt (KLANG_LYDBOK_DIR)'}</T>
      <T size={13} color={colors.textDim}>E-bøker: {d?.ebookDir ?? 'ikke satt (KLANG_EBOK_DIR)'}</T>
      <T size={12} color={colors.textFaint} style={{ lineHeight: 18 }}>Én mappe per lydbok (.m4b eller .mp3/.m4a/.flac/.ogg). E-bøker: .epub, .pdf og .cbz. Serveren ser etter nye bøker hver 6. time.</T>
      <Button title="Let etter nye bøker" variant="secondary" onPress={scan} loading={busy === 'skann'} />
      <T weight="bold" style={{ marginTop: 8 }}>Audiobookshelf (valgfritt)</T>
      <T size={13} color={colors.textDim}>Bøkene i Audiobookshelf kommer med under Bøker. API-tokenet finner du i Audiobookshelf under Innstillinger → Brukere.</T>
      <TextInput keyboardAppearance="dark" value={url} onChangeText={setUrl} placeholder="https://bok.eksempel.no" placeholderTextColor={colors.textFaint} autoCapitalize="none" keyboardType="url" style={s.input} accessibilityLabel="Adressen til Audiobookshelf" />
      <TextInput keyboardAppearance="dark" value={token} onChangeText={setToken} placeholder={d?.absToken ? 'Nytt API-token (tomt = behold)' : 'API-token'} placeholderTextColor={colors.textFaint} secureTextEntry autoCapitalize="none" style={s.input} accessibilityLabel="API-token til Audiobookshelf" onSubmitEditing={save} />
      <Button title={url.trim() ? 'Lagre og test' : 'Lagre'} onPress={save} loading={busy === 'lagre'} />
      {msg ? <T size={13} color={msg.ok ? colors.ok : colors.danger}>{msg.text}</T> : null}
    </Card>
  );
}

/** Hent sangtekster til hele biblioteket fra LRCLIB (bakgrunnsjobb på serveren). */
function LyricsCard() {
  const [st, setSt] = useState<LyricsScanState | null>(null);
  useEffect(() => {
    let alive = true;
    const poll = () => api.lyricsScan().then((x) => alive && setSt(x)).catch(() => undefined);
    poll();
    const iv = setInterval(poll, 2000);
    return () => { alive = false; clearInterval(iv); };
  }, []);
  if (!st) return null;
  const pct = st.albums ? Math.round((st.albumsDone / st.albums) * 100) : 0;
  return (
    <Card style={{ marginHorizontal: 16, padding: 14, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Icon name="lyrics" size={18} color={colors.gold} />
        <T weight="bold" style={{ flex: 1 }}>{st.stored.found} tekster lagret · {st.stored.synced} synkronisert</T>
      </View>
      <T size={13} color={colors.textDim}>
        Sanger uten tekst i musikkfilene får tekst fra LRCLIB, en åpen database med tidsstemplede tekster. Alt som hentes lagres på serveren.
      </T>
      {st.running ? (
        <View style={{ gap: 6 }}>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.surface3, overflow: 'hidden' }}>
            <View style={{ width: `${pct}%`, height: '100%', backgroundColor: colors.gold }} />
          </View>
          <T size={12} color={colors.textDim} numberOfLines={1}>{st.albumsDone} av {st.albums} album · {st.found} funnet · {st.missing} mangler{st.current ? ` · ${st.current}` : ''}</T>
        </View>
      ) : st.finishedAt ? (
        <T size={12} color={colors.textFaint}>Sist: {st.found} funnet, {st.missing} uten tekst{st.error ? ` · feil: ${st.error}` : ''}</T>
      ) : null}
      {api.isAdmin ? (
        <>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {st.running
              ? <Button title="Stopp" variant="ghost" onPress={() => api.stopLyricsScan().catch(() => undefined)} />
              : <Button title="Hent alle sangtekster" variant="secondary" onPress={() => api.startLyricsScan().then(setSt).catch(() => undefined)} />}
          </View>
          <Row style={{ paddingHorizontal: 0 }}>
            <T style={{ flex: 1 }} size={14}>Hent for nye sanger hver natt</T>
            <Switch value={st.auto} onValueChange={(v) => api.setLyricsAuto(v).then((r) => setSt({ ...st, auto: r.auto }))} trackColor={{ true: colors.ok, false: colors.surface3 }} />
          </Row>
        </>
      ) : null}
    </Card>
  );
}

/** Hold spillelistene like i Navidrome, Jellyfin og Plex (samme navn = samme liste). */
function PlaylistSyncCard() {
  const [st, setSt] = useState<PlaylistSyncState | null>(null);
  useEffect(() => {
    let alive = true;
    const poll = () => api.playlistSync().then((x) => alive && setSt(x)).catch(() => undefined);
    poll();
    const iv = setInterval(poll, 3000);
    return () => { alive = false; clearInterval(iv); };
  }, []);
  if (!st) return null;
  const rep = st.running ? st : st.last;
  const items = (rep?.report ?? []).filter((r) => r.added || r.removed || r.created.length || r.notFound);
  const when = rep?.finishedAt ? new Date(rep.finishedAt).toLocaleString('nb-NO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null;
  return (
    <Card style={{ marginHorizontal: 16, padding: 14, gap: 10 }}>
      <Row style={{ paddingHorizontal: 0 }}>
        <Icon name="queue" size={18} color={colors.gold} />
        <T weight="bold" style={{ flex: 1, marginLeft: 10 }}>Synkroniser spillelister</T>
        <Switch value={st.enabled} onValueChange={(v) => api.setPlaylistSync(v).then((r) => setSt({ ...st, enabled: r.enabled, running: r.enabled || st.running }))} trackColor={{ true: colors.ok, false: colors.surface3 }} />
      </Row>
      <T size={13} color={colors.textDim}>
        Spillelister med samme navn holdes like i Navidrome, Jellyfin og Plex. Det du legger til eller fjerner ett sted, skjer også de andre stedene, og lister som mangler blir laget. Smarte lister røres ikke. Kjøres hver halvtime og når du endrer en liste i {APP_NAME}.
      </T>
      {st.running ? <T size={12} color={colors.textDim}>Synkroniserer …</T> : null}
      {rep ? (
        <View style={{ gap: 4 }}>
          <T size={12} color={colors.textFaint}>
            {st.running ? '' : when ? `Sist ${when}: ` : ''}{rep.report.length} lister{items.length ? '' : ', alt var likt'}{rep.error ? ` · feil: ${rep.error}` : ''}
          </T>
          {items.slice(0, 8).map((r) => (
            <T key={r.name} size={12} color={colors.textDim} numberOfLines={1}>
              {r.name}: {[r.added ? `+${r.added}` : '', r.removed ? `−${r.removed}` : '', r.created.length ? `laget i ${r.created.join(', ')}` : '', r.notFound ? `${r.notFound} ikke funnet` : ''].filter(Boolean).join(' · ')}
            </T>
          ))}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button title={st.running ? 'Synkroniserer …' : 'Synkroniser nå'} variant="secondary" onPress={() => { if (!st.running) api.runPlaylistSync().then((x) => setSt({ ...st, ...x })).catch(() => undefined); }} />
      </View>
    </Card>
  );
}

/** Reserve-servere: samme Skjold Musikk på flere steder. Viser hvem som leder, og lar deg velge foretrukket sted. */
const ago = (t: number | null) => {
  if (!t) return '—';
  const s = Math.max(0, (Date.now() - t) / 1000);
  return s < 60 ? 'nå nettopp' : s < 3600 ? `${Math.round(s / 60)} min siden` : s < 86400 ? `${Math.round(s / 3600)} t siden` : `${Math.round(s / 86400)} d siden`;
};
const ROLE_TEXT: Record<string, [string, string]> = {
  leader: ['Leder', colors.gold], standby: ['Reserve', colors.ok], 'stepping-down': ['Bytter', colors.gold], offline: ['Nede', colors.danger],
};
/** Skjold Cloud: automatisk kobling med nøkkelen, Skjold-adresse med tunnel og «Logg inn med Skjold». */
function CloudCard() {
  const st = useQuery(() => api.cloud(), []);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const d = st.data;
  // Mens serveren venter på et nytt forsøk, sjekker vi statusen jevnlig.
  useEffect(() => {
    if (d?.state !== 'waiting' && d?.state !== 'pairing') return;
    const iv = setInterval(st.reload, 5000);
    return () => clearInterval(iv);
  }, [d?.state]);
  const save = async () => {
    setBusy(true);
    try {
      const r = await api.setCloudKey(key.trim());
      setKey('');
      st.reload();
      toast(r.paired ? 'Koblet til Skjold Cloud' : r.message ?? 'Nøkkelen er lagret');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const disconnect = () => showMenu({
    title: 'Koble fra Skjold Cloud?',
    subtitle: 'Skjold-adressen og «Logg inn med Skjold» slutter å virke. Brukernavn og passord virker som før.',
    actions: [{ text: 'Koble fra', destructive: true, onPress: () => api.disconnectCloud().then(st.reload).then(() => toast('Koblet fra Skjold Cloud')).catch((e: Error) => toast(e.message)) }],
  });
  if (st.error && !d) return <T color={colors.danger} style={{ paddingHorizontal: 20 }}>{st.error}</T>;
  if (!d) return <ActivityIndicator color={colors.accent} style={{ padding: 20 }} />;
  const tunnel = { running: 'Tunnelen kjører', restarting: 'Tunnelen starter på nytt …', missing: 'cloudflared mangler i imaget', off: 'Ingen tunnel' }[d.tunnel];
  const stateText = {
    off: 'Ikke koblet', pairing: 'Kobler til …', waiting: 'Venter på nytt forsøk', paired: 'Koblet til Skjold Cloud',
    invalid_key: 'Nøkkelen er ugyldig', error: 'Koblingen feilet',
  }[d.state];
  const dot = d.paired ? colors.ok : d.state === 'invalid_key' || d.state === 'error' ? colors.danger : d.state === 'off' ? colors.textFaint : colors.gold;
  return (
    <Card style={{ marginHorizontal: 16, padding: 14, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={[s.dot, { backgroundColor: dot }]} />
        <T weight="bold" style={{ flex: 1 }}>{stateText}</T>
        {d.paired ? <T size={12} color={colors.textFaint}>{d.auto ? 'Automatisk' : 'Med kode'}</T> : null}
      </View>
      {d.paired ? (<>
        {d.account ? <T size={13} color={colors.textDim}>Konto: {d.account.name ? `${d.account.name} · ` : ''}{d.account.email ?? ''}</T> : null}
        <T size={13} color={colors.textDim}>Adresse: {d.remoteUrl ? <T size={13} style={{ fontFamily: fonts.mono }}>{d.remoteUrl}</T> : d.remoteError ?? 'ingen ekstern adresse'}</T>
        {d.remoteUrl ? <T size={12} color={d.tunnel === 'running' ? colors.textDim : colors.gold}>{tunnel}</T> : null}
        <T size={12} color={colors.textDim}>{d.oidc ? '«Logg inn med Skjold» er på' : '«Logg inn med Skjold» er av'}{d.members ? ` · ${d.members} ${d.members === 1 ? 'medlem' : 'medlemmer'}` : ''}</T>
        {d.pairedAt ? <T size={12} color={colors.textFaint}>Koblet {new Date(d.pairedAt).toLocaleString('nb-NO')}</T> : null}
        <View style={{ flexDirection: 'row' }}>
          <Button title="Koble fra" variant="secondary" onPress={disconnect} />
        </View>
      </>) : (<>
        <T size={13} color={colors.textDim} style={{ lineHeight: 19 }}>
          Lag en koblingsnøkkel (skk_…) i Skjold Cloud og lim den inn her. Da får serveren en Skjold-adresse utenfor hjemmet og «Logg inn med Skjold». Nøkkelen lagres på serveren.
          {d.envKey ? ' SKJOLD_CLOUD_KEY er satt på serveren.' : ''}
        </T>
        {d.message ? <T size={12} color={d.state === 'invalid_key' || d.state === 'error' ? colors.danger : colors.gold}>{d.message}</T> : null}
        <TextInput keyboardAppearance="dark" value={key} onChangeText={setKey} placeholder="skk_…" placeholderTextColor={colors.textFaint} autoCapitalize="none" autoCorrect={false} secureTextEntry style={s.input} accessibilityLabel="Koblingsnøkkel fra Skjold Cloud" />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button title={busy ? 'Kobler til …' : 'Koble til'} onPress={() => key.trim() && void save()} disabled={!key.trim() || busy} />
        </View>
      </>)}
    </Card>
  );
}

function ClusterCard() {
  const [info, setInfo] = useState<ClusterInfo | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    const poll = () => api.cluster().then((x) => { if (alive) { setInfo(x); setErr(''); } }).catch((e: Error) => alive && setErr(e.message));
    poll();
    const iv = setInterval(poll, 5000);
    return () => { alive = false; clearInterval(iv); };
  }, []);
  if (err && !info) return <T color={colors.danger} style={{ paddingHorizontal: 20 }}>{err}</T>;
  if (!info) return <ActivityIndicator color={colors.accent} style={{ padding: 20 }} />;
  if (!info.enabled) {
    return (
      <Card style={{ marginHorizontal: 16, padding: 14, gap: 10 }}>
        <T weight="bold">Ikke satt opp</T>
        <T size={13} color={colors.textDim} style={{ lineHeight: 19 }}>
          Med reserve-servere kjører {APP_NAME} på flere steder samtidig (f.eks. hjemme og på hyttene). Alt holdes likt: brukere, tofaktor, passkeys, spillelister, favoritter, Podme og Yubal. Går strømmen hjemme, tar en hytte over automatisk, og hjem tar over igjen når den er tilbake. Se docs/reserve-servere.md for oppsett.
        </T>
      </Card>
    );
  }
  const hytte = info.hytte;
  const music = hytte && !hytte.error ? hytte.mirrors?.[0] : undefined;
  return (
    <>
      <Card style={{ marginHorizontal: 16, padding: 14, gap: 12 }}>
        <Row style={{ paddingHorizontal: 0 }}>
          <Icon name="server" size={18} color={colors.gold} />
          <T weight="bold" style={{ flex: 1, marginLeft: 10 }}>{info.leader ? `Kjører fra ${info.leader}` : 'Ingen leder akkurat nå'}</T>
        </Row>
        <T size={13} color={colors.textDim} style={{ lineHeight: 19 }}>
          {info.leader ? `De andre stedene har en kopi som oppdateres med en gang noe endres, og tar over om ${info.leader} går ned.` : 'Stedene venter på at flertallet blir enige om hvem som skal lede.'} Trykk på et sted for å gjøre det foretrukket.
        </T>
        {info.nodes.map((n) => {
          const [label, color] = ROLE_TEXT[n.reachable ? n.role : 'offline'] ?? ROLE_TEXT.offline!;
          return (
            <Pressable key={n.name} onPress={() => n.name !== info.preferred && showMenu({
              title: `Gjøre ${n.name} foretrukket?`,
              subtitle: n.reachable ? `${n.name} tar over som leder om litt, med alle dataene. Avspilling kan stoppe noen sekunder.` : `${n.name} svarer ikke nå. Den tar over når den er oppe igjen.`,
              actions: [{ text: `Bruk ${n.name}`, onPress: () => api.setClusterPreferred(n.name).then(setInfo).then(() => toast(`${n.name} er nå foretrukket`)).catch((e: Error) => toast(e.message)) }],
            })} style={({ pressed }) => [s.clusterRow, pressed && { opacity: 0.7 }]} accessibilityRole="button">
              <View style={[s.clusterDot, { backgroundColor: color }]} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T weight="semibold">{n.name}{n.name === info.preferred ? ' · foretrukket' : ''}{n.me ? ' · denne' : ''}</T>
                <T size={12} color={colors.textDim} numberOfLines={1}>
                  {n.role === 'leader' && n.reachable ? `Leder (epoke ${n.epoch ?? '—'})`
                    : n.reachable ? (n.replicaBehind ? 'Henter siste endringer …' : `Kopi oppdatert ${ago(n.replicaAt)}`)
                    : `Sist sett ${ago(n.lastSeen)}`}
                </T>
              </View>
              <Chip label={label} active={n.role === 'leader' && n.reachable} onPress={() => undefined} />
            </Pressable>
          );
        })}
      </Card>
      <T size={12} weight="semibold" color={colors.textDim} style={s.group}>MUSIKKFILER (HYTTE)</T>
      <Card style={{ marginHorizontal: 16, padding: 14, gap: 6 }}>
        {!hytte ? <T size={13} color={colors.textDim}>Hytte er ikke koblet til dette stedet (KLANG_HYTTE_URL og KLANG_HYTTE_KEY).</T>
          : hytte.error ? <T size={13} color={colors.danger}>Hytte: {hytte.error}</T>
          : music ? (<>
            <T weight="semibold">{music.node}:{music.path}</T>
            <T size={13} color={colors.textDim}>{music.stats ? `${(music.stats.files ?? 0).toLocaleString('nb-NO')} filer · ${formatBytes(music.stats.bytes ?? 0)}` : 'Ikke speilet ennå'}{music.last ? ` · sist ${ago(music.last.end)}` : ''}</T>
            {music.last && music.last.status !== 'ok' ? <T size={12} color={colors.danger}>{music.last.message}</T> : null}
          </>) : <T size={13} color={colors.textDim}>Ingen musikkmappe speiles hit ennå. Lag en speiling i Hytte og slå på «Musikk til Skjold Musikk».</T>}
        {info.navidrome.lastResult ? <T size={12} color={colors.textFaint}>Navidrome: {info.navidrome.lastResult}</T> : null}
      </Card>
      {info.log.length ? (<>
        <T size={12} weight="semibold" color={colors.textDim} style={s.group}>HENDELSER</T>
        <Card style={{ marginHorizontal: 16, padding: 14, gap: 4 }}>
          {info.log.slice(-8).reverse().map((l) => (
            <T key={`${l.at}-${l.msg}`} size={12} color={colors.textDim} numberOfLines={2}>{new Date(l.at).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' })}  {l.msg}</T>
          ))}
        </Card>
      </>) : null}
    </>
  );
}

function OfflineCard() {
  const off = useOffline();
  const u = off.usage();
  return (
    <View style={{ gap: 10 }}>
      <OfflineStorage />
      <View style={{ flexDirection: 'row', gap: 10, marginHorizontal: 16 }}>
        <Button title="Vis nedlastet" variant="secondary" onPress={() => go('/downloads')} />
        {u.count || u.pending ? (
          <Button title="Slett alt" variant="ghost" onPress={() => showMenu({ title: 'Slette alle nedlastinger?', subtitle: `${formatBytes(u.bytes)} frigjøres`, actions: [{ text: 'Slett alt', destructive: true, onPress: () => off.removeAll() }] })} />
        ) : null}
      </View>
    </View>
  );
}

const KIND_HELP: Record<SourceKind, string> = {
  navidrome: 'Adresse (f.eks. http://192.168.1.20:4533), brukernavn og passord til Navidrome.',
  jellyfin: 'Adresse (f.eks. http://192.168.1.30:8096), brukernavn og passord – eller en API-nøkkel.',
  plex: 'Adresse (f.eks. http://192.168.1.40:32400) og X-Plex-Token. Brukernavn-feltet kan brukes til navnet på musikkbiblioteket.',
};

export default function Settings() {
  const user = useSyncExternalStore((cb) => api.subscribe(cb), () => api.user);
  const admin = !user || user.role === 'admin';
  const sources = useQuery(() => api.sources(), [], admin);
  const status = useQuery(() => api.sourceStatus(), [], admin);
  const settings = useQuery(() => api.settings(), [], admin);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [icon, setIcon] = useState(DEFAULT_LOGO);
  useEffect(() => {
    currentIcon().then(setIcon);
    api.me().catch(() => undefined);
  }, []);

  const reloadAll = () => {
    sources.reload();
    status.reload();
  };

  const statusOf = (id: string) => status.data?.status.find((x) => x.id === id);
  const wideWin = useIsWide();
  const desk = Platform.OS === 'web' && wideWin;
  const [pane, setPane] = useState(admin ? 'kilder' : 'konto');
  const [find, setFind] = useState('');
  const paneParam = useLocalSearchParams<{ pane?: string }>().pane;

  type Pane = { id: string; label: string; icon: IconName; tint: string; content: ReactNode };
  const panes: Pane[] = [];
  const add = (p: Pane | false) => { if (p) panes.push(p); };

  add({ id: 'konto', label: 'Konto', icon: 'person', tint: '#4C7DFF', content: (<>
    <Account />
    <PasskeysSection />
  </>) });
  add({ id: 'server', label: 'Server', icon: 'server', tint: '#5A5A66', content: (<>
    <ServerCard admin={admin} version={settings.data?.version} />
    {Platform.OS !== 'web' ? <AddressCard /> : null}
  </>) });
  add(WATCH && { id: 'watch', label: 'Apple Watch', icon: 'phone', tint: '#FF6B5A', content: (
    <Row onPress={() => go('/watch')} accessibilityRole="button" accessibilityLabel="Apple Watch">
      <Icon name="phone" size={20} color={colors.textDim} />
      <View style={{ flex: 1 }}>
        <T>Musikk på Apple Watch</T>
        <T size={12} color={colors.textDim}>Velg spillelister og album som skal kunne spilles på klokka uten iPhonen</T>
      </View>
      <Icon name="chevronRight" size={16} color={colors.textFaint} />
    </Row>
  ) });
  add(OFFLINE_SUPPORTED && { id: 'offline', label: 'Offline-lytting', icon: 'download', tint: '#2FA36B', content: <OfflineCard /> });
  add(admin && { id: 'kilder', label: 'Mediekilder', icon: 'library', tint: '#E8613C', content: (<>
      <Card style={{ marginHorizontal: 16 }}>
        {sources.data?.sources.map((src, i) => {
          const st = statusOf(src.id);
          return (
            <Row key={src.id} style={[i > 0 && s.divider]} onLongPress={() => sourceMenu(src, reloadAll, () => setEditing(src.id))} onPress={() => setEditing(editing === src.id ? null : src.id)} accessibilityHint="Trykk for å endre innloggingen, hold for flere valg">
              <View style={[s.kind, { backgroundColor: sourceColor(src.id) }]}>
                <T weight="extrabold" color="#fff">{src.kind[0].toUpperCase()}</T>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T weight="semibold">{src.name}</T>
                <T size={12} numberOfLines={1} color={!src.enabled ? colors.textFaint : st?.ok ? colors.textDim : colors.gold}>
                  {!src.enabled ? 'Av' : st ? (st.ok ? st.message ?? 'Tilkoblet' : st.message) : 'Sjekker…'}
                  {src.users?.length ? ` · ${src.users.length === 1 ? '1 bruker' : `${src.users.length} brukere`}` : ''}
                </T>
              </View>
              <Switch
                value={src.enabled}
                onValueChange={(v) => api.updateSource(src.id, { enabled: v }).then(reloadAll)}
                trackColor={{ true: colors.ok, false: colors.surface3 }}
                accessibilityLabel={`Bruk ${src.name}`}
              />
            </Row>
          );
        })}
        {sources.data && !sources.data.sources.length ? <T color={colors.textDim} style={{ padding: 16 }}>Ingen kilder ennå.</T> : null}
        <Pressable onPress={() => setAdding((a) => !a)} style={[s.addRow, sources.data?.sources.length ? s.divider : null]} accessibilityRole="button">
          <Icon name="plus" size={20} color={colors.accent} />
          <T color={colors.accent} weight="semibold">Legg til kilde</T>
        </Pressable>
      </Card>
      {editing && sources.data?.sources.find((x) => x.id === editing) ? (
        <SourceForm key={editing} existing={sources.data.sources.find((x) => x.id === editing)} onDone={() => { setEditing(null); reloadAll(); }} onCancel={() => setEditing(null)} />
      ) : null}
      {adding ? <SourceForm onDone={() => { setAdding(false); reloadAll(); }} onCancel={() => setAdding(false)} /> : null}
      <T size={12} weight="semibold" color={colors.textDim} style={s.group}>VED DUPLIKATER</T>
      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16 }}>
        <Chip label="Beste kvalitet" active={settings.data?.duplicatePreference === 'quality'} onPress={() => api.saveSettings({ duplicatePreference: 'quality' }).then(settings.reload)} />
        <Chip label="Kildeprioritet" active={settings.data?.duplicatePreference === 'priority'} onPress={() => api.saveSettings({ duplicatePreference: 'priority' }).then(settings.reload)} />
      </View>
  </>) });
  add(admin && { id: 'cloud', label: 'Skjold Cloud', icon: 'globe', tint: '#7A8CFF', content: <CloudCard /> });
  add(admin && { id: 'reserve', label: 'Reserve-servere', icon: 'globe', tint: '#2F9E6B', content: <ClusterCard /> });
  add(admin && { id: 'enheter', label: 'Skjold Cast og høyttalere', icon: 'speaker', tint: '#D9A441', content: <OutputsCard /> });
  add(admin && { id: 'podme', label: 'Podme', icon: 'mic', tint: '#8B5CF6', content: <PodmeCard /> });
  add(admin && { id: 'podkastradio', label: 'Podkaster og radio', icon: 'radio', tint: '#E8457C', content: <><PodkastLagringKort /><RadioKort /></> });
  add(admin && { id: 'boker', label: 'Bøker', icon: 'book', tint: '#C9782F', content: <BooksCard /> });
  add({ id: 'lyttekart', label: 'Lyttekart og vær', icon: 'mapPin', tint: '#2F9E6B', content: (<>
    <Card style={{ marginHorizontal: 16 }}>
      <Row onPress={() => go('/steder')} accessibilityRole="button" accessibilityLabel="Hva du hørte hvor">
        <Icon name="mapPin" size={20} color={colors.textDim} />
        <View style={{ flex: 1 }}>
          <T>Hva du hørte hvor</T>
          <T size={12} color={colors.textDim}>Lyttekartet: steder, rom og nettverk. Av til du slår det på, og bare for deg.</T>
        </View>
        <Icon name="chevronRight" size={16} color={colors.textFaint} />
      </Row>
    </Card>
    <VaerKort admin={admin} />
  </>) });
  add({ id: 'spillelister', label: 'Spillelister', icon: 'list', tint: '#22A6C9', content: <PlaylistSyncCard /> });
  add(admin && { id: 'tekster', label: 'Sangtekster', icon: 'lyrics', tint: '#E0457B', content: <LyricsCard /> });
  add(admin && YUBAL_ENABLED && { id: 'youtube', label: 'YouTube Music og Yubal', icon: 'play', tint: '#E5322D', content: (<>
    {settings.data ? <YubalSettings initialUrl={settings.data.yubalUrl ?? ''} yt={settings.data.ytmusicSearch} onSaved={settings.reload} /> : null}
    <YouTubeCard />
  </>) });
  add(admin && YUBAL_ENABLED && { id: 'smart', label: 'Smart nedlasting', icon: 'sparkle', tint: '#3C8CE8', content: <PredictCard /> });
  add({ id: 'appen', label: 'Appen', icon: 'settings', tint: '#6B6B78', content: (<>
      {!admin ? <T size={13} color={colors.textDim} style={{ paddingHorizontal: 20, paddingBottom: 12, lineHeight: 19 }}>Du deler musikkbiblioteket med de andre på serveren. Favoritter, «Mest spilt» og Recap er dine egne. Kilder og brukere styres av admin.</T> : null}
      <Card style={{ marginHorizontal: 16 }}>
        <Row onPress={() => go('/icon')} accessibilityRole="button">
          <Logo id={icon} size={32} />
          <T style={{ flex: 1 }}>App-ikon</T>
          <T color={colors.textDim}>{LOGOS.find((l) => l.id === icon)?.name}</T>
          <Icon name="chevronRight" size={16} color={colors.textFaint} />
        </Row>
        <Row onPress={() => router.push(`/recap?year=${new Date().getFullYear()}`)} style={s.divider} accessibilityRole="button">
          <Icon name="sparkle" size={22} color={colors.gold} />
          <T style={{ flex: 1 }}>Recap {new Date().getFullYear()}</T>
          <Icon name="chevronRight" size={16} color={colors.textFaint} />
        </Row>
        <Row onPress={visNyheter} style={s.divider} accessibilityRole="button">
          <Icon name="star" size={20} color={colors.gold} />
          <T style={{ flex: 1 }}>Hva er nytt</T>
          <Icon name="chevronRight" size={16} color={colors.textFaint} />
        </Row>
        {ANDROID_UPDATES ? <AndroidUpdateRow /> : null}
        <Row onPress={() => api.logout()} style={s.divider} accessibilityRole="button">
          <Icon name="logout" size={20} color={colors.danger} />
          <T color={colors.danger}>Logg ut</T>
        </Row>
      </Card>
      <RadioValgKort />
      {admin ? <GitHubTokenCard /> : null}
  </>) });

  // Web og Mac (bredt vindu): stor tittel og grupperte kort med kategorier til venstre, valgt side til høyre.
  if (desk) {
    const q = find.trim().toLowerCase();
    const listed = panes.filter((p) => !q || p.label.toLowerCase().includes(q));
    const cur = panes.find((p) => p.id === pane) ?? panes[0];
    const order = [['server', 'cloud', 'reserve', 'kilder', 'enheter'], ['spillelister', 'tekster', 'youtube', 'smart', 'podme', 'boker'], ['offline', 'appen']];
    const grouped = order.map((g) => listed.filter((p) => g.includes(p.id)));
    const rest = listed.filter((p) => p.id !== 'konto' && !order.flat().includes(p.id));
    if (rest.length) grouped[grouped.length - 1]!.push(...rest);
    const sub: Record<string, string | undefined> = {
      kilder: sources.data ? `${sources.data.sources.filter((x) => x.enabled).length} kilder på` : undefined,
      server: settings.data?.version ? `Versjon ${settings.data.version}` : undefined,
      cloud: 'Skjold-adresse og innlogging',
      reserve: 'Hjem og hyttene',
      enheter: 'Skjold-enheter og Lyrion',
      spillelister: 'Synk mellom kildene',
      tekster: 'Hent og lagre sangtekster',
      youtube: 'Søk, strøm og last ned',
      smart: 'Laster ned det du liker',
      podme: 'Podkaster fra Podme',
      boker: 'Lydbøker, e-bøker og Audiobookshelf',
      offline: 'Lagret på enheten',
      appen: 'Ikon, radio, Recap, Hva er nytt og utlogging',
    };
    const row = (p: (typeof panes)[number], first: boolean) => {
      const on = cur.id === p.id;
      return (
        <Pressable key={p.id} onPress={() => setPane(p.id)} style={(st) => [s.deskRow, !first && !on && s.deskRowLine, on ? s.deskRowSel : (st as { hovered?: boolean }).hovered ? s.deskItemOn : null]} accessibilityRole="button" accessibilityState={{ selected: on }}>
          <View style={[s.deskTile, { backgroundColor: p.tint }]}><Icon name={p.icon} size={18} color="#fff" /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T weight="bold" size={16} color={on ? '#fff' : colors.text} numberOfLines={1}>{p.label}</T>
            {sub[p.id] ? <T size={13} color={on ? 'rgba(255,255,255,0.8)' : colors.textDim} numberOfLines={1}>{sub[p.id]}</T> : null}
          </View>
        </Pressable>
      );
    };
    return (
      <View style={s.desk}>
        <ScrollView style={s.deskSide} contentContainerStyle={{ paddingBottom: 32, gap: 16 }}>
          <T weight="extrabold" size={40} style={{ letterSpacing: -1.2, paddingHorizontal: 4, marginBottom: 4 }}>Innstillinger</T>
          <View style={s.deskFind}>
            <Icon name="search" size={16} color={colors.textDim} />
            <TextInput keyboardAppearance="dark" value={find} onChangeText={setFind} placeholder="Søk i innstillinger" placeholderTextColor={colors.textFaint} style={s.deskFindInput} accessibilityLabel="Søk i innstillinger" />
          </View>
          <Pressable onPress={() => setPane('konto')} style={(st) => [s.deskCard, s.deskUser, pane === 'konto' ? s.deskRowSel : (st as { hovered?: boolean }).hovered ? s.deskItemOn : null]} accessibilityRole="button">
            <Avatar user={user} size={48} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T weight="bold" size={16} color={pane === 'konto' ? '#fff' : colors.text} numberOfLines={1}>{user?.displayName || user?.username || 'Konto'}</T>
              <T size={13} color={pane === 'konto' ? 'rgba(255,255,255,0.8)' : colors.textDim} numberOfLines={1}>{user?.role === 'admin' ? 'Administrator' : 'Bruker'} · konto og sikkerhet</T>
            </View>
          </Pressable>
          {grouped.filter((g) => g.length).map((g, gi) => (
            <View key={gi} style={s.deskCard}>{g.map((p, i) => row(p, i === 0))}</View>
          ))}
        </ScrollView>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: 30, paddingBottom: 60, maxWidth: 1080, width: '100%' }}>
          <T weight="extrabold" size={40} style={{ letterSpacing: -1.2, paddingHorizontal: 20, marginBottom: 20 }}>{cur.label}</T>
          <View style={s.deskBody}>{cur.content}</View>
        </ScrollView>
      </View>
    );
  }

  // Telefon (som Innstillinger på iPhone): en oversikt med grupperte rader; hver rad åpner sin egen side.
  const open = panes.find((p) => p.id === paneParam);
  if (open) {
    return (
      <Screen title={open.label} back onRefresh={reloadAll} refreshing={false}>
        <View style={{ paddingTop: 8 }}>{open.content}</View>
      </Screen>
    );
  }
  const groups: string[][] = [
    ['server', 'reserve', 'kilder', 'enheter'],
    ['spillelister', 'tekster', 'youtube', 'smart', 'podme', 'boker'],
    ['offline', 'appen'],
  ];
  const detail: Record<string, string | undefined> = {
    kilder: sources.data ? `${sources.data.sources.filter((x) => x.enabled).length} på` : undefined,
    server: settings.data?.version ? `v${settings.data.version}` : undefined,
  };
  const q = find.trim().toLowerCase();
  return (
    <Screen title="Innstillinger" back onRefresh={reloadAll} refreshing={false}>
      <View style={s.iosFind}>
        <Icon name="search" size={16} color={colors.textDim} />
        <TextInput keyboardAppearance="dark" value={find} onChangeText={setFind} placeholder="Søk" placeholderTextColor={colors.textFaint} style={s.iosFindInput} accessibilityLabel="Søk i innstillinger" />
      </View>
      {!q ? (
        <Pressable onPress={() => go('/settings?pane=konto')} style={({ pressed }) => [s.iosGroup, s.iosAccount, pressed && { opacity: 0.75 }]} accessibilityRole="button">
          <Avatar user={user} size={60} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T weight="bold" size={20} numberOfLines={1}>{user?.displayName || user?.username || 'Konto'}</T>
            <T size={13} color={colors.textDim} numberOfLines={1}>Konto, passord, tofaktor og profilbilde</T>
          </View>
          <Icon name="chevronRight" size={16} color={colors.textFaint} />
        </Pressable>
      ) : null}
      {groups.map((g, gi) => {
        const rows = g.map((id) => panes.find((p) => p.id === id)).filter((p): p is Pane => Boolean(p) && (!q || p!.label.toLowerCase().includes(q)));
        if (!rows.length) return null;
        return (
          <View key={gi} style={s.iosGroup}>
            {rows.map((p, i) => (
              <Pressable key={p.id} onPress={() => go(`/settings?pane=${p.id}`)} style={({ pressed }) => [s.iosRow, pressed && { backgroundColor: 'rgba(255,255,255,0.06)' }]} accessibilityRole="button">
                <View style={[s.iosIcon, { backgroundColor: p.tint }]}><Icon name={p.icon} size={17} color="#fff" /></View>
                <View style={[s.iosRowBody, i > 0 && s.iosLine]}>
                  <T size={16} style={{ flex: 1 }} numberOfLines={1}>{p.label}</T>
                  {detail[p.id] ? <T size={15} color={colors.textDim}>{detail[p.id]}</T> : null}
                  <Icon name="chevronRight" size={15} color={colors.textFaint} />
                </View>
              </Pressable>
            ))}
          </View>
        );
      })}
      <View style={s.iosGroup}>
        <Pressable onPress={() => api.logout()} style={({ pressed }) => [s.iosRow, pressed && { backgroundColor: 'rgba(255,255,255,0.06)' }]} accessibilityRole="button">
          <T size={16} color={colors.danger} style={{ flex: 1, textAlign: 'center' }}>Logg ut</T>
        </Pressable>
      </View>
    </Screen>
  );
}

/** «Radio: Kjent / Balansert / Utforsk»: hvor mye nytt radio og autospill skal ha (lagres på enheten). */
function RadioValgKort() {
  const niva = useRadioNiva();
  const tekst = niva === 0 ? 'Mest sanger du kjenner, i samme stemning.' : niva === 2 ? 'Nesten bare sanger du ikke har hørt, fra lignende artister.' : 'En blanding: mest nytt, med noen kjente innimellom.';
  return (
    <Card style={{ marginHorizontal: 16, marginTop: 16 }}>
      <View style={{ padding: 16, gap: 10 }}>
        <T weight="semibold">Radio og autospill</T>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {RADIO_NIVAER.map((x) => <Chip key={x.niva} label={x.navn} active={niva === x.niva} onPress={() => settRadioNiva(x.niva)} />)}
        </View>
        <T size={13} color={colors.textDim} style={{ lineHeight: 19 }}>{tekst}</T>
      </View>
    </Card>
  );
}

/** Velg profilbilde fra bildebiblioteket (kvadratisk utsnitt), eller fjern det. */
function avatarMenu(has: boolean, setMsg: (m: { ok: boolean; text: string } | null) => void) {
  const pick = async () => {
    setMsg(null);
    try {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.7, base64: true });
      const a = r.canceled ? null : r.assets[0];
      if (!a) return;
      let data = a.base64 ? `data:${a.mimeType ?? 'image/jpeg'};base64,${a.base64}` : a.uri;
      if (!data.startsWith('data:')) {
        // Web: blob-adresse → data-URL.
        const blob = await (await fetch(a.uri)).blob();
        data = await new Promise<string>((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = rej; fr.readAsDataURL(blob); });
      }
      await api.setAvatar(data);
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };
  if (!has) return void pick();
  showMenu({
    title: 'Profilbilde',
    actions: [
      { text: 'Velg nytt bilde', icon: 'plus', onPress: pick },
      { text: 'Fjern bildet', destructive: true, onPress: () => api.removeAvatar().catch((e: Error) => setMsg({ ok: false, text: e.message })) },
    ],
  });
}

/** Tofaktor: QR-kode (eller «Åpne i autentiseringsapp» på telefonen), bekreft med kode, vis reservekoder én gang. */
function TwoFactor({ enabled }: { enabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [setup, setSetup] = useState<{ secret: string; uri: string; qr: string } | null>(null);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (open && enabled) api.twoFactorStatus().then((x) => setLeft(x.recoveryLeft)).catch(() => undefined);
  }, [open, enabled, codes]);
  const run = async (fn: () => Promise<void>) => {
    setErr('');
    setBusy(true);
    try { await fn(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const start = () => run(async () => { setSetup(await api.setupTwoFactor()); setCode(''); });
  const confirm = () => run(async () => { setCodes(await api.enableTwoFactor(code)); setSetup(null); setCode(''); });
  const native = Platform.OS !== 'web';

  return (
    <>
      <Row onPress={() => setOpen((o) => !o)} style={s.divider} accessibilityRole="button">
        <Icon name="lock" size={20} color={colors.textDim} />
        <T style={{ flex: 1 }}>Tofaktor-innlogging</T>
        <T size={13} weight="semibold" color={enabled ? colors.ok : colors.textFaint}>{enabled ? 'På' : 'Av'}</T>
        <Icon name="chevronRight" size={16} color={colors.textFaint} />
      </Row>
      {open ? (
        <View style={{ padding: 14, paddingTop: 4, gap: 12 }}>
          {codes ? (
            <>
              <T weight="bold">Reservekoder</T>
              <T size={13} color={colors.textDim}>Ta vare på disse et trygt sted, for eksempel i passordappen. Hver kode virker én gang hvis du mister telefonen. De vises bare nå.</T>
              <View style={s.codes}>
                {codes.map((c) => <T key={c} selectable size={15} weight="semibold" style={{ width: '50%', fontFamily: fonts.semibold, letterSpacing: 1, paddingVertical: 4 }}>{c}</T>)}
              </View>
              <Button title="Jeg har lagret dem" onPress={() => { setCodes(null); setPassword(''); }} />
            </>
          ) : enabled ? (
            <>
              <T size={13} color={colors.textDim}>
                Når du logger inn, spør {APP_NAME} etter en kode fra autentiseringsappen i tillegg til passordet.{left !== null ? ` ${left} reservekoder igjen.` : ''}
              </T>
              <TextInput keyboardAppearance="dark" value={password} onChangeText={setPassword} placeholder="Passordet ditt" placeholderTextColor={colors.textFaint} secureTextEntry style={s.input} accessibilityLabel="Passord" textContentType="password" />
              <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                <Button title="Nye reservekoder" variant="secondary" disabled={!password || busy} onPress={() => run(async () => setCodes(await api.newRecoveryCodes(password)))} />
                <Button title="Slå av" variant="ghost" disabled={!password || busy} onPress={() => run(async () => { await api.disableTwoFactor(password); setPassword(''); })} />
              </View>
            </>
          ) : setup ? (
            <>
              <T size={13} color={colors.textDim}>
                {native
                  ? `Legg ${APP_NAME} til i Passord-appen, Google Authenticator eller lignende. Kom tilbake hit og skriv inn koden den viser.`
                  : 'Skann QR-koden med Passord-appen på iPhone (Kamera fungerer også), Google Authenticator eller lignende. Skriv så inn koden den viser.'}
              </T>
              {native ? <Button title="Åpne i autentiseringsapp" icon="lock" onPress={() => Linking.openURL(setup.uri).catch(() => setErr('Fant ingen app som kan åpne lenken. Skann QR-koden eller bruk nøkkelen under.'))} /> : null}
              <View style={s.qr}><SvgXml xml={setup.qr} width={180} height={180} /></View>
              <T size={12} color={colors.textFaint} style={{ textAlign: 'center' }}>Eller skriv inn nøkkelen:</T>
              <T selectable size={13} weight="semibold" style={{ textAlign: 'center', letterSpacing: 1.5 }}>{setup.secret.replace(/(.{4})/g, '$1 ').trim()}</T>
              <TextInput keyboardAppearance="dark" value={code} onChangeText={setCode} placeholder="6-sifret kode" placeholderTextColor={colors.textFaint} keyboardType="number-pad" textContentType="oneTimeCode" maxLength={7} style={s.input} accessibilityLabel="Kode fra appen" onSubmitEditing={confirm} />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button title="Slå på" onPress={confirm} loading={busy} disabled={code.replace(/\D/g, '').length !== 6} />
                <Button title="Avbryt" variant="ghost" onPress={() => setSetup(null)} />
              </View>
            </>
          ) : (
            <>
              <T size={13} color={colors.textDim}>Beskytt kontoen med en engangskode fra en autentiseringsapp i tillegg til passordet. Andre innloggede enheter logges ut når du slår det på.</T>
              <Button title="Sett opp tofaktor" variant="secondary" onPress={start} loading={busy} />
            </>
          )}
          {err ? <T size={13} color={colors.danger}>{err}</T> : null}
        </View>
      ) : null}
    </>
  );
}

function Account() {
  const user = useSyncExternalStore((cb) => api.subscribe(cb), () => api.user);
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [editName, setEditName] = useState(false);
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [username, setUsername] = useState(user?.username ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  // «Koble til Skjold-konto»: vises når serveren har «Logg inn med Skjold» og kontoen ikke er koblet ennå.
  const [skjoldOn, setSkjoldOn] = useState(false);
  const [linking, setLinking] = useState(false);
  useEffect(() => {
    let alive = true;
    if (api.serverUrl) api.skjoldLoginEnabled(api.serverUrl).then((on) => alive && setSkjoldOn(on));
    return () => { alive = false; };
  }, []);
  const linkSkjold = async () => {
    setMsg(null);
    setLinking(true);
    try {
      if (Platform.OS === 'web') {
        window.location.href = await api.skjoldLinkUrl('/login');
        return;
      }
      if (await api.skjoldLoginApp(api.serverUrl, { link: true })) setMsg({ ok: true, text: 'Kontoen er koblet til Skjold. Navn og profilbilde hentes fra Skjold.' });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setLinking(false);
    }
  };
  const saveName = async () => {
    setMsg(null);
    try {
      await api.updateMe({ username: username.trim(), displayName: displayName.trim() || null, email: email.trim() || null });
      setMsg({ ok: true, text: 'Lagret. Bruk det nye brukernavnet neste gang du logger inn.' });
      setEditName(false);
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };
  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await api.changePassword(current, next);
      setMsg({ ok: true, text: 'Passordet er endret. Andre enheter må logge inn på nytt.' });
      setCurrent('');
      setNext('');
      setOpen(false);
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card style={{ marginHorizontal: 16 }}>
      <Row onPress={() => avatarMenu(Boolean(user?.avatar && !user?.picture), setMsg)} accessibilityRole="button" accessibilityLabel="Bytt profilbilde">
        <View>
          <Avatar user={user} size={52} />
          <View style={s.avatarEdit}><Icon name="plus" size={12} color={colors.bgDeep} strokeWidth={3} /></View>
        </View>
        <View style={{ flex: 1 }}>
          <T weight="semibold">{user?.displayName || user?.username || 'Ukjent'}</T>
          <T size={12} color={colors.textDim}>{user ? `@${user.username} · ${user.role === 'admin' ? 'Admin' : 'Bruker'}${user.skjold ? ' · Skjold-konto' : ''}` : ''}</T>
          {user?.picture ? <T size={12} color={colors.textFaint}>Profilbildet kommer fra Skjold. Last opp et eget for å bruke det i stedet.</T> : null}
        </View>
      </Row>
      {skjoldOn && user && !user.skjold ? (
        <Row onPress={linkSkjold} style={s.divider} accessibilityRole="button" disabled={linking}>
          <Icon name="globe" size={20} color={colors.textDim} />
          <View style={{ flex: 1 }}>
            <T>Koble til Skjold-konto</T>
            <T size={12} color={colors.textDim}>Logg inn med Skjold neste gang, med samme navn og profilbilde overalt.</T>
          </View>
          {linking ? <ActivityIndicator size="small" color={colors.gold} /> : <Icon name="chevronRight" size={16} color={colors.textFaint} />}
        </Row>
      ) : null}
      <Row onPress={() => setEditName((o) => !o)} style={s.divider} accessibilityRole="button">
        <Icon name="person" size={20} color={colors.textDim} />
        <T style={{ flex: 1 }}>Navn og brukernavn</T>
        <Icon name="chevronRight" size={16} color={colors.textFaint} />
      </Row>
      {editName ? (
        <View style={{ padding: 14, gap: 10 }}>
          <TextInput keyboardAppearance="dark" value={displayName} onChangeText={setDisplayName} placeholder="Navn" placeholderTextColor={colors.textFaint} style={s.input} accessibilityLabel="Navn" />
          <TextInput keyboardAppearance="dark" value={username} onChangeText={setUsername} placeholder="Brukernavn" placeholderTextColor={colors.textFaint} autoCapitalize="none" autoCorrect={false} style={s.input} accessibilityLabel="Brukernavn" />
          <TextInput keyboardAppearance="dark" value={email} onChangeText={setEmail} placeholder="E-post (kobler deg til Skjold-kontoen din)" placeholderTextColor={colors.textFaint} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="emailAddress" style={s.input} accessibilityLabel="E-post" />
          <Button title="Lagre" onPress={saveName} disabled={username.trim().length < 2} />
        </View>
      ) : null}
      <Row onPress={() => setOpen((o) => !o)} style={s.divider} accessibilityRole="button">
        <Icon name="settings" size={20} color={colors.textDim} />
        <T style={{ flex: 1 }}>Bytt passord</T>
        <Icon name="chevronRight" size={16} color={colors.textFaint} />
      </Row>
      {open ? (
        <View style={{ padding: 14, gap: 10 }}>
          <TextInput keyboardAppearance="dark" value={current} onChangeText={setCurrent} placeholder="Nåværende passord" placeholderTextColor={colors.textFaint} secureTextEntry style={s.input} accessibilityLabel="Nåværende passord" textContentType="password" />
          <TextInput keyboardAppearance="dark" value={next} onChangeText={setNext} placeholder="Nytt passord (minst 8 tegn)" placeholderTextColor={colors.textFaint} secureTextEntry style={s.input} accessibilityLabel="Nytt passord" textContentType="newPassword" />
          <Button title="Lagre nytt passord" onPress={save} loading={busy} disabled={!current || next.length < 8} />
        </View>
      ) : null}
      {msg ? <T size={13} color={msg.ok ? colors.ok : colors.danger} style={{ padding: 14, paddingTop: 0 }}>{msg.text}</T> : null}
      <TwoFactor enabled={Boolean(user?.twoFactor)} />
      {user?.role === 'admin' ? (
        <Row onPress={() => go('/users')} style={s.divider} accessibilityRole="button">
          <Icon name="library" size={20} color={colors.textDim} />
          <T style={{ flex: 1 }}>Brukere</T>
          <Icon name="chevronRight" size={16} color={colors.textFaint} />
        </Row>
      ) : null}
    </Card>
  );
}

/** Hvem som ser biblioteket: alle, eller bare enkelte brukere (f.eks. ett Navidrome-bibliotek per person). */
async function accessMenu(src: SourceInfo, done: () => void) {
  const users = (await api.users().catch(() => ({ users: [] as User[] }))).users;
  const cur = src.users ?? [];
  const set = async (next: number[]) => {
    await api.updateSource(src.id, { users: next });
    done();
    void accessMenu({ ...src, users: next }, done);
  };
  showMenu({
    title: `Hvem ser ${src.name}?`,
    subtitle: 'Brukerne ser bare bibliotekene de har tilgang til',
    actions: [
      { text: 'Alle brukere', icon: 'library', active: !cur.length, keepOpen: true, onPress: () => void set([]) },
      ...users.map((u) => ({
        text: u.displayName || u.username,
        detail: u.role === 'admin' ? 'Admin' : undefined,
        icon: (cur.includes(u.id) ? 'check' : 'person') as IconName,
        active: cur.includes(u.id),
        keepOpen: true,
        onPress: () => void set(cur.includes(u.id) ? cur.filter((x) => x !== u.id) : [...cur, u.id]),
      })),
    ],
  });
}

function sourceMenu(src: SourceInfo, done: () => void, editLogin: () => void) {
  const { id, name } = src;
  showMenu({
    title: name,
    actions: [
      { text: 'Endre innlogging', onPress: editLogin },
      { text: 'Hvem har tilgang', detail: src.users?.length ? `${src.users.length} valgt` : 'Alle brukere', keepOpen: true, onPress: () => void accessMenu(src, done) },
      { text: 'Høyeste prioritet', onPress: () => api.updateSource(id, { priority: 100 }).then(done) },
      { text: 'Laveste prioritet', onPress: () => api.updateSource(id, { priority: 0 }).then(done) },
      { text: 'Fjern kilden', destructive: true, onPress: () => api.deleteSource(id).then(done) },
    ],
  });
}

/** Legg til en kilde, eller endre adresse, brukernavn og passord/token på en som finnes. */
function SourceForm({ existing, onDone, onCancel }: { existing?: SourceInfo; onDone: () => void; onCancel: () => void }) {
  const [kind, setKind] = useState<SourceKind>(existing?.kind ?? 'navidrome');
  const [name, setName] = useState(existing?.name ?? '');
  const [url, setUrl] = useState(existing?.url ?? '');
  const [user, setUser] = useState(existing?.username ?? '');
  // Jellyfin kan bruke passord eller API-nøkkel; Plex bruker alltid token.
  const [mode, setMode] = useState<'password' | 'token'>(existing ? (existing.hasToken && !existing.hasPassword ? 'token' : 'password') : 'password');
  const [secret, setSecret] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const useToken = kind === 'plex' || (kind === 'jellyfin' && mode === 'token');
  const hadSecret = existing ? (useToken ? existing.hasToken : existing.hasPassword) : false;

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      if (existing) {
        const r = await api.updateSource(existing.id, {
          name: name.trim() || existing.name,
          url: url.trim(),
          username: user.trim(),
          ...(secret ? (useToken ? { token: secret.trim() } : { password: secret }) : {}),
          ...(kind === 'jellyfin' ? (useToken ? { clearPassword: true } : { clearToken: Boolean(secret) }) : {}),
        });
        if (r.status && !r.status.ok) setMsg({ ok: false, text: `Lagret, men fikk ikke kontakt: ${r.status.message ?? ''}` });
        else {
          setMsg({ ok: true, text: 'Lagret og tilkoblet.' });
          setTimeout(onDone, 700);
        }
      } else {
        const r = await api.addSource({ kind, url: url.trim(), username: user.trim() || undefined, ...(useToken ? { token: secret.trim() } : { password: secret }) });
        if (!r.status.ok) setMsg({ ok: false, text: `Lagret, men fikk ikke kontakt: ${r.status.message ?? ''}` });
        else onDone();
      }
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const userLabel = kind === 'plex' ? 'Musikkbibliotek (valgfritt)' : kind === 'jellyfin' && useToken ? 'Brukernavn (hvilken bruker nøkkelen gjelder)' : 'Brukernavn';
  const secretLabel = kind === 'plex' ? 'X-Plex-Token' : useToken ? 'API-nøkkel' : 'Passord';

  return (
    <Card style={{ marginHorizontal: 16, marginTop: 12, padding: 16, gap: 10 }}>
      <T weight="bold">{existing ? `Innlogging for ${existing.name}` : 'Ny kilde'}</T>
      {!existing ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(['navidrome', 'jellyfin', 'plex'] as SourceKind[]).map((k) => (
            <Chip key={k} label={k[0].toUpperCase() + k.slice(1)} active={kind === k} onPress={() => setKind(k)} />
          ))}
        </View>
      ) : null}
      <T size={12} color={colors.textDim}>{KIND_HELP[kind]}</T>
      {existing ? (
        <TextInput keyboardAppearance="dark" value={name} onChangeText={setName} placeholder="Navn" placeholderTextColor={colors.textFaint} style={s.input} accessibilityLabel="Navn på kilden" />
      ) : null}
      <TextInput keyboardAppearance="dark" value={url} onChangeText={setUrl} placeholder="Adresse" placeholderTextColor={colors.textFaint} autoCapitalize="none" autoCorrect={false} keyboardType="url" style={s.input} accessibilityLabel="Adresse" />
      {kind === 'jellyfin' ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Chip label="Passord" active={mode === 'password'} onPress={() => setMode('password')} />
          <Chip label="API-nøkkel" active={mode === 'token'} onPress={() => setMode('token')} />
        </View>
      ) : null}
      <TextInput keyboardAppearance="dark" value={user} onChangeText={setUser} placeholder={userLabel} placeholderTextColor={colors.textFaint} autoCapitalize="none" autoCorrect={false} textContentType="username" style={s.input} accessibilityLabel="Brukernavn" />
      <TextInput keyboardAppearance="dark"
        value={secret}
        onChangeText={setSecret}
        placeholder={hadSecret ? `${secretLabel} – uendret (skriv for å bytte)` : secretLabel}
        placeholderTextColor={colors.textFaint}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        textContentType="password"
        style={s.input}
        accessibilityLabel={secretLabel}
      />
      {kind === 'jellyfin' && useToken ? <T size={12} color={colors.textDim}>Lag nøkkelen i Jellyfin under Dashbord → API-nøkler → +.</T> : null}
      {msg ? <T size={13} color={msg.ok ? colors.ok : colors.gold}>{msg.text}</T> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="Avbryt" variant="ghost" onPress={onCancel} />
        <Button title={existing ? 'Lagre og test' : 'Koble til'} onPress={save} loading={busy} disabled={!url.trim() || (!existing && !secret) || (!!existing && !hadSecret && !secret)} style={{ flex: 1 }} />
      </View>
    </Card>
  );
}

/** Smart nedlasting: forutsier hva du vil høre og laster det ned på forhånd via Yubal. */
function PredictCard() {
  const [st, setSt] = useState<PredictState | null>(null);
  const [all, setAll] = useState(false);
  const [err, setErr] = useState('');
  const load = () => api.predict().then(setSt).catch(() => undefined);
  useEffect(() => {
    load();
    const iv = setInterval(load, 4000);
    return () => clearInterval(iv);
  }, []);
  if (!st) return null;
  const set = (patch: { enabled?: boolean; perDay?: number; albums?: boolean }) => api.setPredict(patch).then((o) => setSt({ ...st, ...o })).catch((e: Error) => setErr(e.message));
  const run = () => { setErr(''); setSt({ ...st, running: true }); api.runPredict().then(setSt).catch((e: Error) => { setErr(e.message); load(); }); };
  const picks = all ? st.picks.slice(0, 40) : st.picks.slice(0, 6);
  const when = (iso?: string) => (iso ? new Date(iso).toLocaleString('nb-NO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
  return (
    <Card style={{ marginHorizontal: 16, padding: 14, gap: 10, marginTop: 10 }}>
      <Row style={{ paddingHorizontal: 0 }}>
        <Icon name="sparkle" size={18} color={colors.gold} />
        <T weight="bold" style={{ flex: 1, marginLeft: 10 }}>Smart nedlasting</T>
        <Switch value={st.enabled} onValueChange={(v) => set({ enabled: v })} trackColor={{ true: colors.ok, false: colors.surface3 }} />
      </Row>
      <T size={13} color={colors.textDim}>
        {APP_NAME} lærer hva du hører på (det siste teller mest), hvem som ligger i spillelistene og favorittene dine, og finner artister som fans av dem også liker. Det du sannsynligvis vil høre på de neste dagene, lastes ned på forhånd med Yubal. Legger du en sang i en spilleliste, hentes mer fra den artisten med en gang.
      </T>
      {st.profile.length ? (
        <T size={12} color={colors.textFaint} numberOfLines={2}>Smaken din nå: {st.profile.slice(0, 8).map((p) => p.artist).join(', ')}</T>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <T size={13} weight="semibold">Per døgn:</T>
        {[5, 15, 30, 60].map((n) => <Chip key={n} label={`${n} sanger`} active={st.perDay === n} onPress={() => set({ perDay: n })} />)}
      </View>
      <Row style={{ paddingHorizontal: 0 }}>
        <T size={13} style={{ flex: 1 }}>Hent også hele album fra favorittartistene</T>
        <Switch value={st.albums} onValueChange={(v) => set({ albums: v })} trackColor={{ true: colors.ok, false: colors.surface3 }} />
      </Row>
      <T size={12} color={colors.textFaint}>
        {st.running ? 'Finner musikk til deg …' : st.finishedAt ? `Sist kjørt ${when(st.finishedAt)} · ${st.usedToday} av ${st.perDay} i dag · kjører hver 6. time` : 'Ikke kjørt ennå · kjører hver 6. time'}
        {!st.ready && st.enabled ? ' · trenger Yubal og søk i YouTube Music' : ''}
        {st.error ? ` · feil: ${st.error}` : ''}
      </T>
      {picks.length ? (
        <View style={{ gap: 6 }}>
          {picks.map((p) => (
            <View key={p.url + p.at}>
              <T size={13} weight="semibold" numberOfLines={1}>{p.kind === 'album' ? 'Album: ' : ''}{p.title} · {p.artist}</T>
              <T size={12} color={colors.textDim} numberOfLines={1}>{p.reason}</T>
            </View>
          ))}
          {st.picks.length > 6 ? (
            <Pressable onPress={() => setAll((v) => !v)} accessibilityRole="button"><T size={13} weight="semibold" color={colors.accent}>{all ? 'Vis færre' : `Vis alle (${st.picks.length})`}</T></Pressable>
          ) : null}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button title={st.running ? 'Kjører …' : 'Kjør nå'} variant="secondary" onPress={run} disabled={st.running} />
      </View>
      {err ? <T size={13} color={colors.danger}>{err}</T> : null}
    </Card>
  );
}

/** Spill det du ikke har fra YouTube Music. Med cookies fra Premium-kontoen får du 256 kbps. */
function YouTubeCard() {
  const [st, setSt] = useState<{ ytdlp: string | null; cookies: boolean; lastError?: { at: string; message: string } | null } | null>(null);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = () => api.ytStatus().then(setSt).catch(() => undefined);
  useEffect(() => { load(); }, []);
  if (!st) return null;
  const save = (t: string | null) =>
    (t ? api.setYtCookies(t) : api.clearYtCookies())
      .then(() => { setMsg({ ok: true, text: t ? 'Lagret. Sanger fra YouTube Music spilles nå med Premium-kontoen.' : 'Cookies fjernet.' }); setText(''); setOpen(false); load(); })
      .catch((e: Error) => setMsg({ ok: false, text: e.message }));
  return (
    <Card style={{ marginHorizontal: 16, padding: 14, gap: 10, marginTop: 10 }}>
      <Row style={{ paddingHorizontal: 0 }}>
        <Icon name="play" size={18} color={colors.danger} />
        <T weight="bold" style={{ flex: 1, marginLeft: 10 }}>Spill fra YouTube Music</T>
        <T size={13} weight="semibold" color={st.ytdlp ? colors.ok : colors.danger}>{st.ytdlp ? 'Klar' : 'Mangler yt-dlp'}</T>
      </Row>
      <T size={13} color={colors.textDim}>
        Sanger du ikke har, spilles rett fra YouTube Music når du trykker på dem i søket, og Yubal laster dem ned samtidig. Neste gang spilles din egen kopi fra Navidrome.
      </T>
      <T size={13} color={colors.textDim}>
        {st.cookies ? 'Premium-konto: koblet til (cookies lagret).' : 'Lim inn cookies.txt fra music.youtube.com (logget inn med Premium) for 256 kbps. Uten cookies brukes vanlig kvalitet.'}
        {st.ytdlp ? ` yt-dlp ${st.ytdlp}.` : ''}
      </T>
      {open ? (
        <>
          <TextInput keyboardAppearance="dark" value={text} onChangeText={setText} multiline placeholder="# Netscape HTTP Cookie File …" placeholderTextColor={colors.textFaint} style={[s.input, { minHeight: 120, textAlignVertical: 'top', fontSize: 12 }]} autoCapitalize="none" autoCorrect={false} accessibilityLabel="Cookies fra YouTube" />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title="Lagre" onPress={() => save(text)} disabled={!text.trim()} />
            <Button title="Avbryt" variant="ghost" onPress={() => setOpen(false)} />
          </View>
        </>
      ) : (
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <Button title="Sett opp steg for steg" onPress={() => go('/youtube-setup')} />
          <Button title={st.cookies ? 'Bytt cookies' : 'Lim inn cookies'} variant="secondary" onPress={() => setOpen(true)} />
          {st.cookies ? <Button title="Fjern" variant="ghost" onPress={() => save(null)} /> : null}
        </View>
      )}
      {msg ? <T size={13} color={msg.ok ? colors.ok : colors.danger}>{msg.text}</T> : null}
      {st.lastError ? <T size={12} color={colors.gold}>Siste feil fra YouTube: {st.lastError.message}</T> : null}
    </Card>
  );
}

/** «Akkurat nå» på Hjem: hvor været hentes fra (MET Norway). Bare posisjonen sendes, avrundet til ~1 km. */
function VaerKort({ admin }: { admin: boolean }) {
  const q = useQuery(() => api.nowSettings().catch(() => null), []);
  const [pos, setPos] = useState<string | null>(null);
  const [navn, setNavn] = useState<string | null>(null);
  const [feil, setFeil] = useState('');
  const d = q.data;
  if (!d) return null;
  const lagre = (p: { pa?: boolean; posisjon?: string | null; navn?: string | null }) => {
    setFeil('');
    api.setNowSettings(p).then(() => { q.reload(); toast('Lagret'); }).catch((e) => setFeil((e as Error).message));
  };
  return (
    <>
      <T size={12} weight="semibold" color={colors.textDim} style={s.group}>«AKKURAT NÅ» PÅ HJEM</T>
      <Card style={{ marginHorizontal: 16, padding: 14, gap: 10 }}>
        <T size={13} color={colors.textDim} style={{ lineHeight: 19 }}>
          Lister etter vær og tid på døgnet, som «Regnværsmorgen» og «Rolig kveld». Været kommer fra MET Norway (api.met.no).
          Bare posisjonen under sendes, avrundet til omtrent én kilometer. Uten posisjon brukes bare klokka.
        </T>
        {admin ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <T style={{ flex: 1 }}>Bruk været</T>
              <Switch value={d.pa} onValueChange={(v) => lagre({ pa: v })} trackColor={{ true: colors.ok, false: colors.surface3 }} accessibilityLabel="Bruk været" />
            </View>
            <TextInput keyboardAppearance="dark"
              value={pos ?? d.posisjon ?? ''}
              onChangeText={setPos}
              placeholder="Breddegrad, lengdegrad (f.eks. 60.39, 5.32)"
              placeholderTextColor={colors.textFaint}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="numbers-and-punctuation"
              style={[s.input, feil ? { borderColor: colors.danger } : null]}
              accessibilityLabel="Posisjon for været"
            />
            <TextInput keyboardAppearance="dark"
              value={navn ?? d.navn ?? ''}
              onChangeText={setNavn}
              placeholder="Stedsnavn (f.eks. Bergen)"
              placeholderTextColor={colors.textFaint}
              style={s.input}
              accessibilityLabel="Stedsnavn for været"
            />
            {feil ? <T size={13} color={colors.danger}>{feil}</T> : null}
            {d.fraEnv ? <T size={12} color={colors.textFaint}>Posisjonen kommer fra KLANG_VAER_POSISJON. Det du lagrer her, går foran.</T> : null}
            <Button title="Lagre" variant="secondary" onPress={() => lagre({ posisjon: (pos ?? d.posisjon ?? '').trim() || null, navn: (navn ?? d.navn ?? '').trim() || null })} />
          </>
        ) : (
          <T size={13}>{d.posisjon ? `Været hentes for ${d.navn ?? 'serverens posisjon'}.` : 'Admin har ikke satt en posisjon ennå, så listene følger bare klokka.'}</T>
        )}
      </Card>
    </>
  );
}

function YubalSettings({ initialUrl, yt, onSaved }: { initialUrl: string; yt: boolean; onSaved: () => void }) {
  const [url, setUrl] = useState(initialUrl);
  return (
    <Card style={{ marginHorizontal: 16, padding: 14, gap: 10 }}>
      <TextInput keyboardAppearance="dark"
        value={url}
        onChangeText={setUrl}
        onEndEditing={() => api.saveSettings({ yubalUrl: url.trim() }).then(onSaved)}
        placeholder="http://192.168.1.50:8000"
        placeholderTextColor={colors.textFaint}
        autoCapitalize="none"
        autoCorrect={false}
        style={s.input}
        accessibilityLabel="Adresse til Yubal"
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <T style={{ flex: 1 }}>Vis treff fra YouTube Music i søk</T>
        <Switch value={yt} onValueChange={(v) => api.saveSettings({ ytmusicSearch: v }).then(onSaved)} trackColor={{ true: colors.ok, false: colors.surface3 }} accessibilityLabel="Vis treff fra YouTube Music" />
      </View>
      <Button title="Lagre adresse" variant="secondary" onPress={() => api.saveSettings({ yubalUrl: url.trim() }).then(onSaved)} />
    </Card>
  );
}

const s = StyleSheet.create({
  iosFind: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 38, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.09)', paddingHorizontal: 10, marginHorizontal: 16, marginTop: 4, marginBottom: 16 },
  iosFindInput: { flex: 1, height: '100%', color: colors.text, fontFamily: fonts.regular, fontSize: 16, outlineStyle: 'none' } as never,
  iosGroup: { marginHorizontal: 16, marginBottom: 22, borderRadius: 14, backgroundColor: colors.surface, overflow: 'hidden' },
  iosAccount: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14 },
  iosRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 14, minHeight: 50 },
  iosIcon: { width: 30, height: 30, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  iosRowBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 14, paddingRight: 14, alignSelf: 'stretch' },
  iosLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.14)' },
  desk: { flex: 1, flexDirection: 'row', backgroundColor: colors.bg, gap: 28, paddingHorizontal: 28 },
  deskSide: { width: 380, flexGrow: 0, paddingTop: 30 },
  deskCard: { backgroundColor: colors.surface, borderRadius: 26, padding: 8 },
  deskRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 12, borderRadius: 18 },
  deskRowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.08)' },
  deskRowSel: { backgroundColor: colors.accent },
  deskTile: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  deskBody: { gap: 4 },
  deskFind: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, borderRadius: 22, backgroundColor: colors.surface, paddingHorizontal: 16 },
  deskFindInput: { flex: 1, height: '100%', color: colors.text, fontFamily: fonts.regular, fontSize: 13, outlineStyle: 'none' } as never,
  deskUser: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14 },
  deskItem: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 34, paddingHorizontal: 8, borderRadius: 8, marginBottom: 1 },
  deskItemOn: { backgroundColor: 'rgba(255,255,255,0.06)' },
  deskItemSel: { backgroundColor: colors.accent + '33' },
  deskIcon: { width: 24, height: 24, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  group: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 8, letterSpacing: 0.8 },
  clusterRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  clusterDot: { width: 10, height: 10, borderRadius: 5 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  badge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  kind: { width: 36, height: 36, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  avatarEdit: { position: 'absolute', right: -2, bottom: -2, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.surface },
  codes: { flexDirection: 'row', flexWrap: 'wrap', padding: 12, borderRadius: radius.md, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line },
  qr: { alignSelf: 'center', padding: 10, borderRadius: 14, backgroundColor: '#fff' },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 52, paddingHorizontal: 16 },
  input: { height: 46, borderRadius: radius.md, backgroundColor: colors.bg, color: colors.text, paddingHorizontal: 12, fontFamily: fonts.regular, fontSize: 15, borderWidth: 1, borderColor: colors.line },
});
