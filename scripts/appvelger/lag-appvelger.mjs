// Lager skjold-appvelger.js (appvelgeren for web) fra malen og logoene, og kopierer den dit den brukes.
// Kjør: node scripts/appvelger/lag-appvelger.mjs
// Kopiene: Backup, Stack, Glimt, Notat, Lab, Skriv og Media web. Expo-appene (Bilder, Musikk) bruker logo/*.png i
// assets/apper/, Drive i drive/web/public/logo/. Lista over tjenestene på serverne står i SKJOLD_APPER (appvelger.js/.ts).
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const her = dirname(fileURLToPath(import.meta.url));
const rot = join(her, '..', '..');
const ider = ['musikk', 'media', 'bilder', 'drive', 'kontor', 'skriv', 'notat', 'glimt', 'stack', 'backup', 'lab', 'kalender', 'huske', 'cloud'];
const logoer = ider.map((id) => `  ${id}: 'data:image/png;base64,${readFileSync(join(her, 'logo', `${id}.png`)).toString('base64')}',`).join('\n');
const ut = join(her, 'skjold-appvelger.js');
writeFileSync(ut, readFileSync(join(her, 'skjold-appvelger.mal.js'), 'utf8').replace('__LOGOER__', `{\n${logoer}\n}`));
const medTyper = ['media/web/src/skjold', 'skriv/apps/web/src'];
for (const mål of ['backup/public', 'stack/public', 'glimt/public', 'notat/src', 'lab/public/js', ...medTyper]) {
  copyFileSync(ut, join(rot, mål, 'skjold-appvelger.js'));
  if (medTyper.includes(mål)) copyFileSync(join(her, 'skjold-appvelger.d.ts'), join(rot, mål, 'skjold-appvelger.d.ts'));
}
console.log('Laget', ut);
