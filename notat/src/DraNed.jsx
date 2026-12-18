import React, { useEffect, useRef, useState } from 'react';
import { GRENSE, trekk } from './oppdater.mjs';

export default function DraNed({ oppdater }) {
  const merke = useRef(null), kall = useRef(oppdater);
  kall.current = oppdater;
  const [tekst, vis] = useState('');
  useEffect(() => {
    const rull = merke.current.parentElement;
    let start, dy = 0, opptatt = false;
    const avbryt = () => { start = null; dy = 0; if (!opptatt) vis(''); };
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
      vis(dy >= GRENSE ? 'Slipp for å oppdatere' : dy > 5 ? 'Dra ned for å oppdatere' : '');
    };
    const slipp = async () => {
      const klar = start && dy >= GRENSE && !opptatt;
      avbryt();
      if (!klar) return;
      opptatt = true;
      vis('Synkroniserer …');
      try { await kall.current(); } finally { opptatt = false; vis(''); }
    };
    const lyttere = [['touchstart', begynn], ['touchmove', flytt], ['touchend', slipp], ['touchcancel', avbryt]];
    for (const [navn, f] of lyttere) rull.addEventListener(navn, f, { passive: navn !== 'touchmove' });
    return () => { for (const [navn, f] of lyttere) rull.removeEventListener(navn, f); };
  }, []);
  return <div ref={merke} role="status" className="dra-oppdater" hidden={!tekst}>{tekst}</div>;
}
