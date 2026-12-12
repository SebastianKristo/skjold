import { describe, expect, it } from 'vitest';
import {
  alleKommandoer, AVSNITTSSTILER, bryterPå, eksportFormater, formatKnapper, fulgteKommandoer, fyllArgs, gjeldendeSteg, menyFor,
  menyTittel, nesteStørrelse, nesteSteg, ptTekst, skriftFra, skriftHandling, slagForRedigering, stilFra, størrelseFra,
  størrelseHandling, størrelseTekst, synligeValg, søkHandling, tekstfargeArgs, toppKnapper, undertittel, visningsnavn,
  type Meny, type MenyId, type Valg,
} from '../src/logikk/redigering';
import { broSkript, filnavnFor, meldingFor, oppdater, sendSkript, START, tolkMelding, VIDERE } from '../src/logikk/bro';
import type { Slag } from '../src/logikk/filtyper';

const ALLE: Slag[] = ['dokument', 'regneark', 'presentasjon'];
const ids = (m: Meny) => m.flat().map((v) => v.id);
const finn = (m: Meny, id: string) => m.flat().find((v) => v.id === id) as Valg;
const MENYER: MenyId[] = ['mer', 'dokumentvalg', 'eksport', 'sett-inn', 'kommentarer', 'stil', 'tall', 'fyll', 'rad', 'tekst-inn', 'innsett', 'farge'];
const MED_BRO = { bro: true, mobil: true };
const UTEN_BRO = { bro: false, mobil: false };

describe('toppfeltet', () => {
  it('Regneark og Presentasjon: Angre, Sett inn, Kommentarer, Format og «…»', () => {
    for (const s of ['regneark', 'presentasjon'] as Slag[]) expect(toppKnapper(s).map((k) => k.id)).toEqual(['angre', 'sett-inn', 'kommentarer', 'format', 'mer']);
  });

  it('Dokument: Angre, Tekst (arket), Sett inn (arket), Søk, Del og «…»', () => {
    const k = toppKnapper('dokument');
    expect(k.map((x) => x.id)).toEqual(['angre', 'tekst', 'sett-inn', 'finn', 'del', 'mer']);
    expect(k.find((x) => x.id === 'tekst')!.handling).toEqual({ type: 'ark', ark: 'tekst' });
    expect(k.find((x) => x.id === 'sett-inn')!.handling).toEqual({ type: 'ark', ark: 'sett-inn' });
    expect(k.find((x) => x.id === 'finn')!.handling).toEqual({ type: 'app', handling: 'sok' });
    expect(k.find((x) => x.id === 'del')!.handling).toEqual({ type: 'app', handling: 'del' });
  });

  it('Angre sender .uno:Undo og er grå når motoren sier at det ikke er noe å angre', () => {
    const angre = toppKnapper('dokument')[0]!;
    expect(angre.handling).toEqual({ type: 'uno', kommando: '.uno:Undo' });
    expect(angre.avNår).toBe('.uno:Undo');
  });

  it('Format bruker motorens panel via broen, med egenskapspanelet som reserve', () => {
    const f = toppKnapper('regneark').find((k) => k.id === 'format')!;
    expect(f.handling).toEqual({ type: 'bro', handling: 'format' });
    expect(f.reserve).toEqual({ type: 'uno', kommando: '.uno:SidebarDeck.PropertyDeck' });
  });
});

describe('«…»-menyen', () => {
  it('har dokumentvalg, eksport og utskrift, visning og egne valg per program', () => {
    expect(ids(menyFor('mer', 'dokument'))).toEqual(['dokumentvalg', 'eksporter', 'skriv-ut', 'skjermvisning', 'tekststorrelse', 'kommentarer', 'finn', 'ordtelling', 'spor']);
    expect(finn(menyFor('mer', 'dokument'), 'kommentarer').undermeny).toBe('kommentarer');
    expect(ids(menyFor('mer', 'regneark'))).toEqual(['dokumentvalg', 'eksporter', 'skriv-ut', 'tekststorrelse', 'finn', 'frys', 'rutenett', 'filter']);
    expect(ids(menyFor('mer', 'presentasjon'))).toEqual(['dokumentvalg', 'eksporter', 'skriv-ut', 'tekststorrelse', 'spill-av', 'spill-av-her', 'notater', 'finn']);
  });

  it('har skillelinjer mellom gruppene (fire grupper)', () => {
    for (const s of ALLE) expect(menyFor('mer', s)).toHaveLength(4);
  });

  it('skjermvisning er LibreOffices nettvisning, med beskjed og hake', () => {
    const v = finn(menyFor('mer', 'dokument'), 'skjermvisning');
    expect(v.handling).toEqual({ type: 'uno', kommando: '.uno:BrowseView' });
    expect(v.bryter).toBe('.uno:BrowseView');
    expect(v.beskjed).toEqual(['Skjermvisning er på.', 'Skjermvisning er av.']);
  });

  it('undermenyene har egne titler', () => {
    expect(finn(menyFor('mer', 'regneark'), 'dokumentvalg').undermeny).toBe('dokumentvalg');
    expect(menyTittel('dokumentvalg', 'regneark')).toBe('Regnearkvalg');
    expect(menyTittel('eksport', 'dokument')).toBe('Eksporter');
  });

  it('eksport og utskrift går gjennom broen (filen kommer tilbake til appen)', () => {
    expect(eksportFormater('dokument')).toEqual(['pdf', 'docx', 'odt', 'rtf', 'txt', 'epub']);
    expect(eksportFormater('regneark')).toEqual(['pdf', 'xlsx', 'ods', 'csv']);
    expect(eksportFormater('presentasjon')).toEqual(['pdf', 'pptx', 'odp']);
    expect(finn(menyFor('eksport', 'regneark'), 'eksport-csv').handling).toEqual({ type: 'bro', handling: 'last-ned', verdier: { type: 'export', format: 'csv' } });
    expect(finn(menyFor('mer', 'dokument'), 'skriv-ut').handling).toEqual({ type: 'bro', handling: 'last-ned', verdier: { type: 'print' } });
  });

  it('uten broen i motoren vises bare valg som virker', () => {
    const uten = ids(synligeValg(menyFor('mer', 'presentasjon'), UTEN_BRO));
    expect(uten).not.toContain('eksporter');
    expect(uten).not.toContain('skriv-ut');
    expect(uten).not.toContain('tekststorrelse');
    expect(uten).not.toContain('spill-av');
    expect(uten).toContain('notater');
    // Ingen tomme grupper igjen.
    for (const g of synligeValg(menyFor('eksport', 'dokument'), UTEN_BRO)) expect(g.length).toBeGreaterThan(0);
    expect(synligeValg(menyFor('eksport', 'dokument'), UTEN_BRO)).toEqual([]);
  });

  it('motorens «Sett inn»-panel bare på telefon (mobilpanelene)', () => {
    expect(ids(synligeValg(menyFor('sett-inn', 'dokument'), MED_BRO))).toContain('sett-inn-mer');
    expect(ids(synligeValg(menyFor('sett-inn', 'dokument'), { bro: true, mobil: false }))).not.toContain('sett-inn-mer');
  });
});

describe('menyene i hvert program', () => {
  it('Sett inn er tilpasset programmet', () => {
    expect(ids(menyFor('sett-inn', 'dokument'))).toEqual(expect.arrayContaining(['tabell', 'sideskift', 'fotnote', 'lenke']));
    expect(ids(menyFor('sett-inn', 'regneark'))).toEqual(expect.arrayContaining(['rad-over', 'kolonne-venstre', 'funksjon', 'sum']));
    expect(ids(menyFor('sett-inn', 'presentasjon'))).toEqual(expect.arrayContaining(['nytt-lysbilde', 'dupliser', 'tekstboks', 'figur']));
    expect(finn(menyFor('sett-inn', 'presentasjon'), 'nytt-lysbilde').handling).toEqual({ type: 'uno', kommando: '.uno:InsertPage' });
  });

  it('kommentarer: ny kommentar med motorens egen innsetting, og visningen per program', () => {
    expect(finn(menyFor('kommentarer', 'dokument'), 'ny-kommentar').handling).toEqual({ type: 'uno', kommando: '.uno:InsertAnnotation' });
    expect(finn(menyFor('kommentarer', 'regneark'), 'vis-kommentarer').handling).toEqual({ type: 'uno', kommando: '.uno:ShowAllNotes' });
    expect(finn(menyFor('kommentarer', 'dokument'), 'vis-kommentarer').bryter).toBe('.uno:ShowAnnotations');
  });

  it('avsnittsstilene bruker LibreOffices egne stilnavn', () => {
    expect(AVSNITTSSTILER.map((s) => s.stil)).toContain('Heading 1');
    expect(finn(menyFor('stil', 'dokument'), 'stil-Heading 1').handling).toEqual({ type: 'uno', kommando: '.uno:StyleApply?Style:string=Heading 1&FamilyName:string=ParagraphStyles' });
  });

  it('fyll sender fargen som heltall, og -1 for ingen fyll (som motorens fargevelger)', () => {
    expect(fyllArgs('#F8E7BF')).toEqual({ 'BackgroundColor.Color': { type: 'long', value: 0xf8e7bf } });
    expect(fyllArgs(null)).toEqual({ 'BackgroundColor.Color': { type: 'long', value: -1 } });
    const ingen = finn(menyFor('fyll', 'regneark'), 'fyll-ingen');
    expect(ingen.farge).toBeUndefined();
  });

  it('dokumentvalg: sideoppsett for hvert program', () => {
    expect(finn(menyFor('dokumentvalg', 'dokument'), 'sideoppsett').handling).toEqual({ type: 'uno', kommando: '.uno:PageDialog' });
    expect(finn(menyFor('dokumentvalg', 'regneark'), 'sideoppsett').handling).toEqual({ type: 'uno', kommando: '.uno:PageFormatDialog' });
    expect(finn(menyFor('dokumentvalg', 'presentasjon'), 'sideoppsett').handling).toEqual({ type: 'uno', kommando: '.uno:PageSetup' });
  });

  it('alle valg har id, tittel og ikon, og id-ene er unike i hver meny', () => {
    for (const s of ALLE) for (const m of MENYER) {
      const v = menyFor(m, s).flat();
      for (const x of v) expect(x.id && x.tittel && x.ikon).toBeTruthy();
      expect(new Set(v.map((x) => x.id)).size).toBe(v.length);
    }
  });

  it('hvert valg gjør noe: en handling, en undermeny eller zoom', () => {
    for (const s of ALLE) for (const m of MENYER) for (const v of menyFor(m, s).flat()) expect(Boolean(v.handling || v.undermeny || v.zoom)).toBe(true);
  });
});

describe('formatlinja', () => {
  it('har riktige knapper per program', () => {
    expect(formatKnapper('dokument').map((k) => k.id)).toEqual(['sett-inn', 'stil', 'fet', 'kursiv', 'understrek', 'gjennomstrek', 'farge', 'tastatur']);
    expect(formatKnapper('regneark').map((k) => k.id)).toEqual(['tall', 'fet', 'justering', 'fyll', 'sum', 'rad']);
    expect(formatKnapper('presentasjon').map((k) => k.id)).toEqual(['mindre', 'storre', 'fet', 'kursiv', 'justering', 'liste', 'nytt-lysbilde']);
  });

  it('fet, kursiv og understreket sender UNO-kommandoene og lyser når de er på', () => {
    const fet = formatKnapper('dokument').find((k) => k.id === 'fet')!;
    expect(fet.handling).toEqual({ type: 'uno', kommando: '.uno:Bold' });
    expect(fet.aktiv).toBe('.uno:Bold');
  });

  it('justeringen går rundt, og følger motoren når den melder hva som er valgt', () => {
    const j = formatKnapper('presentasjon').find((k) => k.id === 'justering')!.syklus!;
    expect(nesteSteg(j, {}, 0)).toEqual({ indeks: 1, kommando: '.uno:CenterPara' });
    expect(nesteSteg(j, {}, 3)).toEqual({ indeks: 0, kommando: '.uno:LeftPara' });
    expect(nesteSteg(j, { '.uno:RightPara': 'true' }, 0)).toEqual({ indeks: 3, kommando: '.uno:JustifyPara' });
    const celle = formatKnapper('regneark').find((k) => k.id === 'justering')!.syklus!;
    expect(celle.steg.map((s) => s.kommando)).toEqual(['.uno:AlignLeft', '.uno:AlignHorizontalCenter', '.uno:AlignRight']);
  });

  it('lista: av → punkt → nummerert → av (av sender den aktive kommandoen en gang til)', () => {
    const l = formatKnapper('presentasjon').find((k) => k.id === 'liste')!.syklus!;
    expect(nesteSteg(l, {}, 0)).toEqual({ indeks: 1, kommando: '.uno:DefaultBullet' });
    expect(nesteSteg(l, {}, 1)).toEqual({ indeks: 2, kommando: '.uno:DefaultNumbering' });
    expect(nesteSteg(l, {}, 2)).toEqual({ indeks: 0, kommando: '.uno:DefaultNumbering' });
    // Motoren melder punktliste på, selv om appen trodde noe annet.
    expect(nesteSteg(l, { '.uno:DefaultBullet': 'true', '.uno:DefaultNumbering': 'false' }, 0)).toEqual({ indeks: 2, kommando: '.uno:DefaultNumbering' });
    // Motoren melder begge av: ingen liste.
    expect(gjeldendeSteg(l, { '.uno:DefaultBullet': 'false', '.uno:DefaultNumbering': 'false' }, 2)).toBe(0);
  });

  it('regneark: tallformat, fyll og rader i menyer; autosum rett på', () => {
    const k = formatKnapper('regneark');
    expect(k.find((x) => x.id === 'tall')!.handling).toEqual({ type: 'meny', meny: 'tall' });
    expect(k.find((x) => x.id === 'fyll')!.handling).toEqual({ type: 'meny', meny: 'fyll' });
    expect(k.find((x) => x.id === 'sum')!.handling).toEqual({ type: 'uno', kommando: '.uno:AutoSum' });
    expect(ids(menyFor('rad', 'regneark'))).toEqual(['rad-over', 'rad-under', 'kolonne-venstre', 'kolonne-hoyre', 'slett-rad', 'slett-kolonne']);
  });
});

describe('Dokument: arkene, tekstfargen og søket', () => {
  it('formatlinja: sett inn og tekst åpner arkene, S er gjennomstreket, tastaturknappen skjuler tastaturet', () => {
    const k = formatKnapper('dokument');
    expect(k.find((x) => x.id === 'sett-inn')!.handling).toEqual({ type: 'ark', ark: 'sett-inn' });
    expect(k.find((x) => x.id === 'stil')!.handling).toEqual({ type: 'ark', ark: 'tekst' });
    expect(k.find((x) => x.id === 'gjennomstrek')!.handling).toEqual({ type: 'uno', kommando: '.uno:Strikeout' });
    expect(k.find((x) => x.id === 'farge')!.handling).toEqual({ type: 'meny', meny: 'farge' });
    expect(k.find((x) => x.id === 'tastatur')!.handling).toEqual({ type: 'app', handling: 'tastatur' });
  });

  it('«Sett inn»-arket: tab, skift, dato og tid, bokmerke, bilde, tabell og lenke', () => {
    expect(ids(menyFor('innsett', 'dokument'))).toEqual(['tab', 'linjeskift', 'sideskift', 'seksjon', 'dato', 'klokke', 'sidetall', 'bokmerke', 'bilde', 'tabell', 'lenke', 'fotnote', 'kommentar']);
    expect(finn(menyFor('innsett', 'dokument'), 'tab').handling).toEqual({ type: 'bro', handling: 'tast', verdier: { tast: 'tab' } });
    // Uten broen (eldre motor) forsvinner tab og bilde.
    expect(ids(synligeValg(menyFor('innsett', 'dokument'), UTEN_BRO))).not.toContain('tab');
    expect(ids(synligeValg(menyFor('innsett', 'dokument'), UTEN_BRO))).not.toContain('bilde');
  });

  it('tekstfargen bruker FontColor (heltall, -1 er automatisk)', () => {
    expect(tekstfargeArgs('#3552C8')).toEqual({ 'FontColor.Color': { type: 'long', value: 0x3552c8 } });
    expect(tekstfargeArgs(null)).toEqual({ 'FontColor.Color': { type: 'long', value: -1 } });
    expect(finn(menyFor('farge', 'dokument'), 'farge-auto').farge).toBeUndefined();
  });

  it('størrelsen går trinnvis, også fra en størrelse mellom to trinn', () => {
    expect(nesteStørrelse(11, 1)).toBe(12);
    expect(nesteStørrelse(11, -1)).toBe(10.5);
    expect(nesteStørrelse(11.5, 1)).toBe(12);
    expect(nesteStørrelse(11.5, -1)).toBe(11);
    expect(nesteStørrelse(96, 1)).toBe(96);
    expect(nesteStørrelse(6, -1)).toBe(6);
    expect(ptTekst(10.5)).toBe('10,5 pt');
    expect(størrelseHandling(14)).toEqual({ type: 'uno', kommando: '.uno:FontHeight', args: { 'FontHeight.Height': { type: 'float', value: 14 } } });
  });

  it('leser stil, skrift og størrelse fra motoren', () => {
    expect(størrelseFra({ '.uno:FontHeight': '12' })).toBe(12);
    expect(størrelseFra({ '.uno:FontHeight': '0' })).toBeNull();
    expect(størrelseFra({})).toBeNull();
    expect(skriftFra({ '.uno:CharFontName': 'Carlito' })).toBe('Carlito');
    expect(skriftFra({ '.uno:CharFontName': '' })).toBeNull();
    expect(stilFra({ '.uno:StyleApply': 'Heading 1' })).toBe('Overskrift 1');
    expect(stilFra({ '.uno:StyleApply': 'Default Paragraph Style' })).toBe('Standard');
    expect(stilFra({ '.uno:StyleApply': 'Egen stil' })).toBe('Egen stil');
    expect(skriftHandling('Inter')).toEqual({ type: 'uno', kommando: '.uno:CharFontName', args: { 'CharFontName.FamilyName': { type: 'string', value: 'Inter' } } });
  });

  it('søket øverst bruker motorens søk (fram og tilbake)', () => {
    const h = søkHandling('Skjold', true);
    expect(h).toEqual({ type: 'uno', kommando: '.uno:ExecuteSearch', args: {
      'SearchItem.SearchString': { type: 'string', value: 'Skjold' },
      'SearchItem.Backward': { type: 'boolean', value: true },
      'SearchItem.Command': { type: 'long', value: 0 },
    } });
    expect(meldingFor(h, 1)).toBe(JSON.stringify({ MessageId: 'Send_UNO_Command', SendTime: 1, Values: { Command: '.uno:ExecuteSearch', Args: (h as { args: unknown }).args } }));
  });

  it('følger stil, skrift, størrelse, justering og lister i Dokument', () => {
    expect(fulgteKommandoer('dokument')).toEqual(expect.arrayContaining(['.uno:StyleApply', '.uno:CharFontName', '.uno:FontHeight', '.uno:Strikeout', '.uno:CenterPara', '.uno:DefaultBullet']));
    expect(fulgteKommandoer('regneark')).not.toContain('.uno:CharFontName');
  });

  it('arkene og app-knappene sender ingenting til motoren selv', () => {
    expect(meldingFor({ type: 'ark', ark: 'tekst' })).toBeNull();
    expect(meldingFor({ type: 'app', handling: 'sok' })).toBeNull();
  });
});

describe('kommandoene', () => {
  it('bare kjente UNO-kommandoer fra LibreOffice', () => {
    for (const s of ALLE) for (const k of alleKommandoer(s)) expect(k).toMatch(/^\.uno:[A-Za-z][A-Za-z.\-]*$/);
  });

  it('hvert program sender sine egne kommandoer', () => {
    expect(alleKommandoer('dokument')).toEqual(expect.arrayContaining(['.uno:Bold', '.uno:StyleApply', '.uno:BrowseView', '.uno:WordCountDialog', '.uno:InsertPagebreak']));
    expect(alleKommandoer('dokument')).not.toContain('.uno:FreezePanes');
    expect(alleKommandoer('regneark')).toEqual(expect.arrayContaining(['.uno:FreezePanes', '.uno:NumberFormatCurrency', '.uno:BackgroundColor', '.uno:InsertRowsBefore', '.uno:AlignHorizontalCenter']));
    expect(alleKommandoer('presentasjon')).toEqual(expect.arrayContaining(['.uno:InsertPage', '.uno:Grow', '.uno:Shrink', '.uno:NotesMode']));
    expect(alleKommandoer('presentasjon')).not.toContain('.uno:BrowseView');
  });

  it('appen følger tilstanden til knappene som kan lyse eller ha hake', () => {
    const f = fulgteKommandoer('dokument');
    expect(f).toEqual(expect.arrayContaining(['.uno:Undo', '.uno:Bold', '.uno:Italic', '.uno:Underline', '.uno:LeftPara', '.uno:DefaultBullet', '.uno:BrowseView', '.uno:TrackChanges', '.uno:SpellOnline']));
    expect(fulgteKommandoer('regneark')).toEqual(expect.arrayContaining(['.uno:FreezePanes', '.uno:NumberFormatPercent']));
  });

  it('brytere: motorens tilstand først, ellers det appen husker', () => {
    const v = finn(menyFor('mer', 'dokument'), 'skjermvisning');
    expect(bryterPå(v, {}, {})).toBe(false);
    expect(bryterPå(v, {}, { '.uno:BrowseView': true })).toBe(true);
    expect(bryterPå(v, { '.uno:BrowseView': 'false' }, { '.uno:BrowseView': true })).toBe(false);
    expect(bryterPå(v, { '.uno:BrowseView': 'true' }, {})).toBe(true);
  });
});

describe('meldingene til motoren', () => {
  it('UNO-kommandoer går som Send_UNO_Command, med argumenter når de finnes', () => {
    expect(JSON.parse(meldingFor({ type: 'uno', kommando: '.uno:Bold' }, 5)!)).toEqual({ MessageId: 'Send_UNO_Command', SendTime: 5, Values: { Command: '.uno:Bold' } });
    expect(JSON.parse(meldingFor({ type: 'uno', kommando: '.uno:BackgroundColor', args: fyllArgs(null) }, 5)!).Values).toEqual({ Command: '.uno:BackgroundColor', Args: { 'BackgroundColor.Color': { type: 'long', value: -1 } } });
  });

  it('Skjold-broen og motorens API for verter', () => {
    expect(JSON.parse(meldingFor({ type: 'bro', handling: 'zoom', verdier: { retning: 1 } }, 1)!)).toEqual({ MessageId: 'Skjold_App', SendTime: 1, Values: { retning: 1, handling: 'zoom' } });
    expect(JSON.parse(meldingFor({ type: 'vert', id: 'Action_Save', verdier: { Notify: true } }, 1)!).MessageId).toBe('Action_Save');
  });

  it('menyer og deling sender ingenting til motoren', () => {
    expect(meldingFor({ type: 'meny', meny: 'mer' })).toBeNull();
    expect(meldingFor({ type: 'app', handling: 'del' })).toBeNull();
  });

  it('broskriptet og sendeskriptet er gyldig JavaScript', () => {
    expect(() => new Function(broSkript())).not.toThrow();
    const s = sendSkript(meldingFor({ type: 'uno', kommando: '.uno:Bold' })!);
    expect(() => new Function(s)).not.toThrow();
    expect(broSkript()).toContain('kontor-ramme');
    for (const v of VIDERE) expect(broSkript()).toContain(v);
  });
});

describe('meldingene fra motoren', () => {
  const fra = (MessageId: string, Values: Record<string, unknown> = {}) => JSON.stringify({ skjold: 'motor', m: { MessageId, Values } });

  it('tolker lukking, lasting, endringer og broen', () => {
    expect(tolkMelding(JSON.stringify({ skjold: 'lukk' }))).toEqual([{ type: 'lukk' }]);
    expect(tolkMelding(fra('App_LoadingStatus', { Status: 'Frame_Ready' }))).toEqual([]);
    expect(tolkMelding(fra('App_LoadingStatus', { Status: 'Document_Loaded' }))).toEqual([{ type: 'lastet' }]);
    expect(tolkMelding(fra('Doc_ModifiedStatus', { Modified: true }))).toEqual([{ type: 'endret', endret: true }]);
    expect(tolkMelding(fra('Skjold_App_Klar', { versjon: 1, mobil: true, zoom: 100 }))).toEqual([{ type: 'bro', mobil: true, zoom: 100 }]);
    expect(tolkMelding('ikke json')).toEqual([]);
    expect(tolkMelding(fra('Ukjent'))).toEqual([]);
  });

  it('tilstandene: bare UNO-kommandoer med enkle verdier', () => {
    expect(tolkMelding(fra('Skjold_Status', { tilstander: { '.uno:Bold': 'true', '.uno:Undo': 'disabled', annet: 'x', '.uno:Obj': { a: 1 } } })))
      .toEqual([{ type: 'tilstander', tilstander: { '.uno:Bold': 'true', '.uno:Undo': 'disabled' } }]);
  });

  it('filer fra eksport og utskrift: bare http(s)', () => {
    expect(tolkMelding(fra('Download_As', { Type: 'print', URL: 'https://kontor.eksempel.no/cool/x/download/1' })))
      .toEqual([{ type: 'fil', url: 'https://kontor.eksempel.no/cool/x/download/1', formål: 'print', filnavn: '' }]);
    expect(tolkMelding(fra('Download_As', { Type: 'export', URL: 'javascript:alert(1)' }))).toEqual([]);
  });

  it('tilstanden i redigeringen oppdateres', () => {
    let r = oppdater(START, { type: 'lastet' });
    r = oppdater(r, { type: 'tilstander', tilstander: { '.uno:Bold': 'true' } });
    r = oppdater(r, { type: 'tilstander', tilstander: { '.uno:Italic': 'false' } });
    r = oppdater(r, { type: 'bro', mobil: false, zoom: 120 });
    r = oppdater(r, { type: 'endret', endret: true });
    expect(r).toMatchObject({ lastet: true, bro: true, mobil: false, zoom: 120, endret: true, tilstander: { '.uno:Bold': 'true', '.uno:Italic': 'false' } });
    expect(oppdater(r, { type: 'lagret', ok: true }).endret).toBe(false);
    expect(oppdater(r, { type: 'lagret', ok: false }).endret).toBe(true);
  });

  it('filnavn for eksport og utskrift', () => {
    expect(filnavnFor({ formål: 'print', filnavn: '', url: 'https://k/x/print.pdf' }, 'Budsjett 2027.xlsx')).toBe('Budsjett 2027.pdf');
    expect(filnavnFor({ formål: 'export', filnavn: 'Brev.docx', url: 'https://k/x' }, 'Brev.odt')).toBe('Brev.docx');
    expect(filnavnFor({ formål: 'export', filnavn: '', url: 'https://k/cool/x/download/1/Brev.pdf' }, 'Brev.odt')).toBe('Brev.pdf');
    expect(filnavnFor({ formål: 'export', filnavn: '', url: 'https://k/x' }, 'a/b:c.docx')).toBe('a_b_c.pdf');
  });
});

describe('tittelraden', () => {
  it('programmet kommer fra filnavnet, ellers appens eget', () => {
    expect(slagForRedigering('Tall.xlsx', ['dokument', 'regneark', 'presentasjon'])).toBe('regneark');
    expect(slagForRedigering('', ['presentasjon'])).toBe('presentasjon');
    expect(slagForRedigering('Tall.xlsx', ['dokument'])).toBe('dokument');
  });

  it('navn og type som i menyen', () => {
    expect(visningsnavn('Søknad.docx', 'dokument')).toBe('Søknad');
    expect(visningsnavn('', 'dokument')).toBe('Dokument uten navn');
    expect(undertittel('dokument', 24_300)).toBe('Skjold Dokument · 24 kB');
    expect(undertittel('presentasjon', null)).toBe('Skjold Presentasjon');
    expect(størrelseTekst(1_250_000)).toBe('1,3 MB');
    expect(størrelseTekst(2_000_000)).toBe('2 MB');
    expect(størrelseTekst(512)).toBe('512 byte');
  });
});
