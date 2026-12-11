import { SLAG, filendelse, slagFor, type Slag } from './filtyper.ts';

// Redigeringsvisningen i appene: hva toppfeltet, «…»-menyen, menyene og formatlinja over tastaturet inneholder for
// Dokument, Regneark og Presentasjon, og hva hver knapp sender til motoren (Collabora Online / LibreOffice).
// Ren TypeScript uten React Native, så testene kan sjekke hver variant og hver kommando.
//
// Knappene sender tre slags meldinger (se bro.ts):
//  - UNO-kommandoer fra LibreOffice (`Send_UNO_Command`), samme kommandoer som motorens egne menyer bruker.
//  - Motorens API for verter (`Action_FullscreenPresentation` osv.).
//  - Skjold-broen (`Skjold_App`) i kontor/tema/branding.js, for det API-et ikke har: lukke tastaturet, formatpanelet,
//    zoom og eksport som fil til appen. Valg som trenger broen (`krever: 'bro'`), vises bare når motoren har den.
//
// Oppsettet er inspirert av skriveprogrammene på iPhone og iPad (toppfelt, glassmeny, formatlinje over tastaturet),
// men ikonene, fargene og ordene er Skjolds egne.

/** Navnene på ikonene i redigeringen (tegnet i src/redigering/ikoner.tsx). */
export type IkonId =
  | 'ferdig' | 'angre' | 'gjor' | 'sett-inn' | 'kommentar' | 'kommentarer' | 'format' | 'mer' | 'del' | 'pil' | 'tilbake'
  | 'avsnitt' | 'fet' | 'kursiv' | 'understrek' | 'venstre' | 'midt' | 'hoyre' | 'blokk' | 'liste' | 'punkt' | 'nummer'
  | 'tall' | 'fyll' | 'rad' | 'lysbilde' | 'storre' | 'mindre' | 'tekst' | 'eksport' | 'skriv-ut' | 'skjerm'
  | 'valg' | 'finn' | 'ordtelling' | 'spill' | 'frys' | 'rutenett' | 'notater' | 'tabell' | 'bilde' | 'diagram'
  | 'lenke' | 'sideskift' | 'linjeskift' | 'spor' | 'stavekontroll' | 'side' | 'egenskaper' | 'sorter' | 'filter'
  | 'sum' | 'funksjon' | 'kolonne' | 'slett' | 'kopi' | 'figur' | 'regn';

export type UnoArgs = Record<string, { type: string; value: unknown }>;

/** Meldingene i Skjold-broen (kontor/tema/branding.js, «Skjold_App»). */
export type BroHandling =
  | 'folg' // følg tilstanden til disse UNO-kommandoene (fet, angre …)
  | 'ferdig' // lukk tastaturet
  | 'format' // formatpanelet (motorens eget)
  | 'kommentarer' // listen med kommentarer
  | 'ny-kommentar'
  | 'sett-inn' // motorens egen «Sett inn»-liste på telefon (bilder fra enheten og alt annet)
  | 'zoom' // tekststørrelse: retning 1, -1 eller 0 (tilbake til 100 %)
  | 'spill-av' // presentasjonen i appens vindu
  | 'last-ned'; // eksport og utskrift som fil til appen (Download_As)

export type Handling =
  | { type: 'uno'; kommando: string; args?: UnoArgs }
  | { type: 'vert'; id: 'Action_Save'; verdier?: Record<string, unknown> }
  | { type: 'bro'; handling: BroHandling; verdier?: Record<string, unknown> }
  | { type: 'meny'; meny: MenyId }
  | { type: 'app'; handling: 'del' };

export type MenyId = 'mer' | 'sett-inn' | 'kommentarer' | 'stil' | 'tall' | 'fyll' | 'rad' | 'tekst-inn' | 'dokumentvalg' | 'eksport';

export interface Valg {
  id: string;
  tittel: string;
  ikon: IkonId;
  handling?: Handling;
  /** Undermeny (vises med › og en tilbakerad, som i en navigasjonsliste). */
  undermeny?: MenyId;
  /** UNO-kommandoen som gir haken (på/av). Uten tilstand fra motoren husker appen selv hva du valgte. */
  bryter?: string;
  /** Kort beskjed etter trykket: [slått på, slått av] for brytere, ellers bare den første. */
  beskjed?: [string, string?];
  /** Trenger Skjold-broen i motoren (kontor/tema/branding.js), eller telefonvisningen i motoren (mobilpanelene). */
  krever?: 'bro' | 'mobil';
  /** Raden med − og + (tekststørrelse). */
  zoom?: true;
  /** Fargeprøve foran tittelen (fyllfarger). */
  farge?: string;
}

export type Meny = Valg[][];

export interface Syklus {
  steg: { kommando: string; ikon: IkonId; etikett: string }[];
}

export interface FormatKnapp {
  id: string;
  etikett: string;
  ikon: IkonId;
  handling?: Handling;
  /** Knapper som går rundt mellom flere valg (justering, liste). */
  syklus?: Syklus;
  /** UNO-kommandoen som viser knappen som aktiv (fet, kursiv …). */
  aktiv?: string;
}

export interface ToppKnapp {
  id: 'angre' | 'sett-inn' | 'kommentarer' | 'format' | 'mer';
  etikett: string;
  ikon: IkonId;
  handling: Handling;
  /** Reserve når motoren ikke har Skjold-broen. */
  reserve?: Handling;
  /** Grå når denne kommandoen er «disabled» i motoren. */
  avNår?: string;
}

const uno = (kommando: string, args?: UnoArgs): Handling => (args ? { type: 'uno', kommando, args } : { type: 'uno', kommando });
const bro = (handling: BroHandling, verdier?: Record<string, unknown>): Handling => (verdier ? { type: 'bro', handling, verdier } : { type: 'bro', handling });
const meny = (m: MenyId): Handling => ({ type: 'meny', meny: m });

// ---------- typene ----------

/** «Skjold Dokument» osv. */
export const typeNavn = (slag: Slag) => `Skjold ${SLAG[slag].navn}`;

/** Programmet redigeringen gjelder: fra filnavnet, ellers appens eget program (Skjold Regneark åpner bare regneark). */
export function slagForRedigering(navn: string, appSlag: Slag[]): Slag {
  if (filendelse(navn)) {
    const s = slagFor(navn);
    if (appSlag.includes(s)) return s;
  }
  return appSlag[0] ?? 'dokument';
}

/** «24 kB», «1,2 MB» (norsk desimalkomma). */
export function størrelseTekst(byte: number | null | undefined): string {
  const b = Number(byte);
  if (!Number.isFinite(b) || b <= 0) return '';
  if (b < 1000) return `${Math.round(b)} byte`;
  const enheter = ['kB', 'MB', 'GB'];
  let v = b / 1000;
  let i = 0;
  while (v >= 1000 && i < enheter.length - 1) { v /= 1000; i++; }
  const tekst = v < 10 ? v.toFixed(1).replace('.', ',').replace(/,0$/, '') : String(Math.round(v));
  return `${tekst} ${enheter[i]}`;
}

/** Undertittelen i menyen: «Skjold Dokument · 24 kB». */
export const undertittel = (slag: Slag, byte?: number | null) => [typeNavn(slag), størrelseTekst(byte)].filter(Boolean).join(' · ');

/** Navnet uten filendelse, eller «Dokument uten navn». */
export function visningsnavn(navn: string, slag: Slag): string {
  const n = (navn ?? '').trim();
  const uten = filendelse(n) ? n.slice(0, n.lastIndexOf('.')) : n;
  if (uten) return uten;
  return { dokument: 'Dokument uten navn', regneark: 'Regneark uten navn', presentasjon: 'Presentasjon uten navn' }[slag];
}

// ---------- toppfeltet ----------

/** Kapselen øverst til høyre: Angre, Sett inn, Kommentarer, Format og «…». Like i alle tre programmene. */
export function toppKnapper(_slag: Slag): ToppKnapp[] {
  return [
    { id: 'angre', etikett: 'Angre', ikon: 'angre', handling: uno('.uno:Undo'), avNår: '.uno:Undo' },
    { id: 'sett-inn', etikett: 'Sett inn', ikon: 'sett-inn', handling: meny('sett-inn') },
    { id: 'kommentarer', etikett: 'Kommentarer', ikon: 'kommentarer', handling: meny('kommentarer') },
    // Formatpanelet er motorens eget (mobilpanelet på telefon, egenskapspanelet på nettbrett).
    { id: 'format', etikett: 'Format', ikon: 'format', handling: bro('format'), reserve: uno('.uno:SidebarDeck.PropertyDeck') },
    { id: 'mer', etikett: 'Mer', ikon: 'mer', handling: meny('mer') },
  ];
}

// ---------- menyene ----------

const EKSPORT: Record<Slag, { format: string; tittel: string }[]> = {
  dokument: [
    { format: 'pdf', tittel: 'PDF' },
    { format: 'docx', tittel: 'Word (.docx)' },
    { format: 'odt', tittel: 'OpenDocument (.odt)' },
    { format: 'rtf', tittel: 'Rik tekst (.rtf)' },
    { format: 'txt', tittel: 'Ren tekst (.txt)' },
    { format: 'epub', tittel: 'E-bok (.epub)' },
  ],
  regneark: [
    { format: 'pdf', tittel: 'PDF' },
    { format: 'xlsx', tittel: 'Excel (.xlsx)' },
    { format: 'ods', tittel: 'OpenDocument (.ods)' },
    { format: 'csv', tittel: 'CSV (.csv)' },
  ],
  presentasjon: [
    { format: 'pdf', tittel: 'PDF' },
    { format: 'pptx', tittel: 'PowerPoint (.pptx)' },
    { format: 'odp', tittel: 'OpenDocument (.odp)' },
  ],
};

/** Formatene du kan eksportere til i hvert program. */
export const eksportFormater = (slag: Slag) => EKSPORT[slag].map((e) => e.format);

/** Ord for hvert program i menyene. */
const ORD: Record<Slag, { valg: string; finn: string }> = {
  dokument: { valg: 'Dokumentvalg', finn: 'Finn og erstatt' },
  regneark: { valg: 'Regnearkvalg', finn: 'Finn og erstatt' },
  presentasjon: { valg: 'Presentasjonsvalg', finn: 'Finn og erstatt' },
};

/** «…»-menyen: valg for dokumentet, eksport og utskrift, visning, og det som hører til hvert program. */
function merMeny(slag: Slag): Meny {
  const visning: Valg[] = [];
  // Skjermvisning: LibreOffices nettvisning, der teksten brytes etter skjermen i stedet for etter arket.
  if (slag === 'dokument') {
    visning.push({ id: 'skjermvisning', tittel: 'Skjermvisning', ikon: 'skjerm', handling: uno('.uno:BrowseView'), bryter: '.uno:BrowseView', beskjed: ['Skjermvisning er på.', 'Skjermvisning er av.'] });
  }
  visning.push({ id: 'tekststorrelse', tittel: 'Tekststørrelse', ikon: 'tekst', zoom: true, krever: 'bro' });

  const egne: Record<Slag, Valg[]> = {
    dokument: [
      { id: 'finn', tittel: ORD.dokument.finn, ikon: 'finn', handling: uno('.uno:SearchDialog') },
      { id: 'ordtelling', tittel: 'Ordtelling', ikon: 'ordtelling', handling: uno('.uno:WordCountDialog') },
      { id: 'spor', tittel: 'Spor endringer', ikon: 'spor', handling: uno('.uno:TrackChanges'), bryter: '.uno:TrackChanges', beskjed: ['Endringene spores.', 'Sporing av endringer er av.'] },
    ],
    regneark: [
      { id: 'finn', tittel: ORD.regneark.finn, ikon: 'finn', handling: uno('.uno:SearchDialog') },
      { id: 'frys', tittel: 'Frys rader og kolonner', ikon: 'frys', handling: uno('.uno:FreezePanes'), bryter: '.uno:FreezePanes', beskjed: ['Rader og kolonner er frosset.', 'Frysingen er tatt bort.'] },
      { id: 'rutenett', tittel: 'Rutenett', ikon: 'rutenett', handling: uno('.uno:ToggleSheetGrid'), bryter: '.uno:ToggleSheetGrid', beskjed: ['Rutenettet vises.', 'Rutenettet er skjult.'] },
      { id: 'filter', tittel: 'Autofilter', ikon: 'filter', handling: uno('.uno:DataFilterAutoFilter'), bryter: '.uno:DataFilterAutoFilter' },
    ],
    presentasjon: [
      { id: 'spill-av', tittel: 'Spill av', ikon: 'spill', handling: bro('spill-av'), krever: 'bro' },
      { id: 'spill-av-her', tittel: 'Spill av fra dette lysbildet', ikon: 'spill', handling: bro('spill-av', { fraDette: true }), krever: 'bro' },
      { id: 'notater', tittel: 'Presentasjonsnotater', ikon: 'notater', handling: uno('.uno:NotesMode'), bryter: '.uno:NotesMode' },
      { id: 'finn', tittel: ORD.presentasjon.finn, ikon: 'finn', handling: uno('.uno:SearchDialog') },
    ],
  };

  return [
    [{ id: 'dokumentvalg', tittel: ORD[slag].valg, ikon: 'valg', undermeny: 'dokumentvalg' }],
    [
      { id: 'eksporter', tittel: 'Eksporter', ikon: 'eksport', undermeny: 'eksport', krever: 'bro' },
      { id: 'skriv-ut', tittel: 'Skriv ut', ikon: 'skriv-ut', handling: bro('last-ned', { type: 'print' }), krever: 'bro' },
    ],
    visning,
    egne[slag],
  ];
}

function dokumentvalg(slag: Slag): Meny {
  const side: Record<Slag, Valg> = {
    dokument: { id: 'sideoppsett', tittel: 'Sideoppsett', ikon: 'side', handling: uno('.uno:PageDialog') },
    regneark: { id: 'sideoppsett', tittel: 'Utskriftsformat', ikon: 'side', handling: uno('.uno:PageFormatDialog') },
    presentasjon: { id: 'sideoppsett', tittel: 'Lysbildestørrelse', ikon: 'side', handling: uno('.uno:PageSetup') },
  };
  const ekstra: Valg[] = slag === 'regneark'
    ? [{ id: 'regn-ut', tittel: 'Regn ut på nytt', ikon: 'regn', handling: uno('.uno:Calculate'), beskjed: ['Regnet ut på nytt.'] }]
    : [];
  return [
    [side[slag], { id: 'egenskaper', tittel: 'Egenskaper', ikon: 'egenskaper', handling: uno('.uno:SetDocumentProperties') }],
    [
      { id: 'stavekontroll', tittel: 'Stavekontroll mens du skriver', ikon: 'stavekontroll', handling: uno('.uno:SpellOnline'), bryter: '.uno:SpellOnline', beskjed: ['Stavekontrollen er på.', 'Stavekontrollen er av.'] },
      ...ekstra,
    ],
  ];
}

function eksportMeny(slag: Slag): Meny {
  return [EKSPORT[slag].map((e) => ({ id: `eksport-${e.format}`, tittel: e.tittel, ikon: 'eksport' as IkonId, handling: bro('last-ned', { type: 'export', format: e.format }), krever: 'bro' as const }))];
}

function settInnMeny(slag: Slag): Meny {
  const felles: Valg[] = [
    { id: 'diagram', tittel: 'Diagram', ikon: 'diagram', handling: uno('.uno:InsertObjectChart') },
  ];
  const egne: Record<Slag, Meny> = {
    dokument: [
      [
        { id: 'tabell', tittel: 'Tabell', ikon: 'tabell', handling: uno('.uno:InsertTable?Columns=2&Rows=3') },
        ...felles,
        { id: 'lenke', tittel: 'Lenke', ikon: 'lenke', handling: uno('.uno:HyperlinkDialog') },
      ],
      [
        { id: 'sideskift', tittel: 'Sideskift', ikon: 'sideskift', handling: uno('.uno:InsertPagebreak') },
        { id: 'sidetall', tittel: 'Sidetall', ikon: 'side', handling: uno('.uno:InsertPageNumberField') },
        { id: 'dato', tittel: 'Dato', ikon: 'egenskaper', handling: uno('.uno:InsertDateField') },
        { id: 'fotnote', tittel: 'Fotnote', ikon: 'notater', handling: uno('.uno:InsertFootnote') },
      ],
    ],
    regneark: [
      [
        { id: 'rad-over', tittel: 'Rad over', ikon: 'rad', handling: uno('.uno:InsertRowsBefore') },
        { id: 'kolonne-venstre', tittel: 'Kolonne til venstre', ikon: 'kolonne', handling: uno('.uno:InsertColumnsBefore') },
      ],
      [
        { id: 'funksjon', tittel: 'Funksjon', ikon: 'funksjon', handling: uno('.uno:FunctionDialog') },
        { id: 'sum', tittel: 'Autosum', ikon: 'sum', handling: uno('.uno:AutoSum') },
        ...felles,
        { id: 'lenke', tittel: 'Lenke', ikon: 'lenke', handling: uno('.uno:HyperlinkDialog') },
      ],
    ],
    presentasjon: [
      [
        { id: 'nytt-lysbilde', tittel: 'Nytt lysbilde', ikon: 'lysbilde', handling: uno('.uno:InsertPage') },
        { id: 'dupliser', tittel: 'Dupliser lysbildet', ikon: 'kopi', handling: uno('.uno:DuplicatePage') },
      ],
      [
        { id: 'tekstboks', tittel: 'Tekstboks', ikon: 'tekst', handling: uno('.uno:Text') },
        { id: 'tabell', tittel: 'Tabell', ikon: 'tabell', handling: uno('.uno:InsertTable?Columns=2&Rows=3') },
        { id: 'figur', tittel: 'Figur', ikon: 'figur', handling: uno('.uno:BasicShapes.round-rectangle') },
        ...felles,
      ],
    ],
  };
  // Bilder fra enheten og resten av «Sett inn» ligger i motorens eget panel (trykket der åpner filvelgeren).
  return [...egne[slag], [{ id: 'sett-inn-mer', tittel: 'Bilde og mer …', ikon: 'bilde', handling: bro('sett-inn'), krever: 'mobil' }]];
}

function kommentarMeny(slag: Slag): Meny {
  // Kommentarene vises i motorens egen liste (bro); uten broen slår vi visningen av og på i dokumentet.
  const vis: Valg = slag === 'regneark'
    ? { id: 'vis-kommentarer', tittel: 'Vis alle kommentarer', ikon: 'kommentarer', handling: uno('.uno:ShowAllNotes') }
    : { id: 'vis-kommentarer', tittel: 'Vis kommentarer', ikon: 'kommentarer', handling: uno('.uno:ShowAnnotations'), bryter: '.uno:ShowAnnotations' };
  return [
    [
      { id: 'ny-kommentar', tittel: 'Ny kommentar', ikon: 'kommentar', handling: uno('.uno:InsertAnnotation') },
      { id: 'alle-kommentarer', tittel: 'Alle kommentarer', ikon: 'kommentarer', handling: bro('kommentarer'), krever: 'bro' },
      vis,
    ],
  ];
}

/** Avsnittsstilene (¶) i dokumenter: LibreOffices egne navn på stilene, så de finnes i alle dokumenter. */
export const AVSNITTSSTILER: { stil: string; tittel: string }[] = [
  { stil: 'Title', tittel: 'Tittel' },
  { stil: 'Subtitle', tittel: 'Undertittel' },
  { stil: 'Heading 1', tittel: 'Overskrift 1' },
  { stil: 'Heading 2', tittel: 'Overskrift 2' },
  { stil: 'Heading 3', tittel: 'Overskrift 3' },
  { stil: 'Text body', tittel: 'Brødtekst' },
  { stil: 'Quotations', tittel: 'Sitat' },
  { stil: 'Preformatted Text', tittel: 'Kode' },
];

export const stilKommando = (stil: string) => `.uno:StyleApply?Style:string=${stil}&FamilyName:string=ParagraphStyles`;

function stilMeny(): Meny {
  return [AVSNITTSSTILER.map((s) => ({ id: `stil-${s.stil}`, tittel: s.tittel, ikon: 'avsnitt' as IkonId, handling: uno(stilKommando(s.stil)) }))];
}

function tallMeny(): Meny {
  const t = (id: string, tittel: string, kommando: string): Valg => ({ id, tittel, ikon: 'tall', handling: uno(kommando), bryter: kommando });
  return [[
    t('standard', 'Automatisk', '.uno:NumberFormatStandard'),
    t('tall', 'Tall', '.uno:NumberFormatDecimal'),
    t('valuta', 'Valuta', '.uno:NumberFormatCurrency'),
    t('prosent', 'Prosent', '.uno:NumberFormatPercent'),
    t('dato', 'Dato', '.uno:NumberFormatDate'),
    t('klokkeslett', 'Klokkeslett', '.uno:NumberFormatTime'),
  ]];
}

/** Fyllfargene i regnearket: lyse, rolige farger som tåler svart tekst (egne valg, ikke en kopi av noen palett). */
export const FYLL: { id: string; tittel: string; farge: string | null }[] = [
  { id: 'gull', tittel: 'Gull', farge: '#F8E7BF' },
  { id: 'gronn', tittel: 'Grønn', farge: '#D9EFE4' },
  { id: 'bla', tittel: 'Blå', farge: '#DCE4FA' },
  { id: 'rosa', tittel: 'Rosa', farge: '#F7DDD8' },
  { id: 'gra', tittel: 'Grå', farge: '#E8E7E3' },
  { id: 'ingen', tittel: 'Ingen fyll', farge: null },
];

/** Fyllfargen som UNO-argument (motorens fargevelger sender det samme): heltall, eller -1 for gjennomsiktig. */
export const fyllArgs = (farge: string | null): UnoArgs => ({
  'BackgroundColor.Color': { type: 'long', value: farge ? parseInt(farge.slice(1), 16) : -1 },
});

function fyllMeny(): Meny {
  return [FYLL.map((f) => ({ id: `fyll-${f.id}`, tittel: f.tittel, ikon: 'fyll' as IkonId, handling: uno('.uno:BackgroundColor', fyllArgs(f.farge)), ...(f.farge ? { farge: f.farge } : {}) }))];
}

function radMeny(): Meny {
  return [
    [
      { id: 'rad-over', tittel: 'Rad over', ikon: 'rad', handling: uno('.uno:InsertRowsBefore') },
      { id: 'rad-under', tittel: 'Rad under', ikon: 'rad', handling: uno('.uno:InsertRowsAfter') },
      { id: 'kolonne-venstre', tittel: 'Kolonne til venstre', ikon: 'kolonne', handling: uno('.uno:InsertColumnsBefore') },
      { id: 'kolonne-hoyre', tittel: 'Kolonne til høyre', ikon: 'kolonne', handling: uno('.uno:InsertColumnsAfter') },
    ],
    [
      { id: 'slett-rad', tittel: 'Slett raden', ikon: 'slett', handling: uno('.uno:DeleteRows') },
      { id: 'slett-kolonne', tittel: 'Slett kolonnen', ikon: 'slett', handling: uno('.uno:DeleteColumns') },
    ],
  ];
}

/** «Sett inn» i formatlinja til dokumenter: skift og tabell der markøren står. */
function tekstInnMeny(): Meny {
  return [[
    { id: 'linjeskift', tittel: 'Linjeskift', ikon: 'linjeskift', handling: uno('.uno:InsertLinebreak') },
    { id: 'sideskift', tittel: 'Sideskift', ikon: 'sideskift', handling: uno('.uno:InsertPagebreak') },
    { id: 'kolonneskift', tittel: 'Kolonneskift', ikon: 'kolonne', handling: uno('.uno:InsertColumnBreak') },
    { id: 'tabell', tittel: 'Tabell', ikon: 'tabell', handling: uno('.uno:InsertTable?Columns=2&Rows=3') },
  ]];
}

/** Alle menyene, per program. */
export function menyFor(id: MenyId, slag: Slag): Meny {
  switch (id) {
    case 'mer': return merMeny(slag);
    case 'dokumentvalg': return dokumentvalg(slag);
    case 'eksport': return eksportMeny(slag);
    case 'sett-inn': return settInnMeny(slag);
    case 'kommentarer': return kommentarMeny(slag);
    case 'stil': return stilMeny();
    case 'tall': return tallMeny();
    case 'fyll': return fyllMeny();
    case 'rad': return radMeny();
    case 'tekst-inn': return tekstInnMeny();
  }
}

/** Tittelen på en undermeny (tilbakeraden). */
export function menyTittel(id: MenyId, slag: Slag): string {
  const t: Record<MenyId, string> = {
    mer: 'Mer', dokumentvalg: ORD[slag].valg, eksport: 'Eksporter', 'sett-inn': 'Sett inn', kommentarer: 'Kommentarer',
    stil: 'Avsnittsstil', tall: 'Tallformat', fyll: 'Fyll', rad: 'Rader og kolonner', 'tekst-inn': 'Sett inn',
  };
  return t[id];
}

/** Ta bort valg motoren ikke kan gjøre (uten Skjold-broen eller mobilpanelene), og tomme grupper. */
export function synligeValg(m: Meny, evne: { bro: boolean; mobil: boolean }): Meny {
  const kan = (v: Valg) => !v.krever || (v.krever === 'bro' ? evne.bro : evne.bro && evne.mobil);
  return m.map((g) => g.filter(kan)).filter((g) => g.length > 0);
}

// ---------- formatlinja ----------

const JUSTERING_TEKST: Syklus = {
  steg: [
    { kommando: '.uno:LeftPara', ikon: 'venstre', etikett: 'Venstrejuster' },
    { kommando: '.uno:CenterPara', ikon: 'midt', etikett: 'Midtstill' },
    { kommando: '.uno:RightPara', ikon: 'hoyre', etikett: 'Høyrejuster' },
    { kommando: '.uno:JustifyPara', ikon: 'blokk', etikett: 'Blokkjuster' },
  ],
};

const JUSTERING_CELLE: Syklus = {
  steg: [
    { kommando: '.uno:AlignLeft', ikon: 'venstre', etikett: 'Venstrejuster' },
    { kommando: '.uno:AlignHorizontalCenter', ikon: 'midt', etikett: 'Midtstill' },
    { kommando: '.uno:AlignRight', ikon: 'hoyre', etikett: 'Høyrejuster' },
  ],
};

/** Liste: av → punktliste → nummerert → av. «Av» sender den aktive kommandoen en gang til (den slår seg av). */
const LISTE: Syklus = {
  steg: [
    { kommando: '', ikon: 'liste', etikett: 'Ingen liste' },
    { kommando: '.uno:DefaultBullet', ikon: 'punkt', etikett: 'Punktliste' },
    { kommando: '.uno:DefaultNumbering', ikon: 'nummer', etikett: 'Nummerert liste' },
  ],
};

const FET: FormatKnapp = { id: 'fet', etikett: 'Fet', ikon: 'fet', handling: uno('.uno:Bold'), aktiv: '.uno:Bold' };
const KURSIV: FormatKnapp = { id: 'kursiv', etikett: 'Kursiv', ikon: 'kursiv', handling: uno('.uno:Italic'), aktiv: '.uno:Italic' };
const UNDERSTREK: FormatKnapp = { id: 'understrek', etikett: 'Understreket', ikon: 'understrek', handling: uno('.uno:Underline'), aktiv: '.uno:Underline' };

/** Formatlinja over tastaturet. */
export function formatKnapper(slag: Slag): FormatKnapp[] {
  switch (slag) {
    case 'dokument':
      return [
        { id: 'stil', etikett: 'Avsnittsstil', ikon: 'avsnitt', handling: meny('stil') },
        FET, KURSIV, UNDERSTREK,
        { id: 'justering', etikett: 'Justering', ikon: 'venstre', syklus: JUSTERING_TEKST },
        { id: 'liste', etikett: 'Liste', ikon: 'liste', syklus: LISTE },
        { id: 'sett-inn', etikett: 'Sett inn', ikon: 'sett-inn', handling: meny('tekst-inn') },
      ];
    case 'regneark':
      return [
        { id: 'tall', etikett: 'Tallformat', ikon: 'tall', handling: meny('tall') },
        FET,
        { id: 'justering', etikett: 'Justering', ikon: 'venstre', syklus: JUSTERING_CELLE },
        { id: 'fyll', etikett: 'Fyll', ikon: 'fyll', handling: meny('fyll') },
        { id: 'sum', etikett: 'Autosum', ikon: 'sum', handling: uno('.uno:AutoSum') },
        { id: 'rad', etikett: 'Sett inn rad eller kolonne', ikon: 'rad', handling: meny('rad') },
      ];
    case 'presentasjon':
      return [
        { id: 'mindre', etikett: 'Mindre tekst', ikon: 'mindre', handling: uno('.uno:Shrink') },
        { id: 'storre', etikett: 'Større tekst', ikon: 'storre', handling: uno('.uno:Grow') },
        FET, KURSIV,
        { id: 'justering', etikett: 'Justering', ikon: 'venstre', syklus: JUSTERING_TEKST },
        { id: 'liste', etikett: 'Liste', ikon: 'liste', syklus: LISTE },
        { id: 'nytt-lysbilde', etikett: 'Nytt lysbilde', ikon: 'lysbilde', handling: uno('.uno:InsertPage') },
      ];
  }
}

// ---------- tilstanden fra motoren ----------

/** Siste tilstand motoren har meldt for hver UNO-kommando ('true', 'false', 'enabled', 'disabled' …). */
export type Tilstander = Record<string, string>;

export const erPå = (t: Tilstander, kommando: string) => t[kommando] === 'true';
export const erAv = (t: Tilstander, kommando: string) => t[kommando] === 'disabled';

/** Hvilket steg i syklusen som gjelder nå: det motoren melder som aktivt, ellers det appen sist valgte. */
export function gjeldendeSteg(s: Syklus, t: Tilstander, sist: number): number {
  const i = s.steg.findIndex((st) => st.kommando && erPå(t, st.kommando));
  if (i >= 0) return i;
  // Motoren melder alle som «false»: ingen liste (første steg, hvis det er «av»).
  const kjent = s.steg.some((st) => st.kommando && t[st.kommando] !== undefined);
  if (kjent && s.steg[0]!.kommando === '') return 0;
  return sist;
}

/** Neste trykk på en syklusknapp: hvilket steg den går til, og kommandoen som sendes. */
export function nesteSteg(s: Syklus, t: Tilstander, sist: number): { indeks: number; kommando: string } {
  const nå = gjeldendeSteg(s, t, sist);
  const indeks = (nå + 1) % s.steg.length;
  const kommando = s.steg[indeks]!.kommando || s.steg[nå]!.kommando;
  return { indeks, kommando };
}

/** Er valget slått på? Motorens tilstand først, ellers det appen husker. */
export function bryterPå(v: Valg, t: Tilstander, lokalt: Record<string, boolean>): boolean {
  if (!v.bryter) return false;
  if (t[v.bryter] === 'true' || t[v.bryter] === 'false') return t[v.bryter] === 'true';
  return Boolean(lokalt[v.bryter]);
}

/** UNO-kommandoene appen vil vite tilstanden til (sendes til broen med «folg»). */
export function fulgteKommandoer(slag: Slag): string[] {
  const ut = new Set<string>(['.uno:Undo', '.uno:Redo', '.uno:ModifiedStatus']);
  for (const k of formatKnapper(slag)) {
    if (k.aktiv) ut.add(k.aktiv);
    for (const st of k.syklus?.steg ?? []) if (st.kommando) ut.add(st.kommando);
  }
  const alle: MenyId[] = ['mer', 'dokumentvalg', 'kommentarer', 'tall'];
  for (const m of alle) for (const g of menyFor(m, slag)) for (const v of g) if (v.bryter) ut.add(v.bryter.split('?')[0]!);
  return [...ut];
}

/** Grunnkommandoen uten argumenter («.uno:StyleApply?Style…» → «.uno:StyleApply»). */
export const grunnKommando = (k: string) => k.split('?')[0]!;

/** Alle UNO-kommandoene et program kan sende fra appen (for testene og feilsøking). */
export function alleKommandoer(slag: Slag): string[] {
  const ut = new Set<string>();
  const legg = (h?: Handling) => { if (h?.type === 'uno') ut.add(grunnKommando(h.kommando)); };
  for (const k of toppKnapper(slag)) { legg(k.handling); legg(k.reserve); }
  for (const k of formatKnapper(slag)) { legg(k.handling); for (const st of k.syklus?.steg ?? []) if (st.kommando) ut.add(st.kommando); }
  const menyer: MenyId[] = ['mer', 'dokumentvalg', 'eksport', 'sett-inn', 'kommentarer', 'stil', 'tall', 'fyll', 'rad', 'tekst-inn'];
  for (const m of menyer) for (const g of menyFor(m, slag)) for (const v of g) legg(v.handling);
  return [...ut].sort();
}
