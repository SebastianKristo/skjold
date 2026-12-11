// Klientene viser kontrollens forklaring (`feil`) fra POST /finans/api/receipts/scan under linja for steget i «Vei gjennom Glimt»
// og det første problemet i den gule boksen, i varselfargen fra tokenene (aldri hex). Eldre servere uten feltet: som før.
// Web kjøres på ekte (form48 med eksempelet fra kontrakten). iOS og Android har ingen kompilator her, så de sjekkes i kilden.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const EX = JSON.parse(src('shared/schemas/eksempler/receipts-scan.json'));
const FIRST = EX.feil[0];

/* ---------- Web (Økonomi, desktop og PWA bruker samme skjema) ---------- */

const noop = () => {};
const el = () => ({ addEventListener: noop, classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, dataset: {}, style: {}, setAttribute: noop, appendChild: noop, querySelector: () => null, querySelectorAll: () => [] });
globalThis.document ??= { ...el(), documentElement: el(), body: el(), head: el(), createElement: el, getElementById: () => null, cookie: '' };
globalThis.window ??= globalThis;
globalThis.addEventListener ??= noop;
globalThis.localStorage ??= { getItem: () => null, setItem: noop, removeItem: noop };
globalThis.matchMedia ??= () => ({ matches: false, addEventListener: noop });
const web = await import('../public/finans/js/kvittering-skjema.js');
const rec = (meta, id) => ({ id, total: 899, extraction: { receipt48: { ...meta, model_receipt: meta.receipt } } });

test('web: forklaringen står under steget som feilet, og det første problemet i den gule boksen', () => {
  const html = web.form48(rec(EX, 'kv-web-1'));
  const failed = html.split('<div class="r48-step">').find((b) => b.includes('Besto ikke kontrollen'));
  assert.ok(failed, 'fant steget som feilet');
  assert.ok(failed.includes(`<span class="feil" data-r48-feil>${FIRST}</span>`), failed);
  assert.doesNotMatch(failed, /feilet: varelinjer/, 'feltlisten erstattes av forklaringen');
  assert.match(html, new RegExp(`data-r48-unc><b data-r48-first>${FIRST.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.</b> Sjekk`));
  assert.equal(html.match(/data-r48-feil/g).length, 1, 'bare steget som ble kontrollert og ikke besto');
});

test('web: eldre server uten feil vises som før', () => {
  const old = JSON.parse(JSON.stringify(EX));
  delete old.feil;
  for (const p of old.pipeline) { delete p.feil; for (const a of p.attempts ?? []) delete a.feil; }
  const html = web.form48(rec(old, 'kv-web-2'));
  assert.doesNotMatch(html, /data-r48-feil|data-r48-first/);
  assert.match(html, /feilet: varelinjer/);
  assert.match(html, /data-r48-unc>Sjekk /);
  assert.deepEqual(web.stepFeil48({ status: 'ok', feil: ['x'] }), [], 'godkjent steg viser ingen feil');
});

test('web: varselfargen kommer fra tokenene', () => {
  const css = src('public/css/pages/kvitteringer.css');
  const rule = css.match(/\.r48-step \.feil\{[^}]*\}/)?.[0];
  assert.ok(rule, 'regel for .r48-step .feil');
  assert.match(rule, /color:var\(--ds-warning\)/);
  assert.doesNotMatch(rule, /#[0-9a-f]{3,8}\b/i);
});

/* ---------- iOS ---------- */

test('iOS: DTO-ene leser feil (valgfritt), og «Vei gjennom Glimt» viser dem under steget', () => {
  const fmt = src('apps/ios/FinansHub/Sources/KvitteringFormat.swift');
  const step = fmt.match(/struct Rc48Step: Decodable[\s\S]*?\n}/)?.[0] ?? '';
  assert.match(step, /var feil: \[String\]\?/, 'Rc48Step.feil er valgfri (eldre server)');
  const resp = fmt.match(/struct Rc48ScanResponse: Decodable[\s\S]*?\n}\n/)?.[0] ?? '';
  assert.match(resp, /var feil: \[String\]\?/);
  assert.match(resp, /\n\s+case feil\n/, 'CodingKeys har feil');
  assert.match(fmt, /static func stepProblems\(_ s: Rc48Step\) -> \[String\] \{\s*guard s\.status != "ok" else \{ return \[\] \}\s*return \(s\.feil \?\? \[\]\)/);
  assert.match(fmt, /static func firstProblem\(_ r: Rc48ScanResponse\?\) -> String\? \{\s*guard let first: String = r\?\.feil\?\.first/);

  const sk = src('apps/ios/FinansHub/Sources/KvitteringSkjema.swift');
  const pipe = sk.match(/struct Receipt48Pipeline: View[\s\S]*?\n}\n/)?.[0] ?? '';
  assert.match(pipe, /VEI GJENNOM GLIMT/);
  const iLine = pipe.indexOf('Text(line(s))'), iFeil = pipe.indexOf('Rc48Check.stepProblems(s)');
  assert.ok(iLine > 0 && iFeil > iLine, 'forklaringen kommer rett etter linja for steget');
  assert.match(pipe, /ForEach\(Rc48Check\.stepProblems\(s\), id: \\\.self\) \{ \(t: String\) in/);
  assert.match(pipe, /\.foregroundStyle\(Color\.ds\(\.warning\)\)/, 'varselfargen fra tokenene');
  assert.doesNotMatch(pipe, /hex:|#[0-9a-fA-F]{6}/, 'ingen hex');
  const notes = sk.match(/struct Receipt48Notes: View[\s\S]*?\n}\n/)?.[0] ?? '';
  assert.match(notes, /if let first: String = Rc48Check\.firstProblem\(result\.response\), !out\.contains\(first\) \{ out\.insert\(first, at: 0\) \}/);
});

/* ---------- Android ---------- */

test('Android: feil leses fra svaret og stegene (tom fra eldre server) og vises under steget i varselfargen', () => {
  const kt = src('apps/android/app/src/main/java/no/kristo/finanshub/KvitteringSkanning.kt');
  assert.match(kt, /data class ScanStep48\([^)]*val feil: List<String> = emptyList\(\)\)/);
  assert.match(kt, /val feil: List<String> = emptyList\(\),/);
  assert.match(kt, /strings48\(p\.optJSONArray\("feil"\)\)/);
  assert.match(kt, /feil = strings48\(o\.optJSONArray\("feil"\)\)/);
  assert.match(kt, /internal fun strings48\(a: org\.json\.JSONArray\?\): List<String> =\s*a\?\.let \{[^\n]*\} \?: emptyList\(\)/);
  assert.match(kt, /internal fun stepProblems48\(s: ScanStep48\): List<String> = if \(s\.status == "ok"\) emptyList\(\) else s\.feil/);
  assert.match(kt, /internal fun topNotes48\(r: ScanResult48\): List<String> = \(r\.feil\.ifEmpty \{ r\.errors \} \+ r\.warnings\)\.take\(3\)/);

  const ui = src('apps/android/app/src/main/java/no/kristo/finanshub/ui/KvitteringSkann.kt');
  const path = ui.match(/private fun Path48\([\s\S]*?\n}\n/)?.[0] ?? '';
  const iLine = path.indexOf('status48(st.status)'), iFeil = path.indexOf('stepProblems48(st)');
  assert.ok(iLine > 0 && iFeil > iLine, 'forklaringen kommer rett etter linja for steget');
  assert.match(path, /stepProblems48\(st\)\.forEach \{ t ->\s*Text\("– \$t", color = p\.warning,/);
  assert.doesNotMatch(path, /Color\(0x/, 'ingen hex');
  const draft = ui.match(/private fun Draft48\([\s\S]*?\n}\n/)?.[0] ?? '';
  assert.match(draft, /topNotes48\(r\)\.forEachIndexed \{ i, t ->/);
  assert.match(draft, /if \(i == 0 && r\.feil\.isNotEmpty\(\)\) p\.warning else p\.textTertiary/);
  assert.doesNotMatch(draft, /\(r\.errors \+ r\.warnings\)\.take\(3\)/, 'erstattet av topNotes48');
});
