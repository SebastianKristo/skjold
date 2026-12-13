// Tabeller som et lite regneark: skriv i rutene, merk et område (dra eller skift-klikk) for å slå sammen og justere,
// og lim inn fra Excel, Numbers, Google Sheets eller CSV.
import React, { useState } from 'react';
import { lesInnlimt, slåttSammen } from '@kobling/core/verktoy';
import type { VerktoyProps } from './Verktoy';
import { TekstOgEtikett, nyEtikett } from './felles';

type Sl = { r: number; c: number; rs: number; cs: number };
type M = { celler: string[][]; sammenslatt: Sl[]; juster: ('l' | 'c' | 'r')[]; linjer: 'booktabs' | 'rutenett' | 'ingen'; topprad: boolean; tekst: string; etikett: string };

export const nyTabell = (): M => ({ celler: [['Størrelse', 'Verdi', 'Enhet'], ['Spenning', '5,0', 'V'], ['Strøm', '20', 'mA']], sammenslatt: [], juster: ['l', 'r', 'l'], linjer: 'booktabs', topprad: true, tekst: 'Tabell.', etikett: nyEtikett('tab') });

type Omr = { r0: number; c0: number; r1: number; c1: number };
const norm = (o: Omr) => ({ r0: Math.min(o.r0, o.r1), r1: Math.max(o.r0, o.r1), c0: Math.min(o.c0, o.c1), c1: Math.max(o.c0, o.c1) });

export function Tabell({ modell, sett }: VerktoyProps<M>) {
  const [omr, setOmr] = useState<Omr>({ r0: 0, c0: 0, r1: 0, c1: 0 });
  const [drar, setDrar] = useState(false);
  const R = modell.celler.length, C = Math.max(1, ...modell.celler.map(r => r.length));
  const o = norm(omr);
  const settCelle = (r: number, c: number, v: string) => sett({ ...modell, celler: modell.celler.map((rad, i) => (i === r ? Array.from({ length: C }, (_, j) => (j === c ? v : rad[j] ?? '')) : rad)) });
  const leggTilRad = (etter: number) => sett({ ...modell, celler: [...modell.celler.slice(0, etter + 1), Array(C).fill(''), ...modell.celler.slice(etter + 1)], sammenslatt: modell.sammenslatt.map(s => (s.r > etter ? { ...s, r: s.r + 1 } : s)) });
  const leggTilKol = (etter: number) => sett({ ...modell, celler: modell.celler.map(r => [...r.slice(0, etter + 1), '', ...r.slice(etter + 1)]), juster: [...modell.juster.slice(0, etter + 1), 'l', ...modell.juster.slice(etter + 1)], sammenslatt: modell.sammenslatt.map(s => (s.c > etter ? { ...s, c: s.c + 1 } : s)) });
  const fjernRad = () => {
    if (R <= 1) return;
    sett({ ...modell, celler: modell.celler.filter((_, i) => i < o.r0 || i > o.r1), sammenslatt: modell.sammenslatt.filter(s => s.r + s.rs - 1 < o.r0 || s.r > o.r1).map(s => (s.r > o.r1 ? { ...s, r: s.r - (o.r1 - o.r0 + 1) } : s)) });
    setOmr({ r0: Math.max(0, o.r0 - 1), c0: o.c0, r1: Math.max(0, o.r0 - 1), c1: o.c0 });
  };
  const fjernKol = () => {
    if (C <= 1) return;
    const n = o.c1 - o.c0 + 1;
    sett({ ...modell, celler: modell.celler.map(r => r.filter((_, j) => j < o.c0 || j > o.c1)), juster: modell.juster.filter((_, j) => j < o.c0 || j > o.c1), sammenslatt: modell.sammenslatt.filter(s => s.c + s.cs - 1 < o.c0 || s.c > o.c1).map(s => (s.c > o.c1 ? { ...s, c: s.c - n } : s)) });
    setOmr({ r0: o.r0, c0: Math.max(0, o.c0 - 1), r1: o.r0, c1: Math.max(0, o.c0 - 1) });
  };
  const slåSammen = () => {
    if (o.r0 === o.r1 && o.c0 === o.c1) return;
    const uten = modell.sammenslatt.filter(s => s.r + s.rs - 1 < o.r0 || s.r > o.r1 || s.c + s.cs - 1 < o.c0 || s.c > o.c1);
    // Teksten fra rutene som forsvinner, legges i den første
    const tekst: string[] = [];
    for (let r = o.r0; r <= o.r1; r++) for (let c = o.c0; c <= o.c1; c++) if (modell.celler[r]?.[c]) tekst.push(modell.celler[r][c]);
    const celler = modell.celler.map((rad, r) => rad.map((v, c) => (r === o.r0 && c === o.c0 ? tekst.join(' ') : r >= o.r0 && r <= o.r1 && c >= o.c0 && c <= o.c1 ? '' : v)));
    sett({ ...modell, celler, sammenslatt: [...uten, { r: o.r0, c: o.c0, rs: o.r1 - o.r0 + 1, cs: o.c1 - o.c0 + 1 }] });
  };
  const del = () => sett({ ...modell, sammenslatt: modell.sammenslatt.filter(s => s.r + s.rs - 1 < o.r0 || s.r > o.r1 || s.c + s.cs - 1 < o.c0 || s.c > o.c1) });
  const juster = (j: 'l' | 'c' | 'r') => sett({ ...modell, juster: Array.from({ length: C }, (_, c) => (c >= o.c0 && c <= o.c1 ? j : modell.juster[c] || 'l')) });
  const limInn = (e: React.ClipboardEvent, r: number, c: number) => {
    const tekst = e.clipboardData.getData('text/plain');
    if (!/[\t\n;]/.test(tekst) && !(tekst.includes(',') && tekst.includes('\n'))) return; // vanlig tekst i én rute
    e.preventDefault();
    const inn = lesInnlimt(tekst);
    const nyR = Math.max(R, r + inn.length), nyC = Math.max(C, c + Math.max(...inn.map(x => x.length)));
    const celler = Array.from({ length: nyR }, (_, i) => Array.from({ length: nyC }, (_, j) => inn[i - r]?.[j - c] ?? modell.celler[i]?.[j] ?? ''));
    sett({ ...modell, celler, juster: Array.from({ length: nyC }, (_, j) => modell.juster[j] || (inn.slice(1).every(x => /^-?[\d\s.,]*$/.test(x[j - c] ?? '')) ? 'r' : 'l')) });
  };
  const flyttFokus = (e: React.KeyboardEvent, r: number, c: number) => {
    const til = (rr: number, cc: number) => { const el = document.querySelector<HTMLInputElement>(`[data-celle="${rr}:${cc}"]`); if (el) { e.preventDefault(); el.focus(); el.select(); setOmr({ r0: rr, c0: cc, r1: rr, c1: cc }); } };
    if (e.key === 'Enter') { if (r === R - 1) leggTilRad(r); setTimeout(() => til(r + 1, c)); e.preventDefault(); }
    else if (e.key === 'ArrowDown') til(r + 1, c);
    else if (e.key === 'ArrowUp') til(r - 1, c);
  };
  const ix = (r: number, c: number) => r >= o.r0 && r <= o.r1 && c >= o.c0 && c <= o.c1;
  const merket = o.r0 !== o.r1 || o.c0 !== o.c1;
  const iSammen = modell.sammenslatt.some(s => !(s.r + s.rs - 1 < o.r0 || s.r > o.r1 || s.c + s.cs - 1 < o.c0 || s.c > o.c1));
  const kant = modell.linjer === 'rutenett' ? '1px solid var(--sv-tekst)' : '1px solid var(--sv-linje)';
  return (
    <>
      <div className="sv-rekke" style={{ alignItems: 'center' }}>
        <div className="sv-knapper" role="toolbar" aria-label="Tabell">
          <button className="sv-knapp sv-liten" onClick={() => leggTilRad(o.r1)}>+ Rad</button>
          <button className="sv-knapp sv-liten" onClick={() => leggTilKol(o.c1)}>+ Kolonne</button>
          <button className="sv-knapp sv-liten" onClick={fjernRad} disabled={R <= 1}>− Rad</button>
          <button className="sv-knapp sv-liten" onClick={fjernKol} disabled={C <= 1}>− Kolonne</button>
          <button className="sv-knapp sv-liten" onClick={slåSammen} disabled={!merket}>Slå sammen</button>
          <button className="sv-knapp sv-liten" onClick={del} disabled={!iSammen}>Del opp</button>
        </div>
        <div className="sv-knapper" role="group" aria-label="Justering">
          {([['l', '⇤ Venstre'], ['c', '↔ Midten'], ['r', 'Høyre ⇥']] as const).map(([j, t]) => (
            <button key={j} className="sv-knapp sv-liten" aria-pressed={modell.juster[o.c0] === j} onClick={() => juster(j)}>{t}</button>
          ))}
        </div>
      </div>
      <div className="sv-rekke" style={{ alignItems: 'center' }}>
        <div className="sv-knapper" role="group" aria-label="Linjer">
          {([['booktabs', 'Linjer i bok-stil'], ['rutenett', 'Rutenett'], ['ingen', 'Uten linjer']] as const).map(([l, t]) => (
            <button key={l} className="sv-knapp sv-liten" aria-pressed={modell.linjer === l} onClick={() => sett({ ...modell, linjer: l })}>{t}</button>
          ))}
          <button className="sv-knapp sv-liten" aria-pressed={modell.topprad} onClick={() => sett({ ...modell, topprad: !modell.topprad })}>Topprad i fet</button>
        </div>
        <span className="sv-hint">Lim inn fra Excel eller CSV i en rute. Dra over rutene for å merke flere.</span>
      </div>
      <div style={{ overflow: 'auto', maxHeight: 380 }} onPointerUp={() => setDrar(false)} onPointerLeave={() => setDrar(false)}>
        <table style={{ borderCollapse: 'collapse', background: '#fff', color: '#1f1e1c', borderRadius: 8 }}>
          <tbody>
            {modell.celler.map((rad, r) => (
              <tr key={r} style={{ borderBottom: modell.linjer === 'booktabs' && r === 0 && modell.topprad ? '1.5px solid #1f1e1c' : undefined }}>
                {Array.from({ length: C }, (_, c) => {
                  const s = slåttSammen(modell, r, c);
                  if (s && !s.start) return null;
                  return (
                    <td key={c} rowSpan={s?.rs || 1} colSpan={s?.cs || 1} style={{ border: modell.linjer === 'rutenett' ? kant : '1px dashed rgba(0,0,0,.1)', padding: 0, background: ix(r, c) ? 'rgba(217,164,65,.18)' : undefined, verticalAlign: 'middle' }}
                      onPointerDown={e => { if (e.shiftKey) setOmr({ ...omr, r1: r, c1: c }); else { setOmr({ r0: r, c0: c, r1: r, c1: c }); setDrar(true); } }}
                      onPointerEnter={() => { if (drar) setOmr(x => ({ ...x, r1: r + (s?.rs || 1) - 1, c1: c + (s?.cs || 1) - 1 })); }}>
                      <input data-celle={`${r}:${c}`} value={rad[c] ?? ''} onChange={e => settCelle(r, c, e.target.value)} onPaste={e => limInn(e, r, c)} onKeyDown={e => flyttFokus(e, r, c)}
                        aria-label={`Rad ${r + 1}, kolonne ${c + 1}`}
                        style={{ width: Math.max(90, 90 * (s?.cs || 1)), border: 0, background: 'transparent', padding: '8px 10px', font: `${modell.topprad && r === 0 ? 600 : 400} 14px 'STIX Two Text', serif`, textAlign: ({ l: 'left', c: 'center', r: 'right' } as const)[(s?.cs || 1) > 1 ? 'c' : modell.juster[c] || 'l'], color: 'inherit', outline: 'none' }} />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="sv-hint">Tekst i $…$ blir matematikk, for eksempel $R_1$ eller $\Omega$. Spesialtegn som % og &amp; ordnes automatisk.</div>
      <TekstOgEtikett modell={modell} sett={sett} prefiks="tab" />
    </>
  );
}
