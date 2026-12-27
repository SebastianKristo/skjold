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

test('Lagringskortet får størrelse og grense i demoen', () => {
  const { kall } = galleri();
  const plass = kall('/api/me/storage', 'GET', {}, {});
  assert.ok(Number.isFinite(plass.used_bytes) && plass.used_bytes > 0);
  assert.ok(plass.quota_bytes >= plass.used_bytes);
});

test('Demominner viser bare aktive bilder fra eksempelalbumene', () => {
  const { kall } = galleri();
  const minner = () => kall('/api/memories', 'GET', {}, {}).flatMap(m => m.assets);
  const [a, b] = minner();
  kall('/api/assets/' + a.id, 'DELETE', {}, {});
  kall('/api/assets/' + b.id, 'PATCH', {}, { is_archived: true });
  assert.ok(minner().length > 0);
  assert.ok(minner().every(x => x.id !== a.id && x.id !== b.id));
});
