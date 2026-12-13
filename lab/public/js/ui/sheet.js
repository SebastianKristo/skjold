// Ark / dialog (components/ui.css → .ui-scrim + .ui-sheet): modal dialog med tittel, tekst, innhold og knapper.
// Esc og klikk utenfor lukker. Fokus flyttes inn i arket og tilbake når det lukkes.
import { esc } from './html.js';

/** HTML for selve arket (uten bakgrunn). body og foot er ferdig HTML. */
export function sheetHtml({ title, text = '', body = '', foot = '', tag = 'div' } = {}) {
  const t = tag === 'form' ? 'form' : 'div';
  return `<${t} class="ui-sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h2 class="ui-sheet-t">${esc(title)}</h2>${text ? `<p class="ui-sheet-x">${esc(text)}</p>` : ''}${body}${foot ? `<div class="ui-sheet-f">${foot}</div>` : ''}</${t}>`;
}

/**
 * Åpner et ark. → { el, sheet, close(v) }. onClose(v) kalles én gang med verdien (null ved Esc/klikk utenfor).
 * Elementer med [data-ui-close] lukker arket.
 */
export function openSheet(opts = {}, onClose = () => {}) {
  const prev = document.activeElement;
  const el = document.createElement('div');
  el.className = 'ui-scrim';
  el.innerHTML = sheetHtml(opts);
  document.body.appendChild(el);
  const sheet = el.firstElementChild;
  let done = false;
  const close = (v = null) => {
    if (done) return;
    done = true;
    animateOut(el, sheet, () => el.remove());
    document.removeEventListener('keydown', key, true);
    try { prev?.focus?.(); } catch { /* */ }
    onClose(v);
  };
  const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(null); } };
  document.addEventListener('keydown', key, true);
  el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('[data-ui-close]')) close(null); });
  animateIn(el, sheet);
  // Fokus uten å rulle: før flyttet fokuset siden (eller åpnet tastaturet) midt i animasjonen.
  setTimeout(() => (sheet.querySelector('input,select,textarea,button') ?? sheet).focus?.({ preventScroll: true }), 30);
  return { el, sheet, close };
}

/* Inn og ut: bakgrunnen tones, arket glir litt opp og vokser fra --ds-motion-scale-sheet (96 %). Ut går raskere enn inn.
   Ved «Reduser bevegelse» er varighetene 0 ms; da tones arket bare kort inn og ut (--ds-motion-reduced-fade), uten flytt og skala. */
const css = (name, d) => { try { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || d; } catch { return d; } };
const ms = (name, d) => { const v = parseFloat(css(name, '')); return Number.isFinite(v) ? v : d; };
const ownBlur = (el) => { try { const f = getComputedStyle(el); return (f.backdropFilter || f.webkitBackdropFilter || 'none') !== 'none'; } catch { return false; } };
const still = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

/** Inngang for et ark eller en dialog: scrim er bakgrunnen, panel selve arket. */
export function animateIn(scrim, panel) {
  if (!scrim?.animate) return;
  if (still()) { fade(panel ?? scrim, true); return; }
  const d = ms('--ds-motion-normal', 250);
  const s = css('--ds-motion-scale-sheet', '.96');
  // Bakgrunnsfargen tones, ikke opasiteten: en forelder med opasitet under 1 stenger glasset i arket (backdrop-filter) ute fra
  // siden bak, så arket ble gjennomsiktig under animasjonen og fikk uskarpheten først etterpå (et synlig hopp i Glass).
  // Har bakgrunnen selv uskarphet (Innstillinger), tones den som før, så uskarpheten kommer gradvis.
  scrim.animate(ownBlur(scrim) ? [{ opacity: 0 }, { opacity: 1 }] : [{ backgroundColor: 'transparent' }, {}], { duration: d * 0.8, easing: 'linear' });
  panel?.animate([{ opacity: 0, transform: `translate3d(0,12px,0) scale(${s})` }, { opacity: 1, transform: 'none' }], { duration: d, easing: css('--ds-ease-emphasized', 'cubic-bezier(.2,.8,.2,1)') });
}

/** «Reduser bevegelse»: bare en kort toning, uten flytt og skala. */
function fade(el, inn, done) {
  const d = ms('--ds-motion-reduced-fade', 150) * (inn ? 1 : 0.7);
  const a = el.animate(inn ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }], { duration: d, easing: 'linear', fill: inn ? 'none' : 'forwards' });
  if (done) { a.onfinish = done; setTimeout(done, d + 100); }
}

/** Utgang, så done() (straks uten animasjon). Klikk under lukkingen går ikke til arket. */
export function animateOut(scrim, panel, done = () => {}) {
  let fired = false;
  const fin = () => { if (!fired) { fired = true; done(); } };
  if (!scrim?.animate || globalThis.document?.hidden) { fin(); return; }
  scrim.style.pointerEvents = 'none';
  if (still()) { fade(scrim, false, fin); return; }
  const d = ms('--ds-motion-fast', 150);
  panel?.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translate3d(0,8px,0) scale(.98)' }], { duration: d, easing: css('--ds-ease-exit', 'ease-in'), fill: 'forwards' });
  scrim.animate(ownBlur(scrim) ? [{ opacity: 1 }, { opacity: 0 }] : [{}, { backgroundColor: 'transparent' }], { duration: d, easing: 'linear', fill: 'forwards' }).onfinish = fin;
  setTimeout(fin, d + 100); // i tilfelle animasjonen aldri blir ferdig (skjult fane)
}

/**
 * For dialoger som skjules med hidden (logikken ser hidden = lukket med en gang): en kopi av dialogen tones ut over siden,
 * mens selve dialogen allerede er skjult.
 */
export function fadeOutCopy(el) {
  if (still() || !el?.animate || el.hidden === false) return;
  const copy = el.cloneNode(true);
  copy.hidden = false;
  copy.removeAttribute('id');
  copy.setAttribute('aria-hidden', 'true');
  copy.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id'));
  el.after(copy);
  animateOut(copy, copy.firstElementChild, () => copy.remove());
}

/* Fullskjermlag (nyhetsleseren o.l.) beveger seg som en side: inn fra høyre (som sidebyttet), ut mot høyre igjen. */
export function slideIn(el) {
  if (still() || !el?.animate) return;
  const dx = parseFloat(css('--ds-motion-distance-page', '18')) * 2;
  el.animate([{ opacity: 0, transform: `translate3d(${dx}px,0,0)` }, { opacity: 1, transform: 'none' }], { duration: ms('--ds-motion-page', 260), easing: css('--ds-ease-emphasized', 'cubic-bezier(.2,.8,.2,1)') });
}
export function slideOut(el, done = () => {}) {
  let fired = false;
  const fin = () => { if (!fired) { fired = true; done(); } };
  if (still() || !el?.animate) { fin(); return; }
  el.style.pointerEvents = 'none';
  const d = ms('--ds-motion-back', 220);
  const dx = parseFloat(css('--ds-motion-distance-page', '18')) * 2;
  el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translate3d(${dx}px,0,0)` }], { duration: d, easing: css('--ds-ease-exit', 'ease-in'), fill: 'forwards' }).onfinish = fin;
  setTimeout(fin, d + 100);
}
