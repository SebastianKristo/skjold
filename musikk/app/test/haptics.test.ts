import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const js = ts.transpileModule(readFileSync('src/haptics.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function device(OS: string, Version = 34) {
  const sent: string[] = [];
  let now = 0;
  const h = {};
  const effects = {
    AndroidHaptics: new Proxy({}, { get: (_, key) => key }),
    performAndroidHapticsAsync: async (key: string) => { sent.push(key); },
    selectionAsync: async () => { sent.push('selection'); },
    ImpactFeedbackStyle: { Light: 'light' },
    impactAsync: async (key: string) => { sent.push(key); },
  };
  new Function('exports', 'require', 'Date', js)(h,
    (name: string) => name === 'react-native' ? { Platform: { OS, Version } } : effects,
    { now: () => now });
  return { h, sent, wait: () => { now += 100; } };
}

test('Android bruker systemvalg, uten dobbeltklikk ved hold og meny', () => {
  const { h, sent, wait } = device('android');
  h.autoTap();
  assert.deepEqual(sent, []);
  h.holdFeedback();
  h.thud();
  wait();
  h.dragStart();
  wait();
  h.scrollTick();
  wait();
  h.select();
  wait();
  h.toggleFeedback(false);
  wait();
  h.gestureEnd();
  assert.deepEqual(sent, ['Long_Press', 'Drag_Start', 'Segment_Frequent_Tick', 'Segment_Tick', 'Toggle_Off', 'Gesture_End']);
});

test('eldre Android bruker støttede effekter', () => {
  const { h, sent, wait } = device('android', 29);
  h.select();
  wait();
  h.dragStart();
  wait();
  h.success();
  assert.deepEqual(sent, ['Clock_Tick', 'Long_Press', 'Context_Click']);
});

test('iPhone beholder eksisterende respons, web er stille', () => {
  for (const os of ['ios', 'web']) {
    const { h, sent } = device(os);
    h.autoTap();
    h.select();
    h.gestureEnd();
    assert.deepEqual(sent, os === 'ios' ? ['light', 'selection'] : []);
  }
});

test('halvt sveip på minispilleren gir ett klikk selv når fingeren beveger seg rundt terskelen', async () => {
  const layout = await import('../src/brettLayout.ts');
  const code = ts.transpileModule(readFileSync('src/components/SveipbarMini.tsx', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  let clicks = 0;
  let pan, avbryt, posisjon;
  let aapen = false;
  const refs = [];
  let refIndex = 0;
  const useRef = current => refs[refIndex++] ??= { current };
  const modules = {
    'react/jsx-runtime': { jsx() {}, jsxs() {} },
    react: { useEffect() {}, useState: () => [aapen, v => { aapen = v; }], useRef, useMemo: f => f() },
    'react-native': {
      Platform: { OS: 'android' }, StyleSheet: { create: s => s },
      Animated: { Value: class { setValue(v) { posisjon = v; } stopAnimation() {} interpolate() {} } },
      PanResponder: { create: p => { pan = p; return { panHandlers: p }; } },
    },
    '../brettLayout': layout,
    '../motion': { reduceMotion: () => true },
    '../tema': { useFarger: () => ({}), lagStil: lag => () => lag({}) },
    '../haptics': { select: () => clicks++ },
  };
  const mod = {};
  new Function('exports', 'require', code)(mod, name => modules[name] ?? {});
  const render = () => { refIndex = 0; mod.SveipbarMini({ children: fn => { avbryt = fn; } }); };
  render();
  assert.equal(avbryt, undefined);
  const move = dx => pan.onPanResponderMove(null, { dx, dy: 0 });
  pan.onPanResponderGrant();
  move(-30);
  assert.equal(clicks, 0);
  for (const dx of [-55, -56, -53, -95]) move(dx);
  pan.onPanResponderRelease(null, { dx: -95, dy: 0 });
  assert.equal(clicks, 1);
  pan.onPanResponderGrant();
  move(90);
  pan.onPanResponderRelease(null, { dx: 90, dy: 0 });
  assert.equal(clicks, 1);
  pan.onPanResponderGrant();
  move(-65);
  assert.equal(clicks, 2);
  pan.onPanResponderRelease(null, { dx: -65, dy: 0 });
  render();
  const forTrykk = clicks;
  avbryt();
  avbryt();
  assert.equal(posisjon, 0);
  assert.equal(clicks, forTrykk + 1);
  render();
  assert.equal(avbryt, undefined);
});
