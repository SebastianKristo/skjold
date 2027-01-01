import test from 'node:test';
import assert from 'node:assert/strict';
import { anbefalt, flettSpor, overgang } from '../src/musikkvalg.ts';
import { andel } from '../src/ordtid.ts';
import type { Track, Album } from '../src/types.ts';

test('stavelser følger pauser',()=>{
  const o={startMs:0,endMs:900,text:'abc',parts:[{startMs:0,endMs:200,length:1},{startMs:600,endMs:900,length:2}]};
  assert.equal(andel(o,500),1/3);
  assert.equal(andel(o,750),2/3);
});
test('automiks bevarer albumsammenheng og hopper over radio',()=>{
  const t={id:'n:1',albumId:'a',durationMs:200000} as Track;
  assert.equal(overgang(-1,t,t),0);
  assert.equal(overgang(-1,t,{...t,albumId:'b'}),6);
  assert.equal(overgang(3,t,{...t,radio:true} as unknown as Track),0);
  assert.equal(overgang(3,t,t),3);
});
test('anbefalingene endrer ikke originalen',()=>{
  const a=[{artist:'A'},{artist:'B'},{artist:'C'}] as Album[];
  assert.deepEqual(anbefalt(a,['b']).map(x=>x.artist),['B','A','C']);
  assert.equal(a[0].artist,'A');
});

import { bildeFarge, blandNett } from '../src/musikkvalg.ts';
test('paletten bruker DC-fargen og tåler ufullstendige data',()=>{
  assert.equal(bildeFarge('000000'),'#000000');
  assert.equal(bildeFarge('000001'),'#000001');
  assert.equal(bildeFarge('00!!!!'),undefined);
});
test('overtoning avbrytes ved pause og tilbakestiller neste spor',()=>{
  const a={duration:180,currentTime:177,paused:false,volume:1,readyState:4};
  const b={...a,currentTime:0,paused:true,src:'test',play:async()=>{b.paused=false;},pause:()=>{b.paused=true;}};
  const tick=blandNett({_currentMedia:a,_nextMedia:b,volume:1},()=>6);
  tick();
  assert.equal(a.volume,0.5);
  assert.equal(b.volume,0.5);
  a.paused=true;
  tick();
  assert.equal(b.paused,true);
  assert.equal(a.volume,1);
});

test('egne sanger fra det utvidede søket beholdes bak de første treffene', () => {
  const t = (id: string) => ({ id }) as Track;
  assert.deepEqual(flettSpor([t('a'), t('b')], [t('c'), t('b'), t('a')]).map(x => x.id), ['a', 'b', 'c']);
});
