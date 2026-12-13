// Haptikk og trykkfeedback i appene (iPhone, iPad og Android). I nettleseren og på Mac skjer ingenting.
//
// - Alt som kan trykkes på (knapper, lenker, rader med .press eller cursor: pointer) krymper litt med en gang fingeren
//   ligger på (0,97, store rader og kort 0,985), og gir et lett dunk når trykket blir et klikk. Starter fingeren en
//   rulling, slippes trykket straks. Se docs/bevegelse.md.
// - Dunkene strupes: to dunk tettere enn 40 ms blir ett, og et eget dunk fra koden (advarsel, suksess) går foran
//   det lette klikkdunket.
// - Langt trykk (kontekstmeny) gir et kraftigere dunk. Brytere og avkrysning gir «valg»-dunk.
// - haptikk.suksess() / feil() / advarsel() brukes der noe lykkes eller feiler (innlogging, lagring).
import { isCapacitor } from './native.js';

let H = null;
const last = () => H || (H = import('@capacitor/haptics').catch(() => null));
let sist = 0;
const kjør = f => {
  if (!isCapacitor()) return;
  const nå = Date.now(); if (nå - sist < 40) return; sist = nå;
  last().then(m => m && f(m)).catch(() => {});
};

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
  // Trykket vises med en gang fingeren ligger på (samme bilde). Starter fingeren en rulling, slippes det straks,
  // og fjæra tilbake er så myk at det ikke blinker.
  let aktiv = null, x = 0, y = 0, t0 = 0, ut = 0;
  const slipp = () => { if (aktiv) { aktiv.classList.remove('trykkes'); aktiv = null; } };
  document.addEventListener('pointerdown', e => {
    clearTimeout(ut); slipp();
    const el = målFor(e); if (!el) return;
    x = e.clientX; y = e.clientY; aktiv = el; t0 = performance.now();
    // Store flater (rader, kort) krymper mindre enn knapper
    el.style.setProperty('--trykk', el.offsetWidth > 260 ? '.985' : '.97');
    el.classList.add('trykkes');
  }, { passive: true, capture: true });
  document.addEventListener('pointermove', e => { if (aktiv && Math.hypot(e.clientX - x, e.clientY - y) > 6) slipp(); }, { passive: true, capture: true });
  document.addEventListener('scroll', slipp, { passive: true, capture: true });
  document.addEventListener('pointercancel', slipp, { passive: true, capture: true });
  document.addEventListener('pointerup', () => {
    // Et raskt trykk vises minst 100 ms, så det kjennes
    if (aktiv) ut = setTimeout(slipp, Math.max(0, 100 - (performance.now() - t0)));
  }, { passive: true, capture: true });
  document.addEventListener('click', e => {
    const t = e.target;
    const f = t?.matches?.('input[type=checkbox], input[type=radio], [role=switch], [role=tab]') ? haptikk.valg : målFor(e) ? haptikk.lett : null;
    // Etter handlingen: har den gitt sitt eget dunk (slett, lagret), går det foran
    if (f) { const før = sist; setTimeout(() => { if (sist === før) f(); }, 0); }
  }, { capture: true });
  document.addEventListener('contextmenu', () => haptikk.middels(), { capture: true });
}
