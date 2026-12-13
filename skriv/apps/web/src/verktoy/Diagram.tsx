// Diagrammer: flytskjema, tre, graf og tilstandsmaskin. Legg til noder, dra dem, koble dem, eller bruk automatisk oppsett.
import React, { useEffect, useRef, useState } from 'react';
import { autoOppsett, FORMER, standardForm } from '@kobling/core/verktoy';
import type { VerktoyProps } from './Verktoy';
import { TekstOgEtikett, nyEtikett } from './felles';

type Node = { id: string; tekst: string; form?: string; x: number; y: number; start?: boolean; aksept?: boolean };
type Kant = { fra: string; til: string; tekst?: string; rettet?: boolean };
type M = { art: 'flyt' | 'tre' | 'graf' | 'tilstand'; noder: Node[]; kanter: Kant[]; tekst: string; etikett: string };

const EKSEMPEL: Record<M['art'], () => Pick<M, 'noder' | 'kanter'>> = {
  flyt: () => ({
    noder: [{ id: 'a', tekst: 'Start', form: 'start', x: 0, y: 0 }, { id: 'b', tekst: 'Les måling', form: 'data', x: 0, y: 0 }, { id: 'c', tekst: 'Over grensen?', form: 'valg', x: 0, y: 0 }, { id: 'd', tekst: 'Slå på vifte', x: 0, y: 0 }, { id: 'e', tekst: 'Slutt', form: 'start', x: 0, y: 0 }],
    kanter: [{ fra: 'a', til: 'b' }, { fra: 'b', til: 'c' }, { fra: 'c', til: 'd', tekst: 'Ja' }, { fra: 'c', til: 'e', tekst: 'Nei' }, { fra: 'd', til: 'e' }]
  }),
  tre: () => ({ noder: ['Rot', 'V', 'H', 'VV', 'VH'].map(t => ({ id: t, tekst: t, x: 0, y: 0 })), kanter: [{ fra: 'Rot', til: 'V' }, { fra: 'Rot', til: 'H' }, { fra: 'V', til: 'VV' }, { fra: 'V', til: 'VH' }] }),
  graf: () => ({ noder: ['1', '2', '3', '4'].map(t => ({ id: t, tekst: t, x: 0, y: 0 })), kanter: [{ fra: '1', til: '2' }, { fra: '2', til: '3' }, { fra: '3', til: '1' }, { fra: '3', til: '4' }] }),
  tilstand: () => ({
    noder: [{ id: 'q0', tekst: '$q_0$', start: true, x: 0, y: 0 }, { id: 'q1', tekst: '$q_1$', x: 0, y: 0 }, { id: 'q2', tekst: '$q_2$', aksept: true, x: 0, y: 0 }],
    kanter: [{ fra: 'q0', til: 'q1', tekst: '1' }, { fra: 'q1', til: 'q0', tekst: '0' }, { fra: 'q1', til: 'q2', tekst: '1' }, { fra: 'q2', til: 'q2', tekst: '0,1' }]
  })
};
const NAVN: Record<M['art'], string> = { flyt: 'Flytskjema', tre: 'Tre', graf: 'Graf', tilstand: 'Tilstandsmaskin' };

export const nyDiagram = (): M => autoOppsett({ art: 'flyt', ...EKSEMPEL.flyt(), tekst: 'Flytskjema.', etikett: nyEtikett('fig') }) as M;

const U = 46;
const visTekst = (s: string) => s.replace(/\$([^$]*)\$/g, (_, m) => m.replace(/\\?([a-zA-Z]+)_\{?(\w+)\}?/g, '$1$2').replace(/\\/g, ''));

function Form({ form, art, n, sel }: { form: string; art: string; n: Node; sel: boolean }) {
  const st = { fill: sel ? 'var(--sv-gull-tone)' : 'var(--sv-flate)', stroke: sel ? 'var(--sv-gull)' : 'currentColor', strokeWidth: 1.8 };
  const b = Math.max(1.6, visTekst(n.tekst).length * 0.16 + 0.6) * U;
  if (art === 'tilstand' || form === 'sirkel') return <g><circle r={0.5 * U} {...st} />{n.aksept && <circle r={0.5 * U - 5} fill="none" stroke={st.stroke} strokeWidth={1.5} />}</g>;
  if (form === 'start') return <rect x={-b / 2} y={-0.4 * U} width={b} height={0.8 * U} rx={0.4 * U} {...st} />;
  if (form === 'valg') return <path d={`M0,${-0.62 * U} L${b * 0.62},0 L0,${0.62 * U} L${-b * 0.62},0 Z`} {...st} />;
  if (form === 'data') return <path d={`M${-b / 2 + 10},${-0.4 * U} H${b / 2 + 10} L${b / 2 - 10},${0.4 * U} H${-b / 2 - 10} Z`} {...st} />;
  return <rect x={-b / 2} y={-0.4 * U} width={b} height={0.8 * U} {...st} />;
}

export function Diagram({ modell, sett }: VerktoyProps<M>) {
  const svg = useRef<SVGSVGElement>(null);
  const [valgt, setValgt] = useState<{ node?: string; kant?: number } | null>(null);
  const [kobleFra, setKobleFra] = useState<string | null>(null);
  const drag = useRef<{ id: string; dx: number; dy: number; x0: number; y0: number; flyttet: boolean } | null>(null);
  const noder = new Map(modell.noder.map(n => [n.id, n]));
  const art = modell.art;

  const punkt = (e: React.PointerEvent): [number, number] => {
    const s = svg.current!;
    const p = s.createSVGPoint();
    p.x = e.clientX; p.y = e.clientY;
    const q = p.matrixTransform(s.getScreenCTM()!.inverse());
    return [q.x / U, q.y / U];
  };
  const xs = modell.noder.map(n => n.x), ys = modell.noder.map(n => n.y);
  const vb = { x: Math.min(...xs, 0) - 2.5, y: Math.min(...ys, 0) - 1.5 };
  const vbB = Math.max(10, Math.max(...xs, 0) + 2.5 - vb.x), vbH = Math.max(7, Math.max(...ys, 0) + 1.5 - vb.y);

  const byttArt = (a: M['art']) => {
    const eks = modell.noder.length <= 1 || confirm('Bytte til et nytt eksempel? Nodene du har laget, forsvinner.');
    if (!eks) { sett(autoOppsett({ ...modell, art: a })); return; }
    sett(autoOppsett({ ...modell, art: a, ...EKSEMPEL[a](), tekst: NAVN[a] + '.' }));
    setValgt(null);
  };
  const leggTil = () => {
    let i = modell.noder.length + 1;
    while (noder.has('n' + i)) i++;
    const id = 'n' + i;
    const forrige = valgt?.node ? noder.get(valgt.node) : modell.noder[modell.noder.length - 1];
    const ny: Node = { id, tekst: art === 'tilstand' ? `$q_${modell.noder.length}$` : art === 'flyt' ? 'Nytt steg' : String(i), x: forrige ? forrige.x + (art === 'tilstand' ? 2.6 : 0) : 0, y: forrige ? forrige.y + (art === 'tilstand' ? 0 : 1.8) : 0 };
    const kanter = forrige && art !== 'graf' ? [...modell.kanter, { fra: forrige.id, til: id }] : modell.kanter;
    sett({ ...modell, noder: [...modell.noder, ny], kanter });
    setValgt({ node: id });
  };
  const fjern = () => {
    if (!valgt) return;
    if (valgt.node) sett({ ...modell, noder: modell.noder.filter(n => n.id !== valgt.node), kanter: modell.kanter.filter(k => k.fra !== valgt.node && k.til !== valgt.node) });
    else if (valgt.kant != null) sett({ ...modell, kanter: modell.kanter.filter((_, i) => i !== valgt.kant) });
    setValgt(null);
  };
  useEffect(() => {
    const tast = (e: KeyboardEvent) => {
      const tg = (e.target as HTMLElement)?.tagName;
      if ((e.key === 'Delete' || e.key === 'Backspace') && tg !== 'INPUT' && tg !== 'TEXTAREA' && tg !== 'SELECT') { e.preventDefault(); fjern(); }
    };
    window.addEventListener('keydown', tast, true);
    return () => window.removeEventListener('keydown', tast, true);
  });
  const ned = (e: React.PointerEvent, id: string) => {
    e.stopPropagation();
    if (kobleFra) {
      if (kobleFra !== id || art === 'tilstand') sett({ ...modell, kanter: [...modell.kanter, { fra: kobleFra, til: id, ...(art === 'tilstand' ? { tekst: '0' } : {}) }] });
      setKobleFra(null);
      return;
    }
    const [x, y] = punkt(e);
    const n = noder.get(id)!;
    drag.current = { id, dx: x - n.x, dy: y - n.y, x0: n.x, y0: n.y, flyttet: false };
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setValgt({ node: id });
  };
  const flytt = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const [x, y] = punkt(e);
    const nx = Math.round((x - d.dx) * 4) / 4, ny = Math.round((y - d.dy) * 4) / 4;
    const n = noder.get(d.id)!;
    if (nx === n.x && ny === n.y) return;
    sett({ ...modell, noder: modell.noder.map(m => (m.id === d.id ? { ...m, x: nx, y: ny } : m)) });
  };
  const n = valgt?.node ? noder.get(valgt.node) : undefined;
  const k = valgt?.kant != null ? modell.kanter[valgt.kant] : undefined;
  const settNode = (p: Partial<Node>) => sett({ ...modell, noder: modell.noder.map(m => (m.id === n!.id ? { ...m, ...p } : m)) });
  const settKant = (p: Partial<Kant>) => sett({ ...modell, kanter: modell.kanter.map((m, i) => (i === valgt!.kant ? { ...m, ...p } : m)) });
  const par = new Set(modell.kanter.map(x => x.fra + '>' + x.til));

  return (
    <>
      <div className="sv-rekke" style={{ alignItems: 'center' }}>
        <div className="sv-knapper" role="tablist" aria-label="Type diagram">
          {(Object.keys(NAVN) as M['art'][]).map(a => <button key={a} className="sv-knapp sv-liten" role="tab" aria-pressed={art === a} onClick={() => a !== art && byttArt(a)}>{NAVN[a]}</button>)}
        </div>
        <span style={{ flex: 1 }} />
        <button className="sv-knapp sv-liten" onClick={leggTil}>+ Node</button>
        <button className="sv-knapp sv-liten" aria-pressed={!!kobleFra} disabled={!valgt?.node} onClick={() => setKobleFra(kobleFra ? null : valgt!.node!)}>↗ Koble fra valgt</button>
        <button className="sv-knapp sv-liten" onClick={() => sett(autoOppsett(modell))}>✦ Automatisk oppsett</button>
        <button className="sv-knapp sv-liten" disabled={!valgt} onClick={fjern}>Slett valgt</button>
      </div>
      <div className="sv-arbeid">
        <div className="sv-lerret" style={{ height: 420 }}>
          <svg ref={svg} viewBox={`${vb.x * U} ${vb.y * U} ${vbB * U} ${vbH * U}`} onPointerMove={flytt} onPointerUp={() => (drag.current = null)} onPointerLeave={() => (drag.current = null)}
            onPointerDown={() => { setValgt(null); setKobleFra(null); }} style={{ color: 'var(--sv-tekst)', fontFamily: 'Sora', fontSize: 13 }}>
            <defs>
              <marker id="sv-pil" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="currentColor" /></marker>
            </defs>
            {modell.kanter.map((kk, i) => {
              const a = noder.get(kk.fra), b = noder.get(kk.til);
              if (!a || !b) return null;
              const sel = valgt?.kant === i;
              const rettet = kk.rettet !== false && art !== 'tre' && !(art === 'graf' && kk.rettet == null);
              let d: string, lx: number, ly: number;
              if (a === b) {
                d = `M${a.x * U - 10},${a.y * U - 0.5 * U} C${a.x * U - 30},${a.y * U - 1.6 * U} ${a.x * U + 30},${a.y * U - 1.6 * U} ${a.x * U + 10},${a.y * U - 0.5 * U}`;
                lx = a.x * U; ly = a.y * U - 1.35 * U;
              } else {
                const dx = (b.x - a.x) * U, dy = (b.y - a.y) * U, len = Math.hypot(dx, dy) || 1;
                const r = 0.55 * U;
                const x1 = a.x * U + (dx / len) * r, y1 = a.y * U + (dy / len) * r, x2 = b.x * U - (dx / len) * r, y2 = b.y * U - (dy / len) * r;
                if (par.has(kk.til + '>' + kk.fra)) {
                  const cx = (x1 + x2) / 2 - (dy / len) * 22, cy = (y1 + y2) / 2 + (dx / len) * 22;
                  d = `M${x1},${y1} Q${cx},${cy} ${x2},${y2}`; lx = cx; ly = cy;
                } else { d = `M${x1},${y1} L${x2},${y2}`; lx = (x1 + x2) / 2; ly = (y1 + y2) / 2; }
              }
              return (
                <g key={i} onPointerDown={e => { e.stopPropagation(); setValgt({ kant: i }); }} style={{ cursor: 'pointer' }}>
                  <path d={d} fill="none" stroke="transparent" strokeWidth={14} />
                  <path d={d} fill="none" stroke={sel ? 'var(--sv-gull)' : 'currentColor'} strokeWidth={sel ? 2.6 : 1.6} markerEnd={rettet ? 'url(#sv-pil)' : undefined} />
                  {kk.tekst && <g><rect x={lx - visTekst(kk.tekst).length * 4 - 5} y={ly - 10} width={visTekst(kk.tekst).length * 8 + 10} height={18} rx={6} fill="var(--sv-flate)" /><text x={lx} y={ly + 4} textAnchor="middle" fontSize={12} fill="currentColor">{visTekst(kk.tekst)}</text></g>}
                </g>
              );
            })}
            {modell.noder.map(nn => {
              const sel = valgt?.node === nn.id || kobleFra === nn.id;
              return (
                <g key={nn.id} transform={`translate(${nn.x * U},${nn.y * U})`} onPointerDown={e => ned(e, nn.id)} style={{ cursor: kobleFra ? 'copy' : 'grab' }}>
                  {art === 'tilstand' && nn.start && <path d={`M${-1.1 * U},0 H${-0.52 * U}`} stroke="currentColor" strokeWidth={1.6} markerEnd="url(#sv-pil)" />}
                  <Form form={standardForm(art, nn)} art={art} n={nn} sel={sel} />
                  <text y={5} textAnchor="middle" fill="currentColor">{visTekst(nn.tekst)}</text>
                </g>
              );
            })}
          </svg>
        </div>
        <div className="sv-panel">
          <div className="sv-hint">Dra nodene. Velg en node og trykk «Koble fra valgt», så noden kanten skal til. Tekst i $…$ blir matematikk i LaTeX.</div>
          {kobleFra && <div className="sv-kort sv-hint" style={{ borderColor: 'var(--sv-gull)' }}>Trykk på noden kanten skal til.</div>}
          {n && (
            <div className="sv-kort" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label className="sv-felt">Tekst<input autoFocus value={n.tekst} onChange={e => settNode({ tekst: e.target.value })} /></label>
              {art === 'flyt' && (
                <label className="sv-felt">Form
                  <select value={standardForm(art, n)} onChange={e => settNode({ form: e.target.value })}>
                    {Object.entries(FORMER).map(([f, t]) => <option key={f} value={f}>{t}</option>)}
                  </select>
                </label>
              )}
              {art === 'tilstand' && (
                <div className="sv-knapper">
                  <button className="sv-knapp sv-liten" aria-pressed={!!n.start} onClick={() => settNode({ start: !n.start })}>Starttilstand</button>
                  <button className="sv-knapp sv-liten" aria-pressed={!!n.aksept} onClick={() => settNode({ aksept: !n.aksept })}>Aksepterende</button>
                </div>
              )}
            </div>
          )}
          {k && (
            <div className="sv-kort" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label className="sv-felt">Tekst på kanten<input autoFocus value={k.tekst || ''} onChange={e => settKant({ tekst: e.target.value })} /></label>
              {(art === 'graf' || art === 'flyt') && (
                <label className="sv-hint" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <input type="checkbox" checked={art === 'graf' ? k.rettet === true : k.rettet !== false} onChange={e => settKant({ rettet: e.target.checked })} /> Med pil
                </label>
              )}
              <button className="sv-knapp sv-liten" onClick={() => settKant({ fra: k.til, til: k.fra })}>⇄ Snu retningen</button>
            </div>
          )}
        </div>
      </div>
      <TekstOgEtikett modell={modell} sett={sett} />
    </>
  );
}
