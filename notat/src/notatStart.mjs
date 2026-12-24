import { COLORS, iconLayers } from './brand.mjs';
import { skjoldStart } from './skjoldStart.mjs';

export function notatStart() {
  const [rygg, ark, ...streker] = iconLayers({ ink:'var(--blekk)', face:'var(--ark)', mid:'var(--blekk)' });
  return skjoldStart({
    // Aksenten er den samme i lys og mørk modus, som i Studio (Oppstart.html).
    navn:'Notater', aksent:COLORS.goldDark, prefKey:'marg:prefs',
    lag:[
      { svg:rygg },
      { svg:ark, start:135, x:9, y:10 },
      ...streker.map((svg,i) => ({ svg, start:182+i*47, y:-[9,13,17,13,9][i] }))
    ]
  });
}
