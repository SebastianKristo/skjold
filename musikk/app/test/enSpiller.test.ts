import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { StackRouter } from '../node_modules/expo-router/build/react-navigation/routers/StackRouter.js';
import { getSingularId } from '../node_modules/expo-router/build/utils/getSingularId.js';
import { lukkSpiller } from '../src/lukkSpiller.ts';

test('raske trykk, kø og tekst bruker samme spiller, ett sveip er nok', () => {
  const layout = readFileSync('app/_layout.tsx', 'utf8');
  assert.match(layout, /name="player"\s+dangerouslySingular/);
  const stack = StackRouter({});
  const options = { routeNames: ['(main)', 'player'], routeParamList: {}, routeGetIdList: { player: params => getSingularId('player', params) } };
  let state = { type: 'stack', key: 'root', routeNames: options.routeNames, index: 0, routes: [{ name: '(main)', key: 'bibliotek' }] };
  function dispatch(action) {
    state = stack.getStateForAction(state, action, options).state;
  }
  const router = {
    navigate: path => {
      const url = new URL(path, 'https://example.org');
      dispatch({ type: 'NAVIGATE', payload: { name: url.pathname.slice(1), params: Object.fromEntries(url.searchParams) } });
    },
    back: () => dispatch({ type: 'GO_BACK' }),
    canGoBack: () => state.index > 0,
    replace: () => assert.fail('Skal gå tilbake til biblioteket'),
  };
  const modules = { 'expo-router': { router }, 'react-native': { Platform: { OS: 'android' } }, '../modules/klang-airplay': {}, './brettLayout': {} };
  const code = ts.transpileModule(readFileSync('src/nav.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const nav = {};
  new Function('exports', 'require', code)(nav, key => modules[key]);
  for (const side of [undefined, undefined, 'queue', 'lyrics', undefined]) {
    nav.åpneSpiller(side);
    assert.deepEqual(state.routes.map(r => r.name), ['(main)', 'player']);
    assert.equal(state.routes[1].params?.side, side);
  }
  lukkSpiller(router);
  assert.deepEqual(state.routes.map(r => r.key), ['bibliotek']);
  nav.åpneSpiller();
  assert.equal(state.index, 1);
});
