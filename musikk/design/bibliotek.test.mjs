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
test('Designvisning for innstillinger, sangtekst, sjanger og Recap',()=>{
  assert.equal(svar('/api/cloud').paired,false);
  assert.equal(svar('/api/outputs/dlna').spillere.length,0);
  assert.equal(svar('/api/genres/Jazz').albums.length,2);
  assert.equal(svar('/api/lyrics/spor0-0').lines[1].startMs,15000);
  assert.equal(svar('/api/recap/2026?month=5').month,5);
});
test('Søkehistorikk er isolert per prøveøkt',()=>{
  const sti='/api/me/recent-searches';
  const body={queries:['Stue'],items:[],at:2};
  svar(sti,{method:'PUT',body});
  assert.deepEqual(svar(sti),body);
  assert.equal(bibliotek('file:///demo/').svar(sti).queries[0],'Eira');
});

test('Prøverom viser begge typene høyttalere uten å tilby ekte avspilling', () => {
  const { outputs } = svar('/api/outputs');
  assert.deepEqual(outputs.map(o => o.kind), ['squeezebox', 'dlna']);
  assert.ok(outputs.every(o => !o.connected));
});
