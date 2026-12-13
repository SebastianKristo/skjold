// Navnebyttet (2026-11-28): produktet heter Skjoldlab, og modulen «Skjold Lab» (skuffene, delene, LED-skapet) heter Verksted.
// Sjekker tekst brukeren ser i iOS, iPad, widgets, Live Activities, Watch og Kalender (iPhone og Mac): strengliteralene i Swift
// (ikke kommentarer, typenavn eller filnavn) og app-navn og tillatelsestekster i project.yml.
// Tekniske id-er står i TILLATT med begrunnelse: de logger ut brukere eller bryter gamle installasjoner hvis de endres.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { swiftStrenger } from './lib/swift-strenger.mjs';

const ROOT = join(import.meta.dirname, '..');
const IOS = join(ROOT, 'apps/ios');

function* swiftFiles(dir) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) yield* swiftFiles(p);
    else if (n.endsWith('.swift')) yield p;
  }
}

// Gamle navn i synlig tekst. Liten «homelab» telles bare i tekst med mellomrom («Oppdater homelab.»), ikke i id-er og lenker.
const FORBUDT = [
  [/Homelab|HOMELAB/, 'Skjoldlab / SKJOLDLAB'],
  [/Skjold Lab/, 'Verksted'],
  [/(?:^|\s)homelab(?:-server(?:en)?)?(?=[\s.,)])|\shomelab(?:-server(?:en)?)?$/, 'Skjoldlab'],
];

// [filprefiks, hele literalen, hvorfor]
const TILLATT = [
  ['', /^HOMELAB_AUTH( fra serveren)?$/, 'feilkoden serveren sender ved 401 (kontrakt, ikke tekst)'],
  ['', /^(HomelabServer|HomelabLocal47)$/, 'nøkler i Info.plist'],
  ['', /^(Kalender \(Homelab\)|Homelab\/41 \(kristo\.no\)|Kalender\/4 \(Homelab; kristo\.no\))$/, 'User-Agent mot serveren og eksterne tjenester (serveren kjenner igjen «Homelab/»)'],
  ['apps/ios/FinansHub/Sources/PaperAppSettings.swift', /^Homelab$/, 'den gamle standardverdien for appnavnet, som skrives om til Skjoldlab'],
  ['apps/ios/FinansHub/Sources/ClaudeImport.swift', /Har homelab på home\.kristo\.no/, 'eksempel på et minne brukeren limer inn (homelab som vanlig ord)'],
];

function funn() {
  const out = [];
  for (const p of swiftFiles(IOS)) {
    const rel = relative(ROOT, p);
    for (const s of swiftStrenger(readFileSync(p, 'utf8'))) {
      for (const [rx, bruk] of FORBUDT) {
        const m = s.text.match(rx);
        if (!m) continue;
        if (TILLATT.some(([pre, t]) => rel.startsWith(pre) && t.test(s.text))) continue;
        out.push(`${rel}:${s.line}: «${m[0].trim()}» → ${bruk}\n    "${s.text.slice(0, 140)}"`);
      }
    }
  }
  return out;
}

test('iOS: ingen «Homelab» eller «Skjold Lab» i tekst brukeren ser', () => {
  const f = funn();
  assert.deepEqual(f, [], `\n${f.join('\n')}`);
});

test('iOS: strengleseren skiller tekst fra kommentarer og interpolasjon (fasit)', () => {
  const src = [
    '// Homelab i en kommentar',
    '/* Homelab /* nøstet */ fortsatt kommentar */',
    'let a = "Åpne Skjoldlab" // Homelab',
    'let b = "Hei \\(navn("Verksted")) og \\(x) slutt"',
    'let c = """',
    'Linje med «Skjoldlab»',
    '"""',
    'let d = #"rå \\(ikke interpolert) "sitat""#',
    'let e = "escape \\" Homelab"',
  ].join('\n');
  const t = swiftStrenger(src).map((s) => s.text);
  assert.deepEqual(t, ['Åpne Skjoldlab', 'Hei ', 'Verksted', ' og ', ' slutt', '\nLinje med «Skjoldlab»\n', 'rå \\(ikke interpolert) "sitat"', 'escape \\" Homelab']);
  const hit = (x) => FORBUDT.some(([rx]) => rx.test(x));
  for (const x of ['Oppdater Homelab.', 'NYTT I HOMELAB', 'Skjold Lab · deler', 'Oppdater homelab.', 'Oppdater homelab-serveren.']) assert.ok(hit(x), x);
  for (const x of ['homelab', 'homelab://app-auth', 'kalender://?from=homelab', 'Oppdater Skjoldlab.', 'Verksted · deler']) assert.ok(!hit(x), x);
});

test('iOS: app-navn og tillatelsestekster i project.yml', () => {
  const yml = readFileSync(join(IOS, 'project.yml'), 'utf8');
  const lines = yml.split('\n').filter((l) => !/^\s*#/.test(l));
  const synlig = lines.filter((l) => /(DisplayName|UsageDescription|Copyright|CFBundleSpokenName)\s*:/.test(l));
  assert.deepEqual(synlig.filter((l) => /Homelab|HOMELAB|Skjold Lab|\bhomelab-server/.test(l)).map((l) => l.trim()), []);
  const navn = lines.filter((l) => /INFOPLIST_KEY_CFBundleDisplayName:/.test(l)).map((l) => l.trim().split(': ')[1]);
  // Hovedappen og klokka har det korte «Lab» under ikonet (2026-12-11), widgetene heter Skjoldlab; Kalender-appene
  // (iPhone/iPad og Mac) heter fortsatt Kalender.
  assert.deepEqual(navn.filter((n) => n === 'Lab').length, 2, navn.join(', '));
  assert.deepEqual(navn.filter((n) => n === 'Skjoldlab').length, 1, navn.join(', '));
  // Skjold Huske (iPhone/iPad, widgetene og Mac) heter Huske under ikonet.
  assert.ok(navn.every((n) => n === 'Lab' || n === 'Skjoldlab' || n === 'Kalender' || n === 'Huske'), navn.join(', '));
  // Siri og Snarveier: frasene bruker \(.applicationName) (= Lab). «Homelab» og «Skjoldlab» er alternative navn, så gamle fraser virker.
  assert.match(yml, /INAlternativeAppNames:\n\s+- INAlternativeAppName: Homelab\n\s+- INAlternativeAppName: Skjoldlab/);
  // Tekniske id-er er uendret.
  assert.match(yml, /PRODUCT_BUNDLE_IDENTIFIER: no\.kristo\.finanshub\n/);
  assert.match(yml, /CFBundleURLSchemes: \[finanshub, homelab, papir\]/);
  assert.equal((yml.match(/HomelabServer: https:\/\/os\.smarthjemeksperten\.no/g) || []).length, 2);
});

test('Kalender: menyraden øverst i ☰ heter Skjoldlab, og innloggingen viser «Logg inn med Skjoldlab-appen»', () => {
  const drawer = readFileSync(join(IOS, 'Kalender/Sources/KalDrawer.swift'), 'utf8');
  assert.match(drawer, /Text\("Skjoldlab"\)/);
  assert.match(drawer, /\.accessibilityLabel\("Tilbake til Skjoldlab"\)/);
  for (const f of ['Kalender/Sources/KalLogin.swift', 'KalenderMac/Sources/MacLogin.swift']) {
    const s = readFileSync(join(IOS, f), 'utf8');
    assert.match(s, /"Logg inn med Skjoldlab-appen"/, f);
    assert.match(s, /"Åpne Skjoldlab igjen"/, f);
  }
});

test('Verksted: modulen heter Verksted i Mer og Innstillinger (id-en skjold er uendret)', () => {
  const mer = readFileSync(join(IOS, 'FinansHub/Sources/MoreRows.swift'), 'utf8');
  assert.match(mer, /More28Row\(id: "skjold", name: ml\.navn\("skjold", "Verksted"\)/);
  assert.match(readFileSync(join(IOS, 'FinansHub/Sources/PaperAppSettings.swift'), 'utf8'), /PaperLinkRow\(name: "Verksted", /);
});
