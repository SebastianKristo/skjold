import { test } from 'node:test';
import assert from 'node:assert/strict';
import { galleri } from '../src/demo.ts';

test('Sletting og gjenoppretting påvirker bare det lokale demogalleriet', () => {
  const {kall} = galleri();
  const {id} = kall('/api/favorites','GET',{},{} )[0];
  kall('/api/assets/'+id,'DELETE',{},{});
  assert.equal(kall('/api/trash','GET',{},{})[0].id,id);
  assert.equal(galleri().kall('/api/trash','GET',{},{}).length,0);
  kall('/api/trash/restore','POST',{},{ids:[id]});
  assert.equal(kall('/api/trash','GET',{},{}).length,0);
});
