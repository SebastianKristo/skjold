// Logiske uttrykk: parser, utregning, sannhetstabell og LaTeX.
// Operatorer (lavest til høyest presedens):
//   ↔  <->  <=>  ≡  IFF          (ekvivalens)
//   →  ->   =>   IMPLIES         (implikasjon, høyreassosiativ)
//   ∨  +    |    ||   OR   NOR   (eller)
//   ⊕  ^    XOR                  (eksklusiv eller)
//   ∧  *    ·    &    &&   AND  NAND  (og)
//   ¬  !    ~    NOT  (foran)  og  '  (etter, A' = ikke A)
// Variabler: bokstav fulgt av bokstaver, tall eller _. Konstanter: 0 og 1.

export class UttrykkFeil extends Error {
  constructor(melding, pos) {
    super(melding);
    this.pos = pos;
  }
}

const ORD = { AND: 'and', OG: 'and', OR: 'or', ELLER: 'or', NOT: 'not', IKKE: 'not', XOR: 'xor', NAND: 'nand', NOR: 'nor', IMPLIES: 'imp', IFF: 'iff' };

function tokens(s) {
  const t = [];
  let i = 0;
  const push = (type, v, len) => {
    t.push({ type, v, pos: i });
    i += len;
  };
  while (i < s.length) {
    const c = s[i], to = s.slice(i, i + 2), tre = s.slice(i, i + 3);
    if (/\s/.test(c)) { i++; continue; }
    if (tre === '<->' || tre === '<=>') { push('iff', null, 3); continue; }
    if (c === '↔' || c === '≡' || c === '⇔') { push('iff', null, 1); continue; }
    if (to === '->' || to === '=>') { push('imp', null, 2); continue; }
    if (c === '→' || c === '⇒') { push('imp', null, 1); continue; }
    if (to === '||') { push('or', null, 2); continue; }
    if (to === '&&') { push('and', null, 2); continue; }
    if (c === '∨' || c === '+' || c === '|') { push('or', null, 1); continue; }
    if (c === '⊕' || c === '^') { push('xor', null, 1); continue; }
    if (c === '∧' || c === '*' || c === '·' || c === '&' || c === '⋅') { push('and', null, 1); continue; }
    if (c === '¬' || c === '!' || c === '~') { push('not', null, 1); continue; }
    if (c === "'" || c === '’') { push('post', null, 1); continue; }
    if (c === '(' || c === ')') { push(c, null, 1); continue; }
    if (c === '0' || c === '1') { push('const', c === '1', 1); continue; }
    const m = s.slice(i).match(/^[A-Za-zÆØÅæøå][A-Za-zÆØÅæøå0-9_]*/);
    if (m) {
      const ord = ORD[m[0].toUpperCase()];
      if (ord) push(ord, null, m[0].length);
      else push('var', m[0], m[0].length);
      continue;
    }
    throw new UttrykkFeil(`Ukjent tegn «${c}»`, i);
  }
  t.push({ type: 'slutt', pos: s.length });
  return t;
}

/** Leser et uttrykk til et tre. Kaster UttrykkFeil med norsk melding og posisjon. */
export function lesUttrykk(tekst) {
  const t = tokens(String(tekst ?? ''));
  let i = 0;
  const se = () => t[i];
  const ta = type => (t[i].type === type ? t[i++] : null);
  const iff = () => {
    let a = imp();
    while (ta('iff')) a = { op: 'iff', a, b: imp() };
    return a;
  };
  const imp = () => {
    const a = or();
    if (ta('imp')) return { op: 'imp', a, b: imp() };
    return a;
  };
  const or = () => {
    let a = xor();
    for (;;) {
      if (ta('or')) a = { op: 'or', a, b: xor() };
      else if (ta('nor')) a = { op: 'nor', a, b: xor() };
      else return a;
    }
  };
  const xor = () => {
    let a = and();
    while (ta('xor')) a = { op: 'xor', a, b: and() };
    return a;
  };
  const and = () => {
    let a = not();
    for (;;) {
      if (ta('and')) a = { op: 'and', a, b: not() };
      else if (ta('nand')) a = { op: 'nand', a, b: not() };
      else return a;
    }
  };
  const not = () => {
    if (ta('not')) return { op: 'not', a: not() };
    let a = atom();
    while (ta('post')) a = { op: 'not', a };
    return a;
  };
  const atom = () => {
    const k = se();
    if (ta('(')) {
      const a = iff();
      if (!ta(')')) throw new UttrykkFeil('Mangler «)»', se().pos);
      return a;
    }
    if (k.type === 'var') { i++; return { op: 'var', n: k.v }; }
    if (k.type === 'const') { i++; return { op: 'const', v: k.v }; }
    if (k.type === 'slutt') throw new UttrykkFeil('Uttrykket slutter for tidlig', k.pos);
    throw new UttrykkFeil(k.type === ')' ? 'For mange «)»' : 'Mangler en variabel eller et tall her', k.pos);
  };
  if (se().type === 'slutt') throw new UttrykkFeil('Skriv et uttrykk', 0);
  const tre = iff();
  if (se().type !== 'slutt') throw new UttrykkFeil(se().type === ')' ? 'For mange «)»' : 'Mangler en operator her', se().pos);
  return tre;
}

/** Variablene i uttrykket, sortert alfabetisk (A, B, C …). */
export function variabler(tre) {
  const s = new Set();
  const g = n => {
    if (n.op === 'var') s.add(n.n);
    if (n.a) g(n.a);
    if (n.b) g(n.b);
  };
  g(tre);
  return [...s].sort((x, y) => x.localeCompare(y, 'nb'));
}

/** Regner ut treet med verdiene i env ({A: true, …}). */
export function regn(n, env) {
  switch (n.op) {
    case 'var': return !!env[n.n];
    case 'const': return n.v;
    case 'not': return !regn(n.a, env);
    case 'and': return regn(n.a, env) && regn(n.b, env);
    case 'or': return regn(n.a, env) || regn(n.b, env);
    case 'xor': return regn(n.a, env) !== regn(n.b, env);
    case 'nand': return !(regn(n.a, env) && regn(n.b, env));
    case 'nor': return !(regn(n.a, env) || regn(n.b, env));
    case 'imp': return !regn(n.a, env) || regn(n.b, env);
    case 'iff': return regn(n.a, env) === regn(n.b, env);
  }
  throw new Error('Ukjent node ' + n.op);
}

const PRI = { iff: 1, imp: 2, or: 3, nor: 3, xor: 4, and: 5, nand: 5, not: 6, var: 7, const: 7 };
const varTex = n => (n.length > 1 ? `\\mathit{${n.replace(/_/g, '\\_')}}` : n);

/**
 * Uttrykket som LaTeX (matematikkmodus, uten $).
 * stil 'logikk': ¬A, A ∧ B, A ∨ B, A ⊕ B, A → B, A ↔ B
 * stil 'boolsk': A̅ (overline), A·B, A + B, A ⊕ B
 */
export function tilLatex(n, stil = 'logikk', forelder = 0) {
  const b = stil === 'boolsk';
  const p = PRI[n.op];
  const par = s => (p < forelder ? `\\left(${s}\\right)` : s);
  const bin = (op, høyre = p + 1) => par(`${tilLatex(n.a, stil, p)} ${op} ${tilLatex(n.b, stil, høyre)}`);
  switch (n.op) {
    case 'var': return varTex(n.n);
    case 'const': return n.v ? '1' : '0';
    case 'not': return b ? `\\overline{${tilLatex(n.a, stil, 0)}}` : `\\lnot ${tilLatex(n.a, stil, p)}`;
    case 'and': return b ? par(`${tilLatex(n.a, stil, p)} \\cdot ${tilLatex(n.b, stil, p)}`) : bin('\\land', p);
    case 'or': return bin(b ? '+' : '\\lor', p);
    case 'xor': return bin('\\oplus', p);
    case 'nand': return b ? `\\overline{${tilLatex(n.a, stil, PRI.and)} \\cdot ${tilLatex(n.b, stil, PRI.and)}}` : par(`${tilLatex(n.a, stil, p)} \\uparrow ${tilLatex(n.b, stil, p + 1)}`);
    case 'nor': return b ? `\\overline{${tilLatex(n.a, stil, PRI.or)} + ${tilLatex(n.b, stil, PRI.or)}}` : par(`${tilLatex(n.a, stil, p)} \\downarrow ${tilLatex(n.b, stil, p + 1)}`);
    case 'imp': return par(`${tilLatex(n.a, stil, p + 1)} \\rightarrow ${tilLatex(n.b, stil, p)}`);
    case 'iff': return bin('\\leftrightarrow', p + 1);
  }
  return '';
}

/** Uttrykket som lesbar tekst med symboler (til visning). */
export function tilTekst(n, forelder = 0) {
  const p = PRI[n.op];
  const par = s => (p < forelder ? `(${s})` : s);
  const bin = op => par(`${tilTekst(n.a, p)} ${op} ${tilTekst(n.b, p + 1)}`);
  switch (n.op) {
    case 'var': return n.n;
    case 'const': return n.v ? '1' : '0';
    case 'not': return `¬${tilTekst(n.a, p)}`;
    case 'and': return bin('∧');
    case 'or': return bin('∨');
    case 'xor': return bin('⊕');
    case 'nand': return bin('NAND');
    case 'nor': return bin('NOR');
    case 'imp': return par(`${tilTekst(n.a, p + 1)} → ${tilTekst(n.b, p)}`);
    case 'iff': return bin('↔');
  }
  return '';
}

/** Alle kombinasjoner av n variabler, fra 00…0 til 11…1 (første variabel er mest signifikant). */
export function kombinasjoner(n) {
  const rader = [];
  for (let k = 0; k < 1 << n; k++) rader.push(Array.from({ length: n }, (_, j) => (k >> (n - 1 - j)) & 1));
  return rader;
}

/**
 * Modellen til sannhetstabellen:
 *   { variabler: ['A','B'], kolonner: [{ navn: 'Y', uttrykk: 'A AND B' } | { navn: 'Z', verdier: [0,1,1,0] }],
 *     stil: 'logikk' | 'boolsk', tekst: 'Sannhetstabell.', etikett: 'tab:…' }
 * En kolonne med uttrykk regnes ut. En kolonne uten uttrykk fylles inn for hånd (0, 1 eller 'X').
 * Returnerer { variabler, rader: [{ inn: [0,1], ut: [0|1|'X'] }], feil: [{ kolonne, melding, pos }] }.
 */
export function regnTabell(modell) {
  const vars = (modell.variabler || []).filter(Boolean);
  const feil = [];
  const trær = (modell.kolonner || []).map((k, ki) => {
    if (k.uttrykk == null || k.uttrykk === '') return null;
    try {
      const t = lesUttrykk(k.uttrykk);
      const ukjente = variabler(t).filter(v => !vars.includes(v));
      if (ukjente.length) feil.push({ kolonne: ki, melding: `Ukjent variabel: ${ukjente.join(', ')}`, pos: 0 });
      return t;
    } catch (e) {
      feil.push({ kolonne: ki, melding: e.message, pos: e.pos ?? 0 });
      return null;
    }
  });
  const rader = kombinasjoner(vars.length).map((inn, ri) => {
    const env = Object.fromEntries(vars.map((v, j) => [v, !!inn[j]]));
    const ut = (modell.kolonner || []).map((k, ki) => {
      if (trær[ki]) return regn(trær[ki], env) ? 1 : 0;
      const v = (k.verdier || [])[ri];
      return v === 1 || v === '1' ? 1 : v === 'X' || v === 'x' ? 'X' : 0;
    });
    return { inn, ut };
  });
  return { variabler: vars, rader, feil };
}

const kolTex = (k, stil) => {
  if (k.uttrykk) {
    try {
      const t = lesUttrykk(k.uttrykk);
      return k.navn ? `${varTex(k.navn)} = ${tilLatex(t, stil)}` : tilLatex(t, stil);
    } catch { /* faller tilbake til navnet */ }
  }
  return varTex(k.navn || 'Y');
};

/** Sannhetstabellen som LaTeX (table + tabular med booktabs). Uttrykkene står i toppraden. */
export function sannhetstabellLatex(modell) {
  const { variabler: vars, rader } = regnTabell(modell);
  const kol = modell.kolonner || [];
  const stil = modell.stil || 'logikk';
  const spes = `${'c'.repeat(vars.length)}|${'c'.repeat(kol.length)}`;
  const topp = [...vars.map(v => `$${varTex(v)}$`), ...kol.map(k => `$${kolTex(k, stil)}$`)].join(' & ');
  const L = [
    '\\begin{table}[ht]',
    '  \\centering',
    `  \\begin{tabular}{${spes}}`,
    '    \\toprule',
    `    ${topp} \\\\`,
    '    \\midrule',
    ...rader.map(r => `    ${[...r.inn, ...r.ut].join(' & ')} \\\\`),
    '    \\bottomrule',
    '  \\end{tabular}'
  ];
  if (modell.tekst) L.push(`  \\caption{${modell.tekst}}`);
  if (modell.etikett) L.push(`  \\label{${modell.etikett}}`);
  L.push('\\end{table}');
  return L.join('\n');
}
