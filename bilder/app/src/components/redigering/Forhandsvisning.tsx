import { forwardRef, memo, useId, useMemo } from 'react';
import { Platform } from 'react-native';
import Svg, { Defs, FeColorMatrix, FeComposite, FeGaussianBlur, Filter, G, Image as SvgImage, RadialGradient, Rect, Stop } from 'react-native-svg';
import {
  INGEN_RETTING, erIdentitet, fargeMatrise, orientert, raStorrelse, skarphetMengde, transform, vignettStyrke,
  type Geometri, type Justeringer, type Redigering, type Retting,
} from '../../redigering/justering';

// Nettleseren regner filtre i lineær farge som standard; telefonene (og filen som lagres) gjør det i sRGB.
// react-native-svg har ikke egenskapen, så på web settes den med CSS, så forhåndsvisningen blir lik.
if (Platform.OS === 'web' && typeof document !== 'undefined' && !document.getElementById('skjold-filter-css')) {
  const st = document.createElement('style');
  st.id = 'skjold-filter-css';
  st.textContent = 'svg filter, svg filter *{color-interpolation-filters:sRGB}';
  document.head.appendChild(st);
}

type Props = {
  href: string; w: number; h: number; redigering: Redigering; bredde: number; hoyde: number; hele?: boolean;
  /** Uten skarphet: på små miniatyrer synes den ikke, og mens du drar er den for dyr å regne ut for hver bevegelse. */
  utenSkarphet?: boolean;
  /** Fyll rammen (miniatyrer): skjær bort det som stikker utenfor, i stedet for å strekke. */
  fyll?: boolean;
  /** Rå piksler som må rettes opp (EXIF i originalen). Forhåndsvisningen fra serveren står alltid rett. */
  retting?: Retting;
  onLoad?: () => void;
};

/**
 * Det redigerte bildet tegnet med react-native-svg: transformen (roter, speil, rett opp), fargefilteret,
 * skarphet og vignett. Samme oppskrift som svgTekst() i justering.ts, så forhåndsvisningen og filen som lagres blir like.
 * `hele`: vis hele det orienterte bildet (beskjæringen tegner rammen oppå), ellers bare utsnittet.
 *
 * Filteret ligger på en ytre gruppe uten transform, med fast område (viewBox-en). Da regner iOS filteret i
 * skjermens retning, også når bildet er rotert eller speilet. Komponenten er memoisert: den tegnes bare på nytt
 * når noe som synes, er endret (ikke når rammen flyttes i Beskjær).
 */
const Tegning = forwardRef<Svg, Props>(function Forhandsvisning({ href, w, h, redigering, bredde, hoyde, hele, utenSkarphet, fyll, retting = INGEN_RETTING, onLoad }, ref) {
  // Egne id-er per tegning: på web deler alle SVG-ene samme dokument.
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const g = redigering.geometri;
  const j = redigering.justering;
  const o = orientert(w, h, g.kvart);
  const u = hele ? { x: 0, y: 0, w: 1, h: 1 } : g.utsnitt;
  const vb = { x: u.x * o.w, y: u.y * o.h, w: u.w * o.w, h: u.h * o.h };
  const ra = raStorrelse(w, h, retting);
  const m = useMemo(() => fargeMatrise(j), [j]);
  const sk = utenSkarphet ? 0 : skarphetMengde(j);
  const vig = vignettStyrke(j);
  const harFilter = !erIdentitet(m) || sk > 0;
  const blur = Math.max(0.6, Math.max(w, h) / 1600);
  const t = useMemo(() => transform(w, h, g, retting), [w, h, g, retting]);
  const fid = `f${uid}`;
  const vid = `v${uid}`;
  return (
    <Svg ref={ref} width={bredde} height={hoyde} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} preserveAspectRatio={fyll ? 'xMidYMid slice' : 'none'}>
      <Defs>
        {harFilter ? (
          <Filter id={fid} filterUnits="userSpaceOnUse" x={vb.x} y={vb.y} width={vb.w} height={vb.h}>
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
      <G filter={harFilter ? `url(#${fid})` : undefined}>
        <G transform={t}>
          <SvgImage href={href} x={0} y={0} width={ra.w} height={ra.h} preserveAspectRatio="none" onLoad={onLoad} />
        </G>
      </G>
      {vig > 0 ? <Rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill={`url(#${vid})`} /> : null}
    </Svg>
  );
});

const likJustering = (a: Justeringer, b: Justeringer) => a === b || (Object.keys(a) as (keyof Justeringer)[]).every((k) => a[k] === b[k]);

function likGeometri(a: Geometri, b: Geometri, hele: boolean | undefined) {
  if (a === b) return true;
  if (a.kvart !== b.kvart || a.speil !== b.speil || a.vinkel !== b.vinkel) return false;
  if (hele) return true; // utsnittet tegnes ikke når hele bildet vises
  const u = a.utsnitt;
  const v = b.utsnitt;
  return u === v || (u.x === v.x && u.y === v.y && u.w === v.w && u.h === v.h);
}

export const Forhandsvisning = memo(Tegning, (a, b) =>
  a.href === b.href && a.w === b.w && a.h === b.h && a.bredde === b.bredde && a.hoyde === b.hoyde && a.hele === b.hele
  && a.utenSkarphet === b.utenSkarphet && a.fyll === b.fyll && a.onLoad === b.onLoad
  && (a.retting ?? INGEN_RETTING).kvart === (b.retting ?? INGEN_RETTING).kvart && (a.retting ?? INGEN_RETTING).speil === (b.retting ?? INGEN_RETTING).speil
  && likJustering(a.redigering.justering, b.redigering.justering) && likGeometri(a.redigering.geometri, b.redigering.geometri, a.hele));
