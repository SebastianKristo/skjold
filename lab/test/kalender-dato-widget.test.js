// Dato-widgeten i Kalender (iOS og Mac): som Kalender-ikonet med dagens dato, fordi ikonet på Hjem-skjermen ikke kan vise
// datoen for andre apper enn Apples Kalender. Widgeten må skifte dato ved midnatt uten nett, så regelen ligger i appen
// (KalDato, apps/ios/SharedKal/Core/KalDatoCore.swift) med fasit i shared/testvektorer/dato-widget.json (unntaket for widgets
// i CLAUDE.md). Her kjøres fasiten mot en ren JS-speiling av regelen, fasiten sjekkes mot Intl (Europe/Oslo, Q20), og
// Swift-kilden sjekkes (ingen kompilator her; CI «Mobilapper» bygger og kjører DatoWidgetVectorTests.swift).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
/** Kode uten kommentarer. */
const code = (f) => read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const FASIT = JSON.parse(read('shared/testvektorer/dato-widget.json'));
const IOS = 'apps/ios';

/* ---------------- JS-speiling av KalDato ---------------- */
// Samme lister som KalD (SharedKal/Core/KalCore.swift): søndag først, som Calendar.weekday − 1.
const UKEDAGER = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];
const UKEDAGER_KORT = ['søn', 'man', 'tir', 'ons', 'tor', 'fre', 'lør'];
const MANEDER = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
const MANEDER_KORT = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const pad = (n) => String(n).padStart(2, '0');

const osloFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Oslo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
function osloDeler(ms) {
  const p = Object.fromEntries(osloFmt.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute, s: +p.second };
}
/** Midnatt i Oslo for datoen y-m-d som tidspunkt (ms). Prøver forskyvningene Oslo har (+01:00 og +02:00). */
function osloMidnatt(y, m, d) {
  for (const off of [1, 2]) {
    const ms = Date.UTC(y, m - 1, d) - off * 3600e3;
    const p = osloDeler(ms);
    if (p.y === y && p.m === m && p.d === d && p.h === 0 && p.min === 0 && p.s === 0) return ms;
  }
  throw new Error(`ingen midnatt ${y}-${m}-${d}`);
}

const KalDato = {
  key(ms) { const p = osloDeler(ms); return `${p.y}-${pad(p.m)}-${pad(p.d)}`; },
  dayOfMonth(ms) { return osloDeler(ms).d; },
  wd(ms) { const p = osloDeler(ms); return new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay(); },
  weekday(ms) { return UKEDAGER[this.wd(ms)]; },
  month(ms) { return MANEDER[osloDeler(ms).m - 1]; },
  band(ms) { return this.weekday(ms).toUpperCase(); },
  circular(ms) { return UKEDAGER_KORT[this.wd(ms)].toUpperCase(); },
  inline(ms) { return `${cap(UKEDAGER_KORT[this.wd(ms)])} ${this.dayOfMonth(ms)}. ${MANEDER_KORT[osloDeler(ms).m - 1]}`; },
  long(ms) { return `${cap(this.weekday(ms))} ${this.dayOfMonth(ms)}. ${this.month(ms)}`; },
  nextMidnight(ms) {
    const p = osloDeler(ms);
    const neste = new Date(Date.UTC(p.y, p.m - 1, p.d + 1));
    return osloMidnatt(neste.getUTCFullYear(), neste.getUTCMonth() + 1, neste.getUTCDate());
  },
  midnights(ms, count) {
    const out = [];
    let cur = ms;
    for (let i = 0; i < count; i++) { cur = this.nextMidnight(cur); out.push(cur); }
    return out;
  },
};

/* ---------------- Fasiten ---------------- */

test('dato-widget.json: gyldig fil (unike id-er, UTC-tidspunkter, alle felt)', () => {
  assert.ok(FASIT.beskrivelse);
  const ids = FASIT.vektorer.map((v) => v.id);
  assert.equal(new Set(ids).size, ids.length, 'unike id-er');
  assert.ok(FASIT.vektorer.length >= 20);
  for (const v of FASIT.vektorer) {
    assert.match(v.utc, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/, v.id);
    assert.match(v.nesteMidnatt, /^\d{4}-\d{2}-\d{2}T\d{2}:00:00Z$/, v.id);
    for (const k of Object.keys(FASIT.felt)) assert.ok(typeof v[k] === 'string' && v[k], `${v.id} ${k}`);
  }
});

test('dato-widget.json: fasiten stemmer med Intl i Europe/Oslo (uavhengig av speilingen)', () => {
  const nb = new Intl.DateTimeFormat('nb-NO', { timeZone: 'Europe/Oslo', weekday: 'long', month: 'long' });
  for (const v of FASIT.vektorer) {
    const p = Object.fromEntries(nb.formatToParts(new Date(v.utc)).map((x) => [x.type, x.value]));
    assert.equal(p.weekday, v.ukedag, `${v.id} ukedag`);
    assert.equal(p.month, v.maaned, `${v.id} maaned`);
    assert.equal(new Date(v.utc).toLocaleDateString('sv-SE', { timeZone: 'Europe/Oslo' }), v.dag, `${v.id} dag`);
    // Neste midnatt: 00:00:00 i Oslo, dagen etter, og senere enn tidspunktet.
    const nm = new Date(v.nesteMidnatt);
    assert.equal(nm.toLocaleTimeString('sv-SE', { timeZone: 'Europe/Oslo' }), '00:00:00', `${v.id} midnatt`);
    const dagEtter = new Date(Date.parse(`${v.dag}T12:00:00Z`) + 86400e3).toISOString().slice(0, 10);
    assert.equal(nm.toLocaleDateString('sv-SE', { timeZone: 'Europe/Oslo' }), dagEtter, `${v.id} dagen etter`);
    assert.ok(nm > new Date(v.utc), `${v.id} senere`);
  }
});

test('dato-widget.json: dekker midnatt, sommertid begge veier, nyttår, skuddag og alle ukedager', () => {
  const v = FASIT.vektorer;
  assert.ok(v.some((x) => x.utc.slice(0, 10) !== x.dag), 'UTC-datoen er en annen enn Oslo-datoen');
  assert.ok(v.some((x) => x.dag === '2026-03-29') && v.some((x) => x.dag === '2026-10-25'), 'sommertid starter og slutter');
  assert.ok(v.some((x) => x.dag === '2027-01-01') && v.some((x) => x.dag === '2028-02-29'));
  assert.deepEqual(new Set(v.map((x) => x.ukedag)), new Set(UKEDAGER));
});

for (const v of FASIT.vektorer) {
  test(`KalDato (JS-speiling) · ${v.id} ${v.utc} → ${v.lang}`, () => {
    const ms = Date.parse(v.utc);
    assert.deepEqual({
      dag: KalDato.key(ms), ukedag: KalDato.weekday(ms), maaned: KalDato.month(ms), band: KalDato.band(ms),
      sirkel: KalDato.circular(ms), inline: KalDato.inline(ms), lang: KalDato.long(ms),
      nesteMidnatt: new Date(KalDato.nextMidnight(ms)).toISOString().replace('.000Z', 'Z'),
    }, {
      dag: v.dag, ukedag: v.ukedag, maaned: v.maaned, band: v.band, sirkel: v.sirkel, inline: v.inline, lang: v.lang,
      nesteMidnatt: v.nesteMidnatt,
    });
  });
}

test('KalDato (JS-speiling): sju midnatter frem over sommertid gir sju nye datoer, ett sekund før er forrige dag', () => {
  const start = Date.parse('2026-03-27T12:00:00Z');
  const m = KalDato.midnights(start, 7);
  assert.equal(m.length, 7);
  let forrige = KalDato.key(start);
  for (const t of m) {
    assert.notEqual(KalDato.key(t), forrige);
    assert.equal(KalDato.key(t - 1000), forrige);
    forrige = KalDato.key(t);
  }
  // 28.→29. mars: 23 timers døgn.
  assert.equal(m[2] - m[1], 23 * 3600e3);
});

/* ---------------- Swift-kilden ---------------- */

test('KalDato (Swift): Oslo-tid og de samme navnene som speilingen', () => {
  const s = code(`${IOS}/SharedKal/Core/KalDatoCore.swift`);
  assert.match(s, /TimeZone\(identifier: "Europe\/Oslo"\)/);
  assert.match(s, /c\.timeZone = KalDato\.oslo/);
  assert.doesNotMatch(s, /TimeZone\.current\s*\n?\s*return c|c\.timeZone = TimeZone\.current/, 'ikke enhetens tidssone');
  assert.match(s, /static func band\(_ d: Date\) -> String \{ weekday\(d\)\.uppercased\(\) \}/);
  assert.match(s, /static func circular\(_ d: Date\) -> String \{ KalD\.weekdaysShort\[wd\(d\)\]\.uppercased\(\) \}/);
  assert.match(s, /KalD\.cap\(KalD\.weekdaysShort\[wd\(d\)\]\) \+ " " \+ String\(dayOfMonth\(d\)\) \+ "\. " \+ KalD\.monthsShort\[monthIndex\(d\)\]/);
  assert.match(s, /KalD\.cap\(weekday\(d\)\) \+ " " \+ String\(dayOfMonth\(d\)\) \+ "\. " \+ month\(d\)/);
  assert.match(s, /cal\.date\(byAdding: \.day, value: 1, to: start\)/, 'neste midnatt via kalenderen (23/25-timersdøgn)');
  // Listene i KalD er de samme som speilingen bruker.
  const k = read(`${IOS}/SharedKal/Core/KalCore.swift`);
  const liste = (navn) => JSON.parse(k.match(new RegExp(`static let ${navn}: \\[String\\] = (\\[[^\\]]*\\])`))[1]);
  assert.deepEqual(liste('weekdays'), UKEDAGER);
  assert.deepEqual(liste('weekdaysShort'), UKEDAGER_KORT);
  assert.deepEqual(liste('months'), MANEDER);
  assert.deepEqual(liste('monthsShort'), MANEDER_KORT);
});

test('Dato-widgeten (Swift): navn, familier, tidslinje, lenke og tokens', () => {
  const w = code(`${IOS}/KalenderWidgets/Sources/KalDatoWidget.swift`);
  assert.match(w, /\.configurationDisplayName\("Dato"\)/);
  assert.match(w, /\.description\("Dagens dato, som ikonet til Kalender\."\)/);
  assert.match(w, /kind: "no\.kristo\.kalender\.dato"/);
  assert.match(w, /#if os\(iOS\)\s*return \[\.systemSmall, \.accessoryCircular, \.accessoryRectangular, \.accessoryInline\]\s*#else\s*return \[\.systemSmall\]\s*#endif/,
    'låseskjerm bare på iOS, Mac får den lille');
  assert.match(w, /KalDato\.midnights\(after: now, count: days\)/);
  assert.match(w, /Timeline\(entries: entries, policy: \.atEnd\)/);
  assert.match(w, /\.widgetURL\(KalWData\.dayURL\(KalDato\.key\(entry\.date\)\)\)/, 'trykk åpner Kalender på dagen');
  assert.match(w, /KalNet\.loadSnapshot\(\)/, 'neste hendelse fra App Group-bufferen');
  assert.doesNotMatch(w, /refreshSnapshot|fresh43|URLSession/, 'ingen nettkall i Dato-widgeten');
  // Utseendet som ikonet: rødt felt (accent, lys modus) med ukedagen, tallet i Newsreader, flaten surfaceRaised.
  assert.match(w, /DS\.color\(\.accent, stil: \.papir\)[\s\S]*?\.environment\(\\\.colorScheme, \.light\)/);
  assert.match(w, /DS\.color\(\.onAccent, stil: \.papir\)/);
  assert.match(w, /DS\.color\(\.surfaceRaised, stil: \.papir\)/);
  assert.match(w, /KalFont\.serifW\(/);
  assert.match(w, /containerBackground\(\.fill\.tertiary, for: \.widget\)/, 'tonet Hjem-skjerm / StandBy / Mac');
  assert.doesNotMatch(w, /#[0-9a-fA-F]{6}\b|kalHex|Color\(hex/, 'tokens, aldri hex');
  assert.doesNotMatch(w, /toISOString|Calendar\.current|TimeZone\.current/);
});

test('Dato-widgeten er med i WidgetBundle på iOS og Mac, og HomelabTests kjører vektorene', () => {
  const b = code(`${IOS}/KalenderWidgets/Sources/KalWidgets.swift`);
  const bundles = [...b.matchAll(/struct KalWidgetBundle: WidgetBundle \{[\s\S]*?\n\}/g)].map((m) => m[0]);
  assert.equal(bundles.length, 2, 'iOS og Mac');
  for (const x of bundles) assert.match(x, /KalDatoWidget\(\)/);
  const t = code(`${IOS}/HomelabTests/DatoWidgetVectorTests.swift`);
  assert.match(t, /Repo\.vectors\("dato-widget"\)/);
  assert.match(t, /KalDato\.nextMidnight\(after: d\)/);
  // KalDatoCore.swift ligger i SharedKal/Core, som widgetene (iOS og Mac) og HomelabTests kompilerer.
  const y = read(`${IOS}/project.yml`);
  for (const mål of ['KalenderWidgets', 'KalenderMacWidgets', 'HomelabTests']) {
    const blokk = y.split(new RegExp(`\\n  ${mål}:\\n`))[1].split(/\n  [A-Za-z]+:\n/)[0];
    assert.match(blokk, /- SharedKal\/Core/, mål);
  }
});
