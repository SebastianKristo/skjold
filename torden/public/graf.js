// Skjold Torden · grafene (SVG uten bibliotek). Fargene kommer fra CSS-variablene, så de passer i begge temaene.
import { symbolSvg } from './symboler.js';

const f = (n) => +n.toFixed(1);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const timeFmt = new Map();
export function klokke(ms, tz, valg = { hour: '2-digit' }) {
  const k = tz + JSON.stringify(valg);
  if (!timeFmt.has(k)) timeFmt.set(k, new Intl.DateTimeFormat('nb-NO', { timeZone: tz, hourCycle: 'h23', ...valg }));
  return timeFmt.get(k).format(new Date(ms));
}
const grad = (v) => (v === null || v === undefined ? '' : (Math.round(v) === 0 ? 0 : Math.round(v)) + '°');
/** Pen skala: rundt tall som dekker verdiene. */
function skala(min, maks, steg) {
  const lo = Math.floor(min / steg) * steg, hi = Math.ceil(maks / steg) * steg;
  return hi === lo ? [lo - steg, hi + steg] : [lo, hi];
}
/** Glatt kurve gjennom punktene (Catmull-Rom til Bézier). */
function kurve(p) {
  if (p.length < 2) return p.length ? `M${p[0][0]},${p[0][1]}` : '';
  let d = `M${f(p[0][0])},${f(p[0][1])}`;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i - 1] || p[i], b = p[i], c = p[i + 1], e = p[i + 2] || c;
    d += `C${f(b[0] + (c[0] - a[0]) / 6)},${f(b[1] + (c[1] - a[1]) / 6)} ${f(c[0] - (e[0] - b[0]) / 6)},${f(c[1] - (e[1] - b[1]) / 6)} ${f(c[0])},${f(c[1])}`;
  }
  return d;
}
/** Pil som peker dit vinden blåser (MET oppgir hvor den kommer fra). */
export const vindpil = (retning, str = 14) => `<svg class="vindpil" viewBox="0 0 24 24" width="${str}" height="${str}" aria-hidden="true" style="transform:rotate(${retning ?? 0}deg)"><path d="M12 3v15M6.5 12.5 12 18l5.5-5.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

/**
 * Temperatur og nedbør time for time: symbol øverst, temperaturkurve (gull over null, blå under) og nedbørsøyler med
 * intervall (lys: mulig mengde, mørk: ventet mengde). Bred: rulles sideveis på telefon.
 */
export function værGraf(timer, { tz, steg = 30 }) {
  const n = timer.length;
  const B = Math.max(320, n * steg + 40), Hø = 250, topp = 46, tempH = 120, bunnNed = 214, nedH = 56;
  const temps = timer.map((t) => t.temp).filter((v) => v !== null);
  const [lo, hi] = skala(Math.min(...temps), Math.max(...temps), 2);
  const y = (v) => topp + tempH - ((v - lo) / (hi - lo)) * tempH;
  const x = (i) => 30 + i * steg + steg / 2;
  const nedMaks = Math.max(4, ...timer.map((t) => t.nedbørMaks || 0));
  const yN = (v) => bunnNed - (v / nedMaks) * nedH;
  let s = '';
  // Rutenett og temperaturskala
  for (let v = lo; v <= hi; v += (hi - lo) / 4) s += `<line x1="28" x2="${B}" y1="${f(y(v))}" y2="${f(y(v))}" class="g-linje${Math.round(v) === 0 ? ' g-null' : ''}"/><text x="24" y="${f(y(v) + 4)}" class="g-akse" text-anchor="end">${grad(v)}</text>`;
  // Dagskiller og klokkeslett
  timer.forEach((t, i) => {
    const h = +klokke(t.tid, tz);
    if (h === 0 && i > 0) s += `<line x1="${f(x(i) - steg / 2)}" x2="${f(x(i) - steg / 2)}" y1="16" y2="${bunnNed + 6}" class="g-dag"/><text x="${f(x(i) - steg / 2 + 6)}" y="14" class="g-dagnavn">${esc(klokke(t.tid, tz, { weekday: 'long', day: 'numeric', month: 'short' }))}</text>`;
    if (h % 3 === 0) s += `<text x="${f(x(i))}" y="${Hø - 12}" class="g-akse" text-anchor="middle">${String(h).padStart(2, '0')}</text>`;
  });
  // Nedbør
  timer.forEach((t, i) => {
    const w = steg * 0.62, x0 = x(i) - w / 2;
    if (t.nedbørMaks > 0) s += `<rect x="${f(x0)}" y="${f(yN(t.nedbørMaks))}" width="${f(w)}" height="${f(bunnNed - yN(t.nedbørMaks))}" rx="3" class="g-ned-maks"/>`;
    if (t.nedbør > 0) s += `<rect x="${f(x0)}" y="${f(yN(t.nedbør))}" width="${f(w)}" height="${f(bunnNed - yN(t.nedbør))}" rx="3" class="g-ned"/>`;
  });
  s += `<line x1="28" x2="${B}" y1="${bunnNed}" y2="${bunnNed}" class="g-linje"/>`;
  // Temperaturkurven, farget over og under null
  const pts = timer.map((t, i) => [x(i), y(t.temp ?? lo)]);
  const z = Math.max(topp, Math.min(topp + tempH, y(0)));
  const gid = 'tg' + Math.random().toString(36).slice(2, 8);
  s += `<defs><linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="0" y1="${topp}" x2="0" y2="${topp + tempH}"><stop offset="${f((z - topp) / tempH)}" stop-color="var(--varm)"/><stop offset="${f((z - topp) / tempH)}" stop-color="var(--kald)"/></linearGradient></defs>`;
  s += `<path d="${kurve(pts)}" fill="none" stroke="url(#${gid})" stroke-width="3" stroke-linecap="round"/>`;
  // Symboler og temperatur hver tredje time
  timer.forEach((t, i) => {
    if (i % 3 !== 0) return;
    s += `<g transform="translate(${f(x(i) - 13)},18)">${symbolSvg(t.symbol, 26).replace('<svg ', '<svg x="0" y="0" ')}</g>`;
    s += `<text x="${f(x(i))}" y="${f(pts[i][1] - 9)}" class="g-verdi ${t.temp < 0 ? 'kald' : 'varm'}" text-anchor="middle">${grad(t.temp)}</text>`;
  });
  return `<svg class="graf" viewBox="0 0 ${B} ${Hø}" width="${B}" height="${Hø}" role="img" aria-label="Temperatur og nedbør time for time">${s}</svg>`;
}

/** Vind time for time: middelvind (heltrukken), kast (stiplet) og piler. */
export function vindGraf(timer, { tz, steg = 30 }) {
  const n = timer.length, B = Math.max(320, n * steg + 40), Hø = 150, topp = 30, h = 84;
  const maks = Math.max(6, ...timer.map((t) => t.kast ?? t.vind ?? 0));
  const [, hi] = skala(0, maks, 5);
  const x = (i) => 30 + i * steg + steg / 2, y = (v) => topp + h - (v / hi) * h;
  let s = '';
  for (let v = 0; v <= hi; v += hi / 2) s += `<line x1="28" x2="${B}" y1="${f(y(v))}" y2="${f(y(v))}" class="g-linje"/><text x="24" y="${f(y(v) + 4)}" class="g-akse" text-anchor="end">${v}</text>`;
  timer.forEach((t, i) => {
    const hh = +klokke(t.tid, tz);
    if (hh % 3 === 0) {
      s += `<text x="${f(x(i))}" y="${Hø - 8}" class="g-akse" text-anchor="middle">${String(hh).padStart(2, '0')}</text>`;
      s += `<g transform="translate(${f(x(i) - 8)},4)" class="g-pil">${vindpil(t.retning, 16).replace('<svg ', '<svg x="0" y="0" ')}</g>`;
    }
    if (hh === 0 && i > 0) s += `<line x1="${f(x(i) - steg / 2)}" x2="${f(x(i) - steg / 2)}" y1="${topp - 6}" y2="${topp + h}" class="g-dag"/>`;
  });
  const kast = timer.map((t, i) => [x(i), y(t.kast ?? t.vind ?? 0)]), vind = timer.map((t, i) => [x(i), y(t.vind ?? 0)]);
  s += `<path d="${kurve(kast)}" fill="none" class="g-kast"/><path d="${kurve(vind)}" fill="none" class="g-vind"/>`;
  return `<svg class="graf" viewBox="0 0 ${B} ${Hø}" width="${B}" height="${Hø}" role="img" aria-label="Vind og vindkast time for time">${s}</svg>`;
}

/**
 * Linjer for flere serier over samme tid: [{ navn, farge, punkter: [{ tid, v }], søyler? }].
 * bredde: tegnes til bredden av boksen. enhet: '°', ' mm' eller ' m/s'.
 */
export function linjer(serier, { bredde = 600, høyde = 200, tz, enhet = '', nullLinje = false, minSpenn = 4, søyler = false }) {
  const alle = serier.flatMap((s) => s.punkter.filter((p) => p.v !== null && p.v !== undefined));
  if (!alle.length) return '<p class="dempet liten">Ingen data.</p>';
  const t0 = Math.min(...alle.map((p) => p.tid)), t1 = Math.max(...alle.map((p) => p.tid));
  let lo = Math.min(...alle.map((p) => p.v)), hi = Math.max(...alle.map((p) => p.v));
  if (søyler) lo = 0;
  if (hi - lo < minSpenn) { const m = (hi + lo) / 2; lo = søyler ? 0 : m - minSpenn / 2; hi = søyler ? minSpenn : m + minSpenn / 2; }
  const steg = (hi - lo) > 20 ? 10 : (hi - lo) > 8 ? 4 : (hi - lo) > 3 ? 2 : 1;
  [lo, hi] = skala(lo, hi, steg);
  const v0 = 38, h0 = 14, B = Math.max(260, bredde), Hø = høyde, hBunn = Hø - 26;
  const x = (t) => v0 + ((t - t0) / Math.max(1, t1 - t0)) * (B - v0 - 10), y = (v) => h0 + (1 - (v - lo) / (hi - lo)) * (hBunn - h0);
  let s = '';
  for (let v = lo; v <= hi + 1e-9; v += steg) s += `<line x1="${v0 - 4}" x2="${B - 6}" y1="${f(y(v))}" y2="${f(y(v))}" class="g-linje${nullLinje && v === 0 ? ' g-null' : ''}"/><text x="${v0 - 8}" y="${f(y(v) + 4)}" class="g-akse" text-anchor="end">${Math.round(v * 10) / 10}${enhet === '°' ? '°' : ''}</text>`;
  const timer = Math.max(1, Math.round((t1 - t0) / 3600e3));
  const hvert = timer > 36 ? 12 : timer > 18 ? 6 : 3;
  for (let t = Math.ceil(t0 / 3600e3) * 3600e3; t <= t1; t += 3600e3) {
    const hh = +klokke(t, tz);
    if (hh % hvert === 0) s += `<text x="${f(x(t))}" y="${Hø - 6}" class="g-akse" text-anchor="middle">${String(hh).padStart(2, '0')}</text>`;
    if (hh === 0 && t > t0) s += `<line x1="${f(x(t))}" x2="${f(x(t))}" y1="${h0}" y2="${hBunn}" class="g-dag"/>`;
  }
  if (søyler) {
    const n = serier.length, w = Math.max(1.5, ((B - v0) / Math.max(1, timer)) * 0.8 / n);
    serier.forEach((sr, k) => { for (const p of sr.punkter) if (p.v > 0) s += `<rect x="${f(x(p.tid) - (n * w) / 2 + k * w)}" y="${f(y(p.v))}" width="${f(w)}" height="${f(hBunn - y(p.v))}" rx="1.5" fill="${sr.farge}"/>`; });
  } else {
    for (const sr of serier) {
      const pts = sr.punkter.filter((p) => p.v !== null && p.v !== undefined).map((p) => [x(p.tid), y(p.v)]);
      s += `<path d="${kurve(pts)}" fill="none" stroke="${sr.farge}" stroke-width="${sr.tykk || 2.4}" stroke-linecap="round"${sr.stiplet ? ' stroke-dasharray="4 5"' : ''}/>`;
    }
  }
  return `<svg class="graf" viewBox="0 0 ${B} ${Hø}" width="100%" height="${Hø}" preserveAspectRatio="xMinYMid meet" role="img">${s}</svg>`;
}

/** Nedbør de neste 90 minuttene: søyler hvert femte minutt. */
export function nowcastGraf(punkter, { nå, bredde = 320 }) {
  const B = Math.max(240, bredde), Hø = 92, bunn = 66;
  const maks = Math.max(2, ...punkter.map((p) => p.mm));
  const n = punkter.length || 1, w = (B - 16) / n;
  let s = '';
  punkter.forEach((p, i) => {
    const h = p.mm >= 0.05 ? Math.max(3, (p.mm / maks) * (bunn - 8)) : 2;
    s += `<rect x="${f(8 + i * w + w * 0.15)}" y="${f(bunn - h)}" width="${f(w * 0.7)}" height="${f(h)}" rx="${f(Math.min(3, w * 0.3))}" class="${p.mm >= 0.05 ? 'g-ned' : 'g-tom'}"/>`;
  });
  s += `<line x1="8" x2="${B - 8}" y1="${bunn + 1}" y2="${bunn + 1}" class="g-linje"/>`;
  for (const m of [0, 30, 60, 90]) {
    const i = punkter.findIndex((p) => p.tid >= nå + m * 60e3 - 150e3);
    if (i >= 0) s += `<text x="${f(8 + i * w + w / 2)}" y="${Hø - 6}" class="g-akse" text-anchor="middle">${m === 0 ? 'Nå' : m + ' min'}</text>`;
  }
  return `<svg class="graf" viewBox="0 0 ${B} ${Hø}" width="100%" height="${Hø}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Nedbør de neste 90 minuttene">${s}</svg>`;
}
