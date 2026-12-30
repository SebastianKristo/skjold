import { useFarger, lagStil } from '../tema';
import { Kildelogo } from './Kildelogo';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../api';
import { bumpLibrary } from '../libraryVersion';
import { select, success } from '../haptics';
import { fonts } from '../theme';
import type { SourceInfo, SourceKind } from '../types';
import { AppMark } from './AppMark';
import { Icon, type IconName } from './Icon';
import { Pressable } from './Trykk';
import { Button, T } from './ui';

const services = { navidrome: 'Navidrome', jellyfin: 'Jellyfin', plex: 'Plex' };
const ports = { navidrome: 4533, jellyfin: 8096, plex: 32400 };
type Setup = Awaited<ReturnType<typeof api.musicSetup>>;
type Step = 'welcome' | 'choice' | 'address' | 'login' | 'request' | 'disconnect' | 'done';

function Option({ title, detail, icon, source, active, onPress }: {
  title: string; detail?: string; icon: IconName; source?: SourceKind; active?: boolean; onPress: () => void;
}) {
  const colors = useFarger();
  const s = useStil();
  return <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={() => { select(); onPress(); }}
    style={({ pressed }) => [s.option, active && { backgroundColor: colors.lys ? colors.faneValgt : '#59332f' }, pressed && { backgroundColor: colors.lys ? colors.surface3 : '#75443e', borderRadius: 12 }]}>
    {source ? <Kildelogo kind={source} size={28} /> : <Icon name={icon} color={colors.lys ? colors.accent : '#ffb4aa'} size={23} />}
    <View style={{ flex: 1, gap: 3 }}>
      <T weight="bold" size={17}>{title}</T>
      {!!detail && <T color={colors.textDim} size={14}>{detail}</T>}
    </View>
    <Icon name={active ? 'check' : 'chevronRight'} color={active ? (colors.lys ? colors.accent : '#ffb4aa') : colors.textDim} size={20} />
  </Pressable>;
}

function Field({ label, value, change, placeholder, secret, limit }: {
  label: string; value: string; change: (v: string) => void; placeholder?: string; secret?: boolean; limit?: number;
}) {
  const colors = useFarger();
  const s = useStil();
  return <View style={{ gap: 7 }}>
    <T weight="bold">{label}</T>
    <TextInput accessibilityLabel={label} value={value} onChangeText={change} autoCapitalize="none" autoCorrect={false}
      secureTextEntry={secret} placeholder={placeholder} placeholderTextColor={colors.textFaint} maxLength={limit} style={s.input} />
  </View>;
}

export function SetupButton() {
  const [open, setOpen] = useState(false);
  return <View style={{ margin: 16 }}>
    <Option title="Velg musikkbibliotek" detail="Familie, egen server eller be om tilgang" icon="library" onPress={() => setOpen(true)} />
    {open && <MusicSetup close={() => setOpen(false)} />}
  </View>;
}

export function MusicSetup({ close, onActive }: { close?: () => void; onActive?: (active: boolean) => void }) {
  const colors = useFarger();
  const s = useStil();
  const [data, setData] = useState<Setup>();
  const [step, setStep] = useState<Step>(close ? 'choice' : 'welcome');
  const [choice, setChoice] = useState('standard');
  const [kind, setKind] = useState<SourceKind>('navidrome');
  const [url, setUrl] = useState('');
  const [allowed, setAllowed] = useState(false);
  const [user, setUser] = useState('');
  const [secret, setSecret] = useState('');
  const [note, setNote] = useState('');
  const [local, setLocal] = useState<string[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const wide = useWindowDimensions().width >= 760 && (step === 'address' || step === 'login');
  const manual = !!close;

  useEffect(() => {
    let current = true;
    onActive?.(true);
    api.musicSetup().then(info => {
      if (!current) return;
      if (!manual && !info.show) { onActive?.(false); return; }
      setData(info);
      if (info.selected === 'all' || info.sources.some(x => x.id === info.selected)) setChoice(info.selected!);
      else if (!info.selected) setChoice('all');
      if (info.show) void api.setupAction({ action: 'seen' }).catch(() => {});
    }).catch(e => { if (current) { onActive?.(false); if (manual) setError(e.message); } });
    return () => { current = false; onActive?.(false); };
  }, [manual, onActive]);

  function move(to: Step) {
    setError('');
    setSecret('');
    setStep(to);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  function exit() {
    if (busy) return;
    setSecret('');
    setData(undefined);
    onActive?.(false);
    close?.();
  }
  function back() {
    if (busy) return;
    if (step === 'login') move('address');
    else if (step === 'request' || step === 'disconnect' || step === 'address') move('choice');
    else if (step === 'choice' && !manual) move('welcome');
    else exit();
  }
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await action(); } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  function finish(message: string) {
    success();
    bumpLibrary();
    setResult(message);
    move('done');
  }
  function checkAddress(service: SourceKind, address: string) {
    void run(async () => {
      const r = await api.setupAction({ action: 'address', kind: service, url: address });
      setKind(service);
      setUrl(r.url!);
      setAllowed(!!r.allowed);
      move('login');
    });
  }
  const progress = { welcome: 1, choice: 2, request: 3, disconnect: 4, address: 3, login: 4, done: 5 }[step];
  const plex = kind === 'plex';
  const primary = (title: string, action: () => Promise<void>, disabled = false) =>
    <Button title={title} loading={busy} disabled={disabled} onPress={() => void run(action)} />;
  const help = <View style={s.help}>
    <T weight="bold" size={18}>Her finner du opplysningene</T>
    <T color={colors.textDim}>Åpne {services[kind]} på hjemmenettet. Bruk adressen til serveren fra nettleseren eller finn IP-adressen i ruteren.</T>
    <T color={colors.textDim}>Med lokal IP fyller vi inn port {ports[kind]}. Bruker du en annen port, skriv den etter IP-adressen. Et domenenavn bruker HTTPS.</T>
    <T color={colors.textDim}>{plex
      ? 'I Plex Web åpner du en sang og velger Vis info og deretter Vis XML. Kopier kun verdien etter X-Plex-Token i adresselinjen. Hold den hemmelig.'
      : 'Bruk brukernavnet du logger inn med i ' + services[kind] + '. Søk etter serveradressen i passordappen din. Be servereieren tilbakestille passordet hvis du har glemt det.'}</T>
  </View>;
  if (!manual && !data) return null;
  return <Modal visible animationType={Platform.OS === 'web' ? 'none' : 'fade'} onRequestClose={back}>
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bgDeep }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={s.top}>
          <View accessibilityRole="progressbar" accessibilityLabel="Oppsett" accessibilityValue={{ min: 0, max: 5, now: progress }} style={s.track}>
            {[1,2,3,4,5].map(n => <View key={n} style={{ flex: 1, borderRadius: 4, backgroundColor: n <= progress ? colors.accent : colors.surface3 }} />)}
          </View>
          <View style={s.row}>
            {step !== 'done' && progress > (manual ? 2 : 1) ? <Button title="Tilbake" variant="ghost" icon="back" onPress={back} /> : <AppMark size={29} />}
            {step !== 'done' && <Button variant="ghost" title={manual ? 'Avbryt' : 'Hopp over'} onPress={exit} disabled={busy} />}
          </View>
        </View>
        <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={s.body}>
          <View style={[s.layout, wide && { maxWidth: 900, flexDirection: 'row' }]}>
            <View pointerEvents={busy ? 'none' : 'auto'} style={{ flexGrow: 1, flexBasis: wide ? 0 : 'auto', gap: 14 }}>
              {step === 'welcome' && <>
                <View style={s.wave}>{[16,38,25,66,96,58,32,54].map(h => <View key={h} style={[s.bar,{ height: h }]} />)}
                  <AppMark size={84} />
                  {[44,72,102,66,26,52,30,16].map(h => <View key={h} style={[s.bar,{ height: h }]} />)}</View>
                <T weight="bold" size={36}>Velkommen til Skjold Musikk</T>
                <T color={colors.textDim} size={18}>Spill musikken din, lag spillelister og lytt til podkaster og radio på alle enhetene dine.</T>
                <T color={colors.textDim}>{data?.standard ? 'Hopper du over, bruker vi ' + data.standard + '.' : 'Du kan koble til et bibliotek senere under Konto.'}</T>
                <Button title="Velg bibliotek" onPress={() => move('choice')} />
              </>}
              {step === 'choice' && data && <>
                <T weight="bold" size={30}>Hvor er musikken din?</T>
                <Option title="Familiens standard" icon="cloud" detail={data.standard || 'Ingen delte biblioteker ennå'} active={choice === 'standard'} onPress={() => setChoice('standard')} />
                {data.sources.map(src => <Option key={src.id} title={src.name} detail={services[src.kind]} icon="library" active={choice === src.id} onPress={() => setChoice(src.id)} />)}
                {(data.sources.length > 1 || choice === 'all') && <Option title="Alle tilgjengelige biblioteker" icon="library" active={choice === 'all'} onPress={() => setChoice('all')} />}
                {primary('Bruk valgt bibliotek', async () => {
                  await api.setupAction({ action: 'choose', id: choice });
                  finish('Du kan bytte bibliotek under Innstillinger → Konto.');
                }, !data.sources.length)}
                {data.sources.some(src => src.id === choice && src.personal) && <Button variant="ghost" title="Koble fra dette biblioteket" onPress={() => move('disconnect')} />}
                <Option title="Koble til eget bibliotek" detail="Navidrome, Jellyfin eller Plex" icon="server" onPress={() => move('address')} />
                {data.approved.map(key => {
                  const [service, ...rest] = key.split('|');
                  const address = rest.join('|');
                  return <Option key={key} title={'Logg inn på ' + services[service as SourceKind]} detail={address} icon="check" onPress={() => checkAddress(service as SourceKind, address)} />;
                })}
                <Option title="Be om tilgang" detail={data.pending ? 'Venter på svar · ' + data.pending : 'Spør om å bruke et annet bibliotek'} icon="person" onPress={() => move('request')} />
              </>}
              {step === 'disconnect' && <>
                <T weight="bold" size={28}>Koble fra {data?.sources.find(x => x.id === choice)?.name}?</T>
                <T color={colors.textDim}>Dette fjerner innloggingen fra Musikk-serveren. Musikken på din egen server beholdes.</T>
                {primary('Koble fra', async () => {
                  await api.setupAction({ action: 'disconnect', id: choice });
                  finish('Biblioteket er koblet fra.');
                })}
              </>}
              {step === 'request' && <>
                <T weight="bold" size={30}>Be om tilgang</T>
                <T color={colors.textDim}>Fortell administratoren hvilket bibliotek du vil bruke. Ikke ta med passord. En ny forespørsel erstatter den forrige.</T>
                <Field label="Bibliotek eller eier" value={note} change={setNote} limit={120} placeholder="For eksempel Annas musikk" />
                {primary('Send forespørsel', async () => {
                  await api.setupAction({ action: 'request', note });
                  finish('Forespørselen er sendt. Du beholder dagens valg til du får tilgang.');
                }, !note.trim())}
              </>}
              {step === 'address' && <>
                <T weight="bold" size={30}>Koble til server</T>
                <View style={{ gap: 4 }}>
                  {(Object.keys(services) as SourceKind[]).map(k => <Option key={k} source={k} icon="server" title={services[k]} active={k === kind}
                    onPress={() => { setKind(k); setLocal(undefined); setError(''); }} />)}
                </View>
                <Field label="IP-adresse eller domenenavn" value={url} change={setUrl} placeholder="192.168.1.20" limit={512} />
                <Button title="Fortsett" loading={busy} disabled={!url.trim()} onPress={() => checkAddress(kind, url)} />
                <Button title="Finn lokale biblioteker" variant="secondary" icon="search" onPress={() => void run(async () => {
                  const r = await api.localMusic();
                  setLocal(r.list.filter(x => x.kind === kind).map(x => x.url));
                })} />
                {local?.map(a => <Option title={a} key={a} icon="server" onPress={() => checkAddress(kind, a)} />)}
                {local?.length === 0 && <T color={colors.textDim}>Fant ingen lokale {services[kind]}-biblioteker på Musikk-serveren. Skriv inn adressen selv.</T>}
              </>}
              {step === 'login' && <>
                <T weight="bold" size={29}>{allowed ? 'Logg inn på ' + services[kind] : 'Be om godkjenning'}</T>
                <T color={colors.lys ? colors.accent : '#ffb4aa'} selectable>{url}</T>
                {allowed ? <>
                  {url.startsWith('http:') && <T color={colors.gold}>Forbindelsen fra Musikk til biblioteket er ukryptert. Fortsett bare på et hjemmenett du stoler på.</T>}
                  {!plex && <Field label="Brukernavn" value={user} change={setUser} />}
                  <Field label={plex ? 'Plex-token' : 'Passord'} value={secret} change={setSecret} secret />
                  <T color={colors.textDim}>Skjold Musikk lagrer innloggingen på Musikk-serveren hvis tilkoblingen lykkes.</T>
                  {primary('Test og koble til', async () => {
                    const r = await api.setupAction({ action: 'connect', url, kind, username: plex ? '' : user, secret });
                    finish('Du har tilgang til ' + r.name + '. Biblioteket er klart til bruk.');
                  }, !secret.trim() || (!plex && !user.trim()))}
                </> : <>
                  <T color={colors.textDim}>Administratoren må godkjenne serveren. Vi sender bare adressen og tjenesten. Dette erstatter en eventuell tidligere forespørsel.</T>
                  {primary('Be om godkjenning', async () => {
                    await api.setupAction({ action: 'approveHost', url, kind });
                    finish('Forespørselen er sendt. Åpne Velg musikkbibliotek under Konto for å logge inn etter godkjenning.');
                  })}
                </>}
              </>}
              {step === 'done' && <>
                <Icon name="check" size={60} color={colors.accent} />
                <T weight="bold" size={32}>Alt klart</T>
                <T size={17} color={colors.textDim}>{result}</T>
                <Button title="Ferdig" onPress={exit} />
              </>}
              {!!error && <T accessibilityRole="alert" color={colors.lys ? colors.accent : '#ffb4aa'}>{error}</T>}
            </View>
            {(step === 'address' || step === 'login') && <View style={wide ? { width: 320 } : undefined}>{help}</View>}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </Modal>;
}

export function SetupAdmin({ sources, reload }: { sources: SourceInfo[]; reload: () => void }) {
  const colors = useFarger();
  const s = useStil();
  const [info, setInfo] = useState<Awaited<ReturnType<typeof api.setupAdmin>>>();
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(false);
  useEffect(() => { void api.setupAdmin().then(setInfo).catch(() => {}); }, [sources]);
  async function decide(body: Parameters<typeof api.setupDecision>[0]) {
    try {
      setError('');
      await api.setupDecision(body);
      setInfo(await api.setupAdmin());
      bumpLibrary();
      reload();
    } catch (e) { setError((e as Error).message); }
  }
  if (!info) return null;
  const shared = sources.filter(src => src.enabled && !src.personal);
  return <View style={{ margin: 16, gap: 8 }}>
    <Option title="Familiens standard" detail={shared.find(x => x.id === info.standard)?.name || 'Alle tilgjengelige biblioteker'} icon="cloud" onPress={() => setExpanded(!expanded)} />
    {expanded && [{ id: '', name: 'Alle tilgjengelige biblioteker' }, ...shared.filter(x => !x.users?.length)].map(src =>
      <Option title={src.name} key={src.id} icon="library" active={src.id === info.standard} onPress={() => { setExpanded(false); void decide({ action: 'default', source: src.id }); }} />)}
    {info.requests.map(({ uid, id, note, user, url }) => <View key={id} style={s.help}>
      <T weight="bold">{user} ber om tilgang</T><T selectable>{note}</T>
      {url ? <Button title="Godkjenn serveradresse" onPress={() => void decide({ action: 'accept', uid, id })} />
        : shared.map(src => <Button key={src.id} variant="secondary" title={'Gi tilgang til ' + src.name} onPress={() => void decide({ action: 'accept', uid, id, source: src.id })} />)}
      <Button variant="ghost" title="Avslå" onPress={() => void decide({ action: 'reject', uid, id })} />
    </View>)}
    {!!error && <T color={colors.danger}>{error}</T>}
  </View>;
}

const useStil = lagStil(colors => StyleSheet.create({
  top: { width: '100%', maxWidth: 948, alignSelf: 'center', paddingHorizontal: 24, paddingTop: 14, gap: 10 },
  track: { height: 5, flexDirection: 'row', gap: 5 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  body: { flexGrow: 1, justifyContent: 'center', padding: 22, paddingBottom: 44 },
  layout: { width: '100%', maxWidth: 480, alignSelf: 'center', gap: 26 },
  option: { backgroundColor: colors.surface2, paddingHorizontal: 18, paddingVertical: 16, borderRadius: 22, flexDirection: 'row', gap: 14, alignItems: 'center' },
  input: { backgroundColor: colors.surface2, fontSize: 17, fontFamily: fonts.regular, color: colors.text, borderRadius: 18, padding: 16, minHeight: 54 },
  help: { backgroundColor: colors.surface, padding: 22, borderRadius: 26, gap: 15 },
  wave: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, marginVertical: 24 },
  bar: { width: 6, flexShrink: 1, borderRadius: 5, backgroundColor: '#93473f' },
}));
