import React, { useRef, useState } from 'react';
import { Mark } from './icons.jsx';

// «Nytt i Skjold Notat»: arket som forteller om nyheter etter en oppdatering (listen står i nyheter.mjs).
// Legger seg nederst i nesten full høyde. Flere nyheter: bla med fingeren eller knappen.
// Brukes på iPhone nå. Komponenten tåler bredt oppsett (iPad, Mac, web): da står arket midt på skjermen.
export default function Nyheter({ nyheter, bredt, onFerdig }) {
  const [i, setI] = useState(0), start = useRef(null);
  if (!nyheter?.length) return null;
  const n = nyheter[Math.min(i, nyheter.length - 1)], siste = i >= nyheter.length - 1;
  const bla = d => setI(x => Math.max(0, Math.min(nyheter.length - 1, x + d)));
  const ark = bredt
    ? { left: '50%', top: '50%', transform: 'translate(-50%, -50%)', width: 'min(440px, calc(100vw - 32px))', height: 'min(720px, calc(100vh - 64px))' }
    : { left: 8, right: 8, bottom: 'max(8px, env(safe-area-inset-bottom))', top: 'calc(env(safe-area-inset-top) + 14px)' };
  return <>
    <div className="anim-tone" onClick={onFerdig} style={{ position: 'fixed', inset: 0, zIndex: 90, background: 'rgba(0,0,0,.5)' }} />
    <div role="dialog" aria-modal="true" aria-label="Nytt i Skjold Notat" className={bredt ? 'anim-dialog' : 'anim-ark'}
      onTouchStart={e => { start.current = e.touches[0].clientX; }}
      onTouchEnd={e => { const s = start.current; start.current = null; if (s == null) return; const dx = e.changedTouches[0].clientX - s; if (Math.abs(dx) > 50) bla(dx < 0 ? 1 : -1); }}
      style={{ position: 'fixed', zIndex: 91, ...ark, boxSizing: 'border-box', borderRadius: 40, background: 'var(--s1)', color: 'var(--text)',
        boxShadow: '0 -10px 50px rgba(0,0,0,.45), inset 0 0 0 .5px rgba(255,255,255,.08)', display: 'flex', flexDirection: 'column', overflow: 'hidden', fontFamily: 'var(--font)' }}>
      <div style={{ flex: '1 1 auto', minHeight: 0, margin: 10, borderRadius: 32, overflow: 'hidden', background: 'linear-gradient(160deg, #f6d78f 0%, #e9b85a 45%, #c98a2c 100%)', display: 'grid', placeItems: 'center', position: 'relative' }}>
        <Illustrasjon navn={n.illustrasjon} />
        <div style={{ position: 'absolute', left: 20, top: 18, display: 'flex', alignItems: 'center', gap: 8, color: '#2a1d06', fontSize: 13, fontWeight: 600, letterSpacing: '.02em' }}>
          <span style={{ width: 26, height: 26, borderRadius: 13, background: '#141416', display: 'grid', placeItems: 'center' }}><Mark size={12} color="#ffffff" mid="#D9A441" /></span>Nytt i Skjold Notat{n.versjon ? ` ${n.versjon}` : ''}</div>
      </div>
      <div style={{ flex: 'none', padding: '14px 28px 0' }}>
        <div style={{ fontSize: 24, fontWeight: 700, lineHeight: 1.2, marginBottom: 10 }}>{n.tittel}</div>
        <div style={{ fontSize: 17, lineHeight: 1.45, color: 'var(--muted)' }}>{n.tekst}</div>
      </div>
      {nyheter.length > 1 && <div style={{ display: 'flex', justifyContent: 'center', gap: 7, padding: '18px 0 0' }}>
        {nyheter.map((x, k) => <span key={x.id} role="button" aria-label={`Nyhet ${k + 1} av ${nyheter.length}`} onClick={() => setI(k)}
          style={{ width: 7, height: 7, borderRadius: 4, cursor: 'pointer', background: k === i ? 'var(--text)' : 'var(--s6)' }} />)}</div>}
      <div style={{ flex: 'none', padding: '22px 22px 18px' }}>
        <button type="button" className="press" onClick={() => siste ? onFerdig() : bla(1)}
          style={{ width: '100%', height: 56, border: 0, borderRadius: 28, background: 'linear-gradient(180deg, #F0C46A, #D9A441)', color: '#0B0B0C', font: 'inherit', fontSize: 17, fontWeight: 600, cursor: 'pointer' }}>
          {siste ? 'Skjønner' : 'Neste'}</button>
      </div>
    </div>
  </>;
}

// Tegningene. Egne motiver i Skjold-stil.
function Illustrasjon({ navn }) {
  if (navn === 'skriveside') return <svg viewBox="0 0 240 260" style={{ width: '62%', maxWidth: 240, maxHeight: '88%' }} aria-hidden="true">
    {/* Telefonen */}
    <rect x="52" y="14" width="136" height="246" rx="26" fill="#141416" />
    <rect x="58" y="20" width="124" height="234" rx="21" fill="#232325" />
    {/* Toppfeltet: gull hake og verktøykapselen */}
    <circle cx="74" cy="44" r="9" fill="#F0C46A" />
    <path d="M70 44.5l3 3 5.5-6" stroke="#0B0B0C" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="89" y="35" width="85" height="18" rx="9" fill="#3a3a3c" />
    {[100, 116, 132, 148, 163].map((x, k) => <circle key={x} cx={x} cy="44" r="2.6" fill={k === 1 || k === 2 ? '#F0C46A' : k === 0 ? '#8b8b86' : '#f2f2ee'} />)}
    {/* Papiret */}
    <rect x="58" y="62" width="124" height="192" fill="#ffffff" />
    <rect x="70" y="76" width="70" height="9" rx="3" fill="#1c1c1d" />
    {[94, 106, 118, 130].map((y, k) => <rect key={y} x="70" y={y} width={[98, 90, 96, 60][k]} height="5" rx="2.5" fill="#cfcfc9" />)}
    <rect x="70" y="142" width="2" height="12" rx="1" fill="#D9A441" />
    {/* Formatkapselen over tastaturet */}
    <rect x="66" y="182" width="108" height="18" rx="9" fill="#b8b8b8" opacity=".9" />
    {[82, 101, 120, 139, 158].map(x => <rect key={x} x={x - 4} y="189" width="8" height="4" rx="2" fill="#2a2a2b" />)}
    <rect x="58" y="206" width="124" height="48" fill="#d4d4d2" />
    {[0, 1, 2].map(r => [0, 1, 2, 3, 4, 5, 6, 7].map(c => <rect key={r + '-' + c} x={63 + c * 14.6} y={212 + r * 13} width="11" height="9" rx="2" fill="#ffffff" />))}
  </svg>;
  return <span style={{ width: 120, height: 120, borderRadius: 60, background: '#141416', display: 'grid', placeItems: 'center' }}><Mark size={52} color="#ffffff" mid="#D9A441" /></span>;
}
