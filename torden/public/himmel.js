// Himmelen bak appen (samme uttrykk som Apple-appen): én levende himmel for hver værtype MET bruker (symbol_code).
// Sol med stråler og varmeflimmer, skylag i parallakse, tåkebanker, regn med sprut nederst, sludd, snø med dybde,
// byger som kommer og går, lyn som lyser opp skyene, stjerner, månen (riktig fase), stjerneskudd og nordlys fra Kp.
// Vinden styrer vinkelen og farten på alt som faller og driver. To lag grantrær nederst. Vises bare i mørkt tema.
//
// Batteri: partiklene regnes ut fra tiden (ingen tilstand per partikkel), høyst ca. 180, 30 bilder i sekundet, og
// tegningen stopper når fanen er skjult. Med «Reduser bevegelse» (prefers-reduced-motion) blir det et stillbilde.

const SCENER = {
  natt: { farger: ['#070a1f', '#16205e', '#0b1030'], glød: ['#0f5f70', '#4a2c7a'], skog: ['#1a1e44', '#090b1c'] },
  dag: { farger: ['#123b86', '#2563a8', '#173b6a'], glød: ['#2b9bb8', '#4e5fd0'], skog: ['#1c3566', '#0c1a36'] },
  skyetDag: { farger: ['#1c2436', '#34405a', '#1a2233'], glød: ['#3e6f80', '#50507a'], skog: ['#252c3e', '#10141e'] },
  skumring: { farger: ['#0c0f2c', '#33266a', '#6a3557'], glød: ['#1d6f86', '#c0624e'], skog: ['#2c1f4a', '#120c22'] },
  uvær: { farger: ['#0d1120', '#232a44', '#141827'], glød: ['#2a3f66', '#3b2c5e'], skog: ['#1a1f30', '#0a0c14'] },
};
const mørk = (s) => s === 'natt' || s === 'skumring';

/** Alle symbolkodene MET bruker (uten dag/natt), med norske navn. Brukes av «Forhåndsvis vær». */
export const VÆRTYPER = [
  ['clearsky', 'Klarvær'], ['fair', 'Lettskyet'], ['partlycloudy', 'Delvis skyet'], ['cloudy', 'Skyet'], ['fog', 'Tåke'],
  ['lightrainshowers', 'Lette regnbyger'], ['rainshowers', 'Regnbyger'], ['heavyrainshowers', 'Kraftige regnbyger'],
  ['lightrain', 'Lett regn'], ['rain', 'Regn'], ['heavyrain', 'Kraftig regn'],
  ['lightsleetshowers', 'Lette sluddbyger'], ['sleetshowers', 'Sluddbyger'], ['heavysleetshowers', 'Kraftige sluddbyger'],
  ['lightsleet', 'Lett sludd'], ['sleet', 'Sludd'], ['heavysleet', 'Kraftig sludd'],
  ['lightsnowshowers', 'Lette snøbyger'], ['snowshowers', 'Snøbyger'], ['heavysnowshowers', 'Kraftige snøbyger'],
  ['lightsnow', 'Lett snø'], ['snow', 'Snø'], ['heavysnow', 'Kraftig snø'],
  ['lightrainshowersandthunder', 'Lette regnbyger og torden'], ['rainshowersandthunder', 'Regnbyger og torden'], ['heavyrainshowersandthunder', 'Kraftige regnbyger og torden'],
  ['lightrainandthunder', 'Lett regn og torden'], ['rainandthunder', 'Regn og torden'], ['heavyrainandthunder', 'Kraftig regn og torden'],
  ['lightssleetshowersandthunder', 'Lette sluddbyger og torden'], ['sleetshowersandthunder', 'Sluddbyger og torden'], ['heavysleetshowersandthunder', 'Kraftige sluddbyger og torden'],
  ['lightsleetandthunder', 'Lett sludd og torden'], ['sleetandthunder', 'Sludd og torden'], ['heavysleetandthunder', 'Kraftig sludd og torden'],
  ['lightssnowshowersandthunder', 'Lette snøbyger og torden'], ['snowshowersandthunder', 'Snøbyger og torden'], ['heavysnowshowersandthunder', 'Kraftige snøbyger og torden'],
  ['lightsnowandthunder', 'Lett snø og torden'], ['snowandthunder', 'Snø og torden'], ['heavysnowandthunder', 'Kraftig snø og torden'],
];
/** Typene som har dag-, natt- og skumringsvariant. */
export const harTid = (g) => g === 'clearsky' || g === 'fair' || g === 'partlycloudy' || /showers/.test(g);

/** Symbolkoden delt opp. */
function del(kode) {
  const m = /^([a-z]+?)(andthunder)?(?:_(day|night|polartwilight))?$/.exec(String(kode || ''));
  return m ? { grunn: m[1], tid: m[3] || 'day', torden: !!m[2] } : { grunn: '', tid: 'day', torden: false };
}

/** Alt himmelen trenger å vite, fra symbolkoden, vinden, Kp og sola. */
export function himmelValgFraKode(kode, { vind = 3, retning = null, kp = null, skumring = false, natt = null } = {}) {
  const d = del(kode);
  const g = d.grunn;
  const v = { kode, vind: vind ?? 3, retning, torden: d.torden, byger: /showers$/.test(g), tåke: g === 'fog', nordlys: 0 };
  v.nedfall = /snow/.test(g) ? 'snø' : /sleet/.test(g) ? 'sludd' : /rain/.test(g) ? 'regn' : null;
  v.styrke = /^light/.test(g) ? 0.45 : /^heavy/.test(g) ? 1 : 0.7;
  v.skydekke = { '': 0, clearsky: 0, fair: 0.22, partlycloudy: 0.5, fog: 0.55, cloudy: 0.95 }[g] ?? (v.byger ? 0.62 : /^heavy/.test(g) ? 1 : 0.92);
  if (v.torden) v.skydekke = Math.max(v.skydekke, 0.85);
  const erNatt = natt ?? d.tid === 'night';
  if (skumring || d.tid === 'polartwilight') v.scene = 'skumring';
  else if (erNatt) v.scene = 'natt';
  else if (v.torden || (/^heavy/.test(g) && !v.byger)) v.scene = 'uvær';
  else v.scene = v.skydekke >= 0.8 || v.tåke ? 'skyetDag' : 'dag';
  if (kp >= 3 && mørk(v.scene)) v.nordlys = Math.min(1, (kp - 2.5) / 4) * (1 - v.skydekke * 0.8);
  // Vinden langs skjermen: positiv mot høyre (øst). MET oppgir retningen vinden kommer fra.
  v.vindX = retning === null || retning === undefined ? 0.15 : Math.max(-1.5, Math.min(1.5, Math.sin(((retning + 180) * Math.PI) / 180) * v.vind / 9));
  return v;
}

/** Fra været nå (svaret fra /api/vaer). */
export function himmelValg(vær, { kp = null } = {}) {
  const nå = Date.now();
  const n = vær?.nå || {};
  const sol = vær?.sol || {};
  let skumring = false, natt = null;
  if (sol.tilstand === 'mørketid') natt = true;
  else if (sol.tilstand === 'midnattssol') natt = false;
  else if (sol.opp && sol.ned) {
    if (Math.abs(nå - sol.opp) < 45 * 60e3 || Math.abs(nå - sol.ned) < 45 * 60e3) skumring = true;
    else natt = !(nå > sol.opp && nå < sol.ned);
  }
  return himmelValgFraKode(n.symbol, { vind: n.vind, retning: n.retning, kp, skumring, natt });
}

// ── faste «tilfeldige» tall ──────────────────────────────────────────────────
function frø(n) { let s = n % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const hash = (n) => { const r = frø(Math.abs(n * 2654435761 + 97) % 2147483647); r(); return r(); };
const frac = (x) => x - Math.floor(x);

const STJERNER = (() => { const r = frø(7); return Array.from({ length: 110 }, () => ({ x: r(), y: r() * 0.7, z: 0.5 + r() * 1.4, f: 0.5 + r() * 1.5, fase: r() * 6.28 })); })();
const FALL = (() => { const r = frø(21); return Array.from({ length: 180 }, () => ({ x: r(), y: r(), z: r(), f: 0.8 + r() * 0.4, fase: r() * 6.28 })); })();
const SKYER = (() => {
  const r = frø(41), liste = [];
  for (let lag = 0; lag < 3; lag++) {
    const n = [5, 4, 3][lag];
    for (let i = 0; i < n; i++) liste.push({ lag, x: (i + r() * 0.6) / n, y: [0.06, 0.14, 0.24][lag] + r() * 0.12, b: [0.26, 0.38, 0.55][lag] * (0.8 + r() * 0.4), fart: 0.004 + lag * 0.005 });
  }
  return liste;
})();
const SKOG = (() => {
  const r = frø(99);
  return [0, 1].map((lag) => {
    const trær = [];
    for (let x = -0.04; x < 1.06; x += lag === 0 ? 0.035 + r() * 0.07 : 0.03 + r() * 0.05) {
      const h = lag === 0 ? 0.1 + r() * 0.12 : 0.06 + r() * 0.1;
      trær.push({ x, h, b: h * (0.2 + r() * 0.08) });
    }
    return trær;
  });
})();

/** Månefasen fra en kjent nymåne (6. januar 2000). 0 = ny, 0,5 = full. */
function månefase(d = Date.now()) { const a = ((d - 947182440000) / 864e5) % 29.530588853; return (a < 0 ? a + 29.530588853 : a) / 29.530588853; }

// ── tegningen ────────────────────────────────────────────────────────────────
let lerret, ctx, valg = himmelValgFraKode('clearsky_night'), ekte = valg, forhånd = null, ramme = 0, sist = 0;
const stille = matchMedia('(prefers-reduced-motion: reduce)');

function bakgrunn(b, h, s) {
  const g = ctx.createLinearGradient(0, 0, b * 0.3, h);
  g.addColorStop(0, s.farger[0]); g.addColorStop(0.5, s.farger[1]); g.addColorStop(1, s.farger[2]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, b, h);
  const m = Math.max(b, h);
  for (const [x, y, r, farge, a] of [[0.95, 0.52, 0.55, s.glød[0], 0.75], [0.05, 0.88, 0.5, s.glød[1], 0.65], [0.15, 0.12, 0.45, '#2b3ca8', 0.45]]) {
    const gl = ctx.createRadialGradient(b * x, h * y, 0, b * x, h * y, m * r);
    gl.addColorStop(0, farge + Math.round(a * 255).toString(16).padStart(2, '0')); gl.addColorStop(1, farge + '00');
    ctx.fillStyle = gl; ctx.fillRect(0, 0, b, h);
  }
}

function nordlys(b, h, t) {
  ctx.save();
  ctx.filter = 'blur(22px)';
  const farger = ['79,240,168', '59,214,198', '167,123,255'];
  for (let i = 0; i < 3; i++) {
    const topp = h * (0.08 + i * 0.07), dybde = h * (0.16 + i * 0.04);
    ctx.beginPath();
    for (let s = 0; s <= 24; s++) { const x = (b * s) / 24; ctx.lineTo(x, topp + Math.sin((x / b) * 5.2 + t * (0.18 + i * 0.05) + i * 1.7) * h * 0.035 + Math.sin((x / b) * 13 + t * 0.4) * h * 0.012); }
    for (let s = 24; s >= 0; s--) { const x = (b * s) / 24; ctx.lineTo(x, topp + dybde + Math.sin((x / b) * 4.1 + t * 0.22 + i) * h * 0.05); }
    ctx.closePath();
    const puls = 0.75 + 0.25 * Math.sin(t * 0.5 + i * 2);
    const g = ctx.createLinearGradient(0, topp - h * 0.04, 0, topp + dybde + h * 0.06);
    g.addColorStop(0, `rgba(${farger[i]},0)`); g.addColorStop(0.5, `rgba(${farger[i]},${0.55 * valg.nordlys * puls})`); g.addColorStop(1, `rgba(${farger[i]},0)`);
    ctx.fillStyle = g; ctx.fill();
  }
  ctx.restore();
}

function stjerner(b, h, t, rolig) {
  const synlig = valg.scene === 'natt' ? 1 : valg.scene === 'skumring' ? 0.5 : 0;
  const klar = synlig * (1 - valg.skydekke * 0.85) * (valg.nedfall ? 0.5 : 1);
  if (klar < 0.03) return;
  ctx.fillStyle = '#fff';
  for (const s of STJERNER) {
    ctx.globalAlpha = (0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * s.f + s.fase))) * klar * 0.85;
    ctx.beginPath(); ctx.arc(s.x * b, s.y * h, s.z / 2, 0, 6.283); ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (valg.skydekke < 0.3 && valg.scene === 'natt' && !rolig) {
    const n = Math.floor(t / 23), u = t - n * 23;
    if (u < 0.9) {
      const k = u / 0.9, x0 = (0.15 + hash(n) * 0.6) * b, y0 = (0.05 + hash(n + 7) * 0.25) * h, dx = b * 0.22, dy = h * 0.08;
      const hx = x0 + dx * k, hy = y0 + dy * k, tx = x0 + dx * Math.max(0, k - 0.25), ty = y0 + dy * Math.max(0, k - 0.25);
      const g = ctx.createLinearGradient(tx, ty, hx, hy);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, `rgba(255,255,255,${0.9 * (1 - k)})`);
      ctx.strokeStyle = g; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
    }
  }
}

function måne(b, h) {
  const synlig = 1 - valg.skydekke * 0.75;
  if (synlig < 0.1) return;
  const r = Math.min(b, h) * 0.055, cx = b * 0.8, cy = h * 0.14;
  const gl = ctx.createRadialGradient(cx, cy, r, cx, cy, r * 7);
  gl.addColorStop(0, `rgba(201,214,255,${0.22 * synlig})`); gl.addColorStop(1, 'rgba(201,214,255,0)');
  ctx.fillStyle = gl; ctx.fillRect(0, 0, b, h);
  ctx.fillStyle = `rgba(42,49,87,${0.55 * synlig})`; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.283); ctx.fill();
  const fase = månefase(), belyst = Math.max(0.08, (1 - Math.cos(2 * Math.PI * fase)) / 2);
  const forskyv = (1 - belyst) * 2 * r * (fase < 0.5 ? -1 : 1);
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.283); ctx.clip();
  if (belyst < 0.97) { ctx.beginPath(); ctx.rect(0, 0, b, h); ctx.arc(cx + forskyv, cy, r, 0, 6.283, true); ctx.clip(); }
  ctx.fillStyle = `rgba(230,234,245,${0.95 * synlig})`; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.283); ctx.fill();
  ctx.fillStyle = 'rgba(185,192,214,.45)'; ctx.beginPath(); ctx.ellipse(cx - r * 0.07, cy - r * 0.17, r * 0.27, r * 0.22, 0, 0, 6.283); ctx.fill();
  ctx.fillStyle = 'rgba(185,192,214,.35)'; ctx.beginPath(); ctx.ellipse(cx + r * 0.25, cy + r * 0.31, r * 0.2, r * 0.16, 0, 0, 6.283); ctx.fill();
  ctx.restore();
}

function sol(b, h, t) {
  const lav = valg.scene === 'skumring';
  const synlig = (1 - valg.skydekke * 0.8) * (valg.tåke ? 0.4 : 1);
  if (synlig < 0.1) return;
  const r = Math.min(b, h) * (lav ? 0.075 : 0.06), cx = b * 0.78, cy = lav ? h * 0.62 : h * 0.13;
  const rgb = lav ? '245,162,107' : '240,196,106';
  const gl = ctx.createRadialGradient(cx, cy, r * 0.6, cx, cy, r * 8 * (1 + 0.06 * Math.sin(t * 0.9)));
  gl.addColorStop(0, `rgba(${rgb},${0.42 * synlig})`); gl.addColorStop(0.3, `rgba(${rgb},${0.1 * synlig})`); gl.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = gl; ctx.fillRect(0, 0, b, h);
  ctx.strokeStyle = `rgba(${rgb},${0.55 * synlig})`; ctx.lineWidth = Math.max(2, r * 0.16); ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6 + t * 0.12, l = (i % 2 ? 0.6 : 1) * r * (0.85 + 0.15 * Math.sin(t * 1.3 + i)), r1 = r * 1.45;
    ctx.moveTo(cx + r1 * Math.cos(a), cy + r1 * Math.sin(a)); ctx.lineTo(cx + (r1 + l) * Math.cos(a), cy + (r1 + l) * Math.sin(a));
  }
  ctx.stroke();
  ctx.fillStyle = `rgba(${rgb},${0.95 * synlig})`; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.283); ctx.fill();
}

function varmeflimmer(b, h, t) {
  ctx.lineWidth = 6;
  for (let i = 0; i < 5; i++) {
    ctx.strokeStyle = `rgba(255,231,176,${0.05 + 0.03 * Math.sin(t * 1.7 + i)})`;
    ctx.beginPath();
    for (let s = 0; s <= 30; s++) { const x = (b * s) / 30; ctx.lineTo(x, h * (0.8 + i * 0.025) + Math.sin((x / b) * 18 + t * 2.2 + i) * 2.5 + Math.sin((x / b) * 7 - t * 1.4) * 1.5); }
    ctx.stroke();
  }
}

/** En sky i Skjold-stil: tre liggende kapsler oppå hverandre. */
function skyForm(x, y, b) {
  const hk = b * 0.26;
  ctx.roundRect(x + b * 0.24, y, b * 0.46, hk, hk / 2);
  ctx.roundRect(x + b * 0.08, y + hk * 0.62, b * 0.78, hk, hk / 2);
  ctx.roundRect(x, y + hk * 1.24, b, hk, hk / 2);
}

function skyer(b, h, t, lyn) {
  const dekke = valg.skydekke;
  if (dekke <= 0.05) return;
  const antall = [Math.round(5 * Math.min(1, dekke * 1.6)), Math.round(4 * dekke), Math.round((3 * Math.max(0, dekke - 0.3)) / 0.7)];
  const natt = mørk(valg.scene), mørke = valg.scene === 'uvær' || (valg.styrke >= 1 && valg.nedfall);
  const rgb = natt ? '58,67,112' : mørke ? '74,81,104' : '221,228,242';
  const fart = 0.6 + Math.abs(valg.vindX) * 1.6, ret = valg.vindX < -0.05 ? -1 : 1;
  const teller = [0, 0, 0];
  ctx.save();
  ctx.filter = 'blur(6px)';
  for (const s of SKYER) {
    if (teller[s.lag] >= antall[s.lag]) continue;
    teller[s.lag]++;
    const bredde = s.b * b * (b > h ? 0.7 : 1), spenn = 1 + s.b;
    const x = (frac(s.x + (ret * t * s.fart * fart) / spenn) * spenn - s.b) * b, y = s.y * h, dybde = s.lag / 2;
    const a = Math.min(0.92, ((natt ? 0.35 : mørke ? 0.55 : 0.28) + dybde * 0.25) * (0.6 + dekke * 0.5));
    ctx.beginPath(); skyForm(x, y, bredde);
    ctx.fillStyle = `rgba(${rgb},${a})`; ctx.fill();
    if (lyn > 0) { ctx.fillStyle = `rgba(237,231,255,${lyn * (0.35 + dybde * 0.3)})`; ctx.fill(); }
  }
  ctx.restore();
  if (dekke > 0.7) {
    const g = ctx.createLinearGradient(0, 0, 0, h * 0.5);
    g.addColorStop(0, `rgba(${rgb},${0.45 * ((dekke - 0.7) / 0.3)})`); g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, b, h * 0.5);
  }
}

/** 0–1: hvor sterkt lynet lyser nå. Et glimt hvert 5.–11. sekund, gjerne dobbelt. */
function lynStyrke(t, rolig) {
  if (!valg.torden || rolig) return 0;
  const n = Math.floor(t / 8), u = t - n * 8 - hash(n) * 3;
  if (u < 0 || u >= 0.5) return 0;
  if (u < 0.08) return 1;
  if (u < 0.16) return 0.25;
  if (u < 0.24 && hash(n + 3) > 0.4) return 0.8;
  return Math.max(0, 0.3 * (1 - (u - 0.24) / 0.26));
}

function lynGlimt(b, h, t, lyn) {
  if (lyn <= 0) return;
  ctx.fillStyle = `rgba(221,227,255,${0.16 * lyn})`; ctx.fillRect(0, 0, b, h);
  if (lyn <= 0.5) return;
  const r = frø(Math.floor(t / 8) + 1000);
  let x = b * (0.2 + r() * 0.6), y = h * 0.18;
  const slutt = h * (0.55 + r() * 0.2), grener = [];
  ctx.beginPath(); ctx.moveTo(x, y);
  while (y < slutt) { x += (r() - 0.5) * b * 0.07; y += h * (0.03 + r() * 0.04); ctx.lineTo(x, y); if (r() > 0.8) grener.push([x, y]); }
  for (const [gx0, gy0] of grener.slice(0, 2)) { let gx = gx0, gy = gy0; ctx.moveTo(gx, gy); for (let i = 0; i < 3; i++) { gx += (r() - 0.3) * b * 0.05; gy += h * 0.03; ctx.lineTo(gx, gy); } }
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = `rgba(185,198,255,${0.35 * lyn})`; ctx.lineWidth = 9; ctx.stroke();
  ctx.strokeStyle = `rgba(255,255,255,${0.95 * lyn})`; ctx.lineWidth = 2; ctx.stroke();
}

function tåke(b, h, t) {
  ctx.fillStyle = `rgba(184,194,214,${mørk(valg.scene) ? 0.08 : 0.14})`; ctx.fillRect(0, 0, b, h);
  ctx.save();
  ctx.filter = 'blur(26px)';
  for (let i = 0; i < 6; i++) {
    const y = h * (0.42 + i * 0.085), bredde = b * (0.9 + 0.3 * Math.sin(i * 1.3));
    const x = (frac(i * 0.37 + t * (0.006 + i * 0.002) * (valg.vindX < 0 ? -1 : 1)) * 1.8 - 0.9) * b;
    ctx.fillStyle = `rgba(213,220,234,${0.16 + i * 0.035})`;
    for (const dx of [0, bredde > b ? -b * 1.8 : b * 1.8]) { ctx.beginPath(); ctx.roundRect(x + dx, y, bredde, h * 0.07, h * 0.035); ctx.fill(); }
  }
  ctx.restore();
}

function nedbør(b, h, t, rolig) {
  if (!valg.nedfall) return;
  const byge = valg.byger && !rolig ? 0.12 + 0.88 * (0.5 + 0.5 * Math.sin((t * 2 * Math.PI) / 40)) ** 2 : 1;
  const n = Math.round(FALL.length * valg.styrke * byge * (b * h > 600000 ? 1 : 0.75));
  const vx = valg.vindX, bakke = h * 0.965;
  const regn = new Path2D(), nær = new Path2D(), sprut = new Path2D();
  ctx.fillStyle = '#fff';
  for (let i = 0; i < n; i++) {
    const p = FALL[i];
    const snø = valg.nedfall === 'snø' || (valg.nedfall === 'sludd' && i % 2 === 0);
    if (snø) {
      const fart = (0.035 + p.z * 0.07) * p.f * (valg.nedfall === 'sludd' ? 1.8 : 1);
      const y01 = frac(p.y + t * fart), y = y01 * h * 1.06 - h * 0.03;
      const x = frac(p.x + vx * y01 * 0.35 + Math.sin(t * (0.5 + p.z) + p.fase) * 0.012 * (1 + p.z) + vx * t * 0.01 * (0.5 + p.z)) * b;
      const r = (valg.nedfall === 'sludd' ? 1.2 : 1.4) + p.z * (valg.nedfall === 'sludd' ? 2 : 3.6);
      ctx.globalAlpha = 0.3 + p.z * 0.6;
      ctx.beginPath(); ctx.arc(x, y, r / 2, 0, 6.283); ctx.fill();
    } else {
      const fart = (0.55 + p.z * 0.5) * p.f * (valg.nedfall === 'sludd' ? 0.75 : 1);
      const y01 = frac(p.y + t * fart), lengde = (10 + p.z * 14) * (0.7 + valg.styrke * 0.5);
      const x0 = frac(p.x + vx * y01 * 0.25 + vx * t * 0.02) * b;
      if (y01 < 0.93) {
        const y = (y01 / 0.93) * bakke, mål = p.z > 0.6 ? nær : regn;
        mål.moveTo(x0, y); mål.lineTo(x0 - vx * lengde * 0.55, y - lengde);
      } else if (i % 2 === 0) {
        const k = (y01 - 0.93) / 0.07, r = 2 + k * (4 + p.z * 5);
        sprut.moveTo(x0 + r, bakke); sprut.ellipse(x0, bakke, r, r * 0.3, 0, 0, 6.283);
      }
    }
  }
  ctx.globalAlpha = 1; ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(159,214,240,.22)'; ctx.lineWidth = 1; ctx.stroke(regn);
  ctx.strokeStyle = 'rgba(159,214,240,.42)'; ctx.lineWidth = 1.6; ctx.stroke(nær);
  ctx.strokeStyle = 'rgba(159,214,240,.35)'; ctx.lineWidth = 1; ctx.stroke(sprut);
}

function skog(b, h, s) {
  const bunn = h + 2;
  SKOG.forEach((trær, lag) => {
    const p = new Path2D(), snø = new Path2D();
    for (const tr of trær) {
      const topp = bunn - tr.h * h * (lag === 0 ? 1.3 : 1) * Math.min(1, 900 / h), v = (tr.x - tr.b / 2) * b, hø = (tr.x + tr.b / 2) * b, m = tr.x * b;
      p.moveTo(v, bunn); p.lineTo(m, topp); p.lineTo(hø, bunn); p.closePath();
      if (valg.nedfall === 'snø') { const k = 0.22; snø.moveTo(m, topp); snø.lineTo(m + (hø - m) * k, topp + (bunn - topp) * k); snø.lineTo(m - (m - v) * k, topp + (bunn - topp) * k); snø.closePath(); }
    }
    ctx.globalAlpha = lag === 0 ? 0.75 : 0.95; ctx.fillStyle = s.skog[lag]; ctx.fill(p);
    if (valg.nedfall === 'snø') { ctx.globalAlpha = lag === 0 ? 0.1 : 0.16; ctx.fillStyle = '#fff'; ctx.fill(snø); }
    ctx.globalAlpha = 1;
  });
  if (valg.nedfall === 'snø') { ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(0, bunn - h * 0.015, b, h * 0.02); }
}

/** Én ramme. t er sekunder. */
function tegn(t) {
  const b = lerret.clientWidth, h = lerret.clientHeight, s = SCENER[valg.scene] || SCENER.natt;
  if (!b || !h) return;
  const rolig = stille.matches;
  const lyn = lynStyrke(t, rolig);
  bakgrunn(b, h, s);
  if (valg.nordlys > 0.02) nordlys(b, h, t);
  stjerner(b, h, t, rolig);
  if (mørk(valg.scene)) måne(b, h);
  if (valg.scene === 'dag' || valg.scene === 'skumring' || (valg.scene === 'skyetDag' && valg.skydekke < 0.9)) sol(b, h, t);
  skyer(b, h, t, lyn);
  if (valg.torden) lynGlimt(b, h, t, lyn);
  if (valg.tåke) tåke(b, h, t);
  nedbør(b, h, t, rolig);
  if (valg.scene === 'dag' && valg.skydekke < 0.3 && !valg.nedfall) varmeflimmer(b, h, t);
  skog(b, h, s);
}

const stillTid = 9;
function løkke(ms) {
  ramme = requestAnimationFrame(løkke);
  if (ms - sist < 33) return;
  sist = ms;
  tegn(ms / 1000);
}
function start() { if (!ramme && !stille.matches && !document.hidden && lerret) ramme = requestAnimationFrame(løkke); }
function stopp() { if (ramme) cancelAnimationFrame(ramme); ramme = 0; }

function tilpass() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  lerret.width = Math.round(lerret.clientWidth * dpr); lerret.height = Math.round(lerret.clientHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  tegn(stille.matches ? stillTid : performance.now() / 1000);
}

/** Lager lerretet én gang. */
export function startHimmel() {
  if (lerret) { if (!lerret.isConnected) document.body.prepend(lerret); return; }
  lerret = document.createElement('canvas');
  lerret.className = 'himmel';
  lerret.setAttribute('aria-hidden', 'true');
  document.body.prepend(lerret);
  ctx = lerret.getContext('2d');
  tilpass();
  addEventListener('resize', tilpass, { passive: true });
  // Tegner ikke når fanen er skjult, og står stille med «Reduser bevegelse».
  document.addEventListener('visibilitychange', () => (document.hidden ? stopp() : start()));
  stille.addEventListener?.('change', () => { stopp(); start(); tegn(stillTid); });
  start();
}

function bruk(ny) {
  valg = ny;
  document.documentElement.dataset.himmel = ny.scene;
  if (lerret && (stille.matches || !ramme)) tegn(stille.matches ? stillTid : performance.now() / 1000);
}

/** Bytter himmel når været eller stedet endres. ekstra.kp: Kp nå (nordlys). */
export function settHimmel(v, ekstra = {}) {
  if (!lerret) startHimmel();
  ekte = himmelValg(v, ekstra);
  if (!forhånd) bruk(ekte);
}

/** «Forhåndsvis vær»: viser en værtype i stedet for været nå. null: tilbake til været nå. */
export function forhåndsvisHimmel(f) {
  if (!lerret) startHimmel();
  forhånd = f || null;
  if (!f) return bruk(ekte);
  const kode = harTid(f.grunn) ? `${f.grunn}_${f.tid || 'day'}` : f.grunn;
  bruk(himmelValgFraKode(kode, { vind: f.vind ?? 4, retning: f.retning ?? 225, kp: f.kp ?? 0, skumring: f.tid === 'polartwilight', natt: f.tid === 'night' }));
}
export const forhåndsvisning = () => forhånd;
