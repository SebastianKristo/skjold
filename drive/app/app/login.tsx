import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, normalizeUrl } from '../src/api';
import { DriveMark, SkjoldMark, Wordmark } from '../src/components/Brand';
import { Icon, type IconName } from '../src/components/Icon';
import { Button, Field, Kicker, Loading, T } from '../src/components/ui';
import { loginWithSkjold } from '../src/skjoldLogin';
import { colors, radius } from '../src/theme';

type Step = 'checking' | 'server' | 'login' | 'setup';

/**
 * Innlogging: serveradresse, så brukernavn og passord eller «Logg inn med Skjold».
 * Er serveren ny (needsAdmin), lages administratoren her.
 */
export default function Login() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 900;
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
      <T size={12} weight="semibold" color={colors.accent}>Bytt</T>
    </Pressable>
  );

  let form: React.ReactNode;
  if (step === 'checking') {
    form = <View style={{ height: 200 }}><Loading label="Kobler til serveren …" /></View>;
  } else if (step === 'server') {
    form = (
      <View style={{ gap: 14 }}>
        <View>
          <T weight="semibold" size={26} style={{ letterSpacing: -0.6 }}>Finn serveren din</T>
          <T size={14} color={colors.dim} style={{ marginTop: 6, lineHeight: 20 }}>Adressen til Skjold Drive, hjemme eller ute.</T>
        </View>
        <Field label="Serveradresse" icon="server" value={url} onChangeText={setUrl} placeholder="drive.eksempel.no eller 192.168.1.20:8484" autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="next" onSubmitEditing={() => void check(url)} autoFocus={!url} />
        {error ? <T size={13} color={colors.danger}>{error}</T> : null}
        <Button title="Fortsett" onPress={() => void check(url)} loading={busy} disabled={!url.trim()} />
      </View>
    );
  } else if (step === 'setup') {
    form = (
      <View style={{ gap: 14 }}>
        <View>
          <Kicker color={colors.accent}>Første gang</Kicker>
          <T weight="semibold" size={26} style={{ letterSpacing: -0.6, marginTop: 4 }}>Lag administratoren</T>
          <T size={14} color={colors.dim} style={{ marginTop: 6, lineHeight: 20 }}>Serveren er ny. Den første kontoen blir administrator.</T>
          <View style={{ marginTop: 10 }}>{serverChip}</View>
        </View>
        <Field label="Brukernavn" icon="person" value={login} onChangeText={setLogin} placeholder="ola" autoCapitalize="none" autoCorrect={false} textContentType="username" />
        <Field label="E-post" icon="mail" value={email} onChangeText={setEmail} placeholder="deg@eksempel.no" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="emailAddress" />
        <Field label="Passord" icon="lock" value={password} onChangeText={setPassword} placeholder="Minst 8 tegn" secureTextEntry textContentType="newPassword" />
        <Field label="Gjenta passordet" icon="lock" value={password2} onChangeText={setPassword2} placeholder="Samme en gang til" secureTextEntry onSubmitEditing={setup} textContentType="newPassword" />
        {error ? <T size={13} color={colors.danger}>{error}</T> : null}
        <Button title="Lag administrator og logg inn" onPress={setup} loading={busy} disabled={!login.trim() || !password} />
      </View>
    );
  } else {
    form = (
      <View style={{ gap: 14 }}>
        <View>
          <T weight="semibold" size={26} style={{ letterSpacing: -0.6 }}>Logg inn</T>
          <View style={{ marginTop: 10 }}>{serverChip}</View>
        </View>
        {skjold ? (
          <>
            <Pressable onPress={() => void run(() => loginWithSkjold(url))} disabled={busy} style={(st) => [s.skjold, (st as { hovered?: boolean }).hovered && { borderColor: colors.lineStrong, backgroundColor: colors.card2 }, st.pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel="Logg inn med Skjold">
              <SkjoldMark size={15} />
              <T weight="semibold" size={15}>Logg inn med Skjold</T>
            </Pressable>
            <View style={s.or}><View style={s.orLine} /><T size={12} mono color={colors.faint}>ELLER</T><View style={s.orLine} /></View>
          </>
        ) : null}
        <Field label="Brukernavn eller e-post" icon="person" value={login} onChangeText={setLogin} placeholder="ola eller deg@eksempel.no" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="username" returnKeyType="next" />
        <Field label="Passord" icon="lock" value={password} onChangeText={setPassword} placeholder="Passord" secureTextEntry textContentType="password" returnKeyType="go" onSubmitEditing={() => void run(() => api.login(url, login, password))} />
        {error ? <T size={13} color={colors.danger}>{error}</T> : null}
        <Button title="Logg inn" onPress={() => void run(() => api.login(url, login, password))} loading={busy} disabled={!login.trim() || !password} />
      </View>
    );
  }

  const FEATURES: [IconName, string][] = [['folder', 'Mapper og filer, på din egen server'], ['offline', 'Tilgjengelig offline, også uten nett'], ['link', 'Del med lenke eller med andre på serveren']];
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={[s.scroll, wide && s.scrollWide, { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 32 }]} keyboardShouldPersistTaps="handled">
        <View style={[s.hero, wide && { flex: 1, alignItems: 'flex-start' }]}>
          <DriveMark size={wide ? 104 : 72} />
          <View style={{ marginTop: wide ? 30 : 18, alignItems: wide ? 'flex-start' : 'center' }}>
            <Wordmark size={wide ? 30 : 22} mark={false} />
            <T size={wide ? 16 : 14} color={colors.dim} style={{ marginTop: 10, textAlign: wide ? 'left' : 'center', lineHeight: wide ? 24 : 20, maxWidth: 420 }}>
              Filene dine, på din egen server. Last opp fra telefonen, del med lenke og ha det viktigste med deg offline.
            </T>
          </View>
          {wide ? (
            <View style={{ marginTop: 34, gap: 12 }}>
              {FEATURES.map(([ic, t]) => (
                <View key={t} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={s.feat}><Icon name={ic} size={18} color={colors.accent} /></View>
                  <T size={14.5}>{t}</T>
                </View>
              ))}
            </View>
          ) : null}
        </View>
        <View style={[s.card, { width: wide ? 440 : Math.min(width - 32, 460) }]}>{form}</View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  scroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, gap: 28 },
  scrollWide: { flexDirection: 'row', gap: 72, paddingHorizontal: 64, maxWidth: 1180, alignSelf: 'center', width: '100%' },
  hero: { alignItems: 'center' },
  card: { backgroundColor: colors.card, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.line, padding: 22 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line, maxWidth: '100%' },
  okDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.ok },
  skjold: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, height: 48, borderRadius: 24, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bg },
  or: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  orLine: { flex: 1, height: 1, backgroundColor: colors.line },
  feat: { width: 34, height: 34, borderRadius: 10, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
});
