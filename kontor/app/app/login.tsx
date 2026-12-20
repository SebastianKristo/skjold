import { DemoMeny } from '../src/DemoMeny';
import { FjordBakgrunn, FjordValg, FjordPanel, fjordBrett } from '../src/components/Fjord';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../src/components/Trykk';
import { router, useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, normalizeUrl } from '../src/api';
import { finnMedSkjold, loginWithSkjold } from '../src/skjoldLogin';
import { ingenMelding } from '../src/finnTjeneste';
import { Feil, Felt, Ikon, Knapp, KontorMerke, Laster, T } from '../src/ui';
import { colors } from '../src/theme';
import { SkjoldEller, SkjoldLoginKnapp } from '../src/components/SkjoldLoginKnapp';
import { VARIANT } from '../src/variant';

type Steg = 'finner' | 'sjekker' | 'server' | 'logg-inn';

/**
 * Innloggingen, som i Skjold Drive-appen: adressen til Skjold Drive, så «Logg inn med Skjold» eller brukernavn og
 * passord. Appen bruker Drive-kontoen; Kontor (motoren) må være satt opp i Drive.
 * «Logg inn med Skjold» uten lagret adresse: Skjold Cloud finner Drive-serveren på kontoen (src/finnTjeneste.ts).
 */
export default function Login() {
  const inn = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const { delt: bred, polstring, felt, gap } = fjordBrett(width, height, fontScale);
  const params = useLocalSearchParams<{ skjold?: string; metode?: string; server?: string }>();
  const vilSkjold = params.skjold === '1';
  const prøvd = useRef(false);
  // `server`: fra en lenke fra Skjold Drive (app/fil.tsx), så du logger inn på serveren filen ligger på.
  const [url, setUrl] = useState(String(params.server ?? '') || api.serverUrl);
  const [steg, setSteg] = useState<Steg>(url ? 'sjekker' : vilSkjold && Platform.OS !== 'web' ? 'finner' : 'server');
  const [skjold, setSkjold] = useState(false);
  const [versjon, setVersjon] = useState('');
  const [bruker, setBruker] = useState('');
  const [passord, setPassord] = useState('');
  const [feil, setFeil] = useState('');
  const [opptatt, setOpptatt] = useState(false);

  const kjør = async (fn: () => Promise<unknown>) => {
    setFeil('');
    setOpptatt(true);
    try { await fn(); } catch (e) { setFeil((e as Error).message); } finally { setOpptatt(false); }
  };

  const sjekk = async (u: string) => {
    setFeil('');
    setOpptatt(true);
    try {
      const base = normalizeUrl(u);
      const info = await api.client.systemInfo(base);
      if (info.name && !/drive/i.test(info.name)) throw new Error(`Dette er ${info.name}. ${VARIANT.navn} logger inn via Skjold Drive. Skriv adressen til Drive.`);
      setVersjon(info.version);
      setSkjold(info.skjold.login);
      setUrl(base);
      setSteg('logg-inn');
      if (vilSkjold && info.skjold.login && !prøvd.current && Platform.OS !== 'web') {
        prøvd.current = true;
        void kjør(() => loginWithSkjold(base, params.metode === 'passkey', params.metode));
      }
    } catch (e) {
      setFeil((e as Error).message);
      setSteg('server');
    } finally {
      setOpptatt(false);
    }
  };

  // «Logg inn med Skjold» uten adresse: spør Skjold Cloud hvilken Drive kontoen har, og fortsett rett i innloggingen.
  const finn = async () => {
    setFeil('');
    try {
      const svar = await finnMedSkjold('drive', params.metode);
      if (svar.type === 'innlogget') return;
      if (svar.type === 'server') {
        setUrl(svar.server);
        setSteg('sjekker');
        await sjekk(svar.server);
        return;
      }
      if (svar.type === 'avbrutt') {
        if (router.canGoBack()) { router.back(); return; }
      } else {
        setFeil(svar.type === 'ingen' ? ingenMelding('Skjold Drive') : svar.melding);
      }
    } catch (e) {
      setFeil((e as Error).message);
    }
    setSteg('server');
  };

  useEffect(() => {
    if (steg === 'sjekker') void sjekk(url);
    else if (steg === 'finner') void finn();
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, []);

  let skjema: React.ReactNode;
  if (steg === 'finner') {
    skjema = <View style={{ height: 160 }}><Laster tekst="Finner Skjold Drive hos Skjold …" /></View>;
  } else if (steg === 'sjekker') {
    skjema = <View style={{ height: 160 }}><Laster tekst="Kobler til Skjold Drive …" /></View>;
  } else if (steg === 'server') {
    skjema = (
      <View style={{ gap: 14 }}>
        <Felt etikett="Adressen til Skjold Drive" ikon="server" value={url} onChangeText={setUrl} placeholder="drive.eksempel.no eller 192.168.1.20:8484"
          autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="next" onSubmitEditing={() => void sjekk(url)} autoFocus={!url} />
        <Feil tekst={feil} />
        <Knapp variant="kapsel" tittel="Fortsett" onPress={() => void sjekk(url)} laster={opptatt} disabled={!url.trim()} />
      </View>
    );
  } else {
    skjema = (
      <View style={{ gap: 14 }}>
        <Pressable onPress={() => setSteg('server')} accessibilityRole="button" accessibilityLabel="Bytt server"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, maxWidth: '100%' }}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.ok }} />
          <T size={12.5} mono numberOfLines={1} style={{ flexShrink: 1 }}>{url.replace(/^https?:\/\//, '')}</T>
          {versjon ? <T size={11} mono color={colors.faint}>v{versjon}</T> : null}
          <T size={12} weight="semibold" color={colors.accent}>Bytt</T>
        </Pressable>
        {skjold ? (
          <>
            <>
            <SkjoldLoginKnapp laster={opptatt && vilSkjold} deaktivert={opptatt} onPress={() => void kjør(() => loginWithSkjold(url))} />
            <FjordValg velg={m => void kjør(() => loginWithSkjold(url, m === 'passkey', m))} opptatt={opptatt} />
            </>
            <SkjoldEller gap={14} strek={colors.line} farge={colors.faint} />
          </>
        ) : null}
        <Felt etikett="Brukernavn eller e-post" ikon="person" value={bruker} onChangeText={setBruker} placeholder="ola eller deg@eksempel.no"
          autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="username" />
        <Felt etikett="Passord" ikon="lås" value={passord} onChangeText={setPassord} placeholder="Passord" secureTextEntry textContentType="password"
          returnKeyType="go" onSubmitEditing={() => void kjør(() => api.login(url, bruker, passord))} />
        <Feil tekst={feil} />
        <Knapp variant={skjold ? 'flate' : 'kapsel'} tittel="Logg inn" laster={opptatt && !vilSkjold} disabled={!bruker.trim() || !passord}
          onPress={() => void kjør(() => api.login(url, bruker, passord))} />
        <T size={12.5} color={colors.faint}>Glemt passordet? Spør den som har satt opp Skjold Drive.</T>
      </View>
    );
  }

  const tittel = steg === 'server' ? 'Finn Skjold Drive' : steg === 'sjekker' || steg === 'finner' ? 'Kobler til' : 'Logg inn';
  const ingress = steg === 'server'
    ? `${VARIANT.navn} lagrer alt i Skjold Drive. Skriv adressen til Drive, hjemme eller ute.`
    : steg === 'logg-inn' ? 'Med Skjold-kontoen eller brukernavn og passord i Drive.' : '';
  const tilbake = () => {
    if (steg === 'logg-inn') { setSteg('server'); setFeil(''); return; }
    if (router.canGoBack()) router.back(); else router.replace('/velkommen');
  };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      {polstring ? <FjordBakgrunn /> : <LinearGradient colors={['rgba(240,196,106,0.30)', 'rgba(224,112,90,0.10)', colors.bg]} start={{ x: 0.8, y: 0 }} end={{ x: 0.2, y: 1 }} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: height * 0.6 }} />}
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingTop: inn.top + 12, paddingBottom: inn.bottom + 24 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Pressable onPress={tilbake} accessibilityRole="button" accessibilityLabel="Tilbake"
            style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' }}>
            <Ikon navn="tilbake" size={20} />
          </Pressable>
          <KontorMerke size={40} />
        </View>
        <View style={bred ? { flexGrow: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap, paddingVertical: 20 } : { flexGrow: 1, justifyContent: 'flex-end', paddingTop: 40 }}>
        <View style={{ alignSelf: 'center', width: bred ? felt : Math.min(width - 48, 480) }}>
          <T weight="extrabold" size={38} style={{ letterSpacing: -1.4, lineHeight: 44 }}>{tittel}</T>
          {ingress ? <T size={15} color={colors.dim} style={{ marginTop: 8, lineHeight: 22 }}>{ingress}</T> : null}
        </View>
        <View style={{ alignSelf: 'center', width: bred ? felt : Math.min(width - 48, 480), marginTop: bred ? 0 : 24 }}>
          <FjordPanel polstring={polstring}>{skjema}<DemoMeny /></FjordPanel>
        </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
