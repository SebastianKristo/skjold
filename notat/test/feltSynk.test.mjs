import { feltTekst } from '../src/blokkvalg.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { feltHandling, lesRest, førTrykk, rullTilMarkør } from '../src/feltSynk.mjs';

test('mens du skriver, skrives ikke feltet over med eldre tekst fra appen', () => {
  // iPhone: autokorrektur/ordforslag har lagt til « verden» i feltet, appen har ikke fått det ennå
  assert.equal(feltHandling({ fokus: true, dom: 'Hei verden', tekst: 'Hei', vist: 'Hei' }), 'send');
});

test('lik tekst: ingenting skjer', () => {
  assert.equal(feltHandling({ fokus: true, dom: 'Hei', tekst: 'Hei', vist: 'Hei' }), 'ingen');
  assert.equal(feltHandling({ fokus: false, dom: 'Hei', tekst: 'Hei', vist: null }), 'ingen');
});

test('tekst endret utenfra (angre, tekststil, annen enhet) skrives inn, også med fokus', () => {
  assert.equal(feltHandling({ fokus: true, dom: 'Hei verden', tekst: 'Hei', vist: 'Hei verden' }), 'skriv');
  assert.equal(feltHandling({ fokus: true, dom: 'abc', tekst: '**abc**', vist: 'abc' }), 'skriv');
});

test('uten fokus følger feltet alltid appen', () => {
  assert.equal(feltHandling({ fokus: false, dom: 'Gammel', tekst: 'Ny', vist: 'Ny' }), 'skriv');
  assert.equal(feltHandling({ fokus: false, dom: '', tekst: 'Ny', vist: null }), 'skriv');
});

test('ny side beholder tittel og flere linjer når feltet blir tomt ved fokusskifte', () => {
  for (const tekst of ['Overskrift', 'Første linje\nAndre linje', 'Siste ord']) {
    assert.equal(lesRest('', tekst, tekst), null);
    assert.equal(lesRest('\n', tekst, ''), null);
    assert.equal(lesRest('', null, tekst), null);
    assert.equal(lesRest(tekst, '', ''), tekst);
  }
});

test('autokorrektur og tomt felt etter en registrert sletting beholdes', () => {
  assert.equal(lesRest('På tur', 'Pa tur', 'Pa tur'), 'På tur');
  assert.equal(lesRest('', '', 'Før sletting'), '');
  assert.equal(lesRest('', '', ''), '');
});

test('trykk utenfor leser av det aktive feltet før det mister fokus', () => {
  const felt = new EventTarget();
  const mål = { ownerDocument: { activeElement: felt } };
  felt.matches = () => true;
  felt.contains = el => el === felt;
  felt.ownerDocument = mål.ownerDocument;
  let tekst = 'To linjer\nmed siste ord', lagret = '';
  felt.addEventListener('notat-lagre', () => { lagret = lesRest(tekst, lagret, lagret) ?? lagret; });
  førTrykk({ target: felt });
  assert.equal(lagret, '');
  førTrykk({ target: mål });
  tekst = '';
  førTrykk({ target: mål });
  assert.equal(lagret, 'To linjer\nmed siste ord');
});

test('ny side beholder tittel og tekst selv om innerText leses som tom', () => {
  for (const tekst of ['Heu sann', 'Hei sann', 'Linje én\nLinje to']) {
    const felt = { innerText: '', textContent: tekst, childElementCount: 0 };
    assert.equal(feltTekst(felt), tekst);
    assert.equal(lesRest(feltTekst(felt), '', ''), tekst);
  }
});

test('bruk synlige linjeskift og respekter at hele teksten er slettet', () => {
  assert.equal(feltTekst({ innerText: 'A\nB', textContent: 'AB' }), 'A\nB');
  assert.equal(feltTekst({ innerText: '', textContent: '' }), '');
});

test('Android henter tittelen tilbake fra overkanten når tastaturet åpnes', () => {
  const ark = { top: 100, bottom: 800 };
  assert.equal(rullTilMarkør({ top: 20, bottom: 60 }, ark, 0, 420), -90);
  assert.equal(rullTilMarkør({ top: 110, bottom: 150 }, ark, 0, 420), 0);
  assert.equal(rullTilMarkør({ top: 110, bottom: 150 }, ark, 160, 420), -60);
});

test('Android holder skrivelinjen over både verktøylinjen og et krympet vindu', () => {
  const linje = { top: 430, bottom: 460 };
  assert.equal(rullTilMarkør(linje, { top: 100, bottom: 800 }, 0, 420), 40);
  assert.equal(rullTilMarkør(linje, { top: 100, bottom: 430 }, 0, 500), 42);
  assert.equal(rullTilMarkør(linje, { top: 100, bottom: 430 }, 0, 90), 0);
});
