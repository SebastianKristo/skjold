import { describe, it, expect } from 'vitest';
import {
  lesUttrykk, regn, variabler, tilLatex, regnTabell, sannhetstabellLatex, UttrykkFeil,
  gray, oppsett, minterm, rute, minimer, forenklet, løkkeRuter, karnaughLatex, primimplikanter, dekker,
  kretsLatex, kretsUttrykk, kretsFraUttrykk,
  autoOppsett, diagramLatex, TIKZ_BIBLIOTEK,
  lesFunksjon, regnFunksjon, tilPgf, plottLatex,
  lesInnlimt, tabellLatex, celleTekst,
  lagMerke, lesMerke, verktøyBlokk, pakkerFor, medPakker, kjemiLatex, enhetLatex, VERKTØY
} from '../src/verktoy/index.js';
import { docCode, parseDoc, DEF_SET } from '../src/index.js';

const begin = s => (s.match(/\\begin\{/g) || []).length;
const end = s => (s.match(/\\end\{/g) || []).length;
const balansert = s => {
  let d = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\') { i++; continue; }
    if (s[i] === '{') d++;
    if (s[i] === '}') d--;
    if (d < 0) return false;
  }
  return d === 0;
};

describe('logiske uttrykk', () => {
  it('leser operatorene med riktig presedens', () => {
    const t = lesUttrykk('A OR B AND NOT C');
    expect(t.op).toBe('or');
    expect(t.b.op).toBe('and');
    expect(t.b.b.op).toBe('not');
  });
  it('symboler og ord gir samme resultat', () => {
    const a = lesUttrykk('A ∧ ¬B → C ↔ D ⊕ A');
    const b = lesUttrykk("A AND B' -> C <-> D XOR A");
    for (let k = 0; k < 16; k++) {
      const env = { A: !!(k & 8), B: !!(k & 4), C: !!(k & 2), D: !!(k & 1) };
      expect(regn(a, env)).toBe(regn(b, env));
    }
  });
  it('implikasjon er høyreassosiativ og bare usann når 1 → 0', () => {
    const t = lesUttrykk('A -> B');
    expect([[0, 0], [0, 1], [1, 0], [1, 1]].map(([a, b]) => regn(t, { A: !!a, B: !!b }))).toEqual([true, true, false, true]);
    expect(lesUttrykk('A -> B -> C').b.op).toBe('imp');
  });
  it('variablene sorteres', () => {
    expect(variabler(lesUttrykk('C & A | B & A'))).toEqual(['A', 'B', 'C']);
  });
  it('gir norske feilmeldinger med posisjon', () => {
    expect(() => lesUttrykk('A AND (B')).toThrow(UttrykkFeil);
    try { lesUttrykk('A $ B'); } catch (e) { expect(e.message).toContain('Ukjent tegn'); expect(e.pos).toBe(2); }
    expect(() => lesUttrykk('')).toThrow('Skriv et uttrykk');
  });
  it('LaTeX i logikk- og boolsk stil', () => {
    expect(tilLatex(lesUttrykk('A & !B'))).toBe('A \\land \\lnot B');
    expect(tilLatex(lesUttrykk('(A | B) & C'), 'boolsk')).toBe('\\left(A + B\\right) \\cdot C');
    expect(tilLatex(lesUttrykk("A'"), 'boolsk')).toBe('\\overline{A}');
  });
});

describe('sannhetstabell', () => {
  const modell = { variabler: ['A', 'B'], kolonner: [{ navn: 'Y', uttrykk: 'A XOR B' }, { navn: 'Z', verdier: [1, 0, 'X', 1] }], tekst: 'XOR.', etikett: 'tab:xor' };
  it('regner ut uttrykk og tar med verdier fylt inn for hånd', () => {
    const { rader, feil } = regnTabell(modell);
    expect(feil).toEqual([]);
    expect(rader.map(r => r.ut)).toEqual([[0, 1], [1, 0], [1, 'X'], [0, 1]]);
  });
  it('sier fra om ukjente variabler', () => {
    expect(regnTabell({ variabler: ['A'], kolonner: [{ uttrykk: 'A & Q' }] }).feil[0].melding).toContain('Q');
  });
  it('lager en balansert tabular med booktabs', () => {
    const tex = sannhetstabellLatex(modell);
    expect(tex).toContain('\\begin{tabular}{cc|cc}');
    expect(tex).toContain('$Y = A \\oplus B$');
    expect(tex).toContain('1 & 0 & 1 & X \\\\');
    expect(tex).toContain('\\label{tab:xor}');
    expect(begin(tex)).toBe(end(tex));
    expect(balansert(tex)).toBe(true);
  });
});

describe('Karnaugh: Gray-kode og oppsett', () => {
  it('Gray-kode endrer én bit om gangen, også rundt', () => {
    for (const n of [1, 2, 3]) {
      const g = gray(n);
      expect(new Set(g).size).toBe(1 << n);
      g.forEach((s, i) => {
        const t = g[(i + 1) % g.length];
        expect([...s].filter((c, j) => c !== t[j]).length).toBe(1);
      });
    }
    expect(gray(2)).toEqual(['00', '01', '11', '10']);
  });
  it.each([2, 3, 4, 5, 6])('%i variabler: hver minterm har nøyaktig én rute', n => {
    const o = oppsett(n);
    const sett = new Set();
    for (let k = 0; k < o.kart; k++)
      for (let r = 0; r < o.rader; r++)
        for (let c = 0; c < o.kolonner; c++) {
          const m = minterm(n, k, r, c);
          sett.add(m);
          expect(rute(n, m)).toEqual({ k, r, c });
        }
    expect(sett.size).toBe(1 << n);
  });
  it('avviser 1 og 7 variabler', () => {
    expect(() => oppsett(1)).toThrow();
    expect(() => oppsett(7)).toThrow();
  });
});

// Sjekker at det forenklede uttrykket er likt funksjonen i alle ruter som ikke er «likegyldig».
function sjekk(n, ener, lg, form) {
  const res = minimer(n, ener, lg, form);
  const vars = 'ABCDEF'.slice(0, n).split('');
  const { tekst } = forenklet(vars, res);
  const tre = lesUttrykk(tekst.replace(/·/g, '&'));
  for (let m = 0; m < 1 << n; m++) {
    if (lg.includes(m)) continue;
    const env = Object.fromEntries(vars.map((v, j) => [v, !!(m & (1 << (n - 1 - j)))]));
    expect(regn(tre, env)).toBe(ener.includes(m));
  }
  return { res, tekst };
}

describe('Karnaugh: minimering', () => {
  it('klassisk eksempel med 4 variabler', () => {
    // f = Σm(0,1,2,5,6,7,8,9,10,14)  →  B'C' + CD' + A'BD  (B'D' er overflødig)
    const { res, tekst } = sjekk(4, [0, 1, 2, 5, 6, 7, 8, 9, 10, 14], [], 'sop');
    expect(res.ledd.length).toBe(3);
    expect(tekst).toBe("B'·C' + C·D' + A'·B·D");
  });
  it('bruker «likegyldig» for å lage større løkker', () => {
    // f = Σm(1,3,7,11,15) + d(0,2,5)  →  CD + A'B'  (eller A'D + CD)
    const { res } = sjekk(4, [1, 3, 7, 11, 15], [0, 2, 5], 'sop');
    expect(res.ledd.length).toBe(2);
    expect(res.ledd.every(l => dekker(4, l).length === 4)).toBe(true);
  });
  it('hjørnene henger sammen (løkke rundt kanten)', () => {
    const { res, tekst } = sjekk(4, [0, 2, 8, 10], [], 'sop');
    expect(res.ledd.length).toBe(1);
    expect(tekst).toBe("B'·D'");
    const biter = løkkeRuter(4, res.ledd[0].celler);
    expect(biter.length).toBe(4);
    expect(biter.every(b => b.r0 === b.r1 && b.c0 === b.c1)).toBe(true);
  });
  it('produkt av summer (POS)', () => {
    const { res, tekst } = sjekk(3, [1, 3, 5, 6, 7], [], 'pos');
    expect(res.form).toBe('pos');
    expect(tekst).toContain('(');
  });
  it('konstante funksjoner', () => {
    expect(forenklet(['A', 'B'], minimer(2, [], [])).tekst).toBe('0');
    expect(forenklet(['A', 'B'], minimer(2, [0, 1, 2, 3], [])).tekst).toBe('1');
    expect(forenklet(['A', 'B'], minimer(2, [0, 1], [2, 3])).tekst).toBe('1');
  });
  it('XOR kan ikke forenkles', () => {
    const { res } = sjekk(3, [1, 2, 4, 7], [], 'sop');
    expect(res.ledd.length).toBe(4);
  });
  it.each([5, 6])('tilfeldige funksjoner med %i variabler gir riktige uttrykk', n => {
    let frø = 7 + n;
    const tilf = () => ((frø = (frø * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let runde = 0; runde < 6; runde++) {
      const ener = [], lg = [];
      for (let m = 0; m < 1 << n; m++) {
        const r = tilf();
        if (r < 0.4) ener.push(m); else if (r < 0.5) lg.push(m);
      }
      sjekk(n, ener, lg, 'sop');
      sjekk(n, ener, lg, 'pos');
    }
  });
  it('primimplikantene dekker alle enerne', () => {
    const p = primimplikanter(3, [0, 1, 2, 5, 6, 7]);
    const alle = new Set(p.flatMap(l => dekker(3, l)));
    for (const m of [0, 1, 2, 5, 6, 7]) expect(alle.has(m)).toBe(true);
  });
});

describe('Karnaugh: LaTeX', () => {
  it.each([2, 3, 4, 5, 6])('%i variabler gir balansert TikZ', n => {
    const vars = 'ABCDEF'.slice(0, n).split('');
    const verdier = { 0: 1, 1: 1, 3: 'X' };
    const tex = karnaughLatex({ variabler: vars, verdier, tekst: 'Kart.', etikett: 'fig:k' });
    expect(tex).toContain('\\begin{tikzpicture}');
    expect(tex).toContain('very thick');
    expect(tex).toContain('$Y = ');
    expect(begin(tex)).toBe(end(tex));
    expect(balansert(tex)).toBe(true);
  });
});

describe('logiske kretser', () => {
  const krets = {
    elementer: [
      { id: 'a', type: 'inn', navn: 'A', x: 0, y: 0 },
      { id: 'b', type: 'inn', navn: 'B', x: 0, y: 2 },
      { id: 'g', type: 'nand', x: 3, y: 1 },
      { id: 'n', type: 'not', x: 6, y: 1 },
      { id: 'y', type: 'ut', navn: 'Y', x: 8, y: 1 }
    ],
    koblinger: [{ fra: 'a', til: 'g', pinne: 1 }, { fra: 'b', til: 'g', pinne: 2 }, { fra: 'g', til: 'n' }, { fra: 'n', til: 'y' }]
  };
  it('lager circuitikz med porter og ledninger', () => {
    const tex = kretsLatex(krets);
    expect(tex).toContain('node[nand port] (g)');
    expect(tex).toContain('node[not port] (n)');
    expect(tex).toContain('(g.in 2)');
    expect(tex).toContain('(n.in)');
    expect(begin(tex)).toBe(end(tex));
    expect(balansert(tex)).toBe(true);
  });
  it('finner uttrykket for utgangen (NOT NAND = AND)', () => {
    const [{ navn, tre }] = kretsUttrykk(krets);
    expect(navn).toBe('Y');
    for (const [a, b] of [[0, 0], [0, 1], [1, 0], [1, 1]]) expect(regn(tre, { A: !!a, B: !!b })).toBe(!!(a && b));
  });
  it('lager krets fra uttrykk, med samme sannhetsverdier', () => {
    const k = kretsFraUttrykk('(A AND B) OR NOT C -> A');
    const [{ tre }] = kretsUttrykk(k);
    const fasit = lesUttrykk('(A AND B) OR NOT C -> A');
    for (let m = 0; m < 8; m++) {
      const env = { A: !!(m & 4), B: !!(m & 2), C: !!(m & 1) };
      expect(regn(tre, env)).toBe(regn(fasit, env));
    }
    const porter = k.elementer.filter(e => !['inn', 'ut'].includes(e.type));
    const plass = new Set(porter.map(p => p.x + ':' + p.y));
    expect(plass.size).toBe(porter.length);
  });
});

describe('diagrammer', () => {
  const flyt = {
    art: 'flyt',
    noder: [{ id: 's', tekst: 'Start', form: 'start' }, { id: 'v', tekst: 'x > 0?', form: 'valg' }, { id: 'a', tekst: 'Skriv $x$' }, { id: 'b', tekst: '50 % av x' }],
    kanter: [{ fra: 's', til: 'v' }, { fra: 'v', til: 'a', tekst: 'Ja' }, { fra: 'v', til: 'b', tekst: 'Nei' }, { fra: 'b', til: 'v' }]
  };
  it('automatisk oppsett gir lag ovenfra og ned', () => {
    const m = autoOppsett(flyt);
    const y = Object.fromEntries(m.noder.map(n => [n.id, n.y]));
    expect(y.s).toBeLessThan(y.v);
    expect(y.v).toBeLessThan(y.a);
    expect(new Set(m.noder.map(n => n.x + ':' + n.y)).size).toBe(4);
  });
  it('tilstandsmaskin fra venstre mot høyre med start- og sluttilstand', () => {
    const m = autoOppsett({ art: 'tilstand', noder: [{ id: 'q0', tekst: '$q_0$', start: true }, { id: 'q1', tekst: '$q_1$', aksept: true }], kanter: [{ fra: 'q0', til: 'q1', tekst: '1' }, { fra: 'q1', til: 'q1', tekst: '0' }, { fra: 'q1', til: 'q0', tekst: '1' }] });
    expect(m.noder[0].x).toBeLessThan(m.noder[1].x);
    const tex = diagramLatex(m);
    expect(tex).toContain('state, initial');
    expect(tex).toContain('accepting');
    expect(tex).toContain('loop above');
    expect(tex).toContain('bend left');
    expect(balansert(tex)).toBe(true);
  });
  it('graf i sirkel, og spesialtegn escapes', () => {
    const tex = diagramLatex(autoOppsett(flyt));
    expect(tex).toContain('50 \\% av x');
    expect(tex).toContain('Skriv $x$');
    expect(tex).toContain('diamond');
    expect(begin(tex)).toBe(end(tex));
    expect(balansert(tex)).toBe(true);
    const g = autoOppsett({ art: 'graf', noder: [{ id: 1 }, { id: 2 }, { id: 3 }], kanter: [] });
    expect(new Set(g.noder.map(n => n.x + ':' + n.y)).size).toBe(3);
  });
  it('trenger TikZ-bibliotekene', () => {
    expect(pakkerFor('diagram')).toEqual([TIKZ_BIBLIOTEK]);
  });
});

describe('funksjonsplott', () => {
  it('leser underforstått ganging og funksjoner', () => {
    const t = lesFunksjon('2x^2 - 3sin(x) + e^(-x)');
    expect(regnFunksjon(t, 0)).toBeCloseTo(1);
    expect(regnFunksjon(lesFunksjon('(x+1)(x-1)'), 3)).toBe(8);
    expect(regnFunksjon(lesFunksjon('2pi'), 0)).toBeCloseTo(2 * Math.PI);
    expect(regnFunksjon(lesFunksjon('0,5x'), 4)).toBe(2);
  });
  it('trigonometri i grader for pgfplots', () => {
    expect(tilPgf(lesFunksjon('sin(2x)'))).toBe('sin(deg(2*x))');
    expect(tilPgf(lesFunksjon('log(x)'))).toBe('log10(x)');
    expect(tilPgf(lesFunksjon('-x^2'))).toBe('-x^2');
    expect(tilPgf(lesFunksjon('(x+1)^2'))).toBe('(x + 1)^2');
  });
  it('feil gir norske meldinger', () => {
    expect(() => lesFunksjon('foo(x)')).toThrow('Ukjent navn');
    expect(() => lesFunksjon('sin(x')).toThrow('Mangler «)»');
  });
  it('lager pgfplots-figur', () => {
    const tex = plottLatex({ funksjoner: [{ uttrykk: 'x^2', navn: 'f(x)' }, { uttrykk: 'cos(x)' }], xmin: -3, xmax: 3, rutenett: true, forklaring: true, tekst: 'Plott.' });
    expect(tex).toContain('\\begin{axis}[xmin=-3, xmax=3');
    expect(tex).toContain('{cos(deg(x))}');
    expect(tex).toContain('\\addlegendentry{$f(x) = x^{2}$}');
    expect(tex).toContain('grid=major');
    expect(begin(tex)).toBe(end(tex));
    expect(balansert(tex)).toBe(true);
  });
});

describe('tabeller', () => {
  it('leser innliming fra Excel (tabulator) og CSV med anførselstegn', () => {
    expect(lesInnlimt('a\tb\n1\t2\n')).toEqual([['a', 'b'], ['1', '2']]);
    expect(lesInnlimt('navn;verdi\n"Ohm; R";3,3')).toEqual([['navn', 'verdi'], ['Ohm; R', '3,3']]);
    expect(lesInnlimt('a,b,c\n1,"2,5"')).toEqual([['a', 'b', 'c'], ['1', '2,5', '']]);
  });
  it('escaper spesialtegn, men ikke matematikk', () => {
    expect(celleTekst('50 % & $x_1$')).toBe('50 \\% \\& $x_1$');
  });
  it('booktabs med topprad og justering', () => {
    const tex = tabellLatex({ celler: [['Navn', 'Verdi'], ['R', '10']], juster: ['l', 'r'], topprad: true, linjer: 'booktabs', tekst: 'T.' });
    expect(tex).toContain('\\begin{tabular}{lr}');
    expect(tex).toContain('\\textbf{Navn} & \\textbf{Verdi} \\\\ \\midrule');
    expect(tex).toContain('\\bottomrule');
    expect(balansert(tex)).toBe(true);
  });
  it('sammenslåing med multicolumn og multirow i rutenett', () => {
    const m = {
      celler: [['Måling', '', 'Merknad'], ['U', 'I', 'ok'], ['1', '2', '']],
      sammenslatt: [{ r: 0, c: 0, rs: 1, cs: 2 }, { r: 1, c: 2, rs: 2, cs: 1 }],
      linjer: 'rutenett'
    };
    const tex = tabellLatex(m);
    expect(tex).toContain('\\multicolumn{2}{|c|}{Måling} & Merknad');
    expect(tex).toContain('\\multirow{2}{*}{ok}');
    expect(tex).toContain('\\cline{1-2}');
    // Hver rad har like mange kolonner (multicolumn teller som cs)
    const rader = tex.split('\n').filter(l => l.includes('\\\\'));
    for (const r of rader) {
      const celler = r.split(' \\\\')[0].split(' & ');
      const n = celler.reduce((s, c) => s + (+(c.match(/\\multicolumn\{(\d+)\}/) || [0, 1])[1]), 0);
      expect(n).toBe(3);
    }
    expect(pakkerFor('tabell', m)).toEqual(['\\usepackage{multirow}']);
  });
});

describe('modellen i kommentarlinjen', () => {
  it('kan leses tilbake, også med æøå', () => {
    const modell = { variabler: ['A', 'B'], kolonner: [{ navn: 'Ø', uttrykk: 'A & B' }], tekst: 'Æ «ø» å' };
    const blokk = verktøyBlokk('sannhet', modell);
    expect(blokk.split('\n')[0]).toBe(lagMerke('sannhet', modell));
    expect(lesMerke(blokk)).toEqual({ art: 'sannhet', modell });
    expect(lesMerke('\\begin{table}')).toBeNull();
    expect(lesMerke('% skriv-verktoy: sannhet !!!')).toBeNull();
  });
  it('overlever en rundtur gjennom dokumentet (docCode → parseDoc)', () => {
    const modell = { variabler: ['A', 'B', 'C'], verdier: { 1: 1, 3: 1, 7: 'X' } };
    const doc = { id: 'd', title: 'T', authors: 'A', group: '', folder: '', pre: [], blocks: [{ id: 'b1', type: 'raw', src: verktøyBlokk('karnaugh', modell) }] };
    const tex = docCode(doc, DEF_SET).map(l => l.s).join('\n');
    const r = parseDoc(tex, doc, DEF_SET);
    const raw = (r.blocks || []).find(b => b.type === 'raw' && lesMerke(b.src));
    expect(raw).toBeTruthy();
    expect(lesMerke(raw.src).modell).toEqual(modell);
  });
  it('pakker legges til én gang', () => {
    expect(medPakker(['\\usepackage{x}'], ['\\usepackage{x}', '\\usepackage[version=4]{mhchem}'])).toEqual(['\\usepackage{x}', '\\usepackage[version=4]{mhchem}']);
  });
  it('kjemi og enheter', () => {
    expect(kjemiLatex({ formel: '2H2 + O2 -> 2H2O' })).toContain('\\ce{2H2 + O2 -> 2H2O}');
    expect(enhetLatex({ tall: '9,81', enhet: '\\metre\\per\\second\\squared' })).toBe('\\qty{9.81}{\\metre\\per\\second\\squared}');
    expect(pakkerFor('kjemi')).toEqual(['\\usepackage[version=4]{mhchem}']);
  });
  it('alle verktøyene har navn og beskrivelse', () => {
    expect(VERKTØY.length).toBeGreaterThanOrEqual(7);
    for (const v of VERKTØY) expect(v.navn && v.om && v.art).toBeTruthy();
  });
});
