import { useState } from 'preact/hooks';
import { api, ApiError } from '../api';
import { Wordmark } from '../components/ui';
import { Icon } from '../components/icons';
import { SkjoldEller, SkjoldLoginKnapp } from '../components/SkjoldLoginKnapp';
import { avbrutt, kanPasskey, loggInnMedPasskey, passkeyFeil } from '../passkey';

/** Førstegangsoppsett (første konto blir admin) eller innlogging. */
/** `passkey`: serveren er koblet til Skjold Cloud (brukes ikke lenger her: «Logg inn med Skjold» ber alltid om passkeyen, og serveren tar bort hintet når det ikke går). */
/** `lokalPasskey`: serveren har egne passkeyer for Drive (lokale brukere, uten Skjold). */
/** `glemt`: serveren kan sende e-post (koblet til Skjold Cloud), så «Glemt passordet?» sender en lenke. Ellers vises den gamle teksten. */
export function Login({ needsAdmin, skjold, lokalPasskey, glemt, onDone }: {
  needsAdmin: boolean; skjold: boolean; passkey?: boolean; lokalPasskey?: boolean; glemt?: boolean; onDone: () => void;
}) {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [glemtÅpen, setGlemtÅpen] = useState(false);
  /** Tofaktor: passordet var riktig, og serveren vil ha koden fra autentiseringsappen. */
  const [tofaktor, setTofaktor] = useState(false);
  const [kode, setKode] = useState('');

  const submit = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (needsAdmin) await api.post('/api/setup', { username: username.trim().toLowerCase(), email: email.trim() || undefined, password });
      else await api.post('/api/auth/login', { username: username.trim(), password, device_name: 'Nettleser', ...(tofaktor ? { code: kode.trim() } : {}) });
      onDone();
    } catch (err) {
      if (err instanceof ApiError && err.data?.two_factor) {
        // Første gang: bare be om koden (ingen feilmelding). Etterpå: feil kode.
        if (tofaktor) setError(err.message);
        setTofaktor(true);
        setKode('');
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Fikk ikke kontakt med serveren');
    } finally {
      setBusy(false);
    }
  };

  const lokal = Boolean(lokalPasskey && !needsAdmin && kanPasskey());
  const medPasskey = async () => {
    setBusy(true);
    setError('');
    try {
      await loggInnMedPasskey();
      onDone();
    } catch (err) {
      if (!avbrutt(err)) setError(passkeyFeil(err));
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
            {/* Koblet til Skjold Cloud: én hovedknapp. Den ber om den universelle passkeyen (login_hint=passkey), */}
            {/* så er du alt logget inn hos Skjold Cloud kommer du rett inn. Ellers spør Skjold Cloud om passkeyen. */}
            <SkjoldLoginKnapp href={`/api/auth/skjold/login?return_to=${returnTo}`} />
            <div class="fjord-valg"><a href={`/api/auth/skjold/login?return_to=${returnTo}&passkey=1`}>Passkey</a><a href={`/api/auth/skjold/login?return_to=${returnTo}&metode=qr`}>QR-kode</a><a href={`/api/auth/skjold/login?return_to=${returnTo}&metode=passord`}>Passord</a><a href={`/api/auth/skjold/login?return_to=${returnTo}&metode=reset`}>Glemt Skjold-passordet?</a></div>
            <SkjoldEller />
          </>
        )}
        {!skjold && lokal && (
          <>
            <button type="button" class="knapp hoved bred" disabled={busy} onClick={() => void medPasskey()}>
              <Icon name="lock" size={18} /> Logg inn med passkey
            </button>
            <div class="eller"><span>eller</span></div>
          </>
        )}
        {tofaktor && !needsAdmin ? (
          <form onSubmit={submit}>
            <p class="dempet">Skriv den sekssifrede koden fra autentiseringsappen. Har du ikke telefonen, kan du bruke en reservekode.</p>
            <label class="felt kode-felt">
              <span>Kode</span>
              <input autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={12} value={kode} onInput={(e) => setKode((e.target as HTMLInputElement).value)} required />
            </label>
            {error && <p class="feilmelding">{error}</p>}
            <button class="knapp hoved bred" disabled={busy || !kode.trim()}>{busy ? 'Et øyeblikk …' : 'Logg inn'}</button>
            <p class="glemt"><button type="button" class="lenkeknapp" onClick={() => { setTofaktor(false); setKode(''); setError(''); }}>Tilbake</button></p>
          </form>
        ) : (
        <form onSubmit={submit}>
          <label class="felt">
            <span>{needsAdmin ? 'Brukernavn' : 'Brukernavn eller e-post'}</span>
            <input autoFocus={!skjold || needsAdmin} autoComplete="username" value={username} onInput={(e) => setUsername((e.target as HTMLInputElement).value)} required />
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
          {/* Med Skjold er den lokale innloggingen andrevalget, så knappen er dempet. */}
          <button class={skjold && !needsAdmin ? 'knapp bred' : 'knapp hoved bred'} disabled={busy}>{busy ? 'Et øyeblikk …' : needsAdmin ? 'Lag kontoen' : 'Logg inn'}</button>
        </form>
        )}
        {skjold && lokal && (
          <p class="glemt"><button type="button" class="lenkeknapp" disabled={busy} onClick={() => void medPasskey()}>Passkey bare for denne serveren</button></p>
        )}
        {!needsAdmin && (glemt
          ? (glemtÅpen
            ? <GlemtSkjema start={username} onLukk={() => setGlemtÅpen(false)} />
            : <p class="glemt"><button type="button" class="lenkeknapp" onClick={() => setGlemtÅpen(true)}>Glemt passordet?</button></p>)
          : <p class="glemt dempet">Glemt passordet? Spør administratoren av serveren.</p>)}
      </div>
      <p class="mono fot">SKJOLD LAB · DRIVE</p>
    </main>
  );
}

/** «Glemt passordet?»: brukernavn eller e-post. Svaret er det samme om kontoen finnes eller ikke. */
function GlemtSkjema({ start, onLukk }: { start: string; onLukk: () => void }) {
  const [hvem, setHvem] = useState(start);
  const [busy, setBusy] = useState(false);
  const [sendt, setSendt] = useState(false);
  const [error, setError] = useState('');
  const send = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post('/api/auth/glemt', { bruker_eller_epost: hvem.trim() });
      setSendt(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Fikk ikke kontakt med serveren');
    } finally {
      setBusy(false);
    }
  };
  if (sendt) {
    return (
      <div class="glemt-boks">
        <b>Sjekk e-posten din</b>
        <p class="dempet">Vi har sendt en e-post hvis kontoen finnes. Lenken virker i 30 minutter. Finner du den ikke, se i søppelposten eller spør administratoren av serveren.</p>
        <button type="button" class="lenkeknapp" onClick={onLukk}>Tilbake til innlogging</button>
      </div>
    );
  }
  return (
    <form class="glemt-boks" onSubmit={send}>
      <b>Glemt passordet?</b>
      <p class="dempet">Skriv brukernavnet eller e-postadressen. Vi sender en lenke for å lage nytt passord.</p>
      <label class="felt">
        <span>Brukernavn eller e-post</span>
        <input autoFocus autoComplete="username" value={hvem} onInput={(e) => setHvem((e.target as HTMLInputElement).value)} required />
      </label>
      {error && <p class="feilmelding">{error}</p>}
      <div class="glemt-knapper">
        <button type="button" class="knapp" onClick={onLukk}>Avbryt</button>
        <button class="knapp hoved" disabled={busy || !hvem.trim()}>{busy ? 'Sender …' : 'Send lenke'}</button>
      </div>
    </form>
  );
}
