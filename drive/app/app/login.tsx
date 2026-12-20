import { FjordValg } from '../src/components/Fjord';
import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { api, normalizeUrl, trengerTofaktor } from '../src/api';
import { finnMedSkjold, loginWithSkjold } from '../src/skjoldLogin';
import { ingenMelding } from '../src/finnTjeneste';
import { useServerSok } from '../src/oppsett/adresser';
import { REller, REtikett, RFeil, RFelt, RKnapp, RLaster, RSok, RServerBrikke, RTittel, RadarSkjerm } from '../src/oppsett/radar';

type Step = 'finding' | 'checking' | 'server' | 'login' | 'kode' | 'setup';

/** Aksenten til Skjold Drive (korall). */
const AKSENT = '#e0705a';
const PORT = 8484;
const erLokal = (u: string) => /^(https?:\/\/)?(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)|\.local\b/i.test(u.trim());

/**
 * Oppsett og innlogging i radar-stilen (som de andre Skjold-appene):
 *  1. «Finn serveren din»: lokal adresse (hjemme) og ekstern adresse (ute), og søk på hjemmenettet.
 *  2. «Logg inn»: serverbrikken, «Logg inn med Skjold» først, så brukernavn og passord.
 * Er serveren ny (needsAdmin), lages administratoren her.
 * «Logg inn med Skjold» uten lagret adresse: Skjold Cloud finner serveren på kontoen (src/finnTjeneste.ts).
 */
export default function Login() {
  const web = Platform.OS === 'web';
  const params = useLocalSearchParams<{ skjold?: string; metode?: string }>();
  const wantSkjold = params.skjold === '1';
  const autoTried = useRef(false);
  const [url, setUrl] = useState(api.serverUrl || api.defaultUrl());
  const [step, setStep] = useState<Step>(url ? 'checking' : wantSkjold && !web ? 'finding' : 'server');
  // To adresser til samme server. Har appen bare én fra før, legges den der den hører hjemme.
  const [local, setLocal] = useState(api.localUrl || (erLokal(url) ? url : ''));
  const [external, setExternal] = useState(api.externalUrl || (url && !erLokal(url) ? url : ''));
  const [version, setVersion] = useState<string | undefined>();
  const [skjold, setSkjold] = useState(false);
  const [login, setLogin] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  /** Tofaktor: koden fra autentiseringsappen (eller en reservekode). */
  const [kode, setKode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Søk etter Skjold Drive på hjemmenettet mens du står på «Finn serveren din». Det første treffet fyller den lokale adressen.
  const { soker, funnet } = useServerSok(step === 'server', {
    port: PORT,
    navn: ['skjold-drive.local', 'drive.local', 'skjold.local'],
    prov: (u, ms) => api.probe(u, ms),
  }, (f) => setLocal((cur) => cur || f.url));

  const check = async (u: string, viaCloud = false) => {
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
      // Fra «Logg inn med Skjold» på velkomstskjermen: gå rett videre til Skjold når serveren har det.
      if (wantSkjold && info.skjold.login && !st.needsAdmin && !autoTried.current) {
        autoTried.current = true;
        // Etter servervalg har Cloud allerede håndtert metode og eventuelt passordbytte.
        const metode = viaCloud ? undefined : params.metode;
        // Behold fjorden helt til økten er lagret. Vis skjemaet bare ved avbrudd eller feil.
        setStep('checking');
        try {
          if (await loginWithSkjold(base, metode === 'passkey', metode) === 'ok') return;
        } catch (e) {
          setError((e as Error).message);
        }
      }
      setStep(st.needsAdmin ? 'setup' : 'login');
    } catch (e) {
      setError((e as Error).message);
      setStep('server');
    } finally {
      setBusy(false);
    }
  };

  // «Logg inn med Skjold» uten adresse: spør Skjold Cloud hvilken Drive kontoen har, og fortsett rett i innloggingen.
  // Adressen fra Cloud er den eksterne (ute); den lokale kan legges til senere.
  const find = async () => {
    setError('');
    try {
      const svar = await finnMedSkjold('drive', params.metode);
      if (svar.type === 'innlogget') return;
      if (svar.type === 'server') {
        setExternal(svar.server);
        await api.setAddresses(local, svar.server);
        setStep('checking');
        await check(svar.server, true);
        return;
      }
      if (svar.type === 'avbrutt') {
        if (router.canGoBack()) { router.back(); return; }
      } else {
        setError(svar.type === 'ingen' ? ingenMelding('Skjold Drive') : svar.melding);
      }
    } catch (e) {
      setError((e as Error).message);
    }
    setStep('server');
  };

  useEffect(() => {
    if (step === 'checking') void check(url);
    else if (step === 'finding') void find();
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, []);

  // Telefon og nettbrett: hjemme brukes den lokale adressen, ellers den eksterne. Appen bytter selv senere (api.pickAddress).
  const fortsett = async () => {
    if (web) { void check(url); return; }
    setError('');
    if (!local.trim() && !external.trim()) { setError('Skriv inn en adresse.'); return; }
    setBusy(true);
    const home = local.trim() ? await api.probe(local, 2500) : null;
    await api.setAddresses(local, external);
    setBusy(false);
    // Svarer ingen av dem, viser sjekken feilen fra den eksterne (eller den lokale, hvis det bare er den).
    void check(home?.url ?? (external.trim() || local));
  };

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
  const doLogin = () => void run(async () => {
    try {
      await api.login(url, login, password, step === 'kode' ? kode : undefined);
    } catch (e) {
      // Riktig passord, men serveren vil ha koden fra autentiseringsappen.
      if (trengerTofaktor(e)) {
        if (step === 'kode') { setKode(''); throw e; }
        setKode('');
        setStep('kode');
        return;
      }
      throw e;
    }
  });
  const toServer = () => { setError(''); setStep('server'); };

  const chip = <RServerBrikke adresse={url} versjon={version} onBytt={toServer} aksent={AKSENT} />;

  let panel: React.ReactNode;
  if (step === 'finding') {
    panel = <RLaster tekst="Finner serveren din hos Skjold …" />;
  } else if (step === 'checking') {
    panel = <RLaster tekst={wantSkjold ? 'Logger inn med Skjold …' : 'Kobler til serveren …'} />;
  } else if (step === 'server') {
    panel = web ? (
      <View style={{ gap: 12 }}>
        <RTittel tittel="Finn serveren din" undertittel={wantSkjold ? 'Skjold-innloggingen går via din egen server. Skriv adressen til Skjold Drive først.' : 'Adressen til Skjold Drive-serveren.'} />
        <RFelt aksent={AKSENT} ikon="globe" value={url} onChangeText={(v) => { setUrl(v); setError(''); }} feil={!!error} placeholder="drive.eksempel.no" autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="next" onSubmitEditing={() => void check(url)} autoFocus={!url} accessibilityLabel="Serveradresse" />
        <RFeil melding={error} />
        <RKnapp aksent={AKSENT} tittel="Fortsett" onPress={() => void check(url)} opptatt={busy} deaktivert={!url.trim()} />
      </View>
    ) : (
      <View style={{ gap: 12 }}>
        <RTittel tittel="Finn serveren din" undertittel={wantSkjold ? 'Skjold-innloggingen går via din egen server. Finn Skjold Drive først.' : 'Hjemme bruker appen den lokale adressen, ute den eksterne. Den bytter selv.'} />
        <RSok soker={soker} funnet={funnet} valgt={normalizeUrl(local)} onVelg={(u) => { setLocal(u); setError(''); }} aksent={AKSENT} />
        <REtikett>Lokal adresse (hjemme)</REtikett>
        <RFelt aksent={AKSENT} ikon="home" value={local} onChangeText={(v) => { setLocal(v); setError(''); }} feil={!!error} placeholder={`192.168.1.20:${PORT}`} autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="next" accessibilityLabel="Lokal adresse (hjemme)" />
        <REtikett>Ekstern adresse (ute)</REtikett>
        <RFelt aksent={AKSENT} ikon="globe" value={external} onChangeText={(v) => { setExternal(v); setError(''); }} feil={!!error} placeholder="drive.eksempel.no" autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="go" onSubmitEditing={() => void fortsett()} accessibilityLabel="Ekstern adresse (ute)" />
        <RFeil melding={error} />
        <RKnapp aksent={AKSENT} tittel="Fortsett" onPress={() => void fortsett()} opptatt={busy} deaktivert={!local.trim() && !external.trim()} />
      </View>
    );
  } else if (step === 'setup') {
    panel = (
      <View style={{ gap: 12 }}>
        <View>
          <RTittel tittel="Lag administratoren" undertittel="Serveren er ny. Den første kontoen blir administrator." />
          {chip}
        </View>
        <RFelt aksent={AKSENT} ikon="person" value={login} onChangeText={setLogin} placeholder="Brukernavn" autoCapitalize="none" autoCorrect={false} textContentType="username" accessibilityLabel="Brukernavn" />
        <RFelt aksent={AKSENT} ikon="mail" value={email} onChangeText={setEmail} placeholder="deg@eksempel.no" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="emailAddress" accessibilityLabel="E-post" />
        <RFelt aksent={AKSENT} ikon="lock" passord value={password} onChangeText={setPassword} placeholder="Passord (minst 8 tegn)" textContentType="newPassword" accessibilityLabel="Passord" />
        <RFelt aksent={AKSENT} ikon="lock" passord value={password2} onChangeText={setPassword2} placeholder="Gjenta passordet" onSubmitEditing={setup} textContentType="newPassword" accessibilityLabel="Gjenta passordet" />
        <RFeil melding={error} />
        <RKnapp aksent={AKSENT} tittel="Lag administrator og logg inn" onPress={setup} opptatt={busy} deaktivert={!login.trim() || !password} />
      </View>
    );
  } else if (step === 'kode') {
    panel = (
      <View style={{ gap: 12 }}>
        <View>
          <RTittel tittel="Skriv inn koden" undertittel="Den sekssifrede koden fra autentiseringsappen. Har du ikke telefonen, bruk en reservekode." />
          {chip}
        </View>
        <RFelt aksent={AKSENT} ikon="key" value={kode} onChangeText={(v) => { setKode(v); setError(''); }} feil={!!error} placeholder="123456" autoCapitalize="none" autoCorrect={false} keyboardType="default" textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={12} returnKeyType="go" onSubmitEditing={doLogin} autoFocus accessibilityLabel="Kode fra autentiseringsappen" />
        <RFeil melding={error} />
        <RKnapp aksent={AKSENT} tittel="Logg inn" onPress={doLogin} opptatt={busy} deaktivert={!kode.trim()} />
      </View>
    );
  } else {
    panel = (
      <View style={{ gap: 12 }}>
        <View>
          <RTittel tittel="Logg inn" />
          {chip}
        </View>
        {skjold ? (
          <>
            <>
            <RKnapp aksent={AKSENT} variant="skjold" tittel="Logg inn med Skjold" onPress={() => void run(() => loginWithSkjold(url))} opptatt={busy} hint="Med Skjold-passkeyen din, eller rett inn hvis du alt er logget inn hos Skjold" />
            <FjordValg velg={m => void run(() => loginWithSkjold(url, m === 'passkey', m))} opptatt={busy} />
            </>
            <REller />
          </>
        ) : null}
        <RFelt aksent={AKSENT} ikon="person" value={login} onChangeText={setLogin} feil={!!error} placeholder="Brukernavn eller e-post" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="username" autoComplete="username" returnKeyType="next" accessibilityLabel="Brukernavn eller e-post" />
        <RFelt aksent={AKSENT} ikon="lock" passord value={password} onChangeText={setPassword} feil={!!error} placeholder="Passord" textContentType="password" autoComplete="password" returnKeyType="go" onSubmitEditing={doLogin} accessibilityLabel="Passord" />
        <RFeil melding={error} />
        <RKnapp aksent={AKSENT} variant={skjold ? 'sekundaer' : 'hoved'} tittel="Logg inn" onPress={doLogin} opptatt={busy} deaktivert={!login.trim() || !password} />
      </View>
    );
  }

  const back = () => {
    setError('');
    if (step === 'kode') { setKode(''); setStep('login'); return; }
    if (step === 'login' || step === 'setup') { setStep('server'); return; }
    if (router.canGoBack()) router.back(); else router.replace('/velkommen');
  };
  return (
    <>
      <StatusBar style="light" />
      <RadarSkjerm aksent={AKSENT} tilbake={back}>{panel}</RadarSkjerm>
    </>
  );
}
