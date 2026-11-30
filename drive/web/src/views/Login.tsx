import { useState } from 'preact/hooks';
import { api, ApiError } from '../api';
import { Wordmark } from '../components/ui';

/** Førstegangsoppsett (første konto blir admin) eller innlogging. */
/** `passkey`: serveren er koblet til Skjold Cloud, så den universelle Skjold-passkeyen kan brukes (ett trykk). */
export function Login({ needsAdmin, skjold, passkey, onDone }: { needsAdmin: boolean; skjold: boolean; passkey?: boolean; onDone: () => void }) {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (needsAdmin) await api.post('/api/setup', { username: username.trim().toLowerCase(), email: email.trim() || undefined, password });
      else await api.post('/api/auth/login', { username: username.trim(), password, device_name: 'Nettleser' });
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Fikk ikke kontakt med serveren');
    } finally {
      setBusy(false);
    }
  };

  const returnTo = encodeURIComponent(location.pathname + location.search);
  return (
    <main class="innlogging">
      <div class="innlogging-kort">
        <Wordmark />
        <h1>{needsAdmin ? 'Sett opp Skjold Drive' : 'Logg inn'}</h1>
        <p class="dempet">
          {needsAdmin ? 'Den første kontoen blir administrator. Filene dine lagres som vanlige filer på serveren.' : 'Filene dine, på din egen server.'}
        </p>
        {skjold && !needsAdmin && (
          <>
            {passkey && (
              <a class="knapp hoved bred" href={`/api/auth/skjold/login?passkey=1&return_to=${returnTo}`}>
                Logg inn med passkey
              </a>
            )}
            <a class="knapp skjold" href={`/api/auth/skjold/login?return_to=${returnTo}`}>
              <span class="skjold-prikk" /> Logg inn med Skjold
            </a>
            <div class="eller"><span>eller</span></div>
          </>
        )}
        <form onSubmit={submit}>
          <label class="felt">
            <span>{needsAdmin ? 'Brukernavn' : 'Brukernavn eller e-post'}</span>
            <input autoFocus autoComplete="username" value={username} onInput={(e) => setUsername((e.target as HTMLInputElement).value)} required />
          </label>
          {needsAdmin && (
            <label class="felt">
              <span>E-post (valgfritt)</span>
              <input type="email" autoComplete="email" value={email} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} />
            </label>
          )}
          <label class="felt">
            <span>Passord</span>
            <input type="password" autoComplete={needsAdmin ? 'new-password' : 'current-password'} value={password} minLength={needsAdmin ? 8 : undefined}
              onInput={(e) => setPassword((e.target as HTMLInputElement).value)} required />
          </label>
          {error && <p class="feilmelding">{error}</p>}
          <button class="knapp hoved bred" disabled={busy}>{busy ? 'Et øyeblikk …' : needsAdmin ? 'Lag kontoen' : 'Logg inn'}</button>
        </form>
      </div>
      <p class="mono fot">SKJOLD LAB · DRIVE</p>
    </main>
  );
}
