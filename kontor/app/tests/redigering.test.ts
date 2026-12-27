import { describe, expect, it } from 'vitest';
import {
  alleKommandoer, AVSNITTSSTILER, bryterPå, eksportFormater, formatKnapper, fulgteKommandoer, fyllArgs, gjeldendeSteg, menyFor,
  menyTittel, nesteStørrelse, nesteSteg, ptTekst, skriftFra, skriftHandling, slagForRedigering, stilFra, størrelseFra,
  størrelseHandling, størrelseTekst, synligeValg, søkHandling, tekstfargeArgs, toppKnapper, undertittel, visningsnavn,
  type Meny, type MenyId, type Valg,
  CELLE_LODDRETT, CELLE_VALG, FORM_VALG, FORMFARGER, formFyllHandling, FUNKSJONER, funksjonHandling, gåTilHandling, innholdHandling, kantArgs,
  kantHandling, KANTER, linjefargeHandling, LYSBILDE_VALG, nyttLysbildeHandling, OPPSETT, oppsettHandling, SORTERING, TALL_EKSTRA,
  tekstfargeHandling, innsettGrupper, MARKERING, markeringHandling, SKRIFTER, tabellHandling,
  bunnForklaring, bunnKnapper, delTekst, filHandlinger, kopiNavn, lysbildeKnapper, nyttFilnavn, telefonOppsett, toppKnapperTelefon,
} from '../src/logikk/redigering';
import { broSkript, filnavnFor, meldingFor, oppdater, sendSkript, START, tolkMelding, VIDERE } from '../src/logikk/bro';
import type { Slag } from '../src/logikk/filtyper';

const ALLE: Slag[] = ['dokument', 'regneark', 'presentasjon'];
const ids = (m: Meny) => m.flat().map((v) => v.id);
const finn = (m: Meny, id: string) => m.flat().find((v) => v.id === id) as Valg;
const MENYER: MenyId[] = ['mer', 'dokumentvalg', 'eksport', 'sett-inn', 'kommentarer', 'stil', 'tall', 'fyll', 'rad', 'tekst-inn', 'innsett', 'farge', 'funksjoner', 'oppsett', 'nytt-oppsett', 'lysbilde-valg', 'arkfaner', 'figurer', 'verktoy'];
const MED_BRO = { bro: true, mobil: true };
const UTEN_BRO = { bro: false, mobil: false };

describe('toppfeltet', () => {
  it('Regneark: Angre, Celle og format (arket), Sett inn (arket), Søk, Del og «…»', () => {
    const k = toppKnapper('regneark');
    expect(k.map((x) => x.id)).toEqual(['angre', 'format', 'sett-inn', 'finn', 'del', 'mer']);
    expect(k.find((x) => x.id === 'format')!.handling).toEqual({ type: 'ark', ark: 'format' });
    expect(k.find((x) => x.id === 'sett-inn')!.handling).toEqual({ type: 'ark', ark: 'sett-inn' });
    expect(k.find((x) => x.id === 'finn')!.etikett).toBe('Søk i regnearket');
  });

  it('Presentasjon: Angre, Format, Sett inn, Spill av, Del og «…»', () => {
    const k = toppKnapper('presentasjon');
    expect(k.map((x) => x.id)).toEqual(['angre', 'format', 'sett-inn', 'spill', 'del', 'mer']);
    expect(k.find((x) => x.id === 'format')!.handling).toEqual({ type: 'ark', ark: 'format' });
    // Spill av i appens vindu via broen; uten broen motorens fullskjerm.
    expect(k.find((x) => x.id === 'spill')!.handling).toEqual({ type: 'bro', handling: 'spill-av' });
    expect(k.find((x) => x.id === 'spill')!.reserve).toEqual({ type: 'vert', id: 'Action_FullscreenPresentation' });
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

  it('samme kapsel i alle tre: Angre først, Del og «…» sist', () => {
    for (const s of ALLE) {
      const k = toppKnapper(s).map((x) => x.id);
      expect(k[0]).toBe('angre');
      expect(k.slice(-2)).toEqual(['del', 'mer']);
      expect(k).toHaveLength(6);
    }
  });
});

describe('«…»-menyen', () => {
  it('har lagringen, dokumentvalg, eksport og utskrift, visning og egne valg per program', () => {
    expect(ids(menyFor('mer', 'dokument'))).toEqual(['autolagre', 'lagre', 'lagre-kopi', 'dokumentvalg', 'eksporter', 'skriv-ut', 'skjermvisning', 'tekststorrelse', 'kommentarer', 'finn', 'ordtelling', 'spor']);
    expect(finn(menyFor('mer', 'dokument'), 'kommentarer').undermeny).toBe('kommentarer');
    expect(ids(menyFor('mer', 'regneark'))).toEqual(['autolagre', 'lagre', 'lagre-kopi', 'dokumentvalg', 'eksporter', 'skriv-ut', 'tekststorrelse', 'ark', 'kommentarer', 'finn', 'frys', 'rutenett', 'filter']);
    expect(finn(menyFor('mer', 'regneark'), 'ark').handling).toEqual({ type: 'ark', ark: 'arkfaner' });
    expect(ids(menyFor('mer', 'presentasjon'))).toEqual(['autolagre', 'lagre', 'lagre-kopi', 'dokumentvalg', 'eksporter', 'skriv-ut', 'tekststorrelse', 'lysbilde', 'kommentarer', 'spill-av-her', 'notater', 'finn']);
    expect(finn(menyFor('mer', 'presentasjon'), 'lysbilde').handling).toEqual({ type: 'ark', ark: 'lysbilde' });
  });

  it('har skillelinjer mellom gruppene (fem grupper)', () => {
    for (const s of ALLE) expect(menyFor('mer', s)).toHaveLength(5);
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
    expect(uten).not.toContain('spill-av-her');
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
    expect(formatKnapper('regneark').map((k) => k.id)).toEqual(['fet', 'kursiv', 'understrek', 'tall', 'justering', 'fyll', 'farge', 'sum', 'tastatur']);
    expect(formatKnapper('presentasjon').map((k) => k.id)).toEqual(['sett-inn', 'format', 'fet', 'kursiv', 'understrek', 'justering', 'liste', 'farge', 'tastatur']);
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

  it('regneark: tallformat, fyll og tekstfarge i menyer; autosum og skjul tastaturet rett på', () => {
    const k = formatKnapper('regneark');
    expect(k.find((x) => x.id === 'tall')!.handling).toEqual({ type: 'meny', meny: 'tall' });
    expect(k.find((x) => x.id === 'fyll')!.handling).toEqual({ type: 'meny', meny: 'fyll' });
    expect(k.find((x) => x.id === 'farge')!.handling).toEqual({ type: 'meny', meny: 'farge' });
    expect(k.find((x) => x.id === 'tastatur')!.handling).toEqual({ type: 'app', handling: 'tastatur' });
    // Tallformatene: tall, valuta (kr i norske regneark), prosent og dato.
    expect(ids(menyFor('tall', 'regneark'))).toEqual(expect.arrayContaining(['tall', 'valuta', 'prosent', 'dato']));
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
    expect(skriftFra({ '.uno:CharFontName': 'Carlito;Calibri;sans-serif' })).toBe('Carlito');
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
    expect(fulgteKommandoer('regneark')).not.toContain('.uno:StyleApply');
    expect(fulgteKommandoer('regneark')).toEqual(expect.arrayContaining(['.uno:CharFontName', '.uno:FontHeight', '.uno:AlignVCenter', '.uno:WrapText', '.uno:ToggleMergeCells']));
    expect(fulgteKommandoer('presentasjon')).toEqual(expect.arrayContaining(['.uno:CharFontName', '.uno:CenterPara', '.uno:DefaultBullet']));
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
    expect(alleKommandoer('regneark')).toEqual(expect.arrayContaining(['.uno:SetBorderStyle', '.uno:WrapText', '.uno:ToggleMergeCells', '.uno:SortAscending', '.uno:EnterString', '.uno:RenameTable', '.uno:Remove', '.uno:InsertCurrentDate', '.uno:FunctionDialog']));
    expect(alleKommandoer('presentasjon')).toEqual(expect.arrayContaining(['.uno:InsertPage', '.uno:DuplicatePage', '.uno:DeletePage', '.uno:MovePageUp', '.uno:MovePageDown', '.uno:AssignLayout', '.uno:FillColor', '.uno:SlideChangeWindow', '.uno:NotesMode']));
    expect(alleKommandoer('presentasjon')).not.toContain('.uno:SetBorderStyle');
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
    expect(tolkMelding(fra('Skjold_App_Klar', { versjon: 1, mobil: true, zoom: 100 }))).toEqual([{ type: 'bro', mobil: true, zoom: 100, versjon: 1 }]);
    expect(tolkMelding(fra('Skjold_App_Klar', { versjon: 3, mobil: false }))).toEqual([{ type: 'bro', mobil: false, zoom: 0, versjon: 3 }]);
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
    r = oppdater(r, { type: 'bro', mobil: false, zoom: 120, versjon: 2 });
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

describe('Regneark: arkene og kommandoene', () => {
  it('Sett inn: rader og kolonner, slett, funksjon, diagram, bilde, kommentar, lenke og dato', () => {
    expect(ids(menyFor('innsett', 'regneark'))).toEqual(['rad-over', 'rad-under', 'kolonne-venstre', 'kolonne-hoyre', 'slett-rad', 'slett-kolonne', 'funksjon', 'diagram', 'bilde', 'kommentar', 'lenke', 'dato', 'klokke']);
    expect(finn(menyFor('innsett', 'regneark'), 'funksjon').undermeny).toBe('funksjoner');
    expect(finn(menyFor('innsett', 'regneark'), 'dato').handling).toEqual({ type: 'uno', kommando: '.uno:InsertCurrentDate' });
    expect(ids(synligeValg(menyFor('innsett', 'regneark'), UTEN_BRO))).not.toContain('bilde');
  });

  it('funksjonene: autosum med funksjonen, HVIS i veiviseren', () => {
    expect(FUNKSJONER.map((f) => f.navn)).toEqual(['SUM', 'GJENNOMSNITT', 'ANTALL', 'MIN', 'MAKS', 'HVIS']);
    const m = menyFor('funksjoner', 'regneark');
    expect(finn(m, 'fn-sum').handling).toEqual({ type: 'uno', kommando: '.uno:AutoSum' });
    expect(finn(m, 'fn-gjennomsnitt').handling).toEqual({ type: 'uno', kommando: '.uno:AutoSum', args: { Function: { type: 'string', value: 'average' } } });
    expect(finn(m, 'fn-maks').handling).toEqual({ type: 'uno', kommando: '.uno:AutoSum', args: { Function: { type: 'string', value: 'max' } } });
    expect(finn(m, 'fn-hvis').handling).toEqual({ type: 'uno', kommando: '.uno:FunctionDialog' });
    expect(funksjonHandling(FUNKSJONER[2]!)).toEqual({ type: 'uno', kommando: '.uno:AutoSum', args: { Function: { type: 'string', value: 'count' } } });
    for (const v of m.flat()) expect(v.undertekst ?? v.id === 'fn-alle').toBeTruthy();
  });

  it('kantlinjene: fire ytterkanter og to indre linjer (BorderLine2), 0 er ingen linje', () => {
    const alle = kantArgs(KANTER.find((k) => k.id === 'alle')!.kanter);
    expect(alle.OuterBorder!.type).toBe('[]any');
    const ytre = alle.OuterBorder!.value as { type: string; value: { OuterLineWidth?: { value: number } } }[];
    expect(ytre).toHaveLength(8);
    expect(ytre.slice(0, 4).every((l) => l.type === 'com.sun.star.table.BorderLine2' && l.value.OuterLineWidth!.value > 0)).toBe(true);
    const ingen = kantArgs(KANTER[0]!.kanter).InnerBorder!.value as { value: { OuterLineWidth?: { value: number } } }[];
    expect(ingen[0]!.value.OuterLineWidth!.value).toBe(0);
    expect(kantHandling(KANTER[1]!.kanter)).toMatchObject({ type: 'uno', kommando: '.uno:SetBorderStyle' });
    expect(KANTER.map((k) => k.id)).toEqual(['ingen', 'rundt', 'alle', 'bunn']);
  });

  it('cellevalg, sortering og tall: brytere har hake fra motoren', () => {
    expect(CELLE_VALG.map((v) => v.bryter)).toEqual(['.uno:WrapText', '.uno:ToggleMergeCells']);
    expect(SORTERING.map((v) => (v.handling as { kommando: string }).kommando)).toEqual(['.uno:SortAscending', '.uno:SortDescending', '.uno:DataSort', '.uno:DataFilterAutoFilter']);
    expect(TALL_EKSTRA.map((v) => v.id)).toEqual(['flere-desimaler', 'faerre-desimaler', 'tusen']);
    expect(CELLE_LODDRETT.map((j) => j.kommando)).toEqual(['.uno:AlignTop', '.uno:AlignVCenter', '.uno:AlignBottom']);
  });

  it('tekstfargen: Color i Regneark og Presentasjon, FontColor i Dokument', () => {
    expect(tekstfargeHandling('regneark', '#3552C8')).toEqual({ type: 'uno', kommando: '.uno:Color', args: { 'Color.Color': { type: 'long', value: 0x3552c8 } } });
    expect(tekstfargeHandling('presentasjon', null)).toEqual({ type: 'uno', kommando: '.uno:Color', args: { 'Color.Color': { type: 'long', value: -1 } } });
    expect(tekstfargeHandling('dokument', null)).toEqual({ type: 'uno', kommando: '.uno:FontColor', args: tekstfargeArgs(null) });
    expect((finn(menyFor('farge', 'regneark'), 'farge-bla').handling as { kommando: string }).kommando).toBe('.uno:Color');
  });

  it('arkfanene: nytt og dupliser via broen, gi nytt navn og slett i motorens vinduer', () => {
    const m = menyFor('arkfaner', 'regneark');
    expect(ids(m)).toEqual(['nytt-ark', 'gi-navn', 'dupliser-ark', 'slett-ark']);
    expect(finn(m, 'nytt-ark').handling).toEqual({ type: 'bro', handling: 'side', verdier: { gjør: 'ny' } });
    expect(finn(m, 'slett-ark').handling).toEqual({ type: 'uno', kommando: '.uno:Remove' });
    expect(ids(synligeValg(m, UTEN_BRO))).toEqual(['gi-navn', 'slett-ark']);
    expect(gåTilHandling(2)).toEqual({ type: 'bro', handling: 'side', verdier: { gjør: 'gå', nr: 2 } });
  });

  it('innholdsfeltet skriver i cellen med EnterString', () => {
    expect(innholdHandling('=SUM(A1:A3)')).toEqual({ type: 'uno', kommando: '.uno:EnterString', args: { StringName: { type: 'string', value: '=SUM(A1:A3)' } } });
  });
});

describe('Presentasjon: arkene, stripa og kommandoene', () => {
  it('Sett inn: nytt lysbilde med oppsett, tekstboks, bilde, former, tabell, diagram og lenke', () => {
    expect(ids(menyFor('innsett', 'presentasjon'))).toEqual(['nytt-lysbilde', 'dupliser', 'tekstboks', 'bilde', 'rektangel', 'sirkel', 'pil', 'linje', 'tabell', 'diagram', 'lenke', 'kommentar']);
    expect(finn(menyFor('innsett', 'presentasjon'), 'nytt-lysbilde').undermeny).toBe('nytt-oppsett');
  });

  it('nytt lysbilde med oppsett: InsertPage og så AssignLayout', () => {
    expect(OPPSETT.map((o) => o.tittel)).toEqual(['Tittellysbilde', 'Tittel og innhold', 'To kolonner', 'Bare tittel', 'Sentrert tekst', 'Tomt']);
    const v = finn(menyFor('nytt-oppsett', 'presentasjon'), 'oppsett-1');
    expect(v.oppsett).toBe(1);
    expect(v.handling).toEqual(nyttLysbildeHandling(1));
    expect(nyttLysbildeHandling(1)).toEqual({ type: 'flere', handlinger: [{ type: 'uno', kommando: '.uno:InsertPage' }, oppsettHandling(1)] });
    expect(oppsettHandling(20)).toEqual({ type: 'uno', kommando: '.uno:AssignLayout', args: { WhatLayout: { type: 'long', value: 20 } } });
    // Flere kommandoer på rad sendes én og én (rediger.tsx), ikke som én melding.
    expect(meldingFor(nyttLysbildeHandling(0))).toBeNull();
  });

  it('stripa: nytt, dupliser, slett, flytt og oppsett', () => {
    const m = menyFor('lysbilde-valg', 'presentasjon');
    expect(ids(m)).toEqual(['nytt', 'dupliser', 'slett', 'fram', 'bak', 'lysbilde']);
    expect(finn(m, 'slett').handling).toEqual({ type: 'uno', kommando: '.uno:DeletePage' });
    expect(finn(m, 'fram').handling).toEqual({ type: 'uno', kommando: '.uno:MovePageUp' });
    expect(finn(m, 'lysbilde').handling).toEqual({ type: 'ark', ark: 'lysbilde' });
  });

  it('form og lysbilde: fyll, linje, ordne, bakgrunn, overgang og animasjon', () => {
    expect(formFyllHandling('#D9A441')).toEqual({ type: 'uno', kommando: '.uno:FillColor', args: { 'FillColor.Color': { type: 'long', value: 0xd9a441 } } });
    expect(linjefargeHandling('#FFFFFF')).toEqual({ type: 'uno', kommando: '.uno:XLineColor', args: { 'XLineColor.Color': { type: 'long', value: 0xffffff } } });
    expect(FORMFARGER[0]!.farge).toBe('#D9A441');
    expect(FORM_VALG.map((v) => v.id)).toEqual(['fremst', 'bakerst', 'omrade', 'linje']);
    expect(LYSBILDE_VALG.map((v) => v.id)).toEqual(['bakgrunn', 'overgang', 'animasjon', 'storrelse']);
    expect(LYSBILDE_VALG[0]!.krever).toBe('bro');
  });

  it('formatlinja i tekstbokser åpner Sett inn- og Format-arket', () => {
    const k = formatKnapper('presentasjon');
    expect(k.find((x) => x.id === 'sett-inn')!.handling).toEqual({ type: 'ark', ark: 'sett-inn' });
    expect(k.find((x) => x.id === 'format')!.handling).toEqual({ type: 'ark', ark: 'format' });
  });
});

describe('broen: deler, miniatyrer og cellen', () => {
  const fra = (MessageId: string, Values: Record<string, unknown> = {}) => JSON.stringify({ skjold: 'motor', m: { MessageId, Values } });

  it('delene: antall, valgt (innenfor) og navn', () => {
    expect(tolkMelding(fra('Skjold_Deler', { antall: 3, valgt: 7, navn: ['Ark1', 'Budsjett', 2] }))).toEqual([{ type: 'deler', antall: 3, valgt: 2, navn: ['Ark1', 'Budsjett', '2'] }]);
    expect(tolkMelding(fra('Skjold_Deler', { antall: 0 }))).toEqual([]);
  });

  it('miniatyrene: bare bilder som data-adresse', () => {
    expect(tolkMelding(fra('Skjold_Miniatyr', { nr: 1, bilde: 'data:image/png;base64,AAAA' }))).toEqual([{ type: 'miniatyr', nr: 1, bilde: 'data:image/png;base64,AAAA' }]);
    expect(tolkMelding(fra('Skjold_Miniatyr', { nr: 1, bilde: 'https://eksempel.no/x.png' }))).toEqual([]);
    expect(tolkMelding(fra('Skjold_Miniatyr', { nr: -1, bilde: 'data:image/png;base64,AAAA' }))).toEqual([]);
  });

  it('cellen og tilstanden: delene, miniatyrene og cellen huskes', () => {
    expect(tolkMelding(fra('Skjold_Celle', { adresse: 'B2', innhold: '=SUM(A1:A3)' }))).toEqual([{ type: 'celle', adresse: 'B2', innhold: '=SUM(A1:A3)' }]);
    let r = oppdater(START, { type: 'deler', antall: 3, valgt: 1, navn: [] });
    r = oppdater(r, { type: 'miniatyr', nr: 2, bilde: 'data:image/png;base64,B' });
    expect(r.miniatyrer[2]).toBe('data:image/png;base64,B');
    // Et lysbilde er slettet: bildet etter slutten faller bort.
    r = oppdater(r, { type: 'deler', antall: 2, valgt: 1, navn: [] });
    expect(r.miniatyrer[2]).toBeUndefined();
    expect(r.deler).toEqual({ antall: 2, valgt: 1, navn: [] });
    expect(oppdater(r, { type: 'celle', adresse: 'A1', innhold: '5' }).celle).toEqual({ adresse: 'A1', innhold: '5' });
  });
});

describe('iPhone: toppfeltet, kapselen nederst og Fil-arket', () => {
  it('bare Regneark og Presentasjon får iPhone-oppsettet', () => {
    expect(telefonOppsett('regneark')).toBe(true);
    expect(telefonOppsett('presentasjon')).toBe(true);
    expect(telefonOppsett('dokument')).toBe(false);
  });

  it('Presentasjon: Angre, Format, Fremvis, Søk, Del og «…» (Fil-arket) øverst', () => {
    const k = toppKnapperTelefon('presentasjon');
    expect(k.map((x) => x.id)).toEqual(['angre', 'format', 'spill', 'finn', 'del', 'mer']);
    expect(k[0]!.handling).toEqual({ type: 'uno', kommando: '.uno:Undo' });
    expect(k[5]!.handling).toEqual({ type: 'app', handling: 'fil' });
    expect(k[2]!.reserve).toEqual({ type: 'vert', id: 'Action_FullscreenPresentation' });
  });

  it('Regneark: Del og «…» øverst', () => {
    expect(toppKnapperTelefon('regneark').map((x) => x.id)).toEqual(['del', 'mer']);
  });

  it('Presentasjon nederst: åtte knapper som i forbildet, og resten av «Sett inn»', () => {
    const k = bunnKnapper('presentasjon');
    expect(k.map((x) => x.id)).toEqual(['nytt-lysbilde', 'oppsett', 'bilde', 'kamera', 'kommentar', 'tekstboks', 'tabell', 'figur', 'sett-inn']);
    expect(k.find((x) => x.id === 'nytt-lysbilde')!.handling).toEqual({ type: 'uno', kommando: '.uno:InsertPage' });
    expect(k.find((x) => x.id === 'oppsett')!.handling).toEqual({ type: 'meny', meny: 'oppsett' });
    expect(k.find((x) => x.id === 'tekstboks')!.handling).toEqual({ type: 'uno', kommando: '.uno:Text' });
    expect(menyFor('figurer', 'presentasjon').flat().map((v) => v.id)).toEqual(['rektangel', 'sirkel', 'pil', 'linje']);
  });

  it('det motoren ikke kan, vises dempet med en forklaring', () => {
    const k = bunnKnapper('presentasjon');
    const kamera = k.find((x) => x.id === 'kamera')!;
    const bilde = k.find((x) => x.id === 'bilde')!;
    expect(bunnForklaring(kamera, MED_BRO)).toBeTruthy();
    expect(bunnForklaring(bilde, MED_BRO)).toBeNull();
    expect(bunnForklaring(bilde, UTEN_BRO)).toBeTruthy();
    expect(bunnForklaring(k.find((x) => x.id === 'tabell')!, UTEN_BRO)).toBeNull();
  });

  it('Regneark nederst: arket, Søk, Filter, Fyllfarge og «…» (Verktøy med Angre, Celle og format og Sett inn)', () => {
    const k = bunnKnapper('regneark');
    expect(k.map((x) => x.id)).toEqual(['ark', 'finn', 'filter', 'fyll', 'mer']);
    expect(k[2]!.handling).toEqual({ type: 'uno', kommando: '.uno:DataFilterAutoFilter' });
    expect(k[3]!.handling).toEqual({ type: 'meny', meny: 'fyll' });
    const v = ids(menyFor('verktoy', 'regneark'));
    expect(v).toEqual(expect.arrayContaining(['angre', 'gjor-om', 'format', 'sett-inn', 'ark', 'frys', 'rutenett']));
    expect(bunnKnapper('dokument')).toEqual([]);
  });

  it('Notater og Kommentarer over stripa, og «Lysbilde 1 av 3»', () => {
    expect(lysbildeKnapper().map((x) => x.id)).toEqual(['notater', 'kommentarer']);
    expect(lysbildeKnapper()[0]!.handling).toEqual({ type: 'uno', kommando: '.uno:NotesMode' });
    expect(delTekst('presentasjon', { antall: 3, valgt: 0, navn: [] })).toBe('Lysbilde 1 av 3');
    expect(delTekst('presentasjon', null)).toBe('Lysbilde');
    expect(delTekst('regneark', { antall: 2, valgt: 1, navn: ['Ark1', 'Budsjett'] })).toBe('Budsjett');
    expect(delTekst('regneark', null)).toBe('Ark');
  });

  it('Fil-arket: filhandlingene, og det som ikke går er dempet med en grunn', () => {
    const alle = filHandlinger({ bro: true, drive: true });
    expect(alle.map((r) => r.id)).toEqual(['lagre-kopi', 'send-kopi', 'eksporter', 'skriv-ut', 'gi-navn', 'versjoner', 'egenskaper']);
    expect(alle.filter((r) => r.av).map((r) => r.id)).toEqual(['versjoner']);
    const gammel = filHandlinger({ bro: false, drive: false });
    expect(gammel.filter((r) => !r.av).map((r) => r.id)).toEqual(['egenskaper']);
  });

  it('nytt navn beholder filendelsen, og kopien heter «(kopi)»', () => {
    expect(nyttFilnavn('Bok.xlsx', 'Budsjett')).toBe('Budsjett.xlsx');
    expect(nyttFilnavn('Bok.xlsx', 'Budsjett.xlsx')).toBe('Budsjett.xlsx');
    expect(nyttFilnavn('Bok.xlsx', '  a/b  ')).toBe('a b.xlsx');
    expect(nyttFilnavn('Bok.xlsx', '   ')).toBeNull();
    expect(kopiNavn('Bok.xlsx')).toBe('Bok (kopi).xlsx');
  });

  it('broen versjon 3 kan skjule motorens formellinje og arkfaner', () => {
    expect(JSON.parse(meldingFor({ type: 'bro', handling: 'linjer' }, 1)!)).toEqual({ MessageId: 'Skjold_App', SendTime: 1, Values: { handling: 'linjer' } });
  });
});

describe('arkene i skriveflaten', () => {
  it('Sett inn: hvert valg i menyen har en flis, og ingen står to ganger', () => {
    for (const s of ALLE) {
      const fliser = innsettGrupper(s, MED_BRO).flatMap((g) => g.valg.map((v) => v.id));
      expect([...fliser].sort()).toEqual([...ids(menyFor('innsett', s))].sort());
      expect(new Set(fliser).size).toBe(fliser.length);
    }
  });

  it('Sett inn uten broen: valg motoren ikke kan gjøre er borte, og ingen grupper er tomme', () => {
    for (const s of ALLE) {
      const g = innsettGrupper(s, UTEN_BRO);
      expect(g.flatMap((x) => x.valg.map((v) => v.id))).not.toContain('bilde');
      expect(g.every((x) => x.valg.length > 0)).toBe(true);
    }
  });

  it('tabellvelgeren og markeringen sender motorens egne kommandoer', () => {
    expect(tabellHandling(4, 5)).toEqual({ type: 'uno', kommando: '.uno:InsertTable?Columns=4&Rows=5' });
    expect(markeringHandling('#FBEFC9')).toEqual({ type: 'uno', kommando: '.uno:CharBackColor', args: { 'CharBackColor.Color': { type: 'long', value: 0xfbefc9 } } });
    expect(markeringHandling(null)).toMatchObject({ args: { 'CharBackColor.Color': { value: -1 } } });
    expect(MARKERING[0]!.farge).toBeNull();
    expect(alleKommandoer('dokument')).toContain('.uno:CharBackColor');
    expect(alleKommandoer('regneark')).not.toContain('.uno:CharBackColor');
  });

  it('skriftene står én gang hver', () => {
    expect(new Set(SKRIFTER).size).toBe(SKRIFTER.length);
    expect(SKRIFTER).toEqual(expect.arrayContaining(['Carlito', 'Lora', 'IBM Plex Mono']));
  });
});
