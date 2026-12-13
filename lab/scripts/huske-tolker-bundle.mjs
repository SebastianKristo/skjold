// Skjold Huske: pakker tolkeren («Skriv som du snakker») til ett skript uten import/export, så Apple-appen kan kjøre nøyaktig
// samme regler uten nett i JavaScriptCore (HuskeTolker.swift). Kildene er server/dates/oslo.js, server/dates/parse.js og
// server/gjoremal/tolker.js. Resultatet legger `HuskeTolker = { tolk, oppgaveFelt, kortDato, langDato }` på globalThis.
//
//   node scripts/huske-tolker-bundle.mjs          skriver apps/ios/Huske/Resources/huske-tolker.js
//   node scripts/huske-tolker-bundle.mjs --check  feiler når fila ikke stemmer med kildene (test/huske-tolker-bundle.test.js)
//
// Den genererte fila redigeres aldri for hånd. Endre kildene og kjør skriptet.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const UT = join(ROOT, 'apps/ios/Huske/Resources/huske-tolker.js');
const MODULER = [
  ['oslo', 'server/dates/oslo.js'],
  ['parse', 'server/dates/parse.js'],
  ['tolker', 'server/gjoremal/tolker.js'],
];

/** Gjør én ES-modul om til en funksjon som returnerer det den eksporterer. */
function pakkModul(navn, kilde) {
  const eksport = [];
  let s = kilde.replace(/^import\s*\{([^}]*)\}\s*from\s*'\.{1,2}\/(?:[\w/]+\/)?(\w+)\.js';\s*$/gm, (_, liste, fra) => {
    const deler = liste.split(',').map((x) => x.trim()).filter(Boolean).map((x) => x.replace(/\s+as\s+/, ': '));
    return `const { ${deler.join(', ')} } = __m.${fra};`;
  });
  s = s.replace(/^export\s*\{([^}]*)\};\s*$/gm, (_, liste) => {
    for (const n of liste.split(',').map((x) => x.trim()).filter(Boolean)) eksport.push(n);
    return '';
  });
  s = s.replace(/^export\s+(const|let|function|async\s+function|class)\s+([\w$]+)/gm, (_, art, n) => {
    eksport.push(n);
    return `${art} ${n}`;
  });
  if (/^\s*(import|export)\s/m.test(s)) throw new Error(`${navn}: fant import/export som ikke ble pakket`);
  return `__m.${navn} = (function () {\n${s}\nreturn { ${eksport.join(', ')} };\n})();\n`;
}

export function lagPakke() {
  const deler = MODULER.map(([navn, sti]) => pakkModul(navn, readFileSync(join(ROOT, sti), 'utf8')));
  return `// GENERERT av lab/scripts/huske-tolker-bundle.mjs fra ${MODULER.map(([, s]) => s).join(', ')}. Ikke rediger for hånd.\n`
    + `var HuskeTolker = (function () {\n'use strict';\nconst __m = {};\n${deler.join('\n')}\n`
    + 'return { tolk: __m.tolker.tolk, oppgaveFelt: __m.tolker.oppgaveFelt, kortDato: __m.tolker.kortDato, langDato: __m.tolker.langDato };\n})();\n';
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const ny = lagPakke();
  if (process.argv.includes('--check')) {
    let gammel = '';
    try { gammel = readFileSync(UT, 'utf8'); } catch { /* mangler */ }
    if (gammel !== ny) { console.error('huske-tolker.js stemmer ikke med kildene. Kjør: node scripts/huske-tolker-bundle.mjs'); process.exit(1); }
    console.log('huske-tolker.js stemmer med kildene.');
  } else {
    writeFileSync(UT, ny);
    console.log(`Skrev ${UT}`);
  }
}
