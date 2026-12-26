import { describe, expect, it } from 'vitest';
import { skriptForRammer } from '../src/redigering/dokumentramme';

// Skriptet kjører i alle rammene i WKWebView. Bare hovedvinduet skal få broen, og bare dokumentrammen visningsmarkøren.
type Vindu = { top: Vindu; parent: Vindu; name: string; bro?: boolean; __skjoldDokumentflate?: boolean };
const vindu = (forelder?: Vindu, name = ''): Vindu => {
  const v = { name } as Vindu;
  v.parent = forelder ?? v;
  v.top = forelder?.top ?? v;
  return v;
};
const kjør = (v: Vindu) => new Function('window', skriptForRammer('window.bro = true;'))(v);

describe('skriptForRammer', () => {
  const topp = vindu();
  const dokument = vindu(topp, 'kontor-ramme');

  it('gir broen til hovedvinduet, uten markør', () => {
    kjør(topp);
    expect(topp.bro).toBe(true);
    expect(topp.__skjoldDokumentflate).toBeUndefined();
  });
  it('gir dokumentrammen markøren, uten broen', () => {
    kjør(dokument);
    expect(dokument.__skjoldDokumentflate).toBe(true);
    expect(dokument.bro).toBeUndefined();
  });
  it('gir ikke andre rammer noe, heller ikke en indre ramme med samme navn', () => {
    for (const v of [vindu(topp, 'annen'), vindu(topp), vindu(dokument, 'kontor-ramme')]) {
      kjør(v);
      expect(v.bro).toBeUndefined();
      expect(v.__skjoldDokumentflate).toBeUndefined();
    }
  });
});
