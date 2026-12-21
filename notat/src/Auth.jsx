import { hentCloud } from './DemoMeny.jsx';
import React, { useEffect, useMemo, useState } from 'react';
import { SKJOLD_RING } from './Avatar.jsx';
import { platform, loggInnINettleser, nyInnlogging, finnViaSkjold, APP_SCHEME } from './native.js';
import { finnTjenesteUrl, finnRedirect, tolkFinnSvar, ingenMelding } from './finnTjeneste.mjs';
import { haptikk } from './haptikk.js';
import { isNativeApp, chooseServer, shortServer, lagredeAdresser, lagreAdresser, erLokal, sokEtterNotat } from './server.js';
import {
  OnboardingScaffold, OnboardingTitle, BackButton, ServerChip, FieldBox, FieldRow, FieldLabel, PasswordRow, ScanBox,
  ErrorRow, StatusRow, PrimaryButton, SecondaryButton, SkjoldButton, SkjoldEller, AdvancedToggle, OnbIcon, OrDivider,
} from './Onboarding.jsx';

// Velkomst, innlogging og (i Mac- og mobilappen) valg av server. Vises i stedet for appen når ingen er logget inn.
// Samme «radar-stil» som de andre Skjold-appene (Onboarding.jsx): Skjold-merket i pulserende sirkler øverst,
// Første vindu i appene: «Logg inn med Skjold» først. Skjold Cloud finner Notat-serveren på kontoen (finnTjeneste.mjs),
// og appen logger inn der. «Bruk egen serveradresse» viser lokal adresse (hjemme), ekstern adresse (ute) og søk på
// hjemmenettet. Så «Logg inn» med serverbrikken og «Logg inn med Skjold» først.

const FORGOT = 'Glemt passordet? Spør administratoren av serveren.';
const STANDARD_PORT = 8081;   // web-appen i docker-compose
const nett = e => e?.message === 'Failed to fetch' || e?.name === 'TypeError' ? 'Fikk ikke kontakt med serveren' : e?.message || 'Noe gikk galt';

export const SkjoldRing = ({ size = 18 }) => <span style={{ width: size, height: size, borderRadius: '50%', background: SKJOLD_RING, boxSizing: 'border-box', padding: 2, display: 'inline-block', flex: 'none' }}>
  <span style={{ display: 'block', width: '100%', height: '100%', borderRadius: '50%', background: 'var(--s3)' }} /></span>;

// Innlogging i et eget vindu (Skjold eller egen SSO). Appen venter på engangskoden og bytter den mot tokenet.
// iPhone og iPad: Apples innloggingsvindu, som lukker seg selv. Se loggInnINettleser i native.js.
export async function ssoLogin(base, start, sync, metode = '') {
  if (!metode && start === '/api/auth/skjold/start' && platform() === 'ios') metode = 'passkey';
  const { state, verifier, challenge } = nyInnlogging();
  const j = await loggInnINettleser(base, { start: `${start}?state=${state}&challenge=${challenge}&metode=${metode}`, state, verifier });
  await sync.useToken(j.token, j.email, base);
}

// Adressene som prøves for det brukeren skrev. Auto: HTTPS, så HTTP, så standardporten.
function kandidater(tekst, protokoll, port) {
  let t = tekst.trim().replace(/\/+$/, '');
  if (!t) return [];
  const harProtokoll = /^https?:\/\//i.test(t);
  if (harProtokoll) { if (protokoll === 'auto') { const u = new URL(t); if (port) u.port = String(port); return [u.origin + u.pathname.replace(/\/$/, '')]; } t = t.replace(/^https?:\/\//i, ''); }
  const [vert, ...sti] = t.split('/');
  const harPort = /:\d+$/.test(vert);
  const v = port ? vert.replace(/:\d+$/, '') + ':' + port : vert;
  const rest = sti.length ? '/' + sti.join('/') : '';
  if (protokoll === 'https') return [`https://${v}${rest}`];
  if (protokoll === 'http') return [`http://${v}${rest}`];
  const ut = [`https://${v}${rest}`, `http://${v}${rest}`];
  if (!port && !harPort) ut.push(`http://${vert}:${STANDARD_PORT}${rest}`);
  return ut;
}

async function finnServer(liste, ms = 6000) {
  for (const u of liste) {
    const r = await fetch(u + '/api/health', { signal: AbortSignal.timeout?.(ms) }).catch(() => null);
    if (r && r.ok) return u;
  }
  return null;
}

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
  const [egen, setEgen] = useState(!!base);   // «Bruk egen serveradresse» er åpen (alltid når appen har en adresse fra før)
  const [avansert, setAvansert] = useState(false);
  const [protokoll, setProtokoll] = useState('auto');
  const [port, setPort] = useState('');
  const [funnet, setFunnet] = useState([]), [soker, setSoker] = useState(false);
  const upd = k => e => { setF(x => ({ ...x, [k]: e.target.value })); if (err) setErr(''); };

  const load = () => {
    if (!base) return;
    setInfo(null); setErr('');
    Promise.all([
      fetch(base + '/api/setup').then(r => r.ok ? r.json() : r.status === 404 ? { old: true } : Promise.reject(new Error('Feil ' + r.status))),
      fetch(base + '/api/sso/config').then(r => r.ok ? r.json() : null).catch(() => null)
    ]).then(([s, c]) => { setInfo(s); setSso(c); }).catch(e => setInfo({ error: nett(e) }));
  };
  useEffect(() => { if (!askServer) load(); }, [base, askServer]);

  // Åpnet fra «Mine tjenester» i Skjold Cloud: serveren har logget inn stille og sender tilstanden i adressen
  // og en engangskode i adressen (?skjold_innlogging=…&skjold_kode=…). Appen bytter koden mot økten.
  // Feilet det (?skjold_innlogging_feil=…), vises innloggingen som vanlig.
  useEffect(() => {
    if (native || typeof location === 'undefined') return;
    const q = new URLSearchParams(location.search), state = q.get('skjold_innlogging'), kode = q.get('skjold_kode');
    if (!state && !q.has('skjold_innlogging_feil')) return;
    q.delete('skjold_innlogging'); q.delete('skjold_kode'); q.delete('skjold_innlogging_feil');
    try { history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash); } catch { /* ignorer */ }
    if (!/^[\w-]{16,}$/.test(state || '') || !kode) return;
    run('skjold', async () => {
      const r = await fetch(`${base}/api/sso/token`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state, kode }) });
      const j = await r.json().catch(() => ({}));
      if (r.status !== 200 || !j.token) throw new Error(j.error || 'Innloggingen med Skjold har utløpt. Prøv igjen.');
      await sync.useToken(j.token, j.email, base);
    });
  }, []);

  // Søk etter Skjold Notat på hjemmenettet mens «Finn serveren din» er åpen. Det første treffet fyller den lokale
  // adressen, og adressen serveren melder for bruk ute (public_url) fyller den eksterne.
  const sokPort = /^\d{1,5}$/.test(port) ? Number(port) : STANDARD_PORT;
  useEffect(() => {
    if (!askServer || !egen) return;
    let stopp = false;
    setSoker(true);
    sokEtterNotat(sokPort, s => {
      setFunnet(l => l.some(x => x.url === s.url) ? l : [...l, s]);
      setLokal(cur => cur || shortServer(s.url));
      if (s.publicUrl && !erLokal(s.publicUrl)) setEkstern(cur => cur || shortServer(s.publicUrl));
    }, () => stopp).finally(() => { if (!stopp) setSoker(false); });
    return () => { stopp = true; };
  }, [askServer, egen, sokPort]);

  const run = async (hva, fn) => { setBusy(hva); setErr(''); try { await fn(); haptikk.suksess(); } catch (e) { if (!e?.avbrutt) { setErr(nett(e)); haptikk.feil(); } } finally { setBusy(''); } };
  const skjoldOn = !!(info?.skjold?.login || sso?.skjold);
  const tilServer = () => { setErr(''); setEgen(false); setAskServer(true); };
  const chip = base ? <ServerChip address={base} version={info?.version} onChange={native ? tilServer : undefined} /> : null;

  // «Logg inn med Skjold» uten adresse: Skjold Cloud sender appen tilbake med serveren på kontoen (eller lar brukeren
  // velge når det er flere). Så logger appen inn på den serveren med Skjold. Har kontoen ingen, åpnes adressefeltene.
  const finnMedSkjold = (metode = platform() === 'ios' ? 'passkey' : 'valg') => run('skjold', async () => {
    const { state } = nyInnlogging();
    const svar = await finnViaSkjold(finnTjenesteUrl({ cloud: await hentCloud(), tjeneste: 'notat', redirectUri: finnRedirect(APP_SCHEME), state, metode }), state);
    const r = tolkFinnSvar(svar, state);
    if (r.type === 'avbrutt') throw Object.assign(new Error('Avbrutt'), { avbrutt: true });
    if (r.type === 'ingen') { setEgen(true); throw new Error(ingenMelding); }
    if (r.type === 'feil') throw new Error(r.melding);
    const svarer = await finnServer([r.server]);
    if (!svarer) throw new Error(`Fant ${r.navn || 'serveren'} på Skjold-kontoen, men fikk ikke kontakt med ${shortServer(r.server)}. Er du på riktig nett?`);
    const lokalUrl = erLokal(svarer) ? svarer : '', eksternUrl = erLokal(svarer) ? '' : svarer;
    lagreAdresser(lokalUrl, eksternUrl); setLokal(shortServer(lokalUrl)); setEkstern(shortServer(eksternUrl));
    chooseServer(); setData(d => ({ ...d, server: svarer })); setAskServer(false);
    await ssoLogin(svarer, '/api/auth/skjold/start', sync);
  });

  // Mac og mobil: først «Logg inn med Skjold», så eventuelt egen adresse. Hjemme brukes den lokale adressen, ute den
  // eksterne (App.jsx bytter selv).
  if (askServer && !egen) return <OnboardingScaffold key="start" back={base ? <BackButton onClick={() => setAskServer(false)} label="Avbryt" /> : null}>
    <OnboardingTitle title="Velkommen til Skjold Notat" subtitle="Logg inn med Skjold-kontoen din. Appen finner serveren din selv." />
    <div className="onb-stack">
      <SkjoldButton loading={busy === 'skjold'} onClick={() => finnMedSkjold()} />
        <div className="fjord-valg">
          <button type="button" onClick={() => finnMedSkjold('passkey')}>Passkey</button>
          <button type="button" onClick={() => finnMedSkjold('qr')}>QR-kode</button>
          <button type="button" onClick={() => finnMedSkjold('passord')}>Passord</button>
          <button type="button" onClick={() => finnMedSkjold('reset')}>Glemt Skjold-passordet?</button>
        </div>
      <ErrorRow message={err} />
      <OrDivider />
      <SecondaryButton icon={<OnbIcon name="server" />} onClick={() => { setErr(''); setEgen(true); }}>Bruk egen serveradresse</SecondaryButton>
      <p className="onb__hint">Har Skjold-kontoen flere Notat-servere, får du velge. Har den ingen, skriver du adressen selv.</p>
    </div>
  </OnboardingScaffold>;

  if (askServer) {
    const valgt = funnet.find(s => shortServer(s.url) === shortServer(lokal.trim()))?.url || '';
    const ut = (tekst, auto) => kandidater(tekst, protokoll === 'auto' ? auto : protokoll, port)[0] || '';
    return <OnboardingScaffold key="server" back={<BackButton onClick={() => { setErr(''); if (base) setAskServer(false); else setEgen(false); }} label={base ? 'Avbryt' : 'Tilbake'} />}>
      <OnboardingTitle title="Egen serveradresse" subtitle="Hjemme bruker appen den lokale adressen, ute den eksterne. Den bytter selv." />
      <ScanBox scanning={soker} found={funnet} selected={valgt} onSelect={u => { setLokal(shortServer(u)); setErr(''); }} />
      <form onSubmit={e => { e.preventDefault(); run('server', async () => {
        if (!lokal.trim() && !ekstern.trim()) throw new Error('Skriv inn en adresse.');
        if (port && !/^\d{1,5}$/.test(port)) throw new Error('Porten må være et tall.');
        let lListe = [], eListe = [];
        try { lListe = kandidater(lokal, protokoll, port); eListe = kandidater(ekstern, protokoll, port); } catch { throw new Error('Adressen ser ikke riktig ut.'); }
        const l = lListe.length ? await finnServer(lListe, 3000) : null;
        const u = eListe.length ? await finnServer(eListe) : null;
        if (!l && !u) throw new Error('Fant ingen Skjold Notat-server på ' + shortServer((lListe[0] || eListe[0])) + '.');
        // Lagre begge: det som svarte, ellers adressen slik den mest sannsynlig virker (http hjemme, https ute).
        let lokalUrl = l || (lokal.trim() ? ut(lokal, 'http') : ''), eksternUrl = u || (ekstern.trim() ? ut(ekstern, 'https') : '');
        lagreAdresser(lokalUrl, eksternUrl);
        chooseServer(); setData(d => ({ ...d, server: l || u })); setAskServer(false);
      }); }} className="onb-stack">
        <FieldLabel>Lokal adresse (hjemme)</FieldLabel>
        <FieldBox error={!!err}>
          <FieldRow icon="home" label="Lokal adresse (hjemme)" placeholder={`192.168.1.20:${STANDARD_PORT}`} value={lokal} onChange={e => { setLokal(e.target.value); setErr(''); }}
            autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="url" />
        </FieldBox>
        <FieldLabel>Ekstern adresse (ute)</FieldLabel>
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
          <FieldBox><FieldRow icon="hash" label="Port" placeholder={`Port (valgfritt, f.eks. ${STANDARD_PORT})`} value={port} onChange={e => setPort(e.target.value.replace(/\D/g, ''))} inputMode="numeric" /></FieldBox>
          <p className="onb__hint onb__hint--local" style={{ textAlign: 'left', margin: '0 4px' }}>Auto prøver HTTPS, så HTTP, så port {STANDARD_PORT}. Gjelder begge adressene. På hjemmenettet, for eksempel <span>192.168.1.20:{STANDARD_PORT}</span></p>
        </div>}
        <PrimaryButton loading={busy === 'server'} disabled={!lokal.trim() && !ekstern.trim()}>Fortsett</PrimaryButton>
      </form>
    </OnboardingScaffold>;
  }

  if (!info) return <OnboardingScaffold key="laster"><OnboardingTitle title="Kobler til" chip={chip} /><StatusRow text="Kobler til serveren …" /></OnboardingScaffold>;

  if (info.error) return <OnboardingScaffold key="feil" back={native ? <BackButton onClick={tilServer} label="Bytt server" /> : null}>
    <OnboardingTitle title="Ingen kontakt" subtitle={`${info.error}${base ? ' på ' + shortServer(base) : ''}. Sjekk at serveren kjører og at du er på riktig nett.`} />
    <div className="onb-stack">
      <PrimaryButton onClick={load}>Prøv igjen</PrimaryButton>
      {native && <SecondaryButton icon={<OnbIcon name="server" />} onClick={tilServer}>Bytt server</SecondaryButton>}
    </div>
  </OnboardingScaffold>;

  const tilbake = native ? <BackButton onClick={tilServer} label="Bytt server" /> : null;
  const skjoldKnapp = <><SkjoldButton loading={busy === 'skjold'} onClick={() => run('skjold', () => ssoLogin(base, '/api/auth/skjold/start', sync))} /><div className="fjord-valg"><button type="button" onClick={() => run('skjold', () => ssoLogin(base, '/api/auth/skjold/start', sync, 'passkey'))}>Passkey</button><button type="button" onClick={() => run('skjold', () => ssoLogin(base, '/api/auth/skjold/start', sync, 'qr'))}>QR-kode</button><button type="button" onClick={() => run('skjold', () => ssoLogin(base, '/api/auth/skjold/start', sync, 'passord'))}>Passord</button><button type="button" onClick={() => run('skjold', () => ssoLogin(base, '/api/auth/skjold/start', sync, 'reset'))}>Glemt Skjold-passordet?</button></div></>;

  // Førstegangsoppsett: serveren har ingen administrator ennå.
  if (info.needsAdmin) return <OnboardingScaffold key="oppsett" back={tilbake}>
    <OnboardingTitle title="Lag administratoren" subtitle="Serveren er ny. Den første kontoen blir administrator." chip={chip} />
    {skjoldOn && <>
      {skjoldKnapp}
      <p className="onb__hint" style={{ textAlign: 'left', margin: '0 4px' }}>{info.skjold?.kontoEpost ? `Eieren av koblingen til Skjold Cloud, ${info.skjold.kontoEpost}, blir administrator.` : 'Eieren av koblingen til Skjold Cloud blir administrator.'}</p>
      <SkjoldEller label="eller lag en egen administrator" />
    </>}
    <form onSubmit={e => { e.preventDefault(); run('admin', async () => {
      if (!f.email.trim() || !f.password) throw new Error('Skriv inn e-post og passord.');
      const r = await fetch(base + '/api/setup/admin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: f.name, email: f.email, password: f.password }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { if (r.status === 403) load(); throw new Error(j.error || 'Feil ' + r.status); }
      await sync.useToken(j.token, j.email, base); toast?.('Du er administrator');
    }); }} className="onb-stack">
      <FieldBox error={!!err}>
        <FieldRow icon="person" label="Navn" value={f.name} onChange={upd('name')} autoComplete="name" />
        <FieldRow icon="mail" label="E-post" type="email" value={f.email} onChange={upd('email')} autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <PasswordRow label="Passord (minst 8 tegn)" value={f.password} onChange={upd('password')} autoComplete="new-password" />
      </FieldBox>
      <ErrorRow message={err} />
      <PrimaryButton loading={busy === 'admin'}>Lag administrator</PrimaryButton>
    </form>
  </OnboardingScaffold>;

  // Innlogging: «Logg inn med Skjold» først, så e-post og passord.
  const reg = mode === 'register';
  const Knapp = skjoldOn && !reg ? SecondaryButton : PrimaryButton;
  return <OnboardingScaffold key={mode} back={reg ? <BackButton onClick={() => { setMode('login'); setErr(''); }} /> : tilbake}>
    <OnboardingTitle title={reg ? 'Opprett konto' : 'Logg inn'} subtitle={reg ? 'Lag en konto på denne serveren.' : undefined} chip={chip} />
    {!reg && skjoldOn && <>
      {skjoldKnapp}
      <SkjoldEller label="eller med e-post og passord" />
    </>}
    <form onSubmit={e => { e.preventDefault(); run('passord', async () => {
      if (!f.email.trim()) throw new Error('Skriv inn e-posten din.');
      if (!f.password) throw new Error('Skriv inn passordet ditt.');
      try { await sync.login(f.email.trim(), f.password, reg, f.code); }
      catch (x) { if (x.needTotp) setNeed({ totp: true }); throw x; }
    }); }} className="onb-stack">
      <FieldBox error={!!err}>
        <FieldRow icon="mail" label="E-post" type="email" value={f.email} onChange={upd('email')} autoComplete={reg ? 'email' : 'username'} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <PasswordRow label={reg ? 'Passord (minst 8 tegn)' : 'Passord'} value={f.password} onChange={upd('password')} autoComplete={reg ? 'new-password' : 'current-password'} />
        {need.totp && <FieldRow icon="key" label="Kode fra autentiseringsappen" value={f.code} onChange={upd('code')} inputMode="numeric" autoComplete="one-time-code" autoFocus />}
      </FieldBox>
      <ErrorRow message={err} />
      <Knapp type="submit" loading={busy === 'passord'}>{reg ? 'Opprett konto' : 'Logg inn'}</Knapp>
    </form>
    {!reg && sso?.enabled && <SecondaryButton icon={<OnbIcon name="globe" />} loading={busy === 'sso'} onClick={() => run('sso', () => ssoLogin(base, '/api/sso/start', sync))}>Logg inn med {sso.name}</SecondaryButton>}
    {info.signup && <div className="onb-links">
      <button type="button" className="onb-link" onClick={() => { setMode(reg ? 'login' : 'register'); setErr(''); }}>{reg ? 'Har du konto? Logg inn' : 'Opprett konto'}</button>
    </div>}
    {!reg && <p className="onb__hint">{info.signup ? FORGOT : `Har du ikke konto? Be administratoren om å invitere deg${skjoldOn ? ', eller logg inn med Skjold' : ''}. ${FORGOT}`}</p>}
  </OnboardingScaffold>;
}
