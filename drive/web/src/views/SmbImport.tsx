import { bekreft } from '../components/bekreft';
import { useEffect, useRef, useState } from 'preact/hooks';
import { api, ApiError } from '../api';
import { bytes, when } from '../format';
import { Icon } from '../components/icons';
import { ContextMenu, Modal, toast, type MenuItem } from '../components/ui';
import { Merknad, Seksjon, TilkoblingRad } from '../components/admin';
import { folderUrl, navigate } from '../router';

/*
 * «Importer fra nettverksdeling (SMB)»: koble til en Windows-deling, Unraid, TrueNAS eller en annen NAS, velg mapper og
 * filer, velg hvor de skal i Drive, og importer dem som en bakgrunnsjobb. Passordet sendes bare til serveren, og
 * kommer aldri tilbake (lagrede delinger viser bare «passord lagret»).
 */

export interface SmbStatus {
  tilgjengelig: boolean;
  tillatt: boolean;
  tilgang: 'alle' | 'admin' | 'av';
  grenser: { maks_filer: number; maks_byte: number };
}

export interface SmbDeling {
  id: string;
  navn: string;
  adresse: string;
  brukernavn: string;
  domene: string;
  har_passord: boolean;
  mål: { id: string; path: string } | null;
  utvalg: string[];
  erstatt: boolean;
  sist_importert: number | null;
  sist_status: string | null;
  sist_melding: string | null;
}

export interface SmbJobb {
  id: string;
  status: 'skanner' | 'kopierer' | 'ferdig' | 'avbrutt' | 'feilet' | 'kvote';
  adresse: string;
  mål: { id: string; path: string };
  filer_totalt: number;
  filer_ferdig: number;
  filer_hoppet: number;
  filer_feilet: number;
  byte_totalt: number;
  byte_ferdig: number;
  gjeldende: string | null;
  feil: { sti: string; melding: string }[];
  feil_flere: number;
  melding: string | null;
  startet: number;
  ferdig_at: number | null;
}

interface Oppføring { navn: string; sti: string; type: 'file' | 'folder'; size: number; mtime: number }

const fail = (e: unknown) => toast(e instanceof ApiError ? e.message : 'Noe gikk galt', { error: true });
export const aktiv = (j: SmbJobb) => j.status === 'skanner' || j.status === 'kopierer';

/** Status for funksjonen (vises bare når serveren har smbclient og brukeren har lov). */
export function useSmb(): SmbStatus | null {
  const [s, setS] = useState<SmbStatus | null>(null);
  useEffect(() => void api.get<SmbStatus>('/api/smb').then(setS).catch(() => setS(null)), []);
  return s;
}

type Steg = 'koble' | 'velg' | 'mal' | 'jobb';

/** Selve dialogen. `mappe` er mappa brukeren står i (forslag til mål). `deling` åpner en lagret deling. */
export function SmbImportDialog({ mappe, deling: start, onClose, onStartet }: {
  mappe?: { id: string; name: string } | null;
  deling?: SmbDeling | null;
  onClose: () => void;
  onStartet: (j: SmbJobb) => void;
}) {
  const [steg, setSteg] = useState<Steg>('koble');
  const [lagrede, setLagrede] = useState<SmbDeling[]>([]);
  const [deling, setDeling] = useState<SmbDeling | null>(start ?? null);
  const [adresse, setAdresse] = useState(start?.adresse ?? '');
  const [brukernavn, setBrukernavn] = useState(start?.brukernavn ?? '');
  const [passord, setPassord] = useState('');
  const [domene, setDomene] = useState(start?.domene ?? '');
  const [visDomene, setVisDomene] = useState(Boolean(start?.domene));
  const [tester, setTester] = useState(false);
  const [feil, setFeil] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const [sti, setSti] = useState('/');
  const [innhold, setInnhold] = useState<Oppføring[] | null>(null);
  const [avkortet, setAvkortet] = useState(false);
  const [valgt, setValgt] = useState<Map<string, Oppføring>>(new Map());
  const [delingsnavn, setDelingsnavn] = useState('');

  const [målType, setMålType] = useState<'ny' | 'her'>('ny');
  const [mappenavn, setMappenavn] = useState('');
  const [erstatt, setErstatt] = useState(false);
  const [lagre, setLagre] = useState(false);
  const [lagreNavn, setLagreNavn] = useState('');
  const [starter, setStarter] = useState(false);

  useEffect(() => void api.get<{ delinger: SmbDeling[] }>('/api/smb/delinger').then((r) => setLagrede(r.delinger)).catch(() => undefined), []);

  // Tilkoblingen som sendes med hvert kall. Med en lagret deling (og uten nytt passord) brukes den lagrede.
  const kobling = () => (deling && !passord && adresse === deling.adresse && brukernavn === deling.brukernavn && domene === deling.domene
    ? { deling_id: deling.id }
    : { adresse, brukernavn, passord, domene });

  const test = async (videre: boolean) => {
    setTester(true);
    setFeil(null);
    setOk(null);
    try {
      const r = await api.post<{ ok: boolean; adresse: string; deling: string; antall: number }>('/api/smb/test', kobling());
      setDelingsnavn(r.deling);
      setMappenavn((n) => n || r.deling);
      setLagreNavn((n) => n || deling?.navn || r.deling);
      if (videre) {
        setSteg('velg');
        void bla('/');
      } else setOk(`Tilkoblet ${r.adresse}. ${r.antall} ${r.antall === 1 ? 'element' : 'elementer'} øverst i delingen.`);
    } catch (e) {
      setFeil(e instanceof ApiError ? e.message : 'Fikk ikke kontakt med serveren');
    } finally {
      setTester(false);
    }
  };

  const bla = async (ny: string) => {
    setInnhold(null);
    setFeil(null);
    try {
      const r = await api.post<{ sti: string; oppføringer: Oppføring[]; avkortet: boolean }>('/api/smb/bla', { ...kobling(), sti: ny });
      setSti(r.sti);
      setInnhold(r.oppføringer);
      setAvkortet(r.avkortet);
    } catch (e) {
      setFeil(e instanceof ApiError ? e.message : 'Kunne ikke åpne mappa');
      setInnhold([]);
    }
  };

  // En mappe som er valgt, tar med alt under seg.
  const underValgt = (s: string) => [...valgt.keys()].some((v) => s.startsWith(v + '/'));
  const veksle = (o: Oppføring) => {
    const m = new Map(valgt);
    if (m.has(o.sti)) m.delete(o.sti);
    else {
      for (const k of [...m.keys()]) if (k.startsWith(o.sti + '/')) m.delete(k);
      m.set(o.sti, o);
    }
    setValgt(m);
  };
  const alleHer = innhold?.length ? innhold.every((o) => valgt.has(o.sti) || underValgt(o.sti)) : false;
  const veksleAlle = () => {
    const m = new Map(valgt);
    if (alleHer) for (const o of innhold ?? []) m.delete(o.sti);
    else for (const o of innhold ?? []) if (!underValgt(o.sti)) m.set(o.sti, o);
    setValgt(m);
  };

  const smuler = sti === '/' ? [] : sti.slice(1).split('/');
  const filer = [...valgt.values()].filter((o) => o.type === 'file');
  const mapper = [...valgt.values()].filter((o) => o.type === 'folder');
  const oppsummering = [
    mapper.length ? `${mapper.length} ${mapper.length === 1 ? 'mappe' : 'mapper'}` : '',
    filer.length ? `${filer.length} ${filer.length === 1 ? 'fil' : 'filer'} (${bytes(filer.reduce((n, o) => n + o.size, 0))})` : '',
  ].filter(Boolean).join(' og ');

  const startImport = async () => {
    setStarter(true);
    try {
      const utvalg = valgt.size ? [...valgt.keys()] : ['/'];
      const body = {
        ...kobling(),
        utvalg,
        erstatt,
        ...(målType === 'her' && mappe ? { mal_id: mappe.id } : { mappe_navn: mappenavn.trim() || delingsnavn }),
        ...(lagre && !('deling_id' in kobling()) ? { lagre: { navn: lagreNavn.trim() || delingsnavn } } : {}),
      };
      const r = await api.post<{ jobb: SmbJobb }>('/api/smb/import', body);
      onStartet(r.jobb);
      onClose();
    } catch (e) {
      fail(e);
    } finally {
      setStarter(false);
    }
  };

  const brukLagret = (d: SmbDeling) => {
    setDeling(d);
    setAdresse(d.adresse);
    setBrukernavn(d.brukernavn);
    setDomene(d.domene);
    setVisDomene(Boolean(d.domene));
    setPassord('');
    setLagreNavn(d.navn);
    setFeil(null);
    setOk(null);
  };

  const importerPåNytt = async (d: SmbDeling) => {
    try {
      const r = await api.post<{ jobb: SmbJobb }>(`/api/smb/delinger/${encodeURIComponent(d.id)}/import`, {});
      onStartet(r.jobb);
      onClose();
    } catch (e) {
      fail(e);
    }
  };

  // ---------- 1. koble til ----------
  if (steg === 'koble') {
    const kanTeste = adresse.trim().length > 4 && !tester;
    return (
      <Modal title="Importer fra nettverksdeling" wide onClose={onClose}
        actions={<>
          <button class="knapp" disabled={!kanTeste} onClick={() => void test(false)}>{tester ? 'Tester …' : 'Test tilkobling'}</button>
          <button class="knapp hoved" disabled={!kanTeste} onClick={() => void test(true)}>Neste <Icon name="arrowRight" size={16} /></button>
        </>}>
        <p class="dempet liten smb-intro">Hent mapper og filer fra en Windows-deling, Unraid, TrueNAS eller en annen NAS på nettet hjemme. Filene kopieres inn i Drive og teller i lagringen din.</p>
        {lagrede.length > 0 && (
          <div class="smb-lagrede">
            <h3 class="smatittel">Lagrede delinger</h3>
            <ul class="mappevelger">
              {lagrede.map((d) => (
                <li key={d.id} class={deling?.id === d.id ? 'pa' : ''}>
                  <button onClick={() => brukLagret(d)}>
                    <Icon name="nettverk" size={18} />
                    <span><b>{d.navn}</b><code class="dempet mono smb-adr">{d.adresse}</code></span>
                    <small class="dempet">{d.sist_importert ? `Sist ${when(d.sist_importert)}` : 'Ikke importert ennå'}</small>
                  </button>
                  <button class="knapp liten kontur" title="Hent nye og endrede filer til samme mappe" onClick={() => void importerPåNytt(d)}>
                    <Icon name="refresh" size={16} /> Importer på nytt
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div class="smb-skjema">
          <label class="felt"><span>Adresse</span>
            <div class={`smb-felt${feil ? ' feil' : ''}`}><Icon name="nettverk" size={18} />
              <input value={adresse} autoFocus={!lagrede.length} placeholder="//192.168.1.20/deling" spellcheck={false} autoCapitalize="off"
                onInput={(e) => { setAdresse((e.target as HTMLInputElement).value); setOk(null); }} onKeyDown={(e) => e.key === 'Enter' && kanTeste && void test(true)} />
            </div>
            <small class="dempet">For eksempel <code>//192.168.1.20/deling</code> eller <code>smb://nas.eksempel.no/deling</code></small>
          </label>
          <div class="smb-to">
            <label class="felt"><span>Brukernavn</span>
              <div class="smb-felt"><Icon name="users" size={18} />
                <input value={brukernavn} autoComplete="off" placeholder="Tomt = gjest" spellcheck={false} autoCapitalize="off" onInput={(e) => setBrukernavn((e.target as HTMLInputElement).value)} />
              </div>
            </label>
            <label class="felt"><span>Passord</span>
              <div class="smb-felt"><Icon name="lock" size={18} />
                <input type="password" value={passord} autoComplete="new-password" placeholder={deling?.har_passord ? 'Lagret (skriv for å endre)' : ''} onInput={(e) => setPassord((e.target as HTMLInputElement).value)}
                  onKeyDown={(e) => e.key === 'Enter' && kanTeste && void test(true)} />
              </div>
            </label>
          </div>
          {visDomene ? (
            <label class="felt"><span>Domene eller arbeidsgruppe (valgfritt)</span>
              <div class="smb-felt"><Icon name="sharedDrive" size={18} />
                <input value={domene} placeholder="WORKGROUP" spellcheck={false} onInput={(e) => setDomene((e.target as HTMLInputElement).value)} />
              </div>
            </label>
          ) : (
            <button class="lenkeknapp liten" onClick={() => setVisDomene(true)}>+ Domene (valgfritt)</button>
          )}
        </div>
        {feil && <p class="feilmelding smb-melding" role="alert"><Icon name="info" size={16} /> {feil}</p>}
        {ok && <p class="smb-melding ok" role="status"><Icon name="check" size={16} /> {ok}</p>}
      </Modal>
    );
  }

  // ---------- 2. velg mapper og filer ----------
  if (steg === 'velg') {
    return (
      <Modal title={`Velg fra ${delingsnavn}`} wide onClose={onClose}
        actions={<>
          <button class="knapp" onClick={() => setSteg('koble')}><Icon name="back" size={16} /> Tilbake</button>
          <span class="smb-oppsummering dempet liten">{valgt.size ? `Valgt: ${oppsummering}` : 'Ingenting valgt: hele delingen importeres'}</span>
          <button class="knapp hoved" onClick={() => setSteg('mal')}>Neste <Icon name="arrowRight" size={16} /></button>
        </>}>
        <nav class="velger-sti smb-smuler" aria-label="Mappe i delingen">
          {sti !== '/' && <button class="ikonknapp" onClick={() => void bla('/' + smuler.slice(0, -1).join('/'))} aria-label="Opp en mappe"><Icon name="back" size={18} /></button>}
          <button class="lenkeknapp" onClick={() => void bla('/')}>{delingsnavn}</button>
          {smuler.map((d, i) => (
            <span key={i}><Icon name="chevron" size={14} /><button class="lenkeknapp" onClick={() => void bla('/' + smuler.slice(0, i + 1).join('/'))}>{d}</button></span>
          ))}
        </nav>
        {innhold && innhold.length > 0 && (
          <label class="smb-alle liten"><button class={`avkrysning${alleHer ? ' pa' : ''}`} onClick={veksleAlle} aria-pressed={alleHer}>{alleHer && <Icon name="check" size={14} />}</button> Velg alt her</label>
        )}
        <ul class="smb-liste">
          {innhold === null && <li class="dempet">Henter …</li>}
          {innhold?.length === 0 && !feil && <li class="dempet">Mappa er tom.</li>}
          {innhold?.map((o) => {
            const på = valgt.has(o.sti) || underValgt(o.sti);
            return (
              <li key={o.sti}>
                <div class={`smb-rad${på ? ' pa' : ''}`}>
                  <button class={`avkrysning${på ? ' pa' : ''}`} disabled={underValgt(o.sti)} onClick={() => veksle(o)} aria-pressed={på} aria-label={`Velg ${o.navn}`}>{på && <Icon name="check" size={14} />}</button>
                  {o.type === 'folder' ? (
                    <button class="smb-navn" onClick={() => void bla(o.sti)} title="Åpne mappa">
                      <Icon name="drive" fill color="#f0c46a" size={18} /> <span>{o.navn}</span> <Icon name="chevron" size={16} />
                    </button>
                  ) : (
                    <button class="smb-navn" onClick={() => veksle(o)}>
                      <Icon name="file" size={18} /> <span>{o.navn}</span>
                      <small class="dempet mono">{bytes(o.size)}</small>
                      <small class="dempet skjul-mobil">{o.mtime ? when(o.mtime) : ''}</small>
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {avkortet && <p class="dempet liten">Mappa har svært mange elementer. Bare de første 5000 vises. Velg hele mappa for å få med alt.</p>}
        {feil && <p class="feilmelding smb-melding" role="alert"><Icon name="info" size={16} /> {feil}</p>}
      </Modal>
    );
  }

  // ---------- 3. mål og valg ----------
  return (
    <Modal title="Hvor skal filene?" wide onClose={onClose}
      actions={<>
        <button class="knapp" onClick={() => setSteg('velg')}><Icon name="back" size={16} /> Tilbake</button>
        <button class="knapp hoved" disabled={starter || (målType === 'ny' && !mappenavn.trim())} onClick={() => void startImport()}>
          <Icon name="download" size={16} /> {starter ? 'Starter …' : 'Start import'}
        </button>
      </>}>
      <p class="dempet liten">{valgt.size ? `Du importerer ${oppsummering}` : `Du importerer hele ${delingsnavn}`}. Mappestrukturen og endringsdatoene beholdes.</p>
      <div class="smb-valg" role="radiogroup" aria-label="Mål">
        <label class={`smb-alternativ${målType === 'ny' ? ' pa' : ''}`}>
          <input type="radio" name="mal" checked={målType === 'ny'} onChange={() => setMålType('ny')} />
          <span><b>Ny mappe i Min Drive</b>
            <input class="smb-mappenavn" value={mappenavn} disabled={målType !== 'ny'} onInput={(e) => setMappenavn((e.target as HTMLInputElement).value)} aria-label="Navn på mappa" />
            <small class="dempet">Finnes mappa, legges filene i den.</small>
          </span>
        </label>
        {mappe && (
          <label class={`smb-alternativ${målType === 'her' ? ' pa' : ''}`}>
            <input type="radio" name="mal" checked={målType === 'her'} onChange={() => setMålType('her')} />
            <span><b>I mappa du står i</b><small class="dempet">{mappe.name}</small></span>
          </label>
        )}
      </div>
      <h3 class="smatittel">Filer som finnes fra før</h3>
      <p class="dempet liten">Filer med samme navn, størrelse og dato hoppes over.</p>
      <label class="smb-bryter">
        <input type="checkbox" checked={erstatt} onChange={(e) => setErstatt((e.target as HTMLInputElement).checked)} />
        <span>Erstatt endrede filer <small class="dempet">(den gamle blir en versjon). Ellers lagres de som «navn (2)».</small></span>
      </label>
      {!(deling && !passord) && (
        <>
          <label class="smb-bryter">
            <input type="checkbox" checked={lagre} onChange={(e) => setLagre((e.target as HTMLInputElement).checked)} />
            <span>Lagre delingen <small class="dempet">så du kan importere nye og endrede filer senere. Passordet lagres kryptert på serveren.</small></span>
          </label>
          {lagre && <label class="felt"><span>Navn på den lagrede delingen</span><input value={lagreNavn} onInput={(e) => setLagreNavn((e.target as HTMLInputElement).value)} /></label>}
        </>
      )}
    </Modal>
  );
}

/** Fremdriften for importen nederst til høyre (som opplastingene). Henter status hvert sekund mens den går. */
export function SmbJobbPanel({ jobb: start, onClose, onFerdig }: { jobb: SmbJobb; onClose: () => void; onFerdig: () => void }) {
  const [j, setJ] = useState(start);
  const [liten, setLiten] = useState(false);
  const [visFeil, setVisFeil] = useState(false);
  const ferdig = useRef(false);
  useEffect(() => {
    setJ(start);
    ferdig.current = false;
    let stopp = false;
    let t: ReturnType<typeof setTimeout>;
    const hent = async () => {
      try {
        const n = await api.get<SmbJobb>(`/api/smb/jobber/${encodeURIComponent(start.id)}`);
        if (stopp) return;
        setJ(n);
        if (!aktiv(n)) {
          if (!ferdig.current) onFerdig();
          ferdig.current = true;
          return;
        }
      } catch {
        /* prøv igjen */
      }
      t = setTimeout(() => void hent(), 1000);
    };
    t = setTimeout(() => void hent(), 400);
    return () => {
      stopp = true;
      clearTimeout(t);
    };
  }, [start.id]);

  const avbryt = () => void api.del<SmbJobb>(`/api/smb/jobber/${encodeURIComponent(j.id)}`).then(setJ).catch(fail);
  const pst = j.byte_totalt ? (j.byte_ferdig / j.byte_totalt) * 100 : j.filer_totalt ? ((j.filer_ferdig + j.filer_hoppet + j.filer_feilet) / j.filer_totalt) * 100 : 0;
  const hode = j.status === 'skanner' ? `Ser gjennom delingen · ${j.filer_totalt} filer` :
    j.status === 'kopierer' ? `Importerer ${j.filer_ferdig + j.filer_hoppet + j.filer_feilet} av ${j.filer_totalt} · ${Math.round(pst)} %` :
    j.status === 'ferdig' ? (j.filer_feilet ? 'Importen er ferdig, med feil' : 'Importen er ferdig') :
    j.status === 'avbrutt' ? 'Importen ble avbrutt' : j.status === 'kvote' ? 'Lagringsgrensen er nådd' : 'Importen feilet';
  return (
    <div class="opplasting smb-panel" role="status">
      <header>
        <Icon name="nettverk" size={18} />
        <strong>{hode}</strong>
        <button class="ikonknapp" onClick={() => setLiten(!liten)} aria-label="Vis/skjul"><Icon name="caret" size={18} /></button>
        {!aktiv(j) && <button class="ikonknapp" onClick={onClose} aria-label="Lukk"><Icon name="close" size={18} /></button>}
      </header>
      <div class="maaler"><i style={{ width: `${aktiv(j) || j.status === 'ferdig' ? (j.status === 'ferdig' ? 100 : pst) : pst}%` }} /></div>
      {!liten && (
        <div class="smb-panel-innhold">
          <div class="dempet liten mono smb-adr">{j.adresse} → {j.mål.path}</div>
          {aktiv(j) && (
            <>
              <div class="liten">{bytes(j.byte_ferdig)} av {bytes(j.byte_totalt)}{j.filer_hoppet ? ` · ${j.filer_hoppet} fantes fra før` : ''}{j.filer_feilet ? ` · ${j.filer_feilet} feilet` : ''}</div>
              {j.gjeldende && <div class="dempet liten smb-gjeldende" title={j.gjeldende}>{j.gjeldende}</div>}
              <button class="knapp liten kontur" onClick={avbryt}>Avbryt</button>
            </>
          )}
          {!aktiv(j) && (
            <>
              {j.melding && <p class={`liten${j.status === 'ferdig' ? '' : ' feilmelding'}`}>{j.melding}</p>}
              <div class="knapperad">
                <button class="knapp liten kontur" onClick={() => { navigate(folderUrl(j.mål.id)); }}>Åpne mappa</button>
                {j.feil.length > 0 && <button class="knapp liten kontur" onClick={() => setVisFeil(!visFeil)}>{visFeil ? 'Skjul feilene' : `Vis feilene (${j.feil.length + j.feil_flere})`}</button>}
              </div>
            </>
          )}
          {visFeil && (
            <ul class="smb-feil">
              {j.feil.map((f, i) => <li key={i} class="feil"><span class="navn" title={f.sti}>{f.sti}</span><small>{f.melding}</small></li>)}
              {j.feil_flere > 0 && <li class="dempet">… og {j.feil_flere} til</li>}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/** Innstillinger → Nettverksdelinger (SMB): de lagrede delingene, én rad hver, og «Ny import». */
export function SmbSeksjon({ onImport }: { onImport: (d?: SmbDeling) => void }) {
  const smb = useSmb();
  const [lagrede, setLagrede] = useState<SmbDeling[]>([]);
  const [meny, setMeny] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const last = () => void api.get<{ delinger: SmbDeling[] }>('/api/smb/delinger').then((r) => setLagrede(r.delinger)).catch(() => undefined);
  useEffect(last, []);
  if (!smb || !smb.tilgjengelig || !smb.tillatt) return null;
  const slett = async (d: SmbDeling) => {
    if (!await bekreft(`Glemme «${d.navn}»? Filene som er importert, blir liggende i Drive.`, 'Glem tilkoblingen')) return;
    try {
      await api.del(`/api/smb/delinger/${encodeURIComponent(d.id)}`);
      last();
    } catch (e) {
      fail(e);
    }
  };
  const apneMeny = (ev: MouseEvent, d: SmbDeling) => {
    const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    setMeny({ x: r.right - 220, y: r.bottom + 4, items: [{ label: 'Glem delingen', icon: 'trash', danger: true, onClick: () => void slett(d) }] });
  };
  const status = (d: SmbDeling) => (d.sist_status === 'feilet' || d.sist_status === 'kvote' ? 'rod' : d.sist_importert ? 'gronn' : 'gra');
  return (
    <Seksjon tittel="Nettverksdelinger (SMB)" antall={lagrede.length || undefined}
      right={<button class="knapp liten" onClick={() => onImport()}><Icon name="plus" size={16} /> Ny import</button>}>
      <div class="tilkoblinger">
        {lagrede.map((d) => (
          <TilkoblingRad key={d.id} ikon="nettverk" farge="#5fb3a1" tittel={d.navn} prikk={status(d)}
            status={d.sist_importert ? `Importert ${when(d.sist_importert)}` : 'Ikke importert'}
            linje={<><span class="mono">{d.adresse}</span>{d.mål && <><span class="skille">→</span><span>{d.mål.path}</span></>}</>}
            hjelp={d.sist_melding ?? undefined}
            knapp={<>
              <button class="knapp liten" onClick={() => onImport(d)}>Importer</button>
              <button class="ikonknapp" title="Flere valg" aria-label={`Flere valg for ${d.navn}`} onClick={(e) => apneMeny(e, d)}><Icon name="more" size={18} /></button>
            </>} />
        ))}
        {!lagrede.length && (
          <TilkoblingRad ikon="nettverk" farge="#5fb3a1" tittel="Ingen lagrede delinger" linje="Windows, Unraid, TrueNAS eller en annen NAS"
            hjelp="Importer mapper og filer fra en deling på nettet hjemme. Lagrede delinger kan importeres på nytt; da hentes bare nye og endrede filer." />
        )}
      </div>
      {meny && <ContextMenu x={meny.x} y={meny.y} items={meny.items} onClose={() => setMeny(null)} />}
    </Seksjon>
  );
}

/** Administrasjon → Tilkoblinger: hvem kan importere fra nettverksdelinger (SMB). */
export function SmbAdminRad() {
  const [s, setS] = useState<{ tilgang: string; fra: string; tilgjengelig: boolean } | null>(null);
  const [saving, save] = useState(false);
  const [apen, setApen] = useState(false);
  const [loadFailed, failed] = useState(false);
  const last = () => void api.get<{ tilgang: string; fra: string; tilgjengelig: boolean }>('/api/admin/smb').then(setS).then(() => failed(false)).catch(() => failed(true));
  useEffect(last, []);
  if (loadFailed) return <div class="admin-feil" role="alert">Kunne ikke hente SMB-innstillingene. <button class="knapp" onClick={last}>Prøv igjen</button></div>;
  if (!s) return null;
  const sett = (t: string) => { if (saving || t === s.tilgang) return; save(true); void api.put<typeof s>('/api/admin/smb', { tilgang: t }).then(setS).catch(fail).finally(() => save(false)); };
  const valg: [string, string][] = [['alle', 'Alle brukere'], ['admin', 'Bare administratorer'], ['av', 'Ingen']];
  const hvem = { alle: 'Alle brukere kan importere', admin: 'Bare administratorer kan importere', av: 'Ingen kan importere' }[s.tilgang] ?? s.tilgang;
  return (
    <TilkoblingRad ikon="nettverk" farge="#5fb3a1" tittel="Import fra nettverksdeling"
      prikk={!s.tilgjengelig ? 'rod' : s.tilgang === 'av' ? 'gra' : 'gronn'} status={!s.tilgjengelig ? 'Mangler smbclient' : s.tilgang === 'av' ? 'Av' : 'På'}
      hjelp={`Importer fra delinger på nettet hjemme (Windows, Unraid, TrueNAS, NAS). Serveren kobler seg da til adresser på hjemmenettet.${s.tilgjengelig ? '' : ' smbclient mangler på serveren, så funksjonen er skjult til Drive er oppdatert.'}`}
      linje={<>{hvem}<Merknad>SMB</Merknad></>} apen={apen} settApen={setApen}>
      <div class="segment tekst" role="group" aria-label="Hvem kan importere">
        {valg.map(([k, l]) => (
          <button disabled={saving} key={k} class={s.tilgang === k ? 'pa' : ''} aria-pressed={s.tilgang === k} onClick={() => sett(k)}>{l}</button>
        ))}
      </div>
    </TilkoblingRad>
  );
}
