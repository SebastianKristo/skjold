import { DomeneKnapp } from '../src/Installasjon';
import { FjordValg, FjordPanel, fjordBrett } from '../src/components/Fjord';
import { FjordBakgrunn } from '../src/components/Fjord';
import { Demo } from '../src/demo/Demo';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { router } from 'expo-router';
import { LAN_SOK } from '../modules/klang-lan';
import { QrLogin } from '../src/components/QrLogin';
import { ActivityIndicator, Animated, Dimensions, Easing, Keyboard, Platform, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../src/components/Trykk';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EKSEMPEL_EKSTERN, api, finnMedSkjold, normalizeUrl } from '../src/api';
import { velgAdresse } from '../src/adressevalg';
import { ingenMelding } from '../src/finnTjeneste';
import { DEFAULT_LOGO } from '../src/logos';
import { Icon, type IconName } from '../src/components/Icon';
import { Logo, T } from '../src/components/ui';
import { colors, fonts } from '../src/theme';
import { APP_NAME } from '../src/brand';
import { AppMark as SkjoldMark } from '../src/components/AppMark';
import { SkjoldEller, SkjoldLoginKnapp } from '../src/components/SkjoldLoginKnapp';

/**
 * Velkomst og innlogging i tre steg:
 *  1. Velkommen: Klang-ringer som pulserer rundt logoen, og tre kort om hva appen gjør.
 *  2. Server: adressen til Skjold Klang Server, sjekket før du går videre.
 *  3. Logg inn: brukernavn og passord.
 * Har appen vært koblet til før, starter den rett på innloggingen.
 * «Logg inn med Skjold» på velkomsten (iOS og Android): Skjold Cloud finner serveren på kontoen (src/finnTjeneste.ts),
 * og appen går rett videre til Skjold-innloggingen. Uten server på kontoen går den til «Finn serveren din».
 */

type Step = 'welcome' | 'server' | 'login' | 'code';

const SLIDES: { icon: IconName; title: string; text: string; color: string }[] = [
  { icon: 'library', title: 'All musikken din', text: 'Navidrome, Jellyfin og Plex i ett bibliotek, uten duplikater.', color: colors.gold },
  { icon: 'download', title: 'Hør hvor som helst', text: 'Last ned album, spillelister og podkaster og hør uten nett.', color: colors.accent },
  { icon: 'lyrics', title: 'Mer enn musikk', text: 'Sangtekster som følger sangen, podkaster og din egen Recap.', color: colors.violet },
];

/** Klang-ringene: lyd som brer seg ut fra logoen, i en rolig løkke. */
function Rings({ size }: { size: number }) {
  const waves = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;
  useEffect(() => {
    const loops = waves.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 1100),
          Animated.timing(v, { toValue: 1, duration: 3300, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: true }),
        ]),
      ),
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [waves]);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} pointerEvents="none">
      {waves.map((v, i) => (
        <Animated.View
          key={i}
          style={[
            s.ring,
            {
              width: size, height: size, borderRadius: size / 2,
              borderColor: [colors.gold, colors.accent, colors.violet][i],
              opacity: v.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.7, 0] }),
              transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }],
            },
          ]}
        />
      ))}
      {/* Skjold-merket midt i ringene */}
      <View style={[s.logoGlow, { width: size * 0.3, height: size * 0.3, borderRadius: size * 0.15, alignItems: 'center', justifyContent: 'center' }]}>
        <SkjoldMark size={size * 0.11} />
      </View>
    </View>
  );
}

function Field({ icon, ...rest }: React.ComponentProps<typeof TextInput> & { icon: IconName }) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={[s.field, focus && s.fieldFocus]}>
      <Icon name={icon} size={18} color={focus ? colors.accent : colors.textDim} />
      <TextInput keyboardAppearance="dark"
        {...rest}
        onFocus={(e) => { setFocus(true); rest.onFocus?.(e); }}
        onBlur={(e) => { setFocus(false); rest.onBlur?.(e); }}
        placeholderTextColor={colors.textFaint}
        style={s.input}
      />
    </View>
  );
}

function PrimaryButton({ title, onPress, busy, disabled }: { title: string; onPress: () => void; busy?: boolean; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled || busy} accessibilityRole="button" style={({ pressed }) => [{ opacity: disabled ? 0.45 : 1 }, pressed && { transform: [{ scale: 0.98 }] }]}>
      <LinearGradient colors={[colors.gold, colors.accent, colors.pink]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.primary}>
        <T weight="extrabold" size={17} color={colors.bgDeep}>{busy ? 'Et øyeblikk …' : title}</T>
      </LinearGradient>
    </Pressable>
  );
}


const PASSKEYS = Platform.OS === 'web' && typeof window !== 'undefined' && 'PublicKeyCredential' in window && (window.location?.protocol === 'https:' || window.location?.hostname === 'localhost');

export default function Login() {
  const [demo, visDemo] = useState(false);
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const { delt: wide, polstring, felt, kant, gap } = fjordBrett(width, height, fontScale);
  const fraEnhet = Platform.OS === 'web' && typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('enhet');
  const known = (fraEnhet || api.hasSavedServer) && Boolean(api.serverUrl);
  const [step, setStep] = useState<Step>(known ? 'login' : 'welcome');
  const [url, setUrl] = useState(api.serverUrl || api.defaultUrl());
  // To adresser: lokal (hjemme, funnet automatisk) og ekstern (ute, bak Cloudflare).
  const [local, setLocal] = useState(api.localUrl);
  const [external, setExternal] = useState(api.externalUrl);
  const [found, setFound] = useState<{ url: string; version?: string }[]>([]);
  const [scanning, setScanning] = useState(false);
  const [server, setServer] = useState<{ url: string; version?: string } | null>(known ? { url: api.serverUrl } : null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [slide, setSlide] = useState(0);
  const fade = useRef(new Animated.Value(1)).current;

  // Myk overgang mellom stegene.
  const go = (next: Step) => {
    setError('');
    Animated.timing(fade, { toValue: 0, duration: 140, useNativeDriver: true }).start(() => {
      setStep(next);
      Animated.timing(fade, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    });
  };

  // Web: adressen er allerede den du står på, så hopp over server-steget.
  const afterWelcome = () => (api.defaultUrl() ? (setServer({ url: api.defaultUrl() }), go('login')) : go('server'));

  // Søk etter serveren på hjemmenettet når du kommer til server-steget.
  useEffect(() => {
    if (step !== 'server' || Platform.OS === 'web') return;
    const sig = { cancelled: false };
    setScanning(true);
    api
      .discover((s) => {
        setFound((f) => (f.some((x) => x.url === s.url) ? f : [...f, s]));
        setLocal((cur) => cur || s.url);
      }, sig)
      .finally(() => !sig.cancelled && setScanning(false));
    return () => { sig.cancelled = true; };
  }, [step]);

  /** Den beste adressen som svarer (med versjonen), eller null. */
  const svarer = async (urls: string[]) => {
    const funnet = new Map<string, { url: string; version?: string }>();
    const best = await velgAdresse(urls, async (u) => {
      const r = await api.probe(u, 2500);
      if (r) funnet.set(u, r);
      return Boolean(r);
    });
    return best ? funnet.get(best) ?? { url: best } : null;
  };

  const checkServer = async () => {
    setError('');
    setBusy(true);
    try {
      if (Platform.OS === 'web') {
        setServer(await api.ping(url));
      } else {
        // Den beste adressen som svarer: lokal, så Tailscale, så ekstern. En adresse som ikke svarer, velges aldri.
        if (!local.trim() && !external.trim()) throw new Error('Skriv inn en adresse.');
        const urls = [local, external].filter((x) => x.trim()).map(normalizeUrl);
        const best = await svarer(urls);
        // Svarer ingen: ping gir en forståelig feil for den første adressen.
        const chosen = best ?? (await api.ping(urls[0]!));
        await api.setAddresses(local, external);
        setServer(chosen);
      }
      go('login');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // «Logg inn med Skjold»: førstevalget når serveren er koblet til Skjold Cloud med OIDC.
  // Nettleseren: Skjold Cloud sender tilbake til /login?skjold=<engangskode>, som byttes i en innlogging her.
  // Appen (iOS/Android): innloggingen åpnes i en nettleser-økt og kommer tilbake via skjoldklang://skjold-login.
  // Hovedknappen ber alltid om den universelle Skjold-passkeyen (passkey=1); serveren tar bort hintet når det ikke går.
  const [skjoldOn, setSkjoldOn] = useState(false);
  useEffect(() => {
    if (!server) return;
    let alive = true;
    api.skjoldInfo(server.url).then((r) => {
      if (!alive) return;
      setSkjoldOn(r.enabled);
    });
    return () => { alive = false; };
  }, [server?.url]);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const q = new URLSearchParams(window.location.search);
    const one = q.get('skjold');
    const err = q.get('skjold_error');
    if (!one && !err) return;
    window.history.replaceState(null, '', window.location.pathname);
    if (err) { setStep('login'); setError(err); return; }
    setBusy(true);
    api.skjoldLogin(window.location.origin, one!).catch((e: Error) => { setStep('login'); setError(e.message); }).finally(() => setBusy(false));
  }, []);
  const skjoldLogin = async (passkey = Platform.OS === 'ios', metode = '') => {
    if (!server) return;
    if (Platform.OS === 'web') { window.location.href = api.skjoldLoginUrl(server.url, '/login', passkey, metode); return; }
    setError('');
    setBusy(true);
    try {
      await api.skjoldLoginApp(server.url, { passkey, metode });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // «Logg inn med Skjold» uten adresse: spør Skjold Cloud hvilken Skjold Musikk kontoen har. Adressen fra Cloud er den
  // eksterne (ute). På iOS kan den private økten kreve ny bekreftelse etter servervalg.
  const [finner, setFinner] = useState(false);
  const finnSkjold = async (metode?: string) => {
    setError('');
    setFinner(true);
    try {
      const svar = await finnMedSkjold(metode);
      if (svar.type === 'avbrutt') return;
      if (svar.type !== 'server') {
        go('server');
        setError(svar.type === 'ingen' ? ingenMelding(APP_NAME) : svar.melding);
        return;
      }
      setExternal(svar.server);
      // Adressen fra Skjold Cloud kan være gammel. Bruk den lokale hvis den svarer, ellers Cloud-adressen bare om den svarer.
      const best = await svarer([local, svar.server].filter((x) => x.trim()).map(normalizeUrl));
      const chosen = best ?? (await api.ping(svar.server));
      await api.setAddresses(local, svar.server);
      setServer(chosen);
      go('login');
      const info = await api.skjoldInfo(chosen.url);
      if (!info.enabled) { setError(info.reason || '«Logg inn med Skjold» er ikke slått på for denne serveren. Logg inn med brukernavn og passord.'); return; }
      setBusy(true);
      await api.skjoldLoginApp(chosen.url, { passkey: info.passkey });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setFinner(false);
      setBusy(false);
    }
  };

  // Passkey (Face ID / Touch ID / passordbehandler): bare i nettleseren, og bare over https.
  const passkey = async () => {
    setError('');
    setBusy(true);
    try {
      // Passkeyen hører til siden du står på, så spør alltid serveren som viser siden.
      await api.passkeyLogin(window.location.origin);
    } catch (e) {
      const name = (e as Error).name;
      if (name !== 'NotAllowedError' && name !== 'AbortError') setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const submit = async (withCode?: string) => {
    setError('');
    setBusy(true);
    try {
      const r = await api.login(server?.url ?? url, username, password, withCode);
      if (r?.twoFactor) { setCode(''); go('code'); }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const ringSize = Math.min(wide ? Math.min(380, felt) : width * 0.78, height * 0.42, 420);
  const outerW = wide ? felt : Math.min(width - 40, 460);
  const panelW = outerW - 2 * polstring;

  const velkomsttekst = (
    <View>
      <T weight="extrabold" size={wide ? Math.min(46, felt / 7.6) : 38} style={{ letterSpacing: -1.6, lineHeight: wide ? 50 : 42 }}>Velkommen til{'\n'}{APP_NAME}</T>
      <T color={colors.textDim} size={16} style={{ marginTop: 10, lineHeight: 23 }}>Din egen strømmetjeneste, fra din egen server.</T>
    </View>
  );
  const welcome = (
    <View style={{ gap: 22 }}>
      {!wide && velkomsttekst}
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        style={{ width: panelW, flexGrow: 0 }}
        onScroll={(e) => setSlide(Math.round(e.nativeEvent.contentOffset.x / panelW))}
        scrollEventThrottle={32}
      >
        {SLIDES.map((sl) => (
          <View key={sl.title} style={{ width: panelW }}>
            <View style={[s.slide, { marginRight: 0 }]}>
              <View style={[s.slideIcon, { backgroundColor: `${sl.color}26` }]}>
                <Icon name={sl.icon} size={22} color={sl.color} strokeWidth={2.4} />
              </View>
              <View style={{ flex: 1 }}>
                <T weight="bold" size={16}>{sl.title}</T>
                <T size={14} color={colors.textDim} style={{ lineHeight: 20, marginTop: 2 }}>{sl.text}</T>
              </View>
            </View>
          </View>
        ))}
      </ScrollView>
      <View style={s.dots}>
        {SLIDES.map((_, i) => <View key={i} style={[s.dot, i === slide && s.dotOn]} />)}
      </View>
      <PrimaryButton title="Kom i gang" onPress={afterWelcome} />
      {Platform.OS !== 'web' ? (
        <>
        <SkjoldLoginKnapp  onPress={() => void finnSkjold()} laster={finner} hint="Skjold finner serveren din, så du slipper å skrive adressen" />
        <FjordValg velg={m => void finnSkjold(m)} opptatt={finner} />
        </>
      ) : null}
    </View>
  );

  const serverStep = Platform.OS === 'web' ? (
    <View style={{ gap: 14 }}>
      <View style={{ marginBottom: 6 }}>
        <T weight="extrabold" size={32} style={{ letterSpacing: -1 }}>Finn serveren din</T>
        <T color={colors.textDim} size={15} style={{ marginTop: 8, lineHeight: 22 }}>Adressen til {APP_NAME}-serveren.</T>
      </View>
      <Field icon="globe" value={url} onChangeText={setUrl} placeholder="musikk.eksempel.no" autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="next" onSubmitEditing={checkServer} autoFocus={!url} accessibilityLabel="Serveradresse" />
      {error ? <T color={colors.danger} size={13}>{error}</T> : null}
      <PrimaryButton title="Fortsett" onPress={checkServer} busy={busy} disabled={!url.trim()} />
    </View>
  ) : (
    <View style={{ gap: 12 }}>
      <View style={{ marginBottom: 4 }}>
        <T weight="extrabold" size={32} style={{ letterSpacing: -1 }}>Finn serveren din</T>
        <T color={colors.textDim} size={15} style={{ marginTop: 8, lineHeight: 22 }}>
          Hjemme bruker appen den lokale adressen, ute den eksterne. Den bytter selv.
        </T>
      </View>
      <View style={s.scanBox}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {scanning ? <ActivityIndicator size="small" color={colors.gold} /> : <Icon name={found.length ? 'check' : 'home'} size={16} color={found.length ? colors.ok : colors.textDim} />}
          <T size={13} weight="semibold" color={colors.textDim}>
            {scanning ? 'Søker i hjemmet ditt …' : found.length ? `Fant ${found.length === 1 ? 'serveren' : `${found.length} servere`} på hjemmenettet` : 'Fant ingen server på hjemmenettet'}
          </T>
        </View>
        {found.map((f) => (
          <Pressable key={f.url} onPress={() => setLocal(f.url)} style={[s.found, local === f.url && s.foundOn]} accessibilityRole="radio" accessibilityState={{ checked: local === f.url }}>
            <SkjoldMark size={12} />
            <T size={14} weight="semibold" style={{ flex: 1 }} numberOfLines={1}>{f.url.replace(/^https?:\/\//, '')}</T>
            {f.version ? <T size={12} color={colors.textFaint}>v{f.version}</T> : null}
            {local === f.url ? <Icon name="check" size={16} color={colors.ok} strokeWidth={2.6} /> : null}
          </Pressable>
        ))}
      </View>
      <T size={12} weight="bold" color={colors.textDim} style={s.fieldLabel}>LOKAL ADRESSE (HJEMME)</T>
      <Field icon="home" value={local} onChangeText={setLocal} placeholder="http://musikk.local:4747" autoCapitalize="none" autoCorrect={false} keyboardType="url" accessibilityLabel="Lokal adresse" />
      <T size={12} weight="bold" color={colors.textDim} style={s.fieldLabel}>EKSTERN ADRESSE (UTE)</T>
      <Field icon="globe" value={external} onChangeText={setExternal} placeholder={EKSEMPEL_EKSTERN} autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="next" onSubmitEditing={checkServer} accessibilityLabel="Ekstern adresse" />
      {error ? <T color={colors.danger} size={13}>{error}</T> : null}
      <PrimaryButton title="Fortsett" onPress={checkServer} busy={busy} disabled={!local.trim() && !external.trim()} />
    </View>
  );

  const loginStep = (
    <View style={{ gap: 14 }}>
      <View style={{ marginBottom: 6 }}>
        <T weight="extrabold" size={32} style={{ letterSpacing: -1 }}>Logg inn</T>
        {server ? (
          <Pressable onPress={() => go('server')} style={s.serverChip} accessibilityRole="button" accessibilityLabel="Bytt server">
            <View style={s.okDot} />
            <T size={13} weight="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>{server.url.replace(/^https?:\/\//, '')}</T>
            {server.version ? <T size={12} color={colors.textFaint}>v{server.version}</T> : null}
            {!api.defaultUrl() ? <T size={12} weight="bold" color={colors.accent}>Bytt</T> : null}
          </Pressable>
        ) : null}
      </View>
      {skjoldOn ? (
        <>
          {/* Én hovedknapp: den ber alltid om den universelle Skjold-passkeyen (login_hint=passkey). Er du alt logget */}
          {/* inn hos Skjold Cloud, kommer du rett inn; ellers spør Skjold Cloud om passkeyen (og viser de andre valgene). */}
            <>
          <SkjoldLoginKnapp onPress={() => void skjoldLogin()} deaktivert={busy} hint="Med Skjold-passkeyen din, eller rett inn hvis du alt er logget inn hos Skjold" />
            <FjordValg velg={m => void skjoldLogin(m === 'passkey', m)} opptatt={busy} />
            </>
          <SkjoldEller gap={14} farge={colors.textFaint} />
        </>
      ) : null}
      <Field
        icon="person"
        value={username}
        onChangeText={setUsername}
        placeholder="Brukernavn"
        autoCapitalize="none"
        autoCorrect={false}
        textContentType="username"
        autoComplete="username"
        returnKeyType="next"
        accessibilityLabel="Brukernavn"
      />
      <Field
        icon="lock"
        value={password}
        onChangeText={setPassword}
        placeholder="Passord"
        secureTextEntry
        textContentType="password"
        autoComplete="password"
        returnKeyType="go"
        onSubmitEditing={() => submit()}
        accessibilityLabel="Passord"
      />
      {error ? <T color={colors.danger} size={13}>{error}</T> : null}
      {skjoldOn ? (
        // Med Skjold er den lokale innloggingen andrevalget: dempet knapp, og den lokale passkeyen som en liten lenke.
        <>
          <Pressable onPress={() => submit()} disabled={busy || !password} style={({ pressed }) => [s.passkey, { opacity: !password ? 0.45 : 1 }, pressed && { opacity: 0.7 }]} accessibilityRole="button">
            <T weight="bold" size={15}>{busy ? 'Et øyeblikk …' : 'Logg inn'}</T>
          </Pressable>
          {PASSKEYS ? (
            <Pressable onPress={passkey} disabled={busy} style={{ alignSelf: 'center', padding: 6 }} accessibilityRole="button">
              <T size={13} weight="semibold" color={colors.textDim}>Passkey bare for denne serveren</T>
            </Pressable>
          ) : null}
        </>
      ) : (
        <>
          <PrimaryButton title="Logg inn" onPress={() => submit()} busy={busy} disabled={!password} />
          {PASSKEYS ? (
            <Pressable onPress={passkey} disabled={busy} style={({ pressed }) => [s.passkey, pressed && { opacity: 0.7 }]} accessibilityRole="button">
              <Icon name="lock" size={18} />
              <T weight="bold" size={15}>Logg inn med passkey</T>
            </Pressable>
          ) : null}
        </>
      )}
      {Platform.OS === 'web' && server ? <View style={{ marginTop: 8 }}><QrLogin serverUrl={server.url} /></View> : null}
      <T size={12} color={colors.textFaint} style={{ textAlign: 'center', marginTop: 4 }}>
        Brukere lages av den som eier serveren, under Innstillinger → Brukere.
      </T>
    </View>
  );

  // Tofaktor: koden fra autentiseringsappen (iOS kan fylle den inn selv fra Passord-appen).
  const onCode = (v: string) => {
    setCode(v);
    if (/^\d{6}$/.test(v.replace(/\s/g, '')) && !busy) submit(v);
  };
  const codeStep = (
    <View style={{ gap: 14 }}>
      <View style={{ marginBottom: 6 }}>
        <T weight="extrabold" size={32} style={{ letterSpacing: -1 }}>Bekreft at det er deg</T>
        <T color={colors.textDim} size={15} style={{ marginTop: 8, lineHeight: 22 }}>
          Skriv inn den 6-sifrede koden fra autentiseringsappen din. Har du mistet telefonen, kan du bruke en reservekode.
        </T>
      </View>
      <Field
        icon="lock"
        value={code}
        onChangeText={onCode}
        placeholder="123 456"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType={/[a-z]/i.test(code) ? 'default' : 'number-pad'}
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        returnKeyType="go"
        onSubmitEditing={() => submit(code)}
        autoFocus
        accessibilityLabel="Tofaktorkode"
      />
      {error ? <T color={colors.danger} size={13}>{error}</T> : null}
      <PrimaryButton title="Bekreft" onPress={() => submit(code)} busy={busy} disabled={code.replace(/\W/g, '').length < 6} />
      <Pressable onPress={() => go('login')} accessibilityRole="button" style={{ alignSelf: 'center', padding: 6 }}>
        <T size={13} weight="semibold" color={colors.textDim}>Tilbake til innlogging</T>
      </Pressable>
    </View>
  );

  // Tastaturet: gi plass under feltene og rull dem opp over tastaturet (iOS og Android). Plassen er bare den delen
  // av vinduet tastaturet dekker: med kant-til-kant-visning krymper ikke Android vinduet, men gjør det det likevel
  // (softwareKeyboardLayoutMode «resize»), dekker tastaturet ingenting, og da skal vi ikke legge til plass i tillegg.
  // Ellers kunne feltene bli dyttet opp og ut av skjermen. Den store logoen skjules mens du skriver.
  const [kb, setKb] = useState(0);
  const [kbOpen, setKbOpen] = useState(false);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const showEv = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEv = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const a = Keyboard.addListener(showEv, (e) => {
      const { height: kbH, screenY } = e.endCoordinates;
      const winH = Dimensions.get('window').height;
      setKb(screenY > 0 ? Math.min(kbH, Math.max(0, winH - screenY)) : kbH);
      setKbOpen(true);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), Platform.OS === 'ios' ? 280 : 120);
    });
    const b = Keyboard.addListener(hideEv, () => { setKb(0); setKbOpen(false); });
    return () => { a.remove(); b.remove(); };
  }, []);
  const typing = kbOpen && !wide;

  if (demo) return <Demo avslutt={() => visDemo(false)} />;
  const demoknapp = <Pressable accessibilityRole="button" disabled={busy || finner}
    onPress={() => { Keyboard.dismiss(); void api.startDemo().catch(() => visDemo(true)); }} style={step === 'welcome' ? [s.back, s.demo, { top: insets.top + 8 }] : s.lokal}>
    <Icon name="play" size={16} color={colors.accent} />
    <T weight="semibold" size={14}>Prøv demo</T>
  </Pressable>;
  const panel = step === 'welcome' ? welcome : step === 'server' ? serverStep : step === 'code' ? codeStep : loginStep;

  return (
    <View style={s.root}>
      {/* Myk Klang-glød i bakgrunnen */}
      <FjordBakgrunn />
      <View style={{ flex: 1 }}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[s.scroll, wide && [s.scrollWide, { paddingHorizontal: kant, gap }], { paddingTop: insets.top + (wide ? 64 : 24), paddingBottom: (kb > 0 ? kb : insets.bottom) + 24 }, typing && { paddingTop: insets.top + 64 }]}
          keyboardShouldPersistTaps="handled"
          bounces={false}
        >
          {step === 'welcome' && demoknapp}
          {step !== 'welcome' && (!known || step === 'code') ? (
            <Pressable onPress={() => go(step === 'code' ? 'login' : step === 'login' && !api.defaultUrl() ? 'server' : 'welcome')} style={[s.back, { top: insets.top + 8 }]} accessibilityRole="button" accessibilityLabel="Tilbake">
              <Icon name="back" size={20} />
            </Pressable>
          ) : null}
          {Platform.OS !== 'web' && step !== 'server' ? (
            <Pressable onPress={() => go('server')} style={[s.gear, { top: insets.top + 8 }]} accessibilityRole="button" accessibilityLabel="Serveradresser">
              <Icon name="settings" size={20} />
            </Pressable>
          ) : null}
          {typing && step !== 'welcome' ? null : (
            <View style={[s.hero, wide && { flex: 1 }]}>
              {wide && step === 'welcome' ? velkomsttekst : <Rings size={step === 'welcome' || wide ? ringSize : ringSize * 0.6} />}
            </View>
          )}
          <Animated.View style={[{ width: outerW }, { opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }]}>
            <FjordPanel polstring={polstring}>
              {panel}
              {step !== 'welcome' && step !== 'code' && <>{demoknapp}<DomeneKnapp /></>}
              {LAN_SOK && step !== 'code' ? (
                <Pressable accessibilityRole="button" disabled={busy || finner}
                  onPress={() => router.push('/skjold' as never)} style={s.lokal}>
                  <Icon name="speaker" size={22} color={colors.gold} />
                  <View style={{ flexShrink: 1 }}>
                    <T weight="semibold" size={15}>Styr Skjold lokalt</T>
                    <T size={13} color={colors.textDim}>På samme nett, uten server eller konto</T>
                  </View>
                </Pressable>
              ) : null}
            </FjordPanel>
          </Animated.View>
        </ScrollView>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  lokal: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, paddingVertical: 14, marginTop: 8 },
  passkey: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 50, borderRadius: 25, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' },
  root: { flex: 1, backgroundColor: colors.bgDeep },
  scroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, gap: 8 },
  scrollWide: { flexDirection: 'row', gap: 64, paddingHorizontal: 64, maxWidth: 1200, alignSelf: 'center', width: '100%' },
  hero: { alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', borderWidth: 2 },
  logoGlow: { backgroundColor: '#15111C', shadowColor: colors.accent, shadowOpacity: 0.6, shadowRadius: 40, shadowOffset: { width: 0, height: 0 } },
  slide: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  slideIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', gap: 6, justifyContent: 'center', marginTop: -8 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.25)' },
  dotOn: { width: 18, backgroundColor: colors.text },
  field: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 56, paddingHorizontal: 18, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  fieldFocus: { borderColor: colors.accent, backgroundColor: 'rgba(255,107,90,0.08)' },
  input: { flex: 1, height: '100%', color: colors.text, fontFamily: fonts.semibold, fontSize: 16 },
  primary: { height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  serverChip: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', marginTop: 10, height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.07)', maxWidth: '100%' },
  okDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.ok },
  demo: { width: 'auto', paddingHorizontal: 15, flexDirection: 'row', gap: 7 },
  gear: { position: 'absolute', right: 16, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center', zIndex: 2 },
  scanBox: { gap: 8, padding: 12, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.05)' },
  found: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 42, paddingHorizontal: 12, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.06)' },
  foundOn: { backgroundColor: 'rgba(76,201,140,0.14)' },
  fieldLabel: { marginBottom: -4, marginTop: 4, letterSpacing: 0.6 },
  back: { position: 'absolute', left: 16, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center', zIndex: 2 },
});
