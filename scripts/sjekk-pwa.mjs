// Sjekker PWA-oppsettet til Skjold Stack og Skjold Backup (kjøres av sjekk.yml):
// manifestet er gyldig og har ikonene Android trenger, sw.js og pwa.js kan leses, og alle filene sw.js legger i
// cachen finnes. Service workeren skal aldri cache API-et.
//   node scripts/sjekk-pwa.mjs stack/public backup/public
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

let feil = 0;
const nei = (m) => { console.error('Feil: ' + m); feil++; };

for (const pub of process.argv.slice(2)) {
  const m = JSON.parse(readFileSync(join(pub, 'manifest.webmanifest'), 'utf8'));
  for (const k of ['name', 'short_name', 'start_url', 'display', 'icons']) if (!m[k]) nei(`${pub}: manifestet mangler ${k}`);
  const ikoner = m.icons || [];
  if (!ikoner.some((i) => i.sizes === '192x192')) nei(`${pub}: mangler ikon 192x192`);
  if (!ikoner.some((i) => i.sizes === '512x512' && (i.purpose || 'any').includes('any'))) nei(`${pub}: mangler ikon 512x512`);
  if (!ikoner.some((i) => (i.purpose || '').includes('maskable'))) nei(`${pub}: mangler maskerbart ikon (adaptivt på Android)`);
  for (const i of ikoner) if (!existsSync(join(pub, i.src))) nei(`${pub}: ${i.src} finnes ikke`);

  for (const f of ['sw.js', 'pwa.js']) execFileSync(process.execPath, ['--check', join(pub, f)]);
  const sw = readFileSync(join(pub, 'sw.js'), 'utf8');
  const skall = JSON.parse(/const SKALL = (\[[\s\S]*?\]);/.exec(sw)[1].replace(/,\s*\]$/, ']'));
  for (const f of skall) {
    if (f.startsWith('/api/')) nei(`${pub}: sw.js cacher API-et (${f})`);
    else if (!existsSync(join(pub, f))) nei(`${pub}: sw.js cacher ${f}, men fila finnes ikke`);
  }
  if (!/startsWith\('\/api\/'\)/.test(sw)) nei(`${pub}: sw.js slipper ikke API-et rett gjennom`);
  const html = readFileSync(join(pub, 'index.html'), 'utf8');
  if (!html.includes('rel="manifest"')) nei(`${pub}: index.html lenker ikke til manifestet`);
  if (!html.includes('/pwa.js')) nei(`${pub}: index.html laster ikke pwa.js`);
  console.log(`${pub}: ${m.name}, ${ikoner.length} ikoner, ${skall.length} filer i skallet`);
}
process.exit(feil ? 1 : 0);
