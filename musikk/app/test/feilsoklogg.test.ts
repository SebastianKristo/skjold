import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lagLogg, lesLagret, somTekst, vask } from '../src/feilsoklogg.ts';

test('feilsøking: adresser, tilgang, e-post og IP vaskes bort', () => {
  const t = vask('feil mot https://musikk.eksempel.no/api/x?token=abc med skm_0123abcd fra 192.168.1.20:4747 og ola@eksempel.no');
  assert.doesNotMatch(t, /eksempel\.no|skm_|192\.168|abc/);
  assert.match(t, /\[adresse\]/);
  assert.equal(vask('passord=hemmelig1'), 'passord=[skjult]');
  assert.ok(vask('x'.repeat(1000)).length <= 300);
});

test('feilsøking: loggen holder bare de siste linjene og sier fra ved endring', () => {
  const l = lagLogg(3);
  let n = 0;
  l.abonner(() => { n++; });
  for (let i = 0; i < 5; i++) l.legg('spiller', `hendelse ${i}`, i);
  assert.deepEqual(l.les().map((x) => x.tekst), ['hendelse 2', 'hendelse 3', 'hendelse 4']);
  assert.equal(n, 5);
  l.tom();
  assert.equal(l.les().length, 0);
});

test('feilsøking: lagret logg leses trygt', () => {
  assert.deepEqual(lesLagret('ikke json'), []);
  assert.deepEqual(lesLagret('{"a":1}'), []);
  assert.deepEqual(lesLagret(JSON.stringify([{ t: 1, kilde: 'app', tekst: 'ok' }, { t: 'x' }, null])), [{ t: 1, kilde: 'app', tekst: 'ok' }]);
});

test('feilsøking: tekst til deling har hode og én linje per hendelse', () => {
  const tekst = somTekst([{ t: 0, kilde: 'app', tekst: 'startet' }], ['Skjold Musikk 0.3.67']);
  assert.equal(tekst.split('\n').length, 3);
  assert.match(tekst, /app\s+startet$/);
});
