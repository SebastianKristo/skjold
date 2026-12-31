import { bekreft } from '../components/bekreft';
import { useEffect, useState } from 'preact/hooks';
import { api, ApiError, type User } from '../api';
import { Icon } from '../components/icons';
import { toast } from '../components/ui';
import { Merknad, Seksjon, TilkoblingRad } from '../components/admin';

// Skanne-innboksen (regler for sortering, i Innstillinger) og boliger (felles mapper per husstand, i Administrasjon).
// Serveren: drive/server/src/skann og drive/server/src/bolig.ts.

const fail = (e: unknown) => toast(e instanceof ApiError ? e.message : 'Noe gikk galt', { error: true });
const verdi = (e: Event) => (e.target as HTMLInputElement).value;

/* ---------- skanne-innboksen ---------- */

interface Regel { id: string; navn: string; nokkelord: string[]; mappe: string }
interface SkannOppsett { regler: Regel[]; standard_mappe: string; ocr: { tilgjengelig: boolean; sprak: string }; standard: { regler: Regel[]; standard_mappe: string } }

/**
 * Regler for skanne-innboksen: nøkkelord → mappe. Den øverste regelen som treffer, vinner. Dokumenter uten treff
 * går til standardmappa («Innboks»). Skanningen gjøres i appen («Skann dokument»).
 */
export function SkannSeksjon() {
  const [o, setO] = useState<SkannOppsett | null>(null);
  const [utkast, setUtkast] = useState<{ regler: Regel[]; standard_mappe: string } | null>(null);
  const [apen, setApen] = useState('');
  const [lagrer, setLagrer] = useState(false);
  const last = () => void api.get<SkannOppsett>('/api/skann/regler').then((r) => { setO(r); setUtkast({ regler: r.regler, standard_mappe: r.standard_mappe }); }).catch(() => undefined);
  useEffect(last, []);
  if (!o || !utkast) return null;

  const endret = JSON.stringify(utkast) !== JSON.stringify({ regler: o.regler, standard_mappe: o.standard_mappe });
  const settRegel = (i: number, r: Partial<Regel>) => setUtkast({ ...utkast, regler: utkast.regler.map((x, j) => (j === i ? { ...x, ...r } : x)) });
  const flytt = (i: number, d: -1 | 1) => {
    const l = [...utkast.regler];
    const j = i + d;
    if (j < 0 || j >= l.length) return;
    [l[i], l[j]] = [l[j]!, l[i]!];
    setUtkast({ ...utkast, regler: l });
  };
  const fjern = (i: number) => setUtkast({ ...utkast, regler: utkast.regler.filter((_, j) => j !== i) });
  const ny = () => {
    const id = `ny-${Date.now().toString(36)}`;
    setUtkast({ ...utkast, regler: [...utkast.regler, { id, navn: 'Ny regel', nokkelord: [], mappe: '/Dokumenter' }] });
    setApen(id);
  };
  const lagre = async () => {
    setLagrer(true);
    try {
      const r = await api.put<SkannOppsett>('/api/skann/regler', utkast);
      setO(r);
      setUtkast({ regler: r.regler, standard_mappe: r.standard_mappe });
      setApen('');
      toast('Reglene er lagret');
    } catch (e) {
      fail(e);
    } finally {
      setLagrer(false);
    }
  };

  return (
    <Seksjon tittel="Skanne-innboks" antall={utkast.regler.length}
      right={<button class="knapp liten" onClick={ny}><Icon name="plus" size={16} /> Ny regel</button>}>
      <div class="tilkoblinger">
        <TilkoblingRad ikon="camera" farge="#d9a441" tittel="Tekstgjenkjenning"
          prikk={o.ocr.tilgjengelig ? 'gronn' : 'gul'} status={o.ocr.tilgjengelig ? 'På' : 'Mangler'}
          linje={o.ocr.tilgjengelig ? <>Skannede PDF-er blir søkbare<Merknad>{o.ocr.sprak}</Merknad></> : 'PDF-ene lagres uten tekst og havner i standardmappa'}
          hjelp="Velg «Skann dokument» i appen. Serveren lager én PDF av sidene, leser teksten (Tesseract) og legger fila i mappa til den øverste regelen som treffer. Filnavnet blir «dato - type - avsender.pdf» når det kan leses ut av teksten." />
        {utkast.regler.map((r, i) => (
          <TilkoblingRad key={r.id} ikon="filter" farge="#7a8cff" tittel={r.navn || 'Uten navn'}
            linje={<><span>{r.nokkelord.length ? r.nokkelord.slice(0, 4).join(', ') + (r.nokkelord.length > 4 ? ' …' : '') : 'Ingen nøkkelord'}</span><span class="skille">→</span><span class="mono">{r.mappe}</span></>}
            apen={apen === r.id} settApen={(a) => setApen(a ? r.id : '')}>
            <label class="felt"><span>Type (brukes i filnavnet)</span><input maxLength={60} value={r.navn} onInput={(e) => settRegel(i, { navn: verdi(e) })} /></label>
            <label class="felt"><span>Nøkkelord, skilt med komma</span>
              <input value={r.nokkelord.join(', ')} placeholder="faktura, kid, forfallsdato" onInput={(e) => settRegel(i, { nokkelord: verdi(e).split(',').map((x) => x.trimStart()) })} />
            </label>
            <label class="felt"><span>Mappe</span><input class="mono" value={r.mappe} placeholder="/Økonomi/Fakturaer" onInput={(e) => settRegel(i, { mappe: verdi(e) })} /></label>
            <div class="knapperad">
              <button class="knapp liten" disabled={i === 0} onClick={() => flytt(i, -1)} aria-label={`Flytt ${r.navn} opp`}>Opp</button>
              <button class="knapp liten" disabled={i === utkast.regler.length - 1} onClick={() => flytt(i, 1)} aria-label={`Flytt ${r.navn} ned`}>Ned</button>
              <button class="knapp liten fare" onClick={() => fjern(i)}>Fjern regelen</button>
            </div>
          </TilkoblingRad>
        ))}
        <TilkoblingRad ikon="folder" farge="#5fb3a1" tittel="Uten treff" linje={<span class="mono">{utkast.standard_mappe}</span>}
          apen={apen === 'standard'} settApen={(a) => setApen(a ? 'standard' : '')}>
          <label class="felt"><span>Standardmappe</span><input class="mono" value={utkast.standard_mappe} onInput={(e) => setUtkast({ ...utkast, standard_mappe: verdi(e) })} /></label>
        </TilkoblingRad>
      </div>
      <div class="knapperad">
        <button class="knapp hoved liten" disabled={!endret || lagrer} onClick={() => void lagre()}>{lagrer ? 'Lagrer …' : 'Lagre reglene'}</button>
        {endret && <button class="knapp liten" onClick={() => setUtkast({ regler: o.regler, standard_mappe: o.standard_mappe })}>Angre</button>}
        <button class="knapp liten kontur" onClick={() => { setUtkast({ regler: o.standard.regler, standard_mappe: o.standard.standard_mappe }); toast('Standardreglene er hentet. Trykk «Lagre reglene».'); }}>Standardregler</button>
      </div>
    </Seksjon>
  );
}

/* ---------- boliger (administrasjon) ---------- */

interface BoligBruker { id: string; username: string; name: string; avatar_url: string | null }
interface Bolig { id: string; navn: string; sti: string; mappe_id: string | null; eier: BoligBruker; medlemmer: BoligBruker[] }

/** Velg medlemmer med avkrysning. Eieren er alltid med. */
function Medlemmer({ brukere, valgt, eier, sett }: { brukere: User[]; valgt: string[]; eier: string; sett: (v: string[]) => void }) {
  return (
    <fieldset class="felt bolig-medlemmer">
      <span>Medlemmer</span>
      {brukere.map((u) => (
        <label key={u.id} class="bolig-medlem">
          <input type="checkbox" checked={u.id === eier || valgt.includes(u.id)} disabled={u.id === eier}
            onChange={(e) => sett((e.target as HTMLInputElement).checked ? [...valgt, u.id] : valgt.filter((x) => x !== u.id))} />
          <span>{u.name || u.username}</span><span class="mono dempet">{u.username}</span>{u.id === eier && <span class="pille">Eier</span>}
        </label>
      ))}
    </fieldset>
  );
}

/**
 * Boliger: én felles mappe per husstand (/Bolig/<navn>). Mappa ligger hos eieren og deles automatisk med alle
 * medlemmene, som ser den i sin egen Drive og får den synket til Mac, Windows og appene.
 */
export function BoligSeksjon({ brukere, meg }: { brukere: User[] | null; meg: string }) {
  const [creating, create] = useState(false);
  const [liste, setListe] = useState<Bolig[] | null>(null);
  const [apen, setApen] = useState('');
  const [skjema, setSkjema] = useState<{ navn: string; eier: string; medlemmer: string[] } | null>(null);
  const [loadFailed, failed] = useState(false);
  const last = () => void api.get<{ boliger: Bolig[] }>('/api/admin/boliger').then((r) => setListe(r.boliger)).then(() => failed(false)).catch(() => failed(true));
  useEffect(last, []);
  if (loadFailed) return <div class="admin-feil" role="alert">Kunne ikke hente boligene. <button class="knapp" onClick={last}>Prøv igjen</button></div>;
  if (!liste || !brukere) return null;
  const aktive = brukere.filter((u) => !(u as User & { disabled?: boolean }).disabled);

  const lag = async () => {
    if (!skjema || creating || !skjema.navn.trim()) return;
    create(true);
    try {
      await api.post('/api/admin/boliger', { navn: skjema.navn.trim(), eier_id: skjema.eier, medlemmer: skjema.medlemmer.filter((m) => m !== skjema.eier) });
      toast(`Boligen «${skjema.navn.trim()}» er laget og delt med medlemmene`);
      setSkjema(null);
      last();
    } catch (e) {
      fail(e);
    } finally { create(false); }
  };

  return (
    <Seksjon tittel="Boliger" antall={liste.length || undefined}
      right={<button class="knapp liten" disabled={!!skjema} onClick={() => setSkjema({ navn: '', eier: meg, medlemmer: [] })}><Icon name="plus" size={16} /> Ny bolig</button>}>
      <div class="tilkoblinger">
        {skjema && (
          <TilkoblingRad ikon="home" farge="#d9a441" tittel="Ny bolig" linje="En felles mappe for husstanden" apen settApen={(a) => !a && setSkjema(null)} handling="Avbryt">
            <label class="felt"><span>Navn</span><input autoFocus maxLength={60} placeholder="Hjemme" value={skjema.navn} onInput={(e) => setSkjema({ ...skjema, navn: verdi(e) })} /></label>
            <label class="felt"><span>Eier (mappa og lagringsplassen ligger hos denne brukeren)</span>
              <select value={skjema.eier} onChange={(e) => setSkjema({ ...skjema, eier: (e.target as HTMLSelectElement).value })}>
                {aktive.map((u) => <option key={u.id} value={u.id}>{u.name || u.username}</option>)}
              </select>
            </label>
            <Medlemmer brukere={aktive} valgt={skjema.medlemmer} eier={skjema.eier} sett={(m) => setSkjema({ ...skjema, medlemmer: m })} />
            <div class="knapperad"><button class="knapp hoved liten" disabled={creating || !skjema.navn.trim()} onClick={() => void lag()}>Lag boligen</button></div>
          </TilkoblingRad>
        )}
        {liste.map((b) => <BoligRad key={b.id} b={b} brukere={aktive} apen={apen === b.id} settApen={(a) => setApen(a ? b.id : '')} endret={last} />)}
        {!liste.length && !skjema && (
          <TilkoblingRad ikon="home" farge="#d9a441" tittel="Ingen boliger" linje="Felles mappe for alle som bor sammen"
            hjelp="En bolig gir husstanden én felles mappe, /Bolig/<navn>. Den deles automatisk med alle medlemmene, også de som legges til senere, og synkes til Mac, Windows og appene." />
        )}
      </div>
    </Seksjon>
  );
}

function BoligRad({ b, brukere, apen, settApen, endret }: { b: Bolig; brukere: User[]; apen: boolean; settApen: (a: boolean) => void; endret: () => void }) {
  const [navn, setNavn] = useState(b.navn);
  const [medlemmer, setMedlemmer] = useState(b.medlemmer.map((m) => m.id));
  useEffect(() => { setNavn(b.navn); setMedlemmer(b.medlemmer.map((m) => m.id)); }, [b]);
  const lagre = async () => {
    try {
      await api.patchUrl(`/api/admin/boliger/${encodeURIComponent(b.id)}`, { ...(navn.trim() !== b.navn ? { navn: navn.trim() } : {}), medlemmer });
      toast('Boligen er oppdatert');
      settApen(false);
      endret();
    } catch (e) {
      fail(e);
    }
  };
  const slett = async () => {
    if (!await bekreft(`Fjerne boligen «${b.navn}»? Medlemmene mister tilgangen. Mappa og filene blir liggende hos ${b.eier.name}.`, 'Fjern boligen')) return;
    try {
      await api.del(`/api/admin/boliger/${encodeURIComponent(b.id)}`);
      toast('Boligen er fjernet');
      endret();
    } catch (e) {
      fail(e);
    }
  };
  return (
    <TilkoblingRad ikon="home" farge="#d9a441" tittel={b.navn} prikk="gronn" status={`${b.medlemmer.length} medlemmer`}
      linje={<><span class="mono">{b.sti}</span><span class="skille">·</span><span>{b.medlemmer.map((m) => m.name.split(' ')[0]).join(', ')}</span></>}
      apen={apen} settApen={settApen}>
      <label class="felt"><span>Navn</span><input maxLength={60} value={navn} onInput={(e) => setNavn(verdi(e))} /></label>
      <Medlemmer brukere={brukere} valgt={medlemmer} eier={b.eier.id} sett={setMedlemmer} />
      <p class="dempet">Eier: {b.eier.name}. Nye medlemmer får tilgang med en gang, og mappa synkes til appene deres.</p>
      <div class="knapperad">
        <button class="knapp hoved liten" disabled={!navn.trim()} onClick={() => void lagre()}>Lagre</button>
        <button class="knapp liten fare" onClick={() => void slett()}>Fjern boligen</button>
      </div>
    </TilkoblingRad>
  );
}
