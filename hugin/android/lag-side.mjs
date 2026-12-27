// Lager den lokale siden i appen fra nettappen til Hugin (SebastianKristo/skjold-os, mobil-start/hugin/public/index.html):
//   node lag-side.mjs /sti/til/mobil-start/hugin
// Siden åpnes fra fil, så manifestet og ikonadressene erstattes med ikonet selv.
import { readFileSync, writeFileSync } from 'node:fs';
const kilde = process.argv[2];
const side = readFileSync(kilde + '/public/index.html', 'utf8');
const ikon = readFileSync(kilde + '/public/icons/hugin-48.png').toString('base64');
const [forste, resten] = [side.slice(0, 2000), side.slice(2000)];
const hode = forste
  .replace('<link rel="manifest" href="/hugin.webmanifest">', '')
  .replace('<link rel="icon" href="/icons/hugin-48.png">', `<link rel="icon" href="data:image/png;base64,${ikon}">`)
  .replace('<link rel="apple-touch-icon" href="/icons/hugin-180.png">', '');
if (/href="\//.test(hode) || !hode.includes('<title>Hugin')) throw Error('Hodet i nettappen har en ny form');
writeFileSync(new URL('app/src/main/assets/Hugin.html', import.meta.url), hode + resten);
