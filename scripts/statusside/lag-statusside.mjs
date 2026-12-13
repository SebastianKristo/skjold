// Lager statussiden for hver tjeneste fra malen (statusside.mal.html) og koden (statusside.kilde.ts),
// og kopierer den dit den brukes. Kjør etter hver endring: node scripts/statusside/lag-statusside.mjs
// Se docs/statusside.md. `--sjekk` feiler hvis en kopi er gammel (brukes i testene).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';

const her = dirname(fileURLToPath(import.meta.url));
const rot = join(her, '..', '..');

// TypeScript-tjenestene får statusside.ts, de rene JavaScript-tjenestene (CommonJS) statusside.js.
const mål = [
  { fil: 'musikk/server/src/statusside.ts', type: 'ts' },
  { fil: 'drive/server/src/statusside.ts', type: 'ts' },
  { fil: 'bilder/server/src/statusside.ts', type: 'ts' },
  { fil: 'stack/statusside.js', type: 'cjs' },
];

const mal = readFileSync(join(her, 'statusside.mal.html'), 'utf8').replace(/\n\s*/g, '\n');
const kilde = readFileSync(join(her, 'statusside.kilde.ts'), 'utf8').replace('__MAL__', JSON.stringify(mal));

function somCjs(ts) {
  const js = stripTypeScriptTypes(ts, { mode: 'strip' })
    .replace(/^export (function|const) /gm, '$1 ')
    .replace(/^\s*\n(\s*\n)+/gm, '\n');
  return `'use strict';\n${js.trimEnd()}\n\nmodule.exports = { statusside, svarStatus, vilHaHtml, lagRef };\n`;
}

const sjekk = process.argv.includes('--sjekk');
let gammel = 0;
for (const m of mål) {
  const ut = join(rot, m.fil);
  if (!existsSync(dirname(ut))) continue; // ikke sjekket ut (sparse)
  const innhold = m.type === 'ts' ? kilde : somCjs(kilde);
  if (sjekk) {
    if (!existsSync(ut) || readFileSync(ut, 'utf8') !== innhold) { console.error('Gammel:', m.fil); gammel++; }
  } else {
    writeFileSync(ut, innhold);
    console.log('Skrev', m.fil);
  }
}
if (gammel) process.exit(1);
