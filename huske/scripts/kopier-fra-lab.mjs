// Kopierer Huske- og Gjøremål-koden fra Skjoldlab (lab/server/) til src/lab/. Kjør fra huske/: node scripts/kopier-fra-lab.mjs
// Bare to ting endres: 'hono' → src/hono.js og 'ws' → src/ws-klient.js (Huske har ingen avhengigheter).
// test/kopier.test.js sjekker at kopiene er like.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const KOPIER = ['gjoremal/routes.js', 'gjoremal/huske.js', 'gjoremal/tolker.js', 'gjoremal/order.js', 'gjoremal/ha.js', 'dates/oslo.js', 'dates/parse.js', 'webpush.js'];

/** Stien fra filen i src/lab/ til src/. */
const opp = (fil) => '../'.repeat(fil.split('/').length);
export function omskriv(fil, tekst) {
  return tekst
    .replace(/from 'hono'/g, `from '${opp(fil)}hono.js'`)
    .replace(/from 'ws'/g, `from '${opp(fil)}ws-klient.js'`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const her = join(dirname(fileURLToPath(import.meta.url)), '..');
  for (const fil of KOPIER) {
    writeFileSync(join(her, 'src', 'lab', fil), omskriv(fil, readFileSync(join(her, '..', 'lab', 'server', fil), 'utf8')));
    console.log('Kopierte', fil);
  }
}
