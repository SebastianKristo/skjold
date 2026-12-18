import React, { useEffect, useRef, useState } from 'react';
import { GRENSE, trekk, draVisning } from './oppdater.mjs';
import { haptikk } from './haptikk.js';

export default function DraNed({ oppdater, ios }) {
  const [avstand, settAvstand] = useState(0);
  const [venter, settVenter] = useState(false);
  const merke = useRef(null), kall = useRef(oppdater);
  kall.current = oppdater;
  const [tekst, vis] = useState('');
  useEffect(() => {
    const rull = merke.current.parentElement;
    let start, dy = 0, opptatt = false, dunk = false;
    const avbryt = () => { start = null; dy = 0; dunk = false; if (ios) settAvstand(0); if (!opptatt) vis(''); };
    const begynn = e => {
      avbryt();
      if (opptatt || rull.scrollTop > 0 || e.touches.length !== 1 || e.touches[0].clientX < 32 ||
          e.target.closest('button,input,textarea,select,a,.blk-handle,.col-gap,[role="slider"]') ||
          window.getSelection()?.isCollapsed === false) return;
      for (let el = e.target; el && el !== rull; el = el.parentElement) {
        if (el.scrollTop > 0 || (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY))) return;
      }
      const { clientX: x, clientY: y } = e.touches[0];
      start = { x, y };
    };
    const flytt = e => {
      if (!start) return;
      dy = e.touches.length === 1 ? trekk(start, e.touches[0], rull.scrollTop) : null;
      if (dy === null) return avbryt();
      if (dy > 5 && e.cancelable) e.preventDefault();
      if (ios) {
        settAvstand(dy);
        if (!dunk && dy >= GRENSE) { haptikk.lett(); dunk = true; }
      }
      vis(dy >= GRENSE ? 'Slipp for å oppdatere' : dy > 5 ? 'Dra ned for å oppdatere' : '');
    };
    const slipp = async () => {
      const klar = start && dy >= GRENSE && !opptatt;
      avbryt();
      if (!klar) return;
      opptatt = true;
      vis('Synkroniserer …');
      if (ios) settVenter(true);
      try {
        const jobb = kall.current();
        // La også en rask oppdatering få en rolig overgang.
        if (ios) await Promise.all([jobb, new Promise(ok => setTimeout(ok, 420))]);
        else await jobb;
      } finally { opptatt = false; settVenter(false); vis(''); }
    };
    const lyttere = [['touchstart', begynn], ['touchmove', flytt], ['touchend', slipp], ['touchcancel', avbryt]];
    for (const [navn, f] of lyttere) rull.addEventListener(navn, f, { passive: navn !== 'touchmove' });
    return () => { for (const [navn, f] of lyttere) rull.removeEventListener(navn, f); };
  }, [ios]);
  if (ios) {
    const { høyde, streker } = draVisning(avstand, venter);
    return <div ref={merke} className="ios-oppdater" data-drar={avstand > 0} data-venter={venter}
      style={{ height: høyde }}>
      <span role="status" className="ios-oppdater-tekst">{tekst}</span>
      <svg aria-hidden="true" width="28" height="28" viewBox="0 0 28 28">
        {Array.from({ length: 8 }, (_, i) => <line key={i} x1="14" y1="2.5" x2="14" y2="8"
          transform={`rotate(${i * 45} 14 14)`} stroke="currentColor" strokeWidth="3.2" strokeLinecap="round"
          opacity={venter || avstand === 0 ? .18 + i * .115 : i < streker ? .8 : 0} />)}
      </svg>
    </div>;
  }
  return <div ref={merke} role="status" className="dra-oppdater" hidden={!tekst}>{tekst}</div>;
}
