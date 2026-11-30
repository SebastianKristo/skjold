// Kjør: node --experimental-strip-types --test test/*.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lokalVert, tryggHytteAdresse } from '../src/hytteAdresse.ts';

test('Hytte-QR: tokenet sendes bare til hjemmenettet, Tailscale eller Musikk-serveren selv', () => {
  assert.equal(tryggHytteAdresse('http://192.168.1.20:8090/'), 'http://192.168.1.20:8090');
  assert.equal(tryggHytteAdresse('http://100.64.0.3:8090'), 'http://100.64.0.3:8090');
  assert.equal(tryggHytteAdresse('https://hytte.tailnet-x.ts.net'), 'https://hytte.tailnet-x.ts.net');
  assert.equal(tryggHytteAdresse('http://hytte:8090'), 'http://hytte:8090');
  assert.equal(tryggHytteAdresse('https://musikk.eksempel.no', 'https://musikk.eksempel.no'), 'https://musikk.eksempel.no');
  assert.equal(tryggHytteAdresse('https://ond.example'), null);
  assert.equal(tryggHytteAdresse('https://ond.example', 'https://musikk.eksempel.no'), null);
  assert.equal(tryggHytteAdresse('http://8.8.8.8'), null);
  assert.equal(tryggHytteAdresse('javascript:alert(1)'), null);
  assert.equal(tryggHytteAdresse('http://user:pw@192.168.1.20'), null);
  assert.equal(lokalVert('172.32.0.1'), false);
  assert.equal(lokalVert('100.128.0.1'), false);
});
