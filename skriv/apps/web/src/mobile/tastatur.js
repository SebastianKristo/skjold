// Tastaturet på iPhone og iPad: det flyter over appen, som i Apples egne apper (se docs/ipad-tastatur.md i skjold).
//
// apps/mobile/capacitor.config.json har Keyboard.resize = "none": appvisningen krymper ikke når tastaturet eller den
// lille snarveislinja på iPad (maskinvaretastatur) kommer opp. Bakgrunnen og sidestolpen går derfor alltid helt ned.
// - --tastatur på <html> er hvor mye av bunnen tastaturet dekker. Verktøylinja og arkene nederst bruker den (kbPad).
// - Rullefeltet du skriver i, får like mye ekstra plass nederst, og markøren rulles fram over tastaturet.
// Hvor mye som dekkes, måles med visualViewport. Det stemmer også i delt visning, Slide Over og Stage Manager.
// Samme mønster som notat/src/tastatur.js.

const ROM = 'data-tastatur-rom';

// Hvor mye av bunnen av vinduet tastaturet dekker, i piksler
export function dekket() {
  const vv = window.visualViewport;
  if (!vv) return 0;
  return Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
}

// Nærmeste forelder som kan rulle (også om innholdet er kort nå)
function rullefelt(el) {
  for (let p = el && el.parentElement; p && p !== document.body; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if (o === 'auto' || o === 'scroll') return p;
  }
  return null;
}

let startet = false;
// endret(h): kalles når høyden endrer seg (for eksempel for å tegne oppsettet på nytt)
export function startTastatur(endret) {
  if (startet || typeof window === 'undefined') return;
  startet = true;
  const rot = document.documentElement;
  let hoyde = -1, felt = null;

  const slippRom = () => {
    if (!felt) return;
    felt.style.paddingBottom = felt.dataset.tastaturPb || '';
    felt.removeAttribute(ROM);
    delete felt.dataset.tastaturPb;
    felt = null;
  };
  const giRom = () => {
    const a = document.activeElement;
    const skriver = !!a && (a.isContentEditable || /^(INPUT|TEXTAREA)$/.test(a.tagName));
    let nytt = hoyde > 0 && skriver ? rullefelt(a) : null;
    // Bare hvis rullefeltet går ned bak tastaturet (ikke et ark eller en linje som alt står over det)
    if (nytt && nytt !== felt && nytt.getBoundingClientRect().bottom <= window.innerHeight - hoyde + 1) nytt = null;
    if (nytt === felt) return;
    slippRom();
    if (!nytt) return;
    felt = nytt;
    felt.dataset.tastaturPb = felt.style.paddingBottom || '';
    const pb = getComputedStyle(felt).paddingBottom || '0px';
    felt.setAttribute(ROM, '');
    felt.style.paddingBottom = `calc(${pb} + var(--tastatur, 0px))`;
  };
  // Markøren skal stå over tastaturet: rull rullefeltet akkurat så mye som trengs
  const visMarkor = () => requestAnimationFrame(() => {
    const a = document.activeElement;
    const sc = felt || rullefelt(a);
    if (!sc || hoyde <= 0) return;
    const sel = window.getSelection();
    let r = a.isContentEditable && sel && sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null;
    if (!r || !r.height) r = a.getBoundingClientRect();
    // Over tastaturet, og over det som står fast nederst (verktøylinja på telefon står under rullefeltet)
    const grense = Math.min(window.innerHeight - hoyde, sc.getBoundingClientRect().bottom) - 12;
    if (r.height < grense && r.bottom > grense) sc.scrollBy({ top: r.bottom - grense, behavior: 'smooth' });
  });
  const oppdater = () => {
    const h = dekket(), før = hoyde;
    if (h !== hoyde) {
      hoyde = h;
      rot.style.setProperty('--tastatur', `${h}px`);
      if (endret) endret(h);
    }
    giRom();
    if (h > før) visMarkor();
  };

  const vv = window.visualViewport;
  if (vv) { vv.addEventListener('resize', oppdater); vv.addEventListener('scroll', oppdater); }
  window.addEventListener('resize', oppdater);
  document.addEventListener('focusin', () => setTimeout(oppdater, 0));
  document.addEventListener('focusout', () => setTimeout(oppdater, 0));
  document.addEventListener('input', visMarkor);
  oppdater();
}
