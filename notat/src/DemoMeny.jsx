import React, { useEffect, useRef, useState } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import './DemoMeny.css';

function Formel({ tekst }) {
  const ref = useRef(null);
  useEffect(() => {
    katex.render(tekst, ref.current, { displayMode: true, trust: false, throwOnError: false, maxSize: 10, maxExpand: 200 });
  }, [tekst]);
  return <div ref={ref} style={{ overflowX: 'auto' }} />;
}

export function DemoMeny({ skriv = false }) {
  const [vis, settVis] = useState(false);
  return <div className="demo-meny">
    <details><summary>Meny</summary>
      <button type="button" onClick={e => {
        e.currentTarget.closest('details').open = false;
        settVis(true);
      }}>Prøv demo</button>
    </details>
    {vis && <Arbeidsrom skriv={skriv} lukk={() => settVis(false)} />}
  </div>;
}

function Arbeidsrom({ skriv, lukk }) {
  const dialog = useRef(null);
  const [liste, settListe] = useState(skriv ? [
    ['Sirkelen', 'Arealet av en sirkel med radius r er gitt ved', 'A = \\pi r^2'],
    ['Rettvinklet trekant', 'Pytagoras’ læresetning', 'a^2+b^2=c^2'],
  ] : [
    ['Pakkeliste', '# Til fjells\nUllgenser\nKart og kompass', ''],
    ['Reisedagbok', '# Lørdag\nVi så niser fra ferga.', ''],
  ]);
  const [i, velg] = useState(0);
  const [navn, tekst, matte] = liste[i];
  useEffect(() => {
    const el = dialog.current;
    if (!el.open) el.showModal();
  }, []);
  function endre(felt, verdi) {
    settListe(liste.map((rad, j) => i === j ? rad.map((v, k) => k === felt ? verdi : v) : rad));
  }
  return <dialog className="demo-rom" ref={dialog} onClose={lukk} aria-label="Demo">
    <button type="button" onClick={() => dialog.current.close()}>Avslutt demo</button>
    <h2>{skriv ? 'Skjold Skriv' : 'Skjold Notes'} · Demo</h2>
    <p>Lokale eksempler. Endringer forsvinner når du avslutter. Synkronisering og samarbeid krever server.</p>
    <select aria-label="Velg eksempel" value={i} onChange={e => velg(Number(e.target.value))}>
      {liste.map(([t], j) => <option key={j} value={j}>{t || 'Uten tittel'}</option>)}
    </select>
    <button type="button" onClick={() => { velg(liste.length); settListe([...liste, ['', '', '']]); }}>
      {skriv ? 'Nytt dokument' : 'Nytt notat'}
    </button>
    <input aria-label="Tittel" placeholder="Tittel" value={navn} onChange={e => endre(0, e.target.value)} />
    <textarea aria-label="Tekst" placeholder="Tekst" rows={4} value={tekst} onChange={e => endre(1, e.target.value)} />
    <input aria-label="LaTeX" placeholder="Formel i LaTeX" maxLength={500} value={matte} onChange={e => endre(2, e.target.value)} />
    <article aria-label="Forhåndsvisning">
      <h2>{navn}</h2>
      {tekst.split('\n').map((linje, j) => linje.startsWith('# ') ? <h3 key={j}>{linje.slice(2)}</h3> : <div key={j}>{linje}</div>)}
      {matte && <Formel tekst={matte} />}
    </article>
  </dialog>;
}
