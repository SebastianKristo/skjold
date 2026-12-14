// Koden for Huske og Gjøremål er kopiert fra Skjoldlab (lab/server/), så den nye tjenesten og Skjoldlab oppfører seg likt.
// Her sjekkes det at kopiene i src/lab/ er like lab-filene. De eneste endringene er importen av Hono (src/hono.js) og av
// pakken «ws» (src/ws-klient.js), siden Huske ikke har avhengigheter. Endres en av lab-filene: kopier den hit på nytt
// (scripts/kopier-fra-lab.mjs) og se om mellomlagene i src/lab/ må følge med.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KOPIER, omskriv } from '../scripts/kopier-fra-lab.mjs';

const HER = join(dirname(fileURLToPath(import.meta.url)), '..');
const LAB = join(HER, '..', 'lab', 'server');

for (const fil of KOPIER) {
  test(`src/lab/${fil} er lik lab/server/${fil}`, () => {
    const lab = omskriv(fil, readFileSync(join(LAB, fil), 'utf8'));
    const her = readFileSync(join(HER, 'src', 'lab', fil), 'utf8');
    assert.ok(her === lab, `src/lab/${fil} er ikke lik lab/server/${fil}. Kjør: node scripts/kopier-fra-lab.mjs`);
  });
}
