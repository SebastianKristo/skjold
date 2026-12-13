import React, { useRef, useState } from 'react';
import { Mark, GlimtTegn } from './icons.jsx';
import { haptikk } from './haptikk.js';
import { gummi, reduser, KURVE } from './bevegelse.js';

// «Nytt i Skjold Notat»: arket som forteller om nyheter etter en oppdatering (listen står i nyheter.mjs).
// Legger seg nederst i nesten full høyde. Flere nyheter: bla med fingeren eller knappen.
// Brukes på iPhone nå. Komponenten tåler bredt oppsett (iPad, Mac, web): da står arket midt på skjermen.
// Bevegelse: innholdet følger fingeren sideveis (motstand i endene), og den neste nyheten glir inn fra riktig side.
// Dra arket ned for å lukke det (iPhone). Arket glir ut før onFerdig kalles.
export default function Nyheter({ nyheter, bredt, onFerdig }) {
  const [i, setI] = useState(0), [retning, setRetning] = useState(0), [ut, setUt] = useState(false);
  const ark = useRef(null), innhold = useRef(null), dra = useRef(null);
  if (!nyheter?.length) return null;
  const n = nyheter[Math.min(i, nyheter.length - 1)], siste = i >= nyheter.length - 1;
  const bla = d => { const ny = Math.max(0, Math.min(nyheter.length - 1, i + d)); if (ny === i) return; setRetning(ny > i ? 1 : -1); setI(ny); haptikk.valg(); };
  const ferdig = () => { if (ut) return; setUt(true); setTimeout(onFerdig, reduser() ? 100 : 260); };

  // Én håndtering for begge retninger: den første bevegelsen avgjør om det er bla (sideveis) eller lukk (ned)
  const ned = e => {
    if (e.pointerType === 'mouse' || ut) return;
    dra.current = { x0: e.clientX, y0: e.clientY, modus: null, d: 0, fart: 0, t: performance.now(), sist: 0 };
  };
  const flytt = e => {
    const g = dra.current; if (!g) return;
    const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
    if (!g.modus) {
      if (Math.hypot(dx, dy) < 8) return;
      g.modus = Math.abs(dx) > Math.abs(dy) ? 'bla' : (!bredt && dy > 0 ? 'lukk' : 'av');
      const el = g.modus === 'bla' ? innhold.current : g.modus === 'lukk' ? ark.current : null;
      if (el) { el.style.transition = 'none'; el.style.animation = 'none'; }
    }
    if (g.modus === 'av') return;
    const d = g.modus === 'bla' ? dx : dy, nå = performance.now();
    g.fart = g.fart * .3 + (d - g.sist) / Math.max(1, nå - g.t) * .7; g.sist = d; g.t = nå;
    if (g.modus === 'bla') {
      // Motstand når det ikke finnes flere nyheter den veien
      const kant = (dx > 0 && i === 0) || (dx < 0 && siste);
      g.d = kant ? Math.sign(dx) * gummi(Math.abs(dx), 50) : dx;
      innhold.current.style.transform = `translateX(${g.d}px)`;
      innhold.current.style.opacity = String(1 - Math.min(.5, Math.abs(g.d) / 400));
    } else {
      g.d = dy >= 0 ? dy : -gummi(-dy, 30);
      ark.current.style.transform = `translateY(${g.d}px)`;
    }
  };
  const slipp = () => {
    const g = dra.current; dra.current = null; if (!g?.modus || g.modus === 'av') return;
    if (g.modus === 'bla') {
      const el = innhold.current, d = (g.d < -60 || g.fart < -.45) && !siste ? 1 : (g.d > 60 || g.fart > .45) && i > 0 ? -1 : 0;
      // Den nye nyheten tar over med inn-animasjonen; ellers fjærer innholdet tilbake
      el.style.transition = d ? 'none' : `transform 340ms ${KURVE.slipp}, opacity 200ms`;
      el.style.transform = ''; el.style.opacity = '';
      if (d) bla(d);
      return;
    }
    const el = ark.current, h = el.getBoundingClientRect().height;
    if (g.d > Math.min(140, h * .3) || (g.fart > .55 && g.d > 10)) {
      el.dataset.dratt = '';
      el.style.transition = `transform ${Math.round(Math.max(120, Math.min(220, (h - g.d) / Math.max(g.fart, 1.4))))}ms ${KURVE.inn}`;
      el.style.transform = `translateY(${h + 40}px)`;
      ferdig();
    } else { el.style.transition = `transform 380ms ${KURVE.slipp}`; el.style.transform = ''; }
  };

  const plass = bredt
    ? { left: '50%', top: '50%', transform: 'translate(-50%, -50%)', width: 'min(440px, calc(100vw - 32px))', height: 'min(720px, calc(100vh - 64px))' }
    : { left: 8, right: 8, bottom: 'max(8px, env(safe-area-inset-bottom))', top: 'calc(env(safe-area-inset-top) + 14px)' };
  const lukker = ut ? ' lukker' : '';
  return <>
    <div className={'anim-tone' + lukker} onClick={ferdig} style={{ position: 'fixed', inset: 0, zIndex: 90, background: 'rgba(0,0,0,.5)' }} />
    {/* Bredt oppsett: et omslag sentrerer arket, så animasjonen ikke overstyrer plasseringen */}
    <div style={bredt ? { position: 'fixed', zIndex: 91, ...plass } : { display: 'contents' }}>
    <div ref={ark} role="dialog" aria-modal="true" aria-label="Nytt i Skjold Notat" className={(bredt ? 'anim-dialog' : 'anim-ark') + lukker}
      onPointerDown={ned} onPointerMove={flytt} onPointerUp={slipp} onPointerCancel={slipp}
      style={{ ...(bredt ? { position: 'absolute', inset: 0 } : { position: 'fixed', zIndex: 91, ...plass }), touchAction: 'none', boxSizing: 'border-box', borderRadius: 40, background: 'var(--s1)', color: 'var(--text)',
        boxShadow: '0 -10px 50px rgba(0,0,0,.45), inset 0 0 0 .5px rgba(255,255,255,.08)', display: 'flex', flexDirection: 'column', overflow: 'hidden', fontFamily: 'var(--font)' }}>
      <div ref={innhold} style={{ flex: '1 1 auto', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div key={i} className={retning > 0 ? 'anim-fra-hoyre' : retning < 0 ? 'anim-fra-venstre' : undefined} style={{ flex: '1 1 auto', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ flex: '1 1 auto', minHeight: 0, margin: 10, borderRadius: 32, overflow: 'hidden', background: 'linear-gradient(160deg, #f6d78f 0%, #e9b85a 45%, #c98a2c 100%)', display: 'grid', placeItems: 'center', position: 'relative' }}>
        <Illustrasjon navn={n.illustrasjon} />
        <div style={{ position: 'absolute', left: 20, top: 18, display: 'flex', alignItems: 'center', gap: 8, color: '#2a1d06', fontSize: 13, fontWeight: 600, letterSpacing: '.02em' }}>
          <span style={{ width: 26, height: 26, borderRadius: 13, background: '#141416', display: 'grid', placeItems: 'center' }}><Mark size={12} color="#ffffff" mid="#D9A441" /></span>Nytt i Skjold Notat{n.versjon ? ` ${n.versjon}` : ''}</div>
      </div>
      <div style={{ flex: 'none', padding: '14px 28px 0' }}>
        <div style={{ fontSize: 24, fontWeight: 700, lineHeight: 1.2, marginBottom: 10 }}>{n.tittel}</div>
        <div style={{ fontSize: 17, lineHeight: 1.45, color: 'var(--muted)' }}>{n.tekst}</div>
      </div>
      </div></div>
      {nyheter.length > 1 && <div style={{ display: 'flex', justifyContent: 'center', gap: 7, padding: '18px 0 0' }}>
        {nyheter.map((x, k) => <span key={x.id} role="button" aria-label={`Nyhet ${k + 1} av ${nyheter.length}`} onClick={() => bla(k - i)}
          style={{ width: 7, height: 7, borderRadius: 4, cursor: 'pointer', background: k === i ? 'var(--text)' : 'var(--s6)', transform: k === i ? 'scale(1.25)' : 'none', transition: 'transform var(--middels) var(--fjær), background var(--middels)' }} />)}</div>}
      <div style={{ flex: 'none', padding: '22px 22px 18px' }}>
        <button type="button" className="press" onClick={() => siste ? ferdig() : bla(1)}
          style={{ width: '100%', height: 56, border: 0, borderRadius: 28, background: 'linear-gradient(180deg, #F0C46A, #D9A441)', color: '#0B0B0C', font: 'inherit', fontSize: 17, fontWeight: 600, cursor: 'pointer' }}>
          {siste ? 'Skjønner' : 'Neste'}</button>
      </div>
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
    {/* Toppfeltet som når du leser: tilbake, angre for seg og kapselen med del og ⋯ */}
    <circle cx="76" cy="42" r="10" fill="#3a3a3c" />
    <path d="M78 37.5l-4.5 4.5 4.5 4.5" stroke="#f2f2ee" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="114" cy="42" r="10" fill="#3a3a3c" />
    <path d="M111 44.5l-3-3 3-3M108 41.5h6a3.2 3.2 0 0 1 0 6.4h-2" stroke="#f2f2ee" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="128" y="32" width="44" height="20" rx="10" fill="#3a3a3c" />
    <path d="M141 46v-8M138 40.5l3-3 3 3" stroke="#f2f2ee" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    {[155, 160, 165].map(x => <circle key={x} cx={x} cy="42" r="1.4" fill="#f2f2ee" />)}
    {/* Stor tittel, teksten og håndtaket til høyre på linja med markøren */}
    <rect x="70" y="64" width="80" height="13" rx="3.5" fill="#f2f2ee" />
    {[90, 102, 114, 126].map((y, k) => <rect key={y} x="70" y={y} width={[98, 90, 92, 60][k]} height="5" rx="2.5" fill="#5a5a5e" />)}
    <rect x="132" y="122" width="2" height="12" rx="1" fill="#D9A441" />
    {[0, 1].map(c => [0, 1, 2].map(r => <circle key={c + '-' + r} cx={173 + c * 3.5} cy={124 + r * 3.5} r="1" fill="#8b8b86" />))}
    {/* Skrivelinja over tastaturet: + KI bilde lydnotat B | tastatur */}
    <rect x="64" y="180" width="112" height="20" rx="10" fill="#3a3a3e" opacity=".95" />
    <path d="M76 186.5v7M72.5 190h7" stroke="#f2f2ee" strokeWidth="1.4" strokeLinecap="round" />
    <path d="M92 185.5c.3 2.4 1.3 3.4 3.7 3.7-2.4.3-3.4 1.3-3.7 3.7-.3-2.4-1.3-3.4-3.7-3.7 2.4-.3 3.4-1.3 3.7-3.7z" fill="#F0C46A" />
    <rect x="104" y="186" width="9" height="8" rx="2" stroke="#f2f2ee" strokeWidth="1.2" fill="none" />
    <rect x="121" y="185.5" width="7" height="9" rx="1.5" stroke="#f2f2ee" strokeWidth="1.2" fill="none" />
    <text x="139" y="194" fontSize="9.5" fontWeight="800" fill="#f2f2ee" fontFamily="Sora, sans-serif">B</text>
    <rect x="151" y="185" width=".8" height="10" fill="#f2f2ee" opacity=".35" />
    <rect x="157" y="186" width="11" height="6" rx="1.5" stroke="#f2f2ee" strokeWidth="1.1" fill="none" />
    <path d="M160.5 194.5l2 1.5 2-1.5" stroke="#f2f2ee" strokeWidth="1.1" fill="none" strokeLinecap="round" />
    <rect x="58" y="206" width="124" height="48" fill="#d4d4d2" />
    {[0, 1, 2].map(r => [0, 1, 2, 3, 4, 5, 6, 7].map(c => <rect key={r + '-' + c} x={63 + c * 14.6} y={212 + r * 13} width="11" height="9" rx="2" fill="#ffffff" />))}
  </svg>;
  if (navn === 'ny-side') return <svg viewBox="0 0 240 260" style={{ width: '62%', maxWidth: 240, maxHeight: '88%' }} aria-hidden="true">
    {/* Telefonen med siden */}
    <rect x="52" y="14" width="136" height="246" rx="26" fill="#141416" />
    <rect x="58" y="20" width="124" height="234" rx="21" fill="#1c1c1f" />
    {/* Tilbake øverst til venstre, del og ⋯ til høyre */}
    <circle cx="76" cy="40" r="10" fill="#3a3a3c" />
    <path d="M78 35.5l-4.5 4.5 4.5 4.5" stroke="#f2f2ee" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="128" y="30" width="44" height="20" rx="10" fill="#3a3a3c" />
    <path d="M141 44v-8M138 38.5l3-3 3 3" stroke="#f2f2ee" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    {[155, 160, 165].map(x => <circle key={x} cx={x} cy="40" r="1.4" fill="#f2f2ee" />)}
    {/* Tittel og tekst */}
    <rect x="70" y="64" width="78" height="11" rx="4" fill="#f2f2ee" />
    {[86, 97, 108, 119].map((y, k) => <rect key={y} x="70" y={y} width={[100, 92, 98, 64][k]} height="5" rx="2.5" fill="#4a4a4f" />)}
    {/* ⋯-menyen: glass med to store valg og rader */}
    <rect x="98" y="132" width="76" height="80" rx="16" fill="#2c2c30" stroke="#46464c" strokeWidth=".8" />
    <rect x="104" y="138" width="31" height="20" rx="8" fill="#3a3a3f" /><rect x="137" y="138" width="31" height="20" rx="8" fill="#3a3a3f" />
    <path d="M119.5 142.5l1.5 3 3.3.5-2.4 2.3.6 3.3-3-1.6-3 1.6.6-3.3-2.4-2.3 3.3-.5z" fill="#F0C46A" />
    <path d="M150 150l4-4M149 146.5a2 2 0 0 1 2.8 0M155 153.5a2 2 0 0 1-2.8 0" stroke="#f2f2ee" strokeWidth="1.2" fill="none" strokeLinecap="round" />
    {[166, 176, 186].map(y => <g key={y}><circle cx="108" cy={y} r="2.4" fill="#bdbdb7" /><rect x="114" y={y - 2} width="40" height="4" rx="2" fill="#bdbdb7" /></g>)}
    <circle cx="108" cy="199" r="2.4" fill="#ec8c8c" /><rect x="114" y="197" width="46" height="4" rx="2" fill="#ec8c8c" />
    {/* Nederst: ☰, «Spør Glimt» og ny side */}
    <circle cx="74" cy="236" r="10" fill="#3a3a3c" />
    {[232, 236, 240].map(y => <rect key={y} x="69" y={y - .7} width="10" height="1.4" rx=".7" fill="#f2f2ee" />)}
    <rect x="88" y="226" width="64" height="20" rx="10" fill="#3a3a3c" />
    <g transform="translate(91 229)"><circle cx="7" cy="7" r="7" fill="#f4f3ef" /><g transform="translate(1.5 1.5)"><GlimtTegn size={11} /></g></g>
    <rect x="108" y="234" width="34" height="4" rx="2" fill="#8b8b86" />
    <circle cx="166" cy="236" r="10" fill="#3a3a3c" />
    <path d="M165 231.5h-3.5a1.5 1.5 0 0 0-1.5 1.5v7a1.5 1.5 0 0 0 1.5 1.5h7a1.5 1.5 0 0 0 1.5-1.5V237M168.5 230.5l2 2-5 5-2.5.5.5-2.5z" stroke="#f2f2ee" strokeWidth="1.2" fill="none" strokeLinejoin="round" />
  </svg>;
  if (navn === 'ki-oppsett') return <svg viewBox="0 0 240 260" style={{ width: '62%', maxWidth: 240, maxHeight: '88%' }} aria-hidden="true">
    {/* Telefonen med KI-arket */}
    <rect x="52" y="14" width="136" height="246" rx="26" fill="#141416" />
    <rect x="58" y="20" width="124" height="234" rx="21" fill="#1c1c1f" />
    {/* Glimt-merket og modellvelgeren øverst */}
    <g transform="translate(68 32)"><circle cx="11" cy="11" r="11" fill="#0b0b0c" /><g transform="translate(3 3)"><GlimtTegn size={16} /></g></g>
    <rect x="96" y="35" width="76" height="16" rx="8" fill="#3a3a3c" />
    <circle cx="106" cy="43" r="4" fill="#86b6ec" />
    <rect x="114" y="41" width="40" height="4" rx="2" fill="#f2f2ee" />
    <path d="M160 41.5l3 3 3-3" stroke="#8b8b86" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    {/* Kortet for Gemini Flash: gratis */}
    <rect x="66" y="62" width="108" height="86" rx="14" fill="#26262a" />
    <rect x="76" y="72" width="20" height="20" rx="6" fill="#1c3450" />
    <path d="M86 75c.4 3.2 2.8 5.6 6 6-3.2.4-5.6 2.8-6 6-.4-3.2-2.8-5.6-6-6 3.2-.4 5.6-2.8 6-6z" fill="#86b6ec" />
    <rect x="102" y="74" width="50" height="6" rx="3" fill="#f2f2ee" />
    <rect x="102" y="84" width="26" height="8" rx="4" fill="#1f3a28" /><rect x="106" y="87" width="18" height="2.4" rx="1.2" fill="#7fc495" />
    <rect x="76" y="100" width="88" height="16" rx="6" fill="#37373c" />
    {[84, 92, 100, 108, 116, 124].map(x => <circle key={x} cx={x} cy="108" r="2" fill="#bdbdb7" />)}
    <rect x="76" y="124" width="34" height="14" rx="7" fill="#37373c" />
    <rect x="116" y="124" width="34" height="14" rx="7" fill="#F0C46A" />
    <path d="M128 131l3 3 5.5-6" stroke="#0B0B0C" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    {/* Kortet for Claude: betales per bruk */}
    <rect x="66" y="156" width="108" height="86" rx="14" fill="#26262a" />
    <rect x="76" y="166" width="20" height="20" rx="6" fill="#3f3216" />
    <path d="M86 169.5v13M79.5 176h13M81.4 171.4l9.2 9.2M90.6 171.4l-9.2 9.2" stroke="#f0c46a" strokeWidth="2" strokeLinecap="round" />
    <rect x="102" y="168" width="44" height="6" rx="3" fill="#f2f2ee" />
    <rect x="102" y="178" width="34" height="8" rx="4" fill="#2e2e33" /><rect x="106" y="181" width="26" height="2.4" rx="1.2" fill="#bdbdb7" />
    <rect x="76" y="194" width="88" height="16" rx="6" fill="#37373c" />
    <rect x="84" y="200" width="40" height="4" rx="2" fill="#66666a" />
    <rect x="76" y="218" width="34" height="14" rx="7" fill="#37373c" />
    <rect x="116" y="218" width="34" height="14" rx="7" fill="#f2f2ee" />
  </svg>;
  return <span style={{ width: 120, height: 120, borderRadius: 60, background: '#141416', display: 'grid', placeItems: 'center' }}><Mark size={52} color="#ffffff" mid="#D9A441" /></span>;
}
