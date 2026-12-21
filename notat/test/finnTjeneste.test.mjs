import test from 'node:test';
import assert from 'node:assert/strict';
import { finnRedirect, finnTjenesteUrl, rensServer, tolkFinnSvar } from '../src/finnTjeneste.mjs';

test('adressen til Skjold Cloud', () => {
  assert.equal(finnRedirect('skjoldnotat'), 'skjoldnotat://finn');
  assert.equal(finnTjenesteUrl({ cloud:'https://hjem.eksempel.no', redirectUri: 'skjoldnotat://finn', state: 'abc' }),
    `https://hjem.eksempel.no/finn-tjeneste?tjeneste=notat&redirect_uri=skjoldnotat%3A%2F%2Ffinn&state=abc`);
});

test('én server', () => {
  const r = tolkFinnSvar('skjoldnotat://finn?server=https%3A%2F%2Fnotat.eksempel.no%2F&navn=Hjemme&state=s1', 's1');
  assert.deepEqual(r, { type: 'server', server: 'https://notat.eksempel.no', navn: 'Hjemme' });
});

test('feil state, ingen, avbrutt og andre feil', () => {
  assert.equal(tolkFinnSvar('skjoldnotat://finn?server=https%3A%2F%2Fa.no&state=x', 's1').type, 'feil');
  assert.equal(tolkFinnSvar('skjoldnotat://finn?error=ingen&state=s1', 's1').type, 'ingen');
  assert.equal(tolkFinnSvar('skjoldnotat://finn?error=avbrutt&state=s1', 's1').type, 'avbrutt');
  assert.equal(tolkFinnSvar('skjoldnotat://finn?error=noe&state=s1', 's1').type, 'feil');
  assert.equal(tolkFinnSvar('skjoldnotat://finn?state=s1', 's1').type, 'feil');
});

test('bare trygge serveradresser', () => {
  assert.equal(rensServer('http://192.168.1.20:8081/'), 'http://192.168.1.20:8081');
  assert.equal(rensServer('javascript:alert(1)'), null);
  assert.equal(rensServer('https://bruker:pass@eksempel.no'), null);
  assert.equal(rensServer('ftp://eksempel.no'), null);
});
