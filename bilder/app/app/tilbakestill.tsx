import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { InnloggingSkjerm, SFeil, SFelt, SKnapp, SLaster } from '../src/components/StudioInnlogging';
import type { Nøkkelinfo } from '../src/glemt';
import { innlogging } from '../src/innloggingslag';
import { feilTekst } from '../src/innloggingTekster';

/**
 * /tilbakestill?t=…: lenken fra e-posten «Tilbakestill passordet». Nytt passord to ganger, så til innloggingen.
 * Samme skjerm som innloggingen (Studio).
 * På web er serveren den siden er åpnet fra. I appen (skjoldbilder://tilbakestill?t=…) er det serveren appen bruker.
 */
export default function Tilbakestill() {
  const params = useLocalSearchParams<{ t?: string }>();
  const [t] = useState(() => String(params.t ?? ''));
  const url = innlogging.kjentAdresse();
  const [info, setInfo] = useState<Nøkkelinfo | null>(null);
  const [lenkeFeil, setLenkeFeil] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ferdig, setFerdig] = useState(false);

  useEffect(() => {
    // Nøkkelen skal ikke ligge igjen i adressefeltet eller historikken.
    if (innlogging.web && typeof history !== 'undefined') history.replaceState(null, '', '/tilbakestill');
    if (!t) { setLenkeFeil('Lenken er ugyldig. Be om en ny.'); return; }
    if (!url) { setLenkeFeil('Ingen server er valgt i appen. Åpne lenken i nettleseren i stedet.'); return; }
    innlogging.sjekkLenke(t).then(setInfo).catch((e) => setLenkeFeil(feilTekst(e)));
  }, [t, url]);

  const lagre = async () => {
    setError('');
    if (pw.length < 8) { setError('Passordet må ha minst 8 tegn.'); return; }
    if (pw !== pw2) { setError('Passordene er ikke like.'); return; }
    setBusy(true);
    try { await innlogging.nyttPassord(t, pw); setFerdig(true); } catch (e) { setError(feilTekst(e)); } finally { setBusy(false); }
  };
  const tilInnlogging = async () => {
    // Alle øktene er logget ut på serveren; glem den lokale også.
    if (innlogging.erInnlogget()) await innlogging.loggUt().catch(() => undefined);
    router.replace('/login');
  };

  if (ferdig) {
    return (
      <InnloggingSkjerm medalje="check" tittel="Passordet er endret" tekst="Alle enhetene dine er logget ut. Logg inn med det nye passordet.">
        <SKnapp tittel="Gå til innlogging" onPress={() => void tilInnlogging()} />
      </InnloggingSkjerm>
    );
  }
  if (lenkeFeil) {
    return (
      <InnloggingSkjerm medalje="info" tittel="Lenken virker ikke">
        <SFeil melding={lenkeFeil} />
        <SKnapp tittel="Gå til innlogging" onPress={() => void tilInnlogging()} />
      </InnloggingSkjerm>
    );
  }
  if (!info) return <InnloggingSkjerm tittel="Et øyeblikk"><SLaster tekst="Sjekker lenken …" /></InnloggingSkjerm>;
  return (
    <InnloggingSkjerm medalje="lock" trinn={{ gruppe: 'Gjenoppretting', nr: 2, av: 2 }} tittel={info.harPassord ? 'Lag nytt passord' : 'Lag et passord'} tekst={`For ${info.epost}. Minst 8 tegn.`}>
      <SFelt etikett="Nytt passord" passord value={pw} onChangeText={setPw} placeholder="Minst 8 tegn" autoComplete="new-password" textContentType="newPassword" returnKeyType="next" autoFocus />
      <SFelt etikett="Gjenta passordet" passord value={pw2} onChangeText={setPw2} placeholder="Samme en gang til" autoComplete="new-password" textContentType="newPassword" returnKeyType="go" onSubmitEditing={() => void lagre()} />
      <SFeil melding={error} />
      <SKnapp tittel="Lagre passordet" onPress={() => void lagre()} opptatt={busy} deaktivert={!pw || !pw2} />
    </InnloggingSkjerm>
  );
}
