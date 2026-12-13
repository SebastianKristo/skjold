// Funksjonsplott: skriv funksjoner av x, velg område og akser. Forhåndsvisningen regnes ut her; LaTeX bruker pgfplots.
import React, { useMemo } from 'react';
import { lesFunksjon, punkter, funksjonLatex, PLOTTFARGER } from '@kobling/core/verktoy';
import type { VerktoyProps } from './Verktoy';
import { Tex, TekstOgEtikett, nyEtikett } from './felles';

type F = { uttrykk: string; navn?: string };
type M = { funksjoner: F[]; xmin: number | string; xmax: number | string; ymin: number | string; ymax: number | string; xnavn: string; ynavn: string; akser: 'midt' | 'boks'; rutenett: boolean; forklaring: boolean; punkter: number; tekst: string; etikett: string };

export const nyPlott = (): M => ({ funksjoner: [{ uttrykk: 'x^2 - 2', navn: 'f(x)' }], xmin: -3, xmax: 3, ymin: '', ymax: '', xnavn: 'x', ynavn: 'y', akser: 'midt', rutenett: true, forklaring: true, punkter: 200, tekst: 'Funksjonsplott.', etikett: nyEtikett('fig') });

const tall = (v: any, std: number) => (v === '' || v == null || !Number.isFinite(+v) ? std : +v);

function Forhandsvisning({ m }: { m: M }) {
  const W = 560, H = 320, P = 34;
  const xmin = tall(m.xmin, -5), xmax = tall(m.xmax, 5);
  const serier = m.funksjoner.map(f => { try { return punkter(lesFunksjon(f.uttrykk), xmin, xmax, 400); } catch { return []; } });
  const ys = serier.flat().filter(Boolean).map(p => p![1]).filter(y => Math.abs(y) < 1e6);
  let ymin = tall(m.ymin, ys.length ? Math.min(...ys) : -1), ymax = tall(m.ymax, ys.length ? Math.max(...ys) : 1);
  if (ymax - ymin < 1e-9) { ymin -= 1; ymax += 1; }
  if (m.ymin === '' || m.ymin == null) ymin -= (ymax - ymin) * 0.06;
  if (m.ymax === '' || m.ymax == null) ymax += (ymax - ymin) * 0.06;
  const sx = (x: number) => P + ((x - xmin) / (xmax - xmin)) * (W - 2 * P), sy = (y: number) => H - P - ((y - ymin) / (ymax - ymin)) * (H - 2 * P);
  const steg = (a: number, b: number) => { const r = (b - a) / 8, p = Math.pow(10, Math.floor(Math.log10(r))); return [1, 2, 5, 10].map(k => k * p).find(k => k >= r) || p; };
  const merker = (a: number, b: number) => { const s = steg(a, b), ut: number[] = []; for (let v = Math.ceil(a / s) * s; v <= b + 1e-9; v += s) ut.push(+v.toFixed(10)); return ut; };
  const ax = m.akser === 'midt' ? Math.min(Math.max(0, ymin), ymax) : ymin, ay = m.akser === 'midt' ? Math.min(Math.max(0, xmin), xmax) : xmin;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxHeight: 340, background: '#fff', borderRadius: 12, color: '#1f1e1c', fontFamily: 'IBM Plex Mono', fontSize: 10 }}>
      {m.rutenett && merker(xmin, xmax).map(v => <line key={'gx' + v} x1={sx(v)} x2={sx(v)} y1={P} y2={H - P} stroke="#000" strokeOpacity=".08" />)}
      {m.rutenett && merker(ymin, ymax).map(v => <line key={'gy' + v} y1={sy(v)} y2={sy(v)} x1={P} x2={W - P} stroke="#000" strokeOpacity=".08" />)}
      {m.akser === 'boks' && <rect x={P} y={P} width={W - 2 * P} height={H - 2 * P} fill="none" stroke="#1f1e1c" />}
      <line x1={P} x2={W - P} y1={sy(ax)} y2={sy(ax)} stroke="#1f1e1c" />
      <line y1={P} y2={H - P} x1={sx(ay)} x2={sx(ay)} stroke="#1f1e1c" />
      {merker(xmin, xmax).map(v => <text key={'tx' + v} x={sx(v)} y={sy(ax) + 13} textAnchor="middle" opacity=".7">{String(v).replace('.', ',')}</text>)}
      {merker(ymin, ymax).map(v => <text key={'ty' + v} x={sx(ay) - 5} y={sy(v) + 3} textAnchor="end" opacity=".7">{String(v).replace('.', ',')}</text>)}
      <text x={W - P + 4} y={sy(ax) + 4} fontStyle="italic" fontFamily="STIX Two Text, serif" fontSize={13}>{m.xnavn}</text>
      <text x={sx(ay) + 4} y={P - 6} fontStyle="italic" fontFamily="STIX Two Text, serif" fontSize={13}>{m.ynavn}</text>
      <defs><clipPath id="sv-plott"><rect x={P} y={P} width={W - 2 * P} height={H - 2 * P} /></clipPath></defs>
      <g clipPath="url(#sv-plott)">
        {serier.map((s, i) => {
          let d = '', pen = false;
          for (const p of s) {
            if (!p || Math.abs(p[1]) > 1e6) { pen = false; continue; }
            d += (pen ? 'L' : 'M') + sx(p[0]).toFixed(1) + ',' + sy(p[1]).toFixed(1);
            pen = true;
          }
          return <path key={i} d={d} fill="none" stroke={'#' + PLOTTFARGER[i % PLOTTFARGER.length]} strokeWidth={2.2} />;
        })}
      </g>
    </svg>
  );
}

export function Plott({ modell, sett }: VerktoyProps<M>) {
  const feil = useMemo(() => modell.funksjoner.map(f => { try { lesFunksjon(f.uttrykk); return ''; } catch (e: any) { return e.message; } }), [modell.funksjoner]);
  const settF = (i: number, p: Partial<F>) => sett({ ...modell, funksjoner: modell.funksjoner.map((f, j) => (j === i ? { ...f, ...p } : f)) });
  return (
    <div className="sv-to">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {modell.funksjoner.map((f, i) => (
          <div key={i} className="sv-kort" style={{ display: 'flex', flexDirection: 'column', gap: 6, borderLeft: `4px solid #${PLOTTFARGER[i % PLOTTFARGER.length]}` }}>
            <div className="sv-rekke" style={{ alignItems: 'center' }}>
              <input className="sv-inn sv-mono" style={{ width: 70 }} value={f.navn || ''} onChange={e => settF(i, { navn: e.target.value })} placeholder="f(x)" aria-label="Navn" />
              <span>=</span>
              <input className="sv-inn sv-mono" style={{ flex: 1, minWidth: 140, borderColor: feil[i] ? 'var(--sv-feil)' : undefined }} value={f.uttrykk} onChange={e => settF(i, { uttrykk: e.target.value })} placeholder="2x^2 - 3sin(x)" aria-label="Funksjon" />
              {modell.funksjoner.length > 1 && <button className="sv-rund" aria-label="Fjern" onClick={() => sett({ ...modell, funksjoner: modell.funksjoner.filter((_, j) => j !== i) })}>−</button>}
            </div>
            {feil[i] ? <div className="sv-feil">ⓘ {feil[i]}</div> : <Tex src={(() => { try { return (f.navn ? f.navn + ' = ' : '') + funksjonLatex(lesFunksjon(f.uttrykk)); } catch { return ''; } })()} />}
          </div>
        ))}
        <div className="sv-rekke">
          <button className="sv-knapp sv-liten" onClick={() => sett({ ...modell, funksjoner: [...modell.funksjoner, { uttrykk: '', navn: ['g(x)', 'h(x)', 'k(x)'][modell.funksjoner.length - 1] || '' }] })}>+ Funksjon</button>
          <span className="sv-hint" style={{ flex: 1 }}>sin, cos, tan, exp, ln, log, sqrt, abs, pi og e. Vinkler i radianer.</span>
        </div>
        <div className="sv-rekke">
          {(['xmin', 'xmax', 'ymin', 'ymax'] as const).map(k => (
            <label key={k} className="sv-felt" style={{ flex: '1 1 70px' }}>{k.replace('min', ' fra').replace('max', ' til')}
              <input className="sv-mono" inputMode="decimal" value={String(modell[k] ?? '')} placeholder={k[0] === 'y' ? 'auto' : ''} onChange={e => sett({ ...modell, [k]: e.target.value.replace(',', '.') })} />
            </label>
          ))}
        </div>
        <div className="sv-rekke">
          <label className="sv-felt">Navn på x-aksen<input value={modell.xnavn} onChange={e => sett({ ...modell, xnavn: e.target.value })} /></label>
          <label className="sv-felt">Navn på y-aksen<input value={modell.ynavn} onChange={e => sett({ ...modell, ynavn: e.target.value })} /></label>
        </div>
        <div className="sv-knapper">
          <button className="sv-knapp sv-liten" aria-pressed={modell.akser === 'midt'} onClick={() => sett({ ...modell, akser: 'midt' })}>Akser gjennom origo</button>
          <button className="sv-knapp sv-liten" aria-pressed={modell.akser === 'boks'} onClick={() => sett({ ...modell, akser: 'boks' })}>Ramme</button>
          <button className="sv-knapp sv-liten" aria-pressed={modell.rutenett} onClick={() => sett({ ...modell, rutenett: !modell.rutenett })}>Rutenett</button>
          <button className="sv-knapp sv-liten" aria-pressed={modell.forklaring} onClick={() => sett({ ...modell, forklaring: !modell.forklaring })}>Forklaring</button>
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Forhandsvisning m={modell} />
        <TekstOgEtikett modell={modell} sett={sett} />
      </div>
    </div>
  );
}
