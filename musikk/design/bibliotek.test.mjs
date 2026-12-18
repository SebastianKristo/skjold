import test from 'node:test';
import assert from 'node:assert/strict';
import { bibliotek } from './bibliotek.mjs';

const { svar, lyd } = bibliotek('file:///demo/');
test('Biblioteket binder sammen album, artister, spillelister og søk',()=>{
  const hjem=svar('/api/home');
  assert.equal(hjem.recentlyAdded.length,6);
  for(const a of hjem.recentlyAdded){
    const album=svar('/api/albums/'+a.id);
    assert.equal(album.tracks.length,album.trackCount);
    assert.equal(svar('/api/artists/'+a.artistId).albums[0].id,a.id);
    assert.ok(svar('/api/search?q='+encodeURIComponent(a.title)).albums.some(b=>b.id===a.id));
  }
  for(const p of hjem.playlists) assert.equal(svar('/api/playlists/'+p.id).tracks.length,p.trackCount);
});
test('Lyd, podkast og bok er lokale',()=>{
  assert.equal(svar('/api/podcasts/feed').episodes[0].audioUrl,lyd);
  assert.match(lyd,/^file:/);
  const bok=svar('/api/books').audiobooks[0];
  assert.equal(svar('/api/books/audio/'+bok.id).chapters.length,1);
});
test('Prøvebiblioteket avviser serverendringer og ukjente kall',()=>{
  assert.throws(()=>svar('/api/users',{method:'DELETE'}));
  assert.throws(()=>svar('/api/ukjent'));
  const meg=svar('/api/me');
  meg.role='user';
  assert.equal(svar('/api/me').role,'admin');
});
