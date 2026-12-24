import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, Text, View } from 'react-native';
import { innlogging } from '../innlogging/lag';
import { InnloggingFeil } from '../logikk/innlogging';
import { feillinje } from './tekster';
import { VARIANT } from '../variant';
import { D, Felt, Hoved, Lenke, Ramme, SKRIFT, Valg, s, useFarger } from './deler';

// De andre innloggingsvalgene, i samme drakt som resten av innloggingen (Skjold-OS/Studio/Innlogging.html):
// passnøkkel, QR-kode, Skjold-passord og glemt passord via Skjold Cloud, og adressen til Skjold Drive med
// «Logg inn med Skjold» eller brukernavn og passord. Det som skjer bak skjermene er uendret
// og ligger i innloggingslaget (src/innlogging/lag.ts): skjermene kaller bare det.

export interface DriveStart {
  /** Fra en lenke fra Skjold Drive (app/fil.tsx), så du logger inn på serveren filen ligger på. */
  server?: string;
  /** Gå rett til «Logg inn med Skjold». */
  skjold?: boolean;
  /** «Bruk lokal server»: adressen til Skjold Drive, brukernavn og passord på én side. */
  lokal?: boolean;
  /** passkey, qr, passord eller reset. */
  metode?: string;
}

const VALG = { passkey: 'F2', qr: 'F3', passord: 'F4', reset: 'F7' } as const;

type Steg = 'lokal' | 'finner' | 'sjekker' | 'server' | 'logg-inn';

export function DriveInnlogging({ start, tilbake }: { start: DriveStart; tilbake: () => void }) {
  const f = useFarger();
  const web = Platform.OS === 'web';
  const valg = useRef({ skjold: !!start.skjold, metode: start.metode ?? '' });
  const prøvd = useRef(false);
  const [url, settUrl] = useState(start.server || innlogging.lokalServer());
  const [steg, sett] = useState<Steg>(start.lokal ? 'lokal' : url ? 'sjekker' : start.skjold && !web ? 'finner' : 'server');
  const [skjold, settSkjold] = useState(false);
  const [versjon, settVersjon] = useState('');
  const [bruker, settBruker] = useState('');
  const [passord, settPassord] = useState('');
  // Kontoen har tofaktor: serveren ba om koden fra autentiseringsappen.
  const [vilHaKode, settVilHaKode] = useState(false);
  const [kode, settKode] = useState('');
  const [feil, settFeil] = useState('');
  const [opptatt, settOpptatt] = useState(false);

  const melding = (e: unknown) => (e instanceof InnloggingFeil ? feillinje(e.slag, e.detalj) : feillinje('ingen-kontakt'));
  const ikkeDrive = (navn: string) => `Dette er ${navn}. ${VARIANT.navn} logger inn via Skjold Drive. Skriv adressen til Drive.`;
  const kjør = async (fn: () => Promise<unknown>) => {
    settFeil('');
    settOpptatt(true);
    try { await fn(); } catch (e) { settFeil(melding(e)); } finally { settOpptatt(false); }
  };

  const sjekk = async (u: string) => {
    settFeil('');
    settOpptatt(true);
    try {
      const info = await innlogging.sjekkServer(u);
      if (info.annet) { settFeil(ikkeDrive(info.annet)); sett('server'); return; }
      const base = info.server;
      settVersjon(info.versjon);
      settSkjold(info.skjold);
      settUrl(base);
      sett('logg-inn');
      const { skjold: vil, metode } = valg.current;
      if (vil && info.skjold && !prøvd.current && !web) {
        prøvd.current = true;
        void kjør(() => innlogging.medSkjoldPåServer(base, metode));
      }
    } catch (e) {
      settFeil(melding(e));
      sett('server');
    } finally {
      settOpptatt(false);
    }
  };

  // «Logg inn med Skjold» uten adresse: spør Skjold Cloud hvilken Drive kontoen har, og fortsett rett i innloggingen.
  const finn = async () => {
    settFeil('');
    try {
      const svar = await innlogging.medSkjold(VALG[valg.current.metode as keyof typeof VALG] ?? 'F2');
      if (svar.type === 'innlogget') return;
      if (svar.type === 'server') { settUrl(svar.server); sett('sjekker'); await sjekk(svar.server); return; }
      if (svar.type === 'avbrutt') { tilbake(); return; }
      settFeil('Fant ingen Skjold Drive på Skjold-kontoen din. Skriv adressen til serveren selv.');
    } catch (e) {
      settFeil(melding(e));
    }
    sett('server');
  };

  useEffect(() => {
    if (steg === 'sjekker') void sjekk(url);
    else if (steg === 'finner') void finn();
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, []);

  /** «Koble til»: kontroller at adressen er Skjold Drive, og logg inn med kontoen der. */
  const lokalt = async (server: string) => {
    if ((await innlogging.loggInnLokalt(server, bruker, passord, vilHaKode ? kode.trim() : undefined)) === 'krever-engangskode') settVilHaKode(true);
  };
  const kobleTil = () => void kjør(async () => {
    const info = await innlogging.sjekkServer(url);
    if (info.annet) { settFeil(ikkeDrive(info.annet)); return; }
    settUrl(info.server);
    await lokalt(info.server);
  });
  const loggInn = () => void kjør(() => lokalt(url));
  const kodefelt = (send: () => void) => (vilHaKode ? (
    <Felt etikett="Engangskode" value={kode} onChangeText={settKode} editable={!opptatt} placeholder="Koden fra autentiseringsappen"
      keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" returnKeyType="go" maxLength={32} send={send} />
  ) : null);
  const venter = (tekst: string) => (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={tekst} style={[s.rad, { gap: 12, minHeight: 52 }]}>
      <ActivityIndicator color={D.farge} />
      <Text style={{ fontFamily: SKRIFT.middels, fontSize: 15, color: f.dempet, flex: 1 }}>{tekst}</Text>
    </View>
  );

  const sider: Record<Steg, { tittel: string; tekst: string; tilbake: () => void; innhold: ReactNode }> = {
    lokal: {
      tittel: 'Bruk lokal server', tekst: 'Koble rett til Drive-serveren din, uten Skjold-konto.', tilbake,
      innhold: <>
        <Felt etikett="Serveradresse" value={url} onChangeText={settUrl} editable={!opptatt} placeholder="drive.eksempel.no eller 192.168.1.20:8484"
          keyboardType="url" returnKeyType="next" autoComplete="off" />
        <Felt etikett="Brukernavn" value={bruker} onChangeText={settBruker} editable={!opptatt} placeholder="ola eller deg@eksempel.no"
          keyboardType="email-address" textContentType="username" autoComplete="username" returnKeyType="next" />
        <Felt etikett="Passord" value={passord} onChangeText={settPassord} editable={!opptatt} placeholder="Passord" secureTextEntry
          textContentType="password" autoComplete="current-password" returnKeyType="go" send={kobleTil} />
        {kodefelt(kobleTil)}
        <Hoved tittel={opptatt ? 'Kobler til …' : 'Koble til'} trykk={kobleTil} av={opptatt || !url.trim() || !bruker.trim() || !passord || (vilHaKode && !kode.trim())} />
        {/* Passnøkkel, QR-kode og «Logg inn med Skjold» mot denne serveren ligger på neste side. */}
        <Lenke tittel="Passnøkkel eller QR-kode" trykk={() => { if (url.trim()) { sett('sjekker'); void sjekk(url); } else settFeil('Skriv adressen til serveren først.'); }} />
        <Lenke tittel="Tilbake til Skjold-innlogging" trykk={tilbake} />
      </>,
    },
    finner: { tittel: 'Kobler til', tekst: 'Skjold finner serveren på kontoen din.', tilbake, innhold: venter('Finner Skjold Drive hos Skjold …') },
    sjekker: { tittel: 'Kobler til', tekst: url.replace(/^https?:\/\//, ''), tilbake, innhold: venter('Kobler til Skjold Drive …') },
    server: {
      tittel: 'Finn Skjold Drive', tekst: `${VARIANT.navn} lagrer alt i Skjold Drive. Skriv adressen til Drive, hjemme eller ute.`,
      tilbake,
      innhold: <>
        <Felt etikett="Adressen til Skjold Drive" value={url} onChangeText={settUrl} send={() => void sjekk(url)} editable={!opptatt}
          placeholder="drive.eksempel.no eller 192.168.1.20:8484" keyboardType="url" returnKeyType="go" autoComplete="off" />
        <Hoved tittel={opptatt ? 'Kobler til …' : 'Fortsett  →'} trykk={() => void sjekk(url)} av={opptatt || !url.trim()} />
      </>,
    },
    'logg-inn': {
      tittel: 'Logg inn', tekst: 'Med Skjold-kontoen eller brukernavn og passord i Drive.', tilbake: () => { settFeil(''); sett('server'); },
      innhold: <>
        <Pressable accessibilityRole="button" accessibilityLabel="Bytt server" onPress={() => sett('server')}
          style={[s.rad, { alignSelf: 'flex-start', maxWidth: '100%', gap: 8, minHeight: 36, paddingHorizontal: 13, borderRadius: 18, borderWidth: 1, borderColor: f.kant, backgroundColor: f.flate }]}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: '#3fae7d' }} />
          <Text numberOfLines={1} style={{ fontFamily: SKRIFT.middels, fontSize: 13, color: f.tekst, flexShrink: 1 }}>{url.replace(/^https?:\/\//, '')}{versjon ? `  v${versjon}` : ''}</Text>
          <Text style={{ fontFamily: SKRIFT.halvfet, fontSize: 13, color: f.tekst }}>Bytt</Text>
        </Pressable>
        {skjold && <>
          <Hoved tittel={opptatt ? 'Logger inn …' : 'Logg inn med Skjold'} trykk={() => void kjør(() => innlogging.medSkjoldPåServer(url))} av={opptatt} />
          <Valg tittel="Passnøkkel" trykk={() => void kjør(() => innlogging.medSkjoldPåServer(url, 'passkey'))} />
          <Valg tittel="QR-kode" trykk={() => void kjør(() => innlogging.medSkjoldPåServer(url, 'qr'))} />
          <Lenke tittel="Glemt Skjold-passordet?" trykk={() => void kjør(() => innlogging.medSkjoldPåServer(url, 'reset'))} />
          <Text style={{ fontFamily: SKRIFT.middels, fontSize: 13, color: f.dempet, textAlign: 'center' }}>eller med kontoen i Drive</Text>
        </>}
        <Felt etikett="Brukernavn eller e-post" value={bruker} onChangeText={settBruker} placeholder="ola eller deg@eksempel.no"
          keyboardType="email-address" textContentType="username" autoComplete="username" returnKeyType="next" />
        <Felt etikett="Passord" value={passord} onChangeText={settPassord} placeholder="Passord" secureTextEntry textContentType="password"
          autoComplete="current-password" returnKeyType="go" send={loggInn} />
        {kodefelt(loggInn)}
        {skjold
          ? <Valg tittel="Logg inn med brukernavn og passord" trykk={loggInn} />
          : <Hoved tittel={opptatt ? 'Logger inn …' : 'Logg inn'} trykk={loggInn} av={opptatt || !bruker.trim() || !passord} />}
        <Text style={{ fontFamily: SKRIFT.vanlig, fontSize: 13, lineHeight: 19, color: f.dempet }}>Glemt passordet i Drive? Spør den som har satt opp Skjold Drive.</Text>
      </>,
    },
  };
  const side = sider[steg];
  return <Ramme tittel={side.tittel} tekst={side.tekst} melding={feil} tilbake={side.tilbake}>{side.innhold}</Ramme>;
}
