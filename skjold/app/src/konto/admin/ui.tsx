// Byggeklossene i Administrasjon: egne ikoner, statusmerker, tabell (filter, sortering, kolonnevalg, sider), detaljpanel,
// bekreftelse (farlige handlinger krever at du skriver navnet), tomme tilstander og lastetilstander.
import type { ComponentChildren, VNode } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Tone } from './api';

/** Egne strektegnede ikoner, 24 × 24. */
export const IK = {
  oversikt: 'M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-4H4zM14 7h6V4h-6z',
  brukere: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18.5 14.5A6.5 6.5 0 0 1 21.5 20',
  hjem: 'M3.5 11 12 4l8.5 7M6 9.5V20h12V9.5M10 20v-5h4v5',
  enheter: 'M7 3.5h10v17H7zM10 6.5h4M12 17.5h.01M9.5 10.5h5v4h-5z',
  tjenester: 'M4 5h16v5H4zM4 14h16v5H4zM7.5 7.5h.01M7.5 16.5h.01M11 7.5h6M11 16.5h6',
  sikkerhet: 'M12 3 19.5 6v5.5c0 4.6-3.2 8-7.5 9.5-4.3-1.5-7.5-4.9-7.5-9.5V6zM9 12l2 2 4-4',
  logg: 'M6 3.5h9l3 3V20.5H6zM9 9h6M9 12.5h6M9 16h4',
  vedlikehold: 'M14.5 6.5a4 4 0 0 0-5.2 5.2L4 17v3h3l5.3-5.3a4 4 0 0 0 5.2-5.2l-2.5 2.5-2.5-.5-.5-2.5z',
  innstillinger: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
  sok: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20',
  lukk: 'M6 6l12 12M18 6 6 18',
  meny: 'M4 7h16M4 12h16M4 17h16',
  kolonner: 'M4 5h16v14H4zM9.5 5v14M14.5 5v14',
  sol: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4',
  mane: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
  auto: 'M12 3.5a8.5 8.5 0 1 0 0 17zM12 3.5a8.5 8.5 0 0 1 0 17',
  pil: 'M9 6l6 6-6 6',
  opp: 'M7 14l5-5 5 5',
  ned: 'M7 10l5 5 5-5',
  varsel: 'M12 4 21 19.5H3zM12 10v4M12 17h.01',
  ok: 'M5 12.5l4.5 4.5L19 7.5',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01',
  ut: 'M14 4h6v6M20 4l-8 8M18 14v6H4V6h6',
  oppdater: 'M20 11.5A8 8 0 0 0 5.5 7M4 12.5A8 8 0 0 0 18.5 17M5 3.5V7.5h4M19 20.5v-4h-4',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0',
  nokkel: 'M14.5 9.5a4 4 0 1 1-3.9 4.9L4 21H2.5v-2.5l1.5-1.5h2v-2h2l1.5-1.5',
  tilbake: 'M15 6l-6 6 6 6',
  verden: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3.6 9h16.8M3.6 15h16.8M12 3c-2.4 2.5-3.6 5.5-3.6 9s1.2 6.5 3.6 9M12 3c2.4 2.5 3.6 5.5 3.6 9s-1.2 6.5-3.6 9',
  sted: 'M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  ny: 'M5.5 21V4M5.5 4.5h12l-2.5 4 2.5 4h-12',
  pluss: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  nullstill: 'M4 4.5V9h4.5M4.7 9A8 8 0 1 1 4 13',
  puls: 'M3 12h4l2.5-6 4 12 2.5-6H21',
  post: 'M3.5 6h17v12h-17zM3.5 6.5 12 13l8.5-6.5',
  last: 'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14',
  soppel: 'M4.5 7h15M10 7V4.5h4V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5',
  megafon: 'M4 10v4h3l7 4V6L7 10zM17.5 9.5a3.5 3.5 0 0 1 0 5',
} as const;
export type IkonNavn = keyof typeof IK;

export function Ikon({ n, px = 18, sw = 1.7 }: { n: IkonNavn; px?: number; sw?: number }) {
  return <svg width={px} height={px} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={sw} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={IK[n]} /></svg>;
}

/** Skjold-merket: fem stolper, den midterste i gull. */
export function Merke({ k = 0.8 }: { k?: number }) {
  return <span style={`display:flex;gap:${3.3 * k}px;align-items:flex-start;height:${28 * k}px`} aria-hidden="true">{[14.7, 22, 28, 22, 14.7].map((h, i) => <i key={i} style={`width:${4.5 * k}px;height:${h * k}px;border-radius:${2.3 * k}px;background:${i === 2 ? 'var(--vh-gull2)' : 'var(--vh-tekst)'}`} />)}</span>;
}

/** Tydelig statusmerke med prikk. */
export function Status({ t = 'noytral', children }: { t?: Tone; children: ComponentChildren }) {
  return <span class={'vh-merke-s ' + (t === 'noytral' ? '' : t)}><i />{children}</span>;
}

export function Ava({ epost, bilde, px = 28 }: { epost: string; bilde?: string; px?: number }) {
  const ok = bilde && /^data:image\/(jpeg|png|webp);base64,/.test(bilde);
  const st = `width:${px}px;height:${px}px;border-radius:${px / 2}px`;
  return ok ? <img src={bilde} alt="" class="vh-ava" style={st} /> : <span class="vh-ava" style={st + `;font-size:${px * 0.42}px`} aria-hidden="true">{(epost[0] || '?').toUpperCase()}</span>;
}
export function Person({ epost, bilde, under }: { epost: string; bilde?: string; under?: ComponentChildren }) {
  return <span class="vh-person"><Ava epost={epost} bilde={bilde} /><span>{epost}{under && <><br /><span class="vh-liten">{under}</span></>}</span></span>;
}

export function Tom({ ik = 'info', tittel, children }: { ik?: IkonNavn; tittel: string; children?: ComponentChildren }) {
  return <div class="vh-tom"><span class="ik"><Ikon n={ik} px={24} /></span><b>{tittel}</b>{children && <span style="max-width:420px">{children}</span>}</div>;
}
export function Laster({ rader = 4 }: { rader?: number }) {
  return <div style="display:flex;flex-direction:column;gap:12px;padding:6px 0" aria-busy="true" aria-label="Laster">{Array.from({ length: rader }, (_, i) => <div key={i} class="vh-skjelett" style={`width:${90 - (i % 3) * 18}%`} />)}</div>;
}

// ---------- lagring per nettleser (kolonnevalg, sidestørrelse, tema) ----------
export function lesLokal<T>(n: string, std: T): T { try { const v = localStorage.getItem('skjold-admin:' + n); return v ? (JSON.parse(v) as T) : std; } catch { return std; } }
export function skrivLokal(n: string, v: unknown) { try { localStorage.setItem('skjold-admin:' + n, JSON.stringify(v)); } catch { /* privat modus */ } }

// ---------- tabell ----------
export interface Kolonne<T> { id: string; navn: string; vis: (x: T) => ComponentChildren; sort?: (x: T) => string | number; skjult?: boolean; mono?: boolean; bredde?: string }
export interface Filter<T> { id: string; navn: string; valg: [string, string][]; test: (x: T, v: string) => boolean }

export function Tabell<T>({ id, rader, kolonner, nokkel, sokTekst, filtre = [], klikk, valgt, tom, sokeord = '', ekstra, storrelse = 25 }: {
  id: string; rader: T[] | null; kolonner: Kolonne<T>[]; nokkel: (x: T) => string; sokTekst?: (x: T) => string; filtre?: Filter<T>[];
  klikk?: (x: T) => void; valgt?: string | null; tom?: VNode; sokeord?: string; ekstra?: ComponentChildren; storrelse?: number;
}) {
  const [q, setQ] = useState(sokeord);
  const [fv, setFv] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<{ k: string; ned: boolean } | null>(null);
  const [vis, setVis] = useState<string[]>(() => lesLokal('kol:' + id, kolonner.filter((k) => !k.skjult).map((k) => k.id)));
  const [per, setPer] = useState<number>(() => lesLokal('per', storrelse));
  const [side, setSide] = useState(0);
  const [kolMeny, setKolMeny] = useState(false);
  const menyRef = useRef<HTMLDivElement>(null);
  useEffect(() => setQ(sokeord), [sokeord]);
  useEffect(() => setSide(0), [q, fv, per, rader?.length]);
  useEffect(() => {
    if (!kolMeny) return;
    const lukk = (e: MouseEvent) => { if (!menyRef.current?.contains(e.target as Node)) setKolMeny(false); };
    document.addEventListener('mousedown', lukk);
    return () => document.removeEventListener('mousedown', lukk);
  }, [kolMeny]);
  const synlige = kolonner.filter((k) => vis.includes(k.id));
  const ut = useMemo(() => {
    if (!rader) return null;
    const ord = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let r = rader.filter((x) => (!ord.length || !sokTekst || ord.every((o) => sokTekst(x).toLowerCase().includes(o))) && filtre.every((f) => !fv[f.id] || f.test(x, fv[f.id]!)));
    const k = sort && kolonner.find((x) => x.id === sort.k);
    if (k?.sort) {
      const s = k.sort, retning = sort!.ned ? -1 : 1;
      r = [...r].sort((a, b) => { const x = s(a), y = s(b); return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'nb')) * retning; });
    }
    return r;
  }, [rader, q, fv, sort, kolonner, filtre, sokTekst]);
  const antall = ut?.length ?? 0, sider = Math.max(1, Math.ceil(antall / per)), s = Math.min(side, sider - 1);
  const vist = ut ? ut.slice(s * per, s * per + per) : null;
  const byttKol = (kid: string) => { const n = vis.includes(kid) ? vis.filter((x) => x !== kid) : kolonner.map((k) => k.id).filter((x) => x === kid || vis.includes(x)); if (!n.length) return; setVis(n); skrivLokal('kol:' + id, n); };
  return (
    <div style="display:flex;flex-direction:column;gap:10px;min-width:0">
      <div class="vh-tab-verktoy">
        {sokTekst && <input class="vh-felt" type="search" value={q} onInput={(e) => setQ(e.currentTarget.value)} placeholder="Filtrer …" aria-label="Filtrer tabellen" />}
        {filtre.map((f) => <select key={f.id} class="vh-felt" value={fv[f.id] || ''} onChange={(e) => setFv({ ...fv, [f.id]: e.currentTarget.value })} aria-label={f.navn}>
          <option value="">{f.navn}: alle</option>{f.valg.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>)}
        {ekstra}
        <div class="vh-ned" ref={menyRef} style="margin-left:auto">
          <button class="vh-knapp" onClick={() => setKolMeny(!kolMeny)} aria-expanded={kolMeny} aria-haspopup="true"><Ikon n="kolonner" px={16} />Kolonner</button>
          {kolMeny && <div class="vh-ned-liste" role="menu">{kolonner.map((k) => <label key={k.id}><input type="checkbox" checked={vis.includes(k.id)} onChange={() => byttKol(k.id)} />{k.navn}</label>)}</div>}
        </div>
      </div>
      <div class="vh-tab-ramme">
        <table class="vh-tab">
          <thead><tr>{synlige.map((k) => (
            <th key={k.id} style={k.bredde ? 'width:' + k.bredde : ''} aria-sort={sort?.k === k.id ? (sort.ned ? 'descending' : 'ascending') : undefined}>
              {k.sort ? <button onClick={() => setSort(sort?.k === k.id ? (sort.ned ? null : { k: k.id, ned: true }) : { k: k.id, ned: false })}>{k.navn}
                {sort?.k === k.id && <Ikon n={sort.ned ? 'ned' : 'opp'} px={13} sw={2} />}</button> : <span class="ikke-sort">{k.navn}</span>}
            </th>))}</tr></thead>
          <tbody>
            {!vist && Array.from({ length: 6 }, (_, i) => <tr key={i}>{synlige.map((k) => <td key={k.id}><div class="vh-skjelett" style={`width:${50 + ((i * 7 + k.id.length * 13) % 45)}%`} /></td>)}</tr>)}
            {vist && vist.map((x) => { const n = nokkel(x); return (
              <tr key={n} class={klikk ? 'klikk' : ''} aria-selected={valgt === n} tabIndex={klikk ? 0 : undefined}
                onClick={klikk ? () => klikk(x) : undefined} onKeyDown={klikk ? (e) => { if (e.key === 'Enter') klikk(x); } : undefined}>
                {synlige.map((k) => <td key={k.id} class={k.mono ? 'mono' : ''}>{k.vis(x)}</td>)}
              </tr>); })}
          </tbody>
        </table>
        {vist && !vist.length && (tom && !(rader && rader.length) ? tom : <Tom ik="sok" tittel="Ingen treff">Prøv et annet ord eller fjern filtrene.</Tom>)}
      </div>
      {ut && antall > 0 && <div class="vh-tab-bunn">
        <span>Viser {s * per + 1}–{Math.min(antall, s * per + per)} av {antall}{rader && antall !== rader.length ? ` (filtrert fra ${rader.length})` : ''}</span>
        <span class="h">
          <select class="vh-felt" style="height:30px" value={per} onChange={(e) => { const n = Number(e.currentTarget.value); setPer(n); skrivLokal('per', n); }} aria-label="Rader per side">
            {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n} per side</option>)}</select>
          <button class="vh-knapp liten" disabled={s === 0} onClick={() => setSide(s - 1)} aria-label="Forrige side"><Ikon n="tilbake" px={14} /></button>
          <span class="mono">{s + 1} / {sider}</span>
          <button class="vh-knapp liten" disabled={s >= sider - 1} onClick={() => setSide(s + 1)} aria-label="Neste side"><Ikon n="pil" px={14} /></button>
        </span>
      </div>}
    </div>);
}

// ---------- detaljpanel ----------
export function Panel({ tittel, under, lukk, children, handlinger }: { tittel: ComponentChildren; under?: ComponentChildren; lukk: () => void; children: ComponentChildren; handlinger?: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.vh-dialog-slor')) lukk(); };
    document.addEventListener('keydown', esc);
    ref.current?.focus();
    return () => document.removeEventListener('keydown', esc);
  }, []);
  return (<>
    <div class="vh-panel-slor" onClick={lukk} />
    <aside class="vh-panel" role="dialog" aria-modal="true" tabIndex={-1} ref={ref}>
      <div class="vh-panel-topp">
        <div style="flex:1;min-width:0"><h2>{tittel}</h2>{under && <div class="vh-liten" style="margin-top:4px">{under}</div>}</div>
        <button class="vh-ikonknapp" onClick={lukk} aria-label="Lukk"><Ikon n="lukk" /></button>
      </div>
      <div class="vh-panel-innhold">{handlinger && <div class="vh-panel-handl">{handlinger}</div>}{children}</div>
    </aside></>);
}

// ---------- bekreftelse ----------
export interface BekreftValg { tittel: string; tekst: ComponentChildren; knapp: string; farlig?: boolean; skrivNavn?: string }
let visBekreft: ((v: BekreftValg & { svar: (ok: boolean) => void }) => void) | null = null;
/** Spør før en handling. Farlige handlinger med skrivNavn krever at navnet skrives inn. */
export function bekreft(v: BekreftValg): Promise<boolean> {
  return new Promise((svar) => { if (visBekreft) visBekreft({ ...v, svar }); else svar(window.confirm(v.tittel)); });
}
export function BekreftVert() {
  const [v, setV] = useState<(BekreftValg & { svar: (ok: boolean) => void }) | null>(null);
  const [skrevet, setSkrevet] = useState('');
  useEffect(() => { visBekreft = (x) => { setSkrevet(''); setV(x); }; return () => { visBekreft = null; }; }, []);
  useEffect(() => {
    if (!v) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); v.svar(false); setV(null); } };
    document.addEventListener('keydown', esc, true);
    return () => document.removeEventListener('keydown', esc, true);
  }, [v]);
  if (!v) return null;
  const ok = !v.skrivNavn || skrevet.trim() === v.skrivNavn;
  const ferdig = (svar: boolean) => { v.svar(svar); setV(null); };
  return (
    <div class="vh-dialog-slor" onClick={(e) => { if (e.target === e.currentTarget) ferdig(false); }}>
      <div class="vh-dialog" role="alertdialog" aria-modal="true" aria-labelledby="vh-bekreft-t">
        <h2 id="vh-bekreft-t" style={v.farlig ? 'color:var(--vh-feil)' : ''}>{v.tittel}</h2>
        <p>{v.tekst}</p>
        {v.skrivNavn && <label style="display:flex;flex-direction:column;gap:6px;font-size:13px">
          <span>Skriv <b class="mono">{v.skrivNavn}</b> for å bekrefte</span>
          <input class="vh-felt" value={skrevet} onInput={(e) => setSkrevet(e.currentTarget.value)} autoFocus autoComplete="off" spellcheck={false}
            onKeyDown={(e) => { if (e.key === 'Enter' && ok) ferdig(true); }} />
        </label>}
        <div class="r">
          <button class="vh-knapp" onClick={() => ferdig(false)}>Avbryt</button>
          <button class={'vh-knapp prim' + (v.farlig ? ' fare' : '')} disabled={!ok} onClick={() => ferdig(true)} autoFocus={!v.skrivNavn}>{v.knapp}</button>
        </div>
      </div>
    </div>);
}

/** Last ned en tabell som CSV (semikolon, så Excel og Numbers på norsk åpner den riktig). */
export function lastNedCsv(filnavn: string, rader: (string | number | null | undefined)[][]) {
  const tekst = '\ufeff' + rader.map((r) => r.map((x) => '"' + String(x ?? '').replace(/"/g, '""') + '"').join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([tekst], { type: 'text/csv;charset=utf-8' }));
  a.download = filnavn; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
