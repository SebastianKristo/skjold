// «Sett inn»-menyen, kommandopaletten (⌘K) og dialogene til de visuelle verktøyene.
// Verktøyene lager LaTeX (packages/core/src/verktoy) og setter den inn som en blokk via broen i App.js (window.__skriv).
// Modellen lagres i en kommentarlinje i blokken, så «Rediger med verktøy» åpner den igjen.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { VERKTØY, lesMerke, verktøyBlokk, verktøyLatex, pakkerFor } from '@kobling/core/verktoy';
import './verktoy.css';
import { Sannhet, nySannhet } from './Sannhet';
import { Karnaugh, nyKarnaugh } from './Karnaugh';
import { Krets, nyKrets } from './Krets';
import { Diagram, nyDiagram } from './Diagram';
import { Plott, nyPlott } from './Plott';
import { Tabell, nyTabell } from './Tabell';
import { Formel, nyFormel, Kjemi, nyKjemi, Enhet, nyEnhet } from './Formel';

type Bro = {
  aktiv: () => any;
  harDokument: () => boolean;
  settInn: (blokk: any, pakker: string[], hist?: string) => string;
  oppdater: (id: string, blokk: any, pakker: string[], hist?: string) => string;
  kommandoer?: () => { label: string; title?: string; onClick: () => void }[];
};
const bro = (): Bro | undefined => (window as any).__skriv;

export type VerktoyProps<M> = { modell: M; sett: (m: M) => void };
const DEL: Record<string, { Komp: React.ComponentType<VerktoyProps<any>>; ny: () => any; bred?: boolean }> = {
  sannhet: { Komp: Sannhet, ny: nySannhet },
  karnaugh: { Komp: Karnaugh, ny: nyKarnaugh },
  krets: { Komp: Krets, ny: nyKrets, bred: true },
  diagram: { Komp: Diagram, ny: nyDiagram, bred: true },
  plott: { Komp: Plott, ny: nyPlott },
  tabell: { Komp: Tabell, ny: nyTabell },
  formel: { Komp: Formel, ny: nyFormel },
  kjemi: { Komp: Kjemi, ny: nyKjemi },
  enhet: { Komp: Enhet, ny: nyEnhet }
};

type Apen = { art: string; modell: any; bid?: string };

/** Verktøyet som laget den valgte blokken (eller formelen i en likningsblokk). */
function iValgt(): Apen | null {
  const b = bro()?.aktiv();
  if (!b) return null;
  if (b.type === 'raw') {
    const m = lesMerke(b.src || '');
    if (m && DEL[m.art]) return { art: m.art, modell: m.modell, bid: b.id };
  }
  if (b.type === 'eq') return { art: 'formel', modell: { src: b.src || '', etikett: b.label || '' }, bid: b.id };
  return null;
}

const temaNå = () => (document.querySelector('[data-theme]') as HTMLElement | null)?.dataset.theme === 'dark' ? 'dark' : 'light';

function Palett({ modus, lukk, velg }: { modus: 'meny' | 'palett'; lukk: () => void; velg: (art: string, rediger?: Apen) => void }) {
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const inp = useRef<HTMLInputElement>(null);
  const valgt = useMemo(iValgt, []);
  useEffect(() => { inp.current?.focus(); }, []);
  type Rad = { gruppe: string; ikon: string; navn: string; om?: string; kjor: () => void };
  const rader: Rad[] = useMemo(() => {
    const r: Rad[] = [];
    if (valgt) {
      const v = VERKTØY.find(x => x.art === valgt.art);
      r.push({ gruppe: 'Valgt blokk', ikon: '✎', navn: `Rediger med ${v?.navn.toLowerCase() || 'verktøyet'}`, om: 'Åpne blokken i verktøyet som laget den', kjor: () => velg(valgt.art, valgt) });
    }
    for (const v of VERKTØY) r.push({ gruppe: 'Visuelle verktøy', ikon: v.ikon, navn: v.navn, om: v.om, kjor: () => velg(v.art) });
    if (modus === 'palett')
      for (const k of bro()?.kommandoer?.() || []) {
        if (/Verktøy/.test(k.label)) continue;
        const [ikon, ...navn] = k.label.replace(/ ▾$/, '').split(' ');
        r.push({ gruppe: 'Sett inn', ikon, navn: navn.join(' ') || ikon, om: k.title, kjor: () => { lukk(); k.onClick(); } });
      }
    return r;
  }, [valgt, modus]);
  const ord = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const treff = rader.filter(r => {
    const tekst = `${r.navn} ${r.om || ''} ${VERKTØY.find(v => v.navn === r.navn)?.sok || ''}`.toLowerCase();
    return ord.every(o => tekst.includes(o));
  });
  const sikker = Math.min(i, Math.max(0, treff.length - 1));
  const tast = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setI(Math.min(treff.length - 1, sikker + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setI(Math.max(0, sikker - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); treff[sikker]?.kjor(); }
    else if (e.key === 'Escape') { e.preventDefault(); lukk(); }
  };
  let forrige = '';
  return (
    <div className="sv-glass sv-palett" role="dialog" aria-label={modus === 'meny' ? 'Sett inn' : 'Kommandopalett'} onClick={e => e.stopPropagation()}>
      <div className="sv-sok">
        <span aria-hidden style={{ color: 'var(--sv-gull-blekk)', fontSize: 18 }}>✦</span>
        <input ref={inp} value={q} onChange={e => { setQ(e.target.value); setI(0); }} onKeyDown={tast}
          placeholder={modus === 'meny' ? 'Sett inn … (tabell, formel, Karnaugh)' : 'Søk etter verktøy eller kommando'} aria-label="Søk" />
        <kbd>esc</kbd>
      </div>
      <div className="sv-liste" role="listbox">
        {treff.length === 0 && <div className="sv-tom">Fant ingenting som passer «{q}».</div>}
        {treff.map((r, j) => {
          const vis = r.gruppe !== forrige;
          forrige = r.gruppe;
          return (
            <React.Fragment key={r.gruppe + r.navn}>
              {vis && <div className="sv-gruppe">{r.gruppe}</div>}
              <div className="sv-rad" role="option" aria-selected={j === sikker} onMouseEnter={() => setI(j)} onClick={r.kjor}>
                <span className="sv-ikon" aria-hidden>{r.ikon}</span>
                <span style={{ minWidth: 0 }}><b>{r.navn}</b>{r.om && <small>{r.om}</small>}</span>
              </div>
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}

function Dialog({ apen, lukk }: { apen: Apen; lukk: () => void }) {
  const del = DEL[apen.art];
  const info = VERKTØY.find(v => v.art === apen.art)!;
  const [modell, setModell] = useState<any>(() => apen.modell ?? del.ny());
  const kode = useMemo(() => {
    try {
      if (apen.art === 'formel') return modell.src || '';
      return verktøyLatex(apen.art, modell);
    } catch (e: any) {
      return '% ' + (e?.message || 'Kunne ikke lage koden');
    }
  }, [modell, apen.art]);
  const tom = apen.art === 'formel' ? !String(modell.src || '').trim() : apen.art === 'kjemi' ? !String(modell.formel || '').trim() : false;
  const lagre = () => {
    const b = bro();
    if (!b) return;
    const navn = info.navn.toLowerCase();
    const blokk = apen.art === 'formel'
      ? { type: 'eq', src: modell.src.trim(), label: modell.etikett || (apen.bid ? undefined : 'eq:' + Math.random().toString(36).slice(2, 6)) }
      : { type: 'raw', src: verktøyBlokk(apen.art, modell) };
    if (blokk.type === 'eq' && !blokk.label) delete (blokk as any).label;
    const pakker = pakkerFor(apen.art, modell);
    if (apen.bid) b.oppdater(apen.bid, blokk, pakker, `Endret ${navn}`);
    else b.settInn(blokk, pakker, `Satte inn ${navn}`);
    lukk();
  };
  const { Komp } = del;
  return (
    <div className="sv-glass sv-dialog" role="dialog" aria-modal="true" aria-label={info.navn} onClick={e => e.stopPropagation()}
      style={del.bred ? { width: 'min(1180px,100%)' } : undefined}>
      <div className="sv-topp">
        <span className="sv-ikon" aria-hidden>{info.ikon}</span>
        <h2>{info.navn}<small>{info.om}</small></h2>
        <button className="sv-rund" onClick={lukk} aria-label="Lukk" title="Lukk (esc)">✕</button>
      </div>
      <div className="sv-kropp">
        <Komp modell={modell} sett={setModell} />
        <details className="sv-detaljer">
          <summary>LaTeX-koden som settes inn</summary>
          <pre className="sv-kode">{kode}</pre>
        </details>
      </div>
      <div className="sv-bunn">
        <span className="sv-hint sv-fyll">{apen.bid ? 'Endringene erstatter blokken.' : 'Settes inn etter blokken du står i.'} Verktøyet kan åpne blokken igjen senere.</span>
        <button className="sv-knapp" onClick={lukk}>Avbryt</button>
        <button className="sv-knapp sv-hoved" onClick={lagre} disabled={tom}>{apen.bid ? 'Oppdater' : 'Sett inn'}</button>
      </div>
    </div>
  );
}

function Verktoy() {
  const [meny, setMeny] = useState<null | 'meny' | 'palett'>(null);
  const [apen, setApen] = useState<Apen | null>(null);
  const [tema, setTema] = useState(temaNå);
  const åpne = (art: string, rediger?: Apen) => {
    setMeny(null);
    setTema(temaNå());
    if (!DEL[art]) return;
    const v = rediger || (() => { const x = iValgt(); return x && x.art === art ? x : null; })();
    setApen(v || { art, modell: DEL[art].ny() });
  };
  useEffect(() => {
    const hendelse = (e: Event) => {
      const d = (e as CustomEvent).detail || {};
      setTema(temaNå());
      if (d.art) åpne(d.art);
      else setMeny(d.palett ? 'palett' : 'meny');
    };
    const tast = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k' && bro()?.harDokument()) {
        e.preventDefault();
        e.stopPropagation();
        setTema(temaNå());
        setMeny(m => (m ? null : 'palett'));
      } else if (e.key === 'Escape') {
        setMeny(null);
      }
    };
    window.addEventListener('skriv-verktoy', hendelse);
    window.addEventListener('keydown', tast, true);
    return () => { window.removeEventListener('skriv-verktoy', hendelse); window.removeEventListener('keydown', tast, true); };
  }, []);
  // Escape lukker dialogen (men ikke mens en nedtrekksliste er åpen)
  useEffect(() => {
    if (!apen) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target as HTMLElement)?.closest?.('select')) setApen(null); };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [apen]);
  if (!meny && !apen) return null;
  return (
    <div className="sv" data-tema={tema}>
      <div className="sv-bak" onMouseDown={e => { if (e.target === e.currentTarget) { setMeny(null); if (!apen) setApen(null); } }}>
        {meny && <Palett modus={meny} lukk={() => setMeny(null)} velg={åpne} />}
        {!meny && apen && <Dialog key={apen.art + (apen.bid || '')} apen={apen} lukk={() => setApen(null)} />}
      </div>
    </div>
  );
}

/** Monteres én gang ved oppstart (main.tsx). */
export function startVerktoy() {
  if (document.getElementById('skriv-verktoy')) return;
  const el = document.createElement('div');
  el.id = 'skriv-verktoy';
  // Tastetrykk og innliming i verktøyene skal ikke nå editoren under (snarveier, innliming av LaTeX).
  for (const t of ['keydown', 'keyup', 'paste', 'copy', 'cut']) el.addEventListener(t, e => e.stopPropagation());
  document.body.appendChild(el);
  createRoot(el).render(<Verktoy />);
}
