import { describe, expect, it } from 'vitest';
import { besok, forrige, kanFrem, kanTilbake, neste, sideNokkel, TOM_HISTORIKK } from '../src/toppfeltLogikk';

describe('frem og tilbake i toppfeltet på iPad', () => {
  it('lager adressen med parameterne i fast rekkefølge', () => {
    expect(sideNokkel('/filer', { path: '/Dokumenter' })).toBe('/filer?path=%2FDokumenter');
    expect(sideNokkel('/disk', { name: 'NAS', id: 'd1' })).toBe('/disk?id=d1&name=NAS');
    expect(sideNokkel('/', {})).toBe('/');
    expect(sideNokkel('/album/abc', { id: 'abc' })).toBe('/album/abc');
  });
  it('går tilbake og frem uten å miste sidene', () => {
    let h = TOM_HISTORIKK;
    for (const s of ['/', '/filer', '/filer?path=%2FA']) h = besok(h, s);
    expect(kanTilbake(h)).toBe(true);
    expect(kanFrem(h)).toBe(false);
    expect(forrige(h)).toBe('/filer');
    h = besok(h, '/filer');
    expect(neste(h)).toBe('/filer?path=%2FA');
    h = besok(h, '/filer?path=%2FA');
    expect(kanFrem(h)).toBe(false);
  });
  it('en ny side kutter det som lå foran', () => {
    let h = TOM_HISTORIKK;
    for (const s of ['/', '/a', '/b', '/a', '/c']) h = besok(h, s);
    expect(h.liste).toEqual(['/', '/a', '/c']);
    expect(kanFrem(h)).toBe(false);
  });
  it('samme side to ganger endrer ingenting', () => {
    const h = besok(besok(TOM_HISTORIKK, '/'), '/');
    expect(h).toEqual({ liste: ['/'], i: 0 });
  });
});
