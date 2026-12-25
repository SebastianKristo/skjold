import { test } from 'node:test';
import assert from 'node:assert/strict';
import { andel, forsteValg, innhold, kanImportere, oppsummering, type GammelStatus } from '../src/adminGammel.ts';

const b = (id: string, forslag: string | null) => ({ id, navn: id, epost: null, bilder: 10, album: 0, personer: 0, forslag });
const s = (x: Partial<GammelStatus> = {}): GammelStatus => ({
  tilstand: 'klar', mappe: '/gammel', kilde: 'database', merknader: [], brukere: [b('a', 'x'), b('b', null)], totalt: 20, resultat: null, feil: null, i_bruk: false, ...x,
});

test('import av gammel mappe: hver bruker må velges, og minst én skal være med', () => {
  const v = forsteValg(s());
  assert.deepEqual(v, { a: 'x', b: undefined });
  assert.equal(kanImportere(s(), v), false);
  assert.equal(kanImportere(s(), { ...v, b: null }), true);
  assert.equal(kanImportere(s(), { a: null, b: null }), false);
  assert.equal(kanImportere(s({ tilstand: 'importerer' }), { a: 'x', b: 'x' }), false);
});

test('import av gammel mappe: tekst og fremdrift', () => {
  assert.equal(innhold({ bilder: 1, album: 2, personer: 1 }), '1 bilde · 2 album · 1 person');
  const r = { nye: 3, fantes: 1, mangler: 1, album: 2, personer: 0, mapper: 0 };
  assert.equal(oppsummering(s({ resultat: r })), '3 nye bilder, 2 album, 1 fantes fra før. 1 bilde ble ikke med fordi filen mangler i mappen.');
  assert.match(oppsummering(s({ kilde: 'filer' })), /bakgrunnen/);
  assert.equal(andel(s({ resultat: r })), 0.25);
  assert.equal(andel(s({ totalt: 0, resultat: r })), 0);
});
