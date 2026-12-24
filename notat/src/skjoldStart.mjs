// Kjøres ved bygging. Kun lokale, betrodde vektorer inngår i HTML-en.
// Ett SVG-dokument per lag lar nettleseren flytte ferdig tegnede flater.
//
// Bevegelsen følger Studio i Skjold OS (Skjold-OS/Studio/Oppstart.html): 1350 ms, 180 ms med redusert bevegelse.
// Kurvene under er de samme formlene som i originalen. De regnes ut her ved bygging og legges inn som bilder
// (keyframes), så oppstarten ikke trenger å regne noe før appen er lastet.

export const VARIGHET = 1350, VARIGHET_ROLIG = 180, LAG_VARIGHET = 305;
const klem = x => Math.max(0, Math.min(1, x));
const myk = x => x * x * (3 - 2 * x);
const ut = x => 1 - (1 - x) ** 3;

export const kurver = {
  // Hele flaten tones ut til slutt (1053–1350 ms). 0 = synlig, 1 = borte.
  toning: ms => myk(klem((ms - 1053) / 297)),
  toningRolig: ms => myk(klem(ms / VARIGHET_ROLIG)),
  // Merket vokser fra 0,65, går litt over, faller på plass og vokser svakt mens flaten tones ut.
  skala: ms => 1.045 - 0.395 * (1 - klem(ms / 310)) ** 3 - 0.045 * myk(klem((ms - 310) / 176)) + 0.08 * kurver.toning(ms),
  // Navnet under merket kommer opp fra 9 px (459–756 ms). 0 = skjult, 1 = på plass.
  tekst: ms => ut(klem((ms - 459) / 297)),
  // Hvert lag starter forskjøvet (1), går litt forbi (under 0) og lander på 0. q er 0–1 av lagets 305 ms.
  forskyvning: q => (1 - q) ** 2 * (1 - 2.2 * q),
  synlighet: q => Math.min(1, q * 3),
};

const t3 = n => +n.toFixed(4);
const prøver = (antall, f) => Array.from({ length: antall + 1 }, (_, i) => f(i / antall));

// Bildene (keyframes) oppstarten spiller. Rene tall, så de kan testes og legges rett inn i HTML-en.
export function bevegelse() {
  return {
    merke: prøver(54, d => [t3(d), t3(kurver.skala(d * VARIGHET))]),
    lag: prøver(20, q => [t3(q), t3(kurver.forskyvning(q)), t3(kurver.synlighet(q))]),
    tekst: prøver(14, d => [t3(d), t3(kurver.tekst(459 + d * 297))]),
    toning: prøver(12, d => [t3(d), t3(1 - kurver.toning(1053 + d * 297))]),
    toningRolig: prøver(8, d => [t3(d), t3(1 - kurver.toningRolig(d * VARIGHET_ROLIG))]),
  };
}

export function skjoldStart({ navn, aksent, lysTekst = aksent, lag, ramme = '0 0 1024 1024', prefKey }) {
  const logo = lag.map(({ svg, x=0, y=0, start=0 }) =>
    `<svg viewBox="${ramme}" data-start="${start}" data-x="${x}" data-y="${y}">${svg}</svg>`).join('');
  return `<style>
#sk-start{position:fixed;inset:0;z-index:2147483647;pointer-events:none;background:#fff;color:#151519;--blekk:#111113;--ark:#fbfbf8;--navn:${lysTekst};--glod:.12}
#sk-start.mork{background:#0c0c0e;color:#fff;--blekk:#fbfbf8;--ark:#111113;--navn:${aksent};--glod:.18}
#sk-start::before{content:"";position:absolute;inset:50% auto auto 50%;width:380px;height:380px;transform:translate(-50%,-50%);opacity:var(--glod);background:radial-gradient(closest-side,${aksent},transparent);-webkit-mask-image:radial-gradient(closest-side,#000 0%,#000c 37%,#0000 100%);mask-image:radial-gradient(closest-side,#000 0%,#000c 37%,#0000 100%)}
#sk-start>div{position:absolute;left:50%;top:50%;width:136px;height:136px;margin:-68px;will-change:transform}
#sk-start svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible;will-change:transform,opacity}
#sk-start p{position:absolute;inset:calc(50% + 80px) 0 auto;margin:0;text-align:center;white-space:nowrap;font:700 16px/1.35 Sora,system-ui,sans-serif;text-transform:uppercase;letter-spacing:3px}
#sk-start span{color:var(--navn)}
</style><div id="sk-start" aria-hidden="true"><div>${logo}</div><p>SKJOLD <span>${navn}</span></p></div>
<script>(${spill.toString()})(${JSON.stringify(prefKey)},${JSON.stringify(bevegelse())},${JSON.stringify([VARIGHET, VARIGHET_ROLIG, LAG_VARIGHET])})</script>`;
}

// Før React og uavhengig av innlogging, synk og ruting.
function spill(prefKey, b, [hel, rolig, lagTid]) {
  const lag = document.getElementById('sk-start');
  const fjern = () => lag.remove();
  const nav = performance.getEntriesByType('navigation')[0];
  if (nav && nav.type !== 'navigate') return fjern();
  let tema;
  try {
    const key = prefKey + ':start';
    if (sessionStorage.getItem(key)) return fjern();
    sessionStorage.setItem(key,'1');
    tema = JSON.parse(localStorage.getItem(prefKey))?.theme;
  } catch { /* Privat nettleservindu. */ }
  lag.classList.toggle('mork', tema === 'dark' || (tema !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches));
  if (!lag.animate) return fjern();
  const ro = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const varighet = ro ? rolig : hel;
  const anim = (el, bilder, duration, delay=0) => el.animate(bilder,{duration,delay,fill:'both',easing:'linear'});
  if (!ro) {
    anim(lag.firstElementChild, b.merke.map(([offset,s]) => ({offset,transform:'scale('+s+')'})), hel);
    for (const el of lag.querySelectorAll('svg')) {
      const {x,y,start} = el.dataset;
      if (!+start) continue;
      anim(el, b.lag.map(([offset,r,opacity]) => ({offset,opacity,transform:'translate3d('+x*r+'px,'+y*r+'px,0)'})), lagTid, +start);
    }
    anim(lag.lastElementChild, b.tekst.map(([offset,p]) => ({offset,opacity:p,transform:'translateY('+9*(1-p)+'px)'})), 297, 459);
  }
  const slutt = anim(lag, (ro ? b.toningRolig : b.toning).map(([offset,opacity]) => ({offset,opacity})), ro ? rolig : 297, ro ? 0 : 1053);
  slutt.onfinish = fjern;
  window.addEventListener('pagehide',fjern,{once:true});
  setTimeout(fjern,varighet+250);
}
