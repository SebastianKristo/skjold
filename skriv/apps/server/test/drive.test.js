// Tester for snarveiene til Skjold Drive (apps/web/src/drive.js). Kjør med: pnpm --filter @kobling/server test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rensAdresse, lesNy, docUrl, utdragAv, snarveiUrl, godkjentDrive } from '../../web/src/drive.js';

test('rensAdresse godtar bare http(s) uten brukernavn', () => {
  assert.equal(rensAdresse('https://drive.eksempel.no/'), 'https://drive.eksempel.no');
  assert.equal(rensAdresse('drive.eksempel.no'), 'https://drive.eksempel.no');
  assert.equal(rensAdresse('javascript:alert(1)'), '');
  assert.equal(rensAdresse('https://a:b@drive.eksempel.no'), '');
});

test('lesNy og dyplenken til dokumentet', () => {
  assert.equal(lesNy('?doc=1'), null);
  assert.deepEqual(lesNy('?ny=1&tittel=Rapport&drive_mappe=m1&drive=https%3A%2F%2Fdrive.eksempel.no'), { tittel: 'Rapport', mappe: 'm1', drive: 'https://drive.eksempel.no' });
  assert.equal(docUrl('https://skriv.eksempel.no/', 'a b'), 'https://skriv.eksempel.no/?doc=a%20b');
});

test('utdrag uten LaTeX-kommandoer', () => {
  assert.equal(utdragAv([{ type: 'h1', text: 'Innledning' }, { type: 'p', text: 'Vi måler \\textbf{lyd} med $x^2$.' }, { type: 'img' }]), 'Innledning Vi måler lyd med x 2 .');
  assert.equal(utdragAv(null), '');
});

test('snarveiUrl peker på Drive med app=skriv', () => {
  const u = new URL(snarveiUrl('https://drive.eksempel.no', { id: 'd1', url: 'https://skriv.eksempel.no/?doc=d1', tittel: 'Rapport', tilbake: 'https://skriv.eksempel.no/?doc=d1' }));
  assert.equal(u.origin + u.pathname, 'https://drive.eksempel.no/api/snarvei/ny');
  assert.deepEqual(Object.fromEntries(u.searchParams), { app: 'skriv', id: 'd1', url: 'https://skriv.eksempel.no/?doc=d1', tittel: 'Rapport', tilbake: 'https://skriv.eksempel.no/?doc=d1' });
  assert.equal(godkjentDrive('https://drive.eksempel.no'), false);
});
