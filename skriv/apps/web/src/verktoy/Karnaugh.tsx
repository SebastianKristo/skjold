// Karnaugh-diagram: klikk rutene (0 → 1 → X), se løkkene og det forenklede uttrykket mens du klikker.
import React, { useMemo, useState } from 'react';
import { oppsett, gray, minterm, minimer, forenklet, løkkeRuter, LØKKEFARGER, lesUttrykk, regn } from '@kobling/core/verktoy';
import type { VerktoyProps } from './Verktoy';
import { Tex, TekstOgEtikett, nyEtikett } from './felles';

type M = { variabler: string[]; verdier: Record<string, 1 | 'X'>; form: 'sop' | 'pos'; utgang: string; visUttrykk: boolean; tekst: string; etikett: string };

export const nyKarnaugh = (): M => ({ variabler: ['A', 'B', 'C', 'D'], verdier: {}, form: 'sop', utgang: 'Y', visUttrykk: true, tekst: 'Karnaugh-diagram.', etikett: nyEtikett('fig') });

const NAVN = 'ABCDEF';
const S = 44; // rute i px

function Kart({ n, k, modell, ledd, klikk }: { n: number; k: number; modell: M; ledd: { celler: number[] }[]; klikk: (m: number) => void }) {
  const o = oppsett(n);
  const vars = modell.variabler;
  const L = 46, T = 30; // plass til etikettene
  const B = o.kolonner * S, H = o.rader * S;
  const radNavn = vars.slice(o.kartVar, o.kartVar + o.radVar).join('');
  const kolNavn = vars.slice(o.kartVar + o.radVar).join('');
  const id = `k${k}-${n}`;
  return (
    <svg width={L + B + 8} height={T + H + 8} viewBox={`0 0 ${L + B + 8} ${T + H + 8}`} role="grid" aria-label={o.kartVar ? `Kart ${vars.slice(0, o.kartVar).join('')} = ${gray(o.kartVar)[k]}` : 'Karnaugh-diagram'}
      style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: 12, overflow: 'visible' }}>
      <defs><clipPath id={id}><rect x={L - 3} y={T - 3} width={B + 6} height={H + 6} /></clipPath></defs>
      <line x1={L} y1={T} x2={L - 26} y2={T - 22} stroke="currentColor" strokeOpacity=".5" />
      <text x={L - 8} y={T - 18} fill="currentColor" fontFamily="Sora" fontWeight={600} fontSize={11}>{kolNavn}</text>
      <text x={L - 30} y={T - 2} fill="currentColor" fontFamily="Sora" fontWeight={600} fontSize={11} textAnchor="end">{radNavn}</text>
      {gray(o.kolVar).map((g, c) => <text key={c} x={L + (c + 0.5) * S} y={T - 8} textAnchor="middle" fill="currentColor" opacity=".65">{g}</text>)}
      {gray(o.radVar).map((g, r) => <text key={r} x={L - 8} y={T + (r + 0.5) * S + 4} textAnchor="end" fill="currentColor" opacity=".65">{g}</text>)}
      {Array.from({ length: o.rader }, (_, r) => Array.from({ length: o.kolonner }, (_, c) => {
        const m = minterm(n, k, r, c);
        const v = modell.verdier[m];
        return (
          <g key={r + ':' + c} onClick={() => klikk(m)} style={{ cursor: 'pointer' }} role="gridcell" aria-label={`m${m}: ${v ?? 0}`}>
            <rect x={L + c * S} y={T + r * S} width={S} height={S} fill="var(--sv-flate)" stroke="var(--sv-linje)" />
            <text x={L + (c + 0.5) * S} y={T + (r + 0.5) * S + 5} textAnchor="middle" fontSize={16} fontWeight={v ? 700 : 400}
              fill={v === 1 ? 'var(--sv-gull-blekk)' : v === 'X' ? '#6e7bf2' : 'currentColor'} opacity={v ? 1 : 0.35}>{v ?? 0}</text>
            <text x={L + c * S + 3} y={T + r * S + 10} fontSize={8} fill="currentColor" opacity=".35">{m}</text>
          </g>
        );
      }))}
      <g clipPath={`url(#${id})`} pointerEvents="none">
        {ledd.map((l, i) => {
          const inn = 4 + (i % 4) * 3;
          const [r, g, b] = LØKKEFARGER[i % LØKKEFARGER.length];
          return løkkeRuter(n, l.celler).filter(x => x.k === k).map((x, j) => {
            const x0 = x.apenVenstre ? L - 30 : L + x.c0 * S + inn, x1 = x.apenHoyre ? L + B + 30 : L + (x.c1 + 1) * S - inn;
            const y0 = x.apenTopp ? T - 30 : T + x.r0 * S + inn, y1 = x.apenBunn ? T + H + 30 : T + (x.r1 + 1) * S - inn;
            return <rect key={i + ':' + j} x={x0} y={y0} width={x1 - x0} height={y1 - y0} rx={10} fill={`rgba(${r},${g},${b},.1)`} stroke={`rgb(${r},${g},${b})`} strokeWidth={2.5} />;
          });
        })}
      </g>
    </svg>
  );
}

export function Karnaugh({ modell, sett }: VerktoyProps<M>) {
  const n = modell.variabler.length;
  const o = oppsett(n);
  const [fra, setFra] = useState('');
  const [feil, setFeil] = useState('');
  const { res, uttrykk } = useMemo(() => {
    const ener: number[] = [], lg: number[] = [];
    for (const [m, v] of Object.entries(modell.verdier)) (v === 1 ? ener : lg).push(+m);
    const res = minimer(n, ener, lg, modell.form);
    return { res, uttrykk: forenklet(modell.variabler, res) };
  }, [modell.verdier, modell.form, modell.variabler]);
  const klikk = (m: number) => {
    const v = modell.verdier[m];
    const ny = { ...modell.verdier };
    if (v == null) ny[m] = 1; else if (v === 1) ny[m] = 'X'; else delete ny[m];
    sett({ ...modell, verdier: ny });
  };
  const antall = (k: number) => {
    const vars = Array.from({ length: k }, (_, i) => modell.variabler[i] || NAVN[i]);
    // Behold verdiene bare når antallet er det samme (mintermnumrene endrer betydning ellers)
    sett({ ...modell, variabler: vars, verdier: k === n ? modell.verdier : {} });
  };
  const fyllFra = () => {
    try {
      const t = lesUttrykk(fra);
      const ny: Record<string, 1 | 'X'> = {};
      for (let m = 0; m < 1 << n; m++) {
        const env = Object.fromEntries(modell.variabler.map((v, j) => [v, !!(m & (1 << (n - 1 - j)))]));
        if (regn(t, env)) ny[m] = 1;
      }
      sett({ ...modell, verdier: ny });
      setFeil('');
    } catch (e: any) {
      setFeil(e.message);
    }
  };
  return (
    <>
      <div className="sv-rekke">
        <label className="sv-felt" style={{ flex: '0 1 150px' }}>Antall variabler
          <select value={n} onChange={e => antall(+e.target.value)}>
            {[2, 3, 4, 5, 6].map(k => <option key={k} value={k}>{k}</option>)}
          </select>
        </label>
        <label className="sv-felt" style={{ flex: '1 1 180px' }}>Navn på variablene
          <input key={n} className="sv-mono" defaultValue={modell.variabler.join(', ')}
            onBlur={e => { const v = e.target.value.split(/[\s,;]+/).filter(Boolean); if (v.length === n) sett({ ...modell, variabler: v }); }} />
        </label>
        <label className="sv-felt" style={{ flex: '0 1 90px' }}>Utgang
          <input className="sv-mono" value={modell.utgang} onChange={e => sett({ ...modell, utgang: e.target.value })} />
        </label>
        <div className="sv-felt" style={{ flex: '0 0 auto' }}>Form
          <div className="sv-knapper">
            <button className="sv-knapp sv-liten" aria-pressed={modell.form === 'sop'} onClick={() => sett({ ...modell, form: 'sop' })} title="Sum av produkter: løkker rundt enerne">SOP</button>
            <button className="sv-knapp sv-liten" aria-pressed={modell.form === 'pos'} onClick={() => sett({ ...modell, form: 'pos' })} title="Produkt av summer: løkker rundt nullene">POS</button>
          </div>
        </div>
      </div>
      <div className="sv-hint">Klikk en rute for 0 → 1 → X (likegyldig). Rekkefølgen langs kantene er Gray-kode, så naboruter skiller seg i én variabel, også rundt kanten.</div>
      <div className="sv-kort" style={{ display: 'flex', flexWrap: 'wrap', gap: 24, justifyContent: 'center', overflow: 'auto' }}>
        {Array.from({ length: o.kart }, (_, k) => (
          <div key={k} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
            {o.kartVar > 0 && <span className="sv-mono" style={{ fontSize: 12 }}>{modell.variabler.slice(0, o.kartVar).join('')} = {gray(o.kartVar)[k]}</span>}
            <Kart n={n} k={k} modell={modell} ledd={res.ledd} klikk={klikk} />
          </div>
        ))}
      </div>
      <div className="sv-kort" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <span className="sv-hint">Forenklet:</span>
        <Tex src={`${modell.utgang || 'Y'} = ${uttrykk.latex}`} style={{ fontSize: 18 }} />
        <span style={{ flex: 1 }} />
        <label className="sv-hint" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input type="checkbox" checked={modell.visUttrykk} onChange={e => sett({ ...modell, visUttrykk: e.target.checked })} /> Vis uttrykket under diagrammet
        </label>
      </div>
      <div className="sv-rekke">
        <label className="sv-felt" style={{ flex: '1 1 260px' }}>Fyll fra uttrykk
          <input className="sv-mono" value={fra} onChange={e => setFra(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') fyllFra(); }} placeholder={`f.eks. ${modell.variabler.slice(0, 2).join(' AND ')} OR NOT ${modell.variabler[n - 1]}`} />
        </label>
        <button className="sv-knapp" onClick={fyllFra}>Fyll</button>
        <button className="sv-knapp" onClick={() => sett({ ...modell, verdier: {} })}>Tøm</button>
      </div>
      {feil && <div className="sv-feil">ⓘ {feil}</div>}
      <TekstOgEtikett modell={modell} sett={sett} />
    </>
  );
}
