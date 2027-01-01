import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

function last(fil, moduler, klokke) {
  const kode = ts.transpileModule(readFileSync(fil, 'utf8'), {
    fileName: fil,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const ut = {};
  new Function('require', 'exports', ...Object.keys(klokke), kode)(
    navn => moduler[navn] ?? {}, ut, ...Object.values(klokke));
  return ut;
}

test('QR venter på svar før neste sjekk og stopper ved lukking', async () => {
  let lukk, svar;
  const ur = new Map();
  const { QrLogin } = last('src/components/QrLogin.tsx', {
    react: { useState: v => [v, () => {}], useEffect: fn => { lukk = fn(); } },
    'react/jsx-runtime': { jsx: () => null, jsxs: () => null },
    'react-native': { useWindowDimensions: () => ({ width: 320, fontScale: 1 }) },
    '../tema': { lagStil: () => () => ({}), useFarger: () => ({}) },
    '../innlogging': { innlogging: {
      qrStart: async () => ({ id: 'test', k: 'test' }),
      qrVent: () => new Promise(resolve => { svar = resolve; }),
    } },
  }, {
    setTimeout: (fn, ms) => { ur.set(ms, fn); return ms; },
    clearTimeout: id => ur.delete(id),
  });
  QrLogin({ serverUrl: 'https://musikk.eksempel.no' });
  await Promise.resolve();
  const sjekk = ur.get(2000);
  ur.delete(2000);
  const venter = sjekk();
  assert.equal(ur.has(2000), false);
  lukk();
  svar('pending');
  await venter;
  assert.equal(ur.size, 0);
});

test('to varselbjeller deler timer og henter ikke i bakgrunnen', async () => {
  const rydd = [];
  const app = { currentState: 'active', addEventListener: () => ({ remove() {} }) };
  let antall = 0, kall = 0, tick;
  const { useNotificationCount } = last('src/notifications.ts', {
    react: { useSyncExternalStore() {}, useEffect: fn => rydd.push(fn()) },
    'react-native': { AppState: app },
    './features': { YUBAL_ENABLED: true },
    './storage': { getItem: async () => null },
    './api': { api: { loggedIn: true, user: { id: 1 }, yubal: async () => { kall++; return { jobs: [] }; } } },
  }, {
    setInterval: fn => { tick = fn; return ++antall; },
    clearInterval: () => antall--,
  });
  useNotificationCount();
  useNotificationCount();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(antall, 1);
  assert.equal(kall, 1);
  app.currentState = 'background';
  await tick();
  assert.equal(kall, 1);
  rydd[0]();
  assert.equal(antall, 1);
  app.currentState = 'active';
  await tick();
  assert.equal(kall, 2);
  rydd[1]();
  assert.equal(antall, 0);
});

test('spillerglass venter på fullført åpning og aktiveres igjen etter bakgrunn', () => {
  let ferdig, endre, plass, første = true;
  const verdier = [];
  const jsx = (type, props) => props;
  const { SpillerArk } = last('src/components/SpillerArk.native.tsx', {
    react: {
      useState(v) {
        const i = plass++;
        if (første) verdier[i] = v;
        return [verdier[i], neste => { verdier[i] = neste; }];
      },
      useEffect(fn) { if (første) fn(); }, useLayoutEffect() {},
      useRef: current => ({ current }), useMemo: fn => fn(),
    },
    'react/jsx-runtime': { jsx },
    'react-native': {
      Platform: { OS: 'ios' }, useWindowDimensions: () => ({ width: 402, height: 874 }),
      AppState: { currentState: 'active', addEventListener: (_, fn) => { endre = fn; } },
    },
    'react-native-reanimated': {
      default: {}, useSharedValue: value => ({ value }), useAnimatedStyle: fn => fn(),
      Easing: { bezier() {} }, withTiming: (_, __, fn) => { ferdig = fn; },
    },
    'react-native-worklets': { scheduleOnRN: (fn, ...args) => fn(...args) },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ bottom: 34 }) },
    'expo-router': { useNavigation() {} },
    '../tema': { useFarger: () => ({}) }, '../motion': { useReduceMotion: () => false },
    '../lukkSpiller': { spillerRamme: () => ({}) },
    './Glass': { LIQUID_GLASS: true, SpillerGlassKlart: {} },
  }, {});
  function glass() {
    plass = 0;
    const visning = SpillerArk({ children: () => null });
    første = false;
    assert.equal(visning.style[1].opacity, 1);
    assert.equal(visning.children.style[1].opacity, 1);
    return visning.children.children.value;
  }
  assert.equal(glass(), false);
  ferdig(false);
  assert.equal(glass(), false);
  ferdig(true);
  assert.equal(glass(), true);
  endre('background');
  assert.equal(glass(), false);
  endre('active');
  assert.equal(glass(), true);
});

test('spillerglass krever både mål og ferdig åpning, uten å bytte knapp', () => {
  let klart = false, plass, neste;
  const verdier = [];
  const jsx = (type, props) => ({ type, props });
  const { Glass } = last('src/components/Glass.tsx', {
    react: {
      createContext() {}, useContext: () => klart,
      useState(v) {
        const i = plass++;
        return [verdier[i] ?? v, verdi => { verdier[i] = verdi; }];
      },
      useEffect(fn) { fn(); },
    },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { Platform: { OS: 'ios' }, StyleSheet: {} },
    '../tema': { lagStil: () => () => ({}), useFarger: () => ({}) },
    'expo-glass-effect': { isLiquidGlassAvailable: () => true, GlassView: 'GlassView' },
  }, { requestAnimationFrame: fn => { neste = fn; } });
  const knapp = Glass({ spillerflate: true, interactive: true, children: 'Kø' });
  const vis = () => { plass = 0; return knapp.type(knapp.props).props; };
  assert.equal(Glass({}).props.glassEffectStyle, 'regular');
  assert.equal(vis().glassEffectStyle, 'none');
  vis().onLayout();
  assert.equal(vis().glassEffectStyle, 'none');
  assert.equal(neste, undefined);
  klart = true;
  assert.equal(vis().glassEffectStyle, 'none');
  neste();
  neste();
  assert.equal(vis().glassEffectStyle, 'regular');
  assert.equal(vis().isInteractive, true);
  klart = false;
  assert.equal(vis().glassEffectStyle, 'none');
});
