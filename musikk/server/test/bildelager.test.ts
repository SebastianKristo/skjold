import { expect, test } from 'vitest';
import { Bildeko, Bildelager, delOppslag } from '../src/bildelager.js';

test('bakgrunnsjobben frigjør hele plassen og eldste ubrukte bilde går først', () => {
  const lager = new Bildelager(8);
  const bilde = { body: Buffer.alloc(4) };
  lager.husk('a', bilde);
  for (let i = 0; i < 1000; i++) {
    lager.husk('jobb', bilde);
    lager.fjern('jobb');
  }
  lager.husk('b', bilde);
  lager.husk('b', bilde);
  expect(lager.hent('a')).toBe(bilde);
  lager.husk('c', bilde);
  expect(lager.hent('b')).toBeUndefined();
  expect(lager.hent('a')).toBe(bilde);
  expect(lager.hent('c')).toBe(bilde);
});

test('parallelle artistoppslag deles bare innen samme kilde og bare mens de pågår', async () => {
  const hent = delOppslag<number>();
  const kilde = {};
  let antall = 0;
  const last = async () => ++antall;
  const svar = await Promise.all(Array.from({ length: 20 }, () => hent(kilde, '1', last)));
  expect(svar).toEqual(Array(20).fill(1));
  expect(await Promise.all([hent(kilde, '1', last), hent({}, '1', last), hent(kilde, '2', last)])).toEqual([2, 3, 4]);
  await expect(hent(kilde, '1', async () => { throw Error('nett'); })).rejects.toThrow('nett');
  expect(await hent(kilde, '1', last)).toBe(5);
});

test('forhåndshenting deler jobber og slipper til flere også etter feil', async () => {
  const ko = new Bildeko();
  const startet: number[] = [];
  let fri!: () => void;
  const vent = new Promise<void>(ok => { fri = ok; });
  for (let n = 0; n < 6; n++) {
    const hent = async () => {
      startet.push(n);
      await vent;
      if (!n) throw new Error('mangler bilde');
    };
    ko.leggTil(String(n), hent);
    ko.leggTil(String(n), hent);
  }
  await Promise.resolve();
  expect(startet).toEqual([0, 1, 2, 3]);
  fri();
  await new Promise<void>(ok => setImmediate(ok));
  expect(startet).toEqual([0, 1, 2, 3, 4, 5]);
});
