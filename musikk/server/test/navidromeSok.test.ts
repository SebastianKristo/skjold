import { expect, test, vi } from 'vitest';
import { NavidromeSource } from '../src/sources/navidrome.js';
import type { SourceConfig } from '../src/types.js';

function kilde() {
  const source = new NavidromeSource({ id: 'test' } as SourceConfig);
  const call = vi.fn().mockResolvedValue({ searchResult3: { artist: [{ name: 'Ole Paus', id: '1' }] } });
  Object.assign(source, { call });
  return { source, call };
}

test('deler pågående search3 og raske gjentakelser, isolerer resultat og kilde', async () => {
  const { source, call } = kilde();
  const a = await Promise.all([source.search('Ole', 20), source.search('Ole', 20)]);
  a[0].artists.pop();
  expect(a[1].artists).toHaveLength(1);
  expect((await source.search('Ole', 20)).artists).toHaveLength(1);
  expect(call).toHaveBeenCalledTimes(1);
  await source.search('Ole', 8);
  expect(call).toHaveBeenCalledTimes(2);
  const annen = kilde();
  await annen.source.search('Ole', 20);
  expect(annen.call).toHaveBeenCalledTimes(1);
});

test('nytt forsøk etter feil og etter utløp', async () => {
  const { source, call } = kilde();
  vi.useFakeTimers();
  try {
    call.mockRejectedValueOnce(new Error('offline'));
    await expect(source.search('Ole', 20)).rejects.toThrow('offline');
    await source.search('Ole', 20);
    vi.advanceTimersByTime(3001);
    await source.search('Ole', 20);
    expect(call).toHaveBeenCalledTimes(3);
  } finally { vi.useRealTimers(); }
});
