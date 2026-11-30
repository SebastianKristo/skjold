import { useState } from 'preact/hooks';
import { api, ApiError } from '../api';
import { toast } from '../components/ui';
import { Merknad, Overstyr, TilkoblingRad, kortAdresse, type Prikk } from '../components/admin';
import { hentKontor } from '../kontor';

export interface KontorAdmin {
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

const KILDE = { 'miljø': 'fra KONTOR_URL', innstilling: 'satt her', 'skjold-cloud': 'fra Skjold Cloud', standard: 'standard' };

/** Status for Kontor: prikk og tekst (brukes både i raden og i oversikten). */
export function kontorStatus(s: KontorAdmin): { prikk: Prikk; tekst: string } {
  const satt = Boolean(s.url) && s.kilde !== 'standard';
  return s.ok ? { prikk: 'gronn', tekst: 'Klar' } : satt ? { prikk: 'rod', tekst: 'Svarer ikke' } : { prikk: 'gra', tekst: 'Ikke satt opp' };
}

/** Administrasjon → Tilkoblinger → Skjold Kontor: adressen til redigeringsmotoren. Uten adresse er Kontor skjult i Drive. */
export function KontorRad({ s, onChange }: { s: KontorAdmin; onChange: (s: KontorAdmin) => void }) {
  const egen = s.kilde === 'skjold-cloud' || s.kilde === 'standard' ? '' : s.url ?? '';
  const [url, setUrl] = useState(egen);
  const [intern, setIntern] = useState(s.intern_url ?? '');
  const [wopi, setWopi] = useState(s.wopi_url ?? '');
  const [apen, setApen] = useState(false);
  const [lagrer, setLagrer] = useState(false);
  const lagre = async (tom = false) => {
    setLagrer(true);
    try {
      const r = await api.put<KontorAdmin>('/api/admin/kontor', tom ? {} : { url, intern_url: intern, wopi_url: wopi });
      onChange(r);
      setUrl(r.kilde === 'skjold-cloud' || r.kilde === 'standard' ? '' : r.url ?? '');
      setIntern(r.intern_url ?? '');
      setWopi(r.wopi_url ?? '');
      void hentKontor(true);
      toast(r.ok ? 'Skjold Kontor er klar' : r.url ? 'Lagret, men Skjold Kontor svarer ikke ennå' : 'Skjold Kontor er slått av');
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Noe gikk galt', { error: true });
    } finally {
      setLagrer(false);
    }
  };
  const st = kontorStatus(s);
  const internAdr = s.intern_url ?? s.auto?.intern_url;
  const wopiAdr = s.wopi_url ?? s.auto?.wopi_url;
  return (
    <TilkoblingRad ikon="text" farge="#7a8cff" tittel="Skjold Kontor" prikk={st.prikk} status={st.tekst}
      hjelp="Dokument, Regneark og Presentasjon i nettleseren, med samredigering. Motoren bygger på Collabora Online og LibreOffice. Uten adresse er Kontor skjult i Drive."
      linje={s.url ? <><span class="mono">{kortAdresse(s.url)}</span>{s.kilde && <Merknad>{KILDE[s.kilde]}</Merknad>}</> : 'Ingen adresse. Kontor er skjult i Drive.'}
      handling={s.url ? 'Endre' : 'Sett opp'} apen={apen} settApen={setApen}>
      {s.melding && <p class="feilmelding liten">{s.melding}</p>}
      <dl class="fakta liten">
        <dt>Adresse</dt><dd>{s.url ?? 'Ingen'}</dd>
        <dt>Intern adresse</dt><dd>{internAdr ?? 'Samme'}{!s.intern_url && s.auto?.intern_url && <Merknad>funnet selv</Merknad>}</dd>
        <dt>Kontor henter filer på</dt><dd>{wopiAdr ?? 'Drive-adressen'}{!s.wopi_url && s.auto?.wopi_url && <Merknad>funnet selv</Merknad>}</dd>
      </dl>
      {!s.miljo && (
        <>
          <Overstyr open={s.kilde === 'innstilling'}>
            <label class="felt"><span>Adressen nettleseren bruker</span>
              <input inputMode="url" placeholder={s.kilde === 'standard' && s.url ? s.url : 'https://kontor.eksempel.no'} value={url} onInput={(e) => setUrl((e.target as HTMLInputElement).value)} />
            </label>
            <label class="felt"><span>Intern adresse Drive når Kontor på</span>
              <input placeholder={s.auto?.intern_url ?? 'http://skjold-kontor:9980'} value={intern} onInput={(e) => setIntern((e.target as HTMLInputElement).value)} />
            </label>
            <label class="felt"><span>Adressen Kontor når Drive på</span>
              <input placeholder={s.auto?.wopi_url ?? 'http://skjold-drive:8484'} value={wopi} onInput={(e) => setWopi((e.target as HTMLInputElement).value)} />
            </label>
          </Overstyr>
          <div class="knapperad">
            <button class="knapp hoved liten" disabled={lagrer} onClick={() => void lagre()}>Lagre og test</button>
            {s.kilde === 'innstilling' && <button class="knapp liten fare" disabled={lagrer} onClick={() => void lagre(true)}>Slå av</button>}
          </div>
        </>
      )}
    </TilkoblingRad>
  );
}
