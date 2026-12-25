import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const code = ts.transpileModule(readFileSync('src/faneTopp.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

for (const OS of ['android', 'ios']) {
  test(OS + ' ruller aktiv fane til toppen og beholder innrykket', () => {
    let blur, native, result;
    const modules = {
      react: { useRef: current => ({ current }), useCallback: cb => cb },
      'react-native': { Platform: { OS }, AppState: { currentState: 'active' } },
    './feilsok': { logg() {} },
      'expo-router': { useFocusEffect: cb => { blur = cb(); }, useScrollToTop: ref => { native = ref.current; } },
      './motion': { reduceMotion: () => false },
    };
    const mod = {};
    new Function('exports', 'require', code)(mod, name => modules[name]);
    const top = { current: null };
    const ref = mod.useFaneTopp(top);
    ref.current = { scrollTo: opts => { result = opts; } };
    assert.equal(mod.rullAktivFane('/playlist/1', '/library'), false);
    assert.equal(mod.rullAktivFane('/library', '/podcasts'), false);
    assert.equal(result, undefined);
    if (OS === 'android') {
      assert.equal(mod.rullAktivFane('/library', '/library'), true);
      blur();
      assert.equal(mod.rullAktivFane('/library', '/library'), false);
    } else {
      top.current = -96;
      native.scrollToTop();
    }
    assert.deepEqual(result, { y: OS === 'ios' ? -96 : 0, animated: true });
  });
}
