import ts from 'typescript';
import { defineConfig } from 'vitest/config';

// Testene dekker den rene logikken i src/logikk (uten React Native): filtyper, MIME, «Ny»-malene og filer fra andre apper.
//
// Drive-klienten i drive/app/src/core deles med Drive-appen (se src/drive.ts). Vite vil lese tsconfig-en der, som
// arver fra expo/tsconfig.base i drive/app/node_modules; den finnes ikke når bare denne appen er installert. Derfor
// oversettes de filene med TypeScript selv, uten å lese tsconfig-en der.
const KJERNE = /[\\/]drive[\\/]app[\\/]src[\\/]core[\\/]/;
const kjerne = {
  name: 'drive-kjerne',
  enforce: 'pre',
  transform(code, id) {
    if (!KJERNE.test(id)) return null;
    const ut = ts.transpileModule(code, { fileName: id, compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, sourceMap: false } });
    return { code: ut.outputText, map: null };
  },
};

export default defineConfig({
  plugins: [kjerne],
  oxc: { exclude: [KJERNE] },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
