// Kjør med `npm test` (Node fjerner TypeScript-typene selv).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playerTitleLinks } from '../src/player/titleLinks.ts';

const episode = {
  id: 'ep9',
  type: 'episode',
  title: 'Episode 9',
  showId: 'doc',
  showTitle: 'Doc',
  seasonId: 's3',
  seasonNumber: 3,
  episodeNumber: 9,
};

test('episode: serienavn, sesong og episode er hver sin lenke', () => {
  const l = playerTitleLinks(episode);
  assert.deepEqual(l.title, { label: 'Doc', to: '/item/doc', aria: 'Åpne serien Doc' });
  assert.deepEqual(l.season, { label: 'S3', to: '/item/s3', aria: 'Åpne sesong 3' });
  assert.deepEqual(l.episode, { label: 'E9', to: '/item/ep9', aria: 'Åpne episode 9' });
});

test('dobbeltepisode viser «E9–10»', () => {
  assert.equal(playerTitleLinks({ ...episode, episodeEnd: 10 }).episode?.label, 'E9–10');
});

test('mangler serie- eller sesong-id: teksten vises, men er ikke lenke', () => {
  const l = playerTitleLinks({ ...episode, showId: null, seasonId: null });
  assert.equal(l.title.to, null);
  assert.equal(l.season?.to, null);
  assert.equal(l.episode?.to, '/item/ep9');
});

test('film: bare navnet er lenke', () => {
  const l = playerTitleLinks({ id: 'm1', type: 'movie', title: 'Fjellet', seasonNumber: null, episodeNumber: null });
  assert.deepEqual(l.title, { label: 'Fjellet', to: '/item/m1', aria: 'Åpne filmen Fjellet' });
  assert.equal(l.season, null);
  assert.equal(l.episode, null);
});

test('episodenavnet er også en lenke til episoden', () => {
  const l = playerTitleLinks({ ...episode, title: 'Fire Fight' }, 'Fire Fight');
  assert.deepEqual(l.name, { label: 'Fire Fight', to: '/item/ep9', aria: 'Åpne episoden Fire Fight' });
  assert.equal(playerTitleLinks(episode, null).name, null);
});
