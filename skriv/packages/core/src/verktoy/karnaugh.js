// Karnaugh-diagram: Gray-kode, minimering (Quine–McCluskey med eksakt dekning), løkker og TikZ.
// Mintermene nummereres med første variabel som mest signifikant bit: for A, B, C er ABC = 101 minterm 5.

/** Gray-kode med n biter, som tekst: gray(2) = ['00','01','11','10']. */
export function gray(n) {
  if (n <= 0) return [''];
  const f = gray(n - 1);
  return [...f.map(s => '0' + s), ...[...f].reverse().map(s => '1' + s)];
}

/**
 * Oppsettet for n variabler (2–6). Kartene er 4×4 eller mindre; 5 og 6 variabler gir 2 eller 4 kart,
 * der de første variablene velger kartet.
 *   { kart: antall, kartVar, radVar, kolVar } (antall variabler for hvert ledd)
 */
export function oppsett(n) {
  const O = {
    2: { kartVar: 0, radVar: 1, kolVar: 1 },
    3: { kartVar: 0, radVar: 1, kolVar: 2 },
    4: { kartVar: 0, radVar: 2, kolVar: 2 },
    5: { kartVar: 1, radVar: 2, kolVar: 2 },
    6: { kartVar: 2, radVar: 2, kolVar: 2 }
  }[n];
  if (!O) throw new Error('Karnaugh-diagram trenger 2 til 6 variabler');
  return { ...O, kart: 1 << O.kartVar, rader: 1 << O.radVar, kolonner: 1 << O.kolVar };
}

/** Mintermen i rute (kart k, rad r, kolonne c). */
export function minterm(n, k, r, c) {
  const o = oppsett(n);
  const kb = o.kartVar ? gray(o.kartVar)[k] : '';
  return parseInt(kb + gray(o.radVar)[r] + gray(o.kolVar)[c], 2);
}

/** Ruten til en minterm: { k, r, c }. */
export function rute(n, m) {
  const o = oppsett(n);
  const b = m.toString(2).padStart(n, '0');
  const kb = b.slice(0, o.kartVar), rb = b.slice(o.kartVar, o.kartVar + o.radVar), cb = b.slice(o.kartVar + o.radVar);
  return { k: o.kartVar ? gray(o.kartVar).indexOf(kb) : 0, r: gray(o.radVar).indexOf(rb), c: gray(o.kolVar).indexOf(cb) };
}

const bits = x => {
  let c = 0;
  while (x) { c += x & 1; x >>= 1; }
  return c;
};

/** Alle primimplikanter for enerne og «likegyldig»-rutene. Et ledd er { v, m }: m er bitene som ikke betyr noe. */
export function primimplikanter(n, ener, likegyldig = []) {
  let ledd = [...new Set([...ener, ...likegyldig])].map(v => ({ v, m: 0 }));
  const primer = [];
  const nøkkel = l => l.v + ':' + l.m;
  while (ledd.length) {
    const brukt = new Set(), neste = new Map();
    for (let i = 0; i < ledd.length; i++)
      for (let j = i + 1; j < ledd.length; j++) {
        const a = ledd[i], b = ledd[j];
        if (a.m !== b.m) continue;
        const d = a.v ^ b.v;
        if (bits(d) !== 1) continue;
        const ny = { v: a.v & ~d, m: a.m | d };
        neste.set(nøkkel(ny), ny);
        brukt.add(i);
        brukt.add(j);
      }
    ledd.forEach((l, i) => { if (!brukt.has(i)) primer.push(l); });
    ledd = [...neste.values()];
  }
  const sett = new Map(primer.map(p => [nøkkel(p), p]));
  return [...sett.values()];
}

/** Mintermene et ledd dekker. */
export function dekker(n, l) {
  const fri = [];
  for (let b = 0; b < n; b++) if (l.m & (1 << b)) fri.push(b);
  const ut = [];
  for (let k = 0; k < 1 << fri.length; k++) {
    let v = l.v;
    fri.forEach((b, j) => { if (k & (1 << j)) v |= 1 << b; });
    ut.push(v);
  }
  return ut.sort((a, b) => a - b);
}

const literaler = (n, l) => n - bits(l.m);

/**
 * Minste dekning av enerne med primimplikantene: færrest ledd, så færrest literaler.
 * Viktige (essensielle) primimplikanter tas først; resten løses eksakt med forgrening og avskjæring.
 */
function velgDekning(n, ener, primer) {
  const dekn = primer.map(p => new Set(dekker(n, p)));
  const igjen = new Set(ener);
  const valgt = [];
  // Viktige primimplikanter: eneste som dekker en ener.
  let endret = true;
  while (endret) {
    endret = false;
    for (const m of igjen) {
      const hvem = primer.map((_, i) => i).filter(i => dekn[i].has(m) && !valgt.includes(i));
      if (hvem.length === 1) {
        valgt.push(hvem[0]);
        for (const x of dekn[hvem[0]]) igjen.delete(x);
        endret = true;
        break;
      }
    }
  }
  if (!igjen.size) return valgt;
  const kandidater = primer.map((_, i) => i).filter(i => !valgt.includes(i) && [...dekn[i]].some(m => igjen.has(m)));
  let best = null, bestKost = [Infinity, Infinity];
  let steg = 0;
  const søk = (rest, valg, kost) => {
    if (++steg > 200000) return;
    if (kost[0] > bestKost[0] || (kost[0] === bestKost[0] && kost[1] >= bestKost[1])) return;
    if (!rest.size) { best = [...valg]; bestKost = kost; return; }
    // Velg eneren med færrest kandidater, og prøv hver av dem.
    let m0 = null, hvem0 = null;
    for (const m of rest) {
      const h = kandidater.filter(i => dekn[i].has(m));
      if (!hvem0 || h.length < hvem0.length) { m0 = m; hvem0 = h; }
    }
    hvem0.sort((a, b) => dekn[b].size - dekn[a].size || literaler(n, primer[a]) - literaler(n, primer[b]));
    for (const i of hvem0) {
      const ny = new Set(rest);
      for (const x of dekn[i]) ny.delete(x);
      søk(ny, [...valg, i], [kost[0] + 1, kost[1] + literaler(n, primer[i])]);
    }
  };
  søk(igjen, [], [0, 0]);
  if (!best) {
    // Grådig reserve (skjer bare ved svært store kart)
    best = [];
    const r = new Set(igjen);
    while (r.size) {
      const i = kandidater.reduce((a, b) => ([...dekn[b]].filter(m => r.has(m)).length > [...dekn[a]].filter(m => r.has(m)).length ? b : a));
      best.push(i);
      for (const x of dekn[i]) r.delete(x);
    }
  }
  return [...valgt, ...best];
}

/**
 * Minimerer funksjonen. form 'sop' (sum av produkter, løkker rundt enerne) eller 'pos' (produkt av summer, løkker rundt
 * nullene). Returnerer { ledd: [{ v, m, celler }], primer, form }.
 */
export function minimer(n, ener, likegyldig = [], form = 'sop') {
  const alle = [...Array(1 << n).keys()];
  const lg = new Set(likegyldig);
  const mål = form === 'pos' ? alle.filter(m => !ener.includes(m) && !lg.has(m)) : [...new Set(ener)].filter(m => !lg.has(m));
  if (!mål.length) return { ledd: [], primer: [], form, konstant: form === 'pos' ? 1 : 0 };
  if (mål.length + lg.size === 1 << n) return { ledd: [{ v: 0, m: (1 << n) - 1, celler: alle }], primer: [], form, konstant: form === 'pos' ? 0 : 1 };
  const primer = primimplikanter(n, mål, [...lg]);
  const valg = velgDekning(n, mål, primer);
  const ledd = valg.map(i => primer[i])
    .sort((a, b) => literaler(n, a) - literaler(n, b) || a.v - b.v)
    .map(l => ({ ...l, celler: dekker(n, l) }));
  return { ledd, primer, form };
}

const navnTex = v => (v.length > 1 ? `\\mathit{${v}}` : v);

/** Ett ledd som LaTeX: SOP gir A\overline{B}C, POS gir (\overline{A} + B). */
export function leddLatex(vars, l, form = 'sop') {
  const n = vars.length, deler = [];
  for (let j = 0; j < n; j++) {
    const b = n - 1 - j;
    if (l.m & (1 << b)) continue;
    const en = !!(l.v & (1 << b));
    const pos = form === 'pos' ? !en : en;
    deler.push(pos ? navnTex(vars[j]) : `\\overline{${navnTex(vars[j])}}`);
  }
  if (!deler.length) return form === 'pos' ? '0' : '1';
  // To streker over etter hverandre skal ikke se ut som én lang strek: litt luft mellom dem.
  const sop = deler.reduce((t, d, i) => t + (i && d.startsWith('\\overline') && deler[i - 1].startsWith('\\overline') ? '\\,' : '') + d, '');
  return form === 'pos' ? (deler.length > 1 ? `(${deler.join(' + ')})` : deler[0]) : sop;
}

/** Ett ledd som tekst (A·B'·C eller (A' + B)). */
export function leddTekst(vars, l, form = 'sop') {
  const n = vars.length, deler = [];
  for (let j = 0; j < n; j++) {
    const b = n - 1 - j;
    if (l.m & (1 << b)) continue;
    const en = !!(l.v & (1 << b));
    const pos = form === 'pos' ? !en : en;
    deler.push(pos ? vars[j] : vars[j] + "'");
  }
  if (!deler.length) return form === 'pos' ? '0' : '1';
  return form === 'pos' ? (deler.length > 1 ? `(${deler.join(' + ')})` : deler[0]) : deler.join('·');
}

/** Det forenklede uttrykket, som LaTeX og som tekst. */
export function forenklet(vars, res) {
  if (res.konstant != null) return { latex: String(res.konstant), tekst: String(res.konstant) };
  const sep = res.form === 'pos' ? '·' : ' + ';
  return {
    latex: res.ledd.map(l => leddLatex(vars, l, res.form)).join(res.form === 'pos' ? '' : ' + '),
    tekst: res.ledd.map(l => leddTekst(vars, l, res.form)).join(sep)
  };
}

/** Sammenhengende biter av en syklisk mengde indekser (Gray-rekkefølge): [[start, slutt], …] med 1 eller 2 biter. */
function biter(indekser, len) {
  const s = new Set(indekser);
  if (s.size === len) return [[0, len - 1]];
  const ut = [];
  for (let i = 0; i < len; i++) {
    if (!s.has(i) || s.has((i - 1 + len) % len)) continue;
    let j = i;
    while (s.has((j + 1) % len) && (j + 1) % len !== i) j = (j + 1) % len;
    ut.push(j >= i ? [i, j] : [i, len - 1], ...(j < i ? [[0, j]] : []));
  }
  return ut;
}

/**
 * Rektanglene en løkke tegnes med i hvert kart: [{ k, r0, r1, c0, c1, apenTopp, apenBunn, apenVenstre, apenHoyre }].
 * En løkke som går over kanten, deles i to (eller fire i hjørnene), og endene mot kanten er åpne.
 */
export function løkkeRuter(n, celler) {
  const o = oppsett(n);
  const perKart = new Map();
  for (const m of celler) {
    const p = rute(n, m);
    if (!perKart.has(p.k)) perKart.set(p.k, { r: new Set(), c: new Set() });
    perKart.get(p.k).r.add(p.r);
    perKart.get(p.k).c.add(p.c);
  }
  const ut = [];
  for (const [k, { r, c }] of perKart) {
    const rb = biter([...r], o.rader), cb = biter([...c], o.kolonner);
    const delR = rb.length > 1, delC = cb.length > 1;
    for (const [r0, r1] of rb)
      for (const [c0, c1] of cb)
        ut.push({
          k, r0, r1, c0, c1,
          apenTopp: delR && r0 === 0, apenBunn: delR && r1 === o.rader - 1,
          apenVenstre: delC && c0 === 0, apenHoyre: delC && c1 === o.kolonner - 1
        });
  }
  return ut;
}

/** Fargene på løkkene (Skjold-paletten), som RGB 0–255. */
export const LØKKEFARGER = [
  [217, 164, 65], [110, 123, 242], [43, 179, 163], [229, 103, 125],
  [108, 194, 74], [240, 138, 75], [168, 108, 224], [74, 163, 224]
];

const f2 = x => Number(x.toFixed(2));

/**
 * Modellen: { variabler: ['A','B','C','D'], verdier: { [minterm]: 1 | 'X' } (mangler = 0), form: 'sop' | 'pos',
 *             utgang: 'Y', visUttrykk: true, tekst: 'Karnaugh-diagram.', etikett: 'fig:…' }
 * Gir en figure med tikzpicture: rutenett, Gray-kode langs kantene, verdiene, fargede løkker og det forenklede uttrykket.
 */
export function karnaughLatex(modell) {
  const vars = modell.variabler;
  const n = vars.length;
  const o = oppsett(n);
  const verdier = modell.verdier || {};
  const ener = [], lg = [];
  for (const [m, v] of Object.entries(verdier)) {
    if (v === 1 || v === '1') ener.push(+m);
    else if (v === 'X' || v === 'x') lg.push(+m);
  }
  const form = modell.form === 'pos' ? 'pos' : 'sop';
  const res = minimer(n, ener, lg, form);
  const s = 0.8; // rutestørrelse i cm
  const kartB = o.kolonner * s, kartH = o.rader * s;
  const mellom = 1.4;
  const kartPos = k => {
    // 2 kart side om side, 4 kart i 2×2
    const kx = o.kart === 4 ? k % 2 : k, ky = o.kart === 4 ? Math.floor(k / 2) : 0;
    return { x: kx * (kartB + mellom), y: -ky * (kartH + mellom) };
  };
  const radNavn = vars.slice(o.kartVar, o.kartVar + o.radVar).join('');
  const kolNavn = vars.slice(o.kartVar + o.radVar).join('');
  const L = ['\\begin{figure}[ht]', '  \\centering', '  \\begin{tikzpicture}[font=\\small]'];
  LØKKEFARGER.forEach((c, i) => L.push(`    \\definecolor{kl${i}}{RGB}{${c.join(',')}}`));
  for (let k = 0; k < o.kart; k++) {
    const { x, y } = kartPos(k);
    L.push(`    \\begin{scope}[shift={(${f2(x)},${f2(y)})}]`);
    if (o.kartVar) L.push(`      \\node[anchor=south] at (${f2(kartB / 2)},${f2(s * 0.95)}) {$${vars.slice(0, o.kartVar).join('')} = ${gray(o.kartVar)[k]}$};`);
    L.push(`      \\draw (0,0) grid[step=${s}] (${f2(kartB)},${f2(-kartH)});`);
    L.push(`      \\draw (0,0) -- (${f2(-s * 0.7)},${f2(s * 0.7)});`);
    L.push(`      \\node[anchor=south west, inner sep=1pt] at (${f2(-s * 0.35)},${f2(s * 0.3)}) {$${kolNavn}$};`);
    L.push(`      \\node[anchor=north east, inner sep=1pt] at (${f2(-s * 0.3)},${f2(s * 0.35)}) {$${radNavn}$};`);
    gray(o.kolVar).forEach((g, c) => L.push(`      \\node at (${f2((c + 0.5) * s)},${f2(s * 0.3)}) {\\texttt{${g}}};`));
    gray(o.radVar).forEach((g, r) => L.push(`      \\node at (${f2(-s * 0.4)},${f2(-(r + 0.5) * s)}) {\\texttt{${g}}};`));
    for (let r = 0; r < o.rader; r++)
      for (let c = 0; c < o.kolonner; c++) {
        const m = minterm(n, k, r, c);
        const v = verdier[m] === 1 || verdier[m] === '1' ? '1' : verdier[m] === 'X' || verdier[m] === 'x' ? 'X' : '0';
        L.push(`      \\node at (${f2((c + 0.5) * s)},${f2(-(r + 0.5) * s)}) {$${v}$};`);
      }
    // Løkkene: klippet til kartet (med litt luft), så åpne ender ser åpne ut.
    L.push(`      \\begin{scope}`);
    L.push(`        \\clip (-0.06,0.06) rectangle (${f2(kartB + 0.06)},${f2(-kartH - 0.06)});`);
    res.ledd.forEach((l, i) => {
      const inn = 0.07 + (i % 4) * 0.045;
      for (const b of løkkeRuter(n, l.celler).filter(b => b.k === k)) {
        const x0 = b.apenVenstre ? -0.5 : b.c0 * s + inn, x1 = b.apenHoyre ? kartB + 0.5 : (b.c1 + 1) * s - inn;
        const y0 = b.apenTopp ? 0.5 : -b.r0 * s - inn, y1 = b.apenBunn ? -kartH - 0.5 : -(b.r1 + 1) * s + inn;
        L.push(`        \\draw[kl${i % LØKKEFARGER.length}, very thick, rounded corners=5pt] (${f2(x0)},${f2(y0)}) rectangle (${f2(x1)},${f2(y1)});`);
      }
    });
    L.push(`      \\end{scope}`);
    L.push(`    \\end{scope}`);
  }
  if (modell.visUttrykk !== false) {
    const { latex } = forenklet(vars, res);
    const nederst = o.kart === 4 ? -(2 * kartH + mellom) : -kartH;
    const bredde = o.kart === 4 ? 2 * kartB + mellom : o.kart * kartB + (o.kart - 1) * mellom;
    L.push(`    \\node[anchor=north] at (${f2(bredde / 2)},${f2(nederst - 0.3)}) {$${navnTex(modell.utgang || 'Y')} = ${latex}$};`);
  }
  L.push('  \\end{tikzpicture}');
  if (modell.tekst) L.push(`  \\caption{${modell.tekst}}`);
  if (modell.etikett) L.push(`  \\label{${modell.etikett}}`);
  L.push('\\end{figure}');
  return L.join('\n');
}
