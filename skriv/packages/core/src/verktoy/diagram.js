// Diagrammer og figurer: flytskjema, trær, grafer og tilstandsmaskiner, med automatisk oppsett, til TikZ.
// Modellen:
//   { art: 'flyt' | 'tre' | 'graf' | 'tilstand',
//     noder: [{ id, tekst, form?: 'start'|'prosess'|'valg'|'data'|'sirkel', x, y, start?: bool, aksept?: bool }],
//     kanter: [{ fra, til, tekst?, rettet?: bool }],
//     tekst, etikett }
// x og y er i cm, y øker nedover som på skjermen.

export const TIKZ_BIBLIOTEK = '\\usetikzlibrary{arrows.meta,shapes.geometric,shapes.misc,automata,positioning}';

export const FORMER = {
  start: 'Start/slutt',
  prosess: 'Prosess',
  valg: 'Valg',
  data: 'Inn/ut',
  sirkel: 'Sirkel'
};

const f2 = x => Number((+x).toFixed(2));
const nid = s => 'n' + String(s).replace(/[^A-Za-z0-9]/g, '');
/** Teksten i en node: $…$ beholdes, ellers escapes spesialtegn. */
export function nodeTekst(s) {
  return String(s ?? '')
    .split(/(\$[^$]*\$)/)
    .map((d, i) => (i % 2 ? d : d.replace(/\\/g, '\\textbackslash{}').replace(/([%&#_{}])/g, '\\$1').replace(/\n/g, '\\\\')))
    .join('');
}

/** Standardform for hver art. */
export const standardForm = (art, node) => node.form || (art === 'flyt' ? 'prosess' : 'sirkel');

/**
 * Automatisk oppsett i lag: lengste vei fra startnodene (uten å følge kanter bakover i sykler), og innen hvert lag
 * sortert etter gjennomsnittet til forgjengerne (to runder). Flytskjema og trær går ovenfra og ned, tilstandsmaskiner
 * fra venstre mot høyre, og grafer legges i en sirkel.
 */
export function autoOppsett(modell) {
  const noder = (modell.noder || []).map(n => ({ ...n }));
  const kanter = modell.kanter || [];
  if (!noder.length) return { ...modell, noder };
  if (modell.art === 'graf') {
    const r = Math.max(1.6, (noder.length * 1.6) / (2 * Math.PI));
    noder.forEach((n, i) => {
      const v = -Math.PI / 2 + (2 * Math.PI * i) / noder.length;
      n.x = f2(r + r * Math.cos(v));
      n.y = f2(r + r * Math.sin(v));
    });
    return { ...modell, noder };
  }
  const ider = noder.map(n => n.id);
  const ut = new Map(ider.map(i => [i, []])), inn = new Map(ider.map(i => [i, []]));
  for (const k of kanter) {
    if (!ut.has(k.fra) || !inn.has(k.til) || k.fra === k.til) continue;
    ut.get(k.fra).push(k.til);
    inn.get(k.til).push(k.fra);
  }
  // Fjern bakoverkanter (DFS fra startnodene), så lagene blir veldefinerte.
  const starter = noder.filter(n => n.start).map(n => n.id);
  const røtter = [...starter, ...ider.filter(i => !inn.get(i).length && !starter.includes(i))];
  if (!røtter.length) røtter.push(ider[0]);
  const farge = new Map(), fram = new Map(ider.map(i => [i, []]));
  const dfs = u => {
    farge.set(u, 1);
    for (const v of ut.get(u)) {
      if (farge.get(v) === 1) continue; // bakoverkant
      fram.get(u).push(v);
      if (!farge.get(v)) dfs(v);
    }
    farge.set(u, 2);
  };
  røtter.forEach(r => { if (!farge.get(r)) dfs(r); });
  ider.forEach(i => { if (!farge.get(i)) dfs(i); });
  const lag = new Map(ider.map(i => [i, 0]));
  // Lengste vei (topologisk med Kahn på framkantene)
  const grad = new Map(ider.map(i => [i, 0]));
  for (const [, vs] of fram) for (const v of vs) grad.set(v, grad.get(v) + 1);
  const kø = ider.filter(i => !grad.get(i));
  while (kø.length) {
    const u = kø.shift();
    for (const v of fram.get(u)) {
      lag.set(v, Math.max(lag.get(v), lag.get(u) + 1));
      grad.set(v, grad.get(v) - 1);
      if (!grad.get(v)) kø.push(v);
    }
  }
  const lagListe = [];
  for (const i of ider) (lagListe[lag.get(i)] ||= []).push(i);
  const pos = new Map();
  lagListe.forEach(l => l?.forEach((i, j) => pos.set(i, j)));
  for (let runde = 0; runde < 2; runde++)
    lagListe.forEach((l, d) => {
      if (!l || !d) return;
      const snitt = i => {
        const f = inn.get(i).filter(p => lag.get(p) < d);
        return f.length ? f.reduce((s, p) => s + pos.get(p), 0) / f.length : pos.get(i);
      };
      l.sort((a, b) => snitt(a) - snitt(b));
      l.forEach((i, j) => pos.set(i, j));
    });
  const bred = Math.max(...lagListe.map(l => l?.length || 0));
  const dx = modell.art === 'tilstand' ? 2.6 : 3.2, dy = modell.art === 'tilstand' ? 2 : 1.8;
  for (const n of noder) {
    const l = lagListe[lag.get(n.id)];
    const sentrert = pos.get(n.id) - (l.length - 1) / 2 + (bred - 1) / 2;
    if (modell.art === 'tilstand') { n.x = f2(lag.get(n.id) * dx); n.y = f2(sentrert * dy); }
    else { n.x = f2(sentrert * dx); n.y = f2(lag.get(n.id) * dy); }
  }
  return { ...modell, noder };
}

const STIL = {
  start: 'rounded rectangle, draw, minimum width=2.2cm, minimum height=0.8cm',
  prosess: 'rectangle, draw, minimum width=2.4cm, minimum height=0.8cm, align=center',
  valg: 'diamond, draw, aspect=2, inner sep=1pt, align=center',
  data: 'trapezium, trapezium left angle=70, trapezium right angle=110, draw, minimum height=0.8cm, align=center',
  sirkel: 'circle, draw, minimum size=0.9cm, inner sep=1pt, align=center'
};

/** Diagrammet som TikZ i en figure. Trenger TIKZ_BIBLIOTEK i preamblen. */
export function diagramLatex(modell) {
  const art = modell.art || 'flyt';
  const noder = modell.noder || [];
  const kjent = new Set(noder.map(n => n.id));
  const pil = art === 'tre' ? '' : '-{Stealth[length=2.2mm]}';
  const L = ['\\begin{figure}[ht]', '  \\centering'];
  L.push(art === 'tilstand'
    ? `  \\begin{tikzpicture}[>={Stealth[length=2.2mm]}, auto, every state/.style={draw, minimum size=0.9cm, inner sep=1pt}]`
    : `  \\begin{tikzpicture}[font=\\small]`);
  for (const n of noder) {
    const x = f2(n.x), y = f2(-n.y);
    if (art === 'tilstand') {
      const st = ['state', n.start && 'initial', n.aksept && 'accepting'].filter(Boolean).join(', ');
      L.push(`    \\node[${st}${n.start ? ', initial text={}' : ''}] (${nid(n.id)}) at (${x},${y}) {${nodeTekst(n.tekst)}};`);
    } else {
      L.push(`    \\node[${STIL[standardForm(art, n)] || STIL.prosess}] (${nid(n.id)}) at (${x},${y}) {${nodeTekst(n.tekst)}};`);
    }
  }
  const par = new Set((modell.kanter || []).map(k => k.fra + '>' + k.til));
  for (const k of modell.kanter || []) {
    if (!kjent.has(k.fra) || !kjent.has(k.til)) continue;
    const rettet = k.rettet !== false && art !== 'tre' && !(art === 'graf' && k.rettet == null);
    const etikett = k.tekst ? ` node[midway, ${art === 'tilstand' ? 'auto' : 'fill=white, inner sep=1.5pt, font=\\footnotesize'}] {${nodeTekst(k.tekst)}}` : '';
    const a = nid(k.fra), b = nid(k.til);
    if (k.fra === k.til) {
      L.push(`    \\path[->] (${a}) edge[loop above] node {${nodeTekst(k.tekst || '')}} (${a});`);
      continue;
    }
    const begge = par.has(k.til + '>' + k.fra);
    const bøy = begge ? ', bend left=18' : '';
    if (art === 'tilstand') L.push(`    \\path[->] (${a}) edge[${bøy.slice(2) || ''}]${etikett} (${b});`.replace('edge[]', 'edge'));
    else if (bøy) L.push(`    \\draw[${rettet ? pil : '-'}] (${a}) to[${bøy.slice(2)}]${etikett} (${b});`);
    else L.push(`    \\draw[${rettet ? pil : '-'}] (${a}) --${etikett} (${b});`);
  }
  L.push('  \\end{tikzpicture}');
  if (modell.tekst) L.push(`  \\caption{${modell.tekst}}`);
  if (modell.etikett) L.push(`  \\label{${modell.etikett}}`);
  L.push('\\end{figure}');
  return L.join('\n');
}
