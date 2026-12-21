import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bibliotek } from '../src/demo/bibliotek.ts';

test('Favoritter, avspilling og spillelister tilhører bare demoøkten', () => {
  const {kall} = bibliotek();
  const spor = kall('/api/search?q=Sommerregn','GET').tracks[0];
  kall('/api/star','POST',{id:spor.id,on:true});
  kall('/api/plays','POST',{trackId:spor.id});
  const {playlist} = kall('/api/playlists','POST',{name:'Nytt',trackIds:[spor.id]});
  assert.equal(playlist.tracks[0].id, spor.id);
  assert.equal(kall('/api/history','GET').items[0].track.id,spor.id);
  assert.equal(kall('/api/favorites','GET').tracks.length,2);
  const ny = bibliotek().kall;
  assert.equal(ny('/api/history','GET').items.length,0);
  assert.equal(ny('/api/favorites','GET').tracks.length,1);
  assert.equal(ny('/api/playlists','GET').playlists.length,1);
});
