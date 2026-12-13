// «Hva er nytt»-arket for web-klientene, uten rammeverk (vanlig DOM), så Preact (Drive-web), React (Skjold Skriv) og
// de små Tauri-vinduene (Drive og Kontor for Mac og Windows) kan bruke det samme arket. Stilen står i ark.css.
// Kopi av drive/web/src/nyheter/ark.ts (Skjold Skriv bygges for seg, uten resten av repoet). Endrer du én, endre begge.
// Forbildet er Skjold Notat (notat/src/Nyheter.jsx):
// - Smalt vindu (telefon): arket legger seg nederst i nesten full høyde og glir opp. Dra det ned for å lukke.
// - Bredt vindu (iPad, Mac, web): arket står midt på skjermen og vokser fra 0,96.
// - Flere nyheter: bla med fingeren (motstand i endene), med prikkene, med piltastene eller med «Neste». Den siste har
//   «Fortsett». Esc, bakgrunnen og ✕ lukker også.
// - Bevegelse med de felles verdiene (docs/bevegelse.md: 120/220/340 ms, kurvene inn og ut). «Reduser bevegelse»:
//   bare korte toninger (ark.css).
import type { Nyhet } from './nyheter';

export interface ArkValg {
  /** Navnet i toppen: «Nytt i Skjold Drive». */
  app: string;
  /** Tegningene (SVG-tekst) etter navn. Nyheter uten tegning får Skjold-merket. */
  tegninger: Record<string, string>;
  /** Kalles når arket er lukket og borte, med id-ene til nyhetene som ble vist. */
  påFerdig?: (ids: string[]) => void;
  /** Alltid midt på skjermen. Standard: når vinduet er minst 700 px bredt. */
  bredt?: boolean;
  /** Hvor arket legges. Standard: document.body. */
  forelder?: HTMLElement;
}

// Skjold-kontomerket (fem stolper fra en felles topp), samme som på «Logg inn med Skjold».
const MERKE = '<svg viewBox="0 0 169.12 117.65" aria-hidden="true" focusable="false"><rect x="0" width="22.06" height="58.82" rx="11.03" fill="#fff"/><rect x="36.76" width="22.06" height="88.24" rx="11.03" fill="#fff"/><rect x="73.53" width="22.06" height="117.65" rx="11.03" fill="#D9A441"/><rect x="110.29" width="22.06" height="88.24" rx="11.03" fill="#fff"/><rect x="147.06" width="22.06" height="58.82" rx="11.03" fill="#fff"/></svg>';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
/** Motstand: jo lenger du drar forbi enden, jo mindre følger arket med. */
const gummi = (d: number, grense: number) => (d * grense) / (d + grense);
const redusert = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const INN = 'cubic-bezier(.2,.8,.2,1)';

let åpent: (() => void) | null = null;

/** Viser arket. Gir en funksjon som lukker det. Er et ark åpent fra før, lukkes det først. */
export function visNyhetsark(nyheter: Nyhet[], valg: ArkValg): () => void {
  if (!nyheter.length) return () => undefined;
  åpent?.();
  const bredt = valg.bredt ?? (typeof innerWidth === 'number' && innerWidth >= 700);
  const forrigeFokus = document.activeElement as HTMLElement | null;
  let i = 0;
  let ute = false;

  const rot = document.createElement('div');
  rot.className = `nyh-rot${bredt ? ' nyh-bredt' : ''}`;
  rot.innerHTML = `
    <div class="nyh-tone"></div>
    <div class="nyh-ark" role="dialog" aria-modal="true" aria-label="Nytt i ${esc(valg.app)}">
      <div class="nyh-innhold"></div>
      ${nyheter.length > 1 ? `<div class="nyh-prikker">${nyheter.map((_, k) => `<button type="button" data-prikk="${k}" aria-label="Nyhet ${k + 1} av ${nyheter.length}"></button>`).join('')}</div>` : ''}
      <div class="nyh-bunn"><button type="button" class="nyh-knapp"></button></div>
      <button type="button" class="nyh-lukk" aria-label="Lukk">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/></svg>
      </button>
    </div>`;
  const ark = rot.querySelector<HTMLElement>('.nyh-ark')!;
  const innhold = rot.querySelector<HTMLElement>('.nyh-innhold')!;
  const knapp = rot.querySelector<HTMLButtonElement>('.nyh-knapp')!;

  const tegn = (retning: number) => {
    const n = nyheter[i]!;
    const tegning = (n.illustrasjon && valg.tegninger[n.illustrasjon]) || `<span class="nyh-stort-merke">${MERKE}</span>`;
    innhold.innerHTML = `
      <div class="nyh-side${retning > 0 ? ' nyh-fra-hoyre' : retning < 0 ? ' nyh-fra-venstre' : ''}">
        <div class="nyh-bilde">
          ${tegning}
          <div class="nyh-merke"><span class="nyh-logo">${MERKE}</span>Nytt i ${esc(valg.app)}${n.versjon ? ` ${esc(n.versjon)}` : ''}</div>
        </div>
        <div class="nyh-tekst"><h2>${esc(n.tittel)}</h2><p>${esc(n.tekst)}</p></div>
      </div>`;
    rot.querySelectorAll<HTMLButtonElement>('[data-prikk]').forEach((p, k) => {
      if (k === i) p.setAttribute('aria-current', 'true');
      else p.removeAttribute('aria-current');
    });
    knapp.textContent = i >= nyheter.length - 1 ? 'Fortsett' : 'Neste';
  };

  const bla = (d: number) => {
    const ny = Math.max(0, Math.min(nyheter.length - 1, i + d));
    if (ny === i) return;
    const retning = ny > i ? 1 : -1;
    i = ny;
    tegn(retning);
  };

  const lukk = () => {
    if (ute) return;
    ute = true;
    // Er arket dratt og sluppet tidligere, står det `animation: none` på det. Ta det bort, så ut-animasjonen spilles.
    if (!rot.classList.contains('nyh-dratt')) ark.style.animation = '';
    rot.classList.add('nyh-lukker');
    window.removeEventListener('keydown', tast, true);
    if (åpent === lukk) åpent = null;
    setTimeout(() => {
      rot.remove();
      forrigeFokus?.focus?.({ preventScroll: true });
      valg.påFerdig?.(nyheter.map((n) => n.id));
    }, redusert() ? 100 : bredt ? 160 : 240);
  };

  // ---------- fingeren: den første bevegelsen avgjør om det er bla (sideveis) eller lukk (ned, bare smalt) ----------
  type Dra = { x0: number; y0: number; modus: 'bla' | 'lukk' | 'av' | null; d: number; fart: number; t: number; sist: number };
  let dra: Dra | null = null;
  ark.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || ute) return;
    if ((e.target as HTMLElement).closest('button')) return;
    dra = { x0: e.clientX, y0: e.clientY, modus: null, d: 0, fart: 0, t: performance.now(), sist: 0 };
  });
  ark.addEventListener('pointermove', (e) => {
    const g = dra;
    if (!g) return;
    const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
    if (!g.modus) {
      if (Math.hypot(dx, dy) < 8) return;
      g.modus = Math.abs(dx) > Math.abs(dy) ? 'bla' : !bredt && dy > 0 ? 'lukk' : 'av';
      const el = g.modus === 'bla' ? innhold : g.modus === 'lukk' ? ark : null;
      if (el) { el.style.transition = 'none'; el.style.animation = 'none'; }
    }
    if (g.modus === 'av') return;
    const d = g.modus === 'bla' ? dx : dy, nå = performance.now();
    g.fart = g.fart * 0.3 + ((d - g.sist) / Math.max(1, nå - g.t)) * 0.7;
    g.sist = d;
    g.t = nå;
    if (g.modus === 'bla') {
      // Motstand når det ikke finnes flere nyheter den veien.
      const kant = (dx > 0 && i === 0) || (dx < 0 && i >= nyheter.length - 1);
      g.d = kant ? Math.sign(dx) * gummi(Math.abs(dx), 50) : dx;
      innhold.style.transform = `translateX(${g.d}px)`;
      innhold.style.opacity = String(1 - Math.min(0.5, Math.abs(g.d) / 400));
    } else {
      g.d = dy >= 0 ? dy : -gummi(-dy, 30);
      ark.style.transform = `translateY(${g.d}px)`;
    }
  });
  const slipp = () => {
    const g = dra;
    dra = null;
    if (!g?.modus || g.modus === 'av') return;
    if (g.modus === 'bla') {
      const siste = i >= nyheter.length - 1;
      const d = (g.d < -60 || g.fart < -0.45) && !siste ? 1 : (g.d > 60 || g.fart > 0.45) && i > 0 ? -1 : 0;
      // Den nye nyheten kommer inn med sin egen animasjon; ellers fjærer innholdet tilbake.
      innhold.style.transition = d ? 'none' : `transform 340ms ${INN}, opacity 200ms`;
      innhold.style.transform = '';
      innhold.style.opacity = '';
      if (d) bla(d);
      return;
    }
    const h = ark.getBoundingClientRect().height;
    if (g.d > Math.min(140, h * 0.3) || (g.fart > 0.55 && g.d > 10)) {
      // Kastet ned: glir ut med farten fra fingeren.
      rot.classList.add('nyh-dratt');
      ark.style.transition = `transform ${Math.round(Math.max(120, Math.min(220, (h - g.d) / Math.max(g.fart, 1.4))))}ms ${INN}`;
      ark.style.transform = `translateY(${h + 40}px)`;
      lukk();
    } else {
      ark.style.transition = `transform 380ms ${INN}`;
      ark.style.transform = '';
    }
  };
  ark.addEventListener('pointerup', slipp);
  ark.addEventListener('pointercancel', slipp);

  rot.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t.classList.contains('nyh-tone')) return lukk();
    if (t.closest('.nyh-lukk')) return lukk();
    const p = t.closest<HTMLElement>('[data-prikk]');
    if (p) return bla(Number(p.dataset.prikk) - i);
    if (t.closest('.nyh-knapp')) return i >= nyheter.length - 1 ? lukk() : bla(1);
  });
  function tast(e: KeyboardEvent) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); lukk(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); bla(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); bla(-1); }
    else if (e.key === 'Tab') {
      // Fokuset blir i arket.
      const f = [...ark.querySelectorAll<HTMLElement>('button')];
      const k = f.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      f[(k + (e.shiftKey ? -1 : 1) + f.length) % f.length]?.focus();
    }
  }
  window.addEventListener('keydown', tast, true);

  tegn(0);
  (valg.forelder ?? document.body).appendChild(rot);
  knapp.focus({ preventScroll: true });
  åpent = lukk;
  return lukk;
}
