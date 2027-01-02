import assert from 'node:assert/strict';
import test from 'node:test';
import { dagdel, laerSmak, lesSmak, rangerRadio, tidsforslag } from '../src/smak.ts';
import { justeringTekst, lesJusteringer, nyJustering } from '../src/ordtid.ts';
import { lesData, telefonBibliotek } from '../src/telefonBibliotek.ts';

const kl = (dag: number, time: number) => new Date(2027, 0, dag, time, 15).getTime();
const iso = (dag: number, time: number) => new Date(kl(dag, time)).toISOString();

test('forslag etter tid på døgnet: det du hører om morgenen kommer først om morgenen', () => {
  const historikk = [
    { id: 'kveld', tid: iso(1, 21) }, { id: 'kveld', tid: iso(2, 22) }, { id: 'kveld', tid: iso(3, 20) },
    { id: 'morgen', tid: iso(1, 7) }, { id: 'morgen', tid: iso(2, 8) },
    { id: 'ny', tid: iso(4, 14) }, { id: 'ødelagt', tid: 'ikke en dato' },
  ];
  const artist = () => undefined;
  assert.equal(dagdel(new Date(kl(5, 7))), 1);
  assert.deepEqual(tidsforslag(historikk, artist, kl(5, 7)), ['morgen', 'kveld', 'ny']);
  assert.deepEqual(tidsforslag(historikk, artist, kl(5, 21)), ['kveld', 'morgen', 'ny']);
  assert.deepEqual(tidsforslag([], artist, kl(5, 7)), []);
});

test('høyst to sanger per artist blant de første forslagene', () => {
  const historikk = ['a1', 'a2', 'a3', 'b1'].flatMap((id, i) => Array.from({ length: 5 - i }, () => ({ id, tid: iso(1, 9) })));
  assert.deepEqual(tidsforslag(historikk, (id) => (id[0] === 'a' ? 'Liv' : 'Nordlys'), kl(2, 9)), ['a1', 'a2', 'b1', 'a3']);
});

test('radioen lærer: hopp trekker ned, hørt ferdig trekker opp', () => {
  let s = laerSmak({}, 'Liv & Venner', 4000, 200_000);
  assert.deepEqual(s, { liv: -2 });
  s = laerSmak(s, 'Liv', 190_000, 200_000);
  assert.deepEqual(s, { liv: -1 });
  // Midt i sangen sier ingenting, og korte snutter regnes ikke som hopp.
  assert.equal(laerSmak(s, 'Liv', 90_000, 200_000), s);
  assert.equal(laerSmak(s, 'Liv', 20_000, 45_000), s);
  assert.deepEqual(laerSmak({ liv: -1 }, 'liv', 50_000, 55_000), {});
  for (let i = 0; i < 20; i++) s = laerSmak(s, 'Liv', 1000, 200_000);
  assert.deepEqual(s, { liv: -10 });
  assert.deepEqual(lesSmak({ a: 1, b: 'x', c: 0 }), { a: 1 });
  assert.deepEqual(lesSmak([1]), {});
});

test('radioen tar ut artister du hopper over, men tømmes aldri', () => {
  const spor = ['Liv', 'Nordlys', 'Fjell', 'Liv', 'Hav', 'Sti', 'Elv'].map((artist, i) => ({ artist, i }));
  assert.deepEqual(rangerRadio(spor, { liv: -6, fjell: -2 }).map((t) => t.i), [1, 4, 5, 6, 2]);
  assert.equal(rangerRadio(spor.slice(0, 4), { liv: -6, nordlys: -6, fjell: -6 }).length, 4);
  assert.deepEqual(rangerRadio(spor, {}), spor);
});

test('uten server: hopp lagres, teller ikke som avspilling, og forsiden følger døgnet', () => {
  let fil = '';
  const tid = { naa: kl(6, 8) };
  const b = telefonBibliotek(lesData(null), { lagre: (d) => { fil = JSON.stringify(d); }, feil: (m) => new Error(m), naa: () => tid.naa });
  const spill = (id: string, artist: string, playedMs: number) => b.kall('/api/plays', 'POST', { trackId: id, title: id, artist, durationMs: 200_000, playedMs });
  spill('youtube:aaaaaaaaaaa', 'Liv', 3000);
  assert.deepEqual(JSON.parse(fil).historikk, []);
  assert.deepEqual(JSON.parse(fil).smak, { liv: -2 });
  spill('youtube:bbbbbbbbbbb', 'Nordlys', 195_000);
  tid.naa = kl(6, 21);
  spill('youtube:ccccccccccc', 'Hav', 100_000);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const hjem = () => (b.kall('/api/home', 'GET') as any).quickTracks.map((t: { id: string }) => t.id[8]);
  assert.deepEqual(hjem(), ['c', 'b']);
  tid.naa = kl(7, 8);
  assert.deepEqual(hjem(), ['b', 'c']);
  assert.deepEqual(lesData(fil).smak, { liv: -2, nordlys: 1 });
  assert.deepEqual(b.ranger([{ artist: 'Liv' }, { artist: 'Hav' }]), [{ artist: 'Hav' }, { artist: 'Liv' }]);
});

test('tidsjustering av tekst: trinn, grenser og nullstilling', () => {
  let k = nyJustering({}, 'a', 250);
  k = nyJustering(k, 'a', 250);
  assert.deepEqual(k, { a: 500 });
  assert.deepEqual(nyJustering(k, 'a', -500), {});
  assert.deepEqual(nyJustering({}, 'a', -99_999), { a: -10_000 });
  assert.deepEqual([justeringTekst(0), justeringTekst(500), justeringTekst(-1250)], ['I takt', '+0,50 s', '−1,25 s']);
  let mange: Record<string, number> = {};
  for (let i = 0; i < 305; i++) mange = nyJustering(mange, 's' + i, 250);
  assert.equal(Object.keys(mange).length, 300);
  assert.equal(mange.s0, undefined);
  assert.deepEqual(lesJusteringer('{"a":250,"b":"x","c":0,"d":99999}'), { a: 250 });
  assert.deepEqual(lesJusteringer('{'), {});
});
