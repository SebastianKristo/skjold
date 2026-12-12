import { describe, expect, it } from 'vitest';
import { anbefalte, hvorfor, kortKolonner, plassering, påloggingTekst, sorter, utenEndelse, visStolpe, type BredFil } from '../src/logikk/bred';

const fil = (id: string, name: string, apnet: number, mtime: number, path = `/Skole/${name}`): BredFil => ({ id, name, path, apnet_at: apnet, mtime });

describe('det brede oppsettet (iPad)', () => {
  it('sidestolpen: automatisk i brede vinduer, ellers det brukeren valgte', () => {
    expect(visStolpe(1180, 'auto')).toBe(true);
    expect(visStolpe(1366, 'auto')).toBe(true);
    expect(visStolpe(820, 'auto')).toBe(false);
    expect(visStolpe(1366, 'skjul')).toBe(false);
    expect(visStolpe(820, 'vis')).toBe(true);
  });

  it('«Du redigerte» når filen ble endret mens den var åpen, ellers «Du åpnet nylig»', () => {
    expect(hvorfor(fil('a', 'a.docx', 1_000_000, 1_050_000))).toBe('redigerte');
    expect(hvorfor(fil('b', 'b.docx', 1_000_000, 950_000))).toBe('redigerte');
    expect(hvorfor(fil('c', 'c.docx', 1_000_000, 500_000))).toBe('åpnet');
    expect(hvorfor({ id: 'd', name: 'd.docx', path: '/d.docx' })).toBe('åpnet');
  });

  it('«Anbefalt»: tre filer, de redigerte først, blant de sist åpnede', () => {
    const filer = [
      fil('1', 'Gammel.docx', 1_000_000, 1),
      fil('2', 'Lest.docx', 9_000_000, 1),
      fil('3', 'Skrevet.docx', 8_000_000, 8_000_100),
      fil('4', 'Også lest.docx', 7_000_000, 1),
      fil('5', 'Skrevet i går.docx', 6_000_000, 6_000_000),
    ];
    expect(anbefalte(filer).map((f) => f.id)).toEqual(['3', '5', '2']);
    expect(anbefalte(filer.slice(0, 1))).toHaveLength(1);
    expect(anbefalte([])).toEqual([]);
  });

  it('sorterer på dato (nyeste først) og navn (norsk, tall som tall)', () => {
    const filer = [fil('a', 'Øving 10.docx', 1, 1), fil('b', 'Øving 2.docx', 3, 3), fil('c', 'Brev.docx', 2, 2), fil('d', 'ark.docx', 0, 0)];
    expect(sorter(filer, 'dato').map((f) => f.id)).toEqual(['b', 'c', 'a', 'd']);
    expect(sorter(filer, 'navn').map((f) => f.name)).toEqual(['ark.docx', 'Brev.docx', 'Øving 2.docx', 'Øving 10.docx']);
    expect(filer[0]!.id).toBe('a'); // lista selv endres ikke
  });

  it('plassering: mappa i Skjold Drive, eller hvem som delte', () => {
    expect(plassering(fil('a', 'Rapport.docx', 1, 1, '/Dokumenter/Rapport.docx'))).toBe('Skjold Drive · Dokumenter');
    expect(plassering(fil('a', 'Rapport.docx', 1, 1, '/Skole/Norsk/Rapport.docx'))).toBe('Skjold Drive · Norsk');
    expect(plassering(fil('a', 'Rapport.docx', 1, 1, '/Rapport.docx'))).toBe('Skjold Drive · Min Drive');
    expect(plassering({ id: 'x', name: 'x.docx', path: '/x.docx', owner: { name: 'Kari' } }, true)).toBe('Delt av Kari');
    expect(plassering({ id: 'x', name: 'x.docx', path: '/x.docx' }, true)).toBe('Delt av noen');
  });

  it('to kolonner store kort på iPad, ett i smale vinduer, tre når det er svært bredt', () => {
    expect(kortKolonner(1180 - 300 - 48)).toBe(2);
    expect(kortKolonner(1366 - 300 - 48)).toBe(2);
    expect(kortKolonner(500)).toBe(1);
    expect(kortKolonner(1600)).toBe(3);
  });

  it('banneret når økten er utløpt nevner kontoen', () => {
    expect(påloggingTekst({ email: 'kari@eksempel.no' })).toBe('Logg på kari@eksempel.no-kontoen.');
    expect(påloggingTekst({ username: 'kari' })).toBe('Logg på kari-kontoen.');
    expect(påloggingTekst(null)).toBe('Logg på igjen for å se filene dine.');
  });

  it('navnet uten endelse', () => {
    expect(utenEndelse('Rapport.docx')).toBe('Rapport');
    expect(utenEndelse('Budsjett 2026.v2.xlsx')).toBe('Budsjett 2026.v2');
  });
});
