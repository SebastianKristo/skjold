// Tastaturet på iPhone og iPad: det flyter over appen, som i Apples egne apper (se docs/ipad-tastatur.md).
//
// capacitor.config.json har Keyboard.resize = "none": appvisningen krymper ikke når tastaturet eller den lille
// snarveislinja på iPad (maskinvaretastatur) kommer opp. Bakgrunnen og sidestolpen går derfor alltid helt ned.
// Før («native») krympet hele vinduet, og det ble en hard kant og et mørkt bånd over linja.
//
// I stedet gjør vi dette her:
// - --tastatur på <html> er hvor mye av bunnen tastaturet dekker (CSS-piksler i #root, med zoom regnet inn).
//   Felt og knapper som står fast nederst (KI-chatten, kommentarer, oppsettet), bruker den.
// - Rullefeltet du skriver i, får like mye ekstra plass nederst, så den siste linja kan rulles over tastaturet.
// Hvor mye tastaturet dekker, måles med visualViewport. Det stemmer også i delt visning, Slide Over og Stage Manager.
// Tastaturhendelsen fra Capacitor (som regner ut hvor mye som dekkes på iPad, også i Stage Manager) brukes i tillegg,
// så det er riktig med en gang, før visualViewport har endret seg. Det største av de to tallene gjelder.

const ROM = 'data-tastatur-rom';
const zoom = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--zoom')) || 1;

// Hvor mye av bunnen av vinduet tastaturet dekker, i skjermpiksler
export function dekket() {
  const vv = window.visualViewport;
  if (!vv) return 0;
  return Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
}

// Nærmeste forelder som kan rulle (også om innholdet er kort nå)
function rullefelt(el) {
  for (let p = el?.parentElement; p && p !== document.body; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if (o === 'auto' || o === 'scroll') return p;
  }
  return null;
}

let startet = false;
export function startTastatur() {
  if (startet || typeof window === 'undefined') return;
  startet = true;
  const rot = document.documentElement;
  let hoyde = 0, fraHendelse = 0, felt = null;

  const slippRom = () => {
    if (!felt) return;
    felt.style.paddingBottom = felt.dataset.tastaturPb || '';
    felt.removeAttribute(ROM);
    delete felt.dataset.tastaturPb;
    felt = null;
  };
  // Rullefeltet med markøren får plass nederst like høyt som tastaturet
  const giRom = () => {
    const a = document.activeElement;
    const skriver = !!a && (a.isContentEditable || /^(INPUT|TEXTAREA)$/.test(a.tagName));
    let nytt = hoyde > 0 && skriver ? rullefelt(a) : null;
    // Bare hvis rullefeltet går ned bak tastaturet (ikke for eksempel et panel som alt står over det)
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

  const oppdater = () => {
    const h = Math.max(dekket(), fraHendelse);
    if (h !== hoyde) {
      hoyde = h;
      rot.style.setProperty('--tastatur', `${Math.round(h / zoom())}px`);
      if (h > 0) rot.setAttribute('data-tastatur', ''); else rot.removeAttribute('data-tastatur');
    }
    giRom();
  };

  const vv = window.visualViewport;
  vv?.addEventListener('resize', oppdater);
  vv?.addEventListener('scroll', oppdater);
  window.addEventListener('resize', oppdater);
  document.addEventListener('focusin', () => setTimeout(oppdater, 0));
  document.addEventListener('focusout', () => setTimeout(oppdater, 0));
  // WKWebView ruller ikke selve vinduet (scrollEnabled: false), men skulle det skje, legges det tilbake
  window.addEventListener('scroll', () => { if (window.scrollY) window.scrollTo(0, 0); });

  import('@capacitor/keyboard').then(({ Keyboard }) => {
    Keyboard.addListener('keyboardWillShow', i => { fraHendelse = Math.max(0, Math.min(i?.keyboardHeight || 0, window.innerHeight * 0.6)); oppdater(); });
    Keyboard.addListener('keyboardWillHide', () => { fraHendelse = 0; oppdater(); });
    Keyboard.addListener('keyboardDidHide', () => { fraHendelse = 0; oppdater(); });
  }).catch(() => { /* web og Mac: bare visualViewport */ });
  oppdater();
}
