// Tabeller: et rutenett med sammenslåing, justering og linjer, til tabular med booktabs.
// Modellen:
//   { celler: string[][], sammenslatt: [{ r, c, rs, cs }], juster: ['l'|'c'|'r', …] (per kolonne),
//     linjer: 'booktabs' | 'rutenett' | 'ingen', topprad: bool, tekst, etikett }

/** Teksten i en celle: $…$ beholdes som matematikk, resten escapes. */
export function celleTekst(s) {
  return String(s ?? '')
    .split(/(\$[^$]*\$)/)
    .map((d, i) => (i % 2 ? d : d
      .replace(/\\/g, '\\textbackslash{}')
      .replace(/([%&#_{}])/g, '\\$1')
      .replace(/~/g, '\\textasciitilde{}')
      .replace(/\^/g, '\\textasciicircum{}')))
    .join('');
}

/**
 * Leser innlimt tekst fra Excel, Numbers, Google Sheets (tabulator) eller CSV (semikolon eller komma, med «"» rundt
 * felt som har skilletegn i seg). Returnerer string[][] med like mange kolonner i hver rad.
 */
export function lesInnlimt(tekst) {
  const s = String(tekst ?? '').replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  if (!s) return [];
  const første = s.split('\n')[0];
  const skille = første.includes('\t') ? '\t' : (første.match(/;/g) || []).length >= (første.match(/,/g) || []).length && første.includes(';') ? ';' : ',';
  const rader = [];
  let rad = [], felt = '', i = 0, sitat = false;
  while (i < s.length) {
    const c = s[i];
    if (sitat) {
      if (c === '"' && s[i + 1] === '"') { felt += '"'; i += 2; continue; }
      if (c === '"') { sitat = false; i++; continue; }
      felt += c; i++; continue;
    }
    if (c === '"' && felt === '') { sitat = true; i++; continue; }
    if (c === skille) { rad.push(felt); felt = ''; i++; continue; }
    if (c === '\n') { rad.push(felt); rader.push(rad); rad = []; felt = ''; i++; continue; }
    felt += c; i++;
  }
  rad.push(felt);
  rader.push(rad);
  const bredde = Math.max(...rader.map(r => r.length));
  return rader.map(r => [...r.map(x => x.trim()), ...Array(bredde - r.length).fill('')]);
}

/** Hvilken sammenslåing (om noen) som starter i eller dekker ruten. */
export function slåttSammen(modell, r, c) {
  for (const s of modell.sammenslatt || [])
    if (r >= s.r && r < s.r + (s.rs || 1) && c >= s.c && c < s.c + (s.cs || 1)) return { ...s, start: s.r === r && s.c === c };
  return null;
}

/** Trenger tabellen multirow-pakken? */
export const trengerMultirow = modell => (modell.sammenslatt || []).some(s => (s.rs || 1) > 1);

/** Tabellen som LaTeX. */
export function tabellLatex(modell) {
  const celler = modell.celler || [[]];
  const nk = Math.max(1, ...celler.map(r => r.length));
  const juster = Array.from({ length: nk }, (_, c) => (['l', 'c', 'r'].includes(modell.juster?.[c]) ? modell.juster[c] : 'l'));
  const linjer = modell.linjer || 'booktabs';
  const rute = linjer === 'rutenett';
  const spes = rute ? `|${juster.join('|')}|` : juster.join('');
  const L = ['\\begin{table}[ht]', '  \\centering', `  \\begin{tabular}{${spes}}`];
  const topp = linjer === 'booktabs' ? '\\toprule' : rute ? '\\hline' : null;
  const midt = linjer === 'booktabs' ? '\\midrule' : rute ? '\\hline' : null;
  const bunn = linjer === 'booktabs' ? '\\bottomrule' : rute ? '\\hline' : null;
  if (topp) L.push('    ' + topp);
  celler.forEach((rad, r) => {
    const deler = [];
    let c = 0;
    const delvis = []; // kolonner som dekkes av en multirow fra raden over (til \cline)
    while (c < nk) {
      const s = slåttSammen(modell, r, c);
      if (s && !s.start) {
        const cs = s.cs || 1;
        // Ruten under starten av en multirow: tom celle (eller tom multicolumn) så kolonnene stemmer
        if (s.c === c) deler.push(cs > 1 ? `\\multicolumn{${cs}}{${rute ? (c === 0 ? '|' : '') + 'c|' : 'c'}}{}` : '');
        if (s.c === c) delvis.push(...Array.from({ length: cs }, (_, k) => c + k));
        c += s.c === c ? cs : 1;
        continue;
      }
      let tekst = celleTekst(rad[c]);
      if (modell.topprad && r === 0 && tekst) tekst = `\\textbf{${tekst}}`;
      if (s) {
        const rs = s.rs || 1, cs = s.cs || 1;
        if (rs > 1) tekst = `\\multirow{${rs}}{*}{${tekst}}`;
        if (cs > 1) tekst = `\\multicolumn{${cs}}{${rute ? (c === 0 ? '|' : '') + 'c|' : 'c'}}{${tekst}}`;
        deler.push(tekst);
        c += cs;
      } else {
        deler.push(tekst);
        c++;
      }
    }
    let slutt = ' \\\\';
    if (r === 0 && modell.topprad && midt) slutt += ' ' + midt;
    else if (rute && r < celler.length - 1) {
      // Under en multirow tegnes bare linjene i kolonnene som ikke fortsetter ned
      const fortsetter = new Set();
      for (const s of modell.sammenslatt || []) if ((s.rs || 1) > 1 && r >= s.r && r < s.r + s.rs - 1) for (let k = 0; k < (s.cs || 1); k++) fortsetter.add(s.c + k);
      if (!fortsetter.size) slutt += ' \\hline';
      else {
        const ok = [...Array(nk).keys()].filter(k => !fortsetter.has(k));
        const biter = [];
        for (const k of ok) {
          const sist = biter[biter.length - 1];
          if (sist && sist[1] === k) sist[1] = k + 1; else biter.push([k + 1, k + 1]);
        }
        slutt += ' ' + biter.map(([a, b]) => `\\cline{${a}-${b}}`).join('');
      }
    }
    L.push(`    ${deler.join(' & ')}${slutt}`);
  });
  if (bunn) L.push('    ' + bunn);
  L.push('  \\end{tabular}');
  if (modell.tekst) L.push(`  \\caption{${modell.tekst}}`);
  if (modell.etikett) L.push(`  \\label{${modell.etikett}}`);
  L.push('\\end{table}');
  return L.join('\n');
}
