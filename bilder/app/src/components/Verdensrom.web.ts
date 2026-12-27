import type { Map as Globe } from 'maplibre-gl';
import { horisont } from '../kartSteder';
import byer from '../bylys.json';

// Natural Earth, Populated Places Simple 1:50m (frie kartdata).
// Lengdegrad, breddegrad, størrelsesklasse og et utvalg navn. Lysene er
// illustrasjoner. Ingen av disse punktene kommer fra brukerens bildebibliotek.
export function verdensrom(map: Globe, lib: typeof import('maplibre-gl')) {
  const beholder = map.getCanvasContainer();
  const stjerner = document.createElement('canvas');
  const lys = document.createElement('canvas');
  for (const lag of [stjerner, lys]) {
    lag.style.cssText = 'position:absolute;inset:0;pointer-events:none';
    lag.setAttribute('aria-hidden', 'true');
  }
  beholder.prepend(stjerner);
  map.getCanvas().after(lys);
  const bylys = byer.map(([x, y, styrke, navn]) => ({
    pos: new lib.LngLat(+x, +y), styrke: +styrke, navn: String(navn),
  }));
  const himmel = stjerner.getContext('2d')!;
  const ctx = lys.getContext('2d')!;
  let w = 0, h = 0, harLys = false;
  function tilpass() {
    w = map.getContainer().clientWidth;
    h = map.getContainer().clientHeight;
    const skala = Math.min(window.devicePixelRatio, 2);
    for (const lag of [stjerner, lys]) {
      lag.style.width = w + 'px';
      lag.style.height = h + 'px';
      lag.width = w * skala;
      lag.height = h * skala;
      lag.getContext('2d')!.scale(skala, skala);
    }
    // Samme himmel ved hvert besøk. Tegnes bare når vinduet endrer størrelse.
    let seed = 715;
    const tilfeldig = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < w * h / 1750; i++) {
      const x = tilfeldig() * w, y = tilfeldig() * h, v = tilfeldig() ** 5;
      if (v > 0.84) {
        const glod = himmel.createRadialGradient(x, y, 0, x, y, 6);
        glod.addColorStop(0, '#a9d4ff6b');
        glod.addColorStop(1, '#4588ff00');
        himmel.fillStyle = glod;
        himmel.fillRect(x - 6, y - 6, 12, 12);
      }
      himmel.fillStyle = 'rgba(213,233,255,' + (0.16 + 0.72 * v) + ')';
      himmel.beginPath();
      himmel.arc(x, y, 0.32 + 0.72 * v, 0, Math.PI * 2);
      himmel.fill();
    }
    tegn();
  }

  function tegn() {
    if (!w || !h) return;
    // Tangenten fra kameraet til kulen bestemmer den synlige horisonten.
    // Kartet har ingen helning. Lys, skygge og atmosfære følger samme radius.
    const t = map.transform;
    const r = horisont(t.worldSize, map.getCenter().lat, t.cameraToCenterDistance);
    const synlighet = Math.min(1, Math.max(0, 2.4 - r / Math.min(w, h)));
    if (harLys) ctx.clearRect(0, 0, w, h);
    harLys = synlighet > 0;
    if (!harLys) return;
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.globalAlpha = synlighet;
    const kant = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.33);
    for (const [stopp, farge] of [
      [0, '#00000000'], [0.60, '#3582ff00'], [0.725, '#62acff44'], [0.749, '#96dcffbb'],
      [0.752, '#abedff'], [0.758, '#458affad'], [0.78, '#306eff50'], [0.84, '#295dd522'], [1, '#164bda00'],
    ] as const) kant.addColorStop(stopp, farge);
    ctx.fillStyle = kant;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    // La atmosfæren forsvinne mot nattsiden, med en smal varm skumringssone.
    const sol = ctx.createLinearGradient(-0.42 * r, -0.11 * r, 0.2 * r, 0.05 * r);
    sol.addColorStop(0, '#fff1');
    sol.addColorStop(0.48, '#fff3');
    sol.addColorStop(0.78, '#ffff');
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = sol;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.globalCompositeOperation = 'source-over';
    for (const vinkel of [1.98, 5.12]) {
      const x = r * Math.cos(vinkel), y = r * Math.sin(vinkel);
      const solrand = ctx.createRadialGradient(x, y, 0, x, y, r * 0.19);
      solrand.addColorStop(0, '#ffc681');
      solrand.addColorStop(1, '#ff723e00');
      ctx.strokeStyle = solrand;
      ctx.lineWidth = Math.max(1, r * 0.006);
      ctx.shadowColor = '#ff8743';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(0, 0, r, vinkel - 0.2, vinkel + 0.2);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    const skygge = ctx.createLinearGradient(-r * 0.45, -r * 0.12, r * 0.29, r * 0.08);
    skygge.addColorStop(0, '#020b18ff');
    skygge.addColorStop(0.39, '#02112af5');
    skygge.addColorStop(0.60, '#071424bd');
    skygge.addColorStop(1, '#04162b00');
    ctx.globalAlpha = synlighet * 0.88;
    ctx.fillStyle = skygge;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.clip();
    const tekster: { x: number; y: number }[] = [];
    ctx.textAlign = 'center';
    ctx.font = '500 10px system-ui';
    for (const { pos, styrke, navn } of bylys) {
      if (t.isLocationOccluded(pos)) continue;
      const p = map.project(pos);
      if (p.x < 0 || p.x > w || p.y < 0 || p.y > h) continue;
      const x = p.x - w / 2, y = p.y - h / 2;
      const natt = Math.min(1, -(x + y * 0.27) / r * 3);
      if (natt > 0) {
        ctx.globalAlpha = synlighet * natt;
        ctx.fillStyle = '#ffaa482b';
        ctx.fillRect(x - styrke / 2, y - styrke / 2, styrke, styrke);
        ctx.fillStyle = '#ffe6ad';
        ctx.fillRect(x - 0.5, y - 0.5, styrke * 0.43, styrke * 0.43);
      }
      if (navn && Math.hypot(Math.abs(x) + navn.length * 3.5, Math.abs(y) + 13) < r && !tekster.some(a => Math.abs(a.x - x) < 94 && Math.abs(a.y - y) < 34)) {
        tekster.push({ x, y });
        ctx.globalAlpha = synlighet * 0.75;
        ctx.fillStyle = '#0009';
        ctx.fillText(navn, x, y + 1);
        ctx.fillStyle = 'white';
        ctx.fillText(navn, x, y);
      }
    }
    ctx.restore();
  }
  tilpass();
  map.on('resize', tilpass);
  map.on('move', tegn);
  return () => {
    map.off('resize', tilpass);
    map.off('move', tegn);
    stjerner.remove();
    lys.remove();
  };
}
