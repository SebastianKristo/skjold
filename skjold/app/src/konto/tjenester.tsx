// «Mine tjenester»: alle Skjold-tjenestene du eier eller er med på, med én-klikks åpning (én innlogging for alt).
// API: GET /api/hjem/konto/mine-tjenester (skjold/sky, README «Én innlogging for alt»). «Logg ut av Skjold» går til
// /oauth/logout, som også logger deg ut av tjenestene som støtter det.
import { useEffect, useState } from 'preact/hooks';
import { kall, S, tid, visMelding } from './felles';
import { IK, Kort, Logo as Flis, Pille, Rad, Sidehode, Status, Statuser, Statuskort, Sok } from './ui';

export interface MinTjeneste {
  id: string; navn: string; kind: string; produkt: string; url: string; apne: string; lokal: string; rolle: 'owner' | 'admin' | 'member';
  eier: boolean; sso: boolean; stille: boolean; utlogging: boolean; pa_nett: boolean; sist: number | null;
}
const ROLLE: Record<string, string> = { owner: 'EIER', admin: 'ADMIN', member: 'MEDLEM' };

export function MineTjenester() {
  const [l, setL] = useState<MinTjeneste[] | null>(null), [utlogging, setUtlogging] = useState('/oauth/logout'), [q, setQ] = useState('');
  useEffect(() => {
    kall<{ tjenester: MinTjeneste[]; utlogging: string }>('GET', '/api/hjem/konto/mine-tjenester')
      .then((r) => { setL(r.tjenester); setUtlogging(r.utlogging); })
      .catch((e) => { visMelding((e as Error).message); setL([]); });
  }, []);
  if (!l) return <div class="inn k-side"><Sidehode tittel="Mine tjenester" /><span style={S.liten}>Henter …</span></div>;
  const vis = l.filter((t) => !q.trim() || (t.navn + ' ' + t.produkt).toLowerCase().includes(q.trim().toLowerCase()));
  const sso = l.filter((t) => t.sso).length;
  return (
    <div class="inn k-side">
      <Sidehode tittel="Mine tjenester" under="Én innlogging for alt. Er du logget inn her, slipper du passord i tjenestene.">
        <a href={utlogging} class="k-knapp">Logg ut av Skjold</a>
      </Sidehode>
      <Statuser>
        <Statuskort etikett="Tjenester" verdi={l.length} under={l.filter((t) => t.eier).length + ' eier du'} />
        <Statuskort etikett="Én innlogging" tone={sso ? 'gronn' : undefined} verdi={sso} under="med «Logg inn med Skjold»" />
        <Statuskort etikett="På nett" tone={l.some((t) => !t.pa_nett) ? 'gull' : 'gronn'} verdi={l.filter((t) => t.pa_nett).length} under={'av ' + l.length} />
      </Statuser>
      <Kort tittel="Tjenestene" antall={l.length} handl={l.length > 6 ? <Sok verdi={q} endre={setQ} plass="Søk i tjenestene" /> : undefined}
        hjelp="Åpne logger deg rett inn når tjenesten støtter det. Ellers åpnes tjenesten, og «Logg inn med Skjold» går rett gjennom.">
        {vis.length ? vis.map((t) => (
          <Rad key={t.id} ikon={<Flis d={IK.server} tone={t.pa_nett ? 'gull' : 'demp'} />} tittel={t.navn}
            status={<>{t.navn !== t.produkt && <Pille>{t.produkt.toUpperCase()}</Pille>}<Pille tone={t.eier ? 'gull' : 'demp'}>{ROLLE[t.rolle] || 'MEDLEM'}</Pille>
              <Status pa={t.pa_nett} tekst={t.pa_nett ? 'PÅ NETT' : 'AV'} /></>}
            linje={[t.sso ? (t.stille ? 'Logger deg inn med ett klikk' : 'Logg inn med Skjold') : 'Egen innlogging', t.utlogging ? 'felles utlogging' : '', t.sist ? 'sett ' + tid(t.sist) : ''].filter(Boolean).join(' · ')}>
            {t.apne ? <a href={t.apne} class="k-knapp liten gull" target="_blank" rel="noopener">Åpne</a> : <span style={S.liten}>Ingen adresse</span>}
          </Rad>))
          : <span class="k-tom">{l.length ? 'Ingen treff.' : 'Ingen tjenester ennå. Koble en server i Skjold Cloud, eller be eieren dele en med deg.'}</span>}
        <span class="k-fot">«Logg ut av Skjold» logger deg ut her og i tjenestene som støtter felles utlogging. Andre tjenester logger du ut av i tjenesten.</span>
      </Kort>
    </div>);
}
