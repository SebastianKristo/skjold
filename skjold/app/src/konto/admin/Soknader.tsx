import { useEffect, useState } from 'preact/hooks';
import { kall } from '../felles';

const sti = '/api/valhalla/soknader';
type Soknad = { id: string; epost: string; t: number };
type Oversikt = { liste: Soknad[]; eier: boolean; tjenester: { id: string; navn: string }[] };

export function Soknader() {
  const [data, sett] = useState<Oversikt>();
  const [feil, meld] = useState('');
  const [lenke, vis] = useState('');
  const [opptatt, jobb] = useState(false);
  const hent = () => kall<Oversikt>('GET', sti).then(sett).catch(e => meld(e.message));
  useEffect(() => { void hent(); }, []);
  async function svar(x: Soknad, skjema: HTMLFormElement, valg: string) {
    const servere = new FormData(skjema).getAll('server');
    if (opptatt || !confirm((valg === 'avvis' ? 'Avvis søknaden fra ' : valg === 'admin' ?
      'Gi administratorrettigheter for hele Skjold Cloud til ' : 'Godkjenn som vanlig bruker for ')+x.epost+'?')) return;
    jobb(true); meld(''); vis('');
    try {
      const r = await kall<{lenke?:string}>('POST', sti, { id:x.id, valg, servere });
      if (r.lenke) vis(r.lenke);
      else meld(valg === 'avvis' ? 'Søknaden er avvist.' : 'Invitasjonen er sendt.');
      await hent();
    } catch(e) { meld((e as Error).message); }
    finally { jobb(false); }
  }
  return <section class="vh-soknader"><h2>Kontosøknader</h2>
    <p role="status">{feil || (data?.liste.length === 0 && 'Ingen ventende søknader.')}</p>
    {lenke && <p>Kunne ikke sende e-post. Del engangslenken privat etter å ha kontrollert mottakeren.
      <input aria-label="Engangslenke" readOnly value={lenke} onFocus={e=>e.currentTarget.select()}/>
      <button onClick={()=>vis('')}>Skjul lenke</button></p>}
    {data?.liste.map(x => <form key={x.id} onSubmit={e=>e.preventDefault()}>
      <strong>{x.epost}</strong> · {new Date(x.t*1000).toLocaleDateString('nb-NO')}
      <p>Adressen er oppgitt av søkeren. Kontroller hvem du gir tilgang.</p>
      {data.tjenester.length > 0 && <fieldset><legend>Gi medlemskap på dine servere</legend>
        {data.tjenester.map(s => <label key={s.id}><input type="checkbox" name="server" value={s.id}/> {s.navn}</label>)}
      </fieldset>}
      <label>Rolle i Cloud <select name="rolle"><option value="bruker">Vanlig bruker</option>
        {data.eier && <option value="admin">Administrator for hele installasjonen</option>}</select></label>
      <button type="button" disabled={opptatt} onClick={e=>{const f=e.currentTarget.form!;void svar(x,f,String(new FormData(f).get('rolle')));}}>Godkjenn og inviter</button>
      <button type="button" disabled={opptatt} onClick={e=>void svar(x,e.currentTarget.form!,'avvis')}>Avvis</button>
    </form>)}</section>;
}
