// Innlogging («Logg inn med Skjold» først når serveren er koblet til Skjold Cloud), førstegangsoppsett (første bruker blir administrator) og valg av server i desktop-appen.
import React from 'react';
import { api, isDesktop, serverBase, setServerBase, setToken } from './api';
import { SkjoldMark, SkrivIkon, Wordmark } from './Brand';

export type LoginMode = 'login' | 'setup' | 'server';
type Props = { mode: LoginMode; error?: string; onDone: (user: any) => void; platform: 'mac' | 'win' | 'web' };

const ACC = 'var(--acc)';
// Før innlogging finnes ingen brukerinnstilling for tema, så skjermen følger systemet.
const useDark = () => {
  const q = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
  const [dark, setDark] = React.useState(!!q?.matches);
  React.useEffect(() => { if (!q) return; const f = () => setDark(q.matches); q.addEventListener('change', f); return () => q.removeEventListener('change', f) }, []);
  return dark;
};
const input: React.CSSProperties = { padding: '9px 12px', border: '1px solid var(--line)', borderRadius: 8, outline: 'none', fontFamily: 'inherit', fontSize: 14, color: 'var(--ink)', background: 'var(--field)' };
// Feilmelding fra «Logg inn med Skjold» kommer tilbake i adressen (?skjold_feil=…). Den fjernes fra adressen etterpå.
export function takeSkjoldParam(name: string): string {
  try {
    const u = new URL(location.href), v = u.searchParams.get(name);
    if (v === null) return '';
    u.searchParams.delete(name);
    history.replaceState(null, '', u.pathname + (u.search ? u.search : '') + u.hash);
    return v || ' ';
  } catch { return '' }
}
const label: React.CSSProperties = { fontSize: 13, color: 'var(--ink3)' };
const THEME = {
  light: { '--app': '#eceef2', '--card': '#fff', '--field': '#fff', '--line': '#e4e6ea', '--ink': '#16181d', '--ink3': '#5b616d', '--ink4': '#8b919c', '--acc': '#d9a441', '--acc-ink': '#8a6212', '--acc-on': '#0b0b0c', '--brand-bar': '#0b0b0c', '--brand-gold': '#d9a441' },
  dark: { '--app': '#0b0b0c', '--card': '#141415', '--field': '#1a1a1c', '--line': '#242426', '--ink': '#f2f2ee', '--ink3': '#a6a6a1', '--ink4': '#8b8b86', '--acc': '#f0c46a', '--acc-ink': '#f0c46a', '--acc-on': '#0b0b0c', '--brand-bar': '#f2f2ee', '--brand-gold': '#f0c46a' }
};

export function Login({ mode: start, error: startErr, onDone, platform }: Props) {
  const [mode, setMode] = React.useState<LoginMode>(start);
  const [server, setServer] = React.useState(serverBase());
  const [name, setName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [err, setErr] = React.useState(() => takeSkjoldParam('skjold_feil').trim() || startErr || '');
  const [busy, setBusy] = React.useState(false);
  // «Logg inn med Skjold» finnes når serveren er koblet til Skjold Cloud. Bare på nettet: appene har ikke tilbakekallet.
  const [skjold, setSkjold] = React.useState(false);
  const dark = useDark();
  React.useEffect(() => {
    if (mode !== 'login' || isDesktop()) return;
    api('GET', '/api/auth/skjold/status', undefined, { timeout: 4000 }).then(r => setSkjold(!!r.enabled), () => setSkjold(false));
  }, [mode]);
  // Adressen brukeren kom til (f.eks. /?doc=… fra Skjold Drive) tas med gjennom innloggingen.
  const skjoldLogin = () => {
    setBusy(true);
    const back = location.pathname + location.search + location.hash;
    // passkey=1: alltid den universelle Skjold-passkeyen. Er du alt logget inn hos Skjold Cloud, kommer du rett inn;
    // ellers spør Skjold Cloud om passkeyen (og viser passord og e-postkode der).
    location.href = serverBase() + '/api/auth/skjold/start?passkey=1' + (back !== '/' ? '&return_to=' + encodeURIComponent(back) : '');
  };

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErr('');
    setBusy(true);
    try {
      if (mode === 'server') {
        if (!/^https?:\/\/[^\s/]+/.test(server.trim())) throw new Error('Skriv hele adressen, for eksempel https://mitt-navn.duckdns.org.');
        setServerBase(server);
        await api('GET', '/api/health', undefined, { timeout: 4000 });
        const { needed } = await api('GET', '/api/setup');
        setMode(needed ? 'setup' : 'login');
        return;
      }
      const r = mode === 'setup'
        ? await api('POST', '/api/setup', { name: name.trim(), email: email.trim(), password })
        : await api('POST', '/api/login', { email: email.trim(), password });
      setToken(r.token);
      onDone(r.user);
    } catch (x: any) {
      setErr(x.message);
    } finally {
      setBusy(false);
    }
  };

  const title = mode === 'setup' ? 'Opprett administrator' : mode === 'server' ? 'Koble til server' : 'Logg inn';
  const sub = mode === 'setup'
    ? 'Serveren er ny. Den første kontoen blir administrator og kan invitere de andre.'
    : mode === 'server' ? 'Skriv adressen til Skjold Skriv-serveren din.'
    : skjold ? 'Bruk Skjold-kontoen din. Da får du samme navn og bilde i alle Skjold-tjenestene.' : 'Logg inn for å åpne dokumentene dine.';
  const showSkjold = mode === 'login' && skjold;
  const btn = busy ? 'Vent …' : mode === 'setup' ? 'Opprett og logg inn' : mode === 'server' ? 'Koble til' : 'Logg inn';

  return (
    <div style={{ ...(THEME[dark ? 'dark' : 'light'] as React.CSSProperties), height: '100vh', display: 'flex', flexDirection: 'column', background: 'var(--app)', fontFamily: "'Sora',sans-serif", color: 'var(--ink)' }}>
      <div data-tauri-drag-region="true" style={{ height: 56, flex: 'none', display: 'flex', alignItems: 'center', gap: 10, padding: '0 18px' }}>
        {platform === 'mac' && <div style={{ width: 64 }} />}
        <SkrivIkon size={26} />
        <Wordmark size={15} />
      </div>
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <form onSubmit={submit} style={{ width: 380, background: 'var(--card)', borderRadius: 14, boxShadow: dark ? '0 0 0 1px #242426, 0 24px 60px rgba(0,0,0,.4)' : '0 1px 3px rgba(16,24,40,.06), 0 0 0 1px rgba(16,24,40,.03), 0 24px 60px rgba(16,24,40,.08)', padding: '28px 28px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <div style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-.01em' }}>{title}</div>
            <div style={{ fontSize: 13.5, color: 'var(--ink3)', marginTop: 6, lineHeight: 1.5 }}>{sub}</div>
          </div>
          {showSkjold && (
            <>
              <button type="button" onClick={skjoldLogin} disabled={busy} autoFocus
                style={{ marginTop: 4, padding: '11px 14px', borderRadius: 999, border: 'none', background: ACC, color: 'var(--acc-on)', fontWeight: 600, fontSize: 14, fontFamily: 'inherit', cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.7 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
                <SkjoldMark height={14} bar="var(--acc-on)" gold="var(--acc-on)" />Logg inn med Skjold
              </button>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12, color: 'var(--ink4)' }}>
                <span style={{ flex: 1, height: 1, background: 'var(--line)' }} />eller med e-post og passord<span style={{ flex: 1, height: 1, background: 'var(--line)' }} />
              </div>
            </>
          )}
          {mode === 'server' && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span style={label}>Serveradresse</span>
              <input style={input} value={server} onChange={e => setServer(e.target.value)} placeholder="https://mitt-navn.duckdns.org" autoFocus /></label>
          )}
          {mode === 'setup' && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span style={label}>Navn</span>
              <input style={input} value={name} onChange={e => setName(e.target.value)} placeholder="Fornavn Etternavn" autoFocus /></label>
          )}
          {mode !== 'server' && (
            <>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span style={label}>E-post</span>
                <input style={input} type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="navn@student.no" autoFocus={mode === 'login' && !showSkjold} autoComplete="username" /></label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span style={label}>Passord</span>
                <input style={input} type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete={mode === 'setup' ? 'new-password' : 'current-password'} placeholder={mode === 'setup' ? 'Minst 8 tegn' : ''} /></label>
            </>
          )}
          {err && <div role="alert" style={{ fontSize: 13, color: dark ? '#ff8a80' : '#b3261e', lineHeight: 1.45 }}>{err}</div>}
          <button type="submit" disabled={busy} style={{ marginTop: 4, padding: '10px 14px', borderRadius: 999, ...(showSkjold ? { border: '1px solid var(--line)', background: 'transparent', color: 'var(--ink)' } : { border: 'none', background: ACC, color: 'var(--acc-on)' }), fontWeight: 600, fontSize: 14, fontFamily: 'inherit', cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.7 : 1 }}>{btn}</button>
          {mode === 'login' && <div style={{ fontSize: 12.5, color: 'var(--ink4)', lineHeight: 1.5 }}>Fikk du en invitasjon? Åpne lenken i e-posten, så kommer du rett inn i dokumentet.</div>}
          {isDesktop() && mode !== 'server' && (
            <div onClick={() => { setErr(''); setMode('server') }} style={{ fontSize: 12.5, color: 'var(--acc-ink)', cursor: 'pointer' }}>Bytt server ({serverBase().replace(/^https?:\/\//, '')})</div>
          )}
        </form>
      </div>
    </div>
  );
}
