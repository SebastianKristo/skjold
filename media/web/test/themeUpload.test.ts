// Kjør med `npm test` (Node fjerner TypeScript-typene selv).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THEME_MAX_BYTES, themeFileProblem, themeUrlProblem } from '../src/utils/themeUpload.ts';

test('themeFileProblem: audio files up to 30 MB are fine, other files and big ones are not', () => {
  assert.equal(themeFileProblem({ name: 'tema.mp3', type: 'audio/mpeg', size: 1000 }), null);
  assert.equal(themeFileProblem({ name: 'tema.opus', type: '', size: 1000 }), null); // ukjent type, men kjent endelse
  assert.equal(themeFileProblem({ name: 'Tema.M4A', type: 'audio/x-m4a', size: 1000 }), null);
  assert.match(themeFileProblem({ name: 'bilde.png', type: 'image/png', size: 1000 })!, /Velg en lydfil/);
  assert.match(themeFileProblem({ name: 'tema.aiff', type: 'audio/aiff', size: 1000 })!, /tar imot/);
  assert.match(themeFileProblem({ name: 'tema.mp3', type: 'audio/mpeg', size: THEME_MAX_BYTES + 1 })!, /for stor \(maks 30 MB\)/);
  assert.match(themeFileProblem({ name: 'tema.mp3', type: 'audio/mpeg', size: 0 })!, /tom/);
});

test('themeUrlProblem: direct http(s) links only, never streaming services', () => {
  assert.equal(themeUrlProblem('https://filer.eksempel.no/temasang.mp3'), null);
  assert.match(themeUrlProblem('temasang.mp3')!, /hel adresse/);
  assert.match(themeUrlProblem('ftp://eksempel.no/a.mp3')!, /http/);
  assert.match(themeUrlProblem('https://www.youtube.com/watch?v=abc')!, /strømmetjenester/);
  assert.match(themeUrlProblem('https://youtu.be/abc')!, /strømmetjenester/);
  assert.match(themeUrlProblem('https://open.spotify.com/track/x')!, /strømmetjenester/);
});
