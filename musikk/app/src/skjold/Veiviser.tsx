import { lagStil, useFarger } from '../tema';
import { SvgXml } from 'react-native-svg';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Animated, Linking, Modal, Platform, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Glass } from '../components/Glass';
import { Pressable } from '../components/Trykk';
import { Icon, type IconName } from '../components/Icon';
import { T } from '../components/ui';
import { DUR, KURVE, useReduceMotion } from '../motion';
import { hentCloud } from '../Installasjon';
import { api } from '../api';
import { kobleNy, type Hjem } from './skyOppsett';
import { enhet } from './enheter';
import { gyldigKode, kabelStatus, OPPSETT_STEG, skyStatus, stegNummer, type OppsettSteg } from './logikk';
import { Motiv } from './Motiv';

// Ordmerket fra Skjold Lab, uten LAB-suffikset.
export function SkjoldMerke() {
  return <View accessible accessibilityLabel="Skjold" accessibilityRole="image">
    <SvgXml width={135} height={29} xml={'<svg viewBox="30 0 756 160"><rect x="30.00" y="21.18" width="22.06" height="58.82" rx="11.03" fill="#F2F2EE"/><rect x="66.76" y="21.18" width="22.06" height="88.24" rx="11.03" fill="#F2F2EE"/><rect x="103.53" y="21.18" width="22.06" height="117.65" rx="11.03" fill="#D9A441"/><rect x="140.29" y="21.18" width="22.06" height="88.24" rx="11.03" fill="#F2F2EE"/><rect x="177.06" y="21.18" width="22.06" height="58.82" rx="11.03" fill="#F2F2EE"/><path d="M295.0176470588235 116.9Q285.3176470588235 116.9 278.6676470588235 113.80000000000001Q272.0176470588235 110.7 268.5176470588235 105.25Q265.0176470588235 99.8 265.0176470588235 92.9H278.91764705882355Q278.91764705882355 95.8 280.5176470588235 98.55Q282.11764705882354 101.3 285.66764705882355 103.0Q289.21764705882356 104.7 295.0176470588235 104.7Q300.21764705882356 104.7 303.71764705882356 103.2Q307.21764705882356 101.7 308.91764705882355 99.25Q310.61764705882354 96.8 310.61764705882354 93.7Q310.61764705882354 89.8 307.3176470588235 87.44999999999999Q304.0176470588235 85.1 297.11764705882354 84.5L290.71764705882356 84.0Q280.21764705882356 83.1 273.96764705882356 77.44999999999999Q267.71764705882356 71.8 267.71764705882356 62.5Q267.71764705882356 55.5 271.0176470588235 50.449999999999996Q274.3176470588235 45.39999999999999 280.2676470588235 42.64999999999999Q286.21764705882356 39.89999999999999 294.21764705882356 39.89999999999999Q302.5176470588235 39.89999999999999 308.5176470588235 42.8Q314.5176470588235 45.7 317.8176470588235 50.95Q321.11764705882354 56.199999999999996 321.11764705882354 63.3H307.21764705882356Q307.21764705882356 60.3 305.7676470588235 57.75Q304.3176470588235 55.199999999999996 301.46764705882356 53.64999999999999Q298.61764705882354 52.099999999999994 294.21764705882356 52.099999999999994Q290.0176470588235 52.099999999999994 287.21764705882356 53.5Q284.41764705882355 54.9 283.0176470588235 57.3Q281.61764705882354 59.699999999999996 281.61764705882354 62.5Q281.61764705882354 65.9 284.11764705882354 68.45Q286.61764705882354 71.0 292.0176470588235 71.4L298.41764705882355 72.0Q306.21764705882356 72.6 312.11764705882354 75.3Q318.0176470588235 78.0 321.2676470588235 82.6Q324.5176470588235 87.2 324.5176470588235 93.7Q324.5176470588235 100.6 320.9176470588235 105.85Q317.3176470588235 111.1 310.6676470588235 114.0Q304.0176470588235 116.9 295.0176470588235 116.9Z M405.4058823529412 115.0 378.7058823529412 80.9H368.4058823529412L400.1058823529412 42.0H416.4058823529412L387.8058823529412 77.0L387.4058823529412 70.0L422.7058823529412 115.0ZM358.1058823529412 115.0V42.0H372.3058823529412V115.0Z M472.49411764705883 116.9Q464.59411764705885 116.9 458.59411764705885 113.80000000000001Q452.59411764705885 110.7 449.29411764705884 104.7Q445.99411764705883 98.7 445.99411764705883 90.0V86.8H460.09411764705885V91.2Q460.09411764705885 97.0 463.49411764705883 100.35Q466.8941176470588 103.7 472.3941176470588 103.7Q477.99411764705883 103.7 481.34411764705885 100.35Q484.6941176470588 97.0 484.6941176470588 91.2V52.5H498.8941176470588V90.0Q498.8941176470588 98.7 495.59411764705885 104.7Q492.29411764705884 110.7 486.3941176470588 113.80000000000001Q480.49411764705883 116.9 472.49411764705883 116.9ZM454.8941176470588 54.5V42.0H498.8941176470588V54.5Z M570.5823529411764 116.9Q560.6823529411764 116.9 553.4323529411764 113.4Q546.1823529411764 109.9 541.4323529411764 104.25Q536.6823529411764 98.6 534.3323529411764 92.05Q531.9823529411765 85.5 531.9823529411765 79.4V77.19999999999999Q531.9823529411765 70.5 534.3823529411765 63.849999999999994Q536.7823529411764 57.199999999999996 541.6323529411765 51.8Q546.4823529411765 46.39999999999999 553.6823529411765 43.14999999999999Q560.8823529411765 39.89999999999999 570.5823529411764 39.89999999999999Q580.1823529411764 39.89999999999999 587.3823529411764 43.14999999999999Q594.5823529411764 46.39999999999999 599.4323529411764 51.8Q604.2823529411764 57.199999999999996 606.6823529411764 63.849999999999994Q609.0823529411764 70.5 609.0823529411764 77.19999999999999V79.4Q609.0823529411764 85.5 606.7323529411765 92.05Q604.3823529411765 98.6 599.6323529411765 104.25Q594.8823529411765 109.9 587.6323529411765 113.4Q580.3823529411765 116.9 570.5823529411764 116.9ZM570.5823529411764 103.7Q576.1823529411764 103.7 580.6323529411764 101.7Q585.0823529411764 99.7 588.2323529411765 96.15Q591.3823529411765 92.6 593.0323529411764 88.05Q594.6823529411764 83.5 594.6823529411764 78.4Q594.6823529411764 72.9 593.0323529411764 68.3Q591.3823529411765 63.699999999999996 588.2323529411765 60.3Q585.0823529411764 56.9 580.5823529411764 55.0Q576.0823529411764 53.099999999999994 570.5823529411764 53.099999999999994Q564.9823529411765 53.099999999999994 560.4823529411765 55.0Q555.9823529411765 56.9 552.8323529411764 60.3Q549.6823529411764 63.699999999999996 548.0323529411764 68.3Q546.3823529411765 72.9 546.3823529411765 78.4Q546.3823529411765 83.5 548.0323529411764 88.05Q549.6823529411764 92.6 552.8323529411764 96.15Q555.9823529411765 99.7 560.4823529411765 101.7Q564.9823529411765 103.7 570.5823529411764 103.7Z M643.3705882352941 115.0V42.0H657.5705882352942V115.0ZM655.5705882352942 115.0V102.5H687.0705882352942V115.0Z M731.4588235294118 115.4V102.2H746.5588235294117Q752.2588235294118 102.2 756.7088235294118 100.45Q761.1588235294117 98.7 764.2588235294118 95.5Q767.3588235294118 92.3 769.0088235294118 87.94999999999999Q770.6588235294117 83.6 770.6588235294117 78.3Q770.6588235294117 72.8 769.0088235294118 68.44999999999999Q767.3588235294118 64.1 764.2588235294118 61.0Q761.1588235294117 57.9 756.7088235294118 56.3Q752.2588235294118 54.699999999999996 746.5588235294117 54.699999999999996H731.4588235294118V41.5H745.6588235294117Q755.5588235294117 41.5 762.9588235294118 44.4Q770.3588235294118 47.3 775.2588235294118 52.349999999999994Q780.1588235294117 57.4 782.6088235294117 63.849999999999994Q785.0588235294117 70.3 785.0588235294117 77.19999999999999V79.4Q785.0588235294117 86.0 782.6088235294117 92.4Q780.1588235294117 98.8 775.2588235294118 104.0Q770.3588235294118 109.2 762.9588235294118 112.30000000000001Q755.5588235294117 115.4 745.6588235294117 115.4ZM719.2588235294118 115.4V41.5H733.4588235294118V115.4Z" fill="#F2F2EE"/></svg>'} />
  </View>;
}

export function Veiviser({ steg, overskrift, tilbake, lukk, children }: {
  steg: OppsettSteg; overskrift?: string; tilbake: () => void; lukk: () => void; children: ReactNode;
}) {
  const s = useStil();
  const colors = useFarger();
  const nr = stegNummer(steg);
  const { height } = useWindowDimensions();
  const rolig = useReduceMotion();
  const frem = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (rolig) { frem.setValue(1); return; }
    frem.setValue(0);
    const anim = Animated.timing(frem, { toValue: 1, duration: DUR.lang, easing: KURVE.inn, useNativeDriver: Platform.OS !== 'web' });
    anim.start();
    return () => anim.stop();
  }, [steg, rolig, frem]);
  const kryss = (
    <Pressable style={[s.pil, Platform.OS === 'android' ? { width: 46, height: 46, borderRadius: 23, backgroundColor: '#59312e' } : Platform.OS !== 'ios' && { backgroundColor: colors.surface2 }]}
      accessibilityRole="button" accessibilityLabel="Lukk oppsett" onPress={lukk}>
      <Icon name="close" size={19} color={Platform.OS === 'android' ? '#ffb4aa' : colors.text} />
    </Pressable>
  );
  const lukkKnapp = Platform.OS === 'ios' ? <Glass interactive radius={22}>{kryss}</Glass> : kryss;
  const innhold = <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
    <View style={s.side}>
      <View style={s.nav}>
        {overskrift === 'Legg til enhet' ? <>
          <SkjoldMerke />
          {lukkKnapp}
        </> : <>
        <Glass interactive radius={22}>
          <Pressable style={s.pil} accessibilityRole="button" accessibilityLabel="Tilbake" onPress={tilbake}>
            <Icon name={'back'} size={23} />
          </Pressable>
        </Glass>
        {overskrift ? <T weight="bold" size={19} style={{ flex: 1, marginRight: 44, textAlign: 'center' }}>{overskrift}</T> : <>
          <View accessibilityRole="progressbar" accessibilityLabel="Oppsett" accessibilityValue={{ min: 1, now: nr, max: OPPSETT_STEG.length }} style={s.prikker}>
            {OPPSETT_STEG.map((id, i) => <View key={id} style={{ height: 5, width: id === steg ? 21 : 5, borderRadius: 3, backgroundColor: i < nr ? colors.gold : colors.line }} />)}
          </View>
          {lukkKnapp}
        </>}
        </>}
      </View>
      <ScrollView style={{ flex: 1 }} key={overskrift ?? steg} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag" contentContainerStyle={{ flexGrow: 1, paddingBottom: Platform.OS === 'ios' ? 16 : 8 }}>
        <Animated.View style={{ flexGrow: 1, opacity: frem, transform: [{ translateY: frem.interpolate({ inputRange: [0,1], outputRange: [12,0] }) }] }}>
          {steg !== 'programvare' && steg !== 'finn' && steg !== 'wifi' && <View style={{ marginVertical: height < 750 ? 4 : 12 }}>
            <Motiv steg={steg} kompakt={height < 750} />
          </View>}
          {children}
        </Animated.View>
      </ScrollView>
    </View>
  </SafeAreaView>;
  return Platform.OS === 'web' ? innhold : <Modal visible presentationStyle="fullScreen" animationType="none" onRequestClose={tilbake}>{innhold}</Modal>;
}

export function Bunn({ children }: { children: ReactNode }) {
  const s = useStil();
  return <View style={s.bunn}>{children}</View>;
}

function Kodefelt({ kode, skriv, aktiv }: { kode: string; skriv: (s: string) => void; aktiv: boolean }) {
  const s = useStil();
  const colors = useFarger();
  const [fokus, settFokus] = useState(false);
  return <View style={{ height: 60, justifyContent: 'center' }}>
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', gap: 7 }}>
      {Array.from({ length: 6 }, (_, i) => <View key={i} style={[s.tegn, fokus && i === Math.min(kode.length, 5) && { borderColor: colors.gold }]}>
        <T weight="mono" size={23} color={kode[i] ? colors.text : colors.textFaint}>{kode[i] || '·'}</T>
      </View>)}
    </View>
    <TextInput value={kode} editable={aktiv} onChangeText={v => skriv(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0,6))}
      accessibilityLabel="Koblingskode, seks tegn" style={[StyleSheet.absoluteFill, { color: 'transparent', backgroundColor: 'transparent' }]}
      onFocus={() => settFokus(true)} onBlur={() => settFokus(false)} caretHidden autoCapitalize="characters"
      autoCorrect={false} keyboardAppearance={colors.lys ? 'light' : 'dark'} textContentType="oneTimeCode" />
  </View>;
}

export function Feltgruppe({ tittel, hoyre, children }: { tittel: string; hoyre?: ReactNode; children: ReactNode }) {
  const s = useStil();
  return <View style={s.gruppe}>
    <View style={[s.rad, { justifyContent: 'space-between' }]}>
      <T weight="semibold" size={14}>{tittel}</T>{hoyre}
    </View>
    {children}
  </View>;
}

export function Neste({ title, onPress, loading, disabled, variant }: {
  title: string; onPress: () => void; loading?: boolean; disabled?: boolean;
  variant?: 'secondary' | 'ghost'; icon?: IconName;
}) {
  const s = useStil();
  const colors = useFarger();
  return <Pressable accessibilityRole="button" disabled={disabled || loading} onPress={onPress}
    style={[s.knapp, { backgroundColor: variant === 'ghost' ? 'transparent' : variant ? colors.surface3 : colors.gold, opacity: disabled ? 0.65 : 1 }]}>
    {loading ? <ActivityIndicator color={variant ? colors.text : colors.bg} /> :
      <T size={16} weight="semibold" style={{ textAlign: 'center' }} color={variant ? colors.text : colors.bg}>{title}</T>}
  </Pressable>;
}

export function Veivalg({ ikon, navn, tekst, velg }: { ikon: IconName; navn: string; tekst: string; velg: () => void }) {
  const s = useStil();
  const colors = useFarger();
  return <Pressable style={[s.rad, s.valg]} onPress={velg} accessibilityRole="button">
    <Icon name={ikon} color={colors.gold} size={24} />
    <View style={{ flex: 1, gap: 4 }}>
      <T weight="semibold" size={16}>{navn}</T>
      <T color={colors.textDim} size={13}>{tekst}</T>
    </View>
    <Icon name="chevronRight" size={18} />
  </Pressable>;
}

export function Kabel({ vert, oppsett, vent, neste }: { vert: string; oppsett: boolean; vent: () => void; neste: () => void }) {
  const colors = useFarger();
  const [info, vis] = useState<ReturnType<typeof kabelStatus>>();
  const [feil, settFeil] = useState('');
  const [venter, settVenter] = useState(false);
  useEffect(() => {
    void enhet.hent(vert, '/api/oppsett').then(data => vis(kabelStatus(data))).catch(() => vis('ukjent'));
  }, [vert]);
  const fortsett = async () => {
    settVenter(true);
    try {
      if (!oppsett) {
        await enhet.status(vert);
        neste();
        return;
      }
      // Oppsett-nettet forsvinner når enheten bytter til kabel. Vent på gjenfinning.
      if (info === 'venter') await enhet.send(vert, '/api/oppsett', { kabel: true }, 12000).catch(() => undefined);
      vent();
    } catch { settFeil('Sjekk kabelen og kontroller at telefonen er på samme nett.'); }
    finally { settVenter(false); }
  };
  return <>
    <Feltgruppe tittel="Bruk Ethernet">
    <T color={colors.textDim}>Sett en nettverkskabel mellom enheten og ruteren. Vent til porten lyser. Koble telefonen til det samme hjemmenettet.</T>
    {info === 'utenPort' ? <T>Enheten finner ingen Ethernet-port. Gå tilbake og velg Wi-Fi.</T> : <>
      <T size={14}>{info === 'koblet' ? 'Enheten bekrefter Ethernet.' : 'Appen sjekker at enheten svarer på nettet. Lagrede Wi-Fi-nett beholdes.'}</T>
      {feil ? <T color={colors.danger}>{feil}</T> : null}

    </>}
    </Feltgruppe>
    {info !== 'utenPort' && <Bunn><Neste title="Jeg har koblet til kabelen" loading={venter || !info} onPress={fortsett} /></Bunn>}
  </>;
}

export function Skyvalg({ vert, id, ny, videre }: { ny: boolean; vert: string; id: string; videre: () => void }) {
  const s = useStil();
  const colors = useFarger();
  const [info, vis] = useState<ReturnType<typeof skyStatus>>();
  const [demo, settDemo] = useState(false);
  const [kode, skriv] = useState('');
  const [feil, settFeil] = useState('');
  const [kobler, settKobler] = useState(false);
  const les = async () => {
    const data = await enhet.hent(vert, '/api/sky');
    settDemo((data as {demo?: boolean} | null)?.demo === true);
    const status = skyStatus(data);
    vis(status);
    return status;
  };
  const [hjem, settHjem] = useState<Hjem[]>([]);
  const [automatisk, start] = useState(true);
  const [valgt, velg] = useState<string>();
  const konto = useRef({ token: api.token, server: api.serverUrl }).current;
  useEffect(() => {
    let lever = true;
    const aktiv = () => lever && ny && api.loggedIn && api.user?.skjold_session === true &&
      konto.token === api.token && konto.server === api.serverUrl;
    async function finn() {
      if (automatisk && aktiv()) {
        settKobler(true);
        try {
          const resultat = await kobleNy(id, {
            aktiv, status: () => enhet.status(vert), hent: sti => enhet.hent(vert, sti),
            cloud: sted => api.enhetsoppsett(sted),
            send: data => enhet.send(vert, '/api/sky', data, 22000),
          }, valgt);
          if (!lever) return;
          if (resultat.hjem && aktiv()) settHjem(resultat.hjem);
          else if (skyStatus(resultat.svar)?.koblet) { vis(skyStatus(resultat.svar)); return; }
        } catch {
          if (lever) settFeil('Automatisk tilkobling er ikke tilgjengelig. Bruk kode eller fortsett lokalt.');
        } finally { if (lever) settKobler(false); }
      }
      if (lever) await les().catch(() => vis(null));
    }
    void finn();
    return () => { lever = false; };
  }, [vert, id, ny, automatisk, valgt, konto]);
  const koble = async () => {
    if (!gyldigKode(kode) || kobler) return;
    settKobler(true);
    settFeil('');
    try {
      if (!id || (await enhet.status(vert)).id !== id) {
        settFeil('Kunne ikke bekrefte enheten. Finn den på nytt.');
        return;
      }
      const na = await les();
      if (!na || na.koblet) return;
      const svar = skyStatus(await enhet.send(vert, '/api/sky', { kode }, 22000));
      if (!svar?.koblet) throw Error();
      vis(svar);
    } catch {
      const status = await les().catch(() => null);
      if (!status?.koblet) settFeil('Enheten bekreftet ikke tilkoblingen. Sjekk nettet og prøv med en ny kode.');
    } finally { skriv(''); settKobler(false); }
  };
  const kanKoble = info && !info.koblet && !!id;
  return <>
    <View style={{ padding: 20, gap: 16 }}>
      {kobler && !kode ? <><ActivityIndicator color={colors.gold} /><T style={s.sentrert}>Sjekker Skjold-kontoen …</T></> :
        info === undefined ? <ActivityIndicator color={colors.gold} /> :
        info?.koblet ? <>
          <T weight="semibold" style={s.sentrert}>Koblet til {info.sted || 'Skjold-hjem'}</T>
          <T color={colors.textDim} style={s.sentrert}>{info.tilkoblet ? 'Enheten har kontakt med skyen.' : 'Enheten er lagt til. Venter på kontakt med skyen.'}</T>
        </> : !kanKoble ? <T color={colors.textDim} style={s.sentrert}>Kan ikke bekrefte skystøtte på enheten. Fortsett lokalt og sjekk programvaren senere.</T> : hjem.length ? <>
          <T weight="semibold" style={s.sentrert}>Velg hjem for enheten</T>
          {hjem.map(h => <Neste key={h.id} title={h.navn} variant="secondary" onPress={() => { settHjem([]); velg(h.id); }} />)}
          <Neste title="Bruk kode" variant="ghost" onPress={() => { settHjem([]); start(false); }} />
        </> : <>
          <T style={s.sentrert} size={15} weight="semibold">Skriv inn koblingskoden</T>
          <Kodefelt kode={kode} skriv={skriv} aktiv={!kobler} />
          {demo ? <T style={s.sentrert} size={14} color={colors.textDim}>Prøvekode i simulatoren  ·  DEMO01</T> : <>
            <T color={colors.textDim} style={s.sentrert} size={14}>Åpne Skjold-hjem og hent en koblingskode. Koden varer i ti minutter.</T>
            <Pressable accessibilityRole="link" disabled={kobler} style={s.lenke}
              onPress={() => void hentCloud().then(url => Linking.openURL(url + '/konto?side=koble-enhet')).catch(() => settFeil('Kunne ikke åpne Skjold-hjem.'))}>
              <T color={colors.gold} weight="semibold">Åpne Skjold-hjem</T><Icon name="chevronRight" size={16} color={colors.gold} />
            </Pressable>
          </>}
        </>}
      {feil && !info?.koblet ? <T accessibilityRole="alert" color={colors.danger}>{feil}</T> : null}
    </View>
    <Bunn>
      {kanKoble && !hjem.length && (!kobler || !!kode) && <Neste title="Koble til" disabled={!gyldigKode(kode)} loading={kobler} onPress={koble} />}
      <Neste title={info?.koblet ? 'Fortsett' : 'Fortsett lokalt'} variant={kanKoble ? 'ghost' : undefined} disabled={kobler} onPress={videre} />
    </Bunn>
  </>;
}

const useStil = lagStil(colors => StyleSheet.create({
  side: { flex: 1, width: '100%', maxWidth: 540, alignSelf: 'center', paddingHorizontal: 8 },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 10, paddingVertical: 6 },
  pil: { borderRadius: 22, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  prikker: { flexDirection: 'row', gap: 5 },
  bunn: { marginTop: 'auto', paddingTop: 22, paddingHorizontal: 18, gap: 5, paddingBottom: 8 },
  tegn: { flex: 1, height: 58, alignItems: 'center', justifyContent: 'center', borderRadius: 15, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.line },
  sentrert: { textAlign: 'center', lineHeight: 21 },
  lenke: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  gruppe: { marginHorizontal: 18, marginVertical: 14, gap: 12 },
  rad: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  valg: { backgroundColor: colors.surface2, borderRadius: 18, padding: 16 },
  knapp: { minHeight: 56, borderRadius: 28, padding: 12, alignItems: 'center', justifyContent: 'center' },
}));
