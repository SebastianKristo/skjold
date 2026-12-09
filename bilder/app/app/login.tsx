import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../src/components/Trykk';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, normalizeUrl } from '../src/api';
import { BilderMark, SkjoldMark, Wordmark } from '../src/components/Brand';
import { GlemtPassord } from '../src/components/GlemtPassord';
import { glemtTilgjengelig } from '../src/glemt';
import { Icon } from '../src/components/Icon';
import { Button, Field, Kicker, Loading, T } from '../src/components/ui';
import { loginWithSkjold } from '../src/skjoldLogin';
import { colors, radius } from '../src/theme';

type Step = 'checking' | 'server' | 'login' | 'setup';

/**
 * Innlogging: serveradresse, så e-post og passord eller «Logg inn med Skjold».
 * Sier serveren at den ikke har noen administrator ennå (needsAdmin), lages den første her.
 */
export default function Login() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const [url, setUrl] = useState(api.serverUrl || api.defaultUrl());
  const [step, setStep] = useState<Step>(url ? 'checking' : 'server');
  const [version, setVersion] = useState<string | undefined>();
  const [skjold, setSkjold] = useState(true);
  const [glemt, setGlemt] = useState(false);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const check = async (u: string) => {
    setError('');
    setBusy(true);
    try {
      const base = normalizeUrl(u);
      const h = await api.health(base);
      setVersion(h.version);
      const st = await api.setupStatus(base).catch(() => ({ needsAdmin: false, skjold: true, passkey: false }));
      setSkjold(st.skjold);
      setGlemt(await glemtTilgjengelig(base));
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

  const login = async () => {
    setError('');
    setBusy(true);
    try { await api.login(url, email, password); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const withSkjold = async (medPasskey = false) => {
    setError('');
    setBusy(true);
    try { await loginWithSkjold(url, medPasskey); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const setup = async () => {
    setError('');
    if (password.length < 8) { setError('Passordet må ha minst 8 tegn.'); return; }
    if (password !== password2) { setError('Passordene er ikke like.'); return; }
    setBusy(true);
    try { await api.createAdmin(url, { email: email.trim(), name: name.trim(), password }); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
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
          <T size={14} color={colors.dim} style={{ marginTop: 6, lineHeight: 20 }}>Adressen til Skjold Bilder-serveren, hjemme eller ute.</T>
        </View>
        <Field label="Serveradresse" icon="server" value={url} onChangeText={setUrl} placeholder="bilder.eksempel.no eller 192.168.1.20:2283" autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="next" onSubmitEditing={() => void check(url)} autoFocus={!url} />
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
          <T size={14} color={colors.dim} style={{ marginTop: 6, lineHeight: 20 }}>Serveren er ny. Den første brukeren blir administrator og kan legge til biblioteker, hente fra Immich og koble til Skjold Cloud.</T>
          <View style={{ marginTop: 10 }}>{serverChip}</View>
        </View>
        <Field label="Navn" icon="person" value={name} onChangeText={setName} placeholder="Ditt navn" autoComplete="name" textContentType="name" />
        <Field label="E-post" icon="mail" value={email} onChangeText={setEmail} placeholder="deg@eksempel.no" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" textContentType="username" />
        <Field label="Passord" icon="lock" value={password} onChangeText={setPassword} placeholder="Minst 8 tegn" secureTextEntry autoComplete="new-password" textContentType="newPassword" />
        <Field label="Gjenta passordet" icon="lock" value={password2} onChangeText={setPassword2} placeholder="Samme en gang til" secureTextEntry onSubmitEditing={setup} autoComplete="new-password" textContentType="newPassword" />
        {error ? <T size={13} color={colors.danger}>{error}</T> : null}
        <Button title="Lag administrator og logg inn" onPress={setup} loading={busy} disabled={!email.trim() || !name.trim() || !password} />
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
            {/* Én hovedknapp: den ber alltid om den universelle Skjold-passkeyen (login_hint=passkey). Er du alt logget */}
            {/* inn hos Skjold Cloud, kommer du rett inn; ellers spør Skjold Cloud om passkeyen (og viser de andre valgene). */}
            <Pressable onPress={() => void withSkjold(true)} disabled={busy} style={(st) => [s.skjold, (st as { hovered?: boolean }).hovered && { opacity: 0.9 }, st.pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel="Logg inn med Skjold">
              <SkjoldMark size={15} color={colors.bgDeep} accent={colors.bgDeep} />
              <T weight="semibold" size={15} color={colors.bgDeep}>Logg inn med Skjold</T>
            </Pressable>
            <View style={s.or}><View style={s.orLine} /><T size={12} color={colors.faint}>eller med e-post og passord</T><View style={s.orLine} /></View>
          </>
        ) : null}
        <Field label="E-post" icon="mail" value={email} onChangeText={setEmail} placeholder="deg@eksempel.no" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" textContentType="username" returnKeyType="next" />
        <Field label="Passord" icon="lock" value={password} onChangeText={setPassword} placeholder="Passord" secureTextEntry autoComplete="password" textContentType="password" returnKeyType="go" onSubmitEditing={login} />
        {error ? <T size={13} color={colors.danger}>{error}</T> : null}
        <Button title="Logg inn" variant={skjold ? 'secondary' : 'primary'} onPress={login} loading={busy} disabled={!email.trim() || !password} />
        <GlemtPassord url={url} tilgjengelig={glemt} start={email} />
      </View>
    );
  }

  const hero = (
    <View style={[s.hero, wide && { flex: 1, alignItems: 'flex-start' }]}>
      <BilderMark size={wide ? 120 : 76} />
      <View style={{ marginTop: wide ? 34 : 18, alignItems: wide ? 'flex-start' : 'center' }}>
        <Wordmark size={wide ? 34 : 24} mark={false} />
        <T size={wide ? 16 : 14} color={colors.dim} style={{ marginTop: 10, textAlign: wide ? 'left' : 'center', lineHeight: wide ? 24 : 20, maxWidth: 420 }}>
          Bildene og videoene dine, på din egen server. Tidslinje, personer, steder, kart og backup fra telefonen.
        </T>
      </View>
      {wide ? (
        <View style={{ marginTop: 36, gap: 12 }}>
          {[['photos', 'Tidslinje med minner og rask rulling'], ['people', 'Personer, steder og ting, med smart søk'], ['backup', 'Backup fra iPhone og Android']].map(([ic, t]) => (
            <View key={t} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={s.feat}><Icon name={ic as 'photos'} size={18} color={colors.accent} /></View>
              <T size={14.5}>{t}</T>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={[s.scroll, wide && s.scrollWide, { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 32 }]} keyboardShouldPersistTaps="handled">
        {hero}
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
  skjold: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, height: 48, borderRadius: 24, backgroundColor: colors.gold },
  or: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  orLine: { flex: 1, height: 1, backgroundColor: colors.line },
  feat: { width: 34, height: 34, borderRadius: 10, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
});
