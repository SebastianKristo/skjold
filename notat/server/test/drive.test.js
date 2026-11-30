// Tester for snarveiene til Skjold Drive (src/drive.mjs). Kjør med: cd server && npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rensAdresse, lesNy, sideUrl, sideFraHash, snarveiUrl, godkjentDrive } from '../../src/drive.mjs';

test('rensAdresse godtar bare http(s) uten brukernavn', () => {
  assert.equal(rensAdresse('https://drive.eksempel.no/'), 'https://drive.eksempel.no');
  assert.equal(rensAdresse('drive.eksempel.no'), 'https://drive.eksempel.no');
  assert.equal(rensAdresse('http://192.168.1.20:8484/drive/?x=1#y'), 'http://192.168.1.20:8484/drive');
  assert.equal(rensAdresse('javascript:alert(1)'), '');
  assert.equal(rensAdresse('https://a:b@drive.eksempel.no'), '');
  assert.equal(rensAdresse(''), '');
});

test('lesNy leser «Ny» fra Drive', () => {
  assert.equal(lesNy('?doc=1'), null);
  assert.deepEqual(lesNy('?ny=1&tittel=M%C3%B8te&drive_mappe=m1&drive=https%3A%2F%2Fdrive.eksempel.no%2F'), { tittel: 'Møte', mappe: 'm1', drive: 'https://drive.eksempel.no' });
  assert.deepEqual(lesNy('?ny=1&drive=javascript:x'), { tittel: '', mappe: '', drive: '' });
});

test('dyplenker til sider', () => {
  assert.equal(sideUrl('https://notat.eksempel.no/', 'pabc123'), 'https://notat.eksempel.no/#page=pabc123');
  assert.equal(sideFraHash('#page=pabc123'), 'pabc123');
  assert.equal(sideFraHash('#page=s:u1:p9'), 's:u1:p9');
  assert.equal(sideFraHash(''), null);
});

test('snarveiUrl peker på Drive med alle feltene', () => {
  const u = new URL(snarveiUrl('https://drive.eksempel.no/', { id: 'p1', url: 'https://notat.eksempel.no/#page=p1', tittel: ' ', mappe: 'm1', tilbake: 'https://notat.eksempel.no/#page=p1', utdrag: 'a\n  b', endret: 0 }));
  assert.equal(u.origin + u.pathname, 'https://drive.eksempel.no/api/snarvei/ny');
  assert.deepEqual(Object.fromEntries(u.searchParams), { app: 'notat', id: 'p1', url: 'https://notat.eksempel.no/#page=p1', tittel: 'Uten tittel', utdrag: 'a b', mappe: 'm1', tilbake: 'https://notat.eksempel.no/#page=p1' });
});

test('uten lagring er ingen Drive godkjent', () => {
  assert.equal(godkjentDrive('https://drive.eksempel.no'), false);
});
