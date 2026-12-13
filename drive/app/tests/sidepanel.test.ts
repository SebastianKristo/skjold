import { describe, expect, it } from 'vitest';
import { sideEtterBytte } from '../src/bevarSideLogikk';
import { lesSidepanel, STANDARD_SIDEPANEL, veksle } from '../src/sidepanelLogikk';

describe('sidepanelet på iPad', () => {
  it('bruker standarden når ingenting er lagret', () => {
    expect(lesSidepanel(null)).toEqual(STANDARD_SIDEPANEL);
    expect(lesSidepanel('tull')).toEqual(STANDARD_SIDEPANEL);
  });
  it('leser lagrede valg og rydder bort rare verdier', () => {
    expect(lesSidepanel({ skjult: true, lukket: ['mer', 3, 'festet'] })).toEqual({ skjult: true, lukket: ['mer', 'festet'] });
    expect(lesSidepanel({ skjult: 'ja' })).toEqual({ skjult: false, lukket: STANDARD_SIDEPANEL.lukket });
  });
  it('veksler seksjoner', () => {
    expect(veksle(['a', 'b'], 'a')).toEqual(['b']);
    expect(veksle(['a'], 'b')).toEqual(['a', 'b']);
  });
});

describe('bevar siden ved bytte mellom smalt og bredt vindu', () => {
  it('Hjem trenger ikke noe', () => {
    expect(sideEtterBytte('/', {})).toBeNull();
  });
  it('tar med mappen du står i', () => {
    expect(sideEtterBytte('/filer', { path: '/Dokumenter' })).toEqual({ pathname: '/filer', params: { path: '/Dokumenter' } });
    expect(sideEtterBytte('/prosjekt', { id: 'p1' })).toEqual({ pathname: '/prosjekt', params: { id: 'p1' } });
  });
});
