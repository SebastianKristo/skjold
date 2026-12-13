// Bevegelse i Skjold Notat: felles verdier og små hjelpere for ark som lukkes, dra ned og sveip.
// Verdiene står også som CSS-variabler i styles.css (--kort, --middels, --lang, --inn, --ut, --fjær, --slipp).
// Oversikt: docs/bevegelse.md.
import { useEffect, useState } from 'react';
import { haptikk } from './haptikk.js';

export const VARIGHET = { kort: 120, middels: 220, lang: 360 };
// Kurver: inn (det som kommer), ut (det som går), slipp (fjær uten overskyting når fingeren slipper)
export const KURVE = { inn: 'cubic-bezier(.2, .8, .2, 1)', ut: 'cubic-bezier(.4, 0, 1, 1)', slipp: 'cubic-bezier(.2, .9, .3, 1)' };

export const reduser = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Holder på siste verdi en liten stund etter at den ble tom, så ark og menyer kan animere ut før de fjernes.
// Gir [verdien som skal vises, lukker]. Mens lukker er sann, får elementet klassen .lukker (styles.css).
export function useUtgang(verdi, ms = 220) {
  const [vist, setVist] = useState(verdi || null);
  useEffect(() => {
    if (verdi) { setVist(verdi); return; }
    const t = setTimeout(() => setVist(null), reduser() ? 100 : ms);
    return () => clearTimeout(t);
  }, [verdi, ms]);
  const v = verdi || vist;
  return [v, !verdi && !!v];
}

// Motstand i endene (gummistrikk): jo lenger du drar, jo mindre flytter det seg
export const gummi = (d, maks = 80) => maks * (1 - 1 / (d / maks + 1));

// Dra et ark ned for å lukke det (iPhone, Android). Sett onPointerDown={draNed(lukk)} på håndtaket eller toppen av arket,
// og data-ark på selve arket. Følger fingeren 1:1, motstand oppover, lukker over terskel eller ved et raskt kast,
// ellers fjærer arket tilbake.
export const draNed = (lukk, { terskel = 120 } = {}) => e => {
  if (e.pointerType === 'mouse' || e.button) return;
  const ark = e.currentTarget.closest('[data-ark]'); if (!ark) return;
  const y0 = e.clientY; let dy = 0, på = false, sistY = y0, sistT = performance.now(), fart = 0;
  const flytt = ev => {
    const d = ev.clientY - y0;
    if (!på) { if (Math.abs(d) < 6) return; på = true; ark.style.animation = 'none'; ark.style.transition = 'none'; }
    ev.preventDefault();
    const nå = performance.now(), f = (ev.clientY - sistY) / Math.max(1, nå - sistT);
    fart = fart * .3 + f * .7; sistY = ev.clientY; sistT = nå;
    dy = d >= 0 ? d : -gummi(-d, 40);
    ark.style.transform = `translateY(${dy}px)`;
  };
  const slipp = () => {
    window.removeEventListener('pointermove', flytt); window.removeEventListener('pointerup', slipp); window.removeEventListener('pointercancel', slipp);
    if (!på) return;
    const h = ark.getBoundingClientRect().height;
    if (dy > Math.min(terskel, h * .35) || (fart > .55 && dy > 10)) {
      // Fortsett i samme fart ut av skjermen (høyst 220 ms, så det rekker før arket fjernes)
      const ms = Math.round(Math.max(120, Math.min(220, (h - dy) / Math.max(fart, 1.4))));
      ark.dataset.dratt = '';
      ark.style.transition = `transform ${ms}ms ${KURVE.inn}`;
      ark.style.transform = `translateY(${h + 40}px)`;
      lukk();
    } else {
      ark.style.transition = `transform 380ms ${KURVE.slipp}`;
      ark.style.transform = '';
    }
  };
  window.addEventListener('pointermove', flytt, { passive: false }); window.addEventListener('pointerup', slipp); window.addEventListener('pointercancel', slipp);
};

// Sveip fra venstre kant for å gå tilbake (iPhone). Innholdet følger fingeren; over terskel eller med fart går det
// tilbake, ellers fjærer innholdet på plass. Gir en funksjon for touchstart på flaten som skal flyttes.
export const kantSveip = (tilbake, { kant = 24 } = {}) => e => {
  const t0 = e.touches?.[0]; if (!t0 || e.touches.length > 1 || t0.clientX > kant) return;
  const flate = e.currentTarget, x0 = t0.clientX, y0 = t0.clientY;
  let dx = 0, modus = null, sistX = x0, sistT = performance.now(), fart = 0;
  const flytt = ev => {
    const t = ev.touches[0]; if (!t) return;
    const ddx = t.clientX - x0, ddy = t.clientY - y0;
    if (!modus) {
      if (Math.hypot(ddx, ddy) < 8) return;
      modus = ddx > 0 && Math.abs(ddx) > Math.abs(ddy) * 1.2 ? 'sveip' : 'av';
      if (modus === 'sveip') { flate.style.transition = 'none'; flate.style.animation = 'none'; flate.style.willChange = 'transform'; }
    }
    if (modus !== 'sveip') return;
    ev.preventDefault();
    const nå = performance.now(), f = (t.clientX - sistX) / Math.max(1, nå - sistT);
    fart = fart * .3 + f * .7; sistX = t.clientX; sistT = nå;
    dx = Math.max(0, ddx);
    flate.style.transform = `translateX(${dx}px)`;
    flate.style.opacity = String(1 - Math.min(.35, dx / flate.offsetWidth * .5));
  };
  const slipp = () => {
    flate.removeEventListener('touchmove', flytt); flate.removeEventListener('touchend', slipp); flate.removeEventListener('touchcancel', slipp);
    if (modus !== 'sveip') return;
    const w = flate.offsetWidth;
    const rydd = () => { flate.style.transition = ''; flate.style.transform = ''; flate.style.opacity = ''; flate.style.willChange = ''; flate.style.animation = ''; };
    if (dx > w * .35 || (fart > .5 && dx > 30)) {
      haptikk.lett();
      const ms = Math.round(Math.max(120, Math.min(240, (w - dx) / Math.max(fart, 1.4))));
      flate.style.transition = `transform ${ms}ms ${KURVE.inn}, opacity ${ms}ms`;
      flate.style.transform = `translateX(${w}px)`; flate.style.opacity = '0';
      // Rydd først når den nye siden er tegnet, så den gamle ikke blinker tilbake
      setTimeout(() => { tilbake(); requestAnimationFrame(() => requestAnimationFrame(rydd)); }, ms);
    } else {
      flate.style.transition = `transform 360ms ${KURVE.slipp}, opacity 200ms`;
      flate.style.transform = ''; flate.style.opacity = '';
      setTimeout(rydd, 380);
    }
  };
  flate.addEventListener('touchmove', flytt, { passive: false }); flate.addEventListener('touchend', slipp); flate.addEventListener('touchcancel', slipp);
};
