// Logiske kretser: porter, innganger og utganger med koblinger, til circuitikz (logiske porter).
// Modellen:
//   { elementer: [{ id, type: 'inn'|'ut'|'and'|'or'|'not'|'nand'|'nor'|'xor'|'xnor', x, y, navn? }],
//     koblinger: [{ fra: id, til: id, pinne: 1|2 }],   (fra = utgangen til et element, til = inngang nr. pinne)
//     tekst, etikett }
// x og y er i rutenettenheter (1 = 1 cm i LaTeX), y øker nedover som på skjermen.
import { lesUttrykk, variabler as uttrykkVariabler } from './logikk.js';

export const PORTER = {
  and: { navn: 'AND', inn: 2, tikz: 'and port' },
  or: { navn: 'OR', inn: 2, tikz: 'or port' },
  not: { navn: 'NOT', inn: 1, tikz: 'not port' },
  nand: { navn: 'NAND', inn: 2, tikz: 'nand port' },
  nor: { navn: 'NOR', inn: 2, tikz: 'nor port' },
  xor: { navn: 'XOR', inn: 2, tikz: 'xor port' },
  xnor: { navn: 'XNOR', inn: 2, tikz: 'xnor port' }
};

export const antallInn = type => (type === 'inn' ? 0 : type === 'ut' ? 1 : PORTER[type]?.inn ?? 0);

const id = s => String(s).replace(/[^A-Za-z0-9]/g, '');
const f2 = x => Number((+x).toFixed(2));
const navnTex = v => (v && v.length > 1 && !/[\\{}^_]/.test(v) ? `\\mathit{${v}}` : v || '');

/** Hvor ledningen starter (utgangen) og slutter (inngangen), som TikZ-koordinater. */
function utPunkt(e) {
  if (e.type === 'inn') return `(${id(e.id)}.east)`;
  return `(${id(e.id)}.out)`;
}
function innPunkt(e, pinne) {
  if (e.type === 'ut') return `(${id(e.id)}.west)`;
  if (e.type === 'not') return `(${id(e.id)}.in)`;
  return `(${id(e.id)}.in ${pinne || 1})`;
}

/** Kretsen som circuitikz-kode i en figure. */
export function kretsLatex(modell) {
  const el = modell.elementer || [];
  const etter = new Map(el.map(e => [e.id, e]));
  const L = ['\\begin{figure}[ht]', '  \\centering', '  \\begin{circuitikz}'];
  for (const e of el) {
    const x = f2(e.x), y = f2(-e.y);
    if (e.type === 'inn') L.push(`    \\node[anchor=east] (${id(e.id)}) at (${x},${y}) {$${navnTex(e.navn)}$};`);
    else if (e.type === 'ut') L.push(`    \\node[anchor=west] (${id(e.id)}) at (${x},${y}) {$${navnTex(e.navn)}$};`);
    else if (PORTER[e.type]) L.push(`    \\draw (${x},${y}) node[${PORTER[e.type].tikz}] (${id(e.id)}) {};`);
  }
  for (const k of modell.koblinger || []) {
    const a = etter.get(k.fra), b = etter.get(k.til);
    if (!a || !b) continue;
    // Ut til høyre et lite stykke, så loddrett, så vannrett inn i pinnen.
    const ax = a.type === 'inn' ? a.x : a.x + 0.6, bx = b.type === 'ut' ? b.x : b.x - 1;
    const midt = f2(Math.max(0.3, (bx - ax) / 2));
    L.push(`    \\draw ${utPunkt(a)} -- ++(${midt},0) |- ${innPunkt(b, k.pinne)};`);
  }
  L.push('  \\end{circuitikz}');
  if (modell.tekst) L.push(`  \\caption{${modell.tekst}}`);
  if (modell.etikett) L.push(`  \\label{${modell.etikett}}`);
  L.push('\\end{figure}');
  return L.join('\n');
}

/** Uttrykket for hver utgang (rekursivt gjennom koblingene), som tre i samme format som logikk.js. */
export function kretsUttrykk(modell) {
  const el = new Map((modell.elementer || []).map(e => [e.id, e]));
  const inn = new Map();
  for (const k of modell.koblinger || []) inn.set(k.til + ':' + (k.pinne || 1), k.fra);
  const tre = (eid, sett = new Set()) => {
    const e = el.get(eid);
    if (!e) return { op: 'const', v: false };
    if (sett.has(eid)) throw new Error('Kretsen har en sløyfe');
    const s2 = new Set(sett).add(eid);
    if (e.type === 'inn') return { op: 'var', n: e.navn || e.id };
    const a = inn.has(eid + ':1') ? tre(inn.get(eid + ':1'), s2) : { op: 'const', v: false };
    if (e.type === 'ut') return a;
    if (e.type === 'not') return { op: 'not', a };
    const b = inn.has(eid + ':2') ? tre(inn.get(eid + ':2'), s2) : { op: 'const', v: false };
    if (e.type === 'xnor') return { op: 'not', a: { op: 'xor', a, b } };
    return { op: e.type, a, b };
  };
  return (modell.elementer || []).filter(e => e.type === 'ut').map(e => ({ navn: e.navn, tre: tre(e.id) }));
}

/**
 * Lager en krets fra et uttrykk (f.eks. «(A AND B) OR NOT C»): innganger til venstre, porter i lag etter dybden.
 * Implikasjon og ekvivalens skrives om til OR/NOT og XNOR.
 */
export function kretsFraUttrykk(tekst, utNavn = 'Y') {
  let t = lesUttrykk(tekst);
  const omskriv = n => {
    if (n.op === 'imp') return { op: 'or', a: { op: 'not', a: omskriv(n.a) }, b: omskriv(n.b) };
    if (n.op === 'iff') return { op: 'xnor', a: omskriv(n.a), b: omskriv(n.b) };
    return { ...n, ...(n.a ? { a: omskriv(n.a) } : {}), ...(n.b ? { b: omskriv(n.b) } : {}) };
  };
  t = omskriv(t);
  const vars = uttrykkVariabler(t);
  const elementer = [], koblinger = [];
  let nr = 0;
  const dybde = n => (n.op === 'var' || n.op === 'const' ? 0 : 1 + Math.max(dybde(n.a), n.b ? dybde(n.b) : 0));
  const maks = dybde(t);
  const innId = Object.fromEntries(vars.map((v, i) => [v, 'i' + i]));
  vars.forEach((v, i) => elementer.push({ id: 'i' + i, type: 'inn', navn: v, x: 0, y: i * 1.5 }));
  const perLag = {};
  const lag = (n, d) => {
    if (n.op === 'var') return innId[n.n];
    if (n.op === 'const') {
      const cid = 'k' + nr++;
      elementer.push({ id: cid, type: 'inn', navn: n.v ? '1' : '0', x: 0, y: (vars.length + nr) * 1.5 });
      return cid;
    }
    const a = lag(n.a, d - 1), b = n.b ? lag(n.b, d - 1) : null;
    const gid = 'g' + nr++;
    perLag[d] = (perLag[d] || 0) + 1;
    const ya = elementer.find(e => e.id === a).y, yb = b ? elementer.find(e => e.id === b).y : ya;
    elementer.push({ id: gid, type: n.op, x: 2.5 + d * 3, y: (ya + yb) / 2 });
    koblinger.push({ fra: a, til: gid, pinne: 1 });
    if (b) koblinger.push({ fra: b, til: gid, pinne: 2 });
    return gid;
  };
  const rot = lag(t, maks - 1);
  // Porter i samme kolonne skal ikke ligge oppå hverandre.
  const kolonner = new Map();
  for (const e of elementer) if (PORTER[e.type]) (kolonner.get(e.x) || kolonner.set(e.x, []).get(e.x)).push(e);
  for (const k of kolonner.values()) {
    k.sort((a, b) => a.y - b.y);
    for (let i = 1; i < k.length; i++) if (k[i].y - k[i - 1].y < 1.6) k[i].y = k[i - 1].y + 1.6;
  }
  const r = elementer.find(e => e.id === rot);
  elementer.push({ id: 'u0', type: 'ut', navn: utNavn, x: r.x + 2, y: r.y });
  koblinger.push({ fra: rot, til: 'u0', pinne: 1 });
  return { elementer, koblinger };
}
