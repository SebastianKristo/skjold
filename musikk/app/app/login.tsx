import { Kontoramme, skrivebord } from '../src/components/Kontoramme';
import { FirstRun, Pil, Topp } from '../src/components/FirstRun';
import { farger, feiltekst, type Farger } from '../src/inngang';
import { innlogging, type Server } from '../src/innlogging';
import { useReducedMotion } from 'react-native-reanimated';
import { FjordValg, fjordBrett } from '../src/components/Fjord';
import { Demo } from '../src/demo/Demo';
import { createContext, useContext, useEffect, useRef, useState, type ComponentProps, type ComponentRef } from 'react';
import { router } from 'expo-router';
import { LAN_SOK } from '../modules/klang-lan';
import { QrLogin } from '../src/components/QrLogin';
import { ActivityIndicator, Animated, AppState, Dimensions, Easing, Keyboard, Platform, ScrollView, StatusBar, StyleSheet, TextInput, View, useColorScheme, useWindowDimensions } from 'react-native';
import { Pressable } from '../src/components/Trykk';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EKSEMPEL_EKSTERN } from '../src/api';
import { ingenMelding } from '../src/finnTjeneste';
import { DEFAULT_LOGO } from '../src/logos';
import { Icon, type IconName } from '../src/components/Icon';
import { Logo, T as Tekst } from '../src/components/ui';
import { colors, fonts } from '../src/theme';
import { APP_NAME } from '../src/brand';
import { oppstart } from '../src/oppstart';
import { AppMark as SkjoldMark } from '../src/components/AppMark';
import { SkjoldEller, SkjoldLoginKnapp } from '../src/components/SkjoldLoginKnapp';

/**
 * Innlogging etter Studio-fasiten (Skjold-OS/Studio/Innlogging.html), bygget i React Native.
 *  1. Velkomst og «Logg inn med Skjold»: src/components/FirstRun.tsx. Godkjennes i Skjold OS med en kode.
 *  2. Server: adressen til Skjold Musikk-serveren, sjekket før du går videre. Skjold Cloud kan også finne den.
 *  3. Logg inn: Skjold-innlogging, brukernavn og passord, passkey og tofaktor.
 * Har appen vært koblet til før, starter den rett på innloggingen.
 */

const title = 'Musikk';
type Step = 'welcome' | 'server' | 'login' | 'code';

// Innloggingen følger systemets lyse eller mørke tema. Resten av appen er mørk.
const Tema = createContext<Farger>(farger(true));
function T(p: ComponentProps<typeof Tekst>) {
  const f = useContext(Tema);
  const c = p.color;
  return <Tekst {...p} color={c === undefined ? f.blekk : c === colors.textDim || c === colors.textFaint ? f.dempet : c} />;
}

function Field({ icon, ...rest }: React.ComponentProps<typeof TextInput> & { icon: IconName }) {
  const [focus, setFocus] = useState(false);
  const f = useContext(Tema);
  return (
    <View style={[s.field, { backgroundColor: f.felt, borderColor: f.kant }, focus && s.fieldFocus]}>
      <Icon name={icon} size={18} color={focus ? colors.accent : f.dempet} />
      <TextInput keyboardAppearance={f.blekk === '#FFFFFF' ? 'dark' : 'light'}
        {...rest}
        onFocus={(e) => { setFocus(true); rest.onFocus?.(e); }}
        onBlur={(e) => { setFocus(false); rest.onBlur?.(e); }}
        placeholderTextColor={f.dempet}
        style={[s.input, { color: f.blekk }]}
      />
    </View>
  );
}

function PrimaryButton({ title, onPress, busy, disabled }: { title: string; onPress: () => void; busy?: boolean; disabled?: boolean }) {
  const f = useContext(Tema);
  return (
    <Pressable onPress={onPress} disabled={disabled || busy} accessibilityRole="button" style={({ pressed }) => [{ opacity: disabled ? (skrivebord ? 0.72 : 0.45) : 1 }, pressed && { transform: [{ scale: 0.98 }] }]}>
      <View style={[s.primary, { backgroundColor: f.knapp }]}>
        <T weight="extrabold" size={17} color={f.knappTekst}>{busy ? 'Et øyeblikk …' : title}</T>
      </View>
    </Pressable>
  );
}


const PASSKEYS = Platform.OS === 'web' && typeof window !== 'undefined' && 'PublicKeyCredential' in window && (window.location?.protocol === 'https:' || window.location?.hostname === 'localhost');

export default function Login() {
  const [demo, visDemo] = useState(false);
  const insets = useSafeAreaInsets();
  const rolig = useReducedMotion();
  const mork = useColorScheme() !== 'light' || skrivebord;
  const f = skrivebord ? { ...farger(true), ark: '#101012', knapp: '#ff7866', felt: '#1a1a1b', kant: '#494448', dempet: '#b3afb1' } : farger(mork);
  const { width, height, fontScale } = useWindowDimensions();
  const { delt: wide, polstring, felt, kant, gap } = fjordBrett(width, height, fontScale);
  const fraEnhet = Platform.OS === 'web' && typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('enhet');
  const lagret = innlogging.lagret();
  const kobleOs = Platform.OS !== 'web' && lagret.skjoldOs;
  const known = (fraEnhet || lagret.kjent) && Boolean(lagret.server) && !kobleOs;
  // Det første skjermbildet endres bare når nettversjonen allerede har en server.
  const direkte = skrivebord && !!lagret.fast;
  const [step, setStep] = useState<Step>(known || direkte ? 'login' : 'welcome');
  const [visning, vis] = useState<'valg' | 'passord' | 'mobil'>('valg');
  const [inngang, setInngang] = useState<'velkomst' | 'valg' | 'adresse'>(kobleOs ? 'valg' : 'velkomst');
  const [url, setUrl] = useState(lagret.server || lagret.fast);
  // To adresser: lokal (hjemme, funnet automatisk) og ekstern (ute, bak Cloudflare).
  const [local, setLocal] = useState(lagret.lokal);
  const [external, setExternal] = useState(lagret.ekstern);
  const [found, setFound] = useState<{ url: string; version?: string }[]>([]);
  const [scanning, setScanning] = useState(false);
  const [sok, setSok] = useState(0);
  const [server, setServer] = useState<Server | null>(known ? { url: lagret.server } : direkte ? { url: lagret.fast } : null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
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
  const afterWelcome = () => (lagret.fast ? (setServer({ url: lagret.fast }), go('login')) : go('server'));

  // Søk etter serveren på hjemmenettet når du kommer til server-steget.
  useEffect(() => {
    if (step !== 'server' || Platform.OS === 'web') return;
    const sig = { cancelled: false };
    setScanning(true);
    innlogging
      .sok((s) => {
        setFound((f) => (f.some((x) => x.url === s.url) ? f : [...f, s]));
        setLocal((cur) => cur || s.url);
      }, sig)
      .finally(() => !sig.cancelled && setScanning(false));
    return () => { sig.cancelled = true; };
  }, [step, sok]);

  const checkServer = async () => {
    setError('');
    setBusy(true);
    try {
      // Appen velger den beste adressen som svarer: lokal, så Tailscale, så ekstern.
      const valgt = Platform.OS === 'web' ? await innlogging.provServer(url) : await innlogging.velgServer(local, external);
      setServer(valgt);
      if (!password) { go('login'); return; }
      if ((await innlogging.passord(valgt.url, username, password)) === 'kode') { setCode(''); go('code'); }
    } catch (e) {
      setError(feiltekst(e));
    } finally {
      setBusy(false);
    }
  };

  // «Logg inn med Skjold»: førstevalget når serveren er koblet til Skjold Cloud med OIDC.
  // Nettleseren: Skjold Cloud sender tilbake til /login?skjold=<engangskode>, som byttes i en innlogging her.
  // Appen (iOS/Android): innloggingen åpnes i en nettleser-økt og kommer tilbake via skjoldklang://skjold-login.
  // Hovedknappen ber alltid om den universelle Skjold-passkeyen (passkey=1); serveren tar bort hintet når det ikke går.
  const [skjoldOn, setSkjoldOn] = useState(false);
  // Appen kan finne en annen adresse som svarer etter at siden er åpnet. Da må innloggingen følge med.
  const brukt = useRef(lagret.server);
  useEffect(() => innlogging.folgServer((ny) => {
    const fra = brukt.current;
    if (!ny || ny === fra) return;
    brukt.current = ny;
    setServer((x) => (x && x.url === fra ? { ...x, url: ny } : x));
  }), []);
  // Var serveren nede da siden ble åpnet, sjekkes «Logg inn med Skjold» på nytt når appen kommer fram igjen.
  const [framme, setFramme] = useState(0);
  useEffect(() => {
    const l = AppState.addEventListener('change', (st) => { if (st === 'active') setFramme((n) => n + 1); });
    return () => l.remove();
  }, []);
  useEffect(() => {
    if (!server) return;
    let alive = true;
    innlogging.skjoldInfo(server.url).then((r) => {
      if (!alive) return;
      setSkjoldOn(r.enabled);
    });
    return () => { alive = false; };
  }, [server?.url, framme]);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const q = new URLSearchParams(window.location.search);
    const one = q.get('skjold');
    const err = q.get('skjold_error');
    if (!one && !err) return;
    window.history.replaceState(null, '', window.location.pathname);
    if (err) { setStep('login'); setError(err); return; }
    setBusy(true);
    innlogging.skjoldSvar(window.location.origin, one!).catch((e: unknown) => { setStep('login'); setError(feiltekst(e)); }).finally(() => setBusy(false));
  }, []);
  const skjoldLogin = async (passkey = Platform.OS === 'ios', metode = '') => {
    if (!server) return;
    if (Platform.OS === 'web') { window.location.href = innlogging.skjoldLenke(server.url, passkey, metode); return; }
    setError('');
    setBusy(true);
    try {
      await innlogging.skjoldPaaServer(server.url, { passkey, metode });
    } catch (e) {
      setError(feiltekst(e));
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
      const svar = await innlogging.finnMedCloud(local, metode);
      if (svar.type === 'avbrutt') return;
      if (svar.type !== 'server') {
        go('server');
        setError(svar.type === 'ingen' ? ingenMelding(APP_NAME) : svar.melding);
        return;
      }
      setExternal(svar.ekstern);
      setServer(svar.server);
      go('login');
      const info = await innlogging.skjoldInfo(svar.server.url);
      if (!info.enabled) { setError(info.reason || '«Logg inn med Skjold» er ikke slått på for denne serveren. Logg inn med brukernavn og passord.'); return; }
      setBusy(true);
      await innlogging.skjoldPaaServer(svar.server.url, { passkey: info.passkey });
    } catch (e) {
      setError(feiltekst(e));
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
      await innlogging.passnokkel(window.location.origin);
    } catch (e) {
      setError(feiltekst(e));
    } finally {
      setBusy(false);
    }
  };

  const submit = async (withCode?: string) => {
    setError('');
    setBusy(true);
    try {
      if ((await innlogging.passord(server?.url ?? url, username, password, withCode)) === 'kode') { setCode(''); go('code'); }
    } catch (e) {
      setError(feiltekst(e));
    } finally {
      setBusy(false);
    }
  };

  const outerW = wide ? felt : Math.min(width - 40, 460);

  // «Bruk lokal server» (Studio): rett til Musikk-serveren uten Skjold-konto. Uten passord går «Koble til» videre til
  // innloggingen, der serverens egne valg står (Skjold-innlogging, passkey og QR-kode).
  const lokalTopp = (
    <View style={{ marginBottom: 4 }}>
      <T weight="extrabold" size={28} style={{ letterSpacing: -1 }}>Bruk lokal server</T>
      <T color={colors.textDim} size={16} style={{ marginTop: 8, lineHeight: 23 }}>Koble rett til {title}-serveren din, uten Skjold-konto.</T>
    </View>
  );
  const tilCloud = (
    <Pressable onPress={() => { setInngang('adresse'); go('welcome'); }} disabled={busy} accessibilityRole="button" style={s.lenke}>
      <T size={15} weight="semibold">Tilbake til Skjold Cloud</T>
    </Pressable>
  );
  const serverStep = Platform.OS === 'web' ? (
    <View style={{ gap: 14 }}>
      {lokalTopp}
      <T size={14} weight="semibold">Serveradresse</T>
      <Field icon="globe" value={url} onChangeText={setUrl} placeholder="musikk.eksempel.no" autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="next" autoFocus={!url} accessibilityLabel="Serveradresse" />
      <Field icon="person" value={username} onChangeText={setUsername} placeholder="Brukernavn" autoCapitalize="none" autoCorrect={false} textContentType="username" autoComplete="username" returnKeyType="next" accessibilityLabel="Brukernavn" />
      <Field icon="lock" value={password} onChangeText={setPassword} placeholder="Passord" secureTextEntry textContentType="password" autoComplete="password" returnKeyType="go" onSubmitEditing={checkServer} accessibilityLabel="Passord" />
      {error ? <T color={colors.danger} size={13}>{error}</T> : null}
      <PrimaryButton title="Koble til" onPress={checkServer} busy={busy} disabled={!url.trim()} />
      {tilCloud}
    </View>
  ) : (
    <View style={{ gap: 12 }}>
      {lokalTopp}
      <View style={[s.scanBox, { backgroundColor: f.pille }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {scanning ? <ActivityIndicator size="small" color={colors.gold} /> : <Icon name={found.length ? 'check' : 'home'} size={16} color={found.length ? colors.ok : f.dempet} />}
          <T size={13} weight="semibold" color={colors.textDim}>
            {scanning ? 'Søker i hjemmet ditt …' : found.length ? `Fant ${found.length === 1 ? 'serveren' : `${found.length} servere`} på hjemmenettet` : 'Fant ingen server på hjemmenettet'}
          </T>
        </View>
        {found.map((funn) => (
          <Pressable key={funn.url} onPress={() => setLocal(funn.url)} style={[s.found, { backgroundColor: f.pille }, local === funn.url && s.foundOn]} accessibilityRole="radio" accessibilityState={{ checked: local === funn.url }}>
            <SkjoldMark size={12} />
            <T size={14} weight="semibold" style={{ flex: 1 }} numberOfLines={1}>{funn.url.replace(/^https?:\/\//, '')}</T>
            {funn.version ? <T size={12} color={colors.textFaint}>v{funn.version}</T> : null}
            {local === funn.url ? <Icon name="check" size={16} color={colors.ok} strokeWidth={2.6} /> : null}
          </Pressable>
        ))}
      </View>
      <T size={14} weight="semibold">Serveradresse hjemme</T>
      <Field icon="home" value={local} onChangeText={setLocal} placeholder="http://musikk.local:4747" autoCapitalize="none" autoCorrect={false} keyboardType="url" accessibilityLabel="Serveradresse hjemme" />
      <T size={14} weight="semibold">Serveradresse ute</T>
      <Field icon="globe" value={external} onChangeText={setExternal} placeholder={EKSEMPEL_EKSTERN} autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="next" accessibilityLabel="Serveradresse ute" />
      <Field icon="person" value={username} onChangeText={setUsername} placeholder="Brukernavn" autoCapitalize="none" autoCorrect={false} textContentType="username" autoComplete="username" returnKeyType="next" accessibilityLabel="Brukernavn" />
      <Field icon="lock" value={password} onChangeText={setPassword} placeholder="Passord" secureTextEntry textContentType="password" autoComplete="password" returnKeyType="go" onSubmitEditing={checkServer} accessibilityLabel="Passord" />
      {error ? <T color={colors.danger} size={13}>{error}</T> : null}
      <PrimaryButton title="Koble til" onPress={checkServer} busy={busy} disabled={!local.trim() && !external.trim()} />
      <Pressable onPress={() => { setFound([]); setSok((n) => n + 1); }} disabled={busy || scanning} accessibilityRole="button" style={s.lenke}>
        <T size={15} weight="semibold">Finn server automatisk</T>
      </Pressable>
      <Pressable onPress={() => void finnSkjold()} disabled={busy || finner} accessibilityRole="button" style={s.lenke}>
        <T size={15} weight="semibold">{finner ? 'Spør Skjold Cloud …' : 'Finn server med Skjold Cloud'}</T>
      </Pressable>
      {tilCloud}
    </View>
  );

  // Nettversjonen står alt på Musikk-serveren. Der er dette siden «Bruk lokal server», uten adressefelt.
  const paaServeren = Platform.OS === 'web' && !!lagret.fast;
  const valg = skrivebord && skjoldOn && visning === 'valg';
  const mobil = skrivebord && visning === 'mobil';
  // Et sent svar om Skjold skal ikke fjerne et lokalt felt med fokus.
  const beholdFelt = () => { if (skrivebord) vis('passord'); };
  // En feil hører til måten den oppsto på, og følger ikke med til neste.
  const bytt = (v: typeof visning) => { setError(''); vis(v); };
  const passord = !skrivebord || (!mobil && !valg);
  const loginStep = (
    <View style={{ gap: skrivebord ? (height <= 700 ? 7 : 11) : 14 }}>
      <View style={{ marginBottom: 6 }}>
        <T weight="extrabold" size={skrivebord ? (height <= 700 ? 28 : 36) : paaServeren ? 28 : 32} style={{ letterSpacing: -1 }}>{skrivebord ? (mobil ? 'Bruk mobilen' : passord && skjoldOn ? 'Lokal konto' : 'Logg inn') : paaServeren ? 'Bruk lokal server' : 'Logg inn'}</T>
        {paaServeren && !skrivebord ? <T color={colors.textDim} size={16} style={{ marginTop: 8, lineHeight: 23 }}>Koble rett til {title}-serveren din, uten Skjold-konto.</T> : null}
        {server ? (
          <Pressable onPress={() => go('server')} style={[s.serverChip, { backgroundColor: f.pille }]} accessibilityRole="button" accessibilityLabel="Bytt server">
            <View style={s.okDot} />
            <T size={13} weight="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>{server.url.replace(/^https?:\/\//, '')}</T>
            {server.version ? <T size={12} color={colors.textFaint}>v{server.version}</T> : null}
            {!lagret.fast ? <T size={12} weight="bold" color={colors.accent}>Bytt</T> : null}
          </Pressable>
        ) : null}
      </View>
      {skjoldOn && (!skrivebord || valg) ? (
        <>
          {/* Én hovedknapp: den ber alltid om den universelle Skjold-passkeyen (login_hint=passkey). Er du alt logget */}
          {/* inn hos Skjold Cloud, kommer du rett inn; ellers spør Skjold Cloud om passkeyen (og viser de andre valgene). */}
            <>
          <SkjoldLoginKnapp onPress={() => void skjoldLogin()} deaktivert={busy} hint="Med Skjold-passkeyen din, eller rett inn hvis du alt er logget inn hos Skjold" />
          {skrivebord ? <div className="fp-metoder"><FjordValg velg={m => void skjoldLogin(m === 'passkey', m)} opptatt={busy} /></div> : <FjordValg velg={m => void skjoldLogin(m === 'passkey', m)} opptatt={busy} />}
            </>
          <SkjoldEller tekst={skrivebord ? 'eller' : undefined} gap={14} farge={colors.textFaint} />
        </>
      ) : null}
      {valg && <button className="fp-valg" disabled={busy} onClick={() => bytt('passord')}>
        <Icon name="person" size={17} />Brukernavn og passord
      </button>}
      {passord && <>
      <Field
        icon="person"
        onFocus={beholdFelt}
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
        onFocus={beholdFelt}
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
      </>}
      {error ? <T color={colors.danger} size={13}>{error}</T> : null}
      {passord && (skjoldOn ? (
        <>
          <PrimaryButton title="Logg inn" onPress={() => submit()} busy={busy} disabled={!password} />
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
            <Pressable onPress={passkey} disabled={busy} style={({ pressed }) => [s.passkey, { borderColor: f.kant }, pressed && { opacity: 0.7 }]} accessibilityRole="button">
              <Icon name="lock" size={18} color={f.blekk} />
              <T weight="bold" size={15}>Logg inn med passkey</T>
            </Pressable>
          ) : null}
        </>
      ))}
      {skrivebord && server && !mobil && <button className="fp-valg" disabled={busy} onClick={() => bytt('mobil')}>
        <Icon name="phone" size={17} />Logg inn med mobilen
      </button>}
      {mobil && server && <div className="fp-qr-aktiv">
        <QrLogin key={server.url} size={width < 940 ? 116 : 152} serverUrl={server.url} />
      </div>}
      {passord && <T size={12} color={colors.textFaint} style={{ textAlign: 'center', marginTop: 4 }}>
        Brukere lages av den som eier serveren, under Innstillinger → Brukere.
      </T>}
      {skrivebord && (mobil || (passord && skjoldOn)) && (
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => bytt('valg')} style={s.lenke}>
          <T size={14} color={f.dempet}>Tilbake til innlogging</T>
        </Pressable>
      )}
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
      Keyboard.scheduleLayoutAnimation(e);
      if (Platform.OS !== 'ios') setTimeout(() => {
        const field = TextInput.State.currentlyFocusedInput();
        if (field) scrollRef.current?.scrollResponderScrollNativeHandleToKeyboard(field, 20, true);
      }, 120);
    });
    const b = Keyboard.addListener(hideEv, () => { setKb(0); setKbOpen(false); });
    return () => { a.remove(); b.remove(); };
  }, []);
  const typing = kbOpen && !wide;

  // Velkomsten (FirstRun) melder fra selv, når den har lest domenet.
  useEffect(() => { if (step !== 'welcome') oppstart.meldKlar(); }, [step]);

  if (demo) return <Demo avslutt={() => visDemo(false)} />;
  if (step === 'welcome') {
    return <FirstRun name="Musikk" start={inngang} utlopt={kobleOs && lagret.utlopt} done={() => router.replace("/")} login={afterWelcome} lokal={LAN_SOK ? () => router.push('/skjold' as never) : undefined} />;
  }
  const panel = step === 'server' ? serverStep : step === 'code' ? codeStep : loginStep;
  const tilbake = !known || step === 'code';

  // Samme ramme som velkomsten (Studio: Innlogging.html). Toppen går ut under statusfeltet.
  return (
    <Tema.Provider value={f}>
    <View style={[s.root, { backgroundColor: f.ark }]}>
      <StatusBar barStyle="light-content" />
      <ScrollView
        ref={scrollRef}
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{ flexGrow: 1, paddingBottom: skrivebord ? 0 : (Platform.OS !== 'ios' && kb > 0 ? kb : insets.bottom) + 24 }}
        keyboardShouldPersistTaps="handled"
        bounces={false}
      >
        {skrivebord ? null : typing ? <View style={{ height: insets.top + 12 }} /> : (
          <View style={wide ? { width: outerW, alignSelf: 'center', marginTop: insets.top + 24, borderRadius: 36, overflow: 'hidden' } : undefined}>
            <Topp hoyde={wide ? 190 : insets.top + (height < 620 ? 120 : 190)} bredde={wide ? outerW : width} topp={wide ? 0 : insets.top} lav rolig={rolig}
              // Demo står på velkomsten. Går nettversjonen rett hit (lagret server), står den her. iPhone og iPad har en lenke nederst.
              demo={known && Platform.OS === 'web' ? () => { Keyboard.dismiss(); void innlogging.demo().catch(() => visDemo(true)); } : undefined} opptatt={busy || finner} />
          </View>
        )}
        <Kontoramme opptatt={busy || finner}
          aktiv={step === 'server' ? 'server' : 'login'}
          server={step !== 'code' ? () => go('server') : undefined}
          login={() => { bytt('valg'); if (step !== 'login') go('login'); }}
          meny={step !== 'code' ? () => { setInngang('valg'); go('welcome'); } : undefined}
          lokal={LAN_SOK && step !== 'code' ? () => router.push('/skjold' as never) : undefined}
          demo={step !== 'code' ? () => { Keyboard.dismiss(); void innlogging.demo().catch(() => visDemo(true)); } : undefined}>
        <Animated.View style={[skrivebord ? { gap: 14 } : { width: outerW, alignSelf: 'center', paddingHorizontal: wide ? 0 : 4, paddingTop: 22, gap: 14 }, { opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }]}>
          {(!skrivebord || step === 'code') && <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            {tilbake ? (
              <Pressable onPress={() => go(step === 'code' ? 'login' : step === 'login' && !lagret.fast ? 'server' : 'welcome')} style={[s.pille, { borderColor: f.kant, backgroundColor: f.pille }]} accessibilityRole="button">
                <Pil farge={f.blekk} venstre />
                <T weight="semibold" size={15}>Tilbake</T>
              </Pressable>
            ) : <View />}
            {Platform.OS !== 'web' && step !== 'server' ? (
              <Pressable onPress={() => go('server')} style={[s.pille, { borderColor: f.kant, backgroundColor: f.pille }]} accessibilityRole="button" accessibilityLabel="Serveradresser">
                <Icon name="settings" size={18} color={f.blekk} />
                <T weight="semibold" size={15}>Server</T>
              </Pressable>
            ) : null}
          </View>}
          {panel}
          {known && innlogging.kanUtenServer && step === 'login' ? (
            <Pressable onPress={() => { Keyboard.dismiss(); void innlogging.utenServer().catch(() => setError('Kunne ikke lagre valget. Prøv igjen.')); }} disabled={busy} accessibilityRole="button" style={s.lenke}>
              <T size={15} weight="semibold">Bruk uten server</T>
            </Pressable>
          ) : null}
          {known && Platform.OS === 'ios' && step === 'login' ? (
            <Pressable onPress={() => { Keyboard.dismiss(); void innlogging.demo().catch(() => visDemo(true)); }} disabled={busy} accessibilityRole="button" style={s.lenke}>
              <T size={14} color={f.dempet}>Prøv demo</T>
            </Pressable>
          ) : null}
          {!skrivebord && LAN_SOK && step !== 'code' ? (
            <Pressable accessibilityRole="button" disabled={busy || finner}
              onPress={() => router.push('/skjold' as never)} style={s.lokal}>
              <Icon name="speaker" size={22} color={colors.gold} />
              <View style={{ flexShrink: 1 }}>
                <T weight="semibold" size={15}>Styr Skjold lokalt</T>
                <T size={13} color={colors.textDim}>På samme nett, uten server eller konto</T>
              </View>
            </Pressable>
          ) : null}
        </Animated.View>
        </Kontoramme>
      </ScrollView>
    </View>
    </Tema.Provider>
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
  primary: { backgroundColor: '#fff', height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  serverChip: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', marginTop: 10, height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.07)', maxWidth: '100%' },
  okDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.ok },
  demo: { width: 'auto', paddingHorizontal: 15, flexDirection: 'row', gap: 7 },
  gear: { position: 'absolute', right: 16, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center', zIndex: 2 },
  scanBox: { gap: 8, padding: 12, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.05)' },
  found: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 42, paddingHorizontal: 12, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.06)' },
  foundOn: { backgroundColor: 'rgba(76,201,140,0.14)' },
  fieldLabel: { marginBottom: -4, marginTop: 4, letterSpacing: 0.6 },
  lenke: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  pille: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1 },
  back: { position: 'absolute', left: 16, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center', zIndex: 2 },
});
