// Bevegelse i Skjold Skriv som ikke kan stå i CSS (docs/bevegelse.md).
// Arket nederst på mobil (data-bev="ark", merket av dc-runtime.tsx) kan dras ned i toppen for å lukkes: det følger
// fingeren, gir motstand oppover, glir ut og lukkes når du drar langt eller raskt nok, og fjærer tilbake ellers.
// Lukkingen skjer med et klikk på håndtaket (malens closeSheet), så logikken i appen er den samme.

const INN = 'cubic-bezier(.2,.8,.2,1)';
const UT = 'cubic-bezier(.4,0,1,1)';
/** Hvor høyt oppe i arket du kan ta tak (håndtaket og tittelraden). */
const TAK = 64;

const redusert = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Motstand i enden: jo lenger du drar, jo mindre følger arket med. */
const gummibånd = (d: number, grense = 60) => (d * grense) / (Math.abs(d) + grense) * 0.55;

export function startArkDra() {
  let ark: HTMLElement | null = null;
  let startY = 0, sistY = 0, sistT = 0, fart = 0, aktiv = false;

  const flytt = (el: HTMLElement, y: number) => { el.style.transform = `translateX(-50%) translateY(${y}px)`; };

  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    const el = (e.target as HTMLElement | null)?.closest?.<HTMLElement>('[data-bev="ark"]');
    if (!el || e.clientY - el.getBoundingClientRect().top > TAK) return;
    ark = el; startY = sistY = e.clientY; sistT = e.timeStamp; fart = 0; aktiv = false;
  }, { passive: true });

  document.addEventListener('pointermove', (e) => {
    if (!ark) return;
    const dy = e.clientY - startY;
    if (!aktiv && Math.abs(dy) < 6) return;
    aktiv = true;
    const dt = Math.max(1, e.timeStamp - sistT);
    fart = (e.clientY - sistY) / dt;
    sistY = e.clientY; sistT = e.timeStamp;
    ark.style.transition = 'none';
    ark.style.animation = 'none';
    flytt(ark, dy > 0 ? dy : gummibånd(dy));
  }, { passive: true });

  const slipp = (e: PointerEvent) => {
    const el = ark;
    ark = null;
    if (!el || !aktiv) return;
    aktiv = false;
    const dy = e.clientY - startY;
    const høyde = el.getBoundingClientRect().height;
    const terskel = Math.max(80, Math.min(140, høyde * 0.25));
    if (dy > terskel || (fart > 0.8 && dy > 12)) {
      // Glir ut (raskere jo raskere fingeren var), så lukkes arket.
      const tid = redusert() ? 120 : Math.round(Math.max(140, Math.min(240, (høyde - dy) / Math.max(fart, 1.2))));
      el.style.transition = `transform ${tid}ms ${UT}, opacity ${tid}ms ${UT}`;
      flytt(el, høyde);
      setTimeout(() => el.querySelector<HTMLElement>(':scope > div')?.click(), tid);
      return;
    }
    // Tilbake: en kort, myk tur hjem uten å sprette.
    el.style.transition = `transform 260ms ${INN}`;
    flytt(el, 0);
  };
  document.addEventListener('pointerup', slipp, { passive: true });
  document.addEventListener('pointercancel', slipp, { passive: true });
}
