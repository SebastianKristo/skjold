// De visuelle verktøyene i Skjold Skriv: hvert verktøy har en modell som blir til LaTeX. Modellen lagres i en
// kommentarlinje øverst i LaTeX-blokken, så verktøyet kan åpne og redigere koden det selv har laget:
//   % skriv-verktoy: <art> <modellen som JSON i base64url>
// LaTeX ignorerer kommentaren, og den følger med når dokumentet lagres, deles og eksporteres.
import { sannhetstabellLatex } from './logikk.js';
import { karnaughLatex } from './karnaugh.js';
import { kretsLatex } from './krets.js';
import { diagramLatex, TIKZ_BIBLIOTEK } from './diagram.js';
import { plottLatex } from './plott.js';
import { tabellLatex, trengerMultirow } from './tabell.js';

export * from './logikk.js';
export * from './karnaugh.js';
export * from './krets.js';
export * from './diagram.js';
export * from './plott.js';
export * from './tabell.js';

export const MERKE = '% skriv-verktoy:';

/** Verktøyene, i rekkefølgen de står i «Sett inn»-menyen. */
export const VERKTØY = [
  { art: 'formel', navn: 'Formel', ikon: '√x', om: 'Brøk, rot, sum, integral, matriser og symboler, med forhåndsvisning', sok: 'likning matte formel brøk rot integral sum matrise gresk' },
  { art: 'tabell', navn: 'Tabell', ikon: '▦', om: 'Rutenett med sammenslåing, justering og linjer. Lim inn fra Excel eller CSV', sok: 'tabell regneark excel csv booktabs tabular' },
  { art: 'plott', navn: 'Funksjonsplott', ikon: '∿', om: 'Skriv en funksjon, velg område og akser (pgfplots)', sok: 'graf plott funksjon pgfplots kurve' },
  { art: 'diagram', navn: 'Diagram', ikon: '◇', om: 'Flytskjema, tre, graf eller tilstandsmaskin med automatisk oppsett (TikZ)', sok: 'flytskjema tre graf noder kanter tilstandsmaskin automat tikz figur' },
  { art: 'sannhet', navn: 'Sannhetstabell', ikon: '⊤', om: 'Velg variabler og skriv uttrykk med AND, OR, NOT, XOR, → og ↔', sok: 'sannhetstabell logikk boolsk and or not xor' },
  { art: 'karnaugh', navn: 'Karnaugh-diagram', ikon: '⊞', om: '2–6 variabler, klikk 0, 1 eller X, og få forenklet uttrykk med løkker', sok: 'karnaugh kart minimering forenkling digital' },
  { art: 'krets', navn: 'Logisk krets', ikon: '⊐', om: 'AND, OR, NOT, NAND, NOR og XOR med dra-og-slipp (circuitikz)', sok: 'logisk krets porter and or not nand nor xor digital circuitikz' },
  { art: 'kjemi', navn: 'Kjemi', ikon: '⚗', om: 'Reaksjonslikninger og formler med mhchem', sok: 'kjemi reaksjon mhchem formel molekyl' },
  { art: 'enhet', navn: 'Tall med enhet', ikon: 'Ω', om: 'Verdi med SI-enhet med siunitx', sok: 'enhet si siunitx qty måling' }
];

const b64ut = s => {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const b64inn = s => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
};

/** Kommentarlinjen med modellen. */
export const lagMerke = (art, modell) => `${MERKE} ${art} ${b64ut(JSON.stringify(modell))}`;

/** Leser modellen fra en LaTeX-blokk: { art, modell } eller null. */
export function lesMerke(src) {
  const linje = String(src ?? '').split('\n').find(l => l.trim().startsWith(MERKE));
  if (!linje) return null;
  const m = linje.trim().slice(MERKE.length).trim().match(/^([a-z]+)\s+([A-Za-z0-9_-]+)$/);
  if (!m) return null;
  try {
    return { art: m[1], modell: JSON.parse(b64inn(m[2])) };
  } catch {
    return null;
  }
}

/** Kjemi med mhchem: { formel: '2H2 + O2 -> 2H2O', visning: 'blokk' | 'likning' }. */
export function kjemiLatex(modell) {
  const f = String(modell.formel || '').replace(/\n/g, ' ');
  if (modell.visning === 'likning') return ['\\begin{equation}', `  \\ce{${f}}`, ...(modell.etikett ? [`  \\label{${modell.etikett}}`] : []), '\\end{equation}'].join('\n');
  return ['\\begin{center}', `  \\ce{${f}}`, '\\end{center}'].join('\n');
}

/** Tall med enhet med siunitx: { tall: '9,81', enhet: '\\metre\\per\\second\\squared', tekst?: 'Tyngdeakselerasjonen er' }. */
export function enhetLatex(modell) {
  const tall = String(modell.tall || '').trim().replace(',', '.').replace(/[^0-9.eE+\-]/g, '');
  const enhet = String(modell.enhet || '').trim();
  const qty = tall ? `\\qty{${tall}}{${enhet}}` : `\\unit{${enhet}}`;
  return modell.tekst ? `${modell.tekst} ${qty}.` : qty;
}

/** Ekstra preambel-linjer verktøyet trenger (utover den faste preamblen med tikz, circuitikz, pgfplots, booktabs og siunitx). */
export function pakkerFor(art, modell = {}) {
  if (art === 'diagram') return [TIKZ_BIBLIOTEK];
  if (art === 'kjemi') return ['\\usepackage[version=4]{mhchem}'];
  if (art === 'tabell' && trengerMultirow(modell)) return ['\\usepackage{multirow}'];
  return [];
}

/** LaTeX-koden for et verktøy (uten kommentarlinjen). */
export function verktøyLatex(art, modell) {
  switch (art) {
    case 'sannhet': return sannhetstabellLatex(modell);
    case 'karnaugh': return karnaughLatex(modell);
    case 'krets': return kretsLatex(modell);
    case 'diagram': return diagramLatex(modell);
    case 'plott': return plottLatex(modell);
    case 'tabell': return tabellLatex(modell);
    case 'kjemi': return kjemiLatex(modell);
    case 'enhet': return enhetLatex(modell);
  }
  throw new Error('Ukjent verktøy: ' + art);
}

/** Hele LaTeX-blokken: kommentarlinjen med modellen, så koden. */
export const verktøyBlokk = (art, modell) => `${lagMerke(art, modell)}\n${verktøyLatex(art, modell)}`;

/** Legger til linjene som mangler i preamblen (doc.pre), uten å legge inn samme linje to ganger. */
export function medPakker(pre, linjer) {
  const har = new Set((pre || []).map(l => l.replace(/\s+/g, '')));
  return [...(pre || []), ...linjer.filter(l => !har.has(l.replace(/\s+/g, '')))];
}
