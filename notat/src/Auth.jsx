import React, { useContext, useEffect, useMemo, useState } from 'react';
import { InngangKontekst } from './inngang.js';
import { SKJOLD_RING } from './Avatar.jsx';
import { innlogging } from './innloggingApp.js';
import { FEIL, AVBRUTT, InnloggingsFeil, STANDARD_PORT, skjoldRetur } from './innlogging.mjs';
import { feiltekst } from './innloggingTekst.mjs';
import { haptikk } from './haptikk.js';
import { isNativeApp, shortServer, lagredeAdresser, erLokal } from './server.js';
import {
  OnboardingScaffold, OnboardingTitle, BackButton, ServerChip, FieldBox, FieldRow, FieldLabel, PasswordRow, ScanBox,
  ErrorRow, StatusRow, PrimaryButton, SecondaryButton, ChoiceButton, AdvancedToggle, OnbIcon,
} from './Onboarding.jsx';

// Innloggingen. Vises i stedet for appen når ingen er logget inn. Stegene følger Studio i Skjold OS (Innlogging.html):
// «Velg innlogging» først. «Logg inn med Skjold» går til «Hvordan vil du logge inn?». «Finn eller bytt server» åpner
// «Finn din Skjold Cloud» (Velkomst.jsx). Alt som gjelder appens egen server ligger under «Bruk lokal server»:
// lokal og ekstern adresse med søk på hjemmenettet, e-post og passord, engangskode, ny administrator,
// opprett konto på serveren og annen SSO. Utseendet ligger i Onboarding.jsx og onboarding.css.
// Denne fila er bare skjermer: alle kall mot Skjold og serveren går gjennom innloggingslaget (innlogging.mjs),
// og feilene derfra får ordene sine i innloggingTekst.mjs.

const FORGOT = 'Glemt passordet? Spør administratoren av serveren.';
export const SkjoldRing = ({ size = 18 }) => <span style={{ width: size, height: size, borderRadius: '50%', background: SKJOLD_RING, boxSizing: 'border-box', padding: 2, display: 'inline-block', flex: 'none' }}>
  <span style={{ display: 'block', width: '100%', height: '100%', borderRadius: '50%', background: 'var(--s3)' }} /></span>;

export default function AuthGate({ data, setData, sync, toast }) {
  const native = isNativeApp();
  const base = (data.server || '').replace(/\/$/, '');
  const [info, setInfo] = useState(null);        // svaret fra /api/setup, eller { error }
  const [sso, setSso] = useState(null);
  const [mode, setMode] = useState('login');     // login | register
  const [f, setF] = useState({ name: '', email: '', password: '', code: '' });
  const [need, setNeed] = useState({ totp: false });
  const [err, setErr] = useState(''), [busy, setBusy] = useState('');
  // To adresser til samme server. Har appen bare én fra før, legges den der den hører hjemme.
  const lagret = useMemo(lagredeAdresser, []);
  const [lokal, setLokal] = useState(shortServer(lagret.lokal || (erLokal(base) ? base : '')));
  const [ekstern, setEkstern] = useState(shortServer(lagret.ekstern || (base && !erLokal(base) ? base : '')));
  const [askServer, setAskServer] = useState(native && !base);
  // valg: «Velg innlogging». metoder: «Hvordan vil du logge inn?» (Skjold). lokal: appens egen server
  // (adresse, e-post og passord, engangskode, ny administrator, opprett konto, annen SSO).
  const inngang = useContext(InngangKontekst);
  const [skjerm, setSkjerm] = useState(inngang.start === 'lokal' ? 'lokal' : 'valg');
  const egen = skjerm === 'lokal';
  const gå = s => { setErr(''); setSkjerm(s); };
  const [avansert, setAvansert] = useState(false);
  const [protokoll, setProtokoll] = useState('auto');
  const [port, setPort] = useState('');
  const [funnet, setFunnet] = useState([]), [soker, setSoker] = useState(false);
  const upd = k => e => { setF(x => ({ ...x, [k]: e.target.value })); if (err) setErr(''); };

  const load = () => {
    if (!base) return;
    setInfo(null); setErr('');
    innlogging.hentOppsett(base).then(({ info, sso }) => { setInfo(info); setSso(sso); }).catch(e => setInfo({ error: feiltekst(e) }));
  };
  useEffect(() => { if (!askServer) load(); }, [base, askServer]);

  // Åpnet fra «Mine tjenester» i Skjold Cloud: serveren har logget inn stille og sender tilstanden i adressen
  // og en engangskode i adressen (?skjold_innlogging=…&skjold_kode=…). Appen bytter koden mot økten.
  // Feilet det (?skjold_innlogging_feil=…), vises innloggingen som vanlig.
  useEffect(() => {
    if (native || typeof location === 'undefined') return;
    const retur = skjoldRetur(location.search);
    if (!retur) return;
    try { history.replaceState(null, '', location.pathname + (retur.rest ? '?' + retur.rest : '') + location.hash); } catch { /* ignorer */ }
    if (!retur.state) return;
    run('skjold', () => innlogging.byttSkjoldKode(base, retur.state, retur.kode, sync));
  }, []);

  // Søk etter Skjold Notat på hjemmenettet mens «Finn serveren din» er åpen. Det første treffet fyller den lokale
  // adressen, og adressen serveren melder for bruk ute (public_url) fyller den eksterne.
  const sokPort = /^\d{1,5}$/.test(port) ? Number(port) : STANDARD_PORT;
  useEffect(() => {
    if (!askServer || !egen) return;
    let stopp = false;
    setSoker(true);
    innlogging.søkPåHjemmenett(sokPort, s => {
      setFunnet(l => l.some(x => x.url === s.url) ? l : [...l, s]);
      setLokal(cur => cur || shortServer(s.url));
      if (s.publicUrl && !erLokal(s.publicUrl)) setEkstern(cur => cur || shortServer(s.publicUrl));
    }, () => stopp).finally(() => { if (!stopp) setSoker(false); });
    return () => { stopp = true; };
  }, [askServer, egen, sokPort]);

  const run = async (hva, fn) => { setBusy(hva); setErr(''); try { await fn(); haptikk.suksess(); } catch (e) {
    if (e?.kode === AVBRUTT) return;                                   // ikke en feil: stille tilbake
    if (e?.kode === FEIL.MANGLER_DOMENE) { inngang.åpneSky?.(); return; }   // domenefeltet først
    setErr(feiltekst(e)); haptikk.feil();
  } finally { setBusy(''); } };
  const skjoldOn = !!(info?.skjold?.login || sso?.skjold);
  const tilServer = () => { setErr(''); setSkjerm('lokal'); setAskServer(true); };
  // En ny server uten administrator: gå rett til oppsettet, som ligger under «Bruk lokal server».
  useEffect(() => { if (info?.needsAdmin) setSkjerm(x => x === 'valg' ? 'lokal' : x); }, [info?.needsAdmin]);
  const chip = base ? <ServerChip address={base} version={info?.version} onChange={native ? tilServer : undefined} /> : null;

  // «Logg inn med Skjold» uten adresse: Skjold Cloud sender appen tilbake med serveren på kontoen (eller lar brukeren
  // velge når det er flere). Så logger appen inn på den serveren med Skjold. Har kontoen ingen, åpnes adressefeltene.
  const brukServer = v => { setLokal(shortServer(v.lokalUrl)); setEkstern(shortServer(v.eksternUrl)); setData(d => ({ ...d, server: v.server })); setAskServer(false); };
  const finnMedSkjold = metode => run('skjold', async () => {
    let funnet;
    try { funnet = await innlogging.finnMedSkjold(metode, sync); }
    catch (e) { if (e.kode === FEIL.INGEN_PÅ_KONTOEN) setSkjerm('lokal'); throw e; }
    brukServer(funnet);
    await funnet.loggInn();
  });

  // «Logg inn med Skjold»: mot serveren appen alt bruker, ellers finner Skjold Cloud serveren på kontoen (appen).
  const skjold = metode => {
    if (base && skjoldOn) return run('skjold', () => innlogging.loggInnMedSkjold(base, metode, sync));
    if (native) return finnMedSkjold(metode);
    return run('skjold', async () => { throw new InnloggingsFeil(info ? FEIL.IKKE_SKJOLD : FEIL.IKKE_KLAR); });
  };
  // «Opprett konto»: be servereieren om tilgang hos Skjold Cloud (samme som «Be om konto» i menyen).
  const beOmKonto = () => run('konto', () => innlogging.beOmKonto());
  const venter = busy === 'skjold' || busy === 'konto';
  // Uten Skjold-domene og uten egen server kommer domenefeltet først (appen). På nett er serveren alt kjent.
  const utenDomene = native && !base && skjerm === 'valg' && !innlogging.skjoldDomene();
  useEffect(() => { if (utenDomene) inngang.åpneSky?.(); }, [utenDomene]);

  // «Velg innlogging», som i Studio (Innlogging.html). Egen server ligger bak «Finn eller bytt server».
  if (skjerm === 'valg') return <OnboardingScaffold key="valg" back={inngang.åpneVelkomst ? <BackButton onClick={inngang.åpneVelkomst} /> : null}>
    <OnboardingTitle title="Velg innlogging" subtitle="Velg hvordan du vil koble til Skjold Notater." />
    <div className="onb-stack">
      <ChoiceButton onClick={() => gå('metoder')} disabled={venter}>Logg inn med Skjold</ChoiceButton>
      <ChoiceButton onClick={() => inngang.åpneSky?.()} disabled={venter}>Finn eller bytt server</ChoiceButton>
      <ChoiceButton onClick={beOmKonto} loading={busy === 'konto'} disabled={venter}>Opprett konto</ChoiceButton>
      <ChoiceButton onClick={() => skjold('reset')} loading={busy === 'skjold'} disabled={venter}>Glemt passordet?</ChoiceButton>
      <ChoiceButton onClick={() => gå('lokal')} disabled={venter}>Fortsett lokalt</ChoiceButton>
      <ErrorRow message={err} />
    </div>
  </OnboardingScaffold>;

  if (skjerm === 'metoder') return <OnboardingScaffold key="metoder" back={<BackButton onClick={() => gå('valg')} />}>
    <OnboardingTitle title="Hvordan vil du logge inn?" subtitle={base && skjoldOn ? `Skjold Notater på ${shortServer(base)}.` : 'Skjold finner Notat-serveren på kontoen din.'} />
    <div className="onb-stack">
      <ChoiceButton onClick={() => skjold('passkey')} disabled={venter}>Bruk passnøkkel</ChoiceButton>
      <ChoiceButton onClick={() => skjold('qr')} disabled={venter}>Skann QR-kode</ChoiceButton>
      {venter && <StatusRow text="Venter på Skjold …" />}
      <ErrorRow message={err} />
      <button type="button" className="onb-link" onClick={() => skjold('passord')} disabled={venter}>Bruk passord og kode</button>
    </div>
  </OnboardingScaffold>;

  // Herfra: «Bruk lokal server» – appens egen server, uten Skjold-konto.
  const INGRESS = 'Koble rett til Notat-serveren din, uten Skjold-konto.';
  const tilSky = <button type="button" className="onb-link" onClick={() => inngang.åpneSky?.()}>Tilbake til Skjold Cloud</button>;

  if (askServer) {
    const valgt = funnet.find(s => shortServer(s.url) === shortServer(lokal.trim()))?.url || '';
    return <OnboardingScaffold key="server" back={<BackButton onClick={() => { setErr(''); if (base) setAskServer(false); else setSkjerm('valg'); }} label={base ? 'Avbryt' : 'Tilbake'} />}>
      <OnboardingTitle title="Bruk lokal server" subtitle={INGRESS + ' Hjemme bruker appen den lokale adressen, ute den eksterne. Den bytter selv.'} />
      <ScanBox scanning={soker} found={funnet} selected={valgt} onSelect={u => { setLokal(shortServer(u)); setErr(''); }} />
      <form onSubmit={e => { e.preventDefault(); run('server', async () => brukServer(await innlogging.kobleTilEgenServer({ lokal, ekstern, protokoll, port }))); }} className="onb-stack">
        <FieldBox error={!!err}>
          <FieldRow icon="home" label="Lokal adresse (hjemme)" placeholder={`192.168.1.20:${STANDARD_PORT}`} value={lokal} onChange={e => { setLokal(e.target.value); setErr(''); }}
            autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="url" />
        </FieldBox>
        <FieldBox error={!!err}>
          <FieldRow icon="globe" label="Ekstern adresse (ute)" placeholder="notat.eksempel.no" value={ekstern} onChange={e => { setEkstern(e.target.value); setErr(''); }}
            autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="url" />
        </FieldBox>
        <ErrorRow message={err} />
        <AdvancedToggle open={avansert} onToggle={() => setAvansert(a => !a)} />
        {avansert && <div className="onb-advanced">
          <FieldLabel>Protokoll</FieldLabel>
          <div className="onb-seg" role="group" aria-label="Protokoll">
            {[['auto', 'Auto'], ['https', 'HTTPS'], ['http', 'HTTP']].map(([k, n]) => <button key={k} type="button" aria-pressed={protokoll === k} onClick={() => setProtokoll(k)}>{n}</button>)}
          </div>
          <FieldBox><FieldRow icon="hash" label="Port (valgfritt)" placeholder={`f.eks. ${STANDARD_PORT}`} value={port} onChange={e => setPort(e.target.value.replace(/\D/g, ''))} inputMode="numeric" /></FieldBox>
          <p className="onb__hint onb__hint--local" style={{ textAlign: 'left', margin: '0 4px' }}>Auto prøver HTTPS, så HTTP, så port {STANDARD_PORT}. Gjelder begge adressene. På hjemmenettet, for eksempel <span>192.168.1.20:{STANDARD_PORT}</span></p>
        </div>}
        <PrimaryButton loading={busy === 'server'} disabled={!lokal.trim() && !ekstern.trim()}>Fortsett</PrimaryButton>
      </form>
      {tilSky}
    </OnboardingScaffold>;
  }

  const tilValg = <BackButton onClick={() => gå('valg')} />;
  if (!info) return <OnboardingScaffold key="laster" back={tilValg}><OnboardingTitle title="Kobler til" chip={chip} /><StatusRow text="Kobler til serveren …" /></OnboardingScaffold>;

  if (info.error) return <OnboardingScaffold key="feil" back={tilValg}>
    <OnboardingTitle title="Ingen kontakt" subtitle={`${info.error}${base ? ' på ' + shortServer(base) : ''}. Sjekk at serveren kjører og at du er på riktig nett.`} />
    <div className="onb-stack">
      <PrimaryButton onClick={load}>Prøv igjen</PrimaryButton>
      {native && <SecondaryButton icon={<OnbIcon name="server" />} onClick={tilServer}>Bytt server</SecondaryButton>}
      {tilSky}
    </div>
  </OnboardingScaffold>;

  const tilbake = tilValg;

  // Førstegangsoppsett: serveren har ingen administrator ennå.
  if (info.needsAdmin) return <OnboardingScaffold key="oppsett" back={tilbake}>
    <OnboardingTitle title="Lag administratoren" subtitle="Serveren er ny. Den første kontoen blir administrator." chip={chip} />
    <form onSubmit={e => { e.preventDefault(); run('admin', async () => {
      try { await innlogging.lagAdministrator(base, f, sync); }
      catch (x) { if (x.kode === FEIL.INGEN_TILGANG) load(); throw x; }   // noen andre rakk å bli administrator
      toast?.('Du er administrator');
    }); }} className="onb-stack">
      <FieldBox error={!!err}>
        <FieldRow icon="person" label="Navn" value={f.name} onChange={upd('name')} autoComplete="name" />
        <FieldRow icon="mail" label="E-post" type="email" value={f.email} onChange={upd('email')} autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <PasswordRow label="Passord (minst 8 tegn)" value={f.password} onChange={upd('password')} autoComplete="new-password" />
      </FieldBox>
      <ErrorRow message={err} />
      <PrimaryButton loading={busy === 'admin'}>Lag administrator</PrimaryButton>
    </form>
    {skjoldOn && <>
      <p className="onb__hint">{info.skjold?.kontoEpost ? `Logger du inn med Skjold, blir eieren av koblingen til Skjold Cloud, ${info.skjold.kontoEpost}, administrator.` : 'Logger du inn med Skjold, blir eieren av koblingen til Skjold Cloud administrator.'}</p>
      <button type="button" className="onb-link" onClick={() => gå('metoder')}>Logg inn med Skjold</button>
    </>}
  </OnboardingScaffold>;

  // Innlogging: «Logg inn med Skjold» først, så e-post og passord.
  const reg = mode === 'register';
  return <OnboardingScaffold key={mode} back={reg ? <BackButton onClick={() => { setMode('login'); setErr(''); }} /> : tilbake}>
    <OnboardingTitle title={reg ? 'Opprett konto' : 'Bruk lokal server'} subtitle={reg ? 'Lag en konto på denne serveren.' : INGRESS} chip={chip} />
    <form onSubmit={e => { e.preventDefault(); run('passord', async () => {
      try { await innlogging.loggInn(sync, f, reg); }
      catch (x) { if (x.kode === FEIL.KREVER_KODE) setNeed({ totp: true }); throw x; }
    }); }} className="onb-stack">
      <FieldBox error={!!err}>
        <FieldRow icon="mail" label="E-post" type="email" value={f.email} onChange={upd('email')} autoComplete={reg ? 'email' : 'username'} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <PasswordRow label={reg ? 'Passord (minst 8 tegn)' : 'Passord'} value={f.password} onChange={upd('password')} autoComplete={reg ? 'new-password' : 'current-password'} />
        {need.totp && <FieldRow icon="key" label="Kode fra autentiseringsappen" value={f.code} onChange={upd('code')} inputMode="numeric" autoComplete="one-time-code" autoFocus />}
      </FieldBox>
      <ErrorRow message={err} />
      <PrimaryButton type="submit" loading={busy === 'passord'}>{reg ? 'Opprett konto' : 'Koble til'}</PrimaryButton>
    </form>
    {!reg && sso?.enabled && <SecondaryButton icon={<OnbIcon name="globe" />} loading={busy === 'sso'} onClick={() => run('sso', () => innlogging.loggInnMedSso(base, sync))}>Logg inn med {sso.name}</SecondaryButton>}
    {info.signup && <div className="onb-links">
      <button type="button" className="onb-link" onClick={() => { setMode(reg ? 'login' : 'register'); setErr(''); }}>{reg ? 'Har du konto? Logg inn' : 'Opprett konto'}</button>
    </div>}
    {!reg && native && <button type="button" className="onb-link" onClick={tilServer}>Finn server automatisk</button>}
    {!reg && tilSky}
    {!reg && <p className="onb__hint">{info.signup ? FORGOT : `Har du ikke konto? Be administratoren om å invitere deg. ${FORGOT}`}</p>}
  </OnboardingScaffold>;
}
