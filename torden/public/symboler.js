// Skjold Torden · værsymbolene. Egne tegninger i Skjold-stil: skyene er bygget av liggende kapsler (som stavene i
// Skjold-merket), sola har korte kapsler som stråler, og lynet er gull. Tegnes som SVG fra MET-symbolkoden
// (f.eks. «lightsnowshowers_night»). Fargene kommer fra CSS-variablene --sym-*, så de passer i lyst og mørkt tema.

let løpenr = 0;
const f = (n) => +n.toFixed(2);

function sol(cx, cy, r, stråler = true) {
  let s = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="var(--sym-sol)"/>`;
  if (stråler) {
    // Strålene i en egen gruppe, så de kan dreie sakte når symbolet er animert (.symbol.animert i app.css).
    s += `<g class="sym-straaler" style="transform-origin:${cx}px ${cy}px">`;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4, r1 = r + 3.2, r2 = r + 7.6;
      s += `<line x1="${f(cx + r1 * Math.cos(a))}" y1="${f(cy + r1 * Math.sin(a))}" x2="${f(cx + r2 * Math.cos(a))}" y2="${f(cy + r2 * Math.sin(a))}" stroke="var(--sym-sol)" stroke-width="3.2" stroke-linecap="round"/>`;
    }
    s += '</g>';
  }
  return s;
}
function måne(cx, cy, r) {
  const id = 'tm' + ++løpenr;
  return `<mask id="${id}"><rect x="0" y="0" width="64" height="64" fill="#fff"/><circle cx="${f(cx + r * 0.55)}" cy="${f(cy - r * 0.45)}" r="${f(r * 0.85)}" fill="#000"/></mask>` +
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="var(--sym-mane)" mask="url(#${id})"/>`;
}
/** Skumring i mørketiden: sola halvveis under en horisont. */
function skumring(cx, cy, r) {
  const id = 'ts' + ++løpenr;
  return `<clipPath id="${id}"><rect x="0" y="0" width="64" height="${cy}"/></clipPath><g clip-path="url(#${id})">${sol(cx, cy, r)}</g>` +
    `<rect x="${cx - r - 9}" y="${cy + 1}" width="${2 * r + 18}" height="3.4" rx="1.7" fill="var(--sym-sol)" opacity=".55"/>`;
}
/** Skya: tre liggende kapsler. x, y er øvre venstre hjørne, b er bredden. */
function sky(x, y, b, farge = 'var(--sym-sky)') {
  const h = b * 0.3;
  return `<g class="sym-sky${farge === 'var(--sym-sky2)' ? ' bak' : ''}" fill="${farge}"><rect x="${f(x + b * 0.26)}" y="${f(y)}" width="${f(b * 0.46)}" height="${f(h)}" rx="${f(h / 2)}"/>` +
    `<rect x="${f(x + b * 0.08)}" y="${f(y + h * 0.72)}" width="${f(b * 0.78)}" height="${f(h)}" rx="${f(h / 2)}"/>` +
    `<rect x="${f(x)}" y="${f(y + h * 1.44)}" width="${f(b)}" height="${f(h)}" rx="${f(h / 2)}"/></g>`;
}
function dråper(n, x0, y0, farge = 'var(--sym-regn)') {
  let s = '';
  for (let i = 0; i < n; i++) {
    const x = x0 + i * 8.5, y = y0 + (i % 2) * 4;
    s += `<line class="sym-drape" style="animation-delay:${-i * 0.29}s" x1="${x + 2.2}" y1="${y}" x2="${x - 1.4}" y2="${y + 7}" stroke="${farge}" stroke-width="3.2" stroke-linecap="round"/>`;
  }
  return s;
}
function fnugg(n, x0, y0) {
  let s = '';
  for (let i = 0; i < n; i++) {
    const x = x0 + i * 8.5, y = y0 + 2 + (i % 2) * 4;
    s += `<circle class="sym-fnugg" style="animation-delay:${-i * 0.9}s" cx="${x}" cy="${y + 2}" r="3" fill="var(--sym-sno)" stroke="var(--sym-sno-kant)" stroke-width="1.2"/>`;
  }
  return s;
}
const lyn = (x, y) => `<path class="sym-lyn" d="M${x + 5} ${y}L${x - 1} ${y + 10}h5.2L${x + 1} ${y + 19}l10-12.5h-5.6L${x + 9.5} ${y}Z" fill="var(--sym-lyn)" stroke="var(--sym-lyn-kant)" stroke-width="1.2" stroke-linejoin="round"/>`;

/** Symbolkoden delt opp. */
function del(kode) {
  const m = /^([a-z]+?)(andthunder)?(?:_(day|night|polartwilight))?$/.exec(String(kode || ''));
  return m ? { grunn: m[1], tid: m[3] || 'day', torden: !!m[2] } : { grunn: '', tid: 'day', torden: false };
}

/** SVG-teksten for en symbolkode. str: bredde og høyde i px. */
export function symbolSvg(kode, str = 40) {
  const { grunn, tid, torden } = del(kode);
  const himmel = (cx, cy, r) => (tid === 'night' ? måne(cx, cy, r) : tid === 'polartwilight' ? skumring(cx, cy + 2, r) : sol(cx, cy, r));
  let s = '';
  if (!grunn) s = `<rect x="16" y="29" width="32" height="6" rx="3" fill="var(--sym-sky2)"/>`;
  else if (grunn === 'clearsky') s = tid === 'night' ? måne(32, 32, 15) : tid === 'polartwilight' ? skumring(32, 36, 12) : sol(32, 32, 11.5);
  else if (grunn === 'fair') s = himmel(24, 22, 10) + sky(28, 34, 28);
  else if (grunn === 'partlycloudy') s = himmel(22, 20, 9) + sky(14, 26, 42);
  else if (grunn === 'cloudy') s = sky(20, 12, 34, 'var(--sym-sky2)') + sky(8, 24, 44);
  else if (grunn === 'fog') s = sky(10, 10, 42, 'var(--sym-sky2)') + [38, 45, 52].map((y, i) => `<rect class="sym-taake" style="animation-delay:${-i * 1.3}s" x="${8 + i * 4}" y="${y}" width="${46 - i * 6}" height="4" rx="2" fill="var(--sym-sky)" opacity="${0.9 - i * 0.2}"/>`).join('');
  else {
    // Nedbør: lett, vanlig og mye, som byger (med sol eller måne) eller som jevn nedbør (to skyer).
    const lett = grunn.startsWith('light'), mye = grunn.startsWith('heavy'), byger = grunn.endsWith('showers');
    const n = lett ? 2 : mye ? 4 : 3;
    const type = /snow/.test(grunn) ? 'snø' : /sleet/.test(grunn) ? 'sludd' : 'regn';
    const skyFarge = mye ? 'var(--sym-sky-mork)' : 'var(--sym-sky)';
    s = byger ? himmel(20, 15, 8.5) + sky(12, 15, 40, skyFarge) : sky(20, 4, 32, 'var(--sym-sky2)') + sky(8, 13, 44, skyFarge);
    const x0 = 32 - ((n - 1) * 8.5) / 2, y0 = byger ? 48 : 48;
    if (type === 'regn') s += dråper(n, x0, y0);
    else if (type === 'snø') s += fnugg(n, x0, y0);
    else s += dråper(Math.ceil(n / 2), x0, y0) + fnugg(Math.floor(n / 2) || 1, x0 + Math.ceil(n / 2) * 8.5, y0);
  }
  if (torden) s += lyn(36, 38);
  return `<svg class="sym" viewBox="0 0 64 64" width="${str}" height="${str}" role="img" aria-hidden="true">${s}</svg>`;
}

/** Symbolet som element. */
export function symbol(kode, str = 40, tekst = '') {
  const el = document.createElement('span');
  el.className = 'symbol';
  el.innerHTML = symbolSvg(kode, str);
  if (tekst) { el.setAttribute('role', 'img'); el.setAttribute('aria-label', tekst); el.title = tekst; }
  return el;
}

/** Dagsymbol: varianten for dagen (oversikter med én rad per dag). */
export const dagKode = (k) => String(k || '').replace(/_night$/, '_day');
