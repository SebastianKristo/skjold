// Felles byggeklosser for konto-sidene: sidehode, statuskort, kort, rader, piller, måler, «⋯»-meny og tabell.
// Samme mønster som Administrasjon i Skjold Drive: statuskort øverst, kort med én hovedhandling, rader med ikon,
// status og én linje, og tabeller med søk. Stilene ligger i konto.css (k-…). Gull brukes bare til hovedhandlingen.
import { render, type ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';

/** Overskrift for en side, med valgfri undertekst og handlinger til høyre. */
export function Sidehode({ tittel, under, children }: { tittel: string; under?: ComponentChildren; children?: ComponentChildren }) {
  return (
    <div class="k-hode">
      <div style="flex:1;min-width:220px"><h1>{tittel}</h1>{under && <p>{under}</p>}</div>
      {children && <div class="k-handl">{children}</div>}
    </div>);
}

/** Ikon (SVG-sti, 24 × 24). */
export function Ik({ d, px = 20, farge = 'currentColor' }: { d: string; px?: number; farge?: string }) {
  return <svg width={px} height={px} viewBox="0 0 24 24" fill="none" stroke={farge} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={d} /></svg>;
}

/** Flis med ikon foran rader, som i Drive: myk bakgrunn i tonen. */
export function Logo({ d, tone = 'gull', bilde }: { d?: string; tone?: Tone; bilde?: string }) {
  if (bilde) return <img class="k-logo" src={bilde} alt="" />;
  return <span class={'k-logo ' + tone}>{d && <Ik d={d} px={18} />}</span>;
}

export type Tone = 'gull' | 'gronn' | 'rod' | 'demp' | 'bla';

/** Liten pille i Plex Mono: rolle, grense, status. */
export function Pille({ tone = 'demp', children, title }: { tone?: Tone; children: ComponentChildren; title?: string }) {
  return <span class={'k-pille ' + tone} title={title}>{children}</span>;
}

/** Prikk og ord i Plex Mono: PÅ, AV, PÅ NETT … */
export function Status({ pa, tekst, tone }: { pa: boolean; tekst?: string; tone?: Tone }) {
  return <span class={'k-status ' + (tone || (pa ? 'gronn' : 'demp'))}><i />{tekst || (pa ? 'PÅ' : 'AV')}</span>;
}

/** «?» med forklaringen som verktøytips, i stedet for lange tekster. */
export function Hjelp({ tekst }: { tekst: string }) {
  return <span class="k-hjelp" tabIndex={0} role="note" aria-label={tekst} title={tekst}>?</span>;
}

/** Måler 0–1. */
export function Maler({ andel, tone = 'gull' }: { andel: number; tone?: Tone }) {
  return <span class={'k-maler ' + tone}><i style={`width:${Math.max(0, Math.min(1, andel)) * 100}%`} /></span>;
}

/** Statuskort øverst på en side: liten etikett, stor verdi, én linje og valgfri måler. */
export function Statuskort({ etikett, verdi, under, tone, maler, onClick }: { etikett: string; verdi: ComponentChildren; under?: ComponentChildren; tone?: Tone; maler?: number; onClick?: () => void }) {
  const innhold = <>
    <span class="k-stat-e">{tone && <i class={tone} />}{etikett}</span>
    <b class="k-stat-v">{verdi}</b>
    {under && <span class="k-stat-u">{under}</span>}
    {maler !== undefined && <Maler andel={maler} tone={tone === 'rod' ? 'rod' : 'gull'} />}
  </>;
  return onClick ? <button class="k-stat" onClick={onClick}>{innhold}</button> : <div class="k-stat">{innhold}</div>;
}
export function Statuser({ children }: { children: ComponentChildren }) { return <div class="k-statuser">{children}</div>; }

/** Kort med tittel, valgfritt antall og handlinger (søk, knapper) i hodet. */
export function Kort({ tittel, antall, hjelp, handl, children, fare = false, id, tett = false }: { tittel?: ComponentChildren; antall?: number; hjelp?: string; handl?: ComponentChildren; children?: ComponentChildren; fare?: boolean; id?: string; tett?: boolean }) {
  return (
    <section class={'k-kort' + (fare ? ' fare' : '') + (tett ? ' tett' : '')} id={id}>
      {(tittel || handl) && <header class="k-kort-h">
        {tittel && <h2>{tittel}{antall !== undefined && <span class="k-antall">{antall}</span>}{hjelp && <Hjelp tekst={hjelp} />}</h2>}
        {handl && <div class="k-handl">{handl}</div>}
      </header>}
      {children}
    </section>);
}

/** Rad: ikon, tittel med status, én linje og handlingene til høyre. `under` vises under raden (skjema o.l.). */
export function Rad({ ikon, tittel, status, linje, hjelp, children, under, onClick, dempet = false }: { ikon?: ComponentChildren; tittel: ComponentChildren; status?: ComponentChildren; linje?: ComponentChildren; hjelp?: string; children?: ComponentChildren; under?: ComponentChildren; onClick?: () => void; dempet?: boolean }) {
  const kropp = <>
    {ikon}
    <span class="k-rad-t">
      <span class="k-rad-n"><b>{tittel}</b>{hjelp && <Hjelp tekst={hjelp} />}{status}</span>
      {linje && <span class="k-rad-l">{linje}</span>}
    </span>
  </>;
  return (
    <div class={'k-rad' + (dempet ? ' dempet' : '')}>
      <div class="k-rad-i">
        {onClick ? <button class="k-rad-k" onClick={onClick}>{kropp}<span class="k-pil">›</span></button> : kropp}
        {children && <span class="k-handl">{children}</span>}
      </div>
      {under && <div class="k-rad-u">{under}</div>}
    </div>);
}

/** Enkel rad i iOS-stil: etikett til venstre, verdi og handling til høyre. */
export function Felt({ etikett, children, handl }: { etikett: string; children: ComponentChildren; handl?: ComponentChildren }) {
  return <div class="k-felt-rad"><span class="k-felt-e">{etikett}</span><span class="k-felt-v">{children}</span>{handl && <span class="k-handl">{handl}</span>}</div>;
}

export interface Valg { tekst: string; gjor?: () => void; fare?: boolean; av?: boolean; overskrift?: boolean; skille?: boolean; ik?: string }
/** «⋯»-meny. Lukkes ved klikk utenfor eller Esc. */
export function Prikkmeny({ valg, tittel = 'Flere valg', av = false }: { valg: Valg[]; tittel?: string; av?: boolean }) {
  const [apen, setApen] = useState(false), ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!apen) return;
    const ut = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setApen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setApen(false); };
    document.addEventListener('pointerdown', ut); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', ut); document.removeEventListener('keydown', esc); };
  }, [apen]);
  return (
    <span class="k-prikk" ref={ref}>
      <button class="k-knapp ikon" title={tittel} aria-label={tittel} aria-expanded={apen} disabled={av} onClick={() => setApen(!apen)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" /></svg></button>
      {apen && <span class="k-meny-p" role="menu">{valg.map((v, i) => v.overskrift
        ? <span key={i} class="k-meny-o">{v.tekst}</span>
        : <button key={i} role="menuitem" disabled={v.av} class={(v.fare ? 'fare' : '') + (v.skille ? ' skille' : '')} onClick={() => { setApen(false); v.gjor?.(); }}>
          {v.ik && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={v.ik} /></svg>}<span>{v.tekst}</span></button>)}</span>}
    </span>);
}

/** Søkefelt i kort-hodet. */
export function Sok({ verdi, endre, plass }: { verdi: string; endre: (v: string) => void; plass: string }) {
  return (
    <label class="k-sok"><Ik d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4" px={16} />
      <input value={verdi} onInput={(e) => endre(e.currentTarget.value)} placeholder={plass} aria-label={plass} /></label>);
}

/**
 * Tabell: kolonnene er et CSS-grid (`mal`), så radene kan stables på mobil. Første kolonne er hovedkolonnen.
 * `kol` gir overskriftene; tom streng gir en tom overskrift (f.eks. over «⋯»).
 */
export function Tabell({ kol, mal, children, tom }: { kol: string[]; mal: string; children: ComponentChildren; tom?: ComponentChildren }) {
  const rader = Array.isArray(children) ? children.flat().filter(Boolean) : children ? [children] : [];
  return (
    <div class="k-tabell" style={`--mal:${mal}`} role="table">
      <div class="k-tr k-th" role="row">{kol.map((k, i) => <span key={i} role="columnheader">{k}</span>)}</div>
      {rader.length ? rader : tom && <div class="k-tom">{tom}</div>}
    </div>);
}
/** Én rad i tabellen. Cellene får en etikett (`data-e`) som vises når raden stables på mobil. */
export function Tr({ children, dempet = false }: { children: ComponentChildren; dempet?: boolean }) {
  return <div class={'k-tr' + (dempet ? ' dempet' : '')} role="row">{children}</div>;
}
export function Td({ children, e, kl = '' }: { children?: ComponentChildren; e?: string; kl?: string }) {
  return <span role="cell" class={'k-td ' + kl} data-e={e}>{children}</span>;
}

/** Filterknapper (chips). */
export function Filter<T extends string>({ valg, verdi, endre }: { valg: [T, string][]; verdi: T; endre: (v: T) => void }) {
  return <span class="k-filter">{valg.map(([id, n]) => <button key={id} class={verdi === id ? 'pa' : ''} aria-pressed={verdi === id} onClick={() => endre(id)}>{n}</button>)}</span>;
}

/** Ikoner som brukes flere steder (SVG-stier). */
export const IK = {
  hjem: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-5h4v5', person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  skjold: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', personer: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7.5M22 21a7 7 0 0 0-4.5-6.5',
  sky: 'M7 18h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6 9.5 4.25 4.25 0 0 0 7 18z', nokkel: 'M15 7a4 4 0 1 1-3.9 4.9L4 19v2h3v-2h2v-2h2l1.1-1.1A4 4 0 0 1 15 7zM16 10h.01',
  apper: 'M14 10a4 4 0 1 0-3.9 4.9L8 17v3h3v-2h2l1.2-1.2A4 4 0 0 0 14 10zM15.5 8.5h.01', data: 'M4 6h16v12H4zM4 10h16', post: 'M4 6h16v12H4zM4 7l8 6 8-6',
  passord: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4M12 15v2', kodeapp: 'M7 3h10a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM9 9h6M9 13h6M11 18h2',
  bjelle: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0', telefon: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2',
  skjerm: 'M3 5h18v11H3zM8 20h8M12 16v4', server: 'M4 5h16v5H4zM4 14h16v5H4zM7 7.5h.01M7 16.5h.01', last: 'M12 4v12M7 11l5 5 5-5M5 20h14',
  soppel: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', eske: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
  kalender: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  familie: 'M8 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20a6 6 0 0 1 12 0M10 20a6 6 0 0 1 12 0', bilde: 'M4 5h16v14H4zM4 15l4-4 4 4 3-3 5 5M15 9.5h.01',
};

/**
 * Spør om en tekst i en Skjold-dialog i stedet for nettleserens prompt(). Gir teksten, eller null ved Avbryt/Esc.
 * `kun`: bare vis verdien (med kopier-knapp), uten skrivefelt. `krav`: OK er av til feltet er nøyaktig denne teksten.
 */
export function spor(o: { tittel: string; tekst?: string; verdi?: string; plass?: string; knapp?: string; fare?: boolean; kun?: boolean; krav?: string }): Promise<string | null> {
  return new Promise((ferdig) => {
    const rot = document.createElement('div');
    document.body.appendChild(rot);
    const lukk = (v: string | null) => { render(null, rot); rot.remove(); ferdig(v); };
    render(<SporDialog o={o} lukk={lukk} />, rot);
  });
}
function SporDialog({ o, lukk }: { o: Parameters<typeof spor>[0]; lukk: (v: string | null) => void }) {
  const [v, setV] = useState(o.verdi ?? '');
  const felt = useRef<HTMLInputElement>(null);
  useEffect(() => {
    felt.current?.focus(); felt.current?.select();
    const tast = (e: KeyboardEvent) => { if (e.key === 'Escape') lukk(null); };
    addEventListener('keydown', tast); return () => removeEventListener('keydown', tast);
  }, []);
  const kanOk = o.krav ? v.trim() === o.krav : true;
  const ok = () => { if (kanOk) lukk(o.kun ? (o.verdi ?? '') : v); };
  return (
    <div class="k-spor-bak" onClick={(e) => { if (e.target === e.currentTarget) lukk(null); }}>
      <form class="k-spor" role="dialog" aria-modal="true" aria-label={o.tittel} onSubmit={(e) => { e.preventDefault(); ok(); }}>
        <b class="k-spor-t">{o.tittel}</b>
        {o.tekst && <span class="k-spor-l">{o.tekst}</span>}
        {o.kun
          ? <div class="k-spor-kun"><span class="mono">{o.verdi}</span><button type="button" class="k-knapp liten" onClick={() => { void navigator.clipboard?.writeText(o.verdi ?? ''); }}>Kopier</button></div>
          : <input ref={felt} class="k-felt" value={v} placeholder={o.plass} onInput={(e) => setV(e.currentTarget.value)} autocomplete="off" spellcheck={false} />}
        <div class="k-spor-k">
          {!o.kun && <button type="button" class="k-knapp" onClick={() => lukk(null)}>Avbryt</button>}
          <button type="submit" class={'k-knapp ' + (o.fare ? 'fare fylt' : 'gull')} disabled={!kanOk}>{o.knapp ?? 'OK'}</button>
        </div>
      </form>
    </div>);
}
