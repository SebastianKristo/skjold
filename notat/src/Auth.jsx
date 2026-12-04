import React, { useEffect, useState } from 'react';
import { Wordmark } from './icons.jsx';
import { AppIcon } from './appicons.jsx';
import { SKJOLD_RING } from './Avatar.jsx';
import { openExternal } from './api.js';
import { isCapacitor, closeBrowser } from './native.js';
import { isNativeApp, chooseServer, shortServer, SERVER_EKSEMPEL } from './server.js';

// Velkomst, innlogging og (i Mac- og mobilappen) valg av server.
// Vises i stedet for appen når ingen er logget inn.

const field = { width: '100%', boxSizing: 'border-box', height: 44, borderRadius: 10, border: '1px solid var(--line)', background: 'var(--s2)', color: 'var(--text)', padding: '0 13px', font: 'inherit', fontSize: 15, outline: 'none' };
const primary = { width: '100%', height: 44, borderRadius: 10, border: 0, background: 'var(--text)', color: 'var(--bg)', font: 'inherit', fontSize: 15, fontWeight: 600, cursor: 'pointer' };
const secondary = { ...primary, background: 'var(--s3)', color: 'var(--text)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 };
const link = { background: 'none', border: 0, padding: 0, font: 'inherit', fontSize: 13.5, color: 'var(--muted)', cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: 3 };
const label = { fontSize: 12, fontFamily: 'var(--mono)', letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--faint)', margin: '0 0 6px' };
const nett = e => e?.message === 'Failed to fetch' || e?.name === 'TypeError' ? 'Fikk ikke kontakt med serveren' : e?.message || 'Noe gikk galt';

export const SkjoldRing = ({ size = 18 }) => <span style={{ width: size, height: size, borderRadius: '50%', background: SKJOLD_RING, boxSizing: 'border-box', padding: 2, display: 'inline-block', flex: 'none' }}>
  <span style={{ display: 'block', width: '100%', height: '100%', borderRadius: '50%', background: 'var(--s3)' }} /></span>;

// Innlogging i nettleseren (Skjold eller egen SSO). Appen venter på svaret fra serveren.
// I mobilappene åpnes innloggingen i appens nettleservindu. app=1 gjør at serveren viser «Tilbake til Skjold Notat»
// (skjoldnotat://) når den er ferdig, og vinduet lukkes så snart appen har fått svaret.
export async function ssoLogin(base, start, sync, toast) {
  const state = Array.from(crypto.getRandomValues(new Uint8Array(18)), b => b.toString(16).padStart(2, '0')).join('');
  await openExternal(`${base}${start}?state=${state}${isCapacitor() ? '&app=1' : ''}`);
  toast?.('Fullfør innloggingen i vinduet som åpnet seg');
  for (let i = 0; i < 120; i++) {
    await new Promise(r => setTimeout(r, 1500));
    const r = await fetch(`${base}/api/sso/poll?state=${state}`).catch(() => null); if (!r) continue;
    if (r.status === 200) { const j = await r.json(); closeBrowser(); sync.useToken(j.token, j.email); return; }
    if (r.status !== 202) { const j = await r.json().catch(() => ({})); closeBrowser(); toast?.(j.error || 'Innloggingen feilet'); return; }
  }
}

function Shell({ children, foot }) {
  return <div style={{ position: 'fixed', inset: 0, overflow: 'auto', background: 'var(--bg)', display: 'flex', flexDirection: 'column', alignItems: 'center', padding: 'calc(env(safe-area-inset-top) + 24px) 16px calc(env(safe-area-inset-bottom) + 24px)', boxSizing: 'border-box' }}>
    <div className="drag" style={{ position: 'fixed', top: 0, left: 0, right: 0, height: 28 }} />
    <div style={{ flex: 1, minHeight: 24 }} />
    <div style={{ width: '100%', maxWidth: 400 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 36 }}><AppIcon size={36} /><Wordmark size={17} /></div>
      {children}
    </div>
    <div style={{ flex: 1.4, minHeight: 24 }} />
    {foot && <div style={{ fontSize: 12, color: 'var(--faint)', fontFamily: 'var(--mono)', textAlign: 'center' }}>{foot}</div>}
  </div>;
}
const Title = ({ children, sub }) => <div style={{ marginBottom: 26 }}>
  <h1 style={{ fontSize: 26, fontWeight: 600, letterSpacing: '-.01em', margin: '0 0 8px' }}>{children}</h1>
  {sub && <div style={{ fontSize: 14.5, color: 'var(--muted)', lineHeight: 1.5 }}>{sub}</div>}</div>;
const Or = ({ children = 'eller' }) => <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '22px 0', color: 'var(--faint)', fontSize: 12.5 }}>
  <span style={{ flex: 1, height: 1, background: 'var(--line)' }} />{children}<span style={{ flex: 1, height: 1, background: 'var(--line)' }} /></div>;
const Err = ({ children }) => children ? <div role="alert" style={{ color: 'var(--red-fg)', fontSize: 13.5, lineHeight: 1.4 }}>{children}</div> : null;

export default function AuthGate({ data, setData, sync, toast }) {
  const native = isNativeApp();
  const base = (data.server || '').replace(/\/$/, '');
  const [info, setInfo] = useState(null);        // svaret fra /api/setup, eller { error }
  const [sso, setSso] = useState(null);
  const [mode, setMode] = useState('login');     // login | register
  const [f, setF] = useState({ name: '', email: '', password: '', code: '' });
  const [need, setNeed] = useState({ totp: false });
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const [server, setServer] = useState(native ? base : '');
  const [askServer, setAskServer] = useState(native && !base);
  const upd = k => e => setF(x => ({ ...x, [k]: e.target.value }));

  const load = () => {
    if (!base) return;
    setInfo(null); setErr('');
    Promise.all([
      fetch(base + '/api/setup').then(r => r.ok ? r.json() : r.status === 404 ? { old: true } : Promise.reject(new Error('Feil ' + r.status))),
      fetch(base + '/api/sso/config').then(r => r.ok ? r.json() : null).catch(() => null)
    ]).then(([s, c]) => { setInfo(s); setSso(c); }).catch(e => setInfo({ error: nett(e) }));
  };
  useEffect(() => { if (!askServer) load(); }, [base, askServer]);

  const run = async fn => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(nett(e)); } finally { setBusy(false); } };
  const skjoldOn = !!(info?.skjold?.login || sso?.skjold);
  const skjoldBtn = <button type="button" style={secondary} disabled={busy} onClick={() => ssoLogin(base, '/api/auth/skjold/start', sync, toast)}><SkjoldRing />Logg inn med Skjold</button>;
  const changeServer = native && <button type="button" style={link} onClick={() => { setServer(base); setAskServer(true); }}>Bytt server</button>;
  const foot = base ? shortServer(base) : '';

  // Mac og mobil: første steg er å skrive inn serveradressen.
  if (askServer) return <Shell>
    <Title sub="Skriv inn adressen til Skjold Notat-serveren din. Du finner den der serveren kjører, for eksempel på Unraid eller i Skjold Cloud.">Koble til serveren</Title>
    <form onSubmit={e => { e.preventDefault(); run(async () => {
      let u = server.trim().replace(/\/+$/, ''); if (!u) throw new Error('Skriv inn en adresse');
      if (!/^https?:\/\//i.test(u)) u = (/^(\d+\.){3}\d+(:\d+)?$|^[\w-]+(:\d+)?$|\.local(:\d+)?$/.test(u) ? 'http://' : 'https://') + u;
      const r = await fetch(u + '/api/health').catch(() => null);
      if (!r || !r.ok) throw new Error('Fant ingen Skjold Notat-server på ' + shortServer(u));
      chooseServer(); setData(d => ({ ...d, server: u })); setAskServer(false);
    }); }} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div><div style={label}>Serveradresse</div>
        <input value={server} onChange={e => setServer(e.target.value)} placeholder={SERVER_EKSEMPEL} autoFocus autoCapitalize="none" autoCorrect="off" inputMode="url" style={{ ...field, fontFamily: 'var(--mono)', fontSize: 14 }} /></div>
      <div style={{ fontSize: 12.5, color: 'var(--faint)' }}>På hjemmenettet, for eksempel <span style={{ fontFamily: 'var(--mono)' }}>http://192.168.1.20:8081</span></div>
      <Err>{err}</Err>
      <button style={primary} disabled={busy}>{busy ? 'Kobler til …' : 'Fortsett'}</button>
    </form>
  </Shell>;

  if (!info) return <Shell foot={foot}><div style={{ color: 'var(--muted)', fontSize: 14 }}>Kobler til …</div></Shell>;

  if (info.error) return <Shell foot={foot}>
    <Title sub={`${info.error}${base ? ' på ' + shortServer(base) : ''}. Sjekk at serveren kjører og at du er på riktig nett.`}>Ingen kontakt</Title>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <button style={primary} onClick={load}>Prøv igjen</button>
      {native && <button style={secondary} onClick={() => { setServer(base); setAskServer(true); }}>Bytt server</button>}
    </div>
  </Shell>;

  // Førstegangsoppsett: serveren har ingen administrator ennå.
  if (info.needsAdmin) return <Shell foot={foot}>
    <Title sub="Serveren er ny og har ingen brukere ennå. Den første kontoen blir administrator.">Velkommen til Skjold Notat</Title>
    {skjoldOn && <>
      {skjoldBtn}
      <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 10, lineHeight: 1.45 }}>Serveren er koblet til Skjold Cloud. {info.skjold?.kontoEpost ? <>Eieren av koblingen, <span style={{ color: 'var(--text3)' }}>{info.skjold.kontoEpost}</span>, blir administrator.</> : 'Eieren av koblingen blir administrator.'}</div>
      <Or>eller lag en egen administrator</Or>
    </>}
    {!skjoldOn && info.skjold?.koblet && <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 18 }}>Serveren er koblet til Skjold Cloud, men «Logg inn med Skjold» er ikke slått på der.</div>}
    <form onSubmit={e => { e.preventDefault(); run(async () => {
      const r = await fetch(base + '/api/setup/admin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: f.name, email: f.email, password: f.password }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { if (r.status === 403) load(); throw new Error(j.error || 'Feil ' + r.status); }
      sync.useToken(j.token, j.email); toast?.('Du er administrator');
    }); }} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div><div style={label}>Navn</div><input value={f.name} onChange={upd('name')} autoComplete="name" placeholder="Ola Nordmann" style={field} /></div>
      <div><div style={label}>E-post</div><input type="email" value={f.email} onChange={upd('email')} autoComplete="email" autoCapitalize="none" placeholder="ola@eksempel.no" style={field} /></div>
      <div><div style={label}>Passord</div><input type="password" value={f.password} onChange={upd('password')} autoComplete="new-password" placeholder="Minst 8 tegn" style={field} /></div>
      <Err>{err}</Err>
      <button style={primary} disabled={busy}>{busy ? 'Lager konto …' : 'Lag administrator'}</button>
    </form>
    {changeServer && <div style={{ marginTop: 18 }}>{changeServer}</div>}
  </Shell>;

  // Innlogging
  const reg = mode === 'register';
  return <Shell foot={foot}>
    <Title sub={reg ? 'Lag en konto på denne serveren.' : 'Logg inn for å se notatene dine.'}>{reg ? 'Opprett konto' : 'Logg inn'}</Title>
    {skjoldOn && !reg && <>{skjoldBtn}<Or>eller med e-post</Or></>}
    <form onSubmit={e => { e.preventDefault(); run(async () => {
      try { await sync.login(f.email, f.password, reg, f.code); }
      catch (x) { if (x.needTotp) setNeed({ totp: true }); throw x; }
    }); }} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div><div style={label}>E-post</div><input type="email" value={f.email} onChange={upd('email')} autoComplete="email" autoCapitalize="none" autoFocus={!skjoldOn} style={field} /></div>
      <div><div style={label}>Passord</div><input type="password" value={f.password} onChange={upd('password')} autoComplete={reg ? 'new-password' : 'current-password'} placeholder={reg ? 'Minst 8 tegn' : ''} style={field} /></div>
      {need.totp && <div><div style={label}>Kode</div><input value={f.code} onChange={upd('code')} placeholder="Fra autentiseringsappen" inputMode="numeric" autoComplete="one-time-code" autoFocus style={{ ...field, fontFamily: 'var(--mono)' }} /></div>}
      <Err>{err}</Err>
      <button style={primary} disabled={busy}>{busy ? 'Vent …' : reg ? 'Opprett konto' : 'Logg inn'}</button>
    </form>
    {sso?.enabled && !reg && <button type="button" style={{ ...secondary, marginTop: 12 }} onClick={() => ssoLogin(base, '/api/sso/start', sync, toast)}>Logg inn med {sso.name}</button>}
    <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', marginTop: 22 }}>
      {info.signup && <button type="button" style={link} onClick={() => { setMode(reg ? 'login' : 'register'); setErr(''); }}>{reg ? 'Har du konto? Logg inn' : 'Opprett konto'}</button>}
      {changeServer}
    </div>
    {!info.signup && !reg && <div style={{ fontSize: 12.5, color: 'var(--faint)', marginTop: 14, lineHeight: 1.45 }}>Har du ikke konto? Be administratoren om å invitere deg{skjoldOn ? ', eller logg inn med Skjold hvis du er medlem i Skjold Cloud' : ''}.</div>}
  </Shell>;
}
