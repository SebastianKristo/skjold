// Kjøres ved bygging. Kun lokale, betrodde vektorer inngår i HTML-en.
// Ett SVG-dokument per lag lar nettleseren flytte ferdig tegnede flater.
export function skjoldStart({ navn, aksent, lysTekst, lag, ramme = '0 0 1024 1024', prefKey }) {
  const logo = lag.map(({ svg, x=0, y=0, start=0 }) =>
    `<svg viewBox="${ramme}" data-start="${start}" data-x="${x}" data-y="${y}">${svg}</svg>`).join('');
  return `<style>
#sk-start{position:fixed;inset:0;z-index:2147483647;pointer-events:none;background:#fff;color:#111113;--blekk:#111113;--ark:#fbfbf8;--navn:${lysTekst}}
#sk-start.mork{background:#0c0c0e;color:#f2f2ee;--blekk:#fbfbf8;--ark:#111113;--navn:${aksent}}
#sk-start::before{content:"";position:absolute;inset:50% auto auto 50%;width:380px;height:380px;transform:translate(-50%,-50%);background:radial-gradient(closest-side,${aksent}2e,transparent)}
#sk-start>div{position:absolute;left:50%;top:50%;width:136px;height:136px;margin:-68px;will-change:transform}
#sk-start svg{position:absolute;inset:0;width:100%;height:100%;will-change:transform,opacity}
#sk-start p{position:absolute;inset:calc(50% + 63px) 0 auto;margin:0;text-align:center;font:700 16px/1.35 Sora,system-ui,sans-serif;letter-spacing:3px}
#sk-start span{color:var(--navn)}
</style><div id="sk-start" aria-hidden="true"><div>${logo}</div><p>SKJOLD <span>${navn}</span></p></div>
<script>(${spill.toString()})(${JSON.stringify(prefKey)})</script>`;
}

// Før React og uavhengig av innlogging, synk og ruting.
function spill(prefKey) {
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
  const ro = matchMedia('(prefers-reduced-motion: reduce)');
  const varighet = ro.matches ? 180 : 1350;
  const kurve = 'cubic-bezier(.22,.7,.22,1)';
  const anim = (el, bilder, duration, delay=0) => el.animate(bilder,{duration,delay,fill:'both'});
  if (!ro.matches) {
    anim(lag.firstElementChild, [0,.23,.36,.78,1].map((offset,i)=>({
      offset,transform:'scale('+[.65,1.045,1,1,1.08][i]+')',easing:i===3?'ease-in':kurve
    })),varighet);
    for (const el of lag.querySelectorAll('svg')) {
      const {x,y,start} = el.dataset;
      if (!+start) continue;
      const flytt = f => 'translate3d('+x*f+'px,'+y*f+'px,0)';
      anim(el,[
        {transform:flytt(1),opacity:0,easing:kurve},
        {transform:flytt(-.12),opacity:1,offset:.65,easing:'ease-in-out'},
        {transform:flytt(0),opacity:1}
      ],305,+start);
    }
    anim(lag.lastElementChild,[{opacity:0,transform:'translateY(9px)',easing:kurve},{opacity:1,transform:'translateY(0)'}],297,459);
  }
  const slutt = anim(lag,[{opacity:1,easing:'ease-in-out'},{opacity:0}],ro.matches?180:297,ro.matches?0:1053);
  slutt.onfinish = fjern;
  window.addEventListener('pagehide',fjern,{once:true});
  setTimeout(fjern,varighet+250);
}
