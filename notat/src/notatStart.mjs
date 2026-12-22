import { COLORS, iconLayers } from './brand.mjs';
import { skjoldStart } from './skjoldStart.mjs';

export function notatStart() {
  const [rygg, ark, ...streker] = iconLayers({ ink:'var(--blekk)', face:'var(--ark)', mid:'var(--blekk)' });
  return skjoldStart({
    navn:'Notater', aksent:COLORS.gold, lysTekst:'#956006', prefKey:'marg:prefs',
    lag:[
      { svg:rygg },
      { svg:ark, start:90, x:9, y:10 },
      ...streker.map((svg,i) => ({ svg, start:180+i*90, y:-[9,13,17,13,9][i] }))
    ]
  });
}
