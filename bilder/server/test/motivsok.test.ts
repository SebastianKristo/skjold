import { expect, it } from 'vitest';
import { MlClient } from '../src/ml.js';
import sharp from 'sharp';
import { motivsok, objektfarger } from '../src/motivsok.js';

const people = [
  { id: 'a', name: 'Sebastian Nord', skjold_name: null },
  { id: 'b', name: null, skjold_name: 'Sebastian Sør' },
  { id: 'c', name: 'Nora', skjold_name: null },
];

it('skiller navn, relasjon og motiv og bevarer flertydige fornavn', () => {
  expect(motivsok('Sebastian forran et tre', people)).toMatchObject({
    grupper: [['a', 'b']],
    visual: 'person foran et tre',
    terms: ['tre'],
  });
  expect(motivsok('Sebastian Nord og Nora', people)).toMatchObject({ grupper: [['a'], ['c']], bareNavn: true });
  expect(motivsok('Sebastiansen', people).grupper).toEqual([]);
  expect(motivsok('en hund på stranda', people).visual).toBe('en hund på strand');
  expect(motivsok('sort bil', people).par).toEqual([['svart', 'bil']]);
});

it('måler hver boks separat selv med en annen bakgrunnsfarge', async () => {
  const block = (background: string) => ({ create: { width: 40, height: 40, channels: 3 as const, background } });
  const file = await sharp({ create: { width: 160, height: 80, channels: 3, background: 'blue' } })
    .composite([
      { input: block('black'), left: 0, top: 0 },
      { input: block('red'), left: 80, top: 0 },
    ])
    .png()
    .toBuffer();
  expect(
    await objektfarger(file, [
      [0, 0, 0.25, 0.5],
      [0.5, 0, 0.75, 0.5],
      [0, 0, 0, 0],
    ]),
  ).toEqual(['svart', 'rød', null]);
});

it('deler pågående modellkall og lar feil prøves på nytt', async () => {
  let calls = 0;
  const ml = new MlClient('http://test', async () => {
    if (++calls === 1) throw new Error('frakoblet');
    return Response.json({ embedding: [1, 0] });
  });
  await expect(ml.clipText('sort bil')).rejects.toThrow('frakoblet');
  await Promise.all([ml.clipText('sort bil'), ml.clipText('sort bil')]);
  await ml.clipText('sort bil');
  expect(calls).toBe(2);
});
