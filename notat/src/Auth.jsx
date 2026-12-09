import React, { useEffect, useState } from 'react';
import { SKJOLD_RING } from './Avatar.jsx';
import { isCapacitor, openLoginWindow, waitForLogin } from './native.js';
import { haptikk } from './haptikk.js';
import { isNativeApp, chooseServer, shortServer, SERVER_EKSEMPEL } from './server.js';
import {
  OnboardingScaffold, OnboardingTitle, BrandMark, BackButton, ServerChip, FieldBox, FieldRow, PasswordRow,
  ErrorRow, StatusRow, PrimaryButton, SecondaryButton, OrDivider, AdvancedToggle, OnbIcon,
} from './Onboarding.jsx';

// Velkomst, innlogging og (i Mac- og mobilappen) valg av server. Vises i stedet for appen når ingen er logget inn.
// Samme mal som de andre Skjold-appene (Onboarding.jsx): svart med glød øverst, merket øverst til venstre,
// stor tittel og skjema nederst, felt med ikon foran, rød ramme og rød feillinje, hvit kapselknapp.

const FORGOT = 'Glemt passordet? Spør administratoren av serveren.';
const STANDARD_PORT = 8081;   // web-appen i docker-compose
const nett = e => e?.message === 'Failed to fetch' || e?.name === 'TypeError' ? 'Fikk ikke kontakt med serveren' : e?.message || 'Noe gikk galt';

export const SkjoldRing = ({ size = 18 }) => <span style={{ width: size, height: size, borderRadius: '50%', background: SKJOLD_RING, boxSizing: 'border-box', padding: 2, display: 'inline-block', flex: 'none' }}>
  <span style={{ display: 'block', width: '100%', height: '100%', borderRadius: '50%', background: 'var(--s3)' }} /></span>;

// Innlogging i et eget vindu (Skjold eller egen SSO). Appen venter på svaret fra serveren.
// iPhone og iPad: Apples innloggingsvindu, som lukker seg selv. app=1 gjør at serveren sender appen tilbake (skjoldnotat://).
// passkey: «Logg inn med Skjold» ber om den universelle Skjold-passkeyen (serveren legger til login_hint=passkey).
export async function ssoLogin(base, start, sync, passkey = false) {
  const state = Array.from(crypto.getRandomValues(new Uint8Array(18)), b => b.toString(16).padStart(2, '0')).join('');
  const vindu = await openLoginWindow(`${base}${start}?state=${state}${passkey ? '&passkey=1' : ''}${isCapacitor() ? '&app=1' : ''}`);
  const j = await waitForLogin(base, state, vindu);
  sync.useToken(j.token, j.email);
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

async function finnServer(liste) {
  for (const u of liste) {
    const r = await fetch(u + '/api/health', { signal: AbortSignal.timeout?.(6000) }).catch(() => null);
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
  const [server, setServer] = useState(native ? shortServer(base) : '');
  const [askServer, setAskServer] = useState(native && !base);
  const [avansert, setAvansert] = useState(false);
  const [protokoll, setProtokoll] = useState('auto');
  const [port, setPort] = useState('');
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

  const run = async (hva, fn) => { setBusy(hva); setErr(''); try { await fn(); haptikk.suksess(); } catch (e) { if (!e?.avbrutt) { setErr(nett(e)); haptikk.feil(); } } finally { setBusy(''); } };
  const skjoldOn = !!(info?.skjold?.login || sso?.skjold);
  const tilServer = () => { setServer(shortServer(base)); setErr(''); setAskServer(true); };
  const chip = base ? <ServerChip name={shortServer(base).replace(/:\d+$/, '')} address={base} /> : null;

  // Mac og mobil: første steg er å skrive inn serveradressen.
  if (askServer) return <OnboardingScaffold key="server" back={base ? <BackButton onClick={() => setAskServer(false)} label="Avbryt" /> : null}>
    <OnboardingTitle title={'Koble til\nserveren'} subtitle="Skriv inn adressen til Skjold Notat-serveren din." />
    <form onSubmit={e => { e.preventDefault(); run('server', async () => {
      if (!server.trim()) throw new Error('Skriv inn adressen til serveren.');
      if (port && !/^\d{1,5}$/.test(port)) throw new Error('Porten må være et tall.');
      let liste; try { liste = kandidater(server, protokoll, port); } catch { throw new Error('Adressen ser ikke riktig ut.'); }
      const u = await finnServer(liste);
      if (!u) throw new Error('Fant ingen Skjold Notat-server på ' + shortServer(liste[0]) + '.');
      chooseServer(); setData(d => ({ ...d, server: u })); setAskServer(false);
    }); }} className="onb-stack" style={{ gap: 18 }}>
      <FieldBox error={!!err}>
        <FieldRow icon="server" label="Serveradresse" placeholder={shortServer(SERVER_EKSEMPEL)} value={server} onChange={e => { setServer(e.target.value); setErr(''); }}
          autoFocus autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="url" />
      </FieldBox>
      <ErrorRow message={err} />
      <AdvancedToggle open={avansert} onToggle={() => setAvansert(a => !a)} />
      {avansert && <div className="onb-advanced">
        <div className="onb-label">Protokoll</div>
        <div className="onb-seg" role="group" aria-label="Protokoll">
          {[['auto', 'Auto'], ['https', 'HTTPS'], ['http', 'HTTP']].map(([k, n]) => <button key={k} type="button" aria-pressed={protokoll === k} onClick={() => setProtokoll(k)}>{n}</button>)}
        </div>
        <FieldBox><FieldRow icon="hash" label="Port" placeholder={`Port (valgfritt, f.eks. ${STANDARD_PORT})`} value={port} onChange={e => setPort(e.target.value.replace(/\D/g, ''))} inputMode="numeric" /></FieldBox>
        <p className="onb__hint onb__hint--local" style={{ textAlign: 'left', margin: '0 6px' }}>Auto prøver HTTPS, så HTTP, så port {STANDARD_PORT}. På hjemmenettet, for eksempel <span>192.168.1.20:{STANDARD_PORT}</span></p>
      </div>}
      <PrimaryButton loading={busy === 'server'}>Fortsett</PrimaryButton>
    </form>
  </OnboardingScaffold>;

  if (!info) return <OnboardingScaffold key="laster" chip={chip}><StatusRow text="Kobler til …" /></OnboardingScaffold>;

  if (info.error) return <OnboardingScaffold key="feil" chip={chip}>
    <OnboardingTitle title={'Ingen\nkontakt'} subtitle={`${info.error}${base ? ' på ' + shortServer(base) : ''}. Sjekk at serveren kjører og at du er på riktig nett.`} />
    <div className="onb-stack">
      <PrimaryButton onClick={load}>Prøv igjen</PrimaryButton>
      {native && <SecondaryButton icon={<OnbIcon name="server" />} onClick={tilServer}>Bytt server</SecondaryButton>}
    </div>
  </OnboardingScaffold>;

  const tilbake = native ? <BackButton onClick={tilServer} label="Bytt server" /> : null;
  // «Logg inn med Skjold»: alltid med den universelle passkeyen. Er du alt logget inn hos Skjold Cloud, kommer du rett inn;
  // ellers spør Skjold Cloud om passkeyen (og viser passord og e-postkode der).
  const skjoldLogin = () => run('skjold', () => ssoLogin(base, '/api/auth/skjold/start', sync, true));
  const skjoldKnapp = <SecondaryButton icon={<BrandMark height={13} />} loading={busy === 'skjold'} onClick={skjoldLogin}>Logg inn med Skjold</SecondaryButton>;

  // Førstegangsoppsett: serveren har ingen administrator ennå.
  if (info.needsAdmin) return <OnboardingScaffold key="oppsett" back={tilbake} chip={chip}>
    <OnboardingTitle title={'Velkommen til\nSkjold Notat'} subtitle="Serveren er ny. Den første kontoen blir administrator." />
    {skjoldOn && <>
      {skjoldKnapp}
      <p className="onb__hint" style={{ textAlign: 'left', margin: '0 6px' }}>{info.skjold?.kontoEpost ? `Eieren av koblingen til Skjold Cloud, ${info.skjold.kontoEpost}, blir administrator.` : 'Eieren av koblingen til Skjold Cloud blir administrator.'}</p>
      <OrDivider label="eller lag en egen administrator" />
    </>}
    <form onSubmit={e => { e.preventDefault(); run('admin', async () => {
      if (!f.email.trim() || !f.password) throw new Error('Skriv inn e-post og passord.');
      const r = await fetch(base + '/api/setup/admin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: f.name, email: f.email, password: f.password }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { if (r.status === 403) load(); throw new Error(j.error || 'Feil ' + r.status); }
      sync.useToken(j.token, j.email); toast?.('Du er administrator');
    }); }} className="onb-stack" style={{ gap: 18 }}>
      <FieldBox error={!!err}>
        <FieldRow icon="person" label="Navn" value={f.name} onChange={upd('name')} autoComplete="name" />
        <FieldRow icon="mail" label="E-post" type="email" value={f.email} onChange={upd('email')} autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <PasswordRow label="Passord (minst 8 tegn)" value={f.password} onChange={upd('password')} autoComplete="new-password" />
      </FieldBox>
      <ErrorRow message={err} />
      <PrimaryButton loading={busy === 'admin'}>Lag administrator</PrimaryButton>
    </form>
  </OnboardingScaffold>;

  // Innlogging
  const reg = mode === 'register';
  return <OnboardingScaffold key={mode} warm back={reg ? <BackButton onClick={() => { setMode('login'); setErr(''); }} /> : tilbake} chip={chip}>
    <OnboardingTitle title={reg ? 'Opprett\nkonto' : 'Logg inn'} subtitle={reg ? 'Lag en konto på denne serveren.' : 'Logg inn for å se notatene dine.'} />
    {/* Koblet til Skjold Cloud: én gull hovedknapp øverst, den lokale innloggingen under, dempet. */}
    {!reg && skjoldOn && <>
      <PrimaryButton gold icon={<BrandMark height={15} />} loading={busy === 'skjold'} onClick={skjoldLogin}>Logg inn med Skjold</PrimaryButton>
      <OrDivider label="eller med e-post og passord" />
    </>}
    <form onSubmit={e => { e.preventDefault(); run('passord', async () => {
      if (!f.email.trim()) throw new Error('Skriv inn e-posten din.');
      if (!f.password) throw new Error('Skriv inn passordet ditt.');
      try { await sync.login(f.email.trim(), f.password, reg, f.code); }
      catch (x) { if (x.needTotp) setNeed({ totp: true }); throw x; }
    }); }} className="onb-stack" style={{ gap: 18 }}>
      <FieldBox error={!!err}>
        <FieldRow icon="mail" label="E-post" type="email" value={f.email} onChange={upd('email')} autoComplete={reg ? 'email' : 'username'} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <PasswordRow label={reg ? 'Passord (minst 8 tegn)' : 'Passord'} value={f.password} onChange={upd('password')} autoComplete={reg ? 'new-password' : 'current-password'} />
        {need.totp && <FieldRow icon="key" label="Kode fra autentiseringsappen" value={f.code} onChange={upd('code')} inputMode="numeric" autoComplete="one-time-code" autoFocus />}
      </FieldBox>
      <ErrorRow message={err} />
      {!reg && skjoldOn
        ? <SecondaryButton type="submit" loading={busy === 'passord'}>Logg inn</SecondaryButton>
        : <PrimaryButton loading={busy === 'passord'}>{reg ? 'Opprett konto' : 'Logg inn'}</PrimaryButton>}
    </form>
    {!reg && sso?.enabled && <>
      <OrDivider />
      <div className="onb-stack">
        <SecondaryButton icon={<OnbIcon name="globe" />} loading={busy === 'sso'} onClick={() => run('sso', () => ssoLogin(base, '/api/sso/start', sync))}>Logg inn med {sso.name}</SecondaryButton>
      </div>
    </>}
    <div className="onb-links">
      {info.signup && <button type="button" className="onb-link" onClick={() => { setMode(reg ? 'login' : 'register'); setErr(''); }}>{reg ? 'Har du konto? Logg inn' : 'Opprett konto'}</button>}
    </div>
    {!reg && <p className="onb__hint">{info.signup ? FORGOT : `Har du ikke konto? Be administratoren om å invitere deg${skjoldOn ? ', eller logg inn med Skjold' : ''}. ${FORGOT}`}</p>}
  </OnboardingScaffold>;
}
