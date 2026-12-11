// Prompt 58: «Lås opp» på låseskjermen. Bare teksten/ikonet kunne trykkes, og knappen var blek rosa med mørk tekst (så
// den så deaktivert ut). Nå: hele pillen er knappen (56 høy, full bredde), aksentfargen fra tokens med onAccent-tekst, samme
// farge som låseikonet, og en tydelig trykket tilstand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const les = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('iOS: hele pillen kan trykkes, i aksentfargen med onAccent-tekst', () => {
  const s = les('apps/ios/FinansHub/Sources/Shell.swift');
  const lock = s.slice(s.indexOf('struct LockView'), s.indexOf('struct LasOppKnappStil'));
  assert.match(lock, /Label\("Lås opp", systemImage: "faceid"\)/);
  assert.match(lock, /\.frame\(maxWidth: \.infinity, minHeight: 56\)/);
  assert.match(lock, /\.contentShape\(Capsule\(\)\)/, 'treffflaten er hele pillen');
  assert.match(lock, /\.foregroundStyle\(DSFyll\(\.onAccent\)\)/);
  assert.match(lock, /\.background\(Capsule\(\)\.fill\(DSFyll\(\.accent\)\)\)|Capsule\(\)\.fill\(DSFyll\(\.accent\)\)/);
  assert.match(lock, /LasOppKnappStil/, 'egen stil med trykket tilstand');
  assert.doesNotMatch(lock, /\.glass\(/, 'ikke den bleke glass-tonen');
  assert.doesNotMatch(lock, /\.disabled\(true\)/);
  assert.doesNotMatch(lock, /#[0-9a-fA-F]{6}/, 'tokens, ikke hex');
  // Låseikonet og knappen har samme farge.
  assert.match(lock, /\.background\(DSFyll\(\.accent\), in: RoundedRectangle\(cornerRadius: 24\)\)/);
  assert.match(s, /struct LasOppKnappStil: ButtonStyle[\s\S]*scaleEffect\(configuration\.isPressed \? 0\.98 : 1\)/);
});

test('Android: Button over hele bredden i aksentfargen med onAccent-tekst, samme farge som låseikonet', () => {
  const s = les('apps/android/app/src/main/java/no/kristo/finanshub/ui/App.kt');
  const lock = s.slice(s.indexOf('internal fun LockScreen'), s.indexOf('\n}\n', s.indexOf('internal fun LockScreen')));
  assert.match(lock, /val ds = LocalDsColors\.current/);
  assert.match(lock, /Modifier\.fillMaxWidth\(\)\.widthIn\(max = 360\.dp\)\.height\(56\.dp\)/);
  assert.match(lock, /containerColor = ds\.accent, contentColor = ds\.onAccent/);
  assert.match(lock, /\.background\(ds\.accent\)/);
  assert.match(lock, /tint = ds\.onAccent/);
  assert.doesNotMatch(lock, /C\.primary|clickable/);
});
