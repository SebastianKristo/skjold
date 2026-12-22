// Bare kontrollerte originaler skal telle i fremdriften.
import { needsBackup } from '../src/backup/live.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  UstottetFiltype, albumTekst, albumTilstand, aldriSett, lesKontroll, kvittering, lesKvitteringer, deler, merkFunnet, restRader, serverSporsmal, tom, trykkAlbum, utenUtelatt, type AlbumValg,
} from '../src/backup/fremdrift.ts';

const bilde = (id: string, mtime = 100, live = false) => ({ id, filename: `IMG_${id}.HEIC`, creationTime: 1_700_000_000_123.4, modificationTime: mtime, mediaType: 'photo', mediaSubtypes: live ? ['livePhoto'] : [] });
const erLive = (a: { mediaSubtypes?: string[] }) => Boolean(a.mediaSubtypes?.includes('livePhoto'));

test('bare bilder som aldri er sett, spørres om hos serveren (ikke de som er endret)', () => {
  const done = { A: 100, B: 50 };
  assert.deepEqual(aldriSett([bilde('A'), bilde('B'), bilde('C')], done).map((a) => a.id), ['C']);
});

test('spørsmålet til serveren: id, filnavn og tidspunkt i hele ms', () => {
  assert.deepEqual(serverSporsmal(bilde('A')), { id: 'A', name: 'IMG_A.HEIC', taken: 1_700_000_000_123 });
});

test('deler en lang liste i biter', () => {
  assert.deepEqual(deler([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(deler([], 500), []);
});

test('samme id er ikke nok, og begge delene av et Live Photo må bekreftes', () => {
  const done: Record<string, number> = {};
  const liveDone: Record<string, number> = {};
  const a = bilde('A', 7);
  const b = bilde('B', 8, true);
  const treff = new Set(['A', 'B']);
  assert.equal(merkFunnet(a, 'fil', undefined, treff, done, liveDone, erLive), false);
  treff.add('fil');
  assert.equal(merkFunnet(a, 'fil', undefined, treff, done, liveDone, erLive), true);
  assert.equal(merkFunnet(b, 'fil', undefined, treff, done, liveDone, erLive), false);
  assert.equal(merkFunnet(b, 'fil', 'mov', treff, done, liveDone, erLive), false);
  assert.deepEqual(done, { A: 7 });
  assert.deepEqual(liveDone, {});
  treff.add('mov');
  assert.equal(merkFunnet(b, 'fil', 'mov', treff, done, liveDone, erLive), true);
  assert.deepEqual(done, { A: 7, B: 8 });
  assert.deepEqual(liveDone, { B: 8 });
});

test('4640 bilder der serveren har 4621: 4621 tatt vare på med en gang, 19 igjen', () => {
  const alle = Array.from({ length: 4640 }, (_, i) => bilde(String(i)));
  const done: Record<string, number> = {};
  const funnet = new Set(alle.slice(0, 4621).map((a) => a.id));
  let merket = 0;
  for (const del of deler(aldriSett(alle, done), 500)) {
    for (const a of del) if (merkFunnet(a, a.id, undefined, funnet, done, {}, erLive)) merket++;
  }
  assert.equal(merket, 4621);
  assert.equal(alle.filter((a) => done[a.id] !== a.modificationTime).length, 19);
  // Neste oppstart: ingenting å spørre om på nytt.
  assert.equal(aldriSett(alle, done).length, 19);
});

test('tømmer lageret uten å bytte objektet (en runde som pågår, ser endringen)', () => {
  const done: Record<string, number> = { A: 1, B: 2 };
  const ref = done;
  tom(done);
  assert.equal(ref, done);
  assert.deepEqual(done, {});
});

test('lista over det som gjenstår, med grunn', () => {
  const rader = restRader([bilde('A'), bilde('B'), bilde('C'), bilde('D'), bilde('E')], {
    feil: { B: 'Opplastingen av IMG_B.HEIC feilet (500).' }, utsatt: new Set(['C']), naa: 'A', hindring: 'Venter på Wi-Fi', icloud: new Set(['D']),
  });
  assert.deepEqual(rader.map((r) => r.grunn), [
    'Behandles nå', 'Feilet: Opplastingen av IMG_B.HEIC feilet (500).', 'Stor video. Venter på lokalt nett', 'Originalen hentes fra iCloud', 'Venter på Wi-Fi',
  ]);
  assert.equal(restRader([bilde('A')], { feil: {}, utsatt: new Set(), naa: null, hindring: null })[0].grunn, 'I kø');
});

const album = [{ id: '1', title: 'Nylige' }, { id: '2', title: 'Skjermbilder' }, { id: '3', title: 'Ferie' }, { id: '4', title: 'Hytta' }, { id: '5', title: 'Mat' }];

test('teksten om hvilke album som er med', () => {
  assert.equal(albumTekst({ allPhotos: true, albumIds: [], excludedAlbumIds: [] }, album), 'Alle bilder og videoer');
  assert.equal(albumTekst({ allPhotos: true, albumIds: [], excludedAlbumIds: ['2'] }, album), 'Alle bilder og videoer, uten Skjermbilder');
  assert.equal(albumTekst({ allPhotos: false, albumIds: ['1', '3', '4', '5'], excludedAlbumIds: [] }, album), 'Nylige, Ferie, Hytta og 1 til');
  assert.equal(albumTekst({ allPhotos: false, albumIds: [], excludedAlbumIds: [] }, album), 'Ingen album valgt');
  assert.equal(albumTekst({ allPhotos: false, albumIds: ['9'], excludedAlbumIds: [] }, []), 'Valgte album');
});

test('trykk på album: ingen → med → uten → ingen, og bare utenfor når hele biblioteket er med', () => {
  let v: AlbumValg = { allPhotos: false, albumIds: [], excludedAlbumIds: [] };
  v = { ...v, ...trykkAlbum(v, '2') };
  assert.equal(albumTilstand(v, '2'), 'med');
  v = { ...v, ...trykkAlbum(v, '2') };
  assert.equal(albumTilstand(v, '2'), 'uten');
  assert.deepEqual(v.albumIds, []);
  v = { ...v, ...trykkAlbum(v, '2') };
  assert.equal(albumTilstand(v, '2'), 'ingen');
  let alle: AlbumValg = { allPhotos: true, albumIds: [], excludedAlbumIds: [] };
  alle = { ...alle, ...trykkAlbum(alle, '2') };
  assert.equal(albumTilstand(alle, '2'), 'uten');
  alle = { ...alle, ...trykkAlbum(alle, '2') };
  assert.equal(albumTilstand(alle, '2'), 'ingen');
});

test('bilder i album som holdes utenfor, tas ikke med', () => {
  assert.deepEqual(utenUtelatt([bilde('A'), bilde('B')], new Set(['B'])).map((a) => a.id), ['A']);
});

test('en eldre server kan be om filer, men gamle treff bekrefter ikke innhold', () => {
  const a = 'a'.repeat(40), b = 'b'.repeat(40);
  const gammel = lesKontroll({ existing: [{ checksum: a, is_trashed: true }], missing: [b] });
  assert.equal(gammel.verified.size, 0);
  assert.deepEqual([...gammel.mangler!], [b]);
  const ny = lesKontroll({ verified: [a], blocked: [b] });
  assert.equal(ny.mangler, null);
  assert.equal(ny.verified.has(a), true);
  assert.equal(ny.blocked.has(b), true);
  assert.throws(() => lesKontroll({ verified: [null], blocked: [] }));
  assert.throws(() => lesKontroll(null));
});

test('150 000 oppføringer, avbrudd og gjenopptakelse med 15 000 ufullstendige levende bilder', () => {
  const done: Record<string, number> = {}, live: Record<string, number> = {};
  const treff = new Set(['bilde', 'film']);
  for (let i = 0; i < 150_000; i++) {
    merkFunnet(bilde(String(i), 1, i % 5 === 0), 'bilde', i % 10 ? 'film' : undefined, treff, done, live, erLive);
  }
  assert.equal(Object.keys(done).length, 135_000);
  const lagret = JSON.parse(JSON.stringify(done));
  for (let i = 0; i < 150_000; i += 10) {
    assert.equal(lagret[i], undefined);
    merkFunnet(bilde(String(i), 1, true), 'bilde', 'film', treff, lagret, live, erLive);
  }
  assert.equal(Object.keys(lagret).length, 150_000);
  assert.equal(Object.keys(live).length, 30_000);
});

test('avbrudd etter 103 av 257 filer fortsetter på 104 selv med ufullstendig siste linje', () => {
  const alle = Array.from({ length: 257 }, (_, i) => bilde(String(i + 1), i + 0.125, i % 2 === 0));
  const tekst = alle.slice(0, 103).map((a, i) => kvittering(a, erLive(a), 257, i + 1)).join('') + '\n["104",';
  const done = {}, live = {};
  assert.deepEqual(lesKvitteringer(tekst, done, live), { total: 257, backedUp: 103 });
  assert.deepEqual(alle.filter((a) => needsBackup(a, done, live)), alle.slice(103));
  assert.equal(needsBackup(bilde('1', 42, true), done, live), true);
  assert.equal(needsBackup(bilde('2', 1.125, true), done, live), true);
  const ny = tekst + kvittering(alle[103], false, 257, 104);
  lesKvitteringer(ny, done, live);
  lesKvitteringer(ny, done, live);
  assert.deepEqual(alle.filter((a) => needsBackup(a, done, live)), alle.slice(104));
});

test('en mislykket kontroll eller en ufullstendig Live Photo kan ikke gi kvittering', () => {
  const a = bilde('A', 22, true);
  const done = {}, live = {};
  const ok = merkFunnet(a, 'foto', 'video', new Set(['foto']), done, live, erLive);
  assert.equal(ok, false);
  assert.equal(lesKvitteringer('\n["A",22,true,3,4]\nnull\n["A",22]', done, live), undefined);
  assert.equal(needsBackup(a, done, live), true);
});

test('Avvist PSD står som ubekreftet med egen grunn mens neste bilde behandles', () => {
  const fil = { id: '1', filename: 'original.PSD', creationTime: 1, modificationTime: 1 };
  const rader = restRader([fil, { ...fil, id: '2', filename: 'neste.jpg' }], {
    feil: { '1': new UstottetFiltype(fil.filename).message }, utsatt: new Set(), naa: '2', hindring: null,
  });
  assert.match(rader[0].grunn, /støtter ikke PSD-filer.*ikke sikkerhetskopiert/);
  assert.equal(rader[1].grunn, 'Behandles nå');
});
