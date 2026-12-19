// «Hva er nytt i Skjold Media»: arket som forteller om nyheter etter en oppdatering (listen står i nyheter.ts).
// Smal skjerm: legger seg nederst i nesten full høyde og kan dras ned. Bred skjerm: står midt på skjermen.
// Bla med fingeren (innholdet følger fingeren, motstand i endene), med piltastene, prikkene eller «Neste».
// Esc, bakgrunnen og «Fortsett» på siste nyhet lukker. Arket glir ut før onFerdig kalles.
// Bevegelse: tokenene i tokens.css (docs/bevegelse.md). «Reduser bevegelse»: bare en kort toning.
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import type { Nyhet } from './nyheter';
import { Tegning } from './Tegning';
import '../styles/nyheter.css';

const UT_MS = 240; // --dur-3-out
const reduser = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Motstand: jo lenger du drar, jo mindre flytter det seg. */
const gummi = (d: number, maks: number) => maks * (1 - 1 / (d / maks + 1));

interface Dra {
  id: number;
  x0: number;
  y0: number;
  modus: 'bla' | 'lukk' | 'av' | null;
  d: number;
  fart: number;
  t: number;
}

export function Nyheter({ nyheter, onFerdig }: { nyheter: Nyhet[]; onFerdig: () => void }) {
  const [i, setI] = useState(0);
  const [retning, setRetning] = useState(0);
  const [ut, setUt] = useState(false);
  const ark = useRef<HTMLDivElement>(null);
  const innhold = useRef<HTMLDivElement>(null);
  const knapp = useRef<HTMLButtonElement>(null);
  const dra = useRef<Dra | null>(null);
  const ferdigRef = useRef(onFerdig);
  ferdigRef.current = onFerdig;
  const utRef = useRef(false);

  const siste = i >= nyheter.length - 1;
  const n = nyheter[Math.min(i, nyheter.length - 1)];

  const bla = (d: number) => {
    const ny = Math.max(0, Math.min(nyheter.length - 1, i + d));
    if (ny === i) return;
    setRetning(ny > i ? 1 : -1);
    setI(ny);
  };
  const ferdig = () => {
    if (utRef.current) return;
    utRef.current = true;
    setUt(true);
    window.setTimeout(() => ferdigRef.current(), reduser() ? 100 : UT_MS);
  };
  const ferdigFn = useRef(ferdig);
  ferdigFn.current = ferdig;
  const blaFn = useRef(bla);
  blaFn.current = bla;

  useEffect(() => {
    const forrige = document.activeElement as HTMLElement | null;
    knapp.current?.focus();
    document.body.classList.add('has-modal');
    const tast = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        ferdigFn.current();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        blaFn.current(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        blaFn.current(-1);
      } else if (e.key === 'Tab') {
        // Fokus blir i arket
        const f = Array.from(ark.current?.querySelectorAll<HTMLElement>('button') ?? []);
        if (!f.length) return;
        const idx = f.indexOf(document.activeElement as HTMLElement);
        if (e.shiftKey && idx <= 0) {
          e.preventDefault();
          f[f.length - 1].focus();
        } else if (!e.shiftKey && idx === f.length - 1) {
          e.preventDefault();
          f[0].focus();
        }
      }
    };
    window.addEventListener('keydown', tast, true);
    return () => {
      window.removeEventListener('keydown', tast, true);
      if (!document.querySelector('.modal')) document.body.classList.remove('has-modal');
      forrige?.focus?.();
    };
  }, []);

  // Én håndtering for begge retninger: den første bevegelsen avgjør om det er bla (sideveis) eller lukk (ned).
  const ned = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' || utRef.current) return;
    if ((e.target as HTMLElement).closest('button')) return;
    dra.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, modus: null, d: 0, fart: 0, t: e.timeStamp };
  };
  const flytt = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = dra.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x0;
    const dy = e.clientY - g.y0;
    if (!g.modus) {
      if (Math.hypot(dx, dy) < 8) return;
      const smal = matchMedia('(max-width: 640px)').matches;
      g.modus = Math.abs(dx) > Math.abs(dy) ? 'bla' : smal && dy > 0 ? 'lukk' : 'av';
      const el = g.modus === 'bla' ? innhold.current : g.modus === 'lukk' ? ark.current : null;
      if (el) {
        el.classList.add('is-dragging');
        e.currentTarget.setPointerCapture(e.pointerId);
      }
    }
    if (g.modus === 'av') return;
    const d = g.modus === 'bla' ? dx : dy;
    const dt = Math.max(1, e.timeStamp - g.t);
    g.fart = 0.3 * g.fart + 0.7 * ((d - g.d) / dt);
    g.t = e.timeStamp;
    if (g.modus === 'bla') {
      // Motstand når det ikke finnes flere nyheter den veien
      const kant = (dx > 0 && i === 0) || (dx < 0 && siste);
      g.d = kant ? Math.sign(dx) * gummi(Math.abs(dx), 50) : dx;
      if (innhold.current) {
        innhold.current.style.transform = `translateX(${g.d}px)`;
        innhold.current.style.opacity = String(1 - Math.min(0.5, Math.abs(g.d) / 400));
      }
    } else {
      g.d = dy >= 0 ? dy : -gummi(-dy, 30);
      if (ark.current) ark.current.style.transform = `translateY(${g.d}px)`;
    }
  };
  const slipp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = dra.current;
    if (!g || g.id !== e.pointerId) return;
    dra.current = null;
    if (!g.modus || g.modus === 'av') return;
    if (g.modus === 'bla') {
      const el = innhold.current;
      if (!el) return;
      el.classList.remove('is-dragging');
      const d = (g.d < -60 || g.fart < -0.45) && !siste ? 1 : (g.d > 60 || g.fart > 0.45) && i > 0 ? -1 : 0;
      el.style.transform = '';
      el.style.opacity = '';
      if (d) bla(d);
      return;
    }
    const el = ark.current;
    if (!el) return;
    el.classList.remove('is-dragging');
    const h = el.getBoundingClientRect().height;
    if (g.d > Math.min(140, h * 0.3) || (g.fart > 0.55 && g.d > 10)) {
      // ut videre fra der fingeren slapp
      el.style.setProperty('--drag-y', `${Math.max(0, g.d)}px`);
      el.style.transform = '';
      ferdig();
    } else {
      el.style.transform = '';
    }
  };

  if (!n) return null;
  const lukker = ut ? ' is-closing' : '';
  return createPortal(
    <div className={'nyh-bakgrunn' + lukker} onMouseDown={(e) => e.target === e.currentTarget && ferdig()}>
      <div
        ref={ark}
        className={'nyh' + lukker}
        role="dialog"
        aria-modal="true"
        aria-label="Nytt i Skjold Media"
        onPointerDown={ned}
        onPointerMove={flytt}
        onPointerUp={slipp}
        onPointerCancel={slipp}
      >
        <span className="nyh__grep" aria-hidden />
        <div ref={innhold} className="nyh__innhold">
          <div key={i} className={'nyh__side' + (retning > 0 ? ' fra-hoyre' : retning < 0 ? ' fra-venstre' : '')} aria-live="polite">
            <div className="nyh__bilde">
              <Tegning navn={n.tegning} />
              <span className="nyh__merke">Nytt i Skjold Media</span>
            </div>
            <div className="nyh__tekst">
              <h2 className="nyh__tittel">{n.tittel}</h2>
              <p className="nyh__brod">{n.tekst}</p>
            </div>
          </div>
        </div>
        {nyheter.length > 1 && (
          <div className="nyh__prikker">
            {nyheter.map((x, k) => (
              <button
                key={x.id}
                type="button"
                className={'nyh__prikk' + (k === i ? ' is-on' : '')}
                aria-label={`Nyhet ${k + 1} av ${nyheter.length}`}
                aria-current={k === i ? 'true' : undefined}
                onClick={() => bla(k - i)}
              />
            ))}
          </div>
        )}
        <div className="nyh__bunn">
          <button ref={knapp} type="button" className="nyh__knapp" onClick={() => (siste ? ferdig() : bla(1))}>
            {siste ? 'Fortsett' : 'Neste'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
