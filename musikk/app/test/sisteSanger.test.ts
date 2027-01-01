import test from 'node:test';
import assert from 'node:assert/strict';
import { nyesteAlbum, sisteSanger } from '../src/sisteSanger.ts';

const artist = 'Nordlys';
const spor = (title: string, year?: number) => ({ title, id: title, artist, year, sourceId: 'demo' });

test('Nyeste album bruker år og begrenser antall oppslag uten å sortere originalen', () => {
  const album = [2019, 2024, 2023, 2022, undefined].map(y => spor(String(y), y));
  assert.deepEqual(nyesteAlbum([...album, album[1]]).map(x => x.year), [2024, 2023, 2022]);
  assert.equal(album[0].year, 2019);
});

test('Siste sanger viser fem, beholder rekkefølge innen året og utelater andre artister', () => {
  const liste = [spor('uten år'), { ...spor('gjest', 2025), artist: 'Andre' }, spor('eldst', 2010),
    spor('en', 2024), spor('to', 2024), spor(' EN ', 2024), spor('tre', 2025), spor('fire', 2020), spor('fem', 2019)];
  assert.deepEqual(sisteSanger(artist, liste).map(x => x.title), ['tre','en','to','fire','fem']);
});

test('Singeltreff krever rett artist og entydig år. Lokale spor foretrekkes', () => {
  const singel = { artist, title: 'Dag', kind: 'album' as const, url: 'a', year: 2024, have: false };
  const katalog = { name: artist, albums: [], singles: [singel], songs: [{ artist, title: 'Dag', kind: 'song' as const, url: 'b', have: false }] };
  assert.equal(sisteSanger(artist, [], katalog)[0].year, 2024);
  assert.equal(sisteSanger(artist, [spor('Dag', 2023)], katalog)[0].track?.id, 'Dag');
  assert.deepEqual(sisteSanger(artist, [], { ...katalog, singles: [{ ...singel, artist: 'Andre' }] }), []);
  assert.deepEqual(sisteSanger(artist, [], { ...katalog, singles: [singel, { ...singel, year: 2022 }] }), []);
});
