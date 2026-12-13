// Skjold Torden · kartet: OpenStreetMap-fliser og et temperaturlag vi regner ut selv.
// Temperaturen hentes i et rutenett av punkter innenfor utsnittet (GET /api/kart), og fylles ut mellom punktene med
// vektet avstand (IDW) på et lite lerret. Ingen kartbibliotek: bare fliser, dra, klyp og zoom med knappene.

const T = 256;
const lonTilX = (lon, z) => ((lon + 180) / 360) * T * 2 ** z;
const latTilY = (lat, z) => { const r = (lat * Math.PI) / 180; return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * T * 2 ** z; };
const xTilLon = (x, z) => (x / (T * 2 ** z)) * 360 - 180;
const yTilLat = (y, z) => { const n = Math.PI - (2 * Math.PI * y) / (T * 2 ** z); return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); };

// Skjold-skalaen for temperatur: fiolett i kulda, is, grønngrått rundt 5 °C, gull og glo i varmen.
export const SKALA = [[-25, [92, 58, 196]], [-15, [80, 104, 222]], [-5, [96, 160, 236]], [0, [150, 206, 236]], [5, [158, 206, 170]],
  [10, [220, 206, 120]], [15, [240, 196, 106]], [20, [236, 150, 70]], [25, [220, 96, 60]], [32, [168, 44, 60]]];
export function tempFarge(t) {
  if (t <= SKALA[0][0]) return SKALA[0][1];
  for (let i = 1; i < SKALA.length; i++) {
    const [a, ca] = SKALA[i - 1], [b, cb] = SKALA[i];
    if (t <= b) { const u = (t - a) / (b - a); return ca.map((v, k) => Math.round(v + (cb[k] - v) * u)); }
  }
  return SKALA[SKALA.length - 1][1];
}

/**
 * Lager kartet i en boks. valg: { lat, lon, z, fliser (URL-mal), hentPunkter(boks) → [{ lat, lon, temp }], merke: { lat, lon } }.
 */
export function lagKart(boks, valg) {
  let z = valg.z || 8, cx = lonTilX(valg.lon, z), cy = latTilY(valg.lat, z);
  const flislag = document.createElement('div'); flislag.className = 'kart-fliser';
  const lerret = document.createElement('canvas'); lerret.className = 'kart-temp';
  const etiketter = document.createElement('div'); etiketter.className = 'kart-etiketter';
  const merke = document.createElement('div'); merke.className = 'kart-merke';
  boks.append(flislag, lerret, etiketter, merke);
  let punkter = [], visLag = true, tidtaker = null, sistHentet = '';
  const fliser = new Map();

  function tegn() {
    const b = boks.clientWidth, h = boks.clientHeight;
    const x0 = cx - b / 2, y0 = cy - h / 2, n = 2 ** z;
    const brukt = new Set();
    for (let ty = Math.floor(y0 / T); ty <= Math.floor((y0 + h) / T); ty++) {
      if (ty < 0 || ty >= n) continue;
      for (let tx = Math.floor(x0 / T); tx <= Math.floor((x0 + b) / T); tx++) {
        const wx = ((tx % n) + n) % n, nøkkel = `${z}/${wx}/${ty}/${tx}`;
        brukt.add(nøkkel);
        let img = fliser.get(nøkkel);
        if (!img) {
          img = new Image(); img.alt = ''; img.decoding = 'async'; img.draggable = false;
          img.src = valg.fliser.replace('{z}', z).replace('{x}', wx).replace('{y}', ty);
          flislag.append(img); fliser.set(nøkkel, img);
        }
        img.style.transform = `translate(${Math.round(tx * T - x0)}px, ${Math.round(ty * T - y0)}px)`;
      }
    }
    for (const [k, img] of fliser) if (!brukt.has(k)) { img.remove(); fliser.delete(k); }
    if (valg.merke) {
      merke.style.transform = `translate(${Math.round(lonTilX(valg.merke.lon, z) - x0)}px, ${Math.round(latTilY(valg.merke.lat, z) - y0)}px)`;
    }
    tegnLag();
    clearTimeout(tidtaker); tidtaker = setTimeout(hent, 350);
  }

  function utsnitt() {
    const b = boks.clientWidth, h = boks.clientHeight;
    return { nord: yTilLat(cy - h / 2, z), sør: yTilLat(cy + h / 2, z), vest: xTilLon(cx - b / 2, z), øst: xTilLon(cx + b / 2, z) };
  }

  async function hent() {
    const u = utsnitt();
    const nøkkel = [u.nord, u.sør, u.øst, u.vest].map((v) => v.toFixed(2)).join(',');
    if (nøkkel === sistHentet) return;
    sistHentet = nøkkel;
    try { punkter = await valg.hentPunkter(u); tegnLag(); } catch (e) { /* laget blir stående til neste gang */ }
  }

  function tegnLag() {
    const b = boks.clientWidth, h = boks.clientHeight, x0 = cx - b / 2, y0 = cy - h / 2;
    const S = 6, bw = Math.ceil(b / S), bh = Math.ceil(h / S);
    lerret.width = bw; lerret.height = bh;
    lerret.style.width = b + 'px'; lerret.style.height = h + 'px';
    etiketter.replaceChildren();
    if (!visLag || !punkter.length) return;
    const ctx = lerret.getContext('2d');
    const bilde = ctx.createImageData(bw, bh);
    const p = punkter.map((q) => ({ x: (lonTilX(q.lon, z) - x0) / S, y: (latTilY(q.lat, z) - y0) / S, t: q.temp }));
    for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) {
      let sv = 0, st = 0, treff = null;
      for (const q of p) {
        const d2 = (q.x - i) ** 2 + (q.y - j) ** 2;
        if (d2 < 0.5) { treff = q.t; break; }
        const w = 1 / (d2 * d2); sv += w; st += w * q.t;
      }
      const c = tempFarge(treff ?? st / sv), k = (j * bw + i) * 4;
      bilde.data[k] = c[0]; bilde.data[k + 1] = c[1]; bilde.data[k + 2] = c[2]; bilde.data[k + 3] = 150;
    }
    ctx.putImageData(bilde, 0, 0);
    // Temperaturen ved noen av punktene
    p.forEach((q, i) => {
      if (i % 2) return;
      const x = q.x * S, y = q.y * S;
      if (x < 16 || y < 16 || x > b - 16 || y > h - 16) return;
      const e = document.createElement('span');
      e.className = 'kart-tall' + (q.t < 0 ? ' kald' : '');
      e.textContent = Math.round(q.t) + '°';
      e.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
      etiketter.append(e);
    });
  }

  // Dra med mus eller finger, klyp og hjul for zoom.
  const pekere = new Map();
  let klypStart = null;
  boks.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; boks.setPointerCapture(e.pointerId); pekere.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
  boks.addEventListener('pointermove', (e) => {
    const p = pekere.get(e.pointerId);
    if (!p) return;
    if (pekere.size === 2) {
      const [a, b] = [...pekere.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      pekere.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (!klypStart) klypStart = d;
      if (d / klypStart > 1.6) { zoom(1); klypStart = d; } else if (d / klypStart < 0.62) { zoom(-1); klypStart = d; }
      return;
    }
    cx -= e.clientX - p.x; cy -= e.clientY - p.y;
    pekere.set(e.pointerId, { x: e.clientX, y: e.clientY });
    tegn();
  });
  const slipp = (e) => { pekere.delete(e.pointerId); if (pekere.size < 2) klypStart = null; };
  boks.addEventListener('pointerup', slipp); boks.addEventListener('pointercancel', slipp);
  boks.addEventListener('wheel', (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1 : -1); }, { passive: false });

  function zoom(d) {
    const nz = Math.max(4, Math.min(12, z + d));
    if (nz === z) return;
    const lat = yTilLat(cy, z), lon = xTilLon(cx, z);
    z = nz; cx = lonTilX(lon, z); cy = latTilY(lat, z);
    for (const img of fliser.values()) img.remove();
    fliser.clear(); punkter = []; sistHentet = '';
    tegn();
  }

  const ro = new ResizeObserver(() => tegn());
  ro.observe(boks);
  tegn();
  return {
    zoom, tegn,
    visLag(v) { visLag = v; tegnLag(); },
    flytt(lat, lon) { cx = lonTilX(lon, z); cy = latTilY(lat, z); valg.merke = { lat, lon }; tegn(); },
    fjern() { ro.disconnect(); clearTimeout(tidtaker); },
  };
}
