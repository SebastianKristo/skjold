// Haptikk og trykkfeedback i appene (iPhone, iPad og Android). I nettleseren og på Mac skjer ingenting.
//
// - Alt som kan trykkes på (knapper, lenker, rader med .press eller cursor: pointer) krymper litt mens fingeren ligger på,
//   og gir et lett dunk når trykket blir et klikk. Store rader krymper mindre enn små knapper.
// - Langt trykk (kontekstmeny) gir et kraftigere dunk. Brytere og avkrysning gir «valg»-dunk.
// - haptikk.suksess() / feil() / advarsel() brukes der noe lykkes eller feiler (innlogging, lagring).
import { isCapacitor } from './native.js';

let H = null;
const last = () => H || (H = import('@capacitor/haptics').catch(() => null));
const kjør = f => { if (!isCapacitor()) return; last().then(m => m && f(m)).catch(() => {}); };

export const haptikk = {
  lett: () => kjør(({ Haptics, ImpactStyle }) => Haptics.impact({ style: ImpactStyle.Light })),
  middels: () => kjør(({ Haptics, ImpactStyle }) => Haptics.impact({ style: ImpactStyle.Medium })),
  valg: () => kjør(({ Haptics }) => Haptics.selectionStart().then(() => Haptics.selectionChanged()).then(() => Haptics.selectionEnd())),
  suksess: () => kjør(({ Haptics, NotificationType }) => Haptics.notification({ type: NotificationType.Success })),
  advarsel: () => kjør(({ Haptics, NotificationType }) => Haptics.notification({ type: NotificationType.Warning })),
  feil: () => kjør(({ Haptics, NotificationType }) => Haptics.notification({ type: NotificationType.Error })),
};

const KLIKKBAR = 'button, a[href], [role=button], [role=menuitem], [role=tab], .press, label.onb-field, [style*="cursor: pointer"]';
const målFor = e => {
  const t = e.target;
  if (!t?.closest || t.closest('[contenteditable=true], input, textarea, select, [data-ingen-trykk]')) return null;
  const el = t.closest(KLIKKBAR);
  return el && !el.disabled && el.getAttribute('aria-disabled') !== 'true' ? el : null;
};

let startet = false;
export function initTrykk() {
  if (startet || !isCapacitor()) return; startet = true;
  last();   // last tillegget med en gang, så første dunk ikke kommer for sent
  // Trykket vises først etter en kort pause, som i iOS. Starter fingeren en scroll, vises det aldri.
  let aktiv = null, vent = 0, x = 0, y = 0;
  const slipp = () => { clearTimeout(vent); vent = 0; if (aktiv) { aktiv.classList.remove('trykkes'); aktiv = null; } };
  document.addEventListener('pointerdown', e => {
    slipp();
    const el = målFor(e); if (!el) return;
    x = e.clientX; y = e.clientY; aktiv = el;
    vent = setTimeout(() => { vent = 0;
      const r = el.getBoundingClientRect();
      // Store flater (rader, kort) krymper lite, små knapper mer
      el.style.setProperty('--trykk', r.width > 260 ? '.985' : r.width > 120 ? '.97' : '.92');
      el.classList.add('trykkes'); }, 70);
  }, { passive: true, capture: true });
  document.addEventListener('pointermove', e => { if (aktiv && Math.hypot(e.clientX - x, e.clientY - y) > 6) slipp(); }, { passive: true, capture: true });
  document.addEventListener('scroll', slipp, { passive: true, capture: true });
  document.addEventListener('pointercancel', slipp, { passive: true, capture: true });
  document.addEventListener('pointerup', () => {
    // Raskt trykk: vis trykket kort, så det kjennes
    if (vent && aktiv) { const el = aktiv; clearTimeout(vent); vent = 0; el.classList.add('trykkes'); aktiv = null; setTimeout(() => el.classList.remove('trykkes'), 110); return; }
    setTimeout(slipp, 90);
  }, { passive: true, capture: true });
  document.addEventListener('click', e => {
    const t = e.target;
    if (t?.matches?.('input[type=checkbox], input[type=radio]')) return haptikk.valg();
    if (målFor(e)) haptikk.lett();
  }, { capture: true });
  document.addEventListener('contextmenu', () => haptikk.middels(), { capture: true });
}
