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
  | 'avsnitt' | 'skrift' | 'fet' | 'kursiv' | 'understrek' | 'venstre' | 'midt' | 'hoyre' | 'blokk' | 'liste' | 'punkt' | 'nummer'
  | 'tall' | 'fyll' | 'rad' | 'lysbilde' | 'storre' | 'mindre' | 'tekst' | 'eksport' | 'skriv-ut' | 'skjerm'
  | 'valg' | 'finn' | 'ordtelling' | 'spill' | 'frys' | 'rutenett' | 'notater' | 'tabell' | 'bilde' | 'diagram'
  | 'lenke' | 'sideskift' | 'linjeskift' | 'spor' | 'stavekontroll' | 'side' | 'egenskaper' | 'sorter' | 'filter'
  | 'sum' | 'funksjon' | 'kolonne' | 'slett' | 'kopi' | 'figur' | 'regn'
  | 'gjennomstrek' | 'tekstfarge' | 'tastatur' | 'tekst-format' | 'tab' | 'dato' | 'klokke' | 'bokmerke' | 'seksjon'
  | 'innrykk-inn' | 'innrykk-ut' | 'lukk' | 'forrige' | 'neste'
  | 'bryt' | 'slaa-sammen' | 'kant-ingen' | 'kant-rundt' | 'kant-alle' | 'kant-bunn' | 'topp' | 'vmidt' | 'bunn'
  | 'faner' | 'ark' | 'opp' | 'ned' | 'linjefarge' | 'fremst' | 'bakerst' | 'overgang' | 'animasjon' | 'ellipse' | 'pil-form' | 'strek'
  | 'stigende' | 'synkende' | 'desimal-flere' | 'desimal-faerre' | 'tusen' | 'formel'
  | 'sky' | 'lagre' | 'enhet'
  // Oppsettet på iPhone (toppfeltet, kapselen nederst og Fil-arket).
  | 'tegn' | 'kamera' | 'mappe' | 'blyant' | 'versjoner' | 'frakoblet' | 'send' | 'oppsett' | 'tekstboks';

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
  | 'tast' // en tast motoren ikke har en kommando for (tab)
  | 'last-ned' // eksport og utskrift som fil til appen (Download_As)
  | 'side' // arkene i regnearket og lysbildene: nytt, dupliser, gå til (motorens eget API for deler)
  | 'stripe' // appen viser lysbildestripa selv: send delene og miniatyrene, og skjul motorens liste
  | 'linjer'; // Regneark på iPhone: appen viser formellinja og arkfanene selv, så motoren skjuler sine (versjon 3)

/**
 * Arkene nederst (glass, tittel i midten og X til høyre). Dokument: Tekst og Sett inn. Regneark: Format (celle,
 * tekst og tall), Sett inn og Ark (fanene). Presentasjon: Format (tekst og form), Sett inn og Lysbilde.
 */
export type ArkId = 'tekst' | 'sett-inn' | 'format' | 'arkfaner' | 'lysbilde';

export type Handling =
  | { type: 'uno'; kommando: string; args?: UnoArgs }
  | { type: 'vert'; id: 'Action_Save' | 'Action_FullscreenPresentation'; verdier?: Record<string, unknown> }
  | { type: 'bro'; handling: BroHandling; verdier?: Record<string, unknown> }
  | { type: 'meny'; meny: MenyId }
  | { type: 'ark'; ark: ArkId }
  /**
   * I appen selv: del, søkefeltet øverst, skjul tastaturet, «Lagre i Skjold Drive» av/på, «Lagre» og «Lagre en kopi på
   * enheten» (se lagring.ts).
   */
  | { type: 'app'; handling: 'del' | 'sok' | 'tastatur' | 'autolagre' | 'lagre' | 'lokal' | 'fil' | 'faner' }
  /** Flere kommandoer etter hverandre (nytt lysbilde med et bestemt oppsett). */
  | { type: 'flere'; handlinger: Handling[] };

export type MenyId = 'mer' | 'sett-inn' | 'kommentarer' | 'stil' | 'tall' | 'fyll' | 'rad' | 'tekst-inn' | 'dokumentvalg' | 'eksport' | 'innsett' | 'farge'
  | 'funksjoner' | 'oppsett' | 'nytt-oppsett' | 'lysbilde-valg' | 'arkfaner' | 'figurer' | 'verktoy';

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
  /**
   * Trenger Skjold-broen i motoren (kontor/tema/branding.js), telefonvisningen i motoren (mobilpanelene), eller en Drive
   * med «Lagre i Skjold Drive» av/på (lagring).
   */
  krever?: 'bro' | 'mobil' | 'lagring';
  /** Raden med − og + (tekststørrelse). */
  zoom?: true;
  /** Fargeprøve foran tittelen (fyllfarger). */
  farge?: string;
  /** Kort forklaring under tittelen (funksjonene i regnearket). */
  undertekst?: string;
  /** Oppsettet til et lysbilde (tegnes som en liten skisse i arket). */
  oppsett?: number;
  /** Vis bryteren som en av/på-bryter (som AutoSave i Word) i stedet for en hake. */
  somBryter?: true;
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
  id: 'angre' | 'tekst' | 'sett-inn' | 'finn' | 'del' | 'kommentarer' | 'format' | 'spill' | 'mer';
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
const ark = (a: ArkId): Handling => ({ type: 'ark', ark: a });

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

/** «Søk i dokumentet», «Søk i regnearket», «Søk i presentasjonen» (knappen og søkefeltet). */
export const søkEtikett = (slag: Slag) => ({ dokument: 'Søk i dokumentet', regneark: 'Søk i regnearket', presentasjon: 'Søk i presentasjonen' })[slag];

/**
 * Kapselen øverst til høyre (samme oppsett i alle tre, tilpasset programmet). Kommentarene ligger i «…».
 *  - Dokument: Angre, Tekst (arket med stil, skrift og størrelse), Sett inn (arket), Søk, Del og «…».
 *  - Regneark: Angre, Celle og format (arket), Sett inn (arket), Søk, Del og «…».
 *  - Presentasjon: Angre, Format (arket), Sett inn (arket), Spill av, Del og «…».
 */
export function toppKnapper(slag: Slag): ToppKnapp[] {
  const angre: ToppKnapp = { id: 'angre', etikett: 'Angre', ikon: 'angre', handling: uno('.uno:Undo'), avNår: '.uno:Undo' };
  const settInn: ToppKnapp = { id: 'sett-inn', etikett: 'Sett inn', ikon: 'sett-inn', handling: ark('sett-inn') };
  const finn: ToppKnapp = { id: 'finn', etikett: søkEtikett(slag), ikon: 'finn', handling: { type: 'app', handling: 'sok' } };
  const del: ToppKnapp = { id: 'del', etikett: 'Del', ikon: 'del', handling: { type: 'app', handling: 'del' } };
  const mer: ToppKnapp = { id: 'mer', etikett: 'Mer', ikon: 'mer', handling: meny('mer') };
  if (slag === 'regneark') {
    return [angre, { id: 'format', etikett: 'Celle og format', ikon: 'format', handling: ark('format') }, settInn, finn, del, mer];
  }
  if (slag === 'presentasjon') {
    return [
      angre,
      { id: 'format', etikett: 'Format', ikon: 'skrift', handling: ark('format') },
      settInn,
      // Spill av i appens vindu (broen). Uten broen: motorens fullskjerm.
      { id: 'spill', etikett: 'Spill av', ikon: 'spill', handling: bro('spill-av'), reserve: { type: 'vert', id: 'Action_FullscreenPresentation' } },
      del,
      mer,
    ];
  }
  return [angre, { id: 'tekst', etikett: 'Tekst og avsnitt', ikon: 'tekst-format', handling: ark('tekst') }, settInn, finn, del, mer];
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

/** Bryteren «Lagre i Skjold Drive». Tilstanden har appen selv (fra Drive), ikke motoren. */
export const BRYTER_AUTOLAGRE = 'app:autolagre';

/** «…»-menyen: lagringen, valg for dokumentet, eksport og utskrift, visning, og det som hører til hvert program. */
function merMeny(slag: Slag): Meny {
  const visning: Valg[] = [];
  // Skjermvisning: LibreOffices nettvisning, der teksten brytes etter skjermen i stedet for etter arket.
  if (slag === 'dokument') {
    visning.push({ id: 'skjermvisning', tittel: 'Skjermvisning', ikon: 'skjerm', handling: uno('.uno:BrowseView'), bryter: '.uno:BrowseView', beskjed: ['Skjermvisning er på.', 'Skjermvisning er av.'] });
  }
  visning.push({ id: 'tekststorrelse', tittel: 'Tekststørrelse', ikon: 'tekst', zoom: true, krever: 'bro' });

  const egne: Record<Slag, Valg[]> = {
    dokument: [
      // Kommentarene har ikke egen knapp øverst i Dokument (der står Tekst, Sett inn, Søk og Del).
      { id: 'kommentarer', tittel: 'Kommentarer', ikon: 'kommentarer', undermeny: 'kommentarer' },
      { id: 'finn', tittel: ORD.dokument.finn, ikon: 'finn', handling: uno('.uno:SearchDialog') },
      { id: 'ordtelling', tittel: 'Ordtelling', ikon: 'ordtelling', handling: uno('.uno:WordCountDialog') },
      { id: 'spor', tittel: 'Spor endringer', ikon: 'spor', handling: uno('.uno:TrackChanges'), bryter: '.uno:TrackChanges', beskjed: ['Endringene spores.', 'Sporing av endringer er av.'] },
    ],
    regneark: [
      // Arkene (fanene nederst): nytt, gi nytt navn, dupliser og slett.
      { id: 'ark', tittel: 'Ark', ikon: 'faner', handling: ark('arkfaner') },
      { id: 'kommentarer', tittel: 'Kommentarer', ikon: 'kommentarer', undermeny: 'kommentarer' },
      { id: 'finn', tittel: ORD.regneark.finn, ikon: 'finn', handling: uno('.uno:SearchDialog') },
      { id: 'frys', tittel: 'Frys rader og kolonner', ikon: 'frys', handling: uno('.uno:FreezePanes'), bryter: '.uno:FreezePanes', beskjed: ['Rader og kolonner er frosset.', 'Frysingen er tatt bort.'] },
      { id: 'rutenett', tittel: 'Rutenett', ikon: 'rutenett', handling: uno('.uno:ToggleSheetGrid'), bryter: '.uno:ToggleSheetGrid', beskjed: ['Rutenettet vises.', 'Rutenettet er skjult.'] },
      { id: 'filter', tittel: 'Autofilter', ikon: 'filter', handling: uno('.uno:DataFilterAutoFilter'), bryter: '.uno:DataFilterAutoFilter' },
    ],
    presentasjon: [
      // «Spill av» står i kapselen. Oppsett, bakgrunn og overgang ligger i Lysbilde-arket.
      { id: 'lysbilde', tittel: 'Lysbilde', ikon: 'lysbilde', handling: ark('lysbilde') },
      { id: 'kommentarer', tittel: 'Kommentarer', ikon: 'kommentarer', undermeny: 'kommentarer' },
      { id: 'spill-av-her', tittel: 'Spill av fra dette lysbildet', ikon: 'spill', handling: bro('spill-av', { fraDette: true }), krever: 'bro' },
      { id: 'notater', tittel: 'Presentasjonsnotater', ikon: 'notater', handling: uno('.uno:NotesMode'), bryter: '.uno:NotesMode' },
      { id: 'finn', tittel: ORD.presentasjon.finn, ikon: 'finn', handling: uno('.uno:SearchDialog') },
    ],
  };

  return [
    // Lagringen øverst, som AutoSave i Word: bryteren, Lagre og en kopi på enheten (se lagring.ts).
    [
      { id: 'autolagre', tittel: 'Lagre i Skjold Drive', ikon: 'sky', handling: { type: 'app', handling: 'autolagre' }, bryter: BRYTER_AUTOLAGRE, somBryter: true, krever: 'lagring' },
      { id: 'lagre', tittel: 'Lagre', ikon: 'lagre', handling: { type: 'app', handling: 'lagre' }, krever: 'lagring' },
      { id: 'lagre-kopi', tittel: 'Lagre en kopi på enheten', ikon: 'enhet', handling: { type: 'app', handling: 'lokal' }, krever: 'bro' },
    ],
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

/** «Sett inn»-arket: hvert program har sitt (Dokument: skift og felt; Regneark: rader, kolonner og funksjoner;
 *  Presentasjon: lysbilder, tekstboks, bilde og former). */
function innsettMeny(slag: Slag): Meny {
  if (slag === 'regneark') return innsettRegneark();
  if (slag === 'presentasjon') return innsettPresentasjon();
  return [
    [
      // Tab har ingen egen kommando i motoren: broen trykker tasten for deg.
      { id: 'tab', tittel: 'Tab', ikon: 'tab', handling: bro('tast', { tast: 'tab' }), krever: 'bro' },
      { id: 'linjeskift', tittel: 'Linjeskift', ikon: 'linjeskift', handling: uno('.uno:InsertLinebreak') },
      { id: 'sideskift', tittel: 'Sideskift', ikon: 'sideskift', handling: uno('.uno:InsertPagebreak') },
      { id: 'seksjon', tittel: 'Seksjon', ikon: 'seksjon', handling: uno('.uno:InsertSection') },
    ],
    [
      { id: 'dato', tittel: 'Dato', ikon: 'dato', handling: uno('.uno:InsertDateField') },
      { id: 'klokke', tittel: 'Klokkeslett', ikon: 'klokke', handling: uno('.uno:InsertTimeField') },
      { id: 'sidetall', tittel: 'Sidetall', ikon: 'side', handling: uno('.uno:InsertPageNumberField') },
      { id: 'bokmerke', tittel: 'Bokmerke', ikon: 'bokmerke', handling: uno('.uno:InsertBookmark') },
    ],
    [
      // Bilder fra enheten går gjennom motorens eget panel (trykket der åpner filvelgeren).
      { id: 'bilde', tittel: 'Bilde', ikon: 'bilde', handling: bro('sett-inn'), krever: 'mobil' },
      { id: 'tabell', tittel: 'Tabell', ikon: 'tabell', handling: uno('.uno:InsertTable?Columns=2&Rows=3') },
      { id: 'lenke', tittel: 'Lenke', ikon: 'lenke', handling: uno('.uno:HyperlinkDialog') },
      { id: 'fotnote', tittel: 'Fotnote', ikon: 'notater', handling: uno('.uno:InsertFootnote') },
      { id: 'kommentar', tittel: 'Kommentar', ikon: 'kommentar', handling: uno('.uno:InsertAnnotation') },
    ],
  ];
}

// Bilder fra enheten går gjennom motorens eget panel (trykket der åpner filvelgeren).
const BILDE: Valg = { id: 'bilde', tittel: 'Bilde', ikon: 'bilde', handling: bro('sett-inn'), krever: 'mobil' };

function innsettRegneark(): Meny {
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
    [{ id: 'funksjon', tittel: 'Funksjon', ikon: 'funksjon', undermeny: 'funksjoner' }],
    [
      { id: 'diagram', tittel: 'Diagram', ikon: 'diagram', handling: uno('.uno:InsertObjectChart') },
      BILDE,
      { id: 'kommentar', tittel: 'Kommentar', ikon: 'kommentar', handling: uno('.uno:InsertAnnotation') },
      { id: 'lenke', tittel: 'Lenke', ikon: 'lenke', handling: uno('.uno:HyperlinkDialog') },
      { id: 'dato', tittel: 'Dagens dato', ikon: 'dato', handling: uno('.uno:InsertCurrentDate') },
      { id: 'klokke', tittel: 'Klokkeslett nå', ikon: 'klokke', handling: uno('.uno:InsertCurrentTime') },
    ],
  ];
}

/**
 * Funksjonene i «Sett inn» i Regneark. SUM, GJENNOMSNITT, ANTALL, MIN og MAKS bruker motorens autosum (den finner
 * området over eller til venstre selv, og skriver funksjonen med navnet motoren bruker). HVIS trenger flere
 * argumenter, så den åpner funksjonsveiviseren.
 */
export const FUNKSJONER: { id: string; navn: string; forklaring: string; autosum?: string }[] = [
  { id: 'sum', navn: 'SUM', forklaring: 'Legger sammen tallene', autosum: '' },
  { id: 'gjennomsnitt', navn: 'GJENNOMSNITT', forklaring: 'Snittet av tallene', autosum: 'average' },
  { id: 'antall', navn: 'ANTALL', forklaring: 'Hvor mange celler som har tall', autosum: 'count' },
  { id: 'min', navn: 'MIN', forklaring: 'Det minste tallet', autosum: 'min' },
  { id: 'maks', navn: 'MAKS', forklaring: 'Det største tallet', autosum: 'max' },
  { id: 'hvis', navn: 'HVIS', forklaring: 'Ett svar hvis noe er sant, ellers et annet' },
];

export function funksjonHandling(f: (typeof FUNKSJONER)[number]): Handling {
  if (f.autosum === undefined) return uno('.uno:FunctionDialog');
  return f.autosum ? uno('.uno:AutoSum', { Function: { type: 'string', value: f.autosum } }) : uno('.uno:AutoSum');
}

function funksjonMeny(): Meny {
  return [
    FUNKSJONER.map((f) => ({ id: `fn-${f.id}`, tittel: f.navn, undertekst: f.forklaring, ikon: (f.id === 'sum' ? 'sum' : 'funksjon') as IkonId, handling: funksjonHandling(f) })),
    [{ id: 'fn-alle', tittel: 'Alle funksjoner …', ikon: 'formel', handling: uno('.uno:FunctionDialog') }],
  ];
}

/** Oppsettene for et lysbilde (LibreOffices egne numre for oppsett, AutoLayout). */
export const OPPSETT: { nr: number; tittel: string }[] = [
  { nr: 0, tittel: 'Tittellysbilde' },
  { nr: 1, tittel: 'Tittel og innhold' },
  { nr: 3, tittel: 'To kolonner' },
  { nr: 19, tittel: 'Bare tittel' },
  { nr: 32, tittel: 'Sentrert tekst' },
  { nr: 20, tittel: 'Tomt' },
];

export const oppsettHandling = (nr: number): Handling => uno('.uno:AssignLayout', { WhatLayout: { type: 'long', value: nr } });
/** Nytt lysbilde etter dette, med oppsettet du valgte. */
export const nyttLysbildeHandling = (nr: number): Handling => ({ type: 'flere', handlinger: [uno('.uno:InsertPage'), oppsettHandling(nr)] });

function oppsettMeny(ny: boolean): Meny {
  return [OPPSETT.map((o) => ({ id: `oppsett-${o.nr}`, tittel: o.tittel, ikon: 'lysbilde' as IkonId, oppsett: o.nr, handling: ny ? nyttLysbildeHandling(o.nr) : oppsettHandling(o.nr) }))];
}

function innsettPresentasjon(): Meny {
  return [
    [
      { id: 'nytt-lysbilde', tittel: 'Nytt lysbilde', ikon: 'lysbilde', undermeny: 'nytt-oppsett' },
      { id: 'dupliser', tittel: 'Dupliser lysbildet', ikon: 'kopi', handling: uno('.uno:DuplicatePage') },
    ],
    [
      { id: 'tekstboks', tittel: 'Tekstboks', ikon: 'tekst', handling: uno('.uno:Text') },
      BILDE,
      { id: 'rektangel', tittel: 'Rektangel', ikon: 'figur', handling: uno('.uno:BasicShapes.round-rectangle') },
      { id: 'sirkel', tittel: 'Sirkel', ikon: 'ellipse', handling: uno('.uno:BasicShapes.ellipse') },
      { id: 'pil', tittel: 'Pil', ikon: 'pil-form', handling: uno('.uno:BlockArrowShapes.right-arrow') },
      { id: 'linje', tittel: 'Linje', ikon: 'strek', handling: uno('.uno:Line') },
    ],
    [
      { id: 'tabell', tittel: 'Tabell', ikon: 'tabell', handling: uno('.uno:InsertTable?Columns=2&Rows=3') },
      { id: 'diagram', tittel: 'Diagram', ikon: 'diagram', handling: uno('.uno:InsertObjectChart') },
      { id: 'lenke', tittel: 'Lenke', ikon: 'lenke', handling: uno('.uno:HyperlinkDialog') },
      { id: 'kommentar', tittel: 'Kommentar', ikon: 'kommentar', handling: uno('.uno:InsertAnnotation') },
    ],
  ];
}

/** Valgene for lysbildet i stripa (…): nytt, dupliser, slett og flytt. */
function lysbildeValgMeny(): Meny {
  return [
    [
      { id: 'nytt', tittel: 'Nytt lysbilde', ikon: 'sett-inn', handling: uno('.uno:InsertPage') },
      { id: 'dupliser', tittel: 'Dupliser', ikon: 'kopi', handling: uno('.uno:DuplicatePage') },
      { id: 'slett', tittel: 'Slett lysbildet', ikon: 'slett', handling: uno('.uno:DeletePage') },
    ],
    [
      { id: 'fram', tittel: 'Flytt én fram', ikon: 'opp', handling: uno('.uno:MovePageUp') },
      { id: 'bak', tittel: 'Flytt én bak', ikon: 'ned', handling: uno('.uno:MovePageDown') },
    ],
    [{ id: 'lysbilde', tittel: 'Oppsett, bakgrunn og overgang', ikon: 'lysbilde', handling: ark('lysbilde') }],
  ];
}

/**
 * Arkene i regnearket (fanene nederst). Nytt ark og dupliser går gjennom broen (motorens API for deler, som legger
 * arket rett etter og gir det et ledig navn). Gi nytt navn og slett bruker motorens egne vinduer.
 */
function arkfaneMeny(): Meny {
  return [
    [
      { id: 'nytt-ark', tittel: 'Nytt ark', ikon: 'sett-inn', handling: bro('side', { gjør: 'ny' }), krever: 'bro' },
      { id: 'gi-navn', tittel: 'Gi nytt navn', ikon: 'tekst', handling: uno('.uno:RenameTable') },
      { id: 'dupliser-ark', tittel: 'Dupliser', ikon: 'kopi', handling: bro('side', { gjør: 'dupliser' }), krever: 'bro' },
      { id: 'slett-ark', tittel: 'Slett arket', ikon: 'slett', handling: uno('.uno:Remove') },
    ],
  ];
}

/** Gå til et ark eller lysbilde (0 er det første). */
export const gåTilHandling = (nr: number): Handling => bro('side', { gjør: 'gå', nr });

/** Tekstfargene i Dokument: egne, rolige valg som er lette å lese på hvitt papir. */
export const TEKSTFARGER: { id: string; tittel: string; farge: string | null }[] = [
  { id: 'auto', tittel: 'Automatisk', farge: null },
  { id: 'svart', tittel: 'Svart', farge: '#1B1B1A' },
  { id: 'grafitt', tittel: 'Grafitt', farge: '#5F5F5B' },
  { id: 'gull', tittel: 'Gull', farge: '#9A6F1F' },
  { id: 'rod', tittel: 'Rød', farge: '#B8432F' },
  { id: 'bla', tittel: 'Blå', farge: '#3552C8' },
  { id: 'gronn', tittel: 'Grønn', farge: '#2F7D4A' },
];

/** Tekstfargen som UNO-argument (Writer: FontColor; -1 er automatisk). */
export const tekstfargeArgs = (farge: string | null): UnoArgs => ({
  'FontColor.Color': { type: 'long', value: farge ? parseInt(farge.slice(1), 16) : -1 },
});

/** Tekstfargen: Writer bruker FontColor, Calc og Impress bruker Color (som motorens egen fargeknapp). */
export function tekstfargeHandling(slag: Slag, farge: string | null): Handling {
  if (slag === 'dokument') return uno('.uno:FontColor', tekstfargeArgs(farge));
  return uno('.uno:Color', { 'Color.Color': { type: 'long', value: farge ? parseInt(farge.slice(1), 16) : -1 } });
}

/** Markeringsfargene i Dokument og Presentasjon (lyse, så teksten er lett å lese). */
export const MARKERING: { id: string; tittel: string; farge: string | null }[] = [
  { id: 'ingen', tittel: 'Ingen markering', farge: null },
  { id: 'gul', tittel: 'Gul', farge: '#FBEFC9' },
  { id: 'gronn', tittel: 'Grønn', farge: '#D5EFE2' },
  { id: 'bla', tittel: 'Blå', farge: '#DCE4FA' },
  { id: 'rosa', tittel: 'Rosa', farge: '#F9DADA' },
  { id: 'lilla', tittel: 'Lilla', farge: '#E4DCFA' },
  { id: 'gra', tittel: 'Grå', farge: '#E8E7E3' },
];

export const markeringHandling = (farge: string | null): Handling =>
  uno('.uno:CharBackColor', { 'CharBackColor.Color': { type: 'long', value: farge ? parseInt(farge.slice(1), 16) : -1 } });

function fargeMeny(slag: Slag): Meny {
  return [TEKSTFARGER.map((f) => ({ id: `farge-${f.id}`, tittel: f.tittel, ikon: 'tekstfarge' as IkonId, handling: tekstfargeHandling(slag, f.farge), ...(f.farge ? { farge: f.farge } : {}) }))];
}

// ---------- Format-arket i Regneark ----------

const fargeTall = (farge: string) => parseInt(farge.slice(1), 16);

/** Én kantlinje (BorderLine2), samme form som motorens egen kantvelger sender. Bredde 0 er ingen linje. */
const kantlinje = (bredde: number) => ({
  type: 'com.sun.star.table.BorderLine2',
  value: {
    Color: { type: 'com.sun.star.util.Color', value: 0x1b1b1a },
    InnerLineWidth: { type: 'short', value: 0 },
    OuterLineWidth: { type: 'short', value: bredde },
    LineDistance: { type: 'short', value: 0 },
    LineStyle: { type: 'short', value: 0 },
    LineWidth: { type: 'unsigned long', value: 0 },
  },
});

export interface Kanter { venstre: number; høyre: number; bunn: number; topp: number; vannrett: number; loddrett: number }

/** Argumentene til .uno:SetBorderStyle: ytterkantene (venstre, høyre, bunn, topp) og linjene inni utvalget. */
export function kantArgs(k: Kanter): UnoArgs {
  const null4 = Array.from({ length: 4 }, () => ({ type: 'long', value: 0 }));
  return {
    OuterBorder: { type: '[]any', value: [kantlinje(k.venstre), kantlinje(k.høyre), kantlinje(k.bunn), kantlinje(k.topp), ...null4] },
    InnerBorder: { type: '[]any', value: [kantlinje(k.vannrett), kantlinje(k.loddrett), { type: 'short', value: 0 }, { type: 'short', value: 127 }, { type: 'long', value: 0 }] },
  };
}

const TYNN = 1; // tynn linje
/** Kantlinjene i Format-arket: ingen, rundt, alle og bare under. «Flere …» åpner motorens eget vindu. */
export const KANTER: { id: string; tittel: string; ikon: IkonId; kanter: Kanter }[] = [
  { id: 'ingen', tittel: 'Ingen kantlinjer', ikon: 'kant-ingen', kanter: { venstre: 0, høyre: 0, bunn: 0, topp: 0, vannrett: 0, loddrett: 0 } },
  { id: 'rundt', tittel: 'Kantlinje rundt', ikon: 'kant-rundt', kanter: { venstre: TYNN, høyre: TYNN, bunn: TYNN, topp: TYNN, vannrett: 0, loddrett: 0 } },
  { id: 'alle', tittel: 'Alle kantlinjer', ikon: 'kant-alle', kanter: { venstre: TYNN, høyre: TYNN, bunn: TYNN, topp: TYNN, vannrett: TYNN, loddrett: TYNN } },
  { id: 'bunn', tittel: 'Kantlinje under', ikon: 'kant-bunn', kanter: { venstre: 0, høyre: 0, bunn: TYNN * 2, topp: 0, vannrett: 0, loddrett: 0 } },
];
export const kantHandling = (k: Kanter): Handling => uno('.uno:SetBorderStyle', kantArgs(k));

/** Vannrett justering i cellen (alle tre vises i arket; formatlinja går rundt). */
export const CELLE_JUSTERING: { kommando: string; ikon: IkonId; etikett: string }[] = [
  { kommando: '.uno:AlignLeft', ikon: 'venstre', etikett: 'Venstrejuster' },
  { kommando: '.uno:AlignHorizontalCenter', ikon: 'midt', etikett: 'Midtstill' },
  { kommando: '.uno:AlignRight', ikon: 'hoyre', etikett: 'Høyrejuster' },
];
/** Loddrett justering i cellen. */
export const CELLE_LODDRETT: { kommando: string; ikon: IkonId; etikett: string }[] = [
  { kommando: '.uno:AlignTop', ikon: 'topp', etikett: 'Øverst i cellen' },
  { kommando: '.uno:AlignVCenter', ikon: 'vmidt', etikett: 'Midt i cellen' },
  { kommando: '.uno:AlignBottom', ikon: 'bunn', etikett: 'Nederst i cellen' },
];

/** Bryt tekst og slå sammen celler (brytere med hake). */
export const CELLE_VALG: Valg[] = [
  { id: 'bryt', tittel: 'Bryt tekst', ikon: 'bryt', handling: uno('.uno:WrapText'), bryter: '.uno:WrapText' },
  { id: 'sla-sammen', tittel: 'Slå sammen celler', ikon: 'slaa-sammen', handling: uno('.uno:ToggleMergeCells'), bryter: '.uno:ToggleMergeCells' },
];

/** Sorter og filtrer (Format-arket). */
export const SORTERING: Valg[] = [
  { id: 'stigende', tittel: 'Sorter A–Å, 0–9', ikon: 'stigende', handling: uno('.uno:SortAscending') },
  { id: 'synkende', tittel: 'Sorter Å–A, 9–0', ikon: 'synkende', handling: uno('.uno:SortDescending') },
  { id: 'sorter', tittel: 'Sorter …', ikon: 'sorter', handling: uno('.uno:DataSort') },
  { id: 'filter', tittel: 'Autofilter', ikon: 'filter', handling: uno('.uno:DataFilterAutoFilter'), bryter: '.uno:DataFilterAutoFilter' },
];

/** Desimaler og tusenskille under tallformatene. */
export const TALL_EKSTRA: Valg[] = [
  { id: 'flere-desimaler', tittel: 'Flere desimaler', ikon: 'desimal-flere', handling: uno('.uno:NumberFormatIncDecimals') },
  { id: 'faerre-desimaler', tittel: 'Færre desimaler', ikon: 'desimal-faerre', handling: uno('.uno:NumberFormatDecDecimals') },
  { id: 'tusen', tittel: 'Tusenskille', ikon: 'tusen', handling: uno('.uno:NumberFormatThousands'), bryter: '.uno:NumberFormatThousands' },
];

/** Alle cellevalgene i motorens eget vindu (tall, skrift, kanter, beskyttelse). */
export const CELLE_DIALOG: Handling = uno('.uno:FormatCellDialog');

// ---------- Format-arket i Presentasjon ----------

/** Fyll og linje for former og tekstbokser: Skjold-gull, grafitt og noen rolige farger. */
export const FORMFARGER: { id: string; tittel: string; farge: string }[] = [
  { id: 'gull', tittel: 'Gull', farge: '#D9A441' },
  { id: 'lysgull', tittel: 'Lys gull', farge: '#F0C46A' },
  { id: 'grafitt', tittel: 'Grafitt', farge: '#2B2B2E' },
  { id: 'hvit', tittel: 'Hvit', farge: '#FFFFFF' },
  { id: 'bla', tittel: 'Blå', farge: '#3552C8' },
  { id: 'gronn', tittel: 'Grønn', farge: '#2F7D4A' },
  { id: 'rod', tittel: 'Rød', farge: '#B8432F' },
];

export const formFyllHandling = (farge: string): Handling => uno('.uno:FillColor', { 'FillColor.Color': { type: 'long', value: fargeTall(farge) } });
export const linjefargeHandling = (farge: string): Handling => uno('.uno:XLineColor', { 'XLineColor.Color': { type: 'long', value: fargeTall(farge) } });

/** Ordne og motorens egne vinduer for fyll og linje. */
export const FORM_VALG: Valg[] = [
  { id: 'fremst', tittel: 'Legg fremst', ikon: 'fremst', handling: uno('.uno:BringToFront') },
  { id: 'bakerst', tittel: 'Legg bakerst', ikon: 'bakerst', handling: uno('.uno:SendToBack') },
  { id: 'omrade', tittel: 'Fyll og skygge …', ikon: 'fyll', handling: uno('.uno:FormatArea') },
  { id: 'linje', tittel: 'Linje …', ikon: 'linjefarge', handling: uno('.uno:FormatLine') },
];

/** Lysbilde-fanen: bakgrunn (motorens panel for lysbildet), overgang og animasjon. */
export const LYSBILDE_VALG: Valg[] = [
  { id: 'bakgrunn', tittel: 'Bakgrunn', ikon: 'fyll', handling: bro('format'), krever: 'bro' },
  { id: 'overgang', tittel: 'Overgang', ikon: 'overgang', handling: uno('.uno:SlideChangeWindow') },
  { id: 'animasjon', tittel: 'Animasjon', ikon: 'animasjon', handling: uno('.uno:CustomAnimation') },
  { id: 'storrelse', tittel: 'Lysbildestørrelse', ikon: 'side', handling: uno('.uno:PageSetup') },
];

/** Figurene i Presentasjon (kapselen nederst på iPhone): rektangel, sirkel, pil og linje. */
function figurMeny(): Meny {
  return [[
    { id: 'rektangel', tittel: 'Rektangel', ikon: 'figur', handling: uno('.uno:BasicShapes.round-rectangle') },
    { id: 'sirkel', tittel: 'Sirkel', ikon: 'ellipse', handling: uno('.uno:BasicShapes.ellipse') },
    { id: 'pil', tittel: 'Pil', ikon: 'pil-form', handling: uno('.uno:BlockArrowShapes.right-arrow') },
    { id: 'linje', tittel: 'Linje', ikon: 'strek', handling: uno('.uno:Line') },
  ]];
}

/**
 * «…» i kapselen nederst i Regneark på iPhone: det som sto i toppfeltet før (Angre, Celle og format, Sett inn) og
 * resten av verktøyene for celler og ark. Filen (lagring, eksport, utskrift) ligger i Fil-arket.
 */
function verktøyMeny(): Meny {
  return [
    [
      { id: 'angre', tittel: 'Angre', ikon: 'angre', handling: uno('.uno:Undo') },
      { id: 'gjor-om', tittel: 'Gjør om', ikon: 'gjor', handling: uno('.uno:Redo') },
    ],
    [
      { id: 'format', tittel: 'Celle og format', ikon: 'format', handling: ark('format') },
      { id: 'sett-inn', tittel: 'Sett inn', ikon: 'sett-inn', handling: ark('sett-inn') },
      { id: 'rad', tittel: 'Rader og kolonner', ikon: 'rad', undermeny: 'rad' },
      { id: 'tall', tittel: 'Tallformat', ikon: 'tall', undermeny: 'tall' },
      { id: 'sum', tittel: 'Autosum', ikon: 'sum', handling: uno('.uno:AutoSum') },
    ],
    [
      { id: 'ark', tittel: 'Ark', ikon: 'faner', handling: ark('arkfaner') },
      { id: 'kommentarer', tittel: 'Kommentarer', ikon: 'kommentarer', undermeny: 'kommentarer' },
      { id: 'finn', tittel: ORD.regneark.finn, ikon: 'finn', handling: uno('.uno:SearchDialog') },
      { id: 'frys', tittel: 'Frys rader og kolonner', ikon: 'frys', handling: uno('.uno:FreezePanes'), bryter: '.uno:FreezePanes', beskjed: ['Rader og kolonner er frosset.', 'Frysingen er tatt bort.'] },
      { id: 'rutenett', tittel: 'Rutenett', ikon: 'rutenett', handling: uno('.uno:ToggleSheetGrid'), bryter: '.uno:ToggleSheetGrid', beskjed: ['Rutenettet vises.', 'Rutenettet er skjult.'] },
    ],
  ];
}

// ---------- iPhone: toppfeltet, kapselen nederst og Fil-arket ----------
//
// På iPhone (smale skjermer) får Regneark og Presentasjon et eget oppsett rundt dokumentet, som kontorpakkene på
// iOS 26: et toppfelt med glass, en flytende glasskapsel nederst og Fil-arket (⌄ eller «…»). Dokument og iPad beholder
// toppKnapper og «…»-menyen over.

/** Får programmet iPhone-oppsettet (Regneark og Presentasjon)? */
export const telefonOppsett = (slag: Slag) => slag !== 'dokument';

/**
 * Toppfeltet på iPhone.
 *  - Presentasjon: Angre, Format (arket), Fremvis, Søk, Del og «…» (Fil-arket). ✓ Ferdig står til venstre.
 *  - Regneark: Del og «…» (Fil-arket). ‹ og filnavnet med ⌄ står til venstre.
 */
export function toppKnapperTelefon(slag: Slag): ToppKnapp[] {
  const del: ToppKnapp = { id: 'del', etikett: 'Del', ikon: 'del', handling: { type: 'app', handling: 'del' } };
  const fil: ToppKnapp = { id: 'mer', etikett: 'Fil og flere valg', ikon: 'mer', handling: { type: 'app', handling: 'fil' } };
  if (slag === 'presentasjon') {
    return [
      { id: 'angre', etikett: 'Angre', ikon: 'angre', handling: uno('.uno:Undo'), avNår: '.uno:Undo' },
      { id: 'format', etikett: 'Tegn og format', ikon: 'tegn', handling: ark('format') },
      { id: 'spill', etikett: 'Fremvis', ikon: 'spill', handling: bro('spill-av'), reserve: { type: 'vert', id: 'Action_FullscreenPresentation' } },
      { id: 'finn', etikett: søkEtikett(slag), ikon: 'finn', handling: { type: 'app', handling: 'sok' } },
      del,
      fil,
    ];
  }
  return [del, fil];
}

/** Én knapp i kapselen nederst på iPhone. */
export interface BunnKnapp {
  id: string;
  etikett: string;
  ikon: IkonId;
  handling: Handling;
  /** Når motoren ikke har Skjold-broen. */
  reserve?: Handling;
  /** Trenger Skjold-broen eller motorens telefonpaneler. Uten dem vises knappen dempet med `forklaring`. */
  krever?: 'bro' | 'mobil';
  /** Motoren kan ikke dette: knappen vises dempet, og et trykk forklarer hvorfor. */
  ikkeStøttet?: string;
  /** UNO-kommandoen som viser knappen som aktiv (autofilteret). */
  aktiv?: string;
}

/**
 * Kapselen nederst på iPhone.
 *  - Presentasjon (ruller sidelengs): Nytt lysbilde, Oppsett, Bilde, Kamera, Ny kommentar, Tekstboks, Tabell, Figur og
 *    Sett inn (resten: diagram, lenke, dupliser …).
 *  - Regneark: arket (navnet, bytter til fanene), Søk, Filter, Fyllfarge og «…» (Verktøy).
 */
export function bunnKnapper(slag: Slag): BunnKnapp[] {
  if (slag === 'presentasjon') {
    return [
      { id: 'nytt-lysbilde', etikett: 'Nytt lysbilde', ikon: 'lysbilde', handling: uno('.uno:InsertPage') },
      { id: 'oppsett', etikett: 'Oppsett', ikon: 'oppsett', handling: meny('oppsett') },
      { id: 'bilde', etikett: 'Bilde', ikon: 'bilde', handling: bro('sett-inn'), krever: 'mobil' },
      { id: 'kamera', etikett: 'Kamera', ikon: 'kamera', handling: bro('sett-inn'), ikkeStøttet: 'Kameraet kan ikke åpnes rett fra motoren ennå. Trykk Bilde: der lar iPhone deg ta et bilde.' },
      { id: 'kommentar', etikett: 'Ny kommentar', ikon: 'kommentar', handling: bro('ny-kommentar'), reserve: uno('.uno:InsertAnnotation') },
      { id: 'tekstboks', etikett: 'Tekstboks', ikon: 'tekstboks', handling: uno('.uno:Text') },
      { id: 'tabell', etikett: 'Tabell', ikon: 'tabell', handling: uno('.uno:InsertTable?Columns=2&Rows=3') },
      { id: 'figur', etikett: 'Figur', ikon: 'figur', handling: meny('figurer') },
      { id: 'sett-inn', etikett: 'Mer å sette inn', ikon: 'sett-inn', handling: ark('sett-inn') },
    ];
  }
  if (slag === 'regneark') {
    return [
      { id: 'ark', etikett: 'Ark', ikon: 'ark', handling: { type: 'app', handling: 'faner' } },
      { id: 'finn', etikett: søkEtikett(slag), ikon: 'finn', handling: { type: 'app', handling: 'sok' } },
      { id: 'filter', etikett: 'Filter', ikon: 'filter', handling: uno('.uno:DataFilterAutoFilter'), aktiv: '.uno:DataFilterAutoFilter' },
      { id: 'fyll', etikett: 'Fyllfarge', ikon: 'fyll', handling: meny('fyll') },
      { id: 'mer', etikett: 'Verktøy', ikon: 'mer', handling: meny('verktoy') },
    ];
  }
  return [];
}

/** Hvorfor knappen er dempet, eller null når den virker. */
export function bunnForklaring(k: BunnKnapp, evne: { bro: boolean; mobil: boolean }): string | null {
  if (k.ikkeStøttet) return k.ikkeStøttet;
  if (k.krever === 'mobil' && !(evne.bro && evne.mobil)) return 'Bilder settes inn fra motorens eget panel, og det finnes ikke her. Oppdater Skjold Kontor på serveren.';
  if (k.krever === 'bro' && !evne.bro) return 'Motoren er for gammel til dette. Oppdater Skjold Kontor på serveren.';
  return null;
}

/** Knappene til høyre over lysbildestripa i Presentasjon: Notater og Kommentarer. */
export function lysbildeKnapper(): { id: 'notater' | 'kommentarer'; etikett: string; ikon: IkonId; handling: Handling; bryter?: string }[] {
  return [
    { id: 'notater', etikett: 'Notater', ikon: 'notater', handling: uno('.uno:NotesMode'), bryter: '.uno:NotesMode' },
    { id: 'kommentarer', etikett: 'Kommentarer', ikon: 'kommentarer', handling: bro('kommentarer') },
  ];
}

/** «Lysbilde 1 av 3» (og «Ark1» osv. i Regneark). */
export function delTekst(slag: Slag, deler: { antall: number; valgt: number; navn: string[] } | null): string {
  if (slag === 'regneark') return deler?.navn[deler.valgt]?.trim() || 'Ark';
  if (!deler || !deler.antall) return 'Lysbilde';
  return `Lysbilde ${deler.valgt + 1} av ${deler.antall}`;
}

/** Radene under «Filhandlinger» i Fil-arket. `av`: hvorfor raden er dempet (motoren eller Drive kan ikke det). */
export interface FilRad {
  id: 'lagre-kopi' | 'send-kopi' | 'eksporter' | 'skriv-ut' | 'gi-navn' | 'versjoner' | 'egenskaper';
  tittel: string;
  ikon: IkonId;
  /** Åpner en underside (›). */
  videre?: true;
  av?: string;
}

export function filHandlinger(evne: { bro: boolean; drive: boolean }): FilRad[] {
  const gammel = 'Motoren er for gammel til dette. Oppdater Skjold Kontor på serveren.';
  const utenDrive = 'Filen ligger ikke i Skjold Drive.';
  const rader: FilRad[] = [
    { id: 'lagre-kopi', tittel: 'Lagre en kopi', ikon: 'kopi', ...(evne.drive ? {} : { av: utenDrive }) },
    { id: 'send-kopi', tittel: 'Send en kopi', ikon: 'send', videre: true, ...(evne.bro ? {} : { av: gammel }) },
    { id: 'eksporter', tittel: 'Eksporter', ikon: 'eksport', videre: true, ...(evne.bro ? {} : { av: gammel }) },
    { id: 'skriv-ut', tittel: 'Skriv ut', ikon: 'skriv-ut', ...(evne.bro ? {} : { av: gammel }) },
    { id: 'gi-navn', tittel: 'Gi nytt navn', ikon: 'blyant', ...(evne.drive ? {} : { av: utenDrive }) },
    // Motoren har ingen versjonsliste for verter som Drive. Versjonene ligger i Drive (en for hver lagring).
    { id: 'versjoner', tittel: 'Versjonshistorikk', ikon: 'versjoner', av: 'Ikke her ennå. Se og gjenopprett versjonene i Skjold Drive.' },
    { id: 'egenskaper', tittel: 'Egenskaper', ikon: 'egenskaper', videre: true },
  ];
  return rader;
}

/** UNO-kommandoen bak «Egenskaper» i Fil-arket (motorens eget vindu). */
export const EGENSKAPER: Handling = uno('.uno:SetDocumentProperties');

/** Nytt navn med samme filendelse som før. Tomt eller ulovlig: null. */
export function nyttFilnavn(gammelt: string, nytt: string): string | null {
  const ren = nytt.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!ren || ren === '.' || ren === '..') return null;
  const ext = filendelse(gammelt);
  const uten = ext && ren.toLowerCase().endsWith(`.${ext}`) ? ren.slice(0, -(ext.length + 1)).trim() : ren;
  if (!uten) return null;
  return ext ? `${uten}.${ext}` : uten;
}

/** «Bok (kopi).xlsx». */
export function kopiNavn(navn: string): string {
  const ext = filendelse(navn);
  const uten = ext ? navn.slice(0, navn.lastIndexOf('.')) : navn;
  return `${uten || 'Uten navn'} (kopi)${ext ? `.${ext}` : ''}`;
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
    case 'innsett': return innsettMeny(slag);
    case 'farge': return fargeMeny(slag);
    case 'funksjoner': return funksjonMeny();
    case 'oppsett': return oppsettMeny(false);
    case 'nytt-oppsett': return oppsettMeny(true);
    case 'lysbilde-valg': return lysbildeValgMeny();
    case 'arkfaner': return arkfaneMeny();
    case 'figurer': return figurMeny();
    case 'verktoy': return verktøyMeny();
  }
}

/** Tittelen på en undermeny (tilbakeraden). */
export function menyTittel(id: MenyId, slag: Slag): string {
  const t: Record<MenyId, string> = {
    mer: 'Mer', dokumentvalg: ORD[slag].valg, eksport: 'Eksporter', 'sett-inn': 'Sett inn', kommentarer: 'Kommentarer',
    stil: 'Avsnittsstil', tall: 'Tallformat', fyll: 'Fyll', rad: 'Rader og kolonner', 'tekst-inn': 'Sett inn',
    innsett: 'Sett inn', farge: 'Tekstfarge', funksjoner: 'Funksjon', oppsett: 'Oppsett', 'nytt-oppsett': 'Nytt lysbilde',
    'lysbilde-valg': 'Lysbilde', arkfaner: 'Ark', figurer: 'Figur', verktoy: 'Verktøy',
  };
  return t[id];
}

/** Største tabell i tabellvelgeren (Sett inn → Tabell). */
export const TABELL_MAKS = { kolonner: 6, rader: 6 };
export const tabellHandling = (kolonner: number, rader: number): Handling => uno(`.uno:InsertTable?Columns=${kolonner}&Rows=${rader}`);

/** Gruppene i Sett inn-arket: det du bruker mest først. Flisene hentes fra menyen (innsettMeny). */
const INNSETT_GRUPPER: Record<Slag, { tittel: string; ider: string[] }[]> = {
  dokument: [
    { tittel: 'Innhold', ider: ['bilde', 'tabell', 'lenke', 'kommentar', 'fotnote', 'bokmerke'] },
    { tittel: 'Skift', ider: ['sideskift', 'linjeskift', 'seksjon', 'tab'] },
    { tittel: 'Felt', ider: ['sidetall', 'dato', 'klokke'] },
  ],
  regneark: [
    { tittel: 'Innhold', ider: ['funksjon', 'diagram', 'bilde', 'kommentar', 'lenke', 'dato', 'klokke'] },
    { tittel: 'Rader og kolonner', ider: ['rad-over', 'rad-under', 'kolonne-venstre', 'kolonne-hoyre', 'slett-rad', 'slett-kolonne'] },
  ],
  presentasjon: [
    { tittel: 'Lysbilde', ider: ['nytt-lysbilde', 'dupliser'] },
    { tittel: 'Innhold', ider: ['tekstboks', 'bilde', 'tabell', 'diagram', 'lenke', 'kommentar'] },
    { tittel: 'Figurer', ider: ['rektangel', 'sirkel', 'pil', 'linje'] },
  ],
};

export function innsettGrupper(slag: Slag, evne: { bro: boolean; mobil: boolean }): { tittel: string; valg: Valg[] }[] {
  const alle = synligeValg(innsettMeny(slag), evne).flat();
  return INNSETT_GRUPPER[slag]
    .map((g) => ({ tittel: g.tittel, valg: g.ider.flatMap((id) => alle.find((v) => v.id === id) ?? []) }))
    .filter((g) => g.valg.length > 0);
}

/** Ta bort valg motoren ikke kan gjøre (uten Skjold-broen eller mobilpanelene), og tomme grupper. */
export function synligeValg(m: Meny, evne: { bro: boolean; mobil: boolean; lagring?: boolean }): Meny {
  const kan = (v: Valg) => !v.krever || (v.krever === 'lagring' ? Boolean(evne.lagring) : v.krever === 'bro' ? evne.bro : evne.bro && evne.mobil);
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
const GJENNOMSTREK: FormatKnapp = { id: 'gjennomstrek', etikett: 'Gjennomstreket', ikon: 'gjennomstrek', handling: uno('.uno:Strikeout'), aktiv: '.uno:Strikeout' };

/** Formatlinja over tastaturet. */
export function formatKnapper(slag: Slag): FormatKnapp[] {
  switch (slag) {
    case 'dokument':
      // Sett inn (arket), Tekst (arket med stil, skrift, størrelse, justering og lister), F, K, U, S, tekstfarge og
      // skjul tastaturet. Diktering har tastaturet selv (mikrofonen nederst).
      return [
        { id: 'sett-inn', etikett: 'Sett inn', ikon: 'sett-inn', handling: ark('sett-inn') },
        { id: 'stil', etikett: 'Tekst og avsnitt', ikon: 'skrift', handling: ark('tekst') },
        FET, KURSIV, UNDERSTREK, GJENNOMSTREK,
        { id: 'farge', etikett: 'Tekstfarge', ikon: 'tekstfarge', handling: meny('farge') },
        { id: 'tastatur', etikett: 'Skjul tastaturet', ikon: 'tastatur', handling: { type: 'app', handling: 'tastatur' } },
      ];
    case 'regneark':
      // F, K, U, tallformat (tall, valuta, prosent, dato), justering, fyllfarge, tekstfarge, Σ og skjul tastaturet.
      // Innholdsfeltet (formelen i cellen) står over linja (src/redigering/Innholdsfelt.tsx).
      return [
        FET, KURSIV, UNDERSTREK,
        { id: 'tall', etikett: 'Tallformat', ikon: 'tall', handling: meny('tall') },
        { id: 'justering', etikett: 'Justering', ikon: 'venstre', syklus: JUSTERING_CELLE },
        { id: 'fyll', etikett: 'Fyllfarge', ikon: 'fyll', handling: meny('fyll') },
        { id: 'farge', etikett: 'Tekstfarge', ikon: 'tekstfarge', handling: meny('farge') },
        { id: 'sum', etikett: 'Autosum', ikon: 'sum', handling: uno('.uno:AutoSum') },
        { id: 'tastatur', etikett: 'Skjul tastaturet', ikon: 'tastatur', handling: { type: 'app', handling: 'tastatur' } },
      ];
    case 'presentasjon':
      // Når du skriver i en tekstboks: Sett inn, Format (arket), F, K, U, justering, liste, tekstfarge og skjul tastaturet.
      return [
        { id: 'sett-inn', etikett: 'Sett inn', ikon: 'sett-inn', handling: ark('sett-inn') },
        { id: 'format', etikett: 'Format', ikon: 'skrift', handling: ark('format') },
        FET, KURSIV, UNDERSTREK,
        { id: 'justering', etikett: 'Justering', ikon: 'venstre', syklus: JUSTERING_TEKST },
        { id: 'liste', etikett: 'Liste', ikon: 'liste', syklus: LISTE },
        { id: 'farge', etikett: 'Tekstfarge', ikon: 'tekstfarge', handling: meny('farge') },
        { id: 'tastatur', etikett: 'Skjul tastaturet', ikon: 'tastatur', handling: { type: 'app', handling: 'tastatur' } },
      ];
  }
}

// ---------- «Tekst»-arket i Dokument ----------

/** Fet, kursiv, understreket og gjennomstreket (raden midt i arket). */
export const TEKST_STILER: FormatKnapp[] = [FET, KURSIV, UNDERSTREK, GJENNOMSTREK];

/** Justeringen som fire knapper (arket viser alle, formatlinja går rundt). */
export const JUSTERING: { kommando: string; ikon: IkonId; etikett: string }[] = JUSTERING_TEKST.steg;

/** Lister og innrykk. Listeknappene slår seg av med et nytt trykk (motoren gjør det). */
export const LISTER: { kommando: string; ikon: IkonId; etikett: string; aktiv?: true }[] = [
  { kommando: '.uno:DefaultBullet', ikon: 'punkt', etikett: 'Punktliste', aktiv: true },
  { kommando: '.uno:DefaultNumbering', ikon: 'nummer', etikett: 'Nummerert liste', aktiv: true },
  { kommando: '.uno:DecrementIndent', ikon: 'innrykk-ut', etikett: 'Mindre innrykk' },
  { kommando: '.uno:IncrementIndent', ikon: 'innrykk-inn', etikett: 'Større innrykk' },
];

/** Skriftene motoren har (kontor/Dockerfile og LibreOffice sine egne). Frie skrifter, ingen fra Office eller Apple. */
export const SKRIFTGRUPPER: { tittel: string; skrifter: string[] }[] = [
  { tittel: 'Uten seriffer', skrifter: ['Carlito', 'Inter', 'Sora', 'IBM Plex Sans', 'Lato', 'Open Sans', 'Roboto', 'Noto Sans', 'Karla', 'Rubik', 'Liberation Sans'] },
  { tittel: 'Med seriffer', skrifter: ['Caladea', 'Liberation Serif', 'IBM Plex Serif', 'EB Garamond', 'Lora', 'Gelasio', 'Noto Serif'] },
  { tittel: 'Fast bredde', skrifter: ['IBM Plex Mono', 'Liberation Mono', 'Noto Sans Mono'] },
  { tittel: 'Til pynt og lettlest', skrifter: ['Caprasimo', 'OpenDyslexic'] },
];
export const SKRIFTER = SKRIFTGRUPPER.flatMap((g) => g.skrifter);

export const skriftHandling = (navn: string): Handling => uno('.uno:CharFontName', { 'CharFontName.FamilyName': { type: 'string', value: navn } });

/** Størrelsene − og + går mellom (punkt). */
export const STØRRELSER = [6, 7, 8, 9, 10, 10.5, 11, 12, 13, 14, 16, 18, 20, 22, 24, 28, 32, 36, 40, 48, 54, 60, 72, 96];

/** Neste størrelse opp eller ned fra det som står nå (også når det står noe mellom to trinn, f.eks. 11,5). */
export function nesteStørrelse(nå: number, retning: 1 | -1): number {
  if (retning > 0) return STØRRELSER.find((s) => s > nå + 0.01) ?? STØRRELSER[STØRRELSER.length - 1]!;
  return [...STØRRELSER].reverse().find((s) => s < nå - 0.01) ?? STØRRELSER[0]!;
}

export const størrelseHandling = (pt: number): Handling => uno('.uno:FontHeight', { 'FontHeight.Height': { type: 'float', value: pt } });

/** «11 pt», «10,5 pt». */
export const ptTekst = (pt: number) => `${String(pt).replace('.', ',')} pt`;

/** Størrelsen der markøren står, fra motoren («12», «10.5»). Tom eller 0: ukjent (blandet utvalg). */
export function størrelseFra(t: Tilstander): number | null {
  const v = parseFloat(String(t['.uno:FontHeight'] ?? '').replace(',', '.'));
  return Number.isFinite(v) && v > 0 ? v : null;
}

export function skriftFra(t: Tilstander): string | null {
  // Motoren kan svare med hele reservelisten («Carlito;Calibri;sans-serif»). Den første er skriften i bruk.
  const v = (t['.uno:CharFontName'] ?? '').split(';')[0]!.trim();
  return v && v !== 'false' && v !== 'disabled' ? v : null;
}

/** Avsnittsstilen der markøren står, med norsk navn når vi kjenner den. */
export function stilFra(t: Tilstander): string | null {
  const v = (t['.uno:StyleApply'] ?? '').trim();
  if (!v || v === 'false' || v === 'disabled') return null;
  const kjent = AVSNITTSSTILER.find((s) => s.stil === v || s.tittel === v);
  if (kjent) return kjent.tittel;
  if (v === 'Default Paragraph Style' || v === 'Standard') return 'Standard';
  return v;
}

/** Søk i dokumentet fra søkefeltet øverst (samme kommando som motorens egen søkelinje). */
export function søkHandling(tekst: string, bakover = false): Handling {
  return uno('.uno:ExecuteSearch', {
    'SearchItem.SearchString': { type: 'string', value: tekst },
    'SearchItem.Backward': { type: 'boolean', value: bakover },
    'SearchItem.Command': { type: 'long', value: 0 },
  });
}

/**
 * Innholdsfeltet i Regneark: skriver teksten eller formelen inn i cellen der markøren står (samme kommando som
 * motorens egen formellinje bruker).
 */
export const innholdHandling = (tekst: string): Handling => uno('.uno:EnterString', { StringName: { type: 'string', value: tekst } });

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
  for (const m of alle) for (const g of menyFor(m, slag)) for (const v of g) if (v.bryter?.startsWith('.uno:')) ut.add(v.bryter.split('?')[0]!);
  // Arkene (Tekst og Format): skriften, størrelsen, F/K/U/S, justeringen og listene der markøren står.
  for (const k of ['.uno:CharFontName', '.uno:FontHeight']) ut.add(k);
  for (const k of TEKST_STILER) if (k.aktiv) ut.add(k.aktiv);
  if (slag === 'dokument') ut.add('.uno:StyleApply');
  if (slag === 'regneark') {
    for (const j of [...CELLE_JUSTERING, ...CELLE_LODDRETT]) ut.add(j.kommando);
    for (const v of [...CELLE_VALG, ...SORTERING, ...TALL_EKSTRA]) if (v.bryter) ut.add(v.bryter);
  } else {
    for (const j of JUSTERING) ut.add(j.kommando);
    for (const l of LISTER) if (l.aktiv) ut.add(l.kommando);
  }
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
  const leggFlere = (h?: Handling) => { if (h?.type === 'flere') h.handlinger.forEach(legg); else legg(h); };
  // Arkene: skrift, størrelse, F/K/U/S og søket finnes i alle tre.
  for (const k of TEKST_STILER) legg(k.handling);
  legg(skriftHandling(SKRIFTER[0]!));
  legg(størrelseHandling(12));
  legg(søkHandling('a'));
  if (slag !== 'regneark') legg(markeringHandling(null));
  if (slag === 'regneark') {
    for (const j of [...CELLE_JUSTERING, ...CELLE_LODDRETT]) ut.add(j.kommando);
    for (const v of [...CELLE_VALG, ...SORTERING, ...TALL_EKSTRA]) legg(v.handling);
    legg(kantHandling(KANTER[0]!.kanter));
    legg(CELLE_DIALOG);
    legg(innholdHandling('1'));
  } else {
    for (const k of [...JUSTERING, ...LISTER]) ut.add(k.kommando);
  }
  if (slag === 'presentasjon') {
    legg(formFyllHandling('#D9A441'));
    legg(linjefargeHandling('#D9A441'));
    for (const v of [...FORM_VALG, ...LYSBILDE_VALG]) legg(v.handling);
  }
  const egne: Record<Slag, MenyId[]> = {
    dokument: ['stil', 'tekst-inn'],
    regneark: ['fyll', 'rad', 'funksjoner', 'arkfaner', 'verktoy'],
    presentasjon: ['oppsett', 'nytt-oppsett', 'lysbilde-valg', 'figurer'],
  };
  const menyer: MenyId[] = ['mer', 'dokumentvalg', 'eksport', 'kommentarer', 'tall', 'innsett', 'farge', ...egne[slag]];
  for (const m of menyer) for (const g of menyFor(m, slag)) for (const v of g) leggFlere(v.handling);
  // iPhone-oppsettet: toppfeltet og kapselen nederst.
  for (const k of toppKnapperTelefon(slag)) { legg(k.handling); legg(k.reserve); }
  for (const k of bunnKnapper(slag)) { legg(k.handling); legg(k.reserve); }
  for (const k of lysbildeKnapper()) legg(k.handling);
  return [...ut].sort();
}
