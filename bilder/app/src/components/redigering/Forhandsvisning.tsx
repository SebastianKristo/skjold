import { forwardRef, useId } from 'react';
import { Platform } from 'react-native';
import Svg, { Defs, FeColorMatrix, FeComposite, FeGaussianBlur, Filter, G, Image as SvgImage, RadialGradient, Rect, Stop } from 'react-native-svg';
import {
  erIdentitet, fargeMatrise, orientert, skarphetMengde, transform, vignettStyrke, type Redigering,
} from '../../redigering/justering';

// Nettleseren regner filtre i lineær farge som standard; telefonene (og filen som lagres) gjør det i sRGB.
// react-native-svg har ikke egenskapen, så på web settes den med CSS, så forhåndsvisningen blir lik.
if (Platform.OS === 'web' && typeof document !== 'undefined' && !document.getElementById('skjold-filter-css')) {
  const st = document.createElement('style');
  st.id = 'skjold-filter-css';
  st.textContent = 'svg filter, svg filter *{color-interpolation-filters:sRGB}';
  document.head.appendChild(st);
}

/**
 * Det redigerte bildet tegnet med react-native-svg: transformen (roter, speil, rett opp), fargefilteret,
 * skarphet og vignett. Samme oppskrift som svgTekst() i justering.ts, så forhåndsvisningen og filen som lagres blir like.
 * `hele`: vis hele det orienterte bildet (beskjæringen tegner rammen oppå), ellers bare utsnittet.
 */
export const Forhandsvisning = forwardRef<Svg, {
  href: string; w: number; h: number; redigering: Redigering; bredde: number; hoyde: number; hele?: boolean;
  /** Skarphet regnes i bildets egne punkter: på små miniatyrer er den for svak til å synes, og slås av. */
  utenSkarphet?: boolean;
  /** Fyll rammen (miniatyrer): skjær bort det som stikker utenfor, i stedet for å strekke. */
  fyll?: boolean;
  onLoad?: () => void;
}>(function Forhandsvisning({ href, w, h, redigering, bredde, hoyde, hele, utenSkarphet, fyll, onLoad }, ref) {
  // Egne id-er per tegning: på web deler alle SVG-ene samme dokument.
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const g = redigering.geometri;
  const o = orientert(w, h, g.kvart);
  const u = hele ? { x: 0, y: 0, w: 1, h: 1 } : g.utsnitt;
  const vb = { x: u.x * o.w, y: u.y * o.h, w: u.w * o.w, h: u.h * o.h };
  const m = fargeMatrise(redigering.justering);
  const sk = utenSkarphet ? 0 : skarphetMengde(redigering.justering);
  const vig = vignettStyrke(redigering.justering);
  const harFilter = !erIdentitet(m) || sk > 0;
  const blur = Math.max(0.6, Math.max(w, h) / 1600);
  const fid = `f${uid}`;
  const vid = `v${uid}`;
  return (
    <Svg ref={ref} width={bredde} height={hoyde} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} preserveAspectRatio={fyll ? 'xMidYMid slice' : 'none'}>
      <Defs>
        {harFilter ? (
          <Filter id={fid} x="0" y="0" width="1" height="1">
            <FeColorMatrix type="matrix" values={m} result="farge" />
            {sk > 0 ? <FeGaussianBlur in="farge" stdDeviation={blur} result="uskarp" /> : null}
            {sk > 0 ? <FeComposite in="farge" in2="uskarp" operator="arithmetic" k1={0} k2={1 + sk} k3={-sk} k4={0} /> : null}
          </Filter>
        ) : null}
        {vig > 0 ? (
          <RadialGradient id={vid} cx="50%" cy="50%" r="72%">
            <Stop offset="0.45" stopColor="#000" stopOpacity={0} />
            <Stop offset="1" stopColor="#000" stopOpacity={vig} />
          </RadialGradient>
        ) : null}
      </Defs>
      <Rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill="#000" />
      <G transform={transform(w, h, g)}>
        <SvgImage href={href} x={0} y={0} width={w} height={h} preserveAspectRatio="none" filter={harFilter ? `url(#${fid})` : undefined} onLoad={onLoad} />
      </G>
      {vig > 0 ? <Rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill={`url(#${vid})`} /> : null}
    </Svg>
  );
});
