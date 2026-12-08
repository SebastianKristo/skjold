// Lager skjold-appvelger.js (appvelgeren for web) fra malen og logoene, og kopierer den dit den brukes.
// Kjør: node scripts/appvelger/lag-appvelger.mjs
// Musikk, Skriv og Notat har sin egen kopi i de gamle repoene (skjold-klang, latex-editor, notat-program);
// kopier fila dit også når den endres. Expo-appene (Bilder, Musikk) bruker logo/*.png i assets/apper/.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const her = dirname(fileURLToPath(import.meta.url));
const rot = join(her, '..', '..');
const ider = ['musikk', 'media', 'bilder', 'drive', 'kontor', 'skriv', 'notat', 'glimt', 'stack', 'backup', 'lab', 'kalender', 'cloud'];
const logoer = ider.map((id) => `  ${id}: 'data:image/png;base64,${readFileSync(join(her, 'logo', `${id}.png`)).toString('base64')}',`).join('\n');
const ut = join(her, 'skjold-appvelger.js');
writeFileSync(ut, readFileSync(join(her, 'skjold-appvelger.mal.js'), 'utf8').replace('__LOGOER__', `{\n${logoer}\n}`));
for (const mål of ['backup/public', 'stack/public', 'glimt/public', 'media/web/src/skjold']) {
  copyFileSync(ut, join(rot, mål, 'skjold-appvelger.js'));
  if (mål.includes('/src/')) copyFileSync(join(her, 'skjold-appvelger.d.ts'), join(rot, mål, 'skjold-appvelger.d.ts'));
}
console.log('Laget', ut);
