import { describe, expect, it } from 'vitest';
import { finnDelinger } from '../src/core/delinger';
import { entry, myShare } from '../src/core/normalize';

describe('Delt på iOS', () => {
  const a = entry({ name: 'Årsplan', owner: { name: 'Ola' }, shared_at: 1700000000000, mtime: 1800000000000 });
  const b = entry({ name: 'Budsjett', owner: { username: 'Åse' }, shared_at: 1710000000000 });
  const c = myShare({ name: 'Tur', kind: 'user', user: { name: 'Kari' }, created_at: '2025-02-01' });
  const d = myShare({ name: 'Foto', kind: 'link', created_at: '1735689600000' });
  it('sorterer på delingsdato uten å endre kilden', () => {
    const data = [a, b];
    expect(finnDelinger(data, '', true)).toEqual([b, a]);
    expect(finnDelinger(data, '', false)).toEqual([a, b]);
    expect(data).toEqual([a, b]);
    expect(finnDelinger([c, d], '', false)).toEqual([d, c]);
  });
  it('søker i filnavn, avsender og mottaker', () => {
    expect(finnDelinger([a, b], ' års ', true)).toEqual([a]);
    expect(finnDelinger([a, b], 'åse', true)).toEqual([b]);
    expect(finnDelinger([c, d], 'KARI', true)).toEqual([c]);
    expect(finnDelinger([c, d], 'ingen', true)).toEqual([]);
  });
});
