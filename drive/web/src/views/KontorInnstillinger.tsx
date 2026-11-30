import { useEffect, useState } from 'preact/hooks';
import { api, ApiError } from '../api';
import { Icon } from '../components/icons';
import { toast } from '../components/ui';
import { hentKontor } from '../kontor';

interface KontorAdmin {
  url: string | null;
  intern_url: string | null;
  wopi_url: string | null;
  kilde: 'miljø' | 'innstilling' | 'skjold-cloud' | 'standard' | null;
  miljo: boolean;
  ok: boolean;
  melding: string | null;
  /** Det Drive fant selv (Skjold Cloud, standardadressen og den interne adressen som svarte). */
  auto?: { url: string | null; intern_url: string | null; wopi_url: string | null };
}

const KILDE = { 'miljø': 'miljøvariabelen KONTOR_URL', innstilling: 'innstillingen her', 'skjold-cloud': 'Skjold Cloud', standard: 'Skjold-adressen til Drive (standard)' };

/** Administrasjon → Skjold Kontor: adressen til redigeringsmotoren. Uten adresse er Kontor skjult i Drive. */
export function KontorKort() {
  const [s, setS] = useState<KontorAdmin | null>(null);
  const [url, setUrl] = useState('');
  const [intern, setIntern] = useState('');
  const [wopi, setWopi] = useState('');
  const [flere, setFlere] = useState(false);
  const [lagrer, setLagrer] = useState(false);
  const vis = (r: KontorAdmin) => {
    setS(r);
    setUrl(r.kilde === 'skjold-cloud' || r.kilde === 'standard' ? '' : r.url ?? '');
    setIntern(r.intern_url ?? '');
    setWopi(r.wopi_url ?? '');
  };
  useEffect(() => void api.get<KontorAdmin>('/api/admin/kontor').then(vis).catch(() => undefined), []);
  if (!s) return null;
  const lagre = async (tom = false) => {
    setLagrer(true);
    try {
      const r = await api.put<KontorAdmin>('/api/admin/kontor', tom ? {} : { url, intern_url: intern, wopi_url: wopi });
      vis(r);
      void hentKontor(true);
      toast(r.ok ? 'Skjold Kontor er klar' : r.url ? 'Lagret, men Skjold Kontor svarer ikke ennå' : 'Skjold Kontor er slått av');
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Noe gikk galt', { error: true });
    } finally {
      setLagrer(false);
    }
  };
  const satt = Boolean(s.url) && s.kilde !== 'standard';
  const prikk = s.ok ? 'gronn' : satt ? 'rod' : 'gra';
  return (
    <section class="kort">
      <header>
        <Icon name="text" />
        <h2>Skjold Kontor</h2>
        <span class={`status-prikk ${prikk}`}>{s.ok ? 'Klar' : satt ? 'Svarer ikke' : 'Ikke satt opp'}</span>
      </header>
      <p class="dempet">
        Dokument, Regneark og Presentasjon i nettleseren, med samredigering. Skjold Kontor er en egen container
        (redigeringsmotoren bygger på Collabora Online og LibreOffice). Når adressen er satt, kan alle i Drive åpne
        .docx, .xlsx, .pptx, .odt, .ods, .odp, .doc, .xls, .ppt, .rtf og .csv, og lage nye filer med «Ny».
      </p>
      {s.kilde && <p class="dempet liten">Adressen kommer fra {KILDE[s.kilde]}{s.kilde === 'skjold-cloud' || s.kilde === 'standard' ? `: ${s.url}` : ''}.</p>}
      {(s.auto?.intern_url || s.auto?.wopi_url) && (
        <p class="dempet liten">
          Funnet automatisk{s.kilde === 'skjold-cloud' ? ' via Skjold Cloud' : ''}:
          {s.auto.intern_url && <> Drive når Kontor på {s.auto.intern_url}.</>}
          {s.auto.wopi_url && <> Kontor henter filene på {s.auto.wopi_url}.</>}
          {' '}Du trenger ikke fylle inn noe; feltene under overstyrer.
        </p>
      )}
      {s.melding && <p class="feilmelding">{s.melding}</p>}
      {s.miljo ? (
        <dl class="fakta">
          <dt>Adresse</dt><dd>{s.url}</dd>
          <dt>Intern adresse</dt><dd>{s.intern_url ?? 'samme'}</dd>
          <dt>Drive for motoren</dt><dd>{s.wopi_url ?? 'Drive-adressen'}</dd>
        </dl>
      ) : (
        <>
          <label class="felt"><span>Adressen til Skjold Kontor (som nettleseren bruker)</span>
            <input placeholder={s.kilde === 'standard' && s.url ? `${s.url} (standard)` : 'https://kontor.eksempel.no'} value={url} onInput={(e) => setUrl((e.target as HTMLInputElement).value)} />
          </label>
          {flere ? (
            <>
              <label class="felt"><span>Intern adresse Drive når Kontor på (valgfri)</span>
                <input placeholder={s.auto?.intern_url ? `${s.auto.intern_url} (funnet automatisk)` : 'http://skjold-kontor:9980'} value={intern} onInput={(e) => setIntern((e.target as HTMLInputElement).value)} />
              </label>
              <label class="felt"><span>Adressen Kontor når Drive på (valgfri)</span>
                <input placeholder={s.auto?.wopi_url ? `${s.auto.wopi_url} (funnet automatisk)` : 'http://skjold-drive:8484'} value={wopi} onInput={(e) => setWopi((e.target as HTMLInputElement).value)} />
              </label>
            </>
          ) : (
            <p class="dempet liten"><button class="lenkeknapp" onClick={() => setFlere(true)}>Flere valg</button> (interne adresser på Docker-nettet «skjold»)</p>
          )}
          <div class="knapperad">
            <button class="knapp hoved" disabled={lagrer} onClick={() => void lagre()}>Lagre og test</button>
            {s.kilde === 'innstilling' && <button class="knapp fare" disabled={lagrer} onClick={() => void lagre(true)}>Slå av</button>}
          </div>
        </>
      )}
    </section>
  );
}
