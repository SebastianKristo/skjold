import test from 'node:test';
import assert from 'node:assert/strict';
import { BOLGE, dratt, farger, lesbarKode, osAdresse } from '../src/inngang.ts';

test('Skjold-domenet godtas bare som domenenavn', () => {
  assert.equal(osAdresse(' https://Sky.Eksempel.no/ '), 'sky.eksempel.no');
  // Skjold-domenet er et domenenavn. IP-adresser og porter hører til «Bruk lokal server».
  assert.equal(osAdresse('192.168.1.20:8443'), null);
  for (const ugyldig of ['', 'http://sky.eksempel.no', 'sky.eksempel.no/mobil', 'sky..eksempel.no', 'sky.eksempel.no:0', 'sky.eksempel.no:70000', 'bruker@sky.eksempel.no', 'sky eksempel'])
    assert.equal(osAdresse(ugyldig), null, ugyldig);
});

test('lydbølgen har 15 stolper innenfor høyden', () => {
  assert.equal(BOLGE.length, 15);
  assert.ok(BOLGE.every((h) => h > 0.2 && h <= 1));
});

test('lyst og mørkt tema har lesbar kontrast mellom ark og blekk', () => {
  const lys = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const kontrast = (a: string, b: string) => { const [x, y] = [lys(a), lys(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };
  for (const mork of [true, false]) {
    const f = farger(mork);
    assert.ok(kontrast(f.ark, f.blekk) >= 7, 'blekk');
    assert.ok(kontrast(f.ark, f.dempet) >= 4.5, 'dempet');
    assert.ok(kontrast(f.knapp, f.knappTekst) >= 7, 'knapp');
  }
});

test('skyveknappen bekrefter først når den er dratt mesteparten av veien', () => {
  assert.ok(!dratt(40, 100));
  assert.ok(dratt(60, 100));
  assert.ok(!dratt(10, 0));
});

test('koden vises i to grupper uten å miste innledende nuller', () => {
  assert.equal(lesbarKode('004271'), '004 271');
  assert.equal(lesbarKode('12'), '12');
});
