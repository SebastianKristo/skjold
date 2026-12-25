// Tester for rullingen i tidslinjen (anker, anslag og én oppdatering per frame). Kjøres med npm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kartRader, radVed, sporTikk, sporStart, synligeRader, draAndel, grepForskyvning, ankerFor, anslattHoyde, dagsplan, gyldigeDager, forsteRad, lagFrameKo, lagPosisjon, manedsvindu, merkeVed, posisjonFor } from '../src/rulling.ts';

const merker = [{ key: '2026-11', y: 100 }, { key: '2026-10', y: 600 }, { key: '2026-09', y: 1600 }];

test('rulling: finner måneden du står i', () => {
  assert.equal(merkeVed(merker, 0), -1, 'over første måned');
  assert.equal(merkeVed(merker, 100), 0);
  assert.equal(merkeVed(merker, 599), 0);
  assert.equal(merkeVed(merker, 600), 1);
  assert.equal(merkeVed(merker, 5000), 2);
});

test('rulling: det du ser, står fast når en måned over deg får ny høyde', () => {
  const a = ankerFor(merker, 2600, 1100);
  assert.deepEqual(a, { key: '2026-10', andel: 0.5 });
  assert.equal(ankerFor(merker, 2600, 20), null, 'øverst flyttes ingenting');
  // November ble 300 høyere da den ble lastet: oktober starter nå på 900.
  const nye = [{ key: '2026-11', y: 100 }, { key: '2026-10', y: 900 }, { key: '2026-09', y: 1900 }];
  assert.equal(posisjonFor(nye, 2900, 800, a!), 1400);
  // Oktober selv ble lavere: samme andel av måneden.
  const lavere = [{ key: '2026-11', y: 100 }, { key: '2026-10', y: 600 }, { key: '2026-09', y: 1200 }];
  assert.equal(posisjonFor(lavere, 2200, 800, a!), 900);
  assert.equal(posisjonFor(nye, 2900, 800, { key: 'borte', andel: 0 }), null);
  // Aldri forbi bunnen.
  assert.equal(posisjonFor(merker, 1700, 800, { key: '2026-09', andel: 1 }), 900);
});

test('rulling: anslaget tar med halvfulle rader når hver dag har egne rader', () => {
  const flat = anslattHoyde(40, 4, 100, 40, true, false);
  const egne = anslattHoyde(40, 4, 100, 40, true, true);
  assert.equal(flat, 10 * 100 + 6 * 40);
  assert.ok(egne > flat);
  assert.equal(anslattHoyde(8, 4, 100, 40, false, true), 200, 'uten dager: bare rader');
});

test('rulling: mange bevegelser blir én per frame, og den siste vinner', () => {
  const kjort: number[] = [];
  const frames: (() => void)[] = [];
  const ko = lagFrameKo<number>((v) => kjort.push(v), (cb) => frames.push(cb));
  ko.legg(1); ko.legg(2); ko.legg(3);
  assert.equal(frames.length, 1);
  assert.deepEqual(kjort, []);
  frames.shift()!();
  assert.deepEqual(kjort, [3]);
  ko.legg(4);
  ko.kjor(); // fingeren slippes: med en gang
  assert.deepEqual(kjort, [3, 4]);
  frames.shift()!();
  assert.deepEqual(kjort, [3, 4], 'ingen dobbel kjøring');
  ko.legg(5); ko.avbryt(); frames.shift()!();
  assert.deepEqual(kjort, [3, 4]);
});

test('synlig vindu treffer samme rader som full gjennomgang ved hopp, mellomrom og grenser', () => {
  const offsets = [0, 0, 40, 100, 100, 5000, 5350, 5400];
  const hoyder = offsets.map((start, i) => (offsets[i + 1] ?? 5520) - start);
  for (const fra of [-100, 0, 0.1, 39.9, 40, 100, 105, 4999.9, 5350, 5500, 6000]) {
    const til = fra + 350;
    const treff = offsets.map((_, i) => i).filter((i) => offsets[i] + hoyder[i] >= fra && offsets[i] <= til);
    const funnet = [];
    for (let i = forsteRad(offsets, fra); i < offsets.length && offsets[i] <= til; i++) {
      if (offsets[i] + hoyder[i] >= fra) funnet.push(i);
    }
    assert.deepEqual(funnet, treff);
  }
  assert.equal(forsteRad([], 10), 0);
});

test('250 000 bilder i fire kolonner krever få oppslag selv ved slutten av listen', () => {
  let lest = 0;
  const rader = new Proxy(Array.from({ length: 62500 }, (_, i) => i * 100), {
    get(obj, key) { if (key !== 'length') lest++; return Reflect.get(obj, key); },
  });
  const start = 62000 * 100 + 50;
  let antall = 0;
  for (let i = forsteRad(rader, start); i < rader.length && rader[i] <= start + 2400; i++) antall++;
  assert.equal(antall, 25);
  assert.ok(lest < 50);
});

test('månedene på skjermen prioriteres før nabomånedene ved et langt hopp', () => {
  const liste = Array.from({ length: 2500 }, (_, i) => ({ key: String(i), y: i * 1000 }));
  assert.deepEqual(manedsvindu(liste, 2020600, 800), ['2020', '2021', '2019', '2022']);
  assert.deepEqual(manedsvindu(liste, 0, 800), ['0', '1']);
  assert.deepEqual(manedsvindu(liste, 2499900, 800), ['2499']);
  assert.deepEqual(manedsvindu([], 0, 800), []);
});

test('en strøm av rullehendelser gir én tegning, også ved nye hendelser fra en lytter', () => {
  const rammer: (() => void)[] = [], vist: number[] = [];
  const pos = lagPosisjon((fn) => rammer.push(fn));
  const av = pos.sub((y) => { vist.push(y); pos.set(y + 1); });
  for (let i = 1; i <= 500; i++) pos.set(i);
  pos.set(NaN);
  assert.equal(pos.get(), 500);
  assert.deepEqual(vist, []);
  assert.equal(rammer.length, 1);
  rammer.shift()!();
  assert.deepEqual(vist, [500]);
  assert.equal(pos.get(), 501);
  av();
  rammer.shift()!();
  assert.deepEqual(vist, [500]);
});

test('iPhone holder grepet ved begge kantene og når innholdshøyden endres', () => {
  for (const del of [0, 0.25, 0.5, 1]) {
    for (const kant of [-23, 0, 23]) {
      const finger = del * 600 + 24 + kant;
      const grep = grepForskyvning(finger, del, 600, 48);
      assert.equal(draAndel(finger, grep, 600, 48), del);
      for (const rullelengde of [2000, 80000, 64000]) {
        const y = draAndel(finger + 12, grep, 600, 48) * rullelengde;
        assert.ok(Math.abs(y / rullelengde - Math.min(1, del + 0.02)) < 1e-8);
      }
    }
  }
});

test('iPhone kan hoppe, dra jevnt i begge retninger og stoppe ved endene', () => {
  assert.equal(grepForskyvning(324, 0, 600, 48), 0);
  assert.equal(draAndel(324, 0, 600, 48), 0.5);
  for (let i = -10; i <= 610; i++) {
    assert.equal(draAndel(i + 24, 0, 600, 48), Math.min(1, Math.max(0, i / 600)));
  }
  assert.equal(draAndel(24, 0, 0, 48), 0);
});

test('hurtigrulling mellom en lang ulastet måned og bilder på radgrensen', () => {
  const start = [0, 40, 120, 200, 32000, 32100];
  assert.deepEqual(synligeRader(start, 17000, 800), [3]);
  assert.deepEqual(synligeRader(start, 31970, 120), [3, 4]);
  assert.deepEqual(synligeRader(start, 40, 160), [1, 2]);
  assert.deepEqual(synligeRader([], 0, 800), []);
});

test('rulling prioriterer synlige måneder og skifter retning uten å miste naboen', () => {
  const liste = Array.from({ length: 10 }, (_, i) => ({ key: String(i), y: i * 100 }));
  assert.deepEqual(manedsvindu(liste, 420, 95, 1), ['4', '5', '6', '7', '8', '3']);
  assert.deepEqual(manedsvindu(liste, 420, 95, -1), ['4', '5', '3', '2', '1', '6']);
});

test('hurtigrulling viser samme utsnitt på vei ned og opp, også i siste del av en måned', () => {
  const nedOgOpp = [0, 600, 1200, 600, 0].map(y => sporStart(36, 18, y, 1500, 600));
  assert.deepEqual(nedOgOpp, [0, 9, 18, 9, 0]);
  assert.equal(sporStart(2, 18, 0, 100, 600), 0);
  assert.equal(sporStart(0, 18, 600, 1300, 600), 0);
});

test('Android: små bevegelser gir ikke støy og raske hopp gir bare ett tikk', () => {
  assert.equal(sporTikk(10, 17, 100), false);
  assert.equal(sporTikk(10, 18, 36), true);
  assert.equal(sporTikk(10, 200, 35), false);
  assert.equal(sporTikk(200, 10, 40), true);
  assert.equal(sporTikk(10, 10, 500), false);
});

test('kartlisten bruker samme radmål til hurtigrulling og kartnåler', () => {
  const rader = [{ dag: '2026-12-20', dato: 'Søndag' }, { dag: '2026-12-20' }, { dag: '2025-11-01', dato: 'Lørdag' }];
  for (const bredde of [402, 834, 1210]) {
    const { maal, merker, total } = kartRader(rader, bredde);
    assert.equal(merker[1].y, maal[2].offset);
    assert.equal(merker[1].key, '2025-11');
    assert.equal(maal[1].length, bredde / 3);
    assert.ok(Math.abs(total - bredde - 108) < 0.001);
  }
});

test('dagsplan: grå ruter får nøyaktig samme høyde som bildene', () => {
  // Tre kolonner, rute 100, dagsoverskrift 40. Dag med 4 bilder: overskrift + 2 rader. Dag med 1: overskrift + 1 rad.
  assert.deepEqual(dagsplan([4, 1, 3], 3, 100, 40, 8), [
    { h: 240, topp: 40, celler: 4 }, { h: 140, topp: 40, celler: 1 }, { h: 140, topp: 40, celler: 3 },
  ]);
  assert.deepEqual(dagsplan([], 3, 100, 40, 8), []);
});

test('dagsplan: en lang dag deles i biter, og summen er uendret', () => {
  const biter = dagsplan([25], 3, 100, 40, 4);
  assert.deepEqual(biter, [{ h: 440, topp: 40, celler: 12 }, { h: 400, topp: 0, celler: 12 }, { h: 100, topp: 0, celler: 1 }]);
  // Samme høyde som når bildene er hentet: én overskrift og ceil(25 / 3) rader.
  assert.equal(biter.reduce((n, b) => n + b.h, 0), 40 + Math.ceil(25 / 3) * 100);
  for (const kolonner of [3, 5, 7]) for (const dager of [[1], [3, 3, 3], [700, 2, 41]]) {
    const sum = dagsplan(dager, kolonner, 77.5, 40, 9).reduce((n, b) => n + b.h, 0);
    assert.equal(sum, dager.reduce((n, d) => n + 40 + Math.ceil(d / kolonner) * 77.5, 0));
    assert.equal(dagsplan(dager, kolonner, 77.5, 40, 9).reduce((n, b) => n + b.celler, 0), dager.reduce((n, d) => n + d, 0));
  }
});

test('gyldigeDager: bare hele, positive tall som summerer til antallet', () => {
  assert.deepEqual(gyldigeDager([4, 1, 2], 7), [4, 1, 2]);
  for (const [d, n] of [[[4, 1], 7], [[], 0], [undefined, 3], [[3.5, 3.5], 7], [[0, 7], 7], [['7'], 7], [[-1, 8], 7], ['7', 7]] as [unknown, number][])
    assert.equal(gyldigeDager(d, n), undefined);
});

test('radVed: raden øverst i kartarket', () => {
  const maal = [{ offset: 0, length: 180 }, { offset: 180, length: 126 }, { offset: 306, length: 180 }];
  // På toppen vises antallet, ikke et bilde.
  assert.equal(radVed(maal, 0), -1);
  assert.equal(radVed(maal, 4), -1);
  assert.equal(radVed([], 500), -1);
  assert.equal(radVed(maal, 20), 0);
  // Når mesteparten av raden er rullet ut, er det neste rad du ser.
  assert.equal(radVed(maal, 120), 1);
  assert.equal(radVed(maal, 180), 1);
  assert.equal(radVed(maal, 300), 2);
  assert.equal(radVed(maal, 9000), 2);
});
