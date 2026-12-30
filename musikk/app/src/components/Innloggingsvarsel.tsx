import { lagStil, useFarger } from '../tema';
import { pushStatus } from '../pushStatus';
import Constants from 'expo-constants';
import { varseltillatelse } from '../monthlyRecap';
import { gyldig, tidIgjen, varselId, fraVarsel } from '../godkjenn';
import { useEffect, useRef, useState } from 'react';
import { hentCloud } from '../Installasjon';
import { Alert, Linking, AppState, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import { api, ApiError, type Foresporsel } from '../api';
import { success, tap, warning, warn } from '../haptics';
import { fonts } from '../theme';
import { Glass } from './Glass';
import { Icon } from './Icon';

type Utfall = 'godkjent' | 'avvist' | 'feil' | 'utlopt';
const svartekst: Record<Utfall, string> = {
  godkjent: 'Du kan fortsette på den andre enheten.',
  avvist: 'Enheten fikk ikke tilgang. Hvis du ikke kjenner igjen forsøket, bør du bytte passord i Skjold Cloud.',
  feil: 'Tallet stemte ikke. Start innloggingen på nytt på den andre enheten.',
  utlopt: 'Forespørselen er ikke lenger aktiv. Start innloggingen på nytt om nødvendig.',
};
const ikon = require('../../assets/icon.png');
// Kun et varsel om å åpne appen. Ingen koder, kontonavn eller godkjenningshandling på låst skjerm.
async function varsle(rid: string) {
  if (!(await Notifications.getPermissionsAsync()).granted || AppState.currentState === 'active') return;
  await Notifications.scheduleNotificationAsync({
    identifier: 'skjold-' + rid,
    content: { title: 'Godkjenn innlogging', body: 'Åpne Skjold Musikk for å se detaljer.', data: { skjoldRid: rid } },
    trigger: null,
  });
}

function Symbol({ d }: { d: string }) {
  return <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#ccc" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round"><Path d={d} /></Svg>;
}

function Illustrasjon({ utfall }: { utfall?: Utfall }) {
  const s = useStil();
  return <View style={s.hero} accessible={false} pointerEvents="none">
    {[94, 142, 190, 238].map((n, i) => <View key={n} style={[s.ring, { width: n, height: n, borderRadius: n / 2, opacity: 0.19 - i * 0.04 }]} />)}
    {utfall ? <View style={[s.stempel, { backgroundColor: utfall === 'godkjent' ? '#254437' : '#4b302e' }]}>
      <Icon name={utfall === 'godkjent' ? 'check' : 'close'} color={utfall === 'godkjent' ? '#6be1b1' : '#ff9990'} size={39} />
    </View> : <View style={s.maskin}>
      <Image source={require('./fjord.jpg')} style={s.fjord} />
      <View style={s.fot} />
      <View style={s.las}><Icon name="lock" size={23} color="#241908" /></View>
    </View>}
  </View>;
}

export function Innloggingsvarsel() {
  const s = useStil();
  const colors = useFarger();
  const inn = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [foresp, setForesp] = useState<Foresporsel>();
  const [apen, setApen] = useState(false);
  const [aktiv, setAktiv] = useState(AppState.currentState === 'active');
  const [utfall, setUtfall] = useState<Utfall>();
  const [opptatt, setOpptatt] = useState(false);
  const [husk, setHusk] = useState(false);
  const [feil, setFeil] = useState('');
  const [sek, setSek] = useState(0);
  const [kvittering, setKvittering] = useState(false);
  const lukket = useRef<string | undefined>(undefined);
  const sendt = useRef(false);
  const vist = useRef(new Set<string>());
  const [valgt, setValgt] = useState<string>();
  const [beskjed, setBeskjed] = useState('');
  const pushAktiv = useRef(false);

  useEffect(() => {
    if (Platform.OS === 'android' && !Constants.expoConfig?.extra?.musikkFcm) {
      pushStatus.vis('Denne versjonen mangler Firebase. Oppdater appen.');
      return () => pushStatus.koble();
    }
    let slutt = false, sist = 0, opptatt = false, forsøk = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let neste: Notifications.DevicePushToken | undefined;
    let sistSendt = '';
    async function registrer(ny?: Notifications.DevicePushToken) {
      if (slutt || ((!ny || ny.data === sistSendt) && Date.now() - sist < 3600000)) return;
      if (opptatt) { if (ny) neste = ny; return; }
      opptatt = true;
      clearTimeout(timer);
      let feil = 'Kunne ikke sjekke varslingstillatelsen.';
      try {
        pushStatus.vis('Sjekker varslingstillatelsen …');
        if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('godkjenn', {
          name: 'Godkjenn innlogging', importance: Notifications.AndroidImportance.HIGH,
        });
        const p = await varseltillatelse();
        if (slutt) return;
        if (!p.granted && p.ios?.status !== Notifications.IosAuthorizationStatus.PROVISIONAL) {
          pushStatus.vis('Tillat varsler i systeminnstillingene.');
          return;
        }
        pushStatus.vis('Henter varslingsadresse …');
        feil = 'Kunne ikke hente varslingsadresse fra Firebase. Sjekk Google Play-tjenester.';
        const t = ny ?? await Notifications.getDevicePushTokenAsync();
        if (slutt) return;
        if (typeof t.data !== 'string' || (t.type !== 'ios' && t.type !== 'android')) throw new Error();
        pushStatus.vis('Registrerer hos Skjold Cloud …');
        feil = 'Fikk ikke kontakt med Musikk-serveren.';
        const r = await api.godkjenn({ push: { type: t.type, token: t.data } });
        if (slutt) return;
        pushAktiv.current = r.aktiv === true;
        if (!pushAktiv.current) {
          pushStatus.vis('Serveren bekreftet ikke push. Sjekk at Musikk-serveren er oppdatert.');
          return;
        }
        sistSendt = t.data;
        sist = Date.now();
        forsøk = 0;
        pushStatus.vis('Registrert hos Skjold Cloud');
      } catch (e) {
        if (slutt) return;
        if (e instanceof ApiError && [401, 403, 409].includes(e.status)) {
          pushStatus.vis('Logg inn med Skjold på nytt over HTTPS.');
          return;
        }
        pushStatus.vis(e instanceof ApiError ? 'Registrering avvist av serveren (' + e.status + ').' : feil);
        if (forsøk < 3) timer = setTimeout(() => void registrer(), [5000, 20000, 60000][forsøk++]);
      } finally {
        opptatt = false;
        if (neste) {
          const t = neste;
          neste = undefined;
          void registrer(t);
        }
      }
    }
    const start = () => void registrer();
    pushStatus.koble(() => { sist = 0; forsøk = 0; start(); });
    const token = Notifications.addPushTokenListener(t => void registrer(t));
    const app = AppState.addEventListener('change', state => { if (state === 'active') start(); });
    start();
    return () => { slutt = true; clearTimeout(timer); pushStatus.koble(); token.remove(); app.remove(); };
  }, []);

  useEffect(() => {
    let siste = '';
    function apne(r: Notifications.NotificationResponse | null) {
      if (!r || r.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
      const soknad = r.notification.request.content.data?.skjoldSoknad;
      if (typeof soknad === 'string' && /^[a-f0-9-]{36}$/.test(soknad)) {
        if (siste === soknad) return;
        siste = soknad;
        Notifications.clearLastNotificationResponse();
        void hentCloud().then(url => Linking.openURL(url + '/konto/?side=admin#brukere'))
          .catch(() => Alert.alert('Kontosøknader', 'Åpne Brukere og kontoer i Administrasjon i Skjold Cloud.'));
        return;
      }
      const rid = varselId(r.notification.request.content.data);
      if (!rid || siste === rid || sendt.current) return;
      siste = rid;
      Notifications.clearLastNotificationResponse();
      setApen(false); setUtfall(undefined); setForesp(undefined); setKvittering(false);
      setBeskjed('Henter innlogging …'); setValgt(rid);
    }
    const trykk = Notifications.addNotificationResponseReceivedListener(apne);
    apne(Notifications.getLastNotificationResponse());
    return () => trykk.remove();
  }, []);

  useEffect(() => {
    let slutt = false, iGang = false, stopp = false;
    const sjekk = async () => {
      if (slutt || stopp || iGang || sendt.current || utfall || (beskjed && !valgt)) return;
      iGang = true;
      try {
        const r = await api.godkjenn(valgt ? { oppdater: true } : {});
        if (slutt || sendt.current) return;
        if (r.trengerNyInnlogging) { stopp = true; if (valgt) setBeskjed('Logg inn med Skjold på nytt.'); return; }
        const liste = (r.ventende ?? []).filter(f => gyldig(f) && tidIgjen(f) > 0);
        if (foresp) {
          if (!liste.some(x => x.rid === foresp.rid)) setUtfall('utlopt');
          return;
        }
        const f = valgt ? fraVarsel(liste, valgt) : liste.find(x => !vist.current.has(x.rid));
        if (valgt) {
          setValgt(undefined);
          setBeskjed(f ? '' : 'Innloggingen er utløpt eller allerede besvart.');
          if (f) setApen(true);
        }
        if (!f) return;
        vist.current.add(f.rid);
        setForesp(f); setSek(tidIgjen(f)); setFeil(''); setHusk(false); setKvittering(false);
        if (AppState.currentState === 'active') warning();
        else if (!pushAktiv.current) void varsle(f.rid).catch(() => undefined);
      } catch (e) {
        if (e instanceof ApiError && [401, 403, 404].includes(e.status)) stopp = true;
        if (valgt) setBeskjed(stopp ? 'Logg inn med Skjold på nytt.' : 'Venter på kontakt med Musikk-serveren …');
      } finally { iGang = false; }
    };
    void sjekk();
    // Ved aktiv lydavspilling kan appen fortsatt kjøre i bakgrunnen. Hent på nytt ved gjenåpning.
    const timer = setInterval(sjekk, 6000);
    const status = AppState.addEventListener('change', tilstand => {
      setAktiv(tilstand === 'active');
      if (tilstand === 'active') { stopp = false; void sjekk(); }
    });
    return () => { slutt = true; clearInterval(timer); status.remove(); };
  }, [foresp, utfall, valgt, beskjed]);

  useEffect(() => {
    if (!foresp || utfall) return;
    const id = setInterval(() => {
      const n = tidIgjen(foresp);
      setSek(n);
      if (!n && !sendt.current) setUtfall('utlopt');
    }, 1000);
    return () => { clearInterval(id); void Notifications.dismissNotificationAsync('skjold-' + foresp.rid).catch(() => undefined); };
  }, [foresp, utfall]);
  useEffect(() => {
    if (!foresp || !aktiv || utfall || apen || lukket.current === foresp.rid) return;
    const id = setTimeout(() => setApen(true), 1700);
    return () => clearTimeout(id);
  }, [foresp, aktiv, utfall, apen]);
  useEffect(() => {
    if (!apen && utfall === 'utlopt') {
      setForesp(undefined); setUtfall(undefined);
    }
  }, [apen, utfall]);
  useEffect(() => {
    if (!kvittering) return;
    const id = setTimeout(() => setKvittering(false), 3500);
    return () => clearTimeout(id);
  }, [kvittering]);

  const lukk = () => {
    if (sendt.current) return;
    lukket.current = foresp?.rid;
    tap(); setApen(false);
    if (utfall) {
      setKvittering(utfall === 'godkjent');
      setForesp(undefined); setUtfall(undefined);
    }
  };
  const svar = async (verdi: number | 'ja' | 'avvis') => {
    if (sendt.current || !foresp || utfall || !aktiv || !tidIgjen(foresp)) return;
    sendt.current = true; setOpptatt(true); setFeil('');
    try {
      const r = await api.godkjenn({ rid: foresp.rid, svar: verdi, husk: husk && typeof verdi === 'number' });
      if (r.status === 'godkjent') { success(); setUtfall('godkjent'); }
      else if (r.status === 'avvist') { warn(); setUtfall(verdi === 'avvis' ? 'avvist' : 'feil'); }
      else setUtfall('utlopt');
    } catch (e) {
      if (e instanceof ApiError && [401, 403, 404, 409].includes(e.status)) setUtfall('utlopt');
      else setFeil('Kunne ikke bekrefte svaret. Sjekk forbindelsen og prøv igjen.');
    } finally { sendt.current = false; setOpptatt(false); }
  };

  if (aktiv && beskjed) return <View style={[s.banner, { top: inn.top + 6 }]}>
    <Pressable accessibilityRole="button" onPress={() => { setValgt(undefined); setBeskjed(''); }}
      style={[s.varsel, { backgroundColor: colors.lys ? colors.bgDeep : '#192226', borderRadius: 24 }]}>
      <Image source={ikon} style={s.appikon} /><Text style={s.tekst}>{beskjed}</Text><Icon name="close" />
    </Pressable>
  </View>;
  if (!aktiv || (!foresp && !kvittering)) return null;
  const tittel = utfall === 'godkjent' ? 'Innlogging godkjent' : utfall === 'utlopt' ? 'Tiden er ute'
    : utfall ? 'Innlogging avvist' : foresp?.trykk ? 'Er det deg?' : 'Hvilket tall ser du?';
  if (!apen || !foresp) return (
    <View pointerEvents="box-none" style={[s.banner, { top: inn.top + 6 }]}>
      <Glass interactive radius={26} tint={colors.lys ? '#FFFFFFEE' : '#11202599'}>
        <Pressable style={s.varsel} accessibilityRole="button" onPress={() => {
          tap(); if (kvittering) setKvittering(false); else setApen(true);
        }}>
          <Image source={ikon} style={s.appikon} />
          <View style={{ flex: 1 }}>
            <Text style={s.liten}>Skjold Musikk  ·  nå</Text>
            <Text style={s.fet}>{kvittering ? 'Innlogging godkjent' : utfall ? tittel : 'Godkjenn innlogging'}</Text>
            <Text style={s.tekst}>{kvittering ? 'Du kan fortsette på den andre enheten.' : utfall ? 'Trykk for detaljer.' : foresp?.navn + ' · Trykk for detaljer'}</Text>
          </View>
        </Pressable>
      </Glass>
    </View>
  );
  const stor = width >= 700;
  const plass = height - inn.top - inn.bottom - 24;
  const kompakt = plass < 710;
  const lav = plass < 620;
  return <Modal visible transparent animationType="fade" onRequestClose={lukk} statusBarTranslucent>
    <BlurView intensity={28} tint={colors.lys ? 'light' : 'dark'} style={[s.veil, { justifyContent: stor ? 'center' : 'flex-end', paddingBottom: Math.max(10, inn.bottom) }]}>
      <LinearGradient colors={colors.lys ? [colors.bgDeep, colors.surface] : ['#292b2e', '#161719']} style={[s.sheet, { maxHeight: plass }]}>
        <ScrollView bounces={false} contentContainerStyle={{ padding: kompakt ? 14 : 20 }}>
          <View style={s.rad}>
            <Image source={ikon} style={[s.appikon, { width: 35, height: 35 }]} />
            <View style={{ flex: 1 }}><Text style={s.fet}>Skjold Musikk</Text><Text style={s.liten}>Totrinnsbekreftelse</Text></View>
            <Glass interactive radius={22}><Pressable accessibilityRole="button" accessibilityLabel="Lukk" onPress={lukk} style={s.lukk}><Icon name="close" /></Pressable></Glass>
          </View>
          {!lav && <Illustrasjon utfall={utfall} />}
          <Text accessibilityRole="header" style={s.tittel}>{tittel}</Text>
          <Text style={s.info}>{utfall ? svartekst[utfall] : foresp.trykk
            ? 'Godkjenn bare hvis du selv prøver å logge inn på denne enheten.'
            : 'Velg tallet som vises på den andre enheten for å godkjenne innloggingen.'}</Text>
          <View style={[s.fakta, kompakt && { marginVertical: 9, padding: 10, gap: 5 }]}>
            <View style={s.rad}><Symbol d="M3 17V5h18v12H3M1 20h22" /><Text style={s.tekst}>{foresp.navn || 'Ukjent enhet'}</Text></View>
            <View style={s.rad}><Symbol d="M12 22S4 14 4 9a8 8 0 0 1 16 0q0 5-8 13M12 6a3 3 0 1 0 .01 0" /><Text style={s.tekst}>{foresp.sted || 'Ukjent sted'}</Text><Text style={s.liten}>Omtrentlig sted</Text></View>
            <View style={s.rad}><Symbol d="M12 2a10 10 0 1 0 .01 0M12 6v6l4 2" /><Text style={s.tekst}>{new Date(foresp.t * 1000).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' })}</Text><Text style={s.liten}>Lokal tid</Text></View>
            <Text style={s.liten} numberOfLines={2}>Skjold-konto · {api.user?.username}</Text>
          </View>
          {utfall ? <Pressable accessibilityRole="button" onPress={lukk} style={s.hoved}><Text style={s.svart}>Tilbake til musikken</Text></Pressable> :
            <>
              {foresp.trykk ? <Pressable disabled={opptatt} accessibilityRole="button" onPress={() => svar('ja')} style={s.hoved}><Text style={s.svart}>Ja, godkjenn innlogging</Text></Pressable> :
                <>
                  <View style={[s.rad, { justifyContent: 'space-evenly' }]}>
                    {foresp.valg.map(n => <Pressable key={n} accessibilityRole="button" accessibilityLabel={'Velg ' + n} disabled={opptatt}
                      style={({ pressed }) => [s.tall, pressed && { backgroundColor: '#ffcb6044' }]} onPress={() => svar(n)}>
                      <Text style={s.siffer}>{n}</Text></Pressable>)}
                  </View>
                  <View style={[s.rad, { marginTop: kompakt ? 7 : 14 }]}>
                    <Text style={s.tekst}>Tillat ett trykk i denne nettleseren i 24 timer</Text>
                    <Switch accessibilityLabel="Tillat ett trykk i 24 timer" value={husk} disabled={opptatt} onValueChange={setHusk} />
                  </View>
                </>}
              <Pressable disabled={opptatt} accessibilityRole="button" style={[s.nei, kompakt && { minHeight: 44, marginTop: 7 }]} onPress={() => svar('avvis')}><Text style={[s.fet, { color: colors.lys ? colors.danger : '#ff948b' }]}>Nei, det er ikke meg</Text></Pressable>
              <Text style={[s.liten, { textAlign: 'center', marginTop: 12 }]}>{feil || (opptatt ? 'Sjekker …' : 'Utløper om ' + Math.floor(sek / 60) + ':' + String(sek % 60).padStart(2, '0'))}</Text>
            </>}
        </ScrollView>
      </LinearGradient>
    </BlurView>
  </Modal>;
}

const useStil = lagStil(colors => StyleSheet.create({
  veil: { flex: 1, alignItems: 'center', backgroundColor: '#02050788', paddingHorizontal: 10 },
  sheet: { width: '100%', maxWidth: 420, borderRadius: 36, overflow: 'hidden', borderWidth: 1, borderColor: '#ffffff22' },
  banner: { position: 'absolute', alignSelf: 'center', width: '95%', maxWidth: 420, zIndex: 1000, elevation: 20 },
  varsel: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 12, backgroundColor: colors.lys ? colors.surface : '#121c2266' },
  appikon: { width: 44, height: 44, borderRadius: 11 },
  rad: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  liten: { fontFamily: fonts.regular, fontSize: 12, color: colors.lys ? colors.textDim : '#c4c6ca' },
  tekst: { flexShrink: 1, flexGrow: 1, fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: colors.lys ? colors.text : '#eee' },
  fet: { color: colors.lys ? colors.text : '#fff', fontFamily: fonts.semibold, fontSize: 15 },
  lukk: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  hero: { alignItems: 'center', justifyContent: 'center', height: 132, overflow: 'hidden' },
  ring: { position: 'absolute', borderColor: colors.lys ? colors.gold : '#ffcb60', borderWidth: 1 },
  stempel: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center' },
  maskin: { width: 118, height: 75, backgroundColor: '#101112', borderRadius: 8, padding: 4, borderWidth: 1.4, borderColor: '#c0c2c2' },
  fjord: { width: '100%', height: '100%', borderRadius: 4 },
  fot: { position: 'absolute', bottom: -3, left: -13, right: -13, height: 5, borderRadius: 4, backgroundColor: '#cacbc9' },
  las: { position: 'absolute', bottom: -13, right: -17, width: 44, height: 44, borderRadius: 22, borderWidth: 3, borderColor: '#212224', backgroundColor: colors.lys ? colors.gold : '#ffcb60', alignItems: 'center', justifyContent: 'center' },
  tittel: { fontFamily: fonts.bold, fontSize: 25, letterSpacing: -1, color: colors.lys ? colors.text : '#fff', textAlign: 'center' },
  info: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.lys ? colors.textDim : '#c7c7cb', textAlign: 'center', marginTop: 7 },
  fakta: { borderRadius: 20, backgroundColor: colors.lys ? colors.surface2 : '#ffffff0d', borderColor: colors.lys ? colors.line : '#ffffff12', borderWidth: 1, padding: 14, marginVertical: 16, gap: 10 },
  hoved: { minHeight: 54, borderRadius: 30, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.lys ? colors.text : '#fff' },
  svart: { fontFamily: fonts.bold, color: colors.lys ? colors.bgDeep : '#221909', fontSize: 15 },
  nei: { minHeight: 52, borderRadius: 28, marginTop: 12, backgroundColor: '#ff746714', justifyContent: 'center', alignItems: 'center' },
  tall: { width: '26%', maxWidth: 72, aspectRatio: 1, borderRadius: 40, backgroundColor: '#ffc75a0d', borderWidth: 1, borderColor: '#ffcc6155', justifyContent: 'center', alignItems: 'center' },
  siffer: { fontFamily: fonts.semibold, fontSize: 24, color: colors.lys ? colors.gold : '#ffcb60' },
}));
