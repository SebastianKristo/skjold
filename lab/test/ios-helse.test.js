// Prompt 57 (iOS): Apple Helse til Helse-siden. Kildetester uten Xcode; CI-jobben «Mobilapper» bygger appen.
// Appen leser søvn, treningsøkter, distanse og vekt, sender rådata til POST /api/helse og viser det serveren regner ut.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const IOS = join(ROOT, 'apps', 'ios');
const SRC = join(IOS, 'FinansHub', 'Sources');
const read = (...p) => readFileSync(join(...p), 'utf8');
const code = (...p) => read(...p).replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.replace(/(^|[^:"])\/\/.*$/, '$1')).join('\n');

test('appen ber om lesetilgang til søvn, treningsøkter, distanse og vekt', () => {
  const d = code(SRC, 'HelseData.swift');
  for (const t of ['.sleepAnalysis', 'HKObjectType.workoutType()', '.distanceWalkingRunning', '.bodyMass']) assert.ok(d.includes(t), t);
  const s = code(SRC, 'HealthSync.swift');
  assert.match(s, /var out = HelseData\.readTypes\(\)/, 'alle typene er med i iOS-dialogen');
  assert.match(s, /let types = master \? allReadTypes\(\) : readTypes\(\)/);
  assert.match(s, /requestAuthorization\(toShare: \[\], read:/, 'appen skriver aldri til Apple Helse');
});

test('bakgrunnslevering også for søvn, økter, vekt og distanse', () => {
  const h = code(SRC, 'HealthSettings.swift');
  assert.match(h, /types\.append\(contentsOf: HelseData\.observedTypes\(\)\)/);
  assert.match(h, /enableBackgroundDelivery\(for: type, frequency: \.hourly\)/);
  const d = code(SRC, 'HelseData.swift');
  assert.match(d, /static func observedTypes\(\) -> \[HKSampleType\]/);
});

test('rådata sendes til POST /api/helse; serveren regner (ingen netter, snitt eller trender i appen)', () => {
  const s = code(SRC, 'HealthSync.swift');
  assert.match(s, /callAt\("\/api", "POST", "\/helse", json: body/);
  assert.match(s, /HelseData\.body\(days: full \? 3 : 30/);
  assert.match(s, /callAt\("\/api", "DELETE", "\/helse"/, 'hovedbryteren av sletter Helse-siden');
  const d = code(SRC, 'HelseData.swift');
  for (const k of ['"sleep"', '"workouts"', '"weight"', '"days"', '"stage"', '"distanceM"']) assert.ok(d.includes(k), k);
  for (const st of ['"inBed"', '"asleep"', '"awake"', '"core"', '"deep"', '"rem"']) assert.ok(d.includes(st), st);
  assert.doesNotMatch(d, /UserDefaults/, 'helsetall lagres ikke på enheten');
  assert.doesNotMatch(d, /print\(|NSLog|Logger\(/, 'helsedata logges ikke');
  const side = code(SRC, 'HelseSide.swift');
  assert.match(side, /callAt\("\/api", "GET", "\/helse\?periode=" \+ p/);
  assert.doesNotMatch(side, /Calendar\.|DateFormatter|\.reduce\(0\) \{ \$0 \+ \$1\.value/, 'siden viser serverens tekster og regner ikke datoer');
});

test('deling: Trening og Vekt er egne kategorier, av som standard', () => {
  const s = code(SRC, 'HealthSync.swift');
  assert.match(s, /\("workouts", "Trening", "figure\.run"\)/);
  assert.match(s, /\("weight", "Vekt", "scalemass"\)/);
  assert.match(s, /"workouts": false, "weight": false/);
  const h = code(SRC, 'HealthSettings.swift');
  assert.match(h, /keys: \["workouts"\]/);
  assert.match(h, /keys: \["weight"\]/);
});

test('Helse-siden finnes i appen: modullisten, Mer, fanelinja og fullskjerm-verten', () => {
  assert.match(code(SRC, 'ModulSider.swift'), /"helse": "helse"/);
  assert.match(code(SRC, 'ShellTabs.swift'), /case "helse": HelseModell\.shared\.show\(\)/);
  assert.match(code(SRC, 'MoreRows.swift'), /More28Row\(id: "helse"/);
  assert.match(code(SRC, 'Paper.swift'), /\.helseHost\(p\)/);
});

test('tillatelsestekstene stemmer med det appen leser', () => {
  const y = read(IOS, 'project.yml');
  const m = y.match(/NSHealthShareUsageDescription: "([^"]+)"/g);
  assert.ok(m && m.length >= 2);
  for (const line of m) for (const w of ['skritt', 'søvn', 'trening', 'vekt', 'Helse-siden']) assert.ok(line.toLowerCase().includes(w.toLowerCase()), `${w} mangler i ${line}`);
});

/** Kroppen til en Swift-funksjon (fra signaturen til klammen som lukker den). */
const fn = (src, sig) => {
  const i = src.indexOf(sig);
  assert.ok(i >= 0, `fant ikke ${sig}`);
  let d = 0, j = src.indexOf('{', i);
  for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1); }
  return src.slice(i);
};

// Feilen fra TestFlight 5.2.2: iOS-dialogen for Apple Helse ble vist, men Helse-siden var tom på web og i appen.
// syncNow stopper når hovedbryteren («Bruk Apple Helse») er av, og flere knapper viste dialogen uten å slå den på.
test('knappene som viser iOS-dialogen slår også på Apple Helse, så synken faktisk kjører', () => {
  const s = code(SRC, 'HealthSync.swift');
  const connect = fn(s, 'func connect(_ store: Store)');
  assert.match(connect, /if !master \{\s*setMaster\(true, store\)/, '«Be om tilgang» med bryteren av slår den på');
  assert.match(fn(s, 'func setShare(_ key: String'), /if on && !master \{[\s\S]*?setMaster\(true, store\)/, 'en delingsbryter i Familie slår på Apple Helse');
  const h = code(SRC, 'HealthSettings.swift');
  assert.match(h, /HealthLinkRow20\(title: "Be om tilgang"[\s\S]{0,300}?h\.connect\(store\)/);
  const f = code(SRC, 'FamilyModel.swift');
  assert.match(f, /PInkButton\(title: "Send helsedata nå"[^\n]*h\.connect\(store\)/, '«Send helsedata nå» virker også når bryteren er av');
});

test('feil fra opplastingen til Helse-siden svelges ikke, og Familie-feil stopper ikke Helse', () => {
  const s = code(SRC, 'HealthSync.swift');
  const send = fn(s, 'func sendHelse(_ api: API) async -> String?');
  assert.match(send, /return nil/);
  const sync = fn(s, 'func syncNow(_ api: API) async');
  // Familie-sammendraget har sin egen do/catch, så Helse sendes selv om det feiler.
  assert.match(sync, /catch \{\s*errors\.append/);
  assert.match(sync, /if let e = await sendHelse\(api\) \{ errors\.append\(e\) \}/);
  assert.match(sync, /lastError = errors\.isEmpty \? nil :/);
  assert.doesNotMatch(sync, /await sendHelse\(api\)\s*\n\s*lastSent = Date\(\)/, '«Sist sendt» bare når det faktisk ble sendt');
});

test('Helse-siden viser «Sist synkronisert …», feilen på norsk og «Synkroniser nå», og henter på nytt etter synk', () => {
  const s = code(SRC, 'HealthSync.swift');
  const st = fn(s, 'var helseStatus: String');
  for (const t of ['Sist synkronisert', 'Kunne ikke synkronisere', 'Apple Helse er av']) assert.ok(st.includes(t), t);
  assert.match(st, /OsloDate\.key\(d\) == OsloDate\.today\(\)/, '«i dag» er Oslo-datoen (Q20)');
  const side = code(SRC, 'HelseSide.swift');
  assert.match(side, /"Synkroniser nå"/);
  assert.match(side, /"Slå på Apple Helse"/);
  assert.match(side, /HealthSync\.shared\.helseStatus/);
  // Ved åpning: vis det serveren har, synk, og hent på nytt (før ble det første, tomme svaret vist til appen startet på nytt).
  assert.match(side, /func refresh\(_ store: Store\) async \{[\s\S]*?syncNow\(store\.api\)[\s\S]*?load\(store, force: true\)/);
  assert.match(side, /\.task \{ await m\.refresh\(store\) \}/);
});
