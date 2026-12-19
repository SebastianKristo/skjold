import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Animated, Linking, Modal, Platform, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Glass } from '../components/Glass';
import { Pressable } from '../components/Trykk';
import { Icon, type IconName } from '../components/Icon';
import { T } from '../components/ui';
import { colors } from '../theme';
import { DUR, KURVE, useReduceMotion } from '../motion';
import { SKJOLD_CLOUD } from '../finnTjeneste';
import { api } from '../api';
import { kobleNy, type Hjem } from './skyOppsett';
import { enhet } from './enheter';
import { gyldigKode, kabelStatus, OPPSETT_STEG, skyStatus, stegNummer, type OppsettSteg } from './logikk';
import { Motiv } from './Motiv';

export function Veiviser({ steg, overskrift, tilbake, lukk, children }: {
  steg: OppsettSteg; overskrift?: string; tilbake: () => void; lukk: () => void; children: ReactNode;
}) {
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
  const innhold = <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
    <View style={s.side}>
      <View style={s.nav}>
        <Glass interactive radius={22}>
          <Pressable style={s.pil} accessibilityRole="button" accessibilityLabel="Tilbake" onPress={tilbake}>
            <Icon name={overskrift === 'Legg til enhet' ? 'chevronDown' : 'back'} size={23} />
          </Pressable>
        </Glass>
        {overskrift ? <T weight="bold" size={19} style={{ flex: 1, marginRight: 44, textAlign: 'center' }}>{overskrift}</T> : <>
          <View accessibilityRole="progressbar" accessibilityLabel="Oppsett" accessibilityValue={{ min: 1, now: nr, max: OPPSETT_STEG.length }} style={s.prikker}>
            {OPPSETT_STEG.map((id, i) => <View key={id} style={{ height: 5, width: id === steg ? 21 : 5, borderRadius: 3, backgroundColor: i < nr ? colors.gold : colors.line }} />)}
          </View>
          <Pressable style={[s.pil, { backgroundColor: colors.surface2 }]} accessibilityRole="button" accessibilityLabel="Lukk oppsett" onPress={lukk}>
            <Icon name="close" size={19} />
          </Pressable>
        </>}
      </View>
      <ScrollView key={overskrift ?? steg} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag" contentContainerStyle={{ flexGrow: 1, paddingBottom: 8 }}>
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
  return <View style={s.bunn}>{children}</View>;
}

function Kodefelt({ kode, skriv, aktiv }: { kode: string; skriv: (s: string) => void; aktiv: boolean }) {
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
      autoCorrect={false} keyboardAppearance="dark" textContentType="oneTimeCode" />
  </View>;
}

export function Feltgruppe({ tittel, hoyre, children }: { tittel: string; hoyre?: ReactNode; children: ReactNode }) {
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
  return <Pressable accessibilityRole="button" disabled={disabled || loading} onPress={onPress}
    style={[s.knapp, { backgroundColor: variant === 'ghost' ? 'transparent' : variant ? colors.surface3 : colors.text, opacity: disabled ? 0.65 : 1 }]}>
    {loading ? <ActivityIndicator color={variant ? colors.text : colors.bg} /> :
      <T size={16} weight="semibold" style={{ textAlign: 'center' }} color={variant ? colors.text : colors.bg}>{title}</T>}
  </Pressable>;
}

export function Veivalg({ ikon, navn, tekst, velg }: { ikon: IconName; navn: string; tekst: string; velg: () => void }) {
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
              onPress={() => void Linking.openURL(SKJOLD_CLOUD + '/konto?side=koble-enhet').catch(() => settFeil('Kunne ikke åpne Skjold-hjem.'))}>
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

const s = StyleSheet.create({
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
});
