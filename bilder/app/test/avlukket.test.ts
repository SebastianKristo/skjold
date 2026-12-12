// Avlukkede mapper og «Importer fra Immich til en annen bruker»: ren logikk (npm test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UNLOCK_MS, UnlockMemory, destLabel, folderFrom, folderSubtitle, importBody, planProblem, unlockMethods } from '../src/avlukketLogikk.ts';

test('mappe fra serveren', () => {
  const f = folderFrom({ id: 'f1', name: 'Runes bilder', require_unlock: true, has_pin: false, asset_count: 12, cover_asset_id: null });
  assert.deepEqual(f, { id: 'f1', name: 'Runes bilder', requireUnlock: true, hasPin: false, count: 12, coverId: null });
  assert.equal(folderSubtitle(f), '12 bilder · låst');
  assert.equal(folderSubtitle({ count: 1, requireUnlock: false }), '1 bilde · vises bare her');
});

test('opplåsing: Face ID (lagret PIN-kode) på telefonen, PIN eller passord ellers', () => {
  assert.deepEqual(unlockMethods({ platform: 'ios', biometrics: true, hasPin: true }), ['biometri', 'pin']);
  // Uten PIN-kode er det ingenting å huske bak Face ID: passordet, eller en ny PIN-kode uten passord.
  assert.deepEqual(unlockMethods({ platform: 'ios', biometrics: true, hasPin: false }), ['passord']);
  assert.deepEqual(unlockMethods({ platform: 'ios', biometrics: true, hasPin: false, hasPassword: false }), ['ny-pin']);
  assert.deepEqual(unlockMethods({ platform: 'android', biometrics: false, hasPin: true }), ['pin']);
  assert.deepEqual(unlockMethods({ platform: 'web', biometrics: true, hasPin: true }), ['pin']);
  assert.deepEqual(unlockMethods({ platform: 'web', biometrics: false, hasPin: false }), ['passord']);
  const m = new UnlockMemory();
  assert.equal(m.isOpen('f1', 1000), false);
  m.unlock('f1', 'f1.k.s', 1000);
  m.unlock('f2', null, 1000);
  assert.equal(m.isOpen('f1', 1000 + UNLOCK_MS - 1), true);
  assert.deepEqual(m.keys(1000 + UNLOCK_MS - 1), ['f1.k.s']);
  assert.equal(m.isOpen('f1', 1000 + UNLOCK_MS), false);
  assert.deepEqual(m.keys(1000 + UNLOCK_MS), []);
  m.unlock('f1', 'f1.k.s', 5000);
  m.lock('f1');
  assert.equal(m.isOpen('f1', 5001), false);
  m.unlock('f1', 'f1.k.s', 5000);
  m.lockAll();
  assert.equal(m.isOpen('f1', 5001), false);
});

test('import til en annen bruker: valg og kropp', () => {
  assert.match(planProblem({})!, /Immich-brukeren/);
  assert.match(planProblem({ immichId: 'i', userId: 'u', dest: { kind: 'folder' } })!, /Runes bilder/);
  assert.match(planProblem({ immichId: 'i', userId: 'u', dest: { kind: 'album', albumName: '  ' } })!, /album/);
  assert.equal(planProblem({ immichId: 'i', userId: 'u', dest: { kind: 'library' }, onDuplicate: 'skip' }), null);

  const ny = importBody({ immichId: 'i', userId: 'u', dest: { kind: 'folder', folderName: ' Runes bilder ', requireUnlock: true }, onDuplicate: 'move' }, { mode: 'link' });
  assert.deepEqual(ny, {
    mode: 'link', immich_id: 'i', user_id: 'u', dest: { kind: 'folder', folder_name: 'Runes bilder', require_unlock: true }, on_duplicate: 'move', albums: false,
  });
  const fins = importBody({ immichId: 'i', userId: 'u', dest: { kind: 'folder', folderId: 'f1' }, onDuplicate: 'skip' });
  assert.deepEqual(fins.dest, { kind: 'folder', folder_id: 'f1' });
  // «Flytt til mappa» gjelder bare mapper.
  const al = importBody({ immichId: 'i', userId: 'u', dest: { kind: 'album', albumName: 'Fra Rune' }, onDuplicate: 'move' });
  assert.deepEqual(al.dest, { kind: 'album', album_name: 'Fra Rune' });
  assert.equal(al.on_duplicate, 'skip');

  assert.equal(destLabel({ kind: 'folder', name: 'Runes bilder' }), 'Avlukket mappe «Runes bilder»');
  assert.equal(destLabel({ kind: 'album', name: 'Fra Rune' }), 'Album «Fra Rune»');
  assert.equal(destLabel(null), 'Biblioteket');
});
