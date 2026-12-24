import assert from 'node:assert/strict';
import { test } from 'node:test';
import { innloggingMaal, kortAdresse, skjoldAdresse, trinn, trinnTekst } from '../src/innlogging.ts';

test('Telefon: omslag øverst og skjemaet i 88 % av bredden', () => {
  const m = innloggingMaal(393, 852);
  assert.equal(m.delt, false);
  assert.equal(m.felt, 346);
  assert.equal(m.omslag, 196);
});

test('Omslaget holder seg mellom 115 og 215 og skjules med tastatur eller lav skjerm', () => {
  assert.equal(innloggingMaal(430, 1200).omslag, 215);
  assert.equal(innloggingMaal(344, 600).omslag, 138);
  assert.equal(innloggingMaal(393, 852, 1, true).omslag, 0);
  assert.equal(innloggingMaal(852, 393).omslag, 0);
});

test('Fra 680 deles skjermen, men ikke når stor tekst trenger bredden', () => {
  assert.equal(innloggingMaal(679, 900).delt, false);
  const m = innloggingMaal(690, 829);
  assert.equal(m.delt, true);
  assert.equal(m.felt, 290);
  assert.equal(innloggingMaal(1280, 800).felt, 450);
  assert.equal(innloggingMaal(690, 829, 1.6).delt, false);
  assert.equal(innloggingMaal(1280, 800, 2).delt, true);
});

test('Skjemaet blir aldri bredere enn 430 på én kolonne', () => {
  assert.equal(innloggingMaal(600, 900).felt, 430);
});

test('Trinnlinja: bare tofaktor og gjenoppretting er del av en rekke', () => {
  assert.equal(trinnTekst(trinn('kode')!), 'Tofaktor · 2 av 2');
  assert.equal(trinnTekst(trinn('glemt')!), 'Gjenoppretting · 1 av 2');
  assert.equal(trinnTekst(trinn('sendt')!), 'Gjenoppretting · 2 av 2');
  for (const s of ['checking', 'start', 'metoder', 'sky', 'lokal', 'setup'] as const) assert.equal(trinn(s), null);
});

test('Skjold-domene: domene eller IP med valgfri port, uten sti', () => {
  assert.equal(skjoldAdresse(' https://Sky.Eksempel.no/ '), 'sky.eksempel.no');
  assert.equal(skjoldAdresse('eksempel.no'), 'eksempel.no');
  assert.equal(skjoldAdresse('192.168.1.20:8443'), null);
  assert.equal(skjoldAdresse('sky.eksempel.no/mobil'), null);
  assert.equal(skjoldAdresse('http://sky.eksempel.no'), null);
  assert.equal(skjoldAdresse('sky..eksempel.no'), null);
  assert.equal(skjoldAdresse(''), null);
});

test('Serverbrikken viser adressen uten protokoll', () => {
  assert.equal(kortAdresse('https://bilder.eksempel.no/'), 'bilder.eksempel.no');
  assert.equal(kortAdresse('http://192.168.1.20:2283'), '192.168.1.20:2283');
});
