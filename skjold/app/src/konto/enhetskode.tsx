import { useEffect, useState } from 'preact/hooks';
import { kall, S } from './felles';

/** Koden vises bare på kontosiden. Innloggingen blir på kontosiden. */
export function Enhetskode({ steder, epost }: { steder: { id: string; navn: string }[]; epost: string }) {
  const [sted, velg] = useState(steder.length === 1 ? steder[0]!.id : steder.length ? '' : 'uten-hjem');
  const [kode, settKode] = useState(''), [feil, settFeil] = useState(''), [venter, settVenter] = useState(false);
  useEffect(() => {
    if (!kode) return;
    const t = setTimeout(() => { settKode(''); settFeil('Koden er utløpt. Lag en ny kode.'); }, 600000);
    return () => clearTimeout(t);
  }, [kode]);
  async function lagKode() {
    if (!sted || venter) return;
    settVenter(true); settFeil(''); settKode('');
    try {
      const svar = await kall<{ kode: string }>('POST', '/api/hjem/kobl-ny', { sted });
      settKode(svar.kode);
    } catch (e) { settFeil((e as Error).message); }
    finally { settVenter(false); }
  }
  return <main style="width:100%;max-width:480px;margin:auto;padding:32px 16px;box-sizing:border-box">
    <section style={S.kort}>
      <span style={S.liten + ';overflow-wrap:anywhere'}>{epost}</span>
      <h1 style="font-size:23px;margin:0">Legg til enhet</h1>
      <label for="enhet-hjem">Velg hjem</label>
      <select id="enhet-hjem" style={S.felt + ';color:var(--tekst)'} value={sted} disabled={venter}
        onChange={e => { velg(e.currentTarget.value); settKode(''); settFeil(''); }}>
        <option value="" disabled>Velg et hjem</option>
        {steder.map(s => <option key={s.id} value={s.id}>{s.navn}</option>)}
        <option value="uten-hjem">Uten hjem</option>
      </select>
      {kode && <div role="status">
        <div class="mono" style="color:var(--gull);font-size:32px;letter-spacing:.12em;user-select:all">{kode}</div>
        <p style={S.liten}>Skriv koden på enheten du setter opp. Hvis du ikke ser kodefeltet, lukk innloggingsdialogen og gå til Innstillinger → Skjold-hjem. Koden gjelder i 10 minutter og kan brukes én gang.</p>
      </div>}
      {feil && <span role="alert">{feil}</span>}
      <button class="k-knapp gull" disabled={!sted || venter} onClick={lagKode}>
        {venter ? 'Lager kode …' : kode ? 'Lag ny kode' : 'Lag koblingskode'}
      </button>
      <a class="k-knapp" href="/konto">Til kontoen</a>
    </section>
  </main>;
}
