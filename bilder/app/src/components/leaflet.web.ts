import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { colors, oppsett } from '../theme';

// Leaflet med OpenStreetMap-fliser på web. Flisene tones mørke med et CSS-filter, så kartet passer
// til resten av appen.

let styled = false;
function style() {
  if (styled || typeof document === 'undefined') return;
  styled = true;
  const st = document.createElement('style');
  st.textContent = `
.skjold-kart{background:${colors.bgDeep}}
.skjold-kart .leaflet-tile-pane{filter:invert(1) hue-rotate(180deg) brightness(.82) contrast(.92) saturate(.6)}
.skjold-kart .leaflet-control-attribution{background:rgba(11,11,12,.75);color:${colors.dim};font:11px 'IBM Plex Mono',monospace}
.skjold-kart .leaflet-control-attribution a{color:${colors.text}}
.skjold-kart .leaflet-bar a{background:${colors.card};color:${colors.text};border-color:${colors.line}}
.skjold-kart .leaflet-bar a:hover{background:${colors.card3}}
.skjold-kart .leaflet-top.leaflet-left .leaflet-control{margin:${oppsett.margSmal}px 0 0 ${oppsett.margSmal}px}
.skjold-klynge{border-radius:50%;border:2px solid ${colors.text};background-size:cover;background-position:center;box-shadow:0 3px 10px rgba(0,0,0,.5);position:relative;background-color:${colors.card2}}
.skjold-klynge span{position:absolute;right:-6px;top:-6px;min-width:22px;height:22px;padding:0 6px;border-radius:11px;background:${colors.accent};color:${colors.bgDeep};font:600 11px/22px Sora_600SemiBold,Sora,sans-serif;text-align:center;box-sizing:border-box}
.skjold-punkt{width:16px;height:16px;border-radius:50%;background:${colors.accent};border:3px solid ${colors.text};box-shadow:0 2px 6px rgba(0,0,0,.5)}
`;
  document.head.appendChild(st);
}

export function createMap(el: HTMLElement, opts: { interactive?: boolean; center?: [number, number]; zoom?: number } = {}) {
  style();
  el.classList.add('skjold-kart');
  const interactive = opts.interactive !== false;
  const map = L.map(el, {
    center: opts.center ?? [62, 10],
    zoom: opts.zoom ?? 4,
    zoomControl: interactive,
    attributionControl: true,
    dragging: interactive,
    scrollWheelZoom: interactive,
    doubleClickZoom: interactive,
    touchZoom: interactive,
    keyboard: interactive,
    worldCopyJump: true,
  });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>-bidragsytere',
  }).addTo(map);
  map.attributionControl.setPrefix(false);
  return map;
}

export { L };
