import { it, expect } from 'vitest';
import { snapshot, blank, permitted, offlineSnapshot } from '../src/core/widget';
import type { HomeData } from '../src/core/types';

const file = { name: 'Budsjett.xlsx', id: 'f', path:'/privat/Budsjett.xlsx', reason:'edited', reason_at: 1760000000000 };
const home = { files: [file, { ...file, encrypted:true }, { ...file, trashed_at: 45 }], pins: [{ ...file, id:'p', locked:true }] } as unknown as HomeData;
const s = snapshot('a', home);
it('skjuler låste, krypterte og slettede filer og private metadata', () => {
  expect(s.pins).toEqual([]);
  expect(s.files).toHaveLength(1);
  expect(s.files[0]?.kind).toBe('sheet');
  expect(JSON.stringify(s)).not.toContain('privat');
});
it('avviser gammel konto, ukjent id og privat modus', () => {
  expect(permitted(s,'a','f')).toBe(true);
  expect(permitted(s,'b','f')).toBe(false);
  expect(permitted(s,'a','p')).toBe(false);
  for (const state of ['login','private','loading'] as const) expect(permitted(blank(state),'a','f')).toBe(false);
});
it('uten nett vises bare nedlastede filer', () => {
  expect(offlineSnapshot(s, () => false).files).toEqual([]);
  expect(offlineSnapshot(s, id => id === 'f').files[0]?.detail).toBe('Lagret på enheten');
});
it('begrenser antall rader og unngår feil ved tomt innhold', () => {
  const many = Array.from({ length: 15 }, (_, i) => ({ ...file, id: String(i) }));
  const filled = snapshot('a', { files: many, pins: many } as unknown as HomeData);
  expect(filled.files).toHaveLength(5);
  expect(filled.pins).toHaveLength(3);
  expect(snapshot('a', { ...home, files: [], pins: [] })).toEqual(blank('ready','a'));
});
