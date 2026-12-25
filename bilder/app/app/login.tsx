import { useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { FirstRun } from '../src/components/FirstRun';
import { InnloggingSkjerm, SFeil, SFelt, SKnapp, SLaster, SServer, SSok, type SIkonNavn } from '../src/components/StudioInnlogging';
import { kortAdresse, trinn, type Steg } from '../src/innlogging';
import { TILBYR, innlogging, type Metode, type Server, type Utfall } from '../src/innloggingslag';
import { feilTekst } from '../src/innloggingTekster';
import { useServerSok } from '../src/oppsett/adresser';

// Skjermene til innloggingen. Alle kall går gjennom innloggingslaget (src/innloggingslag.ts): her er det bare
// utseende, tekster og hvilken side som vises. Se Skjold-OS/Studio/INNLOGGING.md.

const UTEN_SKJOLD = 'Serveren er ikke koblet til Skjold. Bruk lokal server.';
const INGEN_TJENESTE = 'Fant ingen Skjold Bilder på Skjold-kontoen din. Skriv adressen til serveren selv.';

/** Viser koden fra Skjold OS. Koden skrives inn der, og er gyldig i tre minutter. */
const visKode = (kode: string, adresse: string, kjennemerke?: string) => new Promise<boolean>((resolve) => {
  // På lokal adresse: serverens kjennemerke, som skal være likt det Skjold OS viser ved koden.
  const merke = kjennemerke ? '\n\nServerens kjennemerke: ' + kjennemerke + '. Det skal være likt det Skjold OS viser.' : '';
  Alert.alert('Koden din er ' + kode, 'Skriv inn koden på ' + adresse + ' og gå tilbake til appen. Den er gyldig i tre minutter.' + merke, [
    { text: 'Avbryt', style: 'cancel', onPress: () => resolve(false) },
    { text: 'Åpne Skjold OS', onPress: () => resolve(true) },
  ], { cancelable: false });
});

/**
 * Innloggingen etter Studio (Skjold-OS/Studio/Innlogging.html) og kontrakten (INNLOGGING.md):
 *  - Velkomsten (bare i appen) ligger foran. Uten lagret Skjold-domene kommer domenefeltet først.
 *  - «Finn din Skjold Cloud» (F5): feltet for Skjold-domenet. Domenet lagres én gang og deles mellom Skjold-appene.
 *    Herfra går du også til «Bruk lokal server».
 *  - «Velg innlogging»: Logg inn med Skjold, Opprett konto, Glemt passordet? og Finn eller bytt server.
 *  - «Hvordan vil du logge inn?»: godkjenning i Skjold OS med kode (paring), passnøkkel, QR-kode eller passord og
 *    kode. Alt går mot Skjold-domenet.
 *  - «Bruk lokal server»: alt som gjelder Skjold Bilder-serveren uten Skjold-konto. Lokal adresse (hjemme) og
 *    ekstern adresse (ute), søk på hjemmenettet, e-post og passord. Den eksterne blir serveradressen. Hjemme
 *    bytter appen selv til den lokale (src/lokal.ts). Herfra går du også til tofaktor, «Glemt passordet?» og
 *    «Lag administratoren» (når serveren er ny, needsAdmin).
 */
export default function StudioRoute() {
  const [side, velg] = useState<Steg | null>(null);
  const params = useLocalSearchParams();
  const web = innlogging.web;
  // Les det delte lageret tidlig, så valget er klart når brukeren går videre fra velkomsten.
  useEffect(() => { void innlogging.domene(); }, []);
  if (web || side || params.metode || params.server || params.skjold === '1') {
    return <StandaloneLogin start={side ?? undefined} tilVelkomst={web || !side ? undefined : () => velg(null)} />;
  }
  // Uten Skjold-domene: domenefeltet først. Med domene: innloggingsvalgene.
  const videre = () => void innlogging.domene().then((d) => velg(d ? 'start' : 'sky'), () => velg('sky'));
  return <FirstRun name="Bilder" done={() => router.replace('/')} login={videre} />;
}

function StandaloneLogin({ start, tilVelkomst }: { start?: Steg; tilVelkomst?: () => void }) {
  const web = innlogging.web;
  const [url, setUrl] = useState(innlogging.kjentAdresse());
  const [step, setStep] = useState<Steg>(start ?? (web && url ? 'checking' : 'start'));
  // Serveren på `url` har svart, så vi vet om den har Skjold-innlogging og e-post for glemt passord.
  const [kjent, setKjent] = useState<Server | null>(null);
  const [local, setLocal] = useState(url && innlogging.erLokal(url) ? url : '');
  const [external, setExternal] = useState(url && !innlogging.erLokal(url) ? url : '');
  // Skjold-domenet: det lagrede, og det som står i feltet.
  const [lagret, setLagret] = useState<string | null>(null);
  const [domene, setDomene] = useState('');
  useEffect(() => {
    void innlogging.domene().then((d) => {
      setLagret(d);
      if (d) setDomene((cur) => cur || d);
      // Appen åpnet rett på innloggingen (f.eks. etter utlogging) uten domene: domenefeltet først.
      else if (!web && !start) setStep((s) => (s === 'start' ? 'sky' : s));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  // Tofaktor: koden fra autentiseringsappen (eller en reservekode).
  const [kode, setKode] = useState('');
  // «Glemt passordet?»: e-posten lenken sendes til.
  const [hvem, setHvem] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // «Finn server automatisk» på «Bruk lokal server».
  const [sok, setSok] = useState(false);
  const paring = useRef<AbortController | null>(null);
  // Venter på godkjenning i Skjold OS.
  const [venter, setVenter] = useState(false);
  useEffect(() => () => paring.current?.abort(), []);

  // Den lokale adressen fra forrige oppsett.
  useEffect(() => { void innlogging.husketLokal().then((m) => { if (m) setLocal((cur) => cur || m); }); }, []);

  // Søk etter Skjold Bilder på hjemmenettet.
  const { soker, funnet } = useServerSok(step === 'lokal' && sok, innlogging.sok, (f) => setLocal((cur) => cur || f.url));

  /** Spør serveren hvem den er. Kaster hvis den ikke svarer. */
  const sjekk = async (u: string) => {
    const s = await innlogging.server(u);
    setUrl(s.base);
    setKjent(s);
    return s;
  };

  const gjor = async (f: () => Promise<void>) => {
    setError('');
    setBusy(true);
    try { await f(); } catch (e) { setError(feilTekst(e)); } finally { setBusy(false); }
  };

  // Web-appen kommer fra serveren selv: sjekk den med en gang.
  useEffect(() => {
    if (step === 'checking') void sjekk(url).then((s) => setStep(s.needsAdmin ? 'setup' : 'start'), (e) => { setError(feilTekst(e)); setStep('lokal'); });
    else if (url) void sjekk(url).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Hvor skjermen går etter et kall til innloggingslaget. Innlogget: appen bytter side selv. Avbrutt: ingenting. */
  const etter = (u: Utfall) => {
    if (u.type === 'trenger_kode') { setKode(''); setStep('kode'); }
    else if (u.type === 'trenger_domene') setStep('sky');
    else if (u.type === 'oppsett') { setUrl(u.server.base); setKjent(u.server); setStep('setup'); }
    else if (u.type === 'uten_skjold') { setUrl(u.server.base); setKjent(u.server); setExternal(u.server.base); setStep('lokal'); setError(UTEN_SKJOLD); }
    else if (u.type === 'ingen_tjeneste') setError(INGEN_TJENESTE);
  };

  /** Passnøkkel, QR-kode, passord og kode, eller glemt passord, hos Skjold. */
  const medSkjold = (metode: Metode = '') => gjor(async () => { etter(await innlogging.medSkjold(metode, kjent)); });

  /** «Godkjenn i Skjold OS»: par appen med en kode du godkjenner på Skjold-domenet. */
  const par = async () => {
    setError('');
    if (paring.current) return;
    const kontroll = new AbortController();
    paring.current = kontroll;
    setBusy(true);
    setVenter(true);
    try {
      const u = await innlogging.par(kontroll.signal, visKode);
      if (u.type === 'innlogget') router.replace('/');
      else etter(u);
    } catch (e) {
      if (!kontroll.signal.aborted) setError(feilTekst(e));
    } finally {
      if (paring.current === kontroll) { paring.current = null; setBusy(false); setVenter(false); }
    }
  };
  const avbrytParing = () => { paring.current?.abort(); paring.current = null; setBusy(false); setVenter(false); };

  /** «Finn din Skjold Cloud»: lagre Skjold-domenet og gå til innloggingsvalgene. */
  const settDomene = () => gjor(async () => {
    const d = await innlogging.settDomene(domene);
    setLagret(d);
    setDomene(d);
    setStep('start');
  });

  /** «Logg inn med Skjold på denne serveren» på «Bruk lokal server». */
  const medServer = () => gjor(async () => { etter(await innlogging.medServer('', await sjekk(await adresse()))); });

  /** Adressen fra «Bruk lokal server». */
  const adresse = () => (web ? innlogging.lokalAdresse({ lokal: '', ekstern: url }) : innlogging.lokalAdresse({ lokal: local, ekstern: external }));

  const kobleTil = () => gjor(async () => {
    const s = await sjekk(await adresse());
    if (s.needsAdmin) { setStep('setup'); return; }
    if (!email.trim() || !password) { setError('Skriv e-post og passord.'); return; }
    etter(await innlogging.loggInnLokalt(s.base, email, password));
  });

  const tilGlemt = () => gjor(async () => {
    const s = await sjekk(await adresse());
    if (!s.glemt) { setError('Serveren kan ikke sende e-post. Spør administratoren av serveren.'); return; }
    setHvem(email);
    setStep('glemt');
  });

  const setup = () => gjor(async () => {
    if (password.length < 8) { setError('Passordet må ha minst 8 tegn.'); return; }
    if (password !== password2) { setError('Passordene er ikke like.'); return; }
    etter(await innlogging.lagAdmin(url, { epost: email, navn: name, passord: password }));
  });

  const til = (s: Steg) => () => { avbrytParing(); setError(''); setStep(s); };
  const chip = <SServer adresse={url} versjon={kjent?.versjon} onBytt={til('lokal')} />;
  const harAdresse = web ? !!url.trim() : !!(local.trim() || external.trim());

  let tittel = '';
  let tekst: string | undefined;
  let medalje: SIkonNavn | undefined;
  let tilbake: (() => void) | undefined;
  let panel: React.ReactNode;

  if (step === 'checking') {
    tittel = 'Et øyeblikk';
    panel = <SLaster tekst="Kobler til serveren …" />;
  } else if (step === 'start') {
    tittel = 'Velg innlogging';
    tekst = 'Velg hvordan du vil koble til Skjold Bilder.';
    tilbake = tilVelkomst;
    panel = (
      <>
        <SKnapp variant="valg" tittel="Logg inn med Skjold" onPress={til('metoder')} hint={lagret ? 'Hos ' + lagret : undefined} />
        {TILBYR.opprettKonto ? <SKnapp variant="valg" tittel="Opprett konto" onPress={() => void gjor(async () => { etter(await innlogging.opprettKonto()); })} hint="Ber servereieren om en konto hos Skjold" /> : null}
        {TILBYR.glemt || web ? <SKnapp variant="valg" tittel="Glemt passordet?" onPress={() => void medSkjold('reset')} deaktivert={busy} hint="Lager nytt passord hos Skjold" /> : null}
        <SFeil melding={error} />
        <SKnapp variant="tekst" tittel="Finn eller bytt server" onPress={til('sky')} hint={lagret ? 'Skjold-domenet er ' + lagret : 'Skriv Skjold-domenet ditt'} />
        {/* Demo: bare på første skjerm. Web har ingen velkomst, så der står inngangen her som før. */}
        {web ? <SKnapp variant="tekst" tittel="Prøv demo uten konto" hint="Åpner appen med eksempeldata uten server" onPress={innlogging.demo} /> : null}
      </>
    );
  } else if (step === 'metoder') {
    tittel = 'Hvordan vil du logge inn?';
    tekst = web ? (kjent?.skjold ? kortAdresse(url) : undefined) : lagret ?? undefined;
    tilbake = til('start');
    panel = (
      <>
        {/* Paring finnes hos Skjold OS i dag. Web kan ikke pare. */}
        {web || !TILBYR.paring ? null : <SKnapp variant="valg" ikon="check" tittel={venter ? 'Venter på godkjenning …' : 'Godkjenn i Skjold OS'} onPress={() => void par()} deaktivert={busy} hint="Du får en kode som du skriver inn i Skjold OS" />}
        {venter ? <SKnapp variant="tekst" tittel="Avbryt" onPress={avbrytParing} /> : null}
        {TILBYR.passnokkel || web ? <SKnapp variant="valg" ikon="passkey" tittel="Bruk passnøkkel" onPress={() => void medSkjold()} deaktivert={busy} hint="Med Skjold-passnøkkelen din" /> : null}
        {TILBYR.qr || web ? <SKnapp variant="valg" ikon="qr" tittel="Skann QR-kode" onPress={() => void medSkjold('qr')} deaktivert={busy} /> : null}
        <SFeil melding={error} />
        {busy && !venter ? <SLaster tekst="Venter på Skjold …" /> : null}
        {TILBYR.passord || web ? <SKnapp variant="tekst" tittel="Bruk passord og kode" onPress={() => void medSkjold('passord')} deaktivert={busy} /> : null}
      </>
    );
  } else if (step === 'sky') {
    tittel = 'Finn din Skjold Cloud';
    tekst = 'Skriv domenet du fikk av servereieren, som eksempel.no. Du skriver det bare én gang.';
    // Uten domene er dette første skjerm etter velkomsten.
    tilbake = lagret || web ? til('start') : tilVelkomst;
    panel = (
      <>
        <SFelt etikett="Skjold-domene" foran="https://" value={domene} onChangeText={(v) => { setDomene(v); setError(''); }} feil={!!error} placeholder="eksempel.no" autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="go" onSubmitEditing={() => void settDomene()} editable={!busy} maxLength={160} />
        <SFeil melding={error} />
        <SKnapp tittel="Fortsett" onPress={() => void settDomene()} opptatt={busy} deaktivert={!domene.trim()} />
        <SKnapp variant="tekst" tittel="Bruk lokal server" onPress={til('lokal')} />
      </>
    );
  } else if (step === 'lokal') {
    tittel = 'Bruk lokal server';
    tekst = 'Koble rett til Bilder-serveren din, uten Skjold-konto.';
    tilbake = til('sky');
    panel = (
      <>
        {web ? (
          <SFelt etikett="Serveradresse" value={url} onChangeText={(v) => { setUrl(v); setKjent(null); setError(''); }} placeholder="bilder.eksempel.no" autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="next" />
        ) : (
          <>
            {sok ? <SSok soker={soker} funnet={funnet} valgt={innlogging.normaliser(local)} onVelg={(u) => { setLocal(u); setError(''); }} /> : null}
            <SFelt etikett="Lokal adresse (hjemme)" value={local} onChangeText={(v) => { setLocal(v); setError(''); }} placeholder={`192.168.1.20:${innlogging.sok.port}`} autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="next" />
            <SFelt etikett="Ekstern adresse (ute)" value={external} onChangeText={(v) => { setExternal(v); setError(''); }} placeholder="bilder.eksempel.no" autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="next" />
          </>
        )}
        <SFelt etikett="E-post" value={email} onChangeText={setEmail} placeholder="deg@eksempel.no" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" textContentType="username" returnKeyType="next" />
        <SFelt etikett="Passord" passord value={password} onChangeText={setPassword} placeholder="Passord" autoComplete="password" textContentType="password" returnKeyType="go" onSubmitEditing={() => void kobleTil()} />
        <SFeil melding={error} />
        <SKnapp tittel="Koble til" onPress={() => void kobleTil()} opptatt={busy} deaktivert={!harAdresse} hint="Er serveren ny, lager du administratoren på neste side" />
        {!web && !sok ? <SKnapp variant="tekst" tittel="Finn server automatisk" onPress={() => setSok(true)} hint="Søker etter Skjold Bilder på hjemmenettet" /> : null}
        <SKnapp variant="tekst" tittel="Glemt passordet?" onPress={() => void tilGlemt()} deaktivert={busy || !harAdresse} />
        {/* Passnøkkel, QR-kode og passord hos Skjold når serveren selv er koblet til Skjold. */}
        <SKnapp variant="tekst" tittel="Logg inn med Skjold på denne serveren" onPress={() => void medServer()} deaktivert={busy || !harAdresse} hint="Passnøkkel, QR-kode eller passord, hvis serveren er koblet til Skjold" />
      </>
    );
  } else if (step === 'setup') {
    tittel = 'Lag administratoren';
    tekst = 'Serveren er ny. Den første brukeren blir administrator og kan legge til biblioteker, hente fra Immich og koble til Skjold Cloud.';
    medalje = 'person';
    tilbake = til('lokal');
    panel = (
      <>
        {chip}
        <SFelt etikett="Navn" value={name} onChangeText={setName} placeholder="Ditt navn" autoComplete="name" textContentType="name" returnKeyType="next" />
        <SFelt etikett="E-post" value={email} onChangeText={setEmail} placeholder="deg@eksempel.no" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" textContentType="username" returnKeyType="next" />
        <SFelt etikett="Passord" passord value={password} onChangeText={setPassword} placeholder="Minst 8 tegn" autoComplete="new-password" textContentType="newPassword" returnKeyType="next" />
        <SFelt etikett="Gjenta passordet" passord value={password2} onChangeText={setPassword2} placeholder="Samme en gang til" onSubmitEditing={() => void setup()} autoComplete="new-password" textContentType="newPassword" returnKeyType="go" />
        <SFeil melding={error} />
        <SKnapp tittel="Lag administrator og logg inn" onPress={() => void setup()} opptatt={busy} deaktivert={!email.trim() || !name.trim() || !password} />
      </>
    );
  } else if (step === 'glemt') {
    tittel = 'Glemt passordet?';
    tekst = 'Skriv e-postadressen din. Vi sender en lenke for å lage nytt passord.';
    medalje = 'mail';
    tilbake = til('lokal');
    const send = () => gjor(async () => { await innlogging.sendGlemt(url, hvem); setStep('sendt'); });
    panel = (
      <>
        <SFelt etikett="E-postadresse" value={hvem} onChangeText={(v) => { setHvem(v); setError(''); }} feil={!!error} placeholder="deg@eksempel.no" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" textContentType="username" returnKeyType="send" onSubmitEditing={() => void send()} autoFocus />
        <SFeil melding={error} />
        <SKnapp tittel="Fortsett" onPress={() => void send()} opptatt={busy} deaktivert={!hvem.trim()} />
        <SKnapp variant="tekst" tittel="Bruk en annen metode" onPress={til('start')} />
      </>
    );
  } else if (step === 'sendt') {
    tittel = 'Sjekk e-posten din';
    tekst = 'Vi har sendt en e-post hvis kontoen finnes. Lenken virker i 30 minutter. Finner du den ikke, se i søppelposten eller spør administratoren av serveren.';
    medalje = 'check';
    panel = <SKnapp tittel="Til innlogging" onPress={til('lokal')} />;
  } else {
    tittel = 'Skriv koden';
    tekst = `Tofaktor er på for ${email.trim()}. Skriv koden fra autentiseringsappen, eller en reservekode.`;
    medalje = 'lock';
    tilbake = () => { setKode(''); til('lokal')(); };
    const bekreft = () => gjor(async () => { etter(await innlogging.loggInnLokalt(url, email, password, kode)); });
    panel = (
      <>
        <SFelt etikett="Kode" kode value={kode} onChangeText={(v) => { setKode(v); setError(''); }} feil={!!error} placeholder="123456" autoCapitalize="none" autoCorrect={false} keyboardType={innlogging.ios ? 'numbers-and-punctuation' : 'default'} autoComplete="one-time-code" textContentType="oneTimeCode" returnKeyType="go" onSubmitEditing={() => void bekreft()} autoFocus />
        <SFeil melding={error} />
        <SKnapp tittel="Logg inn" onPress={() => void bekreft()} opptatt={busy} deaktivert={!kode.trim()} />
      </>
    );
  }

  return (
    <InnloggingSkjerm tilbake={tilbake} trinn={trinn(step)} medalje={medalje} tittel={tittel} tekst={tekst}>
      {panel}
    </InnloggingSkjerm>
  );
}
