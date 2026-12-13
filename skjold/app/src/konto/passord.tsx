// Brukernavn og passord på Skjold-kontoen: et alternativ til passkey når man logger inn (/inn).
// Med totrinnsbekreftelse må en ny enhet fortsatt bekrefte med passkey, kode eller godkjenning. API: /api/hjem/konto/passord.
import { useEffect, useState } from 'preact/hooks';
import { kall, S, visMelding, tid } from './felles';
import { IK, Logo, Prikkmeny, Rad, Status } from './ui';

interface Info { brukernavn: string | null; harPassord: boolean; endret: number | null }

export function PassordKort({ epost }: { epost: string }) {
  const [i, setI] = useState<Info | null>(null), [apen, setApen] = useState(false);
  const [navn, setNavn] = useState(''), [gammelt, setGammelt] = useState(''), [nytt, setNytt] = useState(''), [igjen, setIgjen] = useState('');
  const [feil, setFeil] = useState(''), [jobber, setJobber] = useState(false);
  const last = async () => { try { const x = await kall<Info>('GET', '/api/hjem/konto/passord'); setI(x); setNavn(x.brukernavn || (epost.split('@')[0] ?? '').toLowerCase().replace(/[^a-z0-9._-]/g, '')); } catch (e) { setFeil((e as Error).message); } };
  useEffect(() => { void last(); }, []);
  const lagre = async () => {
    setFeil('');
    if (nytt !== igjen) return setFeil('Passordene er ikke like.');
    setJobber(true);
    try {
      await kall('POST', '/api/hjem/konto/passord', { brukernavn: navn.trim().toLowerCase(), ...(nytt ? { passord: nytt } : {}), ...(i?.harPassord ? { gammelt } : {}) });
      visMelding(nytt ? 'Passordet er lagret' : 'Brukernavnet er lagret'); setApen(false); setGammelt(''); setNytt(''); setIgjen(''); await last();
    } catch (e) { setFeil((e as Error).message); } finally { setJobber(false); }
  };
  const fjern = async () => {
    if (!confirm('Fjerne passordet? Da logger du inn med passkey eller e-postkode.')) return;
    try { await kall('DELETE', '/api/hjem/konto/passord'); visMelding('Passordet er fjernet'); await last(); } catch (e) { visMelding((e as Error).message); }
  };
  if (!i) return null;
  const skjema = apen && (
    <form onSubmit={(e) => { e.preventDefault(); void lagre(); }} style="display:flex;flex-direction:column;gap:8px;max-width:420px">
      <label style="display:flex;flex-direction:column;gap:4px"><span style={S.liten}>Brukernavn (små bokstaver, tall, . - _)</span><input value={navn} onInput={(e) => setNavn(e.currentTarget.value)} autocomplete="username" class="k-felt" /></label>
      {i.harPassord && <input type="password" value={gammelt} onInput={(e) => setGammelt(e.currentTarget.value)} placeholder="Nåværende passord" autocomplete="current-password" class="k-felt" />}
      <input type="password" value={nytt} onInput={(e) => setNytt(e.currentTarget.value)} placeholder={i.harPassord ? 'Nytt passord (tomt = behold)' : 'Passord (minst 10 tegn)'} autocomplete="new-password" class="k-felt" />
      <input type="password" value={igjen} onInput={(e) => setIgjen(e.currentTarget.value)} placeholder="Gjenta passordet" autocomplete="new-password" class="k-felt" />
      {feil && <span style="color:var(--rod2);font-size:13.5px">ⓘ {feil}</span>}
      <span style="display:flex;gap:8px"><button type="submit" disabled={jobber || !navn.trim() || (!i.harPassord && nytt.length < 10)} class={'k-knapp gull' + (jobber ? ' jobber' : '')}>Lagre</button><button type="button" onClick={() => { setApen(false); setFeil(''); }} class="k-knapp">Avbryt</button></span>
    </form>);
  return (
    <Rad ikon={<Logo d={IK.passord} tone={i.harPassord ? 'gull' : 'demp'} />} tittel="Brukernavn og passord" status={<Status pa={i.harPassord} />}
      hjelp="Logg inn med brukernavn (eller e-post) og passord når du ikke har passkeyen for hånden. Med totrinnsbekreftelse må nye enheter fortsatt bekrefte."
      linje={i.harPassord ? `Logg inn som «${i.brukernavn || epost}»${i.endret ? ' · endret ' + tid(i.endret) : ''}` : 'Et alternativ når passkeyen ikke er for hånden'} under={skjema}>
      {!apen && <button onClick={() => setApen(true)} class="k-knapp">{i.harPassord ? 'Endre' : 'Lag'}</button>}
      {i.harPassord && <Prikkmeny valg={[{ tekst: 'Bytt passord eller brukernavn', gjor: () => setApen(true) }, { tekst: 'Fjern passordet', fare: true, gjor: () => void fjern() }]} />}
    </Rad>);
}
