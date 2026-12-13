// Google Kalender på Skjold-kontoen: koble Google Kalender én gang, og velg hvilke Skjold-tjenester (Skjoldlab, Skjold Kalender,
// Skjold Notat …) som får bruke den. Tjenestene ber om korte tilgangstokens fra Skjold Cloud; Google-innloggingen blir her.
// API: /api/hjem/konto/google (skjold/sky, «Google Kalender på Skjold-kontoen»).
import { useEffect, useState } from 'preact/hooks';
import { kall, S, visMelding, tid } from './felles';
import { Kort, Logo, Pille, Prikkmeny, Rad, Sidehode } from './ui';

interface Tjeneste { id: string; navn: string; kind: string; gitt: number; sist: number | null; finnes: boolean; auto?: boolean }
interface Forslag { id: string; navn: string; kind: string; grunn: 'eier' | 'innlogget' }
interface Data { klar: boolean; koblet: { email: string; scopes: string[]; laget: number; sist: number | null } | null; tjenester: Tjeneste[]; forslag: Forslag[] }

const KAL = 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4';
const SRV = 'M4 5h16v5H4zM4 14h16v5H4zM7 7.5h.01M7 16.5h.01';
const FEIL: Record<string, string> = {
  access_denied: 'Du ga ikke tilgang i Google. Ingenting er endret.',
  no_refresh_token: 'Google ga ikke varig tilgang. Fjern Skjold under myaccount.google.com › Sikkerhet og prøv igjen.',
  unavailable: 'Google Kalender er ikke satt opp i Skjold Cloud ennå.',
  token_exchange: 'Google godtok ikke innloggingen. Prøv igjen.',
};

export function GoogleKalender() {
  const [d, setD] = useState<Data | null>(null), [opptatt, setOpptatt] = useState('');
  const last = async () => { try { setD(await kall<Data>('GET', '/api/hjem/konto/google')); } catch (e) { visMelding((e as Error).message); } };
  useEffect(() => {
    // Tilbake fra Google: vis resultatet og ta det bort fra adressen
    const q = new URLSearchParams(location.search);
    const ok = q.get('google'), feil = q.get('google_error');
    if (ok === 'ok') visMelding('Google Kalender er koblet til Skjold-kontoen');
    else if (feil) visMelding(FEIL[feil] ?? 'Google-innloggingen feilet (' + feil + ')');
    if (ok || feil) { q.delete('google'); q.delete('google_error'); history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '')); }
    void last();
  }, []);
  const koble = async () => {
    setOpptatt('koble');
    try { location.href = (await kall<{ url: string }>('POST', '/api/hjem/konto/google/start', {})).url; } catch (e) { visMelding((e as Error).message); setOpptatt(''); }
  };
  const kobleFra = async () => {
    if (!confirm('Koble Google Kalender fra Skjold-kontoen? Alle tjenestene som bruker den, mister tilgangen.')) return;
    try { await kall('DELETE', '/api/hjem/konto/google'); visMelding('Google Kalender er koblet fra'); await last(); } catch (e) { visMelding((e as Error).message); }
  };
  const gi = async (f: Forslag) => {
    setOpptatt(f.id);
    try { await kall('POST', '/api/hjem/konto/google/tjenester', { server: f.id }); visMelding('«' + f.navn + '» kan bruke Google Kalender'); await last(); } catch (e) { visMelding((e as Error).message); }
    setOpptatt('');
  };
  const fjern = async (t: Tjeneste) => {
    try { await kall('DELETE', '/api/hjem/konto/google/tjenester/' + t.id); visMelding('Tilgangen er fjernet'); await last(); } catch (e) { visMelding((e as Error).message); }
  };
  if (!d) return <span style={S.liten}>Henter …</span>;
  return (
    <div class="inn k-side">
      <Sidehode tittel="Google Kalender" under="Koble Google Kalender til Skjold-kontoen én gang. Tjenestene du velger, bruker den uten å koble Google på nytt. De får korte tilgangstokens, aldri selve Google-innloggingen." />
      <div class="k-to">
        <div class="k-kol">
          <Kort tittel="Google-kontoen">
            {d.koblet
              ? <Rad ikon={<Logo d={KAL} tone="gronn" />} tittel={d.koblet.email || 'Google-konto'} status={<Pille tone="gronn">KOBLET</Pille>} linje={'Koblet ' + tid(d.koblet.laget) + (d.koblet.sist ? ' · sist brukt ' + tid(d.koblet.sist) : '')}>
                <Prikkmeny valg={[{ tekst: 'Bytt Google-konto', gjor: () => void koble() }, { tekst: 'Koble fra', fare: true, gjor: () => void kobleFra() }]} />
              </Rad>
              : !d.klar ? <Rad ikon={<Logo d={KAL} tone="demp" />} tittel="Ikke klar ennå" linje="Google Kalender er ikke satt opp i Skjold Cloud. Eieren av Skjold Cloud legger inn Google-klienten i Administrasjon." />
              : <Rad ikon={<Logo d={KAL} tone="gull" />} tittel="Ikke koblet til" linje="Du logger inn hos Google. Skjold ber om å lese og endre hendelser i kalenderen din.">
                <button class="k-knapp gull" disabled={opptatt === 'koble'} onClick={() => void koble()}>{opptatt === 'koble' ? 'Åpner Google …' : 'Koble til Google Kalender'}</button>
              </Rad>}
          </Kort>
        </div>
        <div class="k-kol">
          <Kort tittel="Tjenester med tilgang" antall={d.tjenester.length} hjelp="Tjenester du eier eller har logget inn på med Skjold, får tilgang av seg selv. Andre får tilgang når du trykker «Bruk Google Kalender fra Skjold-kontoen» i tjenesten, eller «Gi tilgang» her. Fjerner du tilgangen, får tjenesten den ikke av seg selv igjen.">
            {d.tjenester.length ? d.tjenester.map((t) => (
              <Rad key={t.id} ikon={<Logo d={SRV} tone={t.finnes ? 'gull' : 'demp'} />} tittel={t.navn} dempet={!t.finnes}
                linje={(t.finnes ? '' : 'Ikke koblet til Skjold Cloud lenger · ') + (t.auto ? 'tilgang gitt av seg selv ' : 'tilgang gitt ') + tid(t.gitt) + (t.sist ? ' · sist brukt ' + tid(t.sist) : ' · ikke brukt ennå')}>
                <Prikkmeny valg={[{ tekst: 'Fjern tilgang', fare: true, gjor: () => void fjern(t) }]} />
              </Rad>))
              : <span class="k-tom">Ingen ennå.</span>}
            {d.forslag.length > 0 && <>
              <span class="k-fot">Tjenester du eier eller har logget inn på med Skjold:</span>
              {d.forslag.map((f) => (
                <Rad key={f.id} ikon={<Logo d={SRV} tone="demp" />} tittel={f.navn} status={<Pille>{f.grunn === 'eier' ? 'DIN' : 'LOGGET INN'}</Pille>}>
                  <button class="k-knapp" disabled={!d.koblet || opptatt === f.id} title={d.koblet ? undefined : 'Koble til Google Kalender først'} onClick={() => void gi(f)}>Gi tilgang</button>
                </Rad>))}
            </>}
          </Kort>
        </div>
      </div>
    </div>);
}
