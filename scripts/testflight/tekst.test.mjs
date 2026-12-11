// Tester for den rene logikken bak «Hva du kan teste». Kjør: node --test scripts/testflight/*.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { endringslogg, lagTekst, MAKS_TEGN, punkter, renCommit, utenMarkdown } from './tekst.mjs';

test('renCommit fjerner PR-nummer og punktum, og gir stor forbokstav', () => {
  assert.equal(renCommit('Drive: miniatyrene vises igjen (#409)'), 'Drive: miniatyrene vises igjen');
  assert.equal(renCommit('rettet krasj ved oppstart (#12, #13).'), 'Rettet krasj ved oppstart');
  assert.equal(renCommit('Ny spiller #77'), 'Ny spiller');
});

test('renCommit bruker bare første linje', () => {
  assert.equal(renCommit('Bilder: stabler\n\nLang forklaring\n\nCo-Authored-By: Noen <x@eksempel.no>'), 'Bilder: stabler');
});

test('renCommit fjerner trailere, merge-støy, fixup og wip', () => {
  for (const s of [
    'Co-Authored-By: Claude <noreply@anthropic.com>',
    'Claude-Session: https://claude.ai/code/session_x',
    'Signed-off-by: Noen',
    "Merge pull request #12 from eier/gren",
    "Merge branch 'main' into gren",
    'Merge remote-tracking branch origin/main',
    'fixup! Noe',
    'WIP kalender',
    'Oppdater ting [skip ci]',
    '',
    '   ',
  ]) assert.equal(renCommit(s), null, s);
});

test('renCommit tar bort konvensjonelle prefikser og dropper støytyper', () => {
  assert.equal(renCommit('feat(app): ny forside'), 'Ny forside');
  assert.equal(renCommit('fix: krasj i spilleren'), 'Krasj i spilleren');
  assert.equal(renCommit('ci: raskere bygg'), null);
  assert.equal(renCommit('chore(deps): oppdater expo'), null);
  // Norske «Område: tekst» beholdes.
  assert.equal(renCommit('Kalender: retningslås på sveip'), 'Kalender: retningslås på sveip');
});

test('renCommit dropper linjer med private adresser, e-post og nøkler', () => {
  assert.equal(renCommit('Bruk 192.168.1.20 som standard'), null);
  assert.equal(renCommit('Koble til 100.101.102.103'), null);
  assert.equal(renCommit('Server på nas.tail1234.ts.net'), null);
  assert.equal(renCommit('Send til eier@eksempel.no'), null);
  assert.equal(renCommit('Nøkkel ghp_abcdefghijklmnopqrstuvwxyz'), null);
  assert.equal(renCommit('Versjon 5.10.8 med ny side'), 'Versjon 5.10.8 med ny side');
});

test('renCommit korter lange linjer', () => {
  const r = renCommit('a'.repeat(500));
  assert.equal(r.length, 200);
  assert.ok(r.endsWith('…'));
});

test('punkter lager «• …», fjerner duplikater og legger til «og N til»', () => {
  const m = Array.from({ length: 20 }, (_, i) => `Endring ${i + 1} (#${i})`);
  const p = punkter(['Endring 1', ...m, 'Merge branch x']);
  assert.equal(p.length, 16);
  assert.equal(p[0], '• Endring 1');
  assert.equal(p[14], '• Endring 15');
  assert.equal(p[15], '• og 5 til');
  assert.deepEqual(punkter(['A', 'B'], 15), ['• A', '• B']);
});

test('utenMarkdown fjerner fet skrift, lenker og kode', () => {
  assert.equal(utenMarkdown('**Vær:** se [siden](docs/x.md) og `kode`'), 'Vær: se siden og kode');
});

const LOGG = `# Endringslogg

Innledning.

## [5.10.8] – 11.12.2026 · Værvideo på Vær-siden
- **Vær:** Vær-siden viser værvideoen.
  - Underpunkt som ikke tas med.
- **Trykk:** kort går raskt ned.

## [5.10.7] – 10.12.2026 · Eldre
- Gammelt punkt.
`;

test('endringslogg henter øverste seksjon med versjon, tittel og toppnivåpunkter', () => {
  assert.deepEqual(endringslogg(LOGG), {
    versjon: '5.10.8',
    tittel: 'Værvideo på Vær-siden',
    punkter: ['Vær: Vær-siden viser værvideoen.', 'Trykk: kort går raskt ned.'],
  });
});

test('endringslogg tåler seksjoner uten tittel og filer uten seksjoner', () => {
  assert.deepEqual(endringslogg('## 1.2.0 - 2026-12-01\n* Ny ting\n'), { versjon: '1.2.0', tittel: null, punkter: ['Ny ting'] });
  assert.equal(endringslogg('# Bare tittel\n\nTekst'), null);
  assert.equal(endringslogg(''), null);
});

test('endringslogg leser lab/CHANGELOG.md', () => {
  const l = endringslogg(readFileSync(new URL('../../lab/CHANGELOG.md', import.meta.url), 'utf8'));
  assert.ok(l?.versjon && l.punkter.length > 0);
});

test('lagTekst setter sammen endringslogg og commits', () => {
  const t = lagTekst({ commits: ['Kalender: sveip (#400)', 'Co-Authored-By: x'], logg: endringslogg(LOGG) });
  assert.equal(t, [
    'Fra endringsloggen (5.10.8 · Værvideo på Vær-siden):',
    '• Vær: Vær-siden viser værvideoen.',
    '• Trykk: kort går raskt ned.',
    '',
    'Endringer siden forrige bygg:',
    '• Kalender: sveip',
  ].join('\n'));
});

test('lagTekst uten forrige bygg og uten endringer', () => {
  assert.equal(lagTekst({ commits: ['Ny knapp'], forrige: false }), 'Siste endringer:\n• Ny knapp');
  assert.equal(lagTekst({ commits: [] }), 'Ingen endringer i appen siden forrige bygg.');
  assert.equal(lagTekst({ commits: ['Merge branch x'], forrige: false }), 'Nytt bygg.');
});

test('lagTekst holder seg under 4000 tegn', () => {
  const lang = (i) => `Endring ${i} ` + 'x'.repeat(300);
  const logg = { versjon: '1.0.0', tittel: 'T', punkter: Array.from({ length: 20 }, (_, i) => 'y'.repeat(199) + i) };
  const t = lagTekst({ commits: Array.from({ length: 40 }, (_, i) => lang(i)), logg });
  assert.ok(t.length <= MAKS_TEGN, `${t.length}`);
  assert.match(t, /• og \d+ til/);
  assert.ok(lagTekst({ commits: ['a'], maksTegn: 10 }).length <= 10);
});
