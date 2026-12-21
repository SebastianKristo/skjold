import { hentCloud } from './DemoMeny.jsx';
// Innloggingen i iPhone- og iPad-appen, i den felles Skjold-malen (Onboarding.jsx):
// «Logg inn med Skjold» først. Skjold Cloud finner Skriv-serveren på kontoen (finnTjeneste.ts), så logger appen inn
// på den serveren med Skjold (engangskode til skjoldskriv://innlogget). Ellers skriver brukeren adressen selv.
import React from 'react';
import { SystemBars, SystemBarsStyle } from '@capacitor/core';
import { api, serverBase, setServerBase, setToken } from '../api';
import type { LoginMode } from '../Login';
import { finnRedirect, finnTjenesteUrl, ingenMelding, tolkFinnSvar } from './finnTjeneste';
import { APP_SKJEMA, lesVerdi, nyState, nyttPar, åpneOgVent } from './native';
import * as Onb from './Onboarding.jsx';

// Byggeklossene er skrevet i JavaScript (felles med Notat), så valgfrie egenskaper sjekkes ikke her.
const {
  BackButton, ErrorRow, FieldRow, OnbIcon, OnboardingScaffold, OnboardingTitle, OrDivider, PasswordRow,
  PrimaryButton, SecondaryButton, ServerChip, SkjoldButton, SkjoldEller
} = Onb as Record<string, React.FC<any>>;

type Props = { mode: LoginMode; error?: string; onDone: (user: any) => void };
type Skjerm = 'start' | 'egen' | 'login' | 'setup';

const kort = (s: string) => s.replace(/^https?:\/\//, '').replace(/\/+$/, '');
const tilAdresse = (s: string) => {
  const t = s.trim().replace(/\/+$/, '');
  if (!t) return '';
  return /^https?:\/\//i.test(t) ? t : 'https://' + t;
};

export function AppInnlogging({ mode, error, onDone }: Props) {
  const [skjerm, setSkjerm] = React.useState<Skjerm>(mode === 'server' || !serverBase() ? 'start' : mode === 'setup' ? 'setup' : 'login');
  const [server, setServer] = React.useState(kort(serverBase()));
  const [navn, setNavn] = React.useState('');
  const [epost, setEpost] = React.useState('');
  const [passord, setPassord] = React.useState('');
  const [feil, setFeil] = React.useState(error || '');
  const [opptatt, setOpptatt] = React.useState('');
  const [skjold, setSkjold] = React.useState(false);

  // Malen er alltid mørk: lys tekst i statuslinjen mens den vises.
  React.useEffect(() => {
    SystemBars.setStyle({ style: SystemBarsStyle.Dark }).catch(() => {});
    return () => { SystemBars.setStyle({ style: SystemBarsStyle.Default }).catch(() => {}); };
  }, []);
  React.useEffect(() => {
    if (skjerm !== 'login' || !serverBase()) return;
    api('GET', '/api/auth/skjold/status', undefined, { timeout: 4000 }).then(r => setSkjold(!!r.enabled), () => setSkjold(false));
  }, [skjerm]);

  const kjør = async (hva: string, fn: () => Promise<void>) => {
    setOpptatt(hva);
    setFeil('');
    try { await fn(); } catch (e: any) { if (!e?.avbrutt) setFeil(e?.message || String(e)); } finally { setOpptatt(''); }
  };

  // Serveren logger inn med Skjold og sender appen en engangskode, som bare kan løses inn med hemmeligheten herfra.
  const skjoldInn = async () => {
    const state = nyState();
    const { verifier, utfordring } = await nyttPar();
    const url = `${serverBase()}/api/auth/skjold/start?app=1&passkey=1&state=${state}&utfordring=${utfordring}`;
    const svar = await åpneOgVent(url, 'innlogget', state);
    const kode = lesVerdi(svar, 'kode');
    if (!kode) throw new Error(lesVerdi(svar, 'feil') || 'Innloggingen med Skjold feilet. Prøv igjen.');
    const r = await api('POST', '/api/auth/skjold/innlos', { kode, verifier });
    setToken(r.token);
    onDone(r.user);
  };

  // Uten adresse: Skjold Cloud sender appen tilbake med serveren på kontoen (eller lar brukeren velge).
  const finnMedSkjold = (metode = 'passkey') => kjør('skjold', async () => {
    const state = nyState();
    const svar = await åpneOgVent(finnTjenesteUrl({ cloud: await hentCloud(), tjeneste: 'skriv', redirectUri: finnRedirect(APP_SKJEMA), state, metode }), 'finn', state);
    const r = tolkFinnSvar(svar, state);
    if (r.type === 'avbrutt') throw Object.assign(new Error('Avbrutt'), { avbrutt: true });
    if (r.type === 'ingen') { setSkjerm('egen'); throw new Error(ingenMelding('Skjold Skriv-server')); }
    if (r.type === 'feil') throw new Error(r.melding);
    setServerBase(r.server);
    setServer(kort(r.server));
    try { await api('GET', '/api/health', undefined, { timeout: 5000 }); } catch {
      throw new Error(`Fant ${r.navn || 'serveren'} på Skjold-kontoen, men fikk ikke kontakt med ${kort(r.server)}. Er du på riktig nett?`);
    }
    await skjoldInn();
  });

  const koble = (e: React.FormEvent) => { e.preventDefault(); kjør('server', async () => {
    const adr = tilAdresse(server);
    if (!/^https?:\/\/[^\s/]+/.test(adr)) throw new Error('Skriv adressen til serveren, for eksempel skriv.eksempel.no.');
    setServerBase(adr);
    try { await api('GET', '/api/health', undefined, { timeout: 5000 }); } catch { throw new Error('Fant ingen Skjold Skriv-server på ' + kort(adr) + '.'); }
    const { needed } = await api('GET', '/api/setup');
    setSkjerm(needed ? 'setup' : 'login');
  }); };

  const loggInn = (e: React.FormEvent) => { e.preventDefault(); kjør('passord', async () => {
    const r = skjerm === 'setup'
      ? await api('POST', '/api/setup', { name: navn.trim(), email: epost.trim(), password: passord })
      : await api('POST', '/api/login', { email: epost.trim(), password: passord });
    setToken(r.token);
    onDone(r.user);
  }); };

  const tilStart = () => { setFeil(''); setSkjerm('start'); };
  const chip = serverBase() ? <ServerChip address={serverBase()} version="" onChange={tilStart} /> : null;

  if (skjerm === 'start') return (
    <OnboardingScaffold key="start" big back={serverBase() ? <BackButton onClick={() => { setFeil(''); setSkjerm('login'); }} label="Avbryt" /> : null}>
      <OnboardingTitle title="Velkommen til Skjold Skriv" subtitle="Logg inn med Skjold-kontoen din. Appen finner serveren din selv." chip={null} />
      <div className="onb-stack">
        <SkjoldButton loading={opptatt === 'skjold'} onClick={() => finnMedSkjold()} />
        <div className="fjord-valg">
          <button type="button" onClick={() => finnMedSkjold('passkey')}>Passkey</button>
          <button type="button" onClick={() => finnMedSkjold('qr')}>QR-kode</button>
          <button type="button" onClick={() => finnMedSkjold('passord')}>Passord</button>
          <button type="button" onClick={() => finnMedSkjold('reset')}>Glemt Skjold-passordet?</button>
        </div>
        <ErrorRow message={feil} />
        <OrDivider />
        <SecondaryButton icon={<OnbIcon name="server" />} onClick={() => { setFeil(''); setSkjerm('egen'); }}>Bruk egen serveradresse</SecondaryButton>
        <p className="onb__hint">Har Skjold-kontoen flere Skriv-servere, får du velge. Har den ingen, skriver du adressen selv.</p>
      </div>
    </OnboardingScaffold>
  );

  if (skjerm === 'egen') return (
    <OnboardingScaffold key="egen" back={<BackButton onClick={tilStart} label="Tilbake" />}>
      <OnboardingTitle title="Egen serveradresse" subtitle="Skriv adressen til Skjold Skriv-serveren din." chip={null} />
      <form className="onb-stack" onSubmit={koble}>
        <FieldRow icon="globe" label="Serveradresse" placeholder="skriv.eksempel.no" value={server} onChange={(e: any) => setServer(e.target.value)}
          inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} autoFocus />
        <ErrorRow message={feil} />
        <PrimaryButton type="submit" loading={opptatt === 'server'}>Koble til</PrimaryButton>
      </form>
    </OnboardingScaffold>
  );

  const setup = skjerm === 'setup';
  return (
    <OnboardingScaffold key={skjerm} back={<BackButton onClick={tilStart} label="Bytt server" />}>
      <OnboardingTitle
        title={setup ? 'Opprett administrator' : 'Logg inn'}
        subtitle={setup ? 'Serveren er ny. Den første kontoen blir administrator og kan invitere de andre.' : 'Logg inn for å åpne dokumentene dine.'}
        chip={chip} />
      <div className="onb-stack">
        {!setup && skjold && (
          <>
            <SkjoldButton loading={opptatt === 'skjold'} onClick={() => kjør('skjold', skjoldInn)} />
            <SkjoldEller label="eller med e-post og passord" />
          </>
        )}
        <form className="onb-stack" onSubmit={loggInn}>
          {setup && <FieldRow icon="person" label="Navn" placeholder="Fornavn Etternavn" value={navn} onChange={(e: any) => setNavn(e.target.value)} autoComplete="name" />}
          <FieldRow icon="mail" label="E-post" type="email" value={epost} onChange={(e: any) => setEpost(e.target.value)} autoComplete="username" autoCapitalize="off" autoCorrect="off" />
          <PasswordRow label="Passord" value={passord} onChange={(e: any) => setPassord(e.target.value)} autoComplete={setup ? 'new-password' : 'current-password'} placeholder={setup ? 'Minst 8 tegn' : 'Passord'} />
          <ErrorRow message={feil} />
          {!setup && skjold
            ? <SecondaryButton type="submit" loading={opptatt === 'passord'}>Logg inn</SecondaryButton>
            : <PrimaryButton type="submit" loading={opptatt === 'passord'}>{setup ? 'Opprett og logg inn' : 'Logg inn'}</PrimaryButton>}
        </form>
        {!setup && <p className="onb__hint">Glemt passordet? Spør administratoren av serveren. Fikk du en invitasjon, åpner du lenken i e-posten.</p>}
      </div>
    </OnboardingScaffold>
  );
}
