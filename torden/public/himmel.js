// Tordens himmel bak appen: tegnet i kode, ingen bilder. Samme himmel som Apple-appen (TVSky.swift).
//
// Himmelen har en tilstand (klart, lettskyet, delvis skyet, skyet, overskyet, tåke, yr, regn, kraftig regn, sludd,
// snø og torden) og en tid (dag, natt eller skumring). Hver tilstand har sin egen gradient og sitt eget skydekke.
//
// Skyene er myke teksturer laget av støy (fbm) én gang per værtype. De lyses ovenfra, så toppene er lyse og bunnene
// mørkere. Tre til fem lag driver med vinden i ulik fart (parallakse): de fjerne sakte, de nære raskere og lavere.
// Over dem: regn med vinkel fra vinden, snø med dybde, sludd, tåkebanker, lyn, sol, måne (riktig fase), stjerner,
// stjerneskudd og nordlys fra Kp.
//
// Batteri: teksturene lages bare når været endres. Partiklene regnes ut fra tiden (ingen tilstand per partikkel),
// høyst ca. 220. 30 bilder i sekundet, og tegningen stopper når fanen er skjult. Med «Reduser bevegelse»
// (prefers-reduced-motion) blir det et stillbilde.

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

/**
 * Tilstandene. dekke: hvor mye av himmelen skyene dekker (0–1). mørke: hvor tunge og mørke skyene er (0–1).
 * nedfall og styrke: hva som faller og hvor mye. Samme tall som i TVSky.swift.
 */
export const TILSTANDER = {
  klart: { navn: 'Klart', dekke: 0, mørke: 0 },
  lettskyet: { navn: 'Lettskyet', dekke: 0.22, mørke: 0 },
  delvis: { navn: 'Delvis skyet', dekke: 0.45, mørke: 0.05 },
  skyet: { navn: 'Skyet', dekke: 0.72, mørke: 0.15 },
  overskyet: { navn: 'Overskyet', dekke: 0.97, mørke: 0.25 },
  tåke: { navn: 'Tåke og dis', dekke: 0.8, mørke: 0.1, tåke: true },
  yr: { navn: 'Yr', dekke: 0.95, mørke: 0.35, nedfall: 'regn', styrke: 0.3 },
  regn: { navn: 'Regn', dekke: 0.97, mørke: 0.5, nedfall: 'regn', styrke: 0.65 },
  kraftigRegn: { navn: 'Kraftig regn', dekke: 1, mørke: 0.7, nedfall: 'regn', styrke: 1 },
  sludd: { navn: 'Sludd', dekke: 0.97, mørke: 0.42, nedfall: 'sludd', styrke: 0.7 },
  snø: { navn: 'Snø', dekke: 0.93, mørke: 0.2, nedfall: 'snø', styrke: 0.7 },
  torden: { navn: 'Torden', dekke: 1, mørke: 0.85, nedfall: 'regn', styrke: 0.85, torden: true },
};

/** Symbolkoden delt opp. */
function del(kode) {
  const m = /^([a-z]+?)(andthunder)?(?:_(day|night|polartwilight))?$/.exec(String(kode || ''));
  return m ? { grunn: m[1], tid: m[3] || 'day', torden: !!m[2] } : { grunn: '', tid: 'day', torden: false };
}

/** Tilstanden for en MET-symbolkode (uten dag/natt). */
export function tilstandFraGrunn(grunn, torden = false) {
  const g = grunn || '';
  if (torden) return 'torden';
  if (g === 'fog') return 'tåke';
  if (/snow/.test(g)) return 'snø';
  if (/sleet/.test(g)) return 'sludd';
  if (/rain/.test(g)) {
    if (/^heavy/.test(g)) return 'kraftigRegn';
    if (/^light/.test(g)) return 'yr';
    return 'regn';
  }
  return { clearsky: 'klart', fair: 'lettskyet', partlycloudy: 'delvis', cloudy: 'overskyet' }[g] ?? 'delvis';
}

/** Alt himmelen trenger å vite, fra symbolkoden, vinden, Kp og sola. */
export function himmelValgFraKode(kode, { vind = 3, retning = null, kp = null, skumring = false, natt = null, solF = 0.4 } = {}) {
  const d = del(kode);
  const g = d.grunn;
  const tilstand = tilstandFraGrunn(g, d.torden);
  const t = TILSTANDER[tilstand];
  const byger = /showers$/.test(g);
  const v = {
    kode, tilstand, vind: vind ?? 3, retning, torden: !!t.torden, byger, tåke: !!t.tåke, nordlys: 0, solF,
    nedfall: t.nedfall || null, dekke: t.dekke, mørke: t.mørke,
    styrke: t.nedfall ? (/^light/.test(g) ? 0.45 : /^heavy/.test(g) ? 1 : t.styrke) : 0,
  };
  // Byger: skyene sprekker opp, så himmelen synes mellom dem.
  if (byger) { v.dekke = Math.min(v.dekke, 0.74); v.mørke *= 0.8; }
  if (/^heavy/.test(g) && v.nedfall === 'snø') v.mørke = 0.4;
  const erNatt = natt ?? d.tid === 'night';
  v.tid = skumring || d.tid === 'polartwilight' ? 'skumring' : erNatt ? 'natt' : 'dag';
  if (kp >= 3 && v.tid !== 'dag') v.nordlys = Math.min(1, (kp - 2.5) / 4) * (1 - v.dekke * 0.8);
  // Vinden langs skjermen: positiv mot høyre (øst). MET oppgir retningen vinden kommer fra.
  v.vindX = retning === null || retning === undefined ? 0.15 : Math.max(-1.5, Math.min(1.5, Math.sin(((retning + 180) * Math.PI) / 180) * v.vind / 9));
  // For CSS og tester: samme navn som før (natt, dag, skyetDag, skumring, uvær).
  v.scene = v.tid === 'skumring' ? 'skumring' : v.tid === 'natt' ? 'natt' : v.mørke >= 0.6 ? 'uvær' : v.dekke >= 0.8 ? 'skyetDag' : 'dag';
  return v;
}

/** Fra været nå (svaret fra /api/vaer). */
export function himmelValg(vær, { kp = null } = {}) {
  const nå = Date.now();
  const n = vær?.nå || {};
  const sol = vær?.sol || {};
  let skumring = false, natt = null, solF = 0.4;
  if (sol.tilstand === 'mørketid') natt = true;
  else if (sol.tilstand === 'midnattssol') natt = false;
  else if (sol.opp && sol.ned) {
    if (Math.abs(nå - sol.opp) < 45 * 60e3 || Math.abs(nå - sol.ned) < 45 * 60e3) skumring = true;
    else natt = !(nå > sol.opp && nå < sol.ned);
    if (sol.ned > sol.opp) solF = Math.max(0, Math.min(1, (nå - sol.opp) / (sol.ned - sol.opp)));
  }
  return himmelValgFraKode(n.symbol, { vind: n.vind, retning: n.retning, kp, skumring, natt, solF });
}

// ── faste «tilfeldige» tall ──────────────────────────────────────────────────
function frø(n) { let s = n % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const hash = (n) => { const r = frø(Math.abs(n * 2654435761 + 97) % 2147483647); r(); return r(); };
const frac = (x) => x - Math.floor(x);
const klem = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const glatt = (a, b, x) => { const k = klem((x - a) / (b - a)); return k * k * (3 - 2 * k); };

const STJERNER = (() => { const r = frø(7); return Array.from({ length: 130 }, () => ({ x: r(), y: r() * 0.75, z: 0.4 + r() * 1.3, f: 0.5 + r() * 1.5, fase: r() * 6.28 })); })();
const FALL = (() => { const r = frø(21); return Array.from({ length: 220 }, () => ({ x: r(), y: r(), z: r(), f: 0.8 + r() * 0.4, fase: r() * 6.28 })); })();

/** Månefasen fra en kjent nymåne (6. januar 2000). 0 = ny, 0,5 = full. */
function månefase(d = Date.now()) { const a = ((d - 947182440000) / 864e5) % 29.530588853; return (a < 0 ? a + 29.530588853 : a) / 29.530588853; }

// ── farger ───────────────────────────────────────────────────────────────────
const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
const bland = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const rgb = (c, a = 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;

/** Gradientene: topp, midt og horisont, for klar, grå og tung himmel. Samme tall som i TVSky.swift. */
const HIMMEL = {
  dag: { klar: ['#1a56b8', '#3b82d4', '#9dc8f0'], grå: ['#55667a', '#788796', '#a9b4c0'], tung: ['#232a35', '#363f4c', '#56606c'] },
  natt: { klar: ['#030816', '#0b1834', '#1f3360'], grå: ['#0e121a', '#19202b', '#2b333f'], tung: ['#06080c', '#0f1319', '#1c2128'] },
  skumring: { klar: ['#141d4a', '#5b4a8c', '#f2a274'], grå: ['#272a3b', '#4a495b', '#8e7f80'], tung: ['#131419', '#25252e', '#423c40'] },
};
/** Skyene: lys topp og skyggesiden, for lette og tunge skyer. */
const SKY = {
  dag: { lys: ['#ffffff', '#dfe4ea', '#8a929c'], skygge: ['#aab7c8', '#8b96a4', '#363d47'] },
  natt: { lys: ['#56627c', '#3a4252', '#262b34'], skygge: ['#1a2132', '#161b24', '#0b0e13'] },
  skumring: { lys: ['#ffd0ae', '#b7a2a0', '#6e6468'], skygge: ['#5e5175', '#4b4757', '#26252c'] },
};

function himmelFarger(v) {
  const s = HIMMEL[v.tid], grå = glatt(0.45, 0.95, v.dekke), tung = v.mørke;
  return [0, 1, 2].map((i) => bland(bland(hex(s.klar[i]), hex(s.grå[i]), grå), hex(s.tung[i]), tung));
}
function skyFarger(v) {
  const s = SKY[v.tid], grå = glatt(0.5, 1, v.dekke) * 0.6, tung = v.mørke;
  const f = (liste) => bland(bland(hex(liste[0]), hex(liste[1]), grå), hex(liste[2]), tung);
  return { lys: f(s.lys), skygge: f(s.skygge) };
}

// ── støy (verdistøy med fbm), periodisk i x så lagene kan gå rundt ──────────
const PERM = (() => { const r = frø(1234), p = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } return Uint8Array.from([...p, ...p]); })();
function verdi(x, y, periode, s) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const x0 = ((xi % periode) + periode) % periode, x1 = (x0 + 1) % periode, y0 = (yi + s) & 255, y1 = (y0 + 1) & 255;
  const a = PERM[PERM[x0] + y0], b = PERM[PERM[x1] + y0], c = PERM[PERM[x0] + y1], d = PERM[PERM[x1] + y1];
  const u = fx * fx * (3 - 2 * fx), w = fy * fy * (3 - 2 * fy);
  return ((a + (b - a) * u) * (1 - w) + (c + (d - c) * u) * w) / 255;
}
/** fbm: u i 0–1 (går rundt), v i tekstur-enheter. periode: antall celler på tvers i første oktav. */
function fbm(u, v, periode, oktaver, s) {
  let sum = 0, amp = 0.5, norm = 0, p = periode;
  for (let o = 0; o < oktaver; o++) {
    sum += amp * verdi(u * p, v * p, p, s + o * 31);
    norm += amp; amp *= 0.5; p *= 2;
  }
  return sum / norm;
}

/**
 * Lager en skytekstur (lerret). form: 'lag' (et dekke) eller 'slør' (tynne, strakte skyer og tåke). dekning 0–1.
 * Lyset kommer ovenfra: tettheten over et punkt gjør det mørkere.
 * Teksturen går rundt i x, og tones ut øverst og nederst, så lagene ikke får kanter.
 */
const TEKSTURER = new Map();
function skyTekstur(p) {
  const nøkkel = JSON.stringify(p);
  const fra = TEKSTURER.get(nøkkel);
  if (fra) return fra;
  if (TEKSTURER.size > 40) TEKSTURER.clear();
  const { b, h, periode, form, dekning, frø: s, lys, skygge, strekk = 1, tyngde = 0 } = p;
  const tett = new Float32Array(b * h), rå = new Float32Array(b * h), kant = new Float32Array(h);
  const aspekt = (h / b) * strekk;
  for (let y = 0; y < h; y++) {
    const v = y / h;
    // Myke kanter øverst og nederst (ganges med tettheten, så kanten blir en gradient, ikke en strek).
    kant[y] = glatt(0, form === 'lag' ? 0.08 : 0.22, v) * (1 - glatt(form === 'lag' ? 0.5 : 0.7, 1, v));
    const vu = v * aspekt;
    for (let x = 0; x < b; x++) {
      const u = x / b;
      // Høydeprofilen: sløret er tettest midt i laget.
      const profil = form === 'lag' ? 0 : -Math.abs(v - 0.5) * 0.4;
      // Litt «domain warp» gjør kantene mer levende enn ren fbm.
      const vr = fbm(u, vu + 3.1, Math.max(2, periode >> 1), 2, s + 7) - 0.5;
      const n = fbm(u + vr * (0.5 / periode), vu + vr * 0.4 / periode, periode, 5, s);
      const d = n + profil + dekning - 0.5;
      rå[y * b + x] = n;
      tett[y * b + x] = form === 'slør' ? glatt(0.12, 0.6, d) : glatt(0.16, 0.42, d);
    }
  }
  const lerret = document.createElement('canvas');
  lerret.width = b; lerret.height = h;
  const c = lerret.getContext('2d');
  const bilde = c.createImageData(b, h);
  const px = bilde.data;
  const steg = [0.02, 0.05, 0.1, 0.17].map((k) => Math.max(1, Math.round(b * k / periode)));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < b; x++) {
      const i = y * b + x, d = tett[i] * kant[y];
      if (d <= 0.002) continue;
      // Over toppen av laget regnes skya som om den fortsetter, så toppen ikke får en lys strek.
      let over = 0;
      for (let k = 0; k < 4; k++) { const yy = Math.max(0, y - steg[k]); over += tett[yy * b + x] * (k < 2 ? 0.36 : 0.24); }
      // Lyset: mykt ovenfra, mørkere dypt inne i skya.
      const l = klem(1 - over * 0.9 - tett[i] * 0.1);
      // Et dekke sett nedenfra: tynne partier er lyse, tykke mørke. Relieff gir lyse kanter mot lyset.
      const opp = tett[Math.max(0, y - 3) * b + x], ned = tett[Math.min(h - 1, y + 3) * b + x];
      const lk = form === 'slør' ? 0.6 + l * 0.4
        : klem(1.25 - glatt(0.3, 0.75, rå[i]) * 1.15 + (ned - opp) * 0.5) * (1 - tyngde * 0.45);
      const f = bland(skygge, lys, lk);
      const o = i * 4;
      px[o] = f[0]; px[o + 1] = f[1]; px[o + 2] = f[2];
      px[o + 3] = Math.round(255 * Math.pow(d, 0.8));
    }
  }
  c.putImageData(bilde, 0, 0);
  TEKSTURER.set(nøkkel, lerret);
  return lerret;
}

/**
 * Lagene for en himmel, fra det fjerneste. y0: toppen (del av høyden). bredde: hvor langt laget er før det går rundt,
 * i «enheter» (0,75 × √(bredde × høyde) av skjermen, så skyene får samme størrelse stående og liggende). hf: høyden som
 * del av bredden. fart: enheter i sekundet. Samme tall som i TVSky.swift.
 */
export function skyLagFor(v) {
  const D = v.dekke, M = v.mørke, tett = D > 0.8;
  const lag = [];
  // Høyt slør (fjernest).
  if (D > 0.05 && D < 0.99) lag.push({ form: 'slør', y0: -0.03, hf: 0.22, bredde: 2.4, fart: 0.004, alfa: 0.3 + D * 0.3, dekning: 0.3 + D * 0.3, periode: 4, strekk: 3, frø: 11 });
  // Dekket bak alt når himmelen er tett, og et lavere, mer oppbrutt dekke foran det.
  if (D > 0.6) lag.push({ form: 'lag', y0: -0.12, hf: 0.66, bredde: 2.2, fart: 0.005, alfa: glatt(0.6, 0.95, D), dekning: 0.5 + D * 0.42, periode: 4, strekk: 1.4, frø: 23 });
  if (tett) lag.push({ form: 'lag', y0: 0.02, hf: 0.45, bredde: 2.6, fart: 0.01, alfa: 0.85, dekning: 0.62, periode: 6, strekk: 1.3, frø: 31 });
  // Bygeskyer bak (mindre og høyere), i midten og foran (større og lavere). Ikke når himmelen er tett.
  if (!v.tåke && !tett) {
    if (D > 0.1) lag.push({ form: 'byge', y0: 0.02, y1: 0.2, bredde: 2.4, fart: 0.008, alfa: 0.9, antall: Math.round(2 + D * 9), str: 0.42, frø: 37 });
    if (D > 0.15) lag.push({ form: 'byge', y0: 0.08, y1: 0.32, bredde: 2.6, fart: 0.012, alfa: 0.96, antall: Math.round(1 + D * 6), str: 0.62, frø: 53 });
    if (D > 0.35) lag.push({ form: 'byge', y0: 0.18, y1: 0.42, bredde: 3, fart: 0.018, alfa: 1, antall: Math.round(D * 4), str: 0.9, frø: 61 });
  }
  // Lave, mørke skyfiller under regnskyene.
  if (M > 0.3 && v.nedfall) lag.push({ form: 'slør', y0: 0.26, hf: 0.22, bredde: 2.6, fart: 0.026, alfa: 0.45 + M * 0.4, dekning: 0.3 + M * 0.25, periode: 6, strekk: 1.8, frø: 71, mørkere: 0.3 });
  return lag;
}

function skyLag(v) {
  const { lys, skygge } = skyFarger(v);
  const L = lys.map(Math.round), S = skygge.map(Math.round);
  const M = v.mørke;
  return skyLagFor(v).map((l) => {
    const mørk = (c) => (l.mørkere ? c.map((x) => Math.round(x * (1 - l.mørkere))) : c);
    if (l.form === 'byge') {
      // Skyene i laget: fast plass langs laget, litt ulik høyde og størrelse.
      const r = frø(l.frø), skyer = [];
      for (let i = 0; i < l.antall; i++) {
        const variant = Math.floor(r() * 6);
        skyer.push({ x: (i + r() * 0.7) / l.antall, y: l.y0 + (l.y1 - l.y0) * r(), str: l.str * (0.7 + r() * 0.6), bilde: bygeSky(variant + 1, L, S) });
      }
      return { ...l, skyer };
    }
    const b = Math.round(l.bredde * 220);
    return { ...l, tekstur: skyTekstur({ b, h: Math.round(b * l.hf), periode: l.periode, form: l.form, dekning: Math.round(l.dekning * 100) / 100, frø: l.frø, lys: mørk(L), skygge: mørk(S), strekk: l.strekk || 1, tyngde: Math.round(M * 100) / 100 }) };
  });
}

/** Myk boksuskarphet (to ganger vannrett og loddrett), så kantene blir myke. */
function uskarp(a, B, H, r) {
  const tmp = new Float32Array(a.length), n = 2 * r + 1;
  for (let gang = 0; gang < 2; gang++) {
    for (let y = 0; y < H; y++) for (let x = 0; x < B; x++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += a[y * B + Math.min(B - 1, Math.max(0, x + k))];
      tmp[y * B + x] = sum / n;
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < B; x++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += tmp[Math.min(H - 1, Math.max(0, y + k)) * B + x];
      a[y * B + x] = sum / n;
    }
  }
}

/**
 * Én bygesky som bilde. Formen er en sum av mange myke dotter (gaussiske) med flat bunn og rund topp. Støy (fbm)
 * river opp kantene. Lyset regnes ut som for teksturene: tettheten over et punkt gjør det mørkere, så toppene er lyse
 * og buken mørk, og de tynne kantene slipper lys gjennom.
 */
function bygeSky(frøTall, lys, skygge) {
  const nøkkel = `byge-${frøTall}-${lys}-${skygge}`;
  const fra = TEKSTURER.get(nøkkel);
  if (fra) return fra;
  const B = 256, H = 160, bunnY = H * 0.8, r = frø(frøTall * 977 + 13);
  const tett = new Float32Array(B * H);
  const høyde = 0.45 + r() * 0.35, skjev = (r() - 0.5) * 0.3;
  for (let i = 0; i < 110; i++) {
    const x01 = 0.12 + 0.76 * r();
    const e = Math.pow(Math.max(0, Math.sin(Math.PI * klem(x01 + skjev * (x01 - 0.5)))), 0.9);
    const topp = bunnY - e * H * høyde * (0.75 + 0.25 * r());
    const cy = bunnY - (bunnY - topp) * Math.pow(r(), 0.7), cx = x01 * B;
    const rad = H * (0.04 + 0.08 * r()) * (0.6 + 0.4 * e), rr = rad * rad;
    const x0 = Math.max(0, Math.floor(cx - rad * 2.2)), x1 = Math.min(B - 1, Math.ceil(cx + rad * 2.2));
    const y0 = Math.max(0, Math.floor(cy - rad * 2.2)), y1 = Math.min(H - 1, Math.ceil(cy + rad * 2.2));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = x - cx, dy = y - cy;
      tett[y * B + x] += Math.exp(-(dx * dx + dy * dy) / rr) * 0.5;
    }
  }
  // Støy på kantene og flat bunn.
  for (let y = 0; y < H; y++) {
    const kutt = 1 - glatt(bunnY - H * 0.05, bunnY + H * 0.06, y);
    for (let x = 0; x < B; x++) {
      const i = y * B + x;
      const n = fbm(x / B, (y / B) + frøTall * 0.37, 10, 4, frøTall);
      tett[i] = glatt(0.2, 1.2, tett[i] + (n - 0.5) * 1.1) * kutt;
    }
  }
  uskarp(tett, B, H, 3);
  const lerret = document.createElement('canvas');
  lerret.width = B; lerret.height = H;
  const c = lerret.getContext('2d');
  const bilde = c.createImageData(B, H);
  const px = bilde.data;
  const steg = [4, 9, 16, 26];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < B; x++) {
      const i = y * B + x, d = tett[i];
      if (d <= 0.002) continue;
      let over = 0;
      for (let k = 0; k < 4; k++) { const yy = y - steg[k]; if (yy >= 0) over += tett[yy * B + x] * 0.25; }
      // Relieff: flatene som vender opp mot lyset er lysere, de som vender ned er mørkere.
      const opp = tett[Math.max(0, y - 4) * B + x], ned = tett[Math.min(H - 1, y + 4) * B + x];
      const relieff = (ned - opp) * 1.4 * d;
      // Mørkere mot bunnen.
      const dyp = glatt(bunnY - H * høyde, bunnY, y);
      const l = klem(0.97 - over * 0.4 - dyp * 0.55 + relieff);
      const f = bland(skygge, lys, l);
      const o = i * 4;
      px[o] = f[0]; px[o + 1] = f[1]; px[o + 2] = f[2];
      px[o + 3] = Math.round(255 * Math.pow(d, 1.5));
    }
  }
  c.putImageData(bilde, 0, 0);
  TEKSTURER.set(nøkkel, lerret);
  return lerret;
}

/** Tåkebankene: brede, myke slør nederst. */
function tåkeLag(v) {
  const f = v.tid === 'natt' ? [70, 78, 92] : v.tid === 'skumring' ? [190, 170, 170] : [214, 220, 228];
  return [0, 1, 2].map((i) => ({
    y0: 0.34 + i * 0.17, hf: 0.2, bredde: 2.6, fart: 0.006 + i * 0.006, alfa: 0.6 + i * 0.15,
    tekstur: skyTekstur({ b: 572, h: 114, periode: 4, form: 'slør', dekning: 0.62, frø: 90 + i, lys: f, skygge: f.map((x) => Math.round(x * 0.86)), strekk: 2.5 }),
  }));
}

// ── tegningen ────────────────────────────────────────────────────────────────
let lerret, ctx, valg = himmelValgFraKode('clearsky_night'), ekte = valg, forhånd = null, ramme = 0, sist = 0;
let lagNå = null, tåkeNå = null, bakgrunnNå = null;
const stille = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

/** Bakgrunnen (gradienten og glød ved horisonten) tegnes én gang per himmel og størrelse. */
function bakgrunn(b, h) {
  const nøkkel = `${valg.tilstand}-${valg.tid}-${b}x${h}-${valg.solF.toFixed(2)}`;
  if (bakgrunnNå?.nøkkel === nøkkel) return bakgrunnNå.bilde;
  const dpr = Math.min(2, devicePixelRatio || 1);
  const bilde = document.createElement('canvas');
  bilde.width = Math.round(b * dpr); bilde.height = Math.round(h * dpr);
  const c = bilde.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const [topp, midt, horisont] = himmelFarger(valg);
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, rgb(topp)); g.addColorStop(0.55, rgb(midt)); g.addColorStop(1, rgb(horisont));
  c.fillStyle = g; c.fillRect(0, 0, b, h);
  // Lys der sola står (eller sto), svakere jo tettere skyer.
  const åpen = 1 - glatt(0.4, 1, valg.dekke) * 0.8;
  const sp = solPlass(b, h);
  const varm = valg.tid === 'skumring' ? [255, 170, 120] : valg.tid === 'dag' ? [255, 236, 200] : [120, 140, 200];
  const m = Math.max(b, h);
  const gl = c.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, m * (valg.tid === 'skumring' ? 0.9 : 0.7));
  gl.addColorStop(0, rgb(varm, (valg.tid === 'natt' ? 0.12 : 0.32) * åpen)); gl.addColorStop(1, rgb(varm, 0));
  c.fillStyle = gl; c.fillRect(0, 0, b, h);
  // Dis ved horisonten.
  const dis = c.createLinearGradient(0, h * 0.6, 0, h);
  dis.addColorStop(0, rgb(horisont, 0)); dis.addColorStop(1, rgb(bland(horisont, [255, 255, 255], valg.tid === 'dag' ? 0.12 : 0.04), 0.5));
  c.fillStyle = dis; c.fillRect(0, h * 0.6, b, h * 0.4);
  bakgrunnNå = { nøkkel, bilde };
  return bilde;
}

/** Hvor sola står: følger dagen fra venstre til høyre. Lav ved skumring. */
function solPlass(b, h) {
  if (valg.tid === 'skumring') return { x: b * 0.7, y: h * 0.5 };
  if (valg.tid === 'natt') return { x: b * 0.76, y: h * 0.14 };
  const f = klem(valg.solF);
  return { x: b * (0.18 + 0.64 * f), y: h * (0.3 - 0.2 * Math.sin(Math.PI * f)) };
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
  const synlig = valg.tid === 'natt' ? 1 : valg.tid === 'skumring' ? 0.35 : 0;
  const klar = synlig * (1 - glatt(0.2, 0.9, valg.dekke)) * (valg.nedfall ? 0.4 : 1);
  if (klar < 0.03) return;
  ctx.fillStyle = '#fff';
  for (const s of STJERNER) {
    ctx.globalAlpha = (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.f + s.fase))) * klar * 0.85 * (1 - s.y * 0.6);
    ctx.beginPath(); ctx.arc(s.x * b, s.y * h, s.z / 2, 0, 6.283); ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (valg.dekke < 0.3 && valg.tid === 'natt' && !rolig) {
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
  const synlig = 1 - glatt(0.3, 0.95, valg.dekke) * 0.85;
  if (synlig < 0.1) return;
  const r = Math.min(b, h) * 0.045, { x: cx, y: cy } = solPlass(b, h);
  const gl = ctx.createRadialGradient(cx, cy, r, cx, cy, r * 9);
  gl.addColorStop(0, `rgba(201,214,255,${0.2 * synlig})`); gl.addColorStop(1, 'rgba(201,214,255,0)');
  ctx.fillStyle = gl; ctx.fillRect(cx - r * 9, cy - r * 9, r * 18, r * 18);
  ctx.fillStyle = `rgba(42,49,87,${0.5 * synlig})`; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.283); ctx.fill();
  const fase = månefase(), belyst = Math.max(0.08, (1 - Math.cos(2 * Math.PI * fase)) / 2);
  const forskyv = (1 - belyst) * 2 * r * (fase < 0.5 ? -1 : 1);
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.283); ctx.clip();
  if (belyst < 0.97) { ctx.beginPath(); ctx.rect(0, 0, b, h); ctx.arc(cx + forskyv, cy, r, 0, 6.283, true); ctx.clip(); }
  ctx.fillStyle = `rgba(232,236,246,${0.95 * synlig})`; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.283); ctx.fill();
  ctx.fillStyle = 'rgba(185,192,214,.42)'; ctx.beginPath(); ctx.ellipse(cx - r * 0.07, cy - r * 0.17, r * 0.27, r * 0.22, 0, 0, 6.283); ctx.fill();
  ctx.fillStyle = 'rgba(185,192,214,.32)'; ctx.beginPath(); ctx.ellipse(cx + r * 0.25, cy + r * 0.31, r * 0.2, r * 0.16, 0, 0, 6.283); ctx.fill();
  ctx.restore();
}

/** Sola: en myk skive med glød, ingen streker. Skjules bak skyene etter hvert. */
function sol(b, h, t) {
  const synlig = (1 - glatt(0.35, 0.95, valg.dekke)) * (valg.tåke ? 0.4 : 1);
  if (synlig < 0.05) return;
  const lav = valg.tid === 'skumring';
  const r = Math.min(b, h) * (lav ? 0.07 : 0.05), { x: cx, y: cy } = solPlass(b, h);
  const farge = lav ? [255, 178, 120] : [255, 244, 214];
  const puls = 1 + 0.03 * Math.sin(t * 0.7);
  const ytre = ctx.createRadialGradient(cx, cy, r * 0.5, cx, cy, r * 7 * puls);
  ytre.addColorStop(0, rgb(farge, 0.5 * synlig)); ytre.addColorStop(0.25, rgb(farge, 0.14 * synlig)); ytre.addColorStop(1, rgb(farge, 0));
  ctx.fillStyle = ytre; ctx.fillRect(cx - r * 8, cy - r * 8, r * 16, r * 16);
  const kjerne = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 1.25);
  kjerne.addColorStop(0, rgb([255, 255, 250], 0.98 * synlig)); kjerne.addColorStop(0.7, rgb(farge, 0.9 * synlig)); kjerne.addColorStop(1, rgb(farge, 0));
  ctx.fillStyle = kjerne; ctx.beginPath(); ctx.arc(cx, cy, r * 1.25, 0, 6.283); ctx.fill();
}

/** Ett lag som driver. Tegnes flere ganger ved siden av hverandre, så det går rundt uten skjøt. */
function tegnLag(l, b, h, t, retning, fart) {
  const enhet = 0.75 * Math.sqrt(b * h), bredde = l.bredde * enhet;
  const flytt = frac((t * l.fart * fart * retning) / l.bredde);
  ctx.globalAlpha = l.alfa;
  if (l.skyer) {
    for (const s of l.skyer) {
      const sb = s.str * enhet, sh = sb * 0.625;
      let x = frac(s.x + flytt) * bredde - sb;
      for (; x < b; x += bredde) if (x + sb > 0) ctx.drawImage(s.bilde, x, s.y * h, sb, sh);
    }
  } else {
    const høyde = bredde * l.hf, y = l.y0 * h;
    for (let x = -flytt * bredde; x < b; x += bredde) ctx.drawImage(l.tekstur, x, y, bredde, høyde);
  }
  ctx.globalAlpha = 1;
}

function skyer(b, h, t, lyn) {
  if (!lagNå || !lagNå.length) return;
  const fart = 0.6 + Math.abs(valg.vindX) * 1.4, retning = valg.vindX < -0.05 ? -1 : 1;
  for (const l of lagNå) tegnLag(l, b, h, t, retning, fart);
  if (lyn > 0) {
    // Lynet lyser opp skyene innenfra.
    const lx = b * (0.2 + hash(Math.floor(t / 8) + 5) * 0.6);
    const g = ctx.createRadialGradient(lx, h * 0.2, 0, lx, h * 0.2, Math.max(b, h) * 0.6);
    g.addColorStop(0, `rgba(226,230,255,${0.55 * lyn})`); g.addColorStop(1, 'rgba(226,230,255,0)');
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = g; ctx.fillRect(0, 0, b, h);
    ctx.globalCompositeOperation = 'source-over';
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
  ctx.fillStyle = `rgba(221,227,255,${0.1 * lyn})`; ctx.fillRect(0, 0, b, h);
  const n = Math.floor(t / 8);
  if (lyn <= 0.5 || hash(n + 11) < 0.35) return; // ikke alle glimt har en synlig stråle
  const r = frø(n + 1000);
  let x = b * (0.2 + hash(n + 5) * 0.6), y = h * 0.22;
  const slutt = h * (0.6 + r() * 0.2), grener = [];
  ctx.beginPath(); ctx.moveTo(x, y);
  while (y < slutt) { x += (r() - 0.5) * b * 0.06; y += h * (0.02 + r() * 0.035); ctx.lineTo(x, y); if (r() > 0.8) grener.push([x, y]); }
  for (const [gx0, gy0] of grener.slice(0, 3)) { let gx = gx0, gy = gy0; ctx.moveTo(gx, gy); for (let i = 0; i < 3; i++) { gx += (r() - 0.3) * b * 0.045; gy += h * 0.025; ctx.lineTo(gx, gy); } }
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = `rgba(170,185,255,${0.25 * lyn})`; ctx.lineWidth = 10; ctx.stroke();
  ctx.strokeStyle = `rgba(210,220,255,${0.5 * lyn})`; ctx.lineWidth = 4; ctx.stroke();
  ctx.strokeStyle = `rgba(255,255,255,${0.95 * lyn})`; ctx.lineWidth = 1.5; ctx.stroke();
}

function tåke(b, h, t) {
  const slør = ctx.createLinearGradient(0, h * 0.2, 0, h);
  const f = valg.tid === 'natt' ? '70,78,92' : valg.tid === 'skumring' ? '190,170,170' : '210,216,224';
  slør.addColorStop(0, `rgba(${f},0)`); slør.addColorStop(1, `rgba(${f},${valg.tid === 'natt' ? 0.35 : 0.5})`);
  ctx.fillStyle = slør; ctx.fillRect(0, h * 0.2, b, h * 0.8);
  const retning = valg.vindX < 0 ? -1 : 1;
  for (const l of tåkeNå || []) tegnLag(l, b, h, t, retning, 1);
}

function nedbør(b, h, t, rolig) {
  if (!valg.nedfall) return;
  const byge = valg.byger && !rolig ? 0.15 + 0.85 * (0.5 + 0.5 * Math.sin((t * 2 * Math.PI) / 40)) ** 2 : 1;
  const n = Math.round(FALL.length * valg.styrke * byge * (b * h > 600000 ? 1 : 0.75));
  const vx = valg.vindX, natt = valg.tid !== 'dag';
  const fjern = new Path2D(), regn = new Path2D(), nær = new Path2D();
  const snøFarge = natt ? '214,222,240' : '255,255,255';
  for (let i = 0; i < n; i++) {
    const p = FALL[i];
    const snø = valg.nedfall === 'snø' || (valg.nedfall === 'sludd' && i % 2 === 0);
    if (snø) {
      const sludd = valg.nedfall === 'sludd';
      const fart = (0.03 + p.z * 0.075) * p.f * (sludd ? 1.9 : 1);
      const y01 = frac(p.y + t * fart), y = y01 * h * 1.08 - h * 0.04;
      const x = frac(p.x + vx * y01 * 0.3 + Math.sin(t * (0.4 + p.z * 0.8) + p.fase) * 0.012 * (1 + p.z) + vx * t * 0.012 * (0.5 + p.z)) * b;
      const r = (sludd ? 0.8 : 1) * (0.7 + p.z * p.z * 3.6);
      if (p.z > 0.85 && !sludd) {
        // De nærmeste flakene er store og uskarpe.
        const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.2);
        g.addColorStop(0, `rgba(${snøFarge},0.55)`); g.addColorStop(1, `rgba(${snøFarge},0)`);
        ctx.fillStyle = g; ctx.fillRect(x - r * 2.2, y - r * 2.2, r * 4.4, r * 4.4);
      } else {
        ctx.fillStyle = `rgba(${snøFarge},${0.3 + p.z * 0.6})`;
        ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
      }
    } else {
      const fart = (0.6 + p.z * 0.6) * p.f * (valg.nedfall === 'sludd' ? 0.75 : 1);
      const y01 = frac(p.y + t * fart), lengde = (8 + p.z * p.z * 22) * (0.7 + valg.styrke * 0.5);
      const x0 = frac(p.x + vx * y01 * 0.25 + vx * t * 0.02) * b;
      const y = y01 * (h + lengde * 2) - lengde;
      const mål = p.z > 0.7 ? nær : p.z > 0.35 ? regn : fjern;
      mål.moveTo(x0, y); mål.lineTo(x0 - vx * lengde * 0.5, y - lengde);
    }
  }
  ctx.lineCap = 'round';
  const fr = natt ? '150,170,200' : '205,222,240';
  ctx.strokeStyle = `rgba(${fr},.18)`; ctx.lineWidth = 0.8; ctx.stroke(fjern);
  ctx.strokeStyle = `rgba(${fr},.3)`; ctx.lineWidth = 1.1; ctx.stroke(regn);
  ctx.strokeStyle = `rgba(${fr},.42)`; ctx.lineWidth = 1.6; ctx.stroke(nær);
}

/** Litt mørkere nederst, så teksten og kortene leses godt. */
function bunn(b, h) {
  const g = ctx.createLinearGradient(0, h * 0.55, 0, h);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${valg.tid === 'dag' ? 0.18 : 0.3})`);
  ctx.fillStyle = g; ctx.fillRect(0, h * 0.55, b, h * 0.45);
}

/** Én ramme. t er sekunder. */
function tegn(t) {
  const b = lerret.clientWidth, h = lerret.clientHeight;
  if (!b || !h) return;
  const rolig = stille.matches;
  const lyn = lynStyrke(t, rolig);
  if (!lagNå) lagNå = skyLag(valg);
  if (valg.tåke && !tåkeNå) tåkeNå = tåkeLag(valg);
  ctx.drawImage(bakgrunn(b, h), 0, 0, b, h);
  if (valg.nordlys > 0.02) nordlys(b, h, t);
  stjerner(b, h, t, rolig);
  if (valg.tid === 'natt') måne(b, h); else sol(b, h, t);
  skyer(b, h, t, lyn);
  if (valg.torden) lynGlimt(b, h, t, lyn);
  if (valg.tåke) tåke(b, h, t);
  nedbør(b, h, t, rolig);
  bunn(b, h);
}

const stillTid = 9;
function løkke(ms) {
  ramme = requestAnimationFrame(løkke);
  if (ms - sist < 33) return;
  sist = ms;
  tegn(ms / 1000);
  kortDråper(ms / 1000);
}
function start() { if (!ramme && !stille.matches && !document.hidden && lerret) ramme = requestAnimationFrame(løkke); }
function stopp() { if (ramme) cancelAnimationFrame(ramme); ramme = 0; }

function tilpass() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  lerret.width = Math.round(lerret.clientWidth * dpr); lerret.height = Math.round(lerret.clientHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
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
  // Dråpene på kortene står stille mens du ruller (som i appen).
  addEventListener('scroll', () => { rullerTil = performance.now() + 180; }, { passive: true, capture: true });
  start();
}

function bruk(ny) {
  const sammeSkyer = valg && ny.tilstand === valg.tilstand && ny.tid === valg.tid && ny.byger === valg.byger && ny.kode === valg.kode;
  valg = ny;
  if (!sammeSkyer) { lagNå = null; tåkeNå = null; }
  document.documentElement.dataset.himmel = ny.scene;
  if (lerret && (stille.matches || !ramme)) tegn(stille.matches ? stillTid : performance.now() / 1000);
  kortDråper(stille.matches ? stillTid : performance.now() / 1000, true);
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
  bruk(himmelValgFraKode(kode, { vind: f.vind ?? 4, retning: f.retning ?? 225, kp: f.kp ?? 0, skumring: f.tid === 'polartwilight', natt: f.tid === 'night', solF: f.solF ?? 0.4 }));
}
export const forhåndsvisning = () => forhånd;

/** Tegner himmelen ved et bestemt tidspunkt (sekunder). For skjermbilder og tester. */
export function tegnHimmelVed(t) { if (lerret) tegn(t); }

/* ---------- Regn på kortene (som TVKortDraaper og TVKortDryppLevende i appen) ----------
   Når det regner eller sluddes, ligger det dråper på kortene på værsiden, flest øverst. I tillegg lander noen få nye:
   dråpen treffer med en liten ring, blir liggende en stund og tørker bort. Alt regnes ut fra tiden og plassen.
   Tegnes i samme løkke som himmelen (30 bilder i sekundet), bare for kortene som synes, og står stille mens du
   ruller og med «Reduser bevegelse». */

let rullerTil = 0, sistSøk = -1;
const kortSett = new Set();
const kortSyn = typeof IntersectionObserver === 'function'
  ? new IntersectionObserver((e) => { for (const x of e) (x.isIntersecting ? kortSett.add(x.target) : kortSett.delete(x.target)); })
  : null;

/** Hvor mye det regner på kortene (0 = ikke). Samme regel som i appen. */
function kortRegn() {
  return valg && (valg.nedfall === 'regn' || valg.nedfall === 'sludd') ? Math.max(0.2, Math.min(1, valg.styrke || 0)) : 0;
}

/** Fast «tilfeldig» tall 0–1 for plass og runde. */
function hash3(a, b, c) {
  let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) % 10000 / 10000;
}

function dråpe(c, x, y, d, a) {
  c.fillStyle = `rgba(255,255,255,${a})`;
  c.beginPath(); c.ellipse(x, y, d / 2, d * 0.56, 0, 0, 6.283); c.fill();
  if (d > 2.6) {
    c.fillStyle = `rgba(255,255,255,${Math.min(1, a * 1.8)})`;
    c.beginPath(); c.arc(x - d * 0.15, y - d * 0.2, d * 0.17, 0, 6.283); c.fill();
  }
}

/** Dråpene som ligger stille: tegnes én gang per størrelse og styrke. */
function stilleDråper(b, h, regn) {
  const dpr = Math.min(2, devicePixelRatio || 1);
  const ut = document.createElement('canvas');
  ut.width = Math.round(b * dpr); ut.height = Math.round(h * dpr);
  const c = ut.getContext('2d'); c.scale(dpr, dpr);
  const r = frø(Math.round(b) * 31 + Math.round(h));
  const antall = Math.min(160, Math.round((b * h / 900) * (0.25 + 0.75 * regn)));
  for (let i = 0; i < antall; i++) {
    const x = r() * b, rr = r(), y = rr * rr * h;
    const d = 1.6 + r() * 2.6 * (1 - rr * 0.5);
    dråpe(c, x, y, d, (0.10 + r() * 0.16) * (1 - rr * 0.6));
  }
  return ut;
}

function levendeDråpe(c, b, h, i, t) {
  const periode = 3.5 + hash3(i, 1, 7) * 4.5;
  const tid = t + hash3(i, 2, 7) * periode;
  const runde = Math.floor(tid / periode), alder = tid - runde * periode, liv = periode * 0.8;
  if (alder > liv) return;
  const x = hash3(i, runde, 3) * b, rr = hash3(i, runde, 4), y = rr * rr * h * 0.85 + 2;
  const d = 2.4 + hash3(i, runde, 5) * 2.8;
  const inn = Math.min(1, alder / 0.12), ut = alder > liv - 1.2 ? Math.max(0, (liv - alder) / 1.2) : 1;
  dråpe(c, x, y, d * (0.4 + 0.6 * inn), 0.26 * ut);
  if (alder < 0.4) {
    const p = alder / 0.4, ring = d * (0.6 + 2.4 * p);
    c.strokeStyle = `rgba(255,255,255,${0.3 * (1 - p)})`; c.lineWidth = 1;
    c.beginPath(); c.ellipse(x, y, ring, ring * 0.8, 0, 0, 6.283); c.stroke();
  }
}

/** Finner kortene på værsiden (siden tegnes på nytt ofte) og gir dem et lerret. */
function finnKort(regn) {
  for (const k of document.querySelectorAll('.vs .vs-kort')) {
    let l = k.querySelector(':scope > canvas.vs-regn');
    if (!regn) { l?.remove(); continue; }
    if (!l) {
      l = document.createElement('canvas');
      l.className = 'vs-regn'; l.setAttribute('aria-hidden', 'true');
      k.append(l);
      kortSyn?.observe(k);
      if (!kortSyn) kortSett.add(k);
    }
  }
  for (const k of kortSett) if (!k.isConnected) { kortSett.delete(k); kortSyn?.unobserve(k); }
}

/** Tegner dråpene på kortene som synes. alle: tegn selv om lista ikke er sjekket nylig (nytt vær). */
function kortDråper(t, alle = false) {
  if (typeof document === 'undefined') return;
  const regn = kortRegn();
  if (alle || t - sistSøk > 0.5 || t < sistSøk) { sistSøk = t; finnKort(regn); }
  if (!regn) return;
  const rolig = stille.matches;
  const ruller = performance.now() < rullerTil;
  if (ruller && !alle) return;
  const dpr = Math.min(2, devicePixelRatio || 1);
  const plasser = 5 + Math.round(9 * regn);
  for (const k of kortSett) {
    const l = k.querySelector(':scope > canvas.vs-regn');
    if (!l) continue;
    const b = k.clientWidth, h = k.clientHeight;
    if (!b || !h) continue;
    const nøkkel = `${b}x${h}x${regn}`;
    if (l.dataset.n !== nøkkel) {
      l.width = Math.round(b * dpr); l.height = Math.round(h * dpr);
      l.dataset.n = nøkkel;
      l._stille = stilleDråper(b, h, regn);
      l._tegnet = false;
    }
    // Med «Reduser bevegelse» holder stillbildet.
    if (rolig && l._tegnet) continue;
    const c = l.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, b, h);
    c.drawImage(l._stille, 0, 0, b, h);
    if (!rolig) for (let i = 0; i < plasser; i++) levendeDråpe(c, b, h, i, t);
    l._tegnet = true;
  }
}

/** Værsiden er tegnet på nytt: gi de nye kortene dråper med en gang (også når løkka står, f.eks. med «Reduser bevegelse»). */
export function tegnKortRegn() { if (lerret) kortDråper(stille.matches ? stillTid : performance.now() / 1000, true); }
