// Kompilerer alle eksempeldokumentene fra prototypen med latexmk og feiler ved første feil.
import { makeDocs, docCode, DEF_SET } from '../packages/core/src/index.js';
import { compileTex } from '../apps/server/src/compile.js';
import { verktøyBlokk, pakkerFor, medPakker, autoOppsett, kretsFraUttrykk } from '../packages/core/src/verktoy/index.js';

// Ett dokument med noe fra hvert visuelt verktøy (Sett inn → verktøyene), så koden de lager faktisk kompilerer.
function verktøyDok() {
  const deler = [
    ['sannhet', { variabler: ['A', 'B', 'C'], kolonner: [{ navn: 'Y', uttrykk: '(A AND B) OR NOT C' }, { navn: 'Z', uttrykk: 'A -> B <-> C' }], stil: 'boolsk', tekst: 'Sannhetstabell.' }],
    ...[2, 3, 4, 5, 6].map(n => ['karnaugh', { variabler: 'ABCDEF'.slice(0, n).split(''), verdier: { 0: 1, 2: 1, 3: 'X', [(1 << n) - 2]: 1, [(1 << n) - 1]: 1 }, tekst: `Karnaugh-diagram med ${n} variabler.` }]),
    ['karnaugh', { variabler: ['A', 'B', 'C', 'D'], verdier: { 0: 1, 2: 1, 8: 1, 10: 1, 5: 1, 7: 1 }, form: 'pos', tekst: 'Produkt av summer.' }],
    ['krets', { ...kretsFraUttrykk('(A AND B) OR NOT C XOR D'), tekst: 'Logisk krets.' }],
    ['krets', { elementer: [{ id: 'a', type: 'inn', navn: 'A', x: 0, y: 0 }, { id: 'b', type: 'inn', navn: 'B', x: 0, y: 2 }, { id: 'g', type: 'nor', x: 3, y: 1 }, { id: 'h', type: 'xnor', x: 6, y: 1.5 }, { id: 'y', type: 'ut', navn: 'Y', x: 8, y: 1.5 }], koblinger: [{ fra: 'a', til: 'g', pinne: 1 }, { fra: 'b', til: 'g', pinne: 2 }, { fra: 'g', til: 'h', pinne: 1 }, { fra: 'b', til: 'h', pinne: 2 }, { fra: 'h', til: 'y' }] }],
    ['diagram', autoOppsett({ art: 'flyt', noder: [{ id: 's', tekst: 'Start', form: 'start' }, { id: 'l', tekst: 'Les $x$', form: 'data' }, { id: 'v', tekst: '$x > 0$?', form: 'valg' }, { id: 'a', tekst: '50 % av x' }, { id: 'e', tekst: 'Slutt', form: 'start' }], kanter: [{ fra: 's', til: 'l' }, { fra: 'l', til: 'v' }, { fra: 'v', til: 'a', tekst: 'Ja' }, { fra: 'v', til: 'e', tekst: 'Nei' }, { fra: 'a', til: 'l' }], tekst: 'Flytskjema.' })],
    ['diagram', autoOppsett({ art: 'tre', noder: ['R', 'V', 'H', 'VV', 'VH'].map(id => ({ id, tekst: id })), kanter: [{ fra: 'R', til: 'V' }, { fra: 'R', til: 'H' }, { fra: 'V', til: 'VV' }, { fra: 'V', til: 'VH' }], tekst: 'Tre.' })],
    ['diagram', autoOppsett({ art: 'graf', noder: [1, 2, 3, 4].map(id => ({ id, tekst: String(id) })), kanter: [{ fra: 1, til: 2 }, { fra: 2, til: 3, rettet: true, tekst: '5' }, { fra: 3, til: 1 }, { fra: 3, til: 4 }], tekst: 'Graf.' })],
    ['diagram', autoOppsett({ art: 'tilstand', noder: [{ id: 'q0', tekst: '$q_0$', start: true }, { id: 'q1', tekst: '$q_1$' }, { id: 'q2', tekst: '$q_2$', aksept: true }], kanter: [{ fra: 'q0', til: 'q1', tekst: '1' }, { fra: 'q1', til: 'q0', tekst: '0' }, { fra: 'q1', til: 'q2', tekst: '1' }, { fra: 'q2', til: 'q2', tekst: '0,1' }], tekst: 'Tilstandsmaskin.' })],
    ['plott', { funksjoner: [{ uttrykk: 'x^2 - 2', navn: 'f(x)' }, { uttrykk: '3sin(2x)' }, { uttrykk: 'ln(x)' }], xmin: -3, xmax: 3, ymin: -4, ymax: 6, rutenett: true, forklaring: true, tekst: 'Funksjonsplott.' }],
    ['tabell', { celler: [['Måling', '', 'Merknad'], ['$U$ (V)', '$I$ (mA)', 'ok'], ['1,5', '20 %', '']], sammenslatt: [{ r: 0, c: 0, rs: 1, cs: 2 }, { r: 1, c: 2, rs: 2, cs: 1 }], juster: ['c', 'r', 'l'], linjer: 'rutenett', topprad: true, tekst: 'Tabell med sammenslåing.' }],
    ['tabell', { celler: [['A', 'B'], ['1', '2']], linjer: 'booktabs', topprad: true }],
    ['kjemi', { formel: '2H2 + O2 -> 2H2O' }],
    ['enhet', { tall: '9,81', enhet: '\\metre\\per\\second\\squared', tekst: 'Tyngdeakselerasjonen er' }]
  ];
  let pre = [];
  for (const [art, m] of deler) pre = medPakker(pre, pakkerFor(art, m));
  return { id: 'verktoy', title: 'Visuelle verktøy', authors: 'Skjold Skriv', group: '', folder: '', pre, blocks: deler.map(([art, m], i) => ({ id: 'v' + i, type: 'raw', src: verktøyBlokk(art, m) })) };
}

let failed = 0;
for (const S of [DEF_SET, { ...DEF_SET, cols: 1, size: '12pt' }]) {
  for (const d of [...makeDocs(), verktøyDok()]) {
    // Bilder i eksemplene er data-URL-er; erstatt med en ramme så kompileringen ikke trenger filene.
    const tex = docCode(d, S).map(l => l.s).join('\n').replace(/\\includegraphics(\[[^\]]*\])?\{[^}]*\}/g, '\\fbox{bilde}');
    const r = await compileTex({ tex });
    console.log((r.ok ? 'OK  ' : 'FEIL') + ` ${d.title} (${S.cols} sp.) ${r.ms} ms`);
    if (!r.ok) { failed++; console.log(r.errors, r.log.slice(-3000)) }
  }
}
process.exit(failed ? 1 : 0);
