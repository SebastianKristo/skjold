import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function device(OS: string, Version: number) {
  const sent: string[] = [];
  let time = 0;
  const modules = {
    'react-native': { Platform: { OS, Version } },
    'expo-haptics': {
      AndroidHaptics: new Proxy({}, { get: (_, k) => k }),
      performAndroidHapticsAsync: async (k: string) => sent.push(k),
      ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
      NotificationFeedbackType: { Success: 'ok', Error: 'error' },
      impactAsync: async (s: string) => sent.push(s),
      selectionAsync: async () => sent.push('select'),
    },
  };
  const code = ts.transpileModule(readFileSync('src/haptikk.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const h = {} as typeof import('../src/haptikk');
  new Function('exports', 'require', 'Date', code)(h, (name: keyof typeof modules) => modules[name], { now: () => time });
  return {
    h,
    sent,
    wait: (ms = 60) => {
      time += ms;
    },
  };
}

test('Android sender bare ett systemklikk innenfor 42 ms og teller undertrykte signaler', () => {
  const { h, sent, wait } = device('android', 34);
  h.autoTap();
  h.holdFeedback();
  wait(41);
  h.autoTap(true);
  assert.equal(h.hapticCount(), 2);
  wait(1);
  h.autoTap(true);
  for (const action of [
    h.dragStart,
    h.gestureTick,
    () => h.toggleFeedback(true),
    () => h.toggleFeedback(false),
    () => h.Haptics.notificationAsync(),
  ]) {
    wait();
    action();
  }
  assert.deepEqual(sent, ['Long_Press', 'Segment_Tick', 'Drag_Start', 'Segment_Tick', 'Toggle_On', 'Toggle_Off', 'Confirm']);
});

test('Android 29 bruker eldre systemeffekter, iOS beholder trykk og web er stille', () => {
  const { h, sent, wait } = device('android', 29);
  h.dragStart();
  wait();
  h.Haptics.rulleTikk();
  wait();
  h.Haptics.notificationAsync();
  assert.deepEqual(sent, ['Long_Press', 'Clock_Tick', 'Context_Click']);
  for (const os of ['ios', 'web']) {
    const d = device(os, 0);
    d.h.autoTap();
    d.h.Haptics.selectionAsync();
    d.h.dragStart();
    assert.deepEqual(d.sent, os === 'ios' ? ['light', 'select'] : []);
  }
});
