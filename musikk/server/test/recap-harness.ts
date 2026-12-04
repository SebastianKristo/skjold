// Falsk server med et år med lytting (med utgivelsesår), til skjermbilder av Recap og musikkalderen.
//   npx tsx test/recap-harness.ts ../app/dist [port]
import { buildApp } from '../src/app.js';
import { Db } from '../src/db.js';
import { fakeNavidrome } from './fakes.js';

const webDir = process.argv[2];
const port = Number(process.argv[3] ?? 4748);
const nd = await fakeNavidrome();
const db = new Db(':memory:');
const { app } = await buildApp({ config: { port, host: '127.0.0.1', dataDir: ':memory:', password: 'klang', webDir }, db });
await app.inject({ method: 'POST', url: '/api/sources', headers: { authorization: `Bearer ${(await app.inject({ method: 'POST', url: '/api/auth/login', payload: { password: 'klang' } })).json().token}` }, payload: { kind: 'navidrome', name: 'Navidrome', url: nd.url, username: 'klang', password: 'hemmelig' } });

// Oppdiktede artister og sanger. Mest fra midten av 2000-tallet, litt 80-tall og litt nytt.
const year = new Date().getFullYear();
const sanger: [string, string, string, number, number][] = [
  ['Lyset over Lofoten', 'Nordlys Kvartett', 'Indie', 2004, 46],
  ['Når byen sover', 'Fjordlinjen', 'Pop', 2005, 38],
  ['Glassvegger', 'Kari Vinter', 'Pop', 2003, 31],
  ['Saltvann', 'Bølgeslag', 'Rock', 2006, 27],
  ['Midnattsbussen', 'Midnattsklubben', 'Elektronisk', 2004, 24],
  ['Kassettbånd', 'Radiostjerna', 'Synthpop', 1984, 22],
  ['Neonregn', 'Radiostjerna', 'Synthpop', 1986, 14],
  ['Sommer i Sandefjord', 'Fjordlinjen', 'Pop', 2007, 18],
  ['Telefonkiosken', 'Dovregubbens Hall', 'Rock', 1979, 12],
  ['Snøfonn', 'Kari Vinter', 'Pop', 2021, 15],
  ['Ny dag', 'Aske og Glør', 'Indie', 2024, 12],
  ['Fyrlykta', 'Nordlys Kvartett', 'Indie', 2002, 16],
];
for (const [i, [title, artist, genre, y, n]] of sanger.entries()) {
  for (let k = 0; k < n; k++) {
    const m = ((k * 7 + i) % 11) + 1;
    db.addPlay({ user_id: 1, track_id: `navidrome:x-${i}`, source_id: 'navidrome', title, artist, album: null, album_id: null, cover_id: null, genre, duration_ms: 210_000, played_ms: 210_000, played_at: `${year}-${String(m).padStart(2, '0')}-${String((k % 27) + 1).padStart(2, '0')}T18:00:00.000Z`, year: y });
  }
}
await app.listen({ port, host: '127.0.0.1' });
console.log(`KLAR http://127.0.0.1:${port}`);
