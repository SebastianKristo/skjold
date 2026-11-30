// «Er det deg?»: godkjenn innlogging på Skjold-kontoen fra Skjold Drive, og «Skriv inn kode» for å koble til en server.
// Serveren spør Skjold Cloud for oss (/api/skjold/*). Samme ordlyd som /konto i Skjold Cloud.
import { useEffect, useState } from 'preact/hooks';
import { api, ApiError } from '../api';
import { Icon } from '../components/icons';
import { toast } from '../components/ui';

export interface Ventende { rid: string; navn: string; sted: string; t: number; valg: number[] }
export interface GodkjennData { ventende: Ventende[]; trengerNyInnlogging?: boolean; tilgjengelig?: boolean }
interface KobleInfo { kode: string; navn: string; type: string; versjon: string; fra: string; adresser: string[]; innlogging: boolean; fjerntilgang: boolean }

const klokke = (t: number) => new Date(t * 1000).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' });
const feilmelding = (e: unknown) => (e instanceof ApiError ? e.message : 'Noe gikk galt');

/** Spør serveren jevnlig: hvert 4. sekund mens noe venter, ellers hvert 12. sekund (sjeldnere når fanen er skjult). */
export function useGodkjenn(): [GodkjennData | null, () => void] {
  const [d, setD] = useState<GodkjennData | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    let id = 0;
    let slutt = false;
    const poll = async () => {
      let neste = 12_000;
      try {
        const r = await api.get<GodkjennData>('/api/skjold/godkjenn');
        if (slutt) return;
        setD(r);
        if (r.ventende.length) neste = 4_000;
        if (r.trengerNyInnlogging) neste = 60_000;
      } catch {
        neste = 30_000;
      }
      if (!slutt) id = window.setTimeout(() => void poll(), document.hidden ? Math.max(neste, 30_000) : neste);
    };
    void poll();
    const synlig = () => {
      if (!document.hidden) {
        clearTimeout(id);
        void poll();
      }
    };
    document.addEventListener('visibilitychange', synlig);
    return () => {
      slutt = true;
      clearTimeout(id);
      document.removeEventListener('visibilitychange', synlig);
    };
  }, [n]);
  return [d, () => setN((x) => x + 1)];
}

/** Svar på én forespørsel: riktig tall godkjenner, feil tall eller «Nei» avviser. */
async function svar(f: Ventende, s: number | 'avvis') {
  try {
    const r = await api.post<{ status: string }>(`/api/skjold/godkjenn/${encodeURIComponent(f.rid)}`, { svar: s });
    toast(r.status === 'godkjent' ? 'Innloggingen er godkjent' : 'Innloggingen ble avvist');
  } catch (e) {
    toast(feilmelding(e), { error: true });
  }
}

function Foresporsel({ f, onSvar }: { f: Ventende; onSvar: () => void }) {
  const [opptatt, setOpptatt] = useState(false);
  const trykk = async (s: number | 'avvis') => {
    setOpptatt(true);
    await svar(f, s);
    setOpptatt(false);
    onSvar();
  };
  return (
    <div class="godkjenn-kort">
      <span class="godkjenn-merke"><Icon name="lock" size={22} /></span>
      <h2>Er det deg?</h2>
      <p>Noen prøver å logge inn på Skjold-kontoen din.</p>
      <small class="dempet mono">{f.navn}{f.sted ? ` · ${f.sted}` : ''} · {klokke(f.t)}</small>
      <p>Trykk tallet som vises på den andre skjermen.</p>
      <div class="godkjenn-tall">
        {f.valg.map((x) => <button key={x} class="mono" disabled={opptatt} onClick={() => void trykk(x)}>{x}</button>)}
      </div>
      <button class="knapp fare" disabled={opptatt} onClick={() => void trykk('avvis')}>Nei, det er ikke meg</button>
      <small class="dempet">Trykker du feil tall, avvises innloggingen.</small>
    </div>
  );
}

/** Vinduet som dukker opp over alt når en ny enhet ber om å få logge inn. */
export function GodkjennVarsel({ data, oppdater }: { data: GodkjennData | null; oppdater: () => void }) {
  const [skjult, setSkjult] = useState<string[]>([]);
  const f = data?.ventende.find((x) => !skjult.includes(x.rid));
  if (!f) return null;
  return (
    <div class="slor godkjenn-slor" role="alertdialog" aria-label="Er det deg?">
      <Foresporsel key={f.rid} f={f} onSvar={() => { setSkjult((s) => [...s, f.rid]); oppdater(); }} />
    </div>
  );
}

/** Kortet i Innstillinger: «Godkjenn innlogging» med det som venter, og «Skriv inn kode». */
export function GodkjennKort({ data, oppdater, skjold }: { data: GodkjennData | null; oppdater: () => void; skjold: boolean }) {
  const ny = data?.trengerNyInnlogging;
  const logg = () => { location.href = `/api/auth/skjold/login?return_to=${encodeURIComponent('/innstillinger')}`; };
  return (
    <section class="kort">
      <header><Icon name="lock" /><h2>Godkjenn innlogging</h2></header>
      {data === null ? <p class="dempet">Henter …</p>
        : ny ? (
          <>
            <p class="dempet">{data.tilgjengelig === false
              ? 'Logg inn med Skjold er ikke satt opp på denne serveren.'
              : 'Logg inn med Skjold på nytt for å godkjenne fra denne enheten.'}</p>
            {data.tilgjengelig !== false && (skjold
              ? <button class="knapp skjold" onClick={logg}><span class="skjold-prikk" /> Logg inn med Skjold på nytt</button>
              : <p class="dempet">Koble brukeren til Skjold-kontoen først (under Profil).</p>)}
          </>
        ) : data.ventende.length ? (
          data.ventende.map((f) => <Foresporsel key={f.rid} f={f} onSvar={oppdater} />)
        ) : (
          <p class="dempet">Ingen venter nå. Når du logger inn på Skjold-kontoen på en ny enhet, kan du godkjenne det her.</p>
        )}
      {!ny && data !== null && <SkrivKode />}
    </section>
  );
}

/** «Skriv inn kode»: koden en server viser (f.eks. Skjold Media under Innstillinger), som /koble i Skjold Cloud. */
function SkrivKode() {
  const [kode, setKode] = useState('');
  const [info, setInfo] = useState<KobleInfo | null>(null);
  const [fjern, setFjern] = useState(true);
  const [opptatt, setOpptatt] = useState(false);
  const rens = (s: string) => {
    const x = s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    return x.length > 4 ? `${x.slice(0, 4)}-${x.slice(4)}` : x;
  };
  const sjekk = async () => {
    setOpptatt(true);
    try { setInfo(await api.get<KobleInfo>(`/api/skjold/koble?kode=${encodeURIComponent(kode)}`)); } catch (e) { toast(feilmelding(e), { error: true }); }
    setOpptatt(false);
  };
  const svar = async (ja: boolean) => {
    if (!info) return;
    setOpptatt(true);
    try {
      const r = await api.post<{ status: string; navn: string; adresse?: string }>('/api/skjold/koble', { kode: info.kode, svar: ja ? 'ja' : 'nei', ...(info.fjerntilgang && !fjern ? { fjern: false } : {}) });
      toast(r.status === 'koblet' ? `«${r.navn}» er koblet til${r.adresse ? ` (${r.adresse})` : ''}` : `«${r.navn}» ble ikke koblet til`);
      setInfo(null);
      setKode('');
    } catch (e) {
      toast(feilmelding(e), { error: true });
    }
    setOpptatt(false);
  };
  return (
    <div class="godkjenn-kode">
      <h3>Skriv inn kode</h3>
      {!info ? (
        <>
          <p class="dempet">Koble en server til Skjold-kontoen med koden den viser.</p>
          <div class="knapperad">
            <input class="mono" value={kode} placeholder="XXXX-XXXX" maxLength={9} autocomplete="off" aria-label="Kode"
              onInput={(e) => setKode(rens((e.target as HTMLInputElement).value))} onKeyDown={(e) => e.key === 'Enter' && kode.length === 9 && void sjekk()} />
            <button class="knapp hoved" disabled={kode.length !== 9 || opptatt} onClick={() => void sjekk()}>Fortsett</button>
          </div>
        </>
      ) : (
        <>
          <p><b>Koble «{info.navn}» til kontoen din?</b><br />
            <span class="dempet">{info.type}{info.versjon ? ` ${info.versjon}` : ''}{info.fra ? ` · ba om koden fra ${info.fra}` : ''}</span></p>
          {info.adresser.length > 0 && <ul class="dempet mono">{info.adresser.map((a) => <li key={a}>{a}</li>)}</ul>}
          <p class="dempet">Serveren får en egen nøkkel{info.innlogging ? ', du kan logge inn på den med Skjold-kontoen,' : ''} og vises i Skjold Cloud. Koble bare til servere du kjenner.</p>
          {info.fjerntilgang && <label class="godkjenn-valg"><input type="checkbox" checked={fjern} onChange={(e) => setFjern((e.target as HTMLInputElement).checked)} /> Slå på fjerntilgang</label>}
          <div class="knapperad">
            <button class="knapp" disabled={opptatt} onClick={() => void svar(false)}>Avvis</button>
            <button class="knapp hoved" disabled={opptatt} onClick={() => void svar(true)}>Koble til</button>
          </div>
        </>
      )}
    </div>
  );
}
