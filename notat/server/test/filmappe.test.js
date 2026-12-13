import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { filmappeFeil, sjekkFilmappe } from '../features.js';

test('filmappeFeil forklarer vanlige feil på norsk', () => {
  assert.match(filmappeFeil({ code: 'EACCES' }, '/data/files'), /skrivetilgang.*\/data\/files/);
  assert.match(filmappeFeil({ code: 'ENOSPC' }), /disken er full/);
  assert.match(filmappeFeil({}), /kan ikke brukes/);
});

test('sjekkFilmappe godtar en skrivbar mappe og lager den om den mangler', () => {
  const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'notat-mappe-')), 'filer');
  assert.equal(sjekkFilmappe(d), null);
  assert.ok(fs.existsSync(d));
  assert.deepEqual(fs.readdirSync(d), []);
});
