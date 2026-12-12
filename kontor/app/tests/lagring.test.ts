import { describe, expect, it } from 'vitest';
import { kopiFormat, LAGRE, lagrestatus, mimeFor, oppdaterUlagret, vedLukking } from '../src/logikk/lagring.ts';
import { meldingFor } from '../src/logikk/bro.ts';
import { BRYTER_AUTOLAGRE, fulgteKommandoer, menyFor, synligeValg } from '../src/logikk/redigering.ts';

const grunn = { støtte: true, autolagre: true, midlertidig: false, ulagret: false, lagrer: false };

describe('«Lagre i Skjold Drive»', () => {
  it('merket vises bare når autolagringen er av, eller filen er midlertidig', () => {
    expect(lagrestatus(grunn)).toBeNull();
    expect(lagrestatus({ ...grunn, støtte: false, autolagre: false })).toBeNull();
    expect(lagrestatus({ ...grunn, autolagre: false })).toBe('lagret');
    expect(lagrestatus({ ...grunn, autolagre: false, ulagret: true })).toBe('ikke-lagret');
    expect(lagrestatus({ ...grunn, autolagre: false, ulagret: true, lagrer: true })).toBe('lagrer');
    expect(lagrestatus({ ...grunn, midlertidig: true })).toBe('ikke-på-enheten');
  });

  it('av: motorens «uendret» etter egne lagringer gjør ikke dokumentet lagret, bare appens Lagre gjør det', () => {
    let u = oppdaterUlagret(false, { type: 'endret', endret: true }, false);
    expect(u).toBe(true);
    u = oppdaterUlagret(u, { type: 'endret', endret: false }, false);
    expect(u).toBe(true);
    expect(oppdaterUlagret(u, { type: 'lagret-selv', ok: false }, false)).toBe(true);
    expect(oppdaterUlagret(u, { type: 'lagret-selv', ok: true }, false)).toBe(false);
    // På: motoren vet best.
    expect(oppdaterUlagret(true, { type: 'endret', endret: false }, true)).toBe(false);
  });

  it('lukking: spør før endringer går tapt, og om en midlertidig fil skal lagres på enheten', () => {
    expect(vedLukking(grunn)).toBe('lagre-og-lukk');
    expect(vedLukking({ ...grunn, støtte: false, autolagre: false, ulagret: true })).toBe('lagre-og-lukk');
    expect(vedLukking({ ...grunn, autolagre: false })).toBe('lagre-og-lukk');
    expect(vedLukking({ ...grunn, autolagre: false, ulagret: true })).toBe('spør-lagre');
    expect(vedLukking({ ...grunn, midlertidig: true })).toBe('spør-enhet');
  });

  it('Lagre tvinger motoren til å lagre, også når den mener dokumentet er uendret', () => {
    const m = JSON.parse(meldingFor(LAGRE, 1)!);
    expect(m).toEqual({ MessageId: 'Action_Save', SendTime: 1, Values: { DontTerminateEdit: true, DontSaveIfUnmodified: false, Notify: true } });
  });

  it('«…»: bryteren og Lagre bare når Drive har lagringen; kopien bare med broen', () => {
    for (const slag of ['dokument', 'regneark', 'presentasjon'] as const) {
      const ids = (evne: { bro: boolean; mobil: boolean; lagring?: boolean }) => synligeValg(menyFor('mer', slag), evne).flat().map((v) => v.id);
      expect(ids({ bro: true, mobil: true, lagring: true }).slice(0, 3)).toEqual(['autolagre', 'lagre', 'lagre-kopi']);
      expect(ids({ bro: true, mobil: true })).not.toContain('autolagre');
      expect(ids({ bro: false, mobil: false, lagring: true })).not.toContain('lagre-kopi');
      const bryter = menyFor('mer', slag).flat().find((v) => v.id === 'autolagre')!;
      expect(bryter).toMatchObject({ bryter: BRYTER_AUTOLAGRE, somBryter: true });
      // Appens egen bryter sendes ikke til motoren som en kommando å følge.
      expect(fulgteKommandoer(slag).every((k) => k.startsWith('.uno:'))).toBe(true);
    }
  });
});

describe('lagre på enheten', () => {
  it('kopien får samme format som filen når motoren kan lage det', () => {
    expect(kopiFormat('Rapport.docx', 'dokument')).toBe('docx');
    expect(kopiFormat('Rapport.odt', 'dokument')).toBe('odt');
    expect(kopiFormat('Gammel.doc', 'dokument')).toBe('docx');
    expect(kopiFormat('Tall.csv', 'regneark')).toBe('csv');
    expect(kopiFormat('Budsjett.xls', 'regneark')).toBe('xlsx');
    expect(kopiFormat('Foredrag.ppt', 'presentasjon')).toBe('pptx');
  });

  it('MIME-typen til mappevelgeren på Android', () => {
    expect(mimeFor('a.docx')).toBe('application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    expect(mimeFor('a.pdf')).toBe('application/pdf');
    expect(mimeFor('a.ods')).toBe('application/vnd.oasis.opendocument.spreadsheet');
    expect(mimeFor('a.ukjent')).toBe('application/octet-stream');
  });
});
