import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lokalLyrionVert, lyrionAdresse } from '../src/cast/lyrionAdresse.ts';

test('Bruk lokal adresse fra nettleser uten sti, parametere eller fragment', () => {
  assert.equal(lyrionAdresse(' http://lyrion.local:9001/material/?player=abc#side '), 'http://lyrion.local:9001');
  assert.equal(lyrionAdresse('192.168.1.20'), 'http://192.168.1.20:9000');
  assert.equal(lyrionAdresse('lyrion.local:9002'), 'http://lyrion.local:9002');
  assert.equal(lyrionAdresse('https://lyrion.local/'), 'https://lyrion.local');
  assert.equal(lyrionAdresse('http://lyrion.local/'), 'http://lyrion.local');
});

test('Avvis eksterne adresser, ukjent protokoll, innlogging og ugyldige porter', () => {
  for (const eksempel of ['', 'https://example.org', 'ftp://lyrion.local', 'http://navn@lyrion.local', '127.0.0.1', 'lyrion.local:99999']) {
    assert.equal(lyrionAdresse(eksempel), null, eksempel);
  }
});

test('Lyrion på Musikk-maskinen prøves bare med lokal adresse', () => {
  assert.deepEqual(lokalLyrionVert('http://192.168.1.12:4747'), { host: '192.168.1.12', port: 9000 });
  assert.equal(lokalLyrionVert('https://musikk.example.org'), null);
  assert.equal(lokalLyrionVert('http://127.0.0.1:4747'), null);
});
