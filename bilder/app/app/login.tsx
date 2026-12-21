import { DomeneKnapp } from '../src/Installasjon';
import { DemoMeny } from '../src/DemoMeny';
import { FjordValg } from '../src/components/Fjord';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { api, normalizeUrl, trengerKode } from '../src/api';
import { GlemtPassord } from '../src/components/GlemtPassord';
import { glemtTilgjengelig } from '../src/glemt';
import { erLokalUrl } from '../src/backup/nett';
import { manuellLokal, settManuellLokal } from '../src/lokal';
import { hentMedFrist, useServerSok } from '../src/oppsett/adresser';
import { REller, REtikett, RFeil, RFelt, RKnapp, RLaster, RSok, RServerBrikke, RT, RTittel, RadarSkjerm } from '../src/oppsett/radar';
import { finnMedSkjold, loginWithSkjold } from '../src/skjoldLogin';
import { ingenMelding } from '../src/finnTjeneste';
import { colors } from '../src/theme';

type Step = 'checking' | 'server' | 'login' | 'setup';

/** Aksenten til Skjold Bilder (samme som resten av appen). */
const AKSENT = colors.accent;
const PORT = 2283;

/** Svarer Skjold Bilder på adressen? (/api/health med server_id; brukes av søket på hjemmenettet.) */
async function prov(url: string, ms: number) {
  const u = normalizeUrl(url);
  const j = await hentMedFrist<{ ok?: boolean; version?: string; server_id?: string | null }>(`${u}/api/health`, ms);
  return j && j.ok !== false && 'server_id' in j ? { url: u, versjon: j.version } : null;
}

async function egenIp(): Promise<string | null> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Network = require('expo-network') as typeof import('expo-network');
  return Network.getIpAddressAsync();
}

/**
 * Oppsett og innlogging i radar-stilen (som de andre Skjold-appene):
 *  1. «Finn serveren din»: lokal adresse (hjemme) og ekstern adresse (ute), og søk på hjemmenettet.
 *     Den eksterne blir serveradressen. Hjemme bytter appen selv til den lokale (src/lokal.ts).
 *  2. «Logg inn»: serverbrikken, «Logg inn med Skjold» først, så e-post og passord.
 * Sier serveren at den ikke har noen administrator ennå (needsAdmin), lages den første her.
 * «Logg inn med Skjold» på «Finn serveren din»: Skjold Cloud finner serveren på kontoen (src/finnTjeneste.ts), og
 * appen går rett videre til Skjold-innloggingen.
 */
export default function Login() {
  const web = Platform.OS === 'web';
  const [url, setUrl] = useState(api.serverUrl || api.defaultUrl());
  const [step, setStep] = useState<Step>(url ? 'checking' : 'server');
  const [local, setLocal] = useState(url && erLokalUrl(url) ? url : '');
  const [external, setExternal] = useState(url && !erLokalUrl(url) ? url : '');
  const [version, setVersion] = useState<string | undefined>();
  const [skjold, setSkjold] = useState(true);
  const [glemt, setGlemt] = useState(false);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  // Tofaktor: trinn to, koden fra autentiseringsappen (eller en reservekode).
  const [kodeSteg, setKodeSteg] = useState(false);
  const [kode, setKode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [finner, setFinner] = useState(false);

  // Den lokale adressen fra forrige oppsett.
  useEffect(() => { if (!web) void manuellLokal().then((m) => { if (m) setLocal((cur) => cur || m); }); }, [web]);

  // Søk etter Skjold Bilder på hjemmenettet mens du står på «Finn serveren din».
  const { soker, funnet } = useServerSok(step === 'server', { port: PORT, navn: ['skjold-bilder.local', 'bilder.local', 'skjold.local'], prov, egenIp },
    (f) => setLocal((cur) => cur || f.url));

  const check = async (u: string, medSkjold = false) => {
    setError('');
    setBusy(true);
    let videre = false;
    try {
      const base = normalizeUrl(u);
      const h = await api.health(base);
      setVersion(h.version);
      const st = await api.setupStatus(base).catch(() => ({ needsAdmin: false, skjold: true, passkey: false }));
      setSkjold(st.skjold);
      setGlemt(await glemtTilgjengelig(base));
      setUrl(base);
      setStep(st.needsAdmin ? 'setup' : 'login');
      videre = medSkjold && st.skjold && !st.needsAdmin;
    } catch (e) {
      setError((e as Error).message);
      setStep('server');
    } finally {
      setBusy(false);
    }
    // Fra «Logg inn med Skjold» uten adresse: økten hos Skjold Cloud finnes alt, så dette steget går av seg selv.
    if (videre) await withSkjold(true);
  };

  // «Logg inn med Skjold» uten adresse: spør Skjold Cloud hvilken Skjold Bilder kontoen har. Adressen fra Cloud er
  // den eksterne (ute); den lokale kan du fortsatt skrive inn.
  const finn = async (metode?: string) => {
    setError('');
    setFinner(true);
    try {
      const svar = await finnMedSkjold('bilder', metode);
      if (svar.type === 'innlogget') return;
      if (svar.type === 'server') {
        setExternal(svar.server);
        await check(svar.server, true);
      } else if (svar.type === 'ingen') {
        setError(ingenMelding('Skjold Bilder'));
      } else if (svar.type === 'feil') {
        setError(svar.melding);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setFinner(false);
    }
  };

  useEffect(() => { if (step === 'checking') void check(url); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  // Telefon og nettbrett: den eksterne adressen er serveradressen (virker overalt). Svarer den ikke (f.eks. uten
  // internett hjemme), logger du inn via den lokale. Den lokale lagres og brukes hjemme.
  const fortsett = async () => {
    if (web) { void check(url); return; }
    setError('');
    if (!local.trim() && !external.trim()) { setError('Skriv inn en adresse.'); return; }
    setBusy(true);
    await settManuellLokal(local.trim() ? normalizeUrl(local) : '');
    let base = external.trim() || local.trim();
    if (external.trim() && local.trim()) {
      const ute = await api.health(normalizeUrl(external)).catch(() => null);
      if (!ute) base = local.trim();
    }
    setBusy(false);
    void check(base);
  };

  const login = async () => {
    setError('');
    setBusy(true);
    try {
      await api.login(url, email, password, kodeSteg ? kode : undefined);
    } catch (e) {
      if (trengerKode(e) && !kodeSteg) { setKodeSteg(true); setKode(''); } else setError((e as Error).message);
    } finally { setBusy(false); }
  };

  const withSkjold = async (medPasskey = false, metode = '') => {
    setError('');
    setBusy(true);
    try { await loginWithSkjold(url, medPasskey, metode); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const setup = async () => {
    setError('');
    if (password.length < 8) { setError('Passordet må ha minst 8 tegn.'); return; }
    if (password !== password2) { setError('Passordene er ikke like.'); return; }
    setBusy(true);
    try { await api.createAdmin(url, { email: email.trim(), name: name.trim(), password }); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const toServer = () => { setError(''); setStep('server'); };
  const chip = <RServerBrikke adresse={url} versjon={version} onBytt={toServer} aksent={AKSENT} />;

  let panel: React.ReactNode;
  if (step === 'checking') {
    panel = <RLaster tekst="Kobler til serveren …" />;
  } else if (step === 'server') {
    panel = web ? (
      <View style={{ gap: 12 }}>
        <RTittel tittel="Finn serveren din" undertittel="Adressen til Skjold Bilder-serveren." />
        <RFelt aksent={AKSENT} ikon="globe" value={url} onChangeText={(v) => { setUrl(v); setError(''); }} feil={!!error} placeholder="bilder.eksempel.no" autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="next" onSubmitEditing={() => void check(url)} autoFocus={!url} accessibilityLabel="Serveradresse" />
        <RFeil melding={error} />
        <RKnapp aksent={AKSENT} tittel="Fortsett" onPress={() => void check(url)} opptatt={busy} deaktivert={!url.trim()} />
      </View>
    ) : (
      <View style={{ gap: 12 }}>
        <RTittel tittel="Finn serveren din" undertittel="Hjemme bruker appen den lokale adressen, ute den eksterne. Den bytter selv." />
        <RKnapp aksent={AKSENT} variant="skjold" tittel="Logg inn med Skjold" onPress={() => void finn()} opptatt={finner} deaktivert={busy} hint="Skjold finner serveren din. Er den ikke koblet til Skjold, skriv adressen under." />
        <FjordValg velg={m => void finn(m)} opptatt={busy || finner} />
        <REller tekst="eller skriv adressen" />
        <RSok soker={soker} funnet={funnet} valgt={normalizeUrl(local)} onVelg={(u) => { setLocal(u); setError(''); }} aksent={AKSENT} />
        <REtikett>Lokal adresse (hjemme)</REtikett>
        <RFelt aksent={AKSENT} ikon="home" value={local} onChangeText={(v) => { setLocal(v); setError(''); }} feil={!!error} placeholder={`192.168.1.20:${PORT}`} autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="next" accessibilityLabel="Lokal adresse (hjemme)" />
        <REtikett>Ekstern adresse (ute)</REtikett>
        <RFelt aksent={AKSENT} ikon="globe" value={external} onChangeText={(v) => { setExternal(v); setError(''); }} feil={!!error} placeholder="bilder.eksempel.no" autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="go" onSubmitEditing={() => void fortsett()} accessibilityLabel="Ekstern adresse (ute)" />
        <RFeil melding={error} />
        <RKnapp aksent={AKSENT} tittel="Fortsett" onPress={() => void fortsett()} opptatt={busy} deaktivert={!local.trim() && !external.trim()} />
      </View>
    );
  } else if (step === 'setup') {
    panel = (
      <View style={{ gap: 12 }}>
        <View>
          <RTittel tittel="Lag administratoren" undertittel="Serveren er ny. Den første brukeren blir administrator og kan legge til biblioteker, hente fra Immich og koble til Skjold Cloud." />
          {chip}
        </View>
        <RFelt aksent={AKSENT} ikon="person" value={name} onChangeText={setName} placeholder="Ditt navn" autoComplete="name" textContentType="name" accessibilityLabel="Navn" />
        <RFelt aksent={AKSENT} ikon="mail" value={email} onChangeText={setEmail} placeholder="deg@eksempel.no" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" textContentType="username" accessibilityLabel="E-post" />
        <RFelt aksent={AKSENT} ikon="lock" passord value={password} onChangeText={setPassword} placeholder="Passord (minst 8 tegn)" autoComplete="new-password" textContentType="newPassword" accessibilityLabel="Passord" />
        <RFelt aksent={AKSENT} ikon="lock" passord value={password2} onChangeText={setPassword2} placeholder="Gjenta passordet" onSubmitEditing={setup} autoComplete="new-password" textContentType="newPassword" accessibilityLabel="Gjenta passordet" />
        <RFeil melding={error} />
        <RKnapp aksent={AKSENT} tittel="Lag administrator og logg inn" onPress={() => void setup()} opptatt={busy} deaktivert={!email.trim() || !name.trim() || !password} />
      </View>
    );
  } else {
    panel = (
      <View style={{ gap: 12 }}>
        <View>
          <RTittel tittel="Logg inn" />
          {chip}
        </View>
        {kodeSteg ? (
          <>
            <RT size={14} color={colors.dim} style={{ lineHeight: 20 }}>{`Tofaktor er på for ${email.trim()}. Skriv koden fra autentiseringsappen, eller en reservekode.`}</RT>
            <RFelt aksent={AKSENT} ikon="lock" value={kode} onChangeText={setKode} feil={!!error} placeholder="123456" autoCapitalize="none" autoCorrect={false} keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'} autoComplete="one-time-code" textContentType="oneTimeCode" returnKeyType="go" onSubmitEditing={() => void login()} accessibilityLabel="Kode" />
            <RFeil melding={error} />
            <RKnapp aksent={AKSENT} tittel="Logg inn" onPress={() => void login()} opptatt={busy} deaktivert={!kode.trim()} />
            <RKnapp aksent={AKSENT} variant="sekundaer" tittel="Tilbake" onPress={() => { setKodeSteg(false); setKode(''); setError(''); }} />
          </>
        ) : (
          <>
            {skjold ? (
              <>
                {/* Én hovedknapp: den ber alltid om den universelle Skjold-passkeyen (login_hint=passkey). Er du alt logget */}
                {/* inn hos Skjold Cloud, kommer du rett inn; ellers spør Skjold Cloud om passkeyen (og viser de andre valgene). */}
            <>
                <RKnapp aksent={AKSENT} variant="skjold" tittel="Logg inn med Skjold" onPress={() => void withSkjold()} opptatt={busy} hint="Med Skjold-passkeyen din, eller rett inn hvis du alt er logget inn hos Skjold" />
            <FjordValg velg={m => void withSkjold(m === 'passkey', m)} opptatt={busy} />
            </>
                <REller tekst="eller med e-post og passord" />
              </>
            ) : null}
            <RFelt aksent={AKSENT} ikon="mail" value={email} onChangeText={setEmail} feil={!!error} placeholder="deg@eksempel.no" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" textContentType="username" returnKeyType="next" accessibilityLabel="E-post" />
            <RFelt aksent={AKSENT} ikon="lock" passord value={password} onChangeText={setPassword} feil={!!error} placeholder="Passord" autoComplete="password" textContentType="password" returnKeyType="go" onSubmitEditing={() => void login()} accessibilityLabel="Passord" />
            <RFeil melding={error} />
            <RKnapp aksent={AKSENT} variant={skjold ? 'sekundaer' : 'hoved'} tittel="Logg inn" onPress={() => void login()} opptatt={busy} deaktivert={!email.trim() || !password} />
          </>
        )}
        <GlemtPassord url={url} tilgjengelig={glemt} start={email} />
      </View>
    );
  }

  // Tilbake fra innloggingen går til «Finn serveren din» (bare når det finnes noe å bytte til).
  const tilbake = step === 'login' || step === 'setup' ? (web && api.defaultUrl() ? undefined : toServer) : undefined;
  return <RadarSkjerm aksent={AKSENT} tilbake={tilbake}><View>{panel}{(step === 'login' || step === 'server') && <><DemoMeny /><DomeneKnapp /></>}</View></RadarSkjerm>;
}
