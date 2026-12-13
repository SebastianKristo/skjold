import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { api, ApiError, type Entry } from '../api';
import { Icon } from '../components/icons';
import { toast } from '../components/ui';
import { shade } from '../format';
import './laast.css';

// Låste mapper: en mappe med eget passord, der filene er kryptert på serveren (se drive/docs/KONTRAKT.md, «Låste mapper»).
// Arkene her: lås opp, lås en mappe (eller lag en ny), endre passord og fjern låsen. Tegningene er våre egne.

export interface LaastInfo { id: string; name: string; path?: string }
export interface LaastStatus extends LaastInfo { path: string; apen: boolean; utloper_at: number | null; minutter: number }

/** Feltet med ikon foran, rød ramme og rød feillinje med ⓘ. */
function Felt(p: {
  ikon: string; label: string; type?: string; value: string; onInput: (v: string) => void; feil?: string; autoFocus?: boolean;
  autocomplete?: string; mono?: boolean; placeholder?: string; vis?: boolean; onVis?: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (p.autoFocus) ref.current?.focus();
  }, []);
  return (
    <label class="laas-felt">
      <span class="laas-etikett">{p.label}</span>
      <span class={`laas-inn${p.feil ? ' feil' : ''}`}>
        <Icon name={p.ikon} size={18} />
        <input ref={ref} type={p.type === 'password' && p.vis ? 'text' : p.type ?? 'text'} value={p.value} placeholder={p.placeholder}
          class={p.mono ? 'mono' : undefined} autocomplete={p.autocomplete} spellcheck={false} aria-invalid={Boolean(p.feil)}
          onInput={(e) => p.onInput((e.target as HTMLInputElement).value)} />
        {p.onVis && (
          <button type="button" class="laas-vis" onClick={p.onVis} aria-label={p.vis ? 'Skjul passordet' : 'Vis passordet'}>
            <Icon name={p.vis ? 'oyeAv' : 'oye'} size={18} />
          </button>
        )}
      </span>
      {p.feil && <span class="laas-feillinje" role="alert"><Icon name="info" size={15} /> {p.feil}</span>}
    </label>
  );
}

/** Emblemet øverst i arkene: et skjold med nøkkelhull, i gull. Med `apen` står bøylen åpen. */
export function LaasEmblem({ size = 64, apen }: { size?: number; apen?: boolean }) {
  return (
    <svg class="laas-emblem" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="laasGull" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#f6d78f" />
          <stop offset="0.55" stop-color="#F0C46A" />
          <stop offset="1" stop-color="#D9A441" />
        </linearGradient>
      </defs>
      <path d={apen ? 'M22 28v-8a10 10 0 0 1 19.4-3.4' : 'M22 28v-8a10 10 0 0 1 20 0v8'} fill="none" stroke="url(#laasGull)" stroke-width="5" stroke-linecap="round" />
      <path d="M14 28.5a3 3 0 0 1 3-3h30a3 3 0 0 1 3 3v12c0 9-8 15-18 18.5C22 55.5 14 49.5 14 40.5z" fill="url(#laasGull)" />
      <path d="M17 29h30" stroke="#ffffff" stroke-opacity="0.45" stroke-width="1.5" stroke-linecap="round" />
      <circle cx="32" cy="38" r="4.2" fill="#141415" />
      <path d="M30.2 40.5h3.6l1.2 8h-6z" fill="#141415" />
    </svg>
  );
}

/** Ikonet til en låst mappe i lister og rutenett: mappa i sin farge med en hengelås. */
export function LaastMappeIkon({ color, size = 22 }: { color: string; size?: number }) {
  return (
    <svg class="ikon laast-mappe-ikon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3.5 7a2 2 0 0 1 2-2h3.8l1.9 2H18.5a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" fill={color} />
      <path d="M3.5 9.5h17" stroke={shade(color, -0.25)} stroke-width="1" />
      <path d="M10.2 12.6v-1.3a1.8 1.8 0 0 1 3.6 0v1.3" fill="none" stroke="#141415" stroke-width="1.5" stroke-linecap="round" />
      <rect x="9.2" y="12.5" width="5.6" height="4.6" rx="1.1" fill="#141415" />
      <circle cx="12" cy="14.6" r="0.75" fill={color} />
    </svg>
  );
}

/** Arket: på telefon nederst (dra-håndtak), på større skjermer midt på. */
function Ark({ tittel, onClose, children, emblem }: { tittel: string; onClose: () => void; children: ComponentChildren; emblem?: ComponentChildren }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div class="slor laas-slor" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div class="laas-ark" role="dialog" aria-modal="true" aria-label={tittel}>
        <span class="laas-handtak" aria-hidden="true" />
        <button class="ikonknapp laas-lukk" onClick={onClose} aria-label="Lukk"><Icon name="close" /></button>
        <div class="laas-topp">
          {emblem ?? <LaasEmblem />}
          <h2>{tittel}</h2>
        </div>
        {children}
      </div>
    </div>
  );
}

const feilTekst = (e: unknown, standard: string) => (e instanceof ApiError ? e.message : standard);

/** Lås opp med passordet, eller med gjenopprettingsnøkkelen (da velges et nytt passord). */
export function LaasOppArk({ mappe, onClose, onApen }: { mappe: LaastInfo; onClose: () => void; onApen: () => void }) {
  const [modus, setModus] = useState<'passord' | 'nokkel'>('passord');
  const [passord, setPassord] = useState('');
  const [vis, setVis] = useState(false);
  const [nokkel, setNokkel] = useState('');
  const [nytt, setNytt] = useState('');
  const [feil, setFeil] = useState<{ felt: 'passord' | 'nokkel' | 'nytt' | 'annet'; tekst: string } | null>(null);
  const [jobber, setJobber] = useState(false);

  const send = async (ev: Event) => {
    ev.preventDefault();
    setFeil(null);
    setJobber(true);
    try {
      if (modus === 'passord') await api.post(`/api/laast/${encodeURIComponent(mappe.id)}/opp`, { passord });
      else {
        if (nytt.length < 8) {
          setFeil({ felt: 'nytt', tekst: 'Det nye passordet må være minst 8 tegn' });
          return;
        }
        await api.put(`/api/laast/${encodeURIComponent(mappe.id)}/passord`, { gjenopprettingsnokkel: nokkel, nytt_passord: nytt });
        await api.post(`/api/laast/${encodeURIComponent(mappe.id)}/opp`, { passord: nytt });
        toast('Nytt passord er satt');
      }
      onApen();
    } catch (e) {
      const d = e instanceof ApiError ? e.data : undefined;
      const tekst = e instanceof ApiError && e.status === 403 ? (modus === 'passord' ? 'Feil passord. Prøv igjen.' : 'Feil gjenopprettingsnøkkel.') : feilTekst(e, 'Fikk ikke kontakt med serveren');
      setFeil({ felt: d?.feil === 'nytt_passord' ? 'nytt' : modus, tekst });
    } finally {
      setJobber(false);
    }
  };

  return (
    <Ark tittel={modus === 'passord' ? `Lås opp «${mappe.name}»` : 'Bruk gjenopprettingsnøkkelen'} onClose={onClose}>
      <form class="laas-skjema" onSubmit={send}>
        {modus === 'passord' ? (
          <>
            <p class="laas-tekst">Mappa har sitt eget passord. Filene er kryptert til du låser den opp.</p>
            <Felt ikon="lock" label="Passordet til mappa" type="password" value={passord} onInput={setPassord} autoFocus autocomplete="current-password"
              feil={feil?.felt === 'passord' ? feil.tekst : undefined} vis={vis} onVis={() => setVis(!vis)} />
            <button class="knapp gull bred" disabled={!passord || jobber}>{jobber ? <span class="spinner liten" /> : <Icon name="unlock" size={18} />} Lås opp</button>
            <button type="button" class="lenkeknapp laas-glemt" onClick={() => { setModus('nokkel'); setFeil(null); }}>Glemt passordet?</button>
          </>
        ) : (
          <>
            <p class="laas-tekst">Skriv inn gjenopprettingsnøkkelen du fikk da mappa ble låst, og velg et nytt passord.</p>
            <Felt ikon="key" label="Gjenopprettingsnøkkel" value={nokkel} onInput={setNokkel} autoFocus mono placeholder="ABCD-EFGH-…"
              feil={feil?.felt === 'nokkel' ? feil.tekst : undefined} />
            <Felt ikon="lock" label="Nytt passord" type="password" value={nytt} onInput={setNytt} autocomplete="new-password"
              feil={feil?.felt === 'nytt' ? feil.tekst : undefined} vis={vis} onVis={() => setVis(!vis)} />
            <button class="knapp gull bred" disabled={!nokkel || !nytt || jobber}>{jobber ? <span class="spinner liten" /> : <Icon name="unlock" size={18} />} Sett nytt passord og lås opp</button>
            <p class="laas-liten">Uten passordet eller nøkkelen kan ingen åpne filene, heller ikke administratoren av serveren.</p>
            <button type="button" class="lenkeknapp laas-glemt" onClick={() => { setModus('passord'); setFeil(null); }}>Tilbake til passord</button>
          </>
        )}
      </form>
    </Ark>
  );
}

/** Gjenopprettingsnøkkelen: vises én gang, kan kopieres og lastes ned. */
function Nokkelvisning({ navn, nokkel, onFerdig }: { navn: string; nokkel: string; onFerdig: () => void }) {
  const [tatt, setTatt] = useState(false);
  const kopier = async () => {
    try {
      await navigator.clipboard.writeText(nokkel);
      toast('Nøkkelen er kopiert');
      setTatt(true);
    } catch {
      toast('Kunne ikke kopiere. Skriv den av eller last den ned.', { error: true });
    }
  };
  const lastNed = () => {
    const tekst = `Skjold Drive – gjenopprettingsnøkkel\n\nMappe: ${navn}\nNøkkel: ${nokkel}\n\nMed nøkkelen kan du velge nytt passord hvis du glemmer det.\nTa vare på den et trygt sted, ikke sammen med passordet.\n`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([tekst], { type: 'text/plain;charset=utf-8' }));
    a.download = `Gjenopprettingsnøkkel – ${navn}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    setTatt(true);
  };
  return (
    <div class="laas-skjema">
      <p class="laas-tekst">Glemmer du passordet, er denne nøkkelen den eneste veien inn. Den vises bare nå.</p>
      <div class="laas-nokkel" aria-label="Gjenopprettingsnøkkel">{nokkel.split('-').map((g, i) => <span key={i}>{g}</span>)}</div>
      <div class="laas-rad">
        <button type="button" class="knapp" onClick={() => void kopier()}><Icon name="copy" size={17} /> Kopier</button>
        <button type="button" class="knapp" onClick={lastNed}><Icon name="download" size={17} /> Last ned</button>
      </div>
      <button class="knapp gull bred" onClick={onFerdig} disabled={!tatt}>Jeg har tatt vare på nøkkelen</button>
      {!tatt && <p class="laas-liten">Kopier eller last ned nøkkelen først.</p>}
    </div>
  );
}

/** Lås en mappe (`e`), eller lag en ny låst mappe i `target`. */
export function LaasMappeArk({ e, target, onClose, onFerdig }: { e?: Entry; target?: string; onClose: () => void; onFerdig: (mappe: Entry) => void }) {
  const [navn, setNavn] = useState('Låst mappe');
  const [passord, setPassord] = useState('');
  const [igjen, setIgjen] = useState('');
  const [vis, setVis] = useState(false);
  const [forstar, setForstar] = useState(false);
  const [feil, setFeil] = useState<{ felt: 'navn' | 'passord' | 'igjen' | 'annet'; tekst: string } | null>(null);
  const [jobber, setJobber] = useState(false);
  const [ferdig, setFerdig] = useState<{ mappe: Entry; nokkel: string } | null>(null);

  const send = async (ev: Event) => {
    ev.preventDefault();
    setFeil(null);
    if (!e && !navn.trim()) return setFeil({ felt: 'navn', tekst: 'Gi mappa et navn' });
    if (passord.length < 8) return setFeil({ felt: 'passord', tekst: 'Passordet må være minst 8 tegn' });
    if (passord !== igjen) return setFeil({ felt: 'igjen', tekst: 'Passordene er ikke like' });
    setJobber(true);
    try {
      const body = e ? { id: e.id, passord } : { parent_id: target ?? 'root', name: navn.trim(), passord };
      const r = await api.post<{ mappe: Entry; gjenopprettingsnokkel: string }>('/api/laast', body);
      setFerdig({ mappe: r.mappe, nokkel: r.gjenopprettingsnokkel });
    } catch (err) {
      setFeil({ felt: 'annet', tekst: feilTekst(err, 'Fikk ikke kontakt med serveren') });
    } finally {
      setJobber(false);
    }
  };

  if (ferdig) {
    return (
      <Ark tittel="Ta vare på gjenopprettingsnøkkelen" onClose={() => onFerdig(ferdig.mappe)} emblem={<LaasEmblem />}>
        <Nokkelvisning navn={ferdig.mappe.name} nokkel={ferdig.nokkel} onFerdig={() => onFerdig(ferdig.mappe)} />
      </Ark>
    );
  }
  return (
    <Ark tittel={e ? `Lås «${e.name}»` : 'Ny låst mappe'} onClose={onClose}>
      <form class="laas-skjema" onSubmit={send}>
        <p class="laas-tekst">Mappa får sitt eget passord. Filene krypteres på serveren og kan bare åpnes når mappa er låst opp.</p>
        {!e && <Felt ikon="drive" label="Navn" value={navn} onInput={setNavn} autoFocus feil={feil?.felt === 'navn' ? feil.tekst : undefined} />}
        <Felt ikon="lock" label="Passord for mappa" type="password" value={passord} onInput={setPassord} autoFocus={Boolean(e)} autocomplete="new-password"
          feil={feil?.felt === 'passord' ? feil.tekst : undefined} vis={vis} onVis={() => setVis(!vis)} />
        <Felt ikon="lock" label="Gjenta passordet" type="password" value={igjen} onInput={setIgjen} autocomplete="new-password"
          feil={feil?.felt === 'igjen' ? feil.tekst : undefined} vis={vis} />
        <div class="laas-advarsel" role="note">
          <Icon name="info" size={18} />
          <div>
            <strong>Glemmer du passordet, kan ingen åpne filene.</strong> Heller ikke administratoren av serveren. Du får en
            gjenopprettingsnøkkel i neste steg. Ta vare på den.
          </div>
        </div>
        <ul class="laas-punkter">
          <li>Innholdet vises ikke i søk, Nylige, miniatyrer, synk, WebDAV eller Skjold Kontor.</li>
          <li>Låste mapper kan ikke deles.</li>
          <li>Mappa låses igjen etter 15 minutter uten aktivitet.</li>
        </ul>
        <label class="laas-sjekk">
          <input type="checkbox" checked={forstar} onChange={(ev) => setForstar((ev.target as HTMLInputElement).checked)} />
          <span>Jeg forstår at filene ikke kan gjenopprettes uten passordet eller nøkkelen.</span>
        </label>
        {feil?.felt === 'annet' && <span class="laas-feillinje" role="alert"><Icon name="info" size={15} /> {feil.tekst}</span>}
        <button class="knapp gull bred" disabled={!forstar || jobber}>{jobber ? <span class="spinner liten" /> : <Icon name="lock" size={18} />} {e ? 'Lås mappa' : 'Lag låst mappe'}</button>
      </form>
    </Ark>
  );
}

/** Endre passordet (med det gamle). Filene krypteres ikke på nytt. */
export function EndrePassordArk({ mappe, onClose }: { mappe: LaastInfo; onClose: () => void }) {
  const [gammelt, setGammelt] = useState('');
  const [nytt, setNytt] = useState('');
  const [igjen, setIgjen] = useState('');
  const [vis, setVis] = useState(false);
  const [feil, setFeil] = useState<{ felt: 'gammelt' | 'nytt' | 'igjen' | 'annet'; tekst: string } | null>(null);
  const [jobber, setJobber] = useState(false);
  const send = async (ev: Event) => {
    ev.preventDefault();
    setFeil(null);
    if (nytt.length < 8) return setFeil({ felt: 'nytt', tekst: 'Passordet må være minst 8 tegn' });
    if (nytt !== igjen) return setFeil({ felt: 'igjen', tekst: 'Passordene er ikke like' });
    setJobber(true);
    try {
      await api.put(`/api/laast/${encodeURIComponent(mappe.id)}/passord`, { passord: gammelt, nytt_passord: nytt });
      toast('Passordet er endret');
      onClose();
    } catch (e) {
      setFeil({ felt: e instanceof ApiError && e.status === 403 ? 'gammelt' : 'annet', tekst: e instanceof ApiError && e.status === 403 ? 'Feil passord' : feilTekst(e, 'Noe gikk galt') });
    } finally {
      setJobber(false);
    }
  };
  return (
    <Ark tittel={`Endre passord for «${mappe.name}»`} onClose={onClose}>
      <form class="laas-skjema" onSubmit={send}>
        <Felt ikon="lock" label="Nåværende passord" type="password" value={gammelt} onInput={setGammelt} autoFocus autocomplete="current-password"
          feil={feil?.felt === 'gammelt' ? feil.tekst : undefined} vis={vis} onVis={() => setVis(!vis)} />
        <Felt ikon="key" label="Nytt passord" type="password" value={nytt} onInput={setNytt} autocomplete="new-password" feil={feil?.felt === 'nytt' ? feil.tekst : undefined} vis={vis} />
        <Felt ikon="key" label="Gjenta det nye passordet" type="password" value={igjen} onInput={setIgjen} autocomplete="new-password" feil={feil?.felt === 'igjen' ? feil.tekst : undefined} vis={vis} />
        {feil?.felt === 'annet' && <span class="laas-feillinje" role="alert"><Icon name="info" size={15} /> {feil.tekst}</span>}
        <p class="laas-liten">Gjenopprettingsnøkkelen virker fortsatt.</p>
        <button class="knapp gull bred" disabled={!gammelt || !nytt || jobber}>Endre passord</button>
      </form>
    </Ark>
  );
}

/** Fjern låsen: filene dekrypteres og mappa blir vanlig. Krever passordet. */
export function FjernLaasArk({ mappe, onClose, onFerdig }: { mappe: LaastInfo; onClose: () => void; onFerdig: () => void }) {
  const [passord, setPassord] = useState('');
  const [feil, setFeil] = useState('');
  const [jobber, setJobber] = useState(false);
  const send = async (ev: Event) => {
    ev.preventDefault();
    setJobber(true);
    setFeil('');
    try {
      await api.del(`/api/laast/${encodeURIComponent(mappe.id)}`, { passord });
      toast(`«${mappe.name}» er ikke låst lenger`);
      onFerdig();
    } catch (e) {
      setFeil(e instanceof ApiError && e.status === 403 ? 'Feil passord' : feilTekst(e, 'Noe gikk galt'));
    } finally {
      setJobber(false);
    }
  };
  return (
    <Ark tittel={`Fjern låsen på «${mappe.name}»`} onClose={onClose} emblem={<LaasEmblem apen />}>
      <form class="laas-skjema" onSubmit={send}>
        <p class="laas-tekst">Filene dekrypteres og mappa blir en vanlig mappe igjen. Den kommer med i søk, synk og deling.</p>
        <Felt ikon="lock" label="Passordet til mappa" type="password" value={passord} onInput={setPassord} autoFocus autocomplete="current-password" feil={feil || undefined} />
        <button class="knapp bred" disabled={!passord || jobber}>Fjern låsen</button>
      </form>
    </Ark>
  );
}

/** I lista når mappa er låst (svar 423): stor lås og «Lås opp». */
export function LaastPanel({ mappe, onLaasOpp }: { mappe: LaastInfo; onLaasOpp: () => void }) {
  return (
    <div class="tomt laast-panel">
      <LaasEmblem size={96} />
      <h2>«{mappe.name}» er låst</h2>
      <p class="dempet">Filene er kryptert. Lås opp med passordet til mappa for å se dem.</p>
      <button class="knapp gull" onClick={onLaasOpp}><Icon name="unlock" size={18} /> Lås opp</button>
    </div>
  );
}

/** Låste mapper og om de er låst opp i denne økten. */
export async function hentLaaste(): Promise<LaastStatus[]> {
  return (await api.get<{ mapper: LaastStatus[] }>('/api/laast')).mapper;
}

/** Linja øverst i en opplåst mappe: tiden som er igjen og «Lås nå». */
export function LaastLinje({ path, tick, onLast, onEndre, onFjern }: { path: string; tick: number; onLast: () => void; onEndre: (m: LaastInfo) => void; onFjern: (m: LaastInfo) => void }) {
  const [m, setM] = useState<LaastStatus | null>(null);
  const [nå, setNå] = useState(Date.now());
  useEffect(() => {
    void hentLaaste().then((l) => setM(l.find((x) => path === x.path || path.startsWith(`${x.path}/`)) ?? null)).catch(() => setM(null));
  }, [path, tick]);
  useEffect(() => {
    const t = setInterval(() => setNå(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);
  if (!m || !m.apen) return null;
  const min = m.utloper_at ? Math.max(1, Math.round((m.utloper_at - nå) / 60_000)) : m.minutter;
  return (
    <div class="laast-linje" role="status">
      <LaasEmblem size={22} apen />
      <span><strong>Låst opp.</strong> Låses igjen om {min} min uten aktivitet.</span>
      <span class="laast-linje-knapper">
        <button class="lenkeknapp" onClick={() => onEndre(m)}>Endre passord</button>
        <button class="lenkeknapp" onClick={() => onFjern(m)}>Fjern lås</button>
        <button class="knapp liten gull" onClick={() => void api.post(`/api/laast/${encodeURIComponent(m.id)}/laas`).then(() => { toast(`«${m.name}» er låst`); onLast(); })}>
          <Icon name="lock" size={15} /> Lås nå
        </button>
      </span>
    </div>
  );
}
