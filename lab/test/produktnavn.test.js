// Produktnavnet er Skjoldlab, og modulen for skuffene, delene, LED-skapet og plukklista heter Verksted (prompt 57,
// claude-code-skjoldlab-navn.md, brukerens beslutning 2026-11-28). Tekst brukeren ser på server og web (feilmeldinger,
// varsler, maler, Glimt-svar, titler, manifest, i18n) og dokumentasjonen skal ikke si «Homelab» eller «Skjold Lab».
// Tekniske id-er beholdes: homelab://, HOMELAB_AUTH, X-Homelab-State, User-Agent-er (KristoHomelab, HomelabOS), filnavn,
// lagringsnøkler, mapper og ruter (#/skjold, /api/skjold). Kommentarer sjekkes ikke. Unntakene under er bevisste.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const KODE = ['server', 'public', 'shared/schemas'];
const EXT = /\.(js|mjs|html|json|webmanifest)$/;
const SKIP = /(^|\/)(node_modules|vendor)(\/|$)|\.min\.js$/;

function* files(dir, ext) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (SKIP.test(relative(ROOT, p))) continue;
    if (statSync(p).isDirectory()) yield* files(p, ext);
    else if (ext.test(n)) yield p;
  }
}

/** Linjene uten kommentarer (blokk-, linje- og HTML-kommentarer), som i brukertekst-navn.test.js. */
function codeLines(src, html, json) {
  if (json) return src.split('\n');
  let s = html ? src.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' ')) : src;
  s = s.replace(/(^|[\s;{}(),])\/\*[\s\S]*?\*\//g, (m, a) => a + m.slice(a.length).replace(/[^\n]/g, ' '));
  return s.split('\n').map((l) => l.replace(/(^|\s)\/\/.*$/, '$1'));
}

// «Homelab» som eget ord. Ikke en del av et identifikatornavn (settHomelabTema, KristoHomelab, HomelabOS), en kode
// (HOMELAB_AUTH), en header (X-Homelab-State) eller en User-Agent-test (/Homelab\//).
const GAMMELT = [
  [/(?<![A-Za-z0-9_$\-.])(?:Homelab|HOMELAB)(?![A-Za-z0-9_$]|\\\/|\/\d)/, 'Skjoldlab'],
  [/Skjold Lab|SKJOLD LAB/, 'Verksted'],
];

// Bevisste unntak: [filprefiks, tekst i linjen, hvorfor].
const UNNTAK = [
  // Glimt skal fortsatt forstå det gamle modulnavnet i spørsmål og søk (planleggeren og verktøybeskrivelsen).
  ['server/glimt/planner.js', /also called "Skjold Lab"/, 'Glimt forstår det gamle navnet'],
  ['server/skjold/glimt.js', /tidligere Skjold Lab/, 'Glimt forstår det gamle navnet'],
  // Modullisten bærer det gamle navnet så gamle lenker og søk virker.
  ['shared/schemas/moduler', /"tidligereNavn"/, 'gamle navn til søk'],
  // User-Agent er en teknisk id overfor tjenestene (Nominatim og logo-oppslaget kjenner oss igjen på den).
  ['server/finans/logo-lookup.js', /'user-agent': 'Mozilla\/5\.0 \(Homelab logo\)'/, 'User-Agent'],
  ['server/vaer/place-search.js', /`Homelab-Torskenes\/1\.0/, 'User-Agent'],
  // Eksisterende installasjoner har «Homelab» lagret som servernavn (standardverdien før). Den leses som standard.
  ['server/auth/session.js', /GAMMELT_STANDARDNAVN = 'Homelab'/, 'gammel standardverdi for servernavnet'],
];

function funn(dirs, ext, linjer) {
  const out = [];
  for (const d of dirs) for (const p of files(join(ROOT, d), ext)) {
    const rel = relative(ROOT, p);
    linjer(readFileSync(p, 'utf8'), p).forEach((line, i) => {
      for (const [rx, bruk] of GAMMELT) {
        const m = line.match(rx);
        if (!m || UNNTAK.some(([pre, t]) => rel.startsWith(pre) && t.test(line))) continue;
        out.push(`${rel}:${i + 1}: «${m[0]}» → bruk ${bruk}\n    ${line.trim().slice(0, 160)}`);
      }
    });
  }
  return out;
}

test('produktnavn: server og web viser Skjoldlab og Verksted, ikke Homelab og Skjold Lab', () => {
  const f = funn(KODE, EXT, (src, p) => codeLines(src, p.endsWith('.html'), /\.(json|webmanifest)$/.test(p)));
  assert.deepEqual(f, [], `\n${f.join('\n')}`);
});

// Dokumentasjonen: README og docs/. docs/opprydding/ er historikk, og ordlisten fører de gamle navnene i «Ikke bruk».
const DOK_UNNTAK = [
  // Signeringsnøkkelen er laget med CN=Homelab. En ny nøkkel med et annet navn er en ny app for Android.
  ['docs/android-signering.md', /-dname "CN=Homelab"/, 'navnet i signeringssertifikatet'],
  ['', /tidligere (?:Homelab|Skjold Lab)|het (?:Homelab|Skjold Lab)|«Skjold Lab»\/«skjoldlab»|«Skjold Lab» som alias|Skjold Lab \(gammelt navn\)/, 'forklarer det gamle navnet'],
];
test('produktnavn: dokumentasjonen bruker Skjoldlab og Verksted', () => {
  const out = [];
  const docs = [...files(join(ROOT, 'docs'), /\.md$/)].filter((p) => !/docs\/(opprydding\/|ordliste\.md)/.test(relative(ROOT, p)));
  for (const p of [join(ROOT, 'README.md'), ...docs]) {
    const rel = relative(ROOT, p);
    readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
      const l = line.replace(/`[^`]*`/g, '').replace(/\]\([^)]*\)/g, ']'); // kode og lenkemål er tekniske navn
      for (const [rx, bruk] of GAMMELT) {
        const m = l.match(rx);
        if (!m || DOK_UNNTAK.some(([pre, t]) => rel.startsWith(pre) && t.test(l))) continue;
        out.push(`${rel}:${i + 1}: «${m[0]}» → bruk ${bruk}\n    ${line.trim().slice(0, 160)}`);
      }
    });
  }
  assert.deepEqual(out, [], `\n${out.join('\n')}`);
});

test('produktnavn: modulen skjold heter Verksted, og de gamle navnene virker fortsatt', () => {
  const m = JSON.parse(readFileSync(join(ROOT, 'shared/schemas/moduler.json'), 'utf8')).moduler.find((x) => x.id === 'skjold');
  assert.equal(m.navn, 'Verksted');
  assert.equal(m.rute, '#/skjold', 'den interne ruten beholdes');
  assert.ok(m.aliaser.includes('#/skjoldlab'), 'gamle lenker til #/skjoldlab virker');
  assert.deepEqual(m.tidligereNavn, ['Skjold Lab', 'skjoldlab']);
});

test('produktnavn: sjekken fanger de gamle navnene og lar de tekniske id-ene stå (fasit)', () => {
  const bad = ['Logg inn på Homelab', 'Homelab-appen', '‹ Homelab', 'NYTT I HOMELAB', 'Åpne Skjold Lab', '«Homelab»', 'PRODID:-//Homelab//Matplan//NO'];
  for (const t of bad) assert.ok(GAMMELT.some(([rx]) => rx.test(t)), t);
  const good = ['homelab://kalender', "code: 'HOMELAB_AUTH'", "'X-Homelab-State'", 'settHomelabTema(', "'KristoHomelab/1.0'", 'HomelabOS/1.0',
    '/FinansHub|Homelab\\//.test(ua)', 'Logg inn på Skjoldlab', 'Verksted', '#/skjold'];
  for (const t of good) assert.ok(!GAMMELT.some(([rx]) => rx.test(t)), t);
});
