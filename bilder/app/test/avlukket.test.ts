// Avlukkede mapper og «Importer fra Immich til en annen bruker»: ren logikk (npm test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOLD_APEN, UNLOCK_MS, UnlockMemory, apenTekst, gjettKodeType, kodeProblem, opplasingsfeil, destLabel, folderFrom, folderSubtitle, importBody, planProblem, unlockMethods } from '../src/avlukketLogikk.ts';

test('mappe fra serveren', () => {
  const f = folderFrom({ id: 'f1', name: 'Tronds bilder', require_unlock: true, has_pin: false, asset_count: 12, cover_asset_id: null });
  assert.deepEqual(f, { id: 'f1', name: 'Tronds bilder', requireUnlock: true, hasPin: false, lockType: null, count: 12, coverId: null });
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
  assert.match(planProblem({ immichId: 'i', userId: 'u', dest: { kind: 'folder' } })!, /Tronds bilder/);
  assert.match(planProblem({ immichId: 'i', userId: 'u', dest: { kind: 'album', albumName: '  ' } })!, /album/);
  assert.equal(planProblem({ immichId: 'i', userId: 'u', dest: { kind: 'library' }, onDuplicate: 'skip' }), null);

  const ny = importBody({ immichId: 'i', userId: 'u', dest: { kind: 'folder', folderName: ' Tronds bilder ', requireUnlock: true }, onDuplicate: 'move' }, { mode: 'link' });
  assert.deepEqual(ny, {
    mode: 'link', immich_id: 'i', user_id: 'u', dest: { kind: 'folder', folder_name: 'Tronds bilder', require_unlock: true }, on_duplicate: 'move', albums: false,
  });
  const fins = importBody({ immichId: 'i', userId: 'u', dest: { kind: 'folder', folderId: 'f1' }, onDuplicate: 'skip' });
  assert.deepEqual(fins.dest, { kind: 'folder', folder_id: 'f1' });
  // «Flytt til mappa» gjelder bare mapper.
  const al = importBody({ immichId: 'i', userId: 'u', dest: { kind: 'album', albumName: 'Fra Trond' }, onDuplicate: 'move' });
  assert.deepEqual(al.dest, { kind: 'album', album_name: 'Fra Trond' });
  assert.equal(al.on_duplicate, 'skip');

  assert.equal(destLabel({ kind: 'folder', name: 'Tronds bilder' }), 'Avlukket mappe «Tronds bilder»');
  assert.equal(destLabel({ kind: 'album', name: 'Fra Trond' }), 'Album «Fra Trond»');
  assert.equal(destLabel(null), 'Biblioteket');
});

test('låst mappe: passord eller PIN-kode, feilmeldinger og «Hold åpen»', () => {
  const f = folderFrom({ id: 'f2', name: 'Hvelvet', require_unlock: true, has_pin: true, lock_type: 'password', asset_count: 2 });
  assert.equal(f.lockType, 'password');
  assert.equal(folderSubtitle(f), '2 bilder · låst med passord');
  assert.equal(folderFrom({ id: 'f3', has_pin: true }).lockType, 'pin');
  assert.equal(gjettKodeType('2468'), 'pin');
  assert.equal(gjettKodeType('sommer2026'), 'password');
  assert.match(kodeProblem('pin', '12') ?? '', /4 til 8/);
  assert.match(kodeProblem('password', 'abc') ?? '', /minst 6/);
  assert.match(kodeProblem('password', 'abcdef', 'abcdeg') ?? '', /ikke like/);
  assert.equal(kodeProblem('pin', '2468', '2468'), null);
  assert.equal(opplasingsfeil(401, null, 'pin'), 'Feil PIN-kode. Prøv igjen.');
  assert.equal(opplasingsfeil(401, null, 'password'), 'Feil passord. Prøv igjen.');
  assert.equal(opplasingsfeil(429, { retry_after: 30 }, 'pin'), 'For mange forsøk. Prøv igjen om 30 sekunder.');
  assert.equal(opplasingsfeil(429, { retry_after: 600 }, 'pin'), 'For mange forsøk. Prøv igjen om 10 minutter.');
  assert.deepEqual([...HOLD_APEN], [1, 5, 15]);
  const m = new UnlockMemory();
  let varsler = 0;
  m.abonner(() => { varsler++; });
  m.unlock('f2', 'k', 0, 60_000);
  assert.equal(m.isOpen('f2', 59_999), true);
  assert.equal(m.isOpen('f2', 60_000), false);
  assert.equal(apenTekst(m.rest('f2', 0)), 'Åpen i 1 min');
  assert.equal(apenTekst(m.rest('f2', 30_000)), 'Åpen i under 1 min');
  assert.deepEqual(m.apne(10), ['f2']);
  m.lockAll();
  assert.equal(varsler, 2);
});
