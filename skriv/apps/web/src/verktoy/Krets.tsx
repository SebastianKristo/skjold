// Logiske kretser med dra-og-slipp: legg til porter, dra dem på plass, og koble en utgang (●) til en inngang (○).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PORTER, antallInn, kretsUttrykk, kretsFraUttrykk, tilLatex } from '@kobling/core/verktoy';
import type { VerktoyProps } from './Verktoy';
import { Tex, TekstOgEtikett, nyEtikett } from './felles';

type El = { id: string; type: string; x: number; y: number; navn?: string };
type Kobling = { fra: string; til: string; pinne?: number };
type M = { elementer: El[]; koblinger: Kobling[]; tekst: string; etikett: string };

export const nyKrets = (): M => ({ ...kretsFraUttrykk('(A AND B) OR NOT C'), tekst: 'Logisk krets.', etikett: nyEtikett('fig') });

const U = 44; // 1 cm i LaTeX = U px på lerretet
const snap = (v: number) => Math.round(v * 2) / 2;

/** Hvor pinnene sitter (i cm), så tegningen og koblingene stemmer. */
export function pinne(e: El, hva: 'ut' | number): [number, number] {
  if (e.type === 'inn') return [e.x, e.y];
  if (e.type === 'ut') return [e.x, e.y];
  if (hva === 'ut') return [e.x + 0.95, e.y];
  if (antallInn(e.type) === 1) return [e.x - 0.95, e.y];
  return [e.x - 0.95, e.y + (hva === 1 ? -0.28 : 0.28)];
}

/** Portsymbolene (egne tegninger, sentrert i 0,0, i px). */
function Port({ type }: { type: string }) {
  const st = { fill: 'var(--sv-flate)', stroke: 'currentColor', strokeWidth: 2 };
  const boble = (x: number) => <circle cx={x} cy={0} r={4.5} {...st} />;
  const inn2 = <><line x1={-42} y1={-12} x2={-24} y2={-12} stroke="currentColor" strokeWidth={2} /><line x1={-42} y1={12} x2={-24} y2={12} stroke="currentColor" strokeWidth={2} /></>;
  if (type === 'not') return <g><line x1={-42} y1={0} x2={-20} y2={0} stroke="currentColor" strokeWidth={2} /><path d="M-20,-15 L14,0 L-20,15 Z" {...st} />{boble(19)}<line x1={24} y1={0} x2={42} y2={0} stroke="currentColor" strokeWidth={2} /></g>;
  const and = 'M-24,-20 H2 A20,20 0 0 1 2,20 H-24 Z';
  const or = 'M-28,-20 Q-4,-20 24,0 Q-4,20 -28,20 Q-16,0 -28,-20 Z';
  const kropp = type === 'and' || type === 'nand' ? and : or;
  const har = type.startsWith('n') || type === 'xnor';
  const ut = har ? 31 : 22;
  return (
    <g>
      {inn2}
      {(type === 'xor' || type === 'xnor') && <path d="M-35,-20 Q-23,0 -35,20" fill="none" stroke="currentColor" strokeWidth={2} />}
      <path d={kropp} {...st} />
      {har && boble(type === 'nand' ? 26.5 : 28.5)}
      <line x1={ut + (har ? 2 : 0)} y1={0} x2={42} y2={0} stroke="currentColor" strokeWidth={2} />
      <text x={-6} y={4} textAnchor="middle" fontSize={9} fontFamily="IBM Plex Mono" fill="currentColor" opacity=".55">{PORTER[type]?.navn}</text>
    </g>
  );
}

export function Krets({ modell, sett }: VerktoyProps<M>) {
  const svg = useRef<SVGSVGElement>(null);
  const [valgt, setValgt] = useState<{ el?: string; kobling?: number } | null>(null);
  const [kobleFra, setKobleFra] = useState<string | null>(null);
  const [mus, setMus] = useState<[number, number] | null>(null);
  const [fra, setFra] = useState('');
  const [feil, setFeil] = useState('');
  const drag = useRef<{ id: string; dx: number; dy: number; flyttet: boolean } | null>(null);
  const el = new Map(modell.elementer.map(e => [e.id, e]));

  const punkt = (e: React.PointerEvent | PointerEvent): [number, number] => {
    const s = svg.current!;
    const p = s.createSVGPoint();
    p.x = e.clientX; p.y = e.clientY;
    const q = p.matrixTransform(s.getScreenCTM()!.inverse());
    return [q.x / U, q.y / U];
  };
  const xs = modell.elementer.map(e => e.x), ys = modell.elementer.map(e => e.y);
  const vb = { x: Math.min(-1.5, ...xs.map(x => x - 2)), y: Math.min(-1.5, ...ys.map(y => y - 1.5)) };
  const vbB = Math.max(14, ...xs.map(x => x + 3)) - vb.x, vbH = Math.max(8, ...ys.map(y => y + 2)) - vb.y;

  const nyId = (p: string) => { let i = 0; while (el.has(p + i)) i++; return p + i; };
  const leggTil = (type: string) => {
    const id = nyId(type === 'inn' ? 'i' : type === 'ut' ? 'u' : 'g');
    const brukte = new Set(modell.elementer.map(e => e.navn));
    const navn = type === 'inn' ? [...'ABCDEFGH'].find(c => !brukte.has(c)) || 'X' : type === 'ut' ? ['Y', 'Z', 'Q', 'F'].find(c => !brukte.has(c)) || 'Y' : undefined;
    const x = type === 'inn' ? 0 : type === 'ut' ? Math.max(8, ...xs) : snap(vb.x + vbB / 2);
    let y = type === 'inn' || type === 'ut' ? Math.max(-0.5, ...modell.elementer.filter(e => e.type === type).map(e => e.y)) + 1.5 : snap(vb.y + vbH / 2);
    while (modell.elementer.some(e => Math.abs(e.x - x) < 1 && Math.abs(e.y - y) < 1)) y += 1.5;
    sett({ ...modell, elementer: [...modell.elementer, { id, type, x, y, ...(navn ? { navn } : {}) }] });
    setValgt({ el: id });
  };
  const fjern = () => {
    if (!valgt) return;
    if (valgt.el) sett({ ...modell, elementer: modell.elementer.filter(e => e.id !== valgt.el), koblinger: modell.koblinger.filter(k => k.fra !== valgt.el && k.til !== valgt.el) });
    else if (valgt.kobling != null) sett({ ...modell, koblinger: modell.koblinger.filter((_, i) => i !== valgt.kobling) });
    setValgt(null);
  };
  useEffect(() => {
    const tast = (e: KeyboardEvent) => {
      const tg = (e.target as HTMLElement)?.tagName;
      if ((e.key === 'Delete' || e.key === 'Backspace') && tg !== 'INPUT' && tg !== 'TEXTAREA') { e.preventDefault(); fjern(); }
      if (e.key === 'Escape' && kobleFra) { e.stopPropagation(); setKobleFra(null); }
    };
    window.addEventListener('keydown', tast, true);
    return () => window.removeEventListener('keydown', tast, true);
  });

  const ned = (e: React.PointerEvent, id: string) => {
    e.stopPropagation();
    const [x, y] = punkt(e);
    const m = el.get(id)!;
    drag.current = { id, dx: x - m.x, dy: y - m.y, flyttet: false };
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setValgt({ el: id });
  };
  const flytt = (e: React.PointerEvent) => {
    const [x, y] = punkt(e);
    if (kobleFra) setMus([x, y]);
    const d = drag.current;
    if (!d) return;
    const nx = snap(x - d.dx), ny = snap(y - d.dy);
    const m = el.get(d.id)!;
    if (nx === m.x && ny === m.y) return;
    d.flyttet = true;
    sett({ ...modell, elementer: modell.elementer.map(e2 => (e2.id === d.id ? { ...e2, x: nx, y: ny } : e2)) });
  };
  const opp = () => { drag.current = null; };
  const trykkUt = (e: React.PointerEvent, id: string) => {
    e.stopPropagation();
    setKobleFra(kobleFra === id ? null : id);
    setMus(punkt(e));
  };
  const trykkInn = (e: React.PointerEvent, id: string, p: number) => {
    e.stopPropagation();
    if (!kobleFra || kobleFra === id) return;
    const uten = modell.koblinger.filter(k => !(k.til === id && (k.pinne || 1) === p));
    sett({ ...modell, koblinger: [...uten, { fra: kobleFra, til: id, pinne: p }] });
    setKobleFra(null);
  };

  const uttrykk = useMemo(() => {
    try { return kretsUttrykk(modell).map(u => ({ navn: u.navn, tex: tilLatex(u.tre, 'boolsk') })); } catch (e: any) { return [{ navn: '', tex: `\\text{${e.message}}` }]; }
  }, [modell]);
  const lagFra = () => {
    try { sett({ ...modell, ...kretsFraUttrykk(fra) }); setFeil(''); setValgt(null); } catch (e: any) { setFeil(e.message); }
  };
  const v = valgt?.el ? el.get(valgt.el) : undefined;

  const ledning = (k: Kobling, i: number) => {
    const a = el.get(k.fra), b = el.get(k.til);
    if (!a || !b) return null;
    const [x1, y1] = pinne(a, 'ut'), [x2, y2] = pinne(b, k.pinne || 1);
    const mx = x1 + Math.max(0.3, (x2 - x1) / 2);
    const d = `M${x1 * U},${y1 * U} H${mx * U} V${y2 * U} H${x2 * U}`;
    const sel = valgt?.kobling === i;
    return (
      <g key={i} onPointerDown={e => { e.stopPropagation(); setValgt({ kobling: i }); }} style={{ cursor: 'pointer' }}>
        <path d={d} fill="none" stroke="transparent" strokeWidth={12} />
        <path d={d} fill="none" stroke={sel ? 'var(--sv-gull)' : 'currentColor'} strokeWidth={sel ? 3 : 2} />
      </g>
    );
  };

  return (
    <>
      <div className="sv-knapper" role="toolbar" aria-label="Legg til">
        <button className="sv-knapp sv-liten" onClick={() => leggTil('inn')}>+ Inngang</button>
        <button className="sv-knapp sv-liten" onClick={() => leggTil('ut')}>+ Utgang</button>
        {Object.entries(PORTER).map(([t, p]) => <button key={t} className="sv-knapp sv-liten" onClick={() => leggTil(t)}>+ {p.navn}</button>)}
        <span style={{ flex: 1 }} />
        <button className="sv-knapp sv-liten" disabled={!valgt} onClick={fjern} title="Slett (⌫)">Slett valgt</button>
      </div>
      <div className="sv-arbeid">
        <div className="sv-lerret" style={{ height: 400 }}>
          <svg ref={svg} viewBox={`${vb.x * U} ${vb.y * U} ${vbB * U} ${vbH * U}`} onPointerMove={flytt} onPointerUp={opp} onPointerLeave={opp}
            onPointerDown={() => { setValgt(null); setKobleFra(null); }} style={{ color: 'var(--sv-tekst)' }}>
            <defs><pattern id="sv-rute" width={U / 2} height={U / 2} patternUnits="userSpaceOnUse"><circle cx={1} cy={1} r={1} fill="currentColor" opacity=".18" /></pattern></defs>
            <rect x={vb.x * U} y={vb.y * U} width={vbB * U} height={vbH * U} fill="url(#sv-rute)" />
            {modell.koblinger.map(ledning)}
            {kobleFra && mus && el.get(kobleFra) && (() => { const [x, y] = pinne(el.get(kobleFra)!, 'ut'); return <line x1={x * U} y1={y * U} x2={mus[0] * U} y2={mus[1] * U} stroke="var(--sv-gull)" strokeWidth={2} strokeDasharray="5 4" pointerEvents="none" />; })()}
            {modell.elementer.map(e => {
              const sel = valgt?.el === e.id;
              return (
                <g key={e.id} transform={`translate(${e.x * U},${e.y * U})`} className={sel ? 'sv-valgt' : undefined}>
                  <g onPointerDown={ev => ned(ev, e.id)} style={{ cursor: 'grab' }}>
                    {e.type === 'inn' || e.type === 'ut' ? (
                      <>
                        <rect x={e.type === 'inn' ? -40 : 0} y={-14} width={40} height={28} rx={8} fill={sel ? 'var(--sv-gull-tone)' : 'var(--sv-flate2)'} stroke={sel ? 'var(--sv-gull)' : 'var(--sv-linje)'} />
                        <text x={e.type === 'inn' ? -20 : 20} y={5} textAnchor="middle" fontFamily="Sora" fontWeight={600} fontSize={14} fill="currentColor">{e.navn}</text>
                      </>
                    ) : (
                      <><rect x={-44} y={-24} width={88} height={48} fill="transparent" /><Port type={e.type} /></>
                    )}
                  </g>
                  {e.type !== 'ut' && (() => { const [px] = pinne(e, 'ut'); return (
                    <circle cx={(px - e.x) * U} cy={0} r={7} fill={kobleFra === e.id ? 'var(--sv-gull)' : 'currentColor'} style={{ cursor: 'crosshair' }}
                      onPointerDown={ev => trykkUt(ev, e.id)}><title>Koble fra denne utgangen</title></circle>
                  ); })()}
                  {Array.from({ length: antallInn(e.type) }, (_, j) => { const [px, py] = pinne(e, j + 1); return (
                    <circle key={j} cx={(px - e.x) * U} cy={(py - e.y) * U} r={kobleFra ? 8 : 6} fill="var(--sv-flate)" stroke={kobleFra ? 'var(--sv-gull)' : 'currentColor'} strokeWidth={2}
                      style={{ cursor: kobleFra ? 'copy' : 'default' }} onPointerDown={ev => trykkInn(ev, e.id, j + 1)}><title>Inngang {j + 1}</title></circle>
                  ); })}
                </g>
              );
            })}
          </svg>
        </div>
        <div className="sv-panel">
          <div className="sv-hint">Dra portene på plass. Trykk på en utgang (●), så på en inngang (○) for å koble dem. Trykk på en ledning for å velge den.</div>
          {kobleFra && <div className="sv-kort sv-hint" style={{ borderColor: 'var(--sv-gull)' }}>Velg inngangen ledningen skal til. <button className="sv-knapp sv-liten" onClick={() => setKobleFra(null)}>Avbryt</button></div>}
          {v && (v.type === 'inn' || v.type === 'ut') && (
            <label className="sv-felt">Navn
              <input className="sv-mono" value={v.navn || ''} onChange={e => sett({ ...modell, elementer: modell.elementer.map(x => (x.id === v.id ? { ...x, navn: e.target.value } : x)) })} />
            </label>
          )}
          {v && PORTER[v.type] && (
            <label className="sv-felt">Porttype
              <select value={v.type} onChange={e => sett({ ...modell, elementer: modell.elementer.map(x => (x.id === v.id ? { ...x, type: e.target.value } : x)), koblinger: antallInn(e.target.value) === 1 ? modell.koblinger.filter(k => !(k.til === v.id && (k.pinne || 1) > 1)) : modell.koblinger })}>
                {Object.entries(PORTER).map(([t, p]) => <option key={t} value={t}>{p.navn}</option>)}
              </select>
            </label>
          )}
          <div className="sv-kort" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span className="sv-hint">Utgangene</span>
            {uttrykk.length ? uttrykk.map((u, i) => <Tex key={i} src={`${u.navn ? u.navn + ' = ' : ''}${u.tex}`} />) : <span className="sv-hint">Legg til en utgang.</span>}
          </div>
          <label className="sv-felt">Lag fra uttrykk
            <input className="sv-mono" value={fra} onChange={e => setFra(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') lagFra(); }} placeholder="(A AND B) OR NOT C" />
          </label>
          <button className="sv-knapp" onClick={lagFra}>Lag kretsen</button>
          {feil && <div className="sv-feil">ⓘ {feil}</div>}
        </div>
      </div>
      <TekstOgEtikett modell={modell} sett={sett} />
    </>
  );
}
