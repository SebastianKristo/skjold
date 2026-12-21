// «Logg inn med Skjold» uten adresse: adressen til Skjold Cloud og tolking av svaret (src/finnTjeneste.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finnRedirect, finnTjenesteUrl, ingenMelding, rensServer, tolkFinnSvar } from '../src/finnTjeneste.ts';

const R = finnRedirect('skjoldbilder');

test('finnTjeneste: bygger adressen til /finn-tjeneste', () => {
  assert.equal(R, 'skjoldbilder://finn');
  assert.equal(finnTjenesteUrl({ cloud: 'https://hjem.eksempel.no', tjeneste: 'drive', redirectUri: R, state: 'a b+c' }), 'https://hjem.eksempel.no/finn-tjeneste?tjeneste=drive&redirect_uri=skjoldbilder%3A%2F%2Ffinn&state=a%20b%2Bc');
  assert.equal(finnTjenesteUrl({ tjeneste: 'bilder', redirectUri: 'skjoldbilder://finn', state: 's', cloud: 'https://sky.eksempel.no/' }), 'https://sky.eksempel.no/finn-tjeneste?tjeneste=bilder&redirect_uri=skjoldbilder%3A%2F%2Ffinn&state=s');
});

test('finnTjeneste: leser serveren og navnet', () => {
  assert.deepEqual(tolkFinnSvar(`${R}?server=https%3A%2F%2Fdrive.eksempel.no%2F&navn=Hytta+mi&state=abc`, 'abc'), { type: 'server', server: 'https://drive.eksempel.no', navn: 'Hytta mi' });
  assert.deepEqual(tolkFinnSvar(`${R}?state=abc&server=https://drive.eksempel.no:8484/sti#x`, 'abc'), { type: 'server', server: 'https://drive.eksempel.no:8484/sti', navn: '' });
});

test('finnTjeneste: feil: ingen, avbrutt og andre', () => {
  assert.deepEqual(tolkFinnSvar(`${R}?error=ingen&state=abc`, 'abc'), { type: 'ingen' });
  assert.deepEqual(tolkFinnSvar(`${R}?error=avbrutt&state=abc`, 'abc'), { type: 'avbrutt' });
  assert.equal(tolkFinnSvar(`${R}?error=noe_annet&state=abc`, 'abc').type, 'feil');
  assert.ok(ingenMelding('Skjold Drive').includes('Skjold Drive'));
});

test('finnTjeneste: feil state godtas aldri', () => {
  assert.equal(tolkFinnSvar(`${R}?server=https://drive.eksempel.no&state=annen`, 'abc').type, 'feil');
  assert.equal(tolkFinnSvar(`${R}?server=https://drive.eksempel.no`, 'abc').type, 'feil');
  assert.equal(tolkFinnSvar(`${R}?error=ingen&state=`, '').type, 'feil');
  assert.equal(tolkFinnSvar(R, 'abc').type, 'feil');
});

test('finnTjeneste: godtar bare http(s)-adresser uten brukernavn', () => {
  assert.equal(tolkFinnSvar(`${R}?server=javascript:alert(1)&state=abc`, 'abc').type, 'feil');
  assert.equal(tolkFinnSvar(`${R}?server=&state=abc`, 'abc').type, 'feil');
  assert.equal(rensServer('https://ola:hemmelig@drive.eksempel.no'), null);
  assert.equal(rensServer('ftp://drive.eksempel.no'), null);
  assert.equal(rensServer(' https://drive.eksempel.no/ '), 'https://drive.eksempel.no');
});
