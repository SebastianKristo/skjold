import { useEffect, useState } from 'preact/hooks';
import { api, ApiError } from '../api';
import { Wordmark } from '../components/ui';
import { navigate } from '../router';

/** /tilbakestill?t=…: lenken fra e-posten «Tilbakestill passordet». Nytt passord to ganger, så tilbake til innloggingen. */
export function Tilbakestill({ token }: { token: string }) {
  const [info, setInfo] = useState<{ brukernavn: string; har_passord: boolean } | null>(null);
  const [lenkeFeil, setLenkeFeil] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ferdig, setFerdig] = useState(false);

  useEffect(() => {
    // Nøkkelen skal ikke ligge igjen i adressefeltet eller historikken.
    history.replaceState(null, '', '/tilbakestill');
    api.post<{ brukernavn: string; har_passord: boolean }>('/api/auth/tilbakestill/sjekk', { t: token })
      .then(setInfo)
      .catch((e) => setLenkeFeil(e instanceof ApiError ? e.message : 'Fikk ikke kontakt med serveren'));
  }, [token]);

  const lagre = async (e: Event) => {
    e.preventDefault();
    setError('');
    if (pw.length < 8) return setError('Passordet må være minst 8 tegn');
    if (pw !== pw2) return setError('Passordene er ikke like');
    setBusy(true);
    try {
      await api.post('/api/auth/tilbakestill', { t: token, passord: pw });
      setFerdig(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Fikk ikke kontakt med serveren');
    } finally {
      setBusy(false);
    }
  };
  const tilInnlogging = () => navigate('/', true);

  let innhold;
  if (ferdig) {
    innhold = (
      <>
        <h1>Passordet er endret</h1>
        <p class="dempet">Alle enhetene dine er logget ut. Logg inn med det nye passordet.</p>
        <button class="knapp hoved bred" onClick={tilInnlogging}>Gå til innlogging</button>
      </>
    );
  } else if (lenkeFeil) {
    innhold = (
      <>
        <h1>Lenken virker ikke</h1>
        <p class="feilmelding">{lenkeFeil}</p>
        <button class="knapp hoved bred" onClick={tilInnlogging}>Gå til innlogging</button>
      </>
    );
  } else if (!info) {
    innhold = <div class="laster-side"><span class="spinner" /></div>;
  } else {
    innhold = (
      <>
        <h1>{info.har_passord ? 'Lag nytt passord' : 'Lag et passord'}</h1>
        <p class="dempet">For <span class="mono">{info.brukernavn}</span>. Minst 8 tegn.</p>
        <form onSubmit={lagre}>
          <input type="text" autoComplete="username" value={info.brukernavn} hidden readOnly />
          <label class="felt">
            <span>Nytt passord</span>
            <input type="password" autoFocus autoComplete="new-password" minLength={8} value={pw} onInput={(e) => setPw((e.target as HTMLInputElement).value)} required />
          </label>
          <label class="felt">
            <span>Gjenta passordet</span>
            <input type="password" autoComplete="new-password" minLength={8} value={pw2} onInput={(e) => setPw2((e.target as HTMLInputElement).value)} required />
          </label>
          {error && <p class="feilmelding">{error}</p>}
          <button class="knapp hoved bred" disabled={busy}>{busy ? 'Et øyeblikk …' : 'Lagre passordet'}</button>
        </form>
      </>
    );
  }
  return (
    <main class="innlogging">
      <div class="innlogging-kort">
        <Wordmark />
        {innhold}
      </div>
      <p class="mono fot">SKJOLD LAB · DRIVE</p>
    </main>
  );
}
