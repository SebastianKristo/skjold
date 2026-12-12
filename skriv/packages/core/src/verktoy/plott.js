// Funksjonsplott: en liten matteparser som både regner ut (forhåndsvisning) og skriver pgfplots-uttrykk.
// Tillatt: tall (komma eller punktum), x, + - * / ^, parenteser, pi, e, og funksjonene sin cos tan asin acos atan
// sinh cosh tanh exp ln log (10-tallslogaritme) sqrt abs. Ganging kan skrives uten tegn: 2x, 3(x+1), 2sin(x), (x+1)(x-1).

const FUNK = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, exp: Math.exp, ln: Math.log, log: Math.log10,
  sqrt: Math.sqrt, abs: Math.abs
};
const TRIG = new Set(['sin', 'cos', 'tan']);
const ATRIG = new Set(['asin', 'acos', 'atan']);

export class PlottFeil extends Error {
  constructor(m, pos) { super(m); this.pos = pos; }
}

function tokens(s) {
  const t = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    let m;
    if ((m = s.slice(i).match(/^\d+([.,]\d+)?/))) { t.push({ t: 'tall', v: parseFloat(m[0].replace(',', '.')), pos: i }); i += m[0].length; continue; }
    if ((m = s.slice(i).match(/^[a-zA-Zπ]+/))) {
      let ord = m[0].toLowerCase();
      // «2xsin(x)» og «xsin»: del opp der et funksjonsnavn begynner
      while (ord) {
        const f = Object.keys(FUNK).sort((a, b) => b.length - a.length).find(k => ord.startsWith(k));
        if (f) { t.push({ t: 'funk', v: f, pos: i }); i += f.length; ord = ord.slice(f.length); continue; }
        if (ord.startsWith('pi')) { t.push({ t: 'konst', v: 'pi', pos: i }); i += 2; ord = ord.slice(2); continue; }
        if (ord[0] === 'π') { t.push({ t: 'konst', v: 'pi', pos: i }); i += 1; ord = ord.slice(1); continue; }
        if (ord[0] === 'x') { t.push({ t: 'x', pos: i }); i += 1; ord = ord.slice(1); continue; }
        if (ord[0] === 'e') { t.push({ t: 'konst', v: 'e', pos: i }); i += 1; ord = ord.slice(1); continue; }
        throw new PlottFeil(`Ukjent navn «${ord}». Bruk x, pi, e eller en funksjon som sin(x).`, i);
      }
      continue;
    }
    if ('+-*/^()·'.includes(c)) { t.push({ t: c === '·' ? '*' : c, pos: i }); i++; continue; }
    throw new PlottFeil(`Ukjent tegn «${c}»`, i);
  }
  t.push({ t: 'slutt', pos: s.length });
  return t;
}

/** Leser uttrykket til et tre: { op: 'tall'|'x'|'konst'|'+'|'-'|'*'|'/'|'^'|'neg'|'funk', … } */
export function lesFunksjon(tekst) {
  const t = tokens(String(tekst ?? ''));
  let i = 0;
  const se = () => t[i];
  const ta = k => (t[i].t === k ? t[i++] : null);
  const startAtom = k => ['tall', 'x', 'konst', 'funk', '('].includes(k.t);
  const sum = () => {
    let a = prod();
    for (;;) {
      if (ta('+')) a = { op: '+', a, b: prod() };
      else if (ta('-')) a = { op: '-', a, b: prod() };
      else return a;
    }
  };
  const prod = () => {
    let a = neg();
    for (;;) {
      if (ta('*')) a = { op: '*', a, b: neg() };
      else if (ta('/')) a = { op: '/', a, b: neg() };
      else if (startAtom(se())) a = { op: '*', a, b: pot() }; // underforstått ganging
      else return a;
    }
  };
  const neg = () => (ta('-') ? { op: 'neg', a: neg() } : ta('+') ? neg() : pot());
  const pot = () => {
    const a = atom();
    if (ta('^')) return { op: '^', a, b: neg() };
    return a;
  };
  const atom = () => {
    const k = se();
    if (ta('(')) {
      const a = sum();
      if (!ta(')')) throw new PlottFeil('Mangler «)»', se().pos);
      return a;
    }
    if (ta('tall')) return { op: 'tall', v: k.v };
    if (ta('x')) return { op: 'x' };
    if (ta('konst')) return { op: 'konst', v: k.v };
    if (ta('funk')) {
      if (ta('(')) {
        const a = sum();
        if (!ta(')')) throw new PlottFeil('Mangler «)»', se().pos);
        return { op: 'funk', f: k.v, a };
      }
      return { op: 'funk', f: k.v, a: pot() };
    }
    throw new PlottFeil(k.t === 'slutt' ? 'Uttrykket slutter for tidlig' : 'Mangler et tall eller x her', k.pos);
  };
  if (se().t === 'slutt') throw new PlottFeil('Skriv en funksjon av x', 0);
  const tre = sum();
  if (se().t !== 'slutt') throw new PlottFeil('Mangler en operator her', se().pos);
  return tre;
}

/** Regner ut treet for en x-verdi. */
export function regnFunksjon(n, x) {
  switch (n.op) {
    case 'tall': return n.v;
    case 'x': return x;
    case 'konst': return n.v === 'pi' ? Math.PI : Math.E;
    case 'neg': return -regnFunksjon(n.a, x);
    case '+': return regnFunksjon(n.a, x) + regnFunksjon(n.b, x);
    case '-': return regnFunksjon(n.a, x) - regnFunksjon(n.b, x);
    case '*': return regnFunksjon(n.a, x) * regnFunksjon(n.b, x);
    case '/': return regnFunksjon(n.a, x) / regnFunksjon(n.b, x);
    case '^': return Math.pow(regnFunksjon(n.a, x), regnFunksjon(n.b, x));
    case 'funk': return FUNK[n.f](regnFunksjon(n.a, x));
  }
  return NaN;
}

const PRI = { '+': 1, '-': 1, '*': 2, '/': 2, neg: 3, '^': 4 };
const tallTekst = v => (Number.isInteger(v) ? String(v) : String(+v.toPrecision(12)));

/**
 * Treet som pgfplots-uttrykk. pgfplots regner trigonometri i grader, så sin(x) blir sin(deg(x)) og asin(x) blir
 * rad(asin(x)). log er 10-tallslogaritmen (log10), ln den naturlige.
 */
export function tilPgf(n, forelder = 0) {
  const p = PRI[n.op] ?? 9;
  const par = s => (p < forelder ? `(${s})` : s);
  switch (n.op) {
    case 'tall': return tallTekst(n.v);
    case 'x': return 'x';
    case 'konst': return n.v === 'pi' ? 'pi' : 'e';
    case 'neg': return par(`-${tilPgf(n.a, p)}`);
    case '+': case '-': return par(`${tilPgf(n.a, p)} ${n.op} ${tilPgf(n.b, p + 1)}`);
    case '*': return par(`${tilPgf(n.a, p)}*${tilPgf(n.b, p + 1)}`);
    case '/': return par(`${tilPgf(n.a, p)}/${tilPgf(n.b, p + 1)}`);
    case '^': return par(`${tilPgf(n.a, p + 1)}^${tilPgf(n.b, p)}`);
    case 'funk':
      if (TRIG.has(n.f)) return `${n.f}(deg(${tilPgf(n.a)}))`;
      if (ATRIG.has(n.f)) return `rad(${n.f}(${tilPgf(n.a)}))`;
      if (n.f === 'log') return `log10(${tilPgf(n.a)})`;
      return `${n.f}(${tilPgf(n.a)})`;
  }
  return '';
}

/** Treet som pen LaTeX til forklaringen (legend). */
export function funksjonLatex(n, forelder = 0) {
  const p = PRI[n.op] ?? 9;
  const par = s => (p < forelder ? `\\left(${s}\\right)` : s);
  switch (n.op) {
    case 'tall': return tallTekst(n.v).replace('.', '{,}');
    case 'x': return 'x';
    case 'konst': return n.v === 'pi' ? '\\pi' : 'e';
    case 'neg': return par(`-${funksjonLatex(n.a, p)}`);
    case '+': case '-': return par(`${funksjonLatex(n.a, p)} ${n.op} ${funksjonLatex(n.b, p + 1)}`);
    case '*': {
      const a = funksjonLatex(n.a, p), b = funksjonLatex(n.b, p + 1);
      return par(/^\d/.test(b) ? `${a} \\cdot ${b}` : `${a}${b.startsWith('\\') ? ' ' : ''}${b}`);
    }
    case '/': return `\\frac{${funksjonLatex(n.a)}}{${funksjonLatex(n.b)}}`;
    case '^': return par(`${funksjonLatex(n.a, p + 1)}^{${funksjonLatex(n.b)}}`);
    case 'funk':
      if (n.f === 'sqrt') return `\\sqrt{${funksjonLatex(n.a)}}`;
      if (n.f === 'abs') return `\\left|${funksjonLatex(n.a)}\\right|`;
      if (n.f === 'exp') return `e^{${funksjonLatex(n.a)}}`;
      if (n.f === 'log') return `\\log_{10}\\left(${funksjonLatex(n.a)}\\right)`;
      return `\\${['asin', 'acos', 'atan'].includes(n.f) ? 'arc' + n.f.slice(1) : n.f}\\left(${funksjonLatex(n.a)}\\right)`;
  }
  return '';
}

/** Punkter til forhåndsvisningen: [[x, y] | null …] (null der funksjonen ikke er definert). */
export function punkter(tre, xmin, xmax, antall = 300) {
  const ut = [];
  for (let i = 0; i <= antall; i++) {
    const x = xmin + ((xmax - xmin) * i) / antall;
    const y = regnFunksjon(tre, x);
    ut.push(Number.isFinite(y) ? [x, y] : null);
  }
  return ut;
}

export const PLOTTFARGER = ['D9A441', '6E7BF2', '2BB3A3', 'E5677D', '6CC24A', 'A86CE0'];
const tall = v => (v === '' || v == null || !Number.isFinite(+v) ? null : +v);

/**
 * Modellen: { funksjoner: [{ uttrykk: 'x^2', navn?: 'f(x)' }], xmin, xmax, ymin?, ymax?, xnavn: 'x', ynavn: 'y',
 *             akser: 'midt' | 'boks', rutenett: bool, punkter: 200, forklaring: bool, tekst, etikett }
 */
export function plottLatex(modell) {
  const xmin = tall(modell.xmin) ?? -5, xmax = tall(modell.xmax) ?? 5;
  const ymin = tall(modell.ymin), ymax = tall(modell.ymax);
  const o = [
    `xmin=${xmin}, xmax=${xmax}`,
    ...(ymin != null ? [`ymin=${ymin}`] : []),
    ...(ymax != null ? [`ymax=${ymax}`] : []),
    `xlabel={$${modell.xnavn || 'x'}$}`,
    `ylabel={$${modell.ynavn || 'y'}$}`,
    ...(modell.akser === 'boks' ? [] : ['axis lines=middle', 'xlabel style={anchor=west}', 'ylabel style={anchor=south}']),
    ...(modell.rutenett ? ['grid=major'] : []),
    `samples=${Math.min(1000, Math.max(20, +modell.punkter || 200))}`,
    'width=0.8\\linewidth',
    ...(modell.forklaring && (modell.funksjoner || []).length ? ['legend pos=outer north east'] : [])
  ];
  const L = ['\\begin{figure}[ht]', '  \\centering', '  \\begin{tikzpicture}', `    \\begin{axis}[${o.join(', ')}]`];
  (modell.funksjoner || []).forEach((f, i) => {
    let tre;
    try { tre = lesFunksjon(f.uttrykk); } catch { return; }
    const farge = PLOTTFARGER[i % PLOTTFARGER.length];
    L.push(`      \\addplot[domain=${xmin}:${xmax}, thick, color={rgb,255:red,${parseInt(farge.slice(0, 2), 16)};green,${parseInt(farge.slice(2, 4), 16)};blue,${parseInt(farge.slice(4), 16)}}] {${tilPgf(tre)}};`);
    if (modell.forklaring) L.push(`      \\addlegendentry{$${f.navn ? f.navn + ' = ' : ''}${funksjonLatex(tre)}$}`);
  });
  L.push('    \\end{axis}', '  \\end{tikzpicture}');
  if (modell.tekst) L.push(`  \\caption{${modell.tekst}}`);
  if (modell.etikett) L.push(`  \\label{${modell.etikett}}`);
  L.push('\\end{figure}');
  return L.join('\n');
}
