// Lager verdenskartet til «Innlogginger i verden» i Administrasjon (src/konto/admin/verdenskart-data.ts).
// Kilde: Natural Earth 110m, landene (public domain, https://www.naturalearthdata.com/). Last ned
// ne_110m_admin_0_countries.geojson (for eksempel fra github.com/nvkelso/natural-earth-vector, mappen geojson/) og kjør:
//   node tools/lag-verdenskart.mjs ne_110m_admin_0_countries.geojson
// Landene projiseres med Equal Earth (samme formel som i src/konto/admin/kart.ts), forenkles og lagres som SVG-stier.
import { readFileSync, writeFileSync } from 'node:fs';

const [kildefil] = process.argv.slice(2);
if (!kildefil) { console.error('Bruk: node tools/lag-verdenskart.mjs <ne_110m_admin_0_countries.geojson>'); process.exit(1); }

// Equal Earth (Šavrič, Patterson og Jenny 2018). Må være lik prosjekter() i kart.ts.
const A1 = 1.340264, A2 = -0.081106, A3 = 0.000893, A4 = 0.003796, M = Math.sqrt(3) / 2;
const BREDDE = 1000, K = BREDDE / (2 * Math.PI / (M * A1)), Y_TOPP = 1.3173627591574133, SOR = -60;
function prosjekter(lon, lat) {
  const l = (lon * Math.PI) / 180, t = Math.asin(M * Math.sin((lat * Math.PI) / 180)), t2 = t * t, t6 = t2 * t2 * t2;
  const x = (l * Math.cos(t)) / (M * (A1 + 3 * A2 * t2 + t6 * (7 * A3 + 9 * A4 * t2)));
  const y = t * (A1 + A2 * t2 + t6 * (A3 + A4 * t2));
  return [BREDDE / 2 + x * K, (Y_TOPP - y) * K];
}

// Douglas–Peucker
function forenkle(p, tol) {
  if (p.length < 4) return p;
  const behold = new Uint8Array(p.length); behold[0] = behold[p.length - 1] = 1;
  const stabel = [[0, p.length - 1]];
  while (stabel.length) {
    const [a, b] = stabel.pop(); let maks = 0, idx = -1;
    const [ax, ay] = p[a], [bx, by] = p[b], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-9;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = p[i]; let u = ((px - ax) * dx + (py - ay) * dy) / l2; u = Math.max(0, Math.min(1, u));
      const ex = ax + u * dx - px, ey = ay + u * dy - py, d = ex * ex + ey * ey;
      if (d > maks) { maks = d; idx = i; }
    }
    if (maks > tol * tol) { behold[idx] = 1; stabel.push([a, idx], [idx, b]); }
  }
  return p.filter((_, i) => behold[i]);
}
const areal = (p) => Math.abs(p.reduce((s, [x, y], i) => { const [x2, y2] = p[(i + 1) % p.length]; return s + x * y2 - x2 * y; }, 0) / 2);
const tall = (n) => { const s = (Math.round(n * 10) / 10).toFixed(1).replace(/\.0$/, '').replace(/^(-?)0\./, '$1.'); return s === '-0' ? '0' : s; };

const g = JSON.parse(readFileSync(kildefil, 'utf8'));
const land = [];
for (const f of g.features) {
  const q = f.properties;
  const iso = (q.ISO_A2_EH && q.ISO_A2_EH !== '-99' ? q.ISO_A2_EH : q.ISO_A2 && q.ISO_A2 !== '-99' ? q.ISO_A2 : '');
  if (iso === 'AQ') continue;   // Antarktis tas ikke med (ingen innlogginger derfra, og den tar mye plass)
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  let d = '';
  for (const poly of polys) for (const ring of poly) {
    let p = ring.map(([lo, la]) => prosjekter(lo, Math.max(la, SOR - 2)));
    p = forenkle(p, 0.45);
    if (p.length > 1 && p[0][0] === p[p.length - 1][0] && p[0][1] === p[p.length - 1][1]) p.pop();
    if (p.length < 3 || areal(p) < 1.2) continue;
    let [px, py] = [Math.round(p[0][0] * 10) / 10, Math.round(p[0][1] * 10) / 10];
    let s = 'M' + tall(px) + ' ' + tall(py) + 'l';
    const deler = [];
    for (const [x, y] of p.slice(1)) {
      const rx = Math.round(x * 10) / 10, ry = Math.round(y * 10) / 10, dx = rx - px, dy = ry - py;
      if (Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05) continue;
      deler.push(tall(dx) + (dy < 0 ? '' : ' ') + tall(dy)); px = rx; py = ry;
    }
    s += deler.join(' ').replace(/ -/g, '-') + 'z';
    d += s;
  }
  if (d) land.push([iso, q.NAME, d]);
}
land.sort((a, b) => a[1].localeCompare(b[1]));
const hoyde = Math.ceil(prosjekter(0, SOR)[1]);
const ut = `// Laget av tools/lag-verdenskart.mjs fra Natural Earth 110m (public domain). Ikke rediger for hånd.
// Equal Earth-projeksjon, ${BREDDE} × ${hoyde} (Antarktis er utelatt). Hvert land: [ISO-2 ('' hvis ukjent), SVG-sti].
export const KART_BREDDE = ${BREDDE};
export const KART_HOYDE = ${hoyde};
export const LAND: [string, string][] = [
${land.map(([i, , d]) => `  [${JSON.stringify(i)}, ${JSON.stringify(d)}],`).join('\n')}
];
`;
const mål = new URL('../src/konto/admin/verdenskart-data.ts', import.meta.url);
writeFileSync(mål, ut);
console.log(`${land.length} land, ${(ut.length / 1024).toFixed(1)} kB → ${mål.pathname}`);
