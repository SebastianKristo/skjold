import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../src/components/Trykk';
import { router, useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, normalizeUrl } from '../src/api';
import { DriveMark, SkjoldMark } from '../src/components/Brand';
import { Icon } from '../src/components/Icon';
import { Button, Field, Kicker, Loading, T } from '../src/components/ui';
import { loginWithSkjold } from '../src/skjoldLogin';
import { colors, radius, themed } from '../src/theme';

type Step = 'checking' | 'server' | 'login' | 'setup';

/**
 * Innlogging: serveradresse, så brukernavn og passord eller «Logg inn med Skjold».
 * Er serveren ny (needsAdmin), lages administratoren her.
 */
export default function Login() {
  const s = S();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const wide = width >= 900;
  const params = useLocalSearchParams<{ skjold?: string }>();
  const wantSkjold = params.skjold === '1';
  const autoTried = useRef(false);
  const [url, setUrl] = useState(api.serverUrl || api.defaultUrl());
  const [step, setStep] = useState<Step>(url ? 'checking' : 'server');
  const [version, setVersion] = useState<string | undefined>();
  const [skjold, setSkjold] = useState(false);
  const [login, setLogin] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const check = async (u: string) => {
    setError('');
    setBusy(true);
    try {
      const base = normalizeUrl(u);
      const info = await api.client.systemInfo(base);
      if (info.name && !/drive/i.test(info.name)) throw new Error(`Dette er ${info.name}, ikke Skjold Drive. Sjekk adressen.`);
      setVersion(info.version);
      setSkjold(info.skjold.login);
      const st = await api.client.setupStatus(base).catch(() => ({ needsAdmin: false }));
      setUrl(base);
      setStep(st.needsAdmin ? 'setup' : 'login');
      // Fra «Logg inn med Skjold» på velkomstskjermen: gå rett videre til Skjold når serveren har det.
      if (wantSkjold && info.skjold.login && !st.needsAdmin && !autoTried.current) {
        autoTried.current = true;
        if (Platform.OS !== 'web') void run(() => loginWithSkjold(base));
      }
    } catch (e) {
      setError((e as Error).message);
      setStep('server');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => { if (step === 'checking') void check(url); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const run = async (fn: () => Promise<unknown>) => {
    setError('');
    setBusy(true);
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const setup = () => {
    if (password.length < 8) { setError('Passordet må ha minst 8 tegn.'); return; }
    if (password !== password2) { setError('Passordene er ikke like.'); return; }
    void run(() => api.setup(url, { username: login.trim(), email: email.trim(), password }));
  };

  const serverChip = (
    <Pressable onPress={() => setStep('server')} style={s.chip} accessibilityRole="button" accessibilityLabel="Bytt server">
      <View style={s.okDot} />
      <T size={12.5} mono numberOfLines={1} style={{ flexShrink: 1 }}>{url.replace(/^https?:\/\//, '')}</T>
      {version ? <T size={11} mono color={colors.faint}>v{version}</T> : null}
      <T size={12} weight="semibold" color={colors.accentText}>Bytt</T>
    </Pressable>
  );

  let form: React.ReactNode;
  if (step === 'checking') {
    form = <View style={{ height: 200 }}><Loading label="Kobler til serveren …" /></View>;
  } else if (step === 'server') {
    form = (
      <View style={{ gap: 14 }}>
        <Field label="Serveradresse" icon="server" value={url} onChangeText={setUrl} placeholder="drive.eksempel.no eller 192.168.1.20:8484" autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="next" onSubmitEditing={() => void check(url)} autoFocus={!url} />
        {error ? <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}><Icon name="info" size={16} color={colors.danger} /><T size={13} color={colors.danger} style={{ flex: 1 }}>{error}</T></View> : null}
        <Button title="Fortsett" variant="pill" onPress={() => void check(url)} loading={busy} disabled={!url.trim()} />
      </View>
    );
  } else if (step === 'setup') {
    form = (
      <View style={{ gap: 14 }}>
        {serverChip}
        <Field label="Brukernavn" icon="person" value={login} onChangeText={setLogin} placeholder="ola" autoCapitalize="none" autoCorrect={false} textContentType="username" />
        <Field label="E-post" icon="mail" value={email} onChangeText={setEmail} placeholder="deg@eksempel.no" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="emailAddress" />
        <Field label="Passord" icon="lock" value={password} onChangeText={setPassword} placeholder="Minst 8 tegn" secureTextEntry textContentType="newPassword" />
        <Field label="Gjenta passordet" icon="lock" value={password2} onChangeText={setPassword2} placeholder="Samme en gang til" secureTextEntry onSubmitEditing={setup} textContentType="newPassword" />
        {error ? <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}><Icon name="info" size={16} color={colors.danger} /><T size={13} color={colors.danger} style={{ flex: 1 }}>{error}</T></View> : null}
        <Button title="Lag administrator og logg inn" variant="pill" onPress={setup} loading={busy} disabled={!login.trim() || !password} />
      </View>
    );
  } else {
    form = (
      <View style={{ gap: 14 }}>
        {serverChip}
        {skjold ? (
          <>
            <Pressable onPress={() => void run(() => loginWithSkjold(url))} disabled={busy} style={(st) => [s.skjold, (st as { hovered?: boolean }).hovered && { opacity: 0.92 }, st.pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel="Logg inn med Skjold">
              <SkjoldMark size={15} color="#0b0b0c" accent="#0b0b0c" />
              <T weight="semibold" size={15} color="#0b0b0c">Logg inn med Skjold</T>
            </Pressable>
            <View style={s.or}><View style={s.orLine} /><T size={12} color={colors.faint}>eller med brukernavn og passord</T><View style={s.orLine} /></View>
          </>
        ) : null}
        <Field label="Brukernavn eller e-post" icon="person" value={login} onChangeText={setLogin} placeholder="ola eller deg@eksempel.no" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="username" returnKeyType="next" />
        <Field label="Passord" icon="lock" value={password} onChangeText={setPassword} placeholder="Passord" secureTextEntry textContentType="password" returnKeyType="go" onSubmitEditing={() => void run(() => api.login(url, login, password))} />
        {error ? <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}><Icon name="info" size={16} color={colors.danger} /><T size={13} color={colors.danger} style={{ flex: 1 }}>{error}</T></View> : null}
        <Button title="Logg inn" variant={skjold ? 'secondary' : 'pill'} onPress={() => void run(() => api.login(url, login, password))} loading={busy} disabled={!login.trim() || !password} />
      </View>
    );
  }

  const title = step === 'server' ? 'Finn serveren din' : step === 'setup' ? 'Lag administratoren' : step === 'checking' ? 'Kobler til' : 'Logg inn';
  const lead = step === 'server'
    ? (wantSkjold ? 'Skjold-innloggingen går via din egen server. Skriv adressen til Skjold Drive først.' : 'Adressen til Skjold Drive, hjemme eller ute.')
    : step === 'setup' ? 'Serveren er ny. Den første kontoen blir administrator.' : step === 'login' ? 'Med Skjold-kontoen eller brukernavn og passord.' : '';
  const back = () => {
    if (step === 'login' || step === 'setup') { setStep('server'); setError(''); return; }
    if (router.canGoBack()) router.back(); else router.replace('/velkommen');
  };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <LinearGradient colors={step === 'login' ? ['rgba(224,112,90,0.34)', 'rgba(240,196,106,0.08)', colors.bg] : ['rgba(122,140,255,0.22)', 'rgba(224,112,90,0.14)', colors.bg]} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: height * 0.6 }} />
      <ScrollView contentContainerStyle={[s.scroll, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]} keyboardShouldPersistTaps="handled">
        <View style={s.top}>
          <Pressable onPress={back} style={s.back} accessibilityRole="button" accessibilityLabel="Tilbake"><Icon name="back" size={20} color={colors.text} /></Pressable>
          <DriveMark size={40} />
        </View>
        <View style={{ flex: 1, minHeight: wide ? 80 : 40 }} />
        <View style={[s.body, { width: Math.min(width - 48, wide ? 460 : 520) }]}>
          <T weight="extrabold" size={wide ? 44 : 38} style={{ letterSpacing: -1.4, lineHeight: wide ? 50 : 44 }}>{title}</T>
          {lead ? <T size={15} color={colors.dim} style={{ marginTop: 8, lineHeight: 22 }}>{lead}</T> : null}
          <View style={{ marginTop: 24 }}>{form}</View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const S = themed(() => StyleSheet.create({
  scroll: { flexGrow: 1, paddingHorizontal: 24 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  body: { alignSelf: 'center' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, maxWidth: '100%' },
  okDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.ok },
  // «Logg inn med Skjold»: Skjold-gull, hovedvalget når serveren er koblet til Skjold Cloud
  skjold: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, height: 52, borderRadius: 26, backgroundColor: colors.gold },
  or: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  orLine: { flex: 1, height: 1, backgroundColor: colors.line },
}));
