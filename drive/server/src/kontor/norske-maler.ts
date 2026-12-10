import sharp from 'sharp';
import { esc, odf } from './odf.js';
import type { Slag } from './maler.js';

/**
 * Norske maler for hjemmet og småbedriften: faktura (med MVA og KID), husholdningsbudsjett, møtereferat og
 * husleiekontrakt. Lages som ODF (.odt og .ods) rett her i Node (odf.ts), så de trenger ikke redigeringsmotoren
 * for å bygges. Motoren åpner dem som vanlige dokumenter, og formlene regnes ut når fila åpnes.
 *
 * Utseendet er Skjolds eget: titler i Sora, brødtekst i IBM Plex Sans, tall og etiketter i IBM Plex Mono, og
 * Skjold-gull som aksent. Felt du fyller inn i regnearkene, er lyse gule.
 *
 * Bildene i startvinduet er tegnet som SVG (uten tekst, så de ikke trenger fonter på serveren) og gjøres om til
 * WebP med sharp første gang de spørres etter.
 */

export interface NorskMal {
  id: string;
  slag: Slag;
  navn: string;
  beskrivelse: string;
  ext: 'odt' | 'ods';
  /** Gruppen i «Ny fra mal». */
  gruppe: string;
  lag(): Buffer;
  svg: string;
}

export const GRUPPE = 'Hjem og økonomi';

const GULL = '#D9A441';
const GULL_TEKST = '#B3832A';
const BLEK = '#FBF3E2';
const BLEK_LINJE = '#EBDDBE';
const BLEKK = '#1B1B1A';
const DEMPET = '#6B6B66';
const LINJE = '#D6D3C9';

// ---------------------------------------------------------------- tekstdokumenter (.odt)

const ODT_STILER = `
<style:default-style style:family="paragraph"><style:paragraph-properties fo:margin-bottom="0.16cm" fo:line-height="135%"/><style:text-properties style:font-name="IBM Plex Sans" fo:font-size="10.5pt" fo:color="${BLEKK}" fo:language="nb" fo:country="NO"/></style:default-style>
<style:default-style style:family="table-cell"><style:table-cell-properties fo:padding="0.12cm"/></style:default-style>
<style:style style:name="Standard" style:family="paragraph" style:class="text"/>
<style:style style:name="Overtittel" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-bottom="0.1cm"/><style:text-properties style:font-name="IBM Plex Mono" fo:font-size="8.5pt" fo:letter-spacing="0.06cm" fo:font-weight="bold" fo:color="${GULL_TEKST}"/></style:style>
<style:style style:name="Tittel" style:family="paragraph" style:parent-style-name="Standard" style:class="chapter"><style:paragraph-properties fo:margin-bottom="0.45cm" fo:line-height="110%"/><style:text-properties style:font-name="Sora" fo:font-size="26pt" fo:font-weight="600" fo:color="${BLEKK}"/></style:style>
<style:style style:name="Overskrift" style:family="paragraph" style:parent-style-name="Standard" style:default-outline-level="1" style:class="text"><style:paragraph-properties fo:margin-top="0.55cm" fo:margin-bottom="0.2cm" fo:padding-bottom="0.08cm" fo:border-bottom="0.06pt solid ${GULL}" fo:keep-with-next="always"/><style:text-properties style:font-name="Sora" fo:font-size="13pt" fo:font-weight="600" fo:color="${BLEKK}"/></style:style>
<style:style style:name="Etikett" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-bottom="0cm"/><style:text-properties style:font-name="IBM Plex Mono" fo:font-size="8pt" fo:color="${DEMPET}"/></style:style>
<style:style style:name="Felt" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-bottom="0cm"/><style:text-properties fo:color="${BLEKK}"/></style:style>
<style:style style:name="Hjelp" style:family="paragraph" style:parent-style-name="Standard"><style:text-properties fo:font-size="9pt" fo:font-style="italic" fo:color="${DEMPET}"/></style:style>
<style:style style:name="Varsel" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-bottom="0.4cm" fo:padding="0.3cm" fo:background-color="${BLEK}" fo:border-left="0.12cm solid ${GULL}" fo:border-right="none" fo:border-top="none" fo:border-bottom="none"/><style:text-properties fo:font-size="9.5pt" fo:color="${BLEKK}"/></style:style>
<style:style style:name="Tabellhode" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-bottom="0cm"/><style:text-properties style:font-name="IBM Plex Mono" fo:font-size="8pt" fo:font-weight="bold" fo:color="${GULL_TEKST}"/></style:style>
<style:style style:name="Bunntekst" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:text-align="center"/><style:text-properties style:font-name="IBM Plex Mono" fo:font-size="7.5pt" fo:color="${DEMPET}"/></style:style>
<style:style style:name="Signatur" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-top="1.2cm" fo:margin-bottom="0cm" fo:border-top="0.06pt solid ${BLEKK}" fo:padding-top="0.08cm"/><style:text-properties style:font-name="IBM Plex Mono" fo:font-size="8pt" fo:color="${DEMPET}"/></style:style>
<style:style style:name="Sterk" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style>`;

const ODT_AUTO = `
<style:style style:name="Tab" style:family="table"><style:table-properties style:width="17cm" table:align="margins" fo:margin-bottom="0.2cm"/></style:style>
<style:style style:name="Hode" style:family="table-cell"><style:table-cell-properties fo:padding="0.12cm" fo:border-bottom="0.06pt solid ${GULL}" fo:border-top="none" fo:border-left="none" fo:border-right="none"/></style:style>
<style:style style:name="Rute" style:family="table-cell"><style:table-cell-properties fo:padding="0.12cm" fo:border-bottom="0.06pt solid ${LINJE}" fo:border-top="none" fo:border-left="none" fo:border-right="none"/></style:style>
<style:style style:name="Info" style:family="table-cell"><style:table-cell-properties fo:padding="0.14cm" fo:background-color="${BLEK}" fo:border="0.06pt solid ${BLEK_LINJE}"/></style:style>
<style:style style:name="K1" style:family="table-column"><style:table-column-properties style:column-width="4cm"/></style:style>
<style:style style:name="K2" style:family="table-column"><style:table-column-properties style:column-width="13cm"/></style:style>
<style:style style:name="Ksmal" style:family="table-column"><style:table-column-properties style:column-width="2.2cm"/></style:style>
<style:style style:name="Kbred" style:family="table-column"><style:table-column-properties style:column-width="7.4cm"/></style:style>
<style:style style:name="Kmid" style:family="table-column"><style:table-column-properties style:column-width="3.7cm"/></style:style>
<style:style style:name="Khalv" style:family="table-column"><style:table-column-properties style:column-width="8.5cm"/></style:style>`;

const sideoppsett = (bunntekst: string) => ({
  sideStiler: `<style:page-layout style:name="Side"><style:page-layout-properties fo:page-width="21cm" fo:page-height="29.7cm" style:print-orientation="portrait" fo:margin-top="1.8cm" fo:margin-bottom="1.4cm" fo:margin-left="2cm" fo:margin-right="2cm"/><style:footer-style><style:header-footer-properties fo:min-height="0.6cm" fo:margin-top="0.3cm"/></style:footer-style></style:page-layout>`,
  master: `<style:master-page style:name="Standard" style:page-layout-name="Side"><style:footer><text:p text:style-name="Bunntekst">${esc(bunntekst)}</text:p></style:footer></style:master-page>`,
});

const p = (stil: string, tekst: string) => `<text:p text:style-name="${stil}">${esc(tekst)}</text:p>`;
const h = (tekst: string) => `<text:h text:style-name="Overskrift" text:outline-level="1">${esc(tekst)}</text:h>`;
const celle = (stil: string, innhold: string) => `<table:table-cell table:style-name="${stil}" office:value-type="string">${innhold}</table:table-cell>`;

/** Etikett + felt over hverandre i en lys gul rute (skjemafelt). */
const felt = (etikett: string, verdi = '') => celle('Info', p('Etikett', etikett) + p('Felt', verdi));

/** Tabell med overskrifter og tomme eller utfylte rader. */
function tabell(navn: string, kolonner: string[], hoder: string[], rader: string[][]) {
  return `<table:table table:name="${esc(navn)}" table:style-name="Tab">${kolonner.map((k) => `<table:table-column table:style-name="${k}"/>`).join('')}
<table:table-header-rows><table:table-row>${hoder.map((x) => celle('Hode', p('Tabellhode', x))).join('')}</table:table-row></table:table-header-rows>
${rader.map((r) => `<table:table-row>${r.map((x) => celle('Rute', p('Standard', x))).join('')}</table:table-row>`).join('')}</table:table>`;
}

/** Skjema i to kolonner: [etikett, verdi] parvis. */
function skjema(navn: string, felter: [string, string?][]) {
  const rader: string[] = [];
  for (let i = 0; i < felter.length; i += 2) {
    const [a, b] = [felter[i]!, felter[i + 1]];
    rader.push(`<table:table-row>${felt(a[0], a[1])}${b ? felt(b[0], b[1]) : celle('Info', p('Felt', ''))}</table:table-row>`);
  }
  return `<table:table table:name="${esc(navn)}" table:style-name="Tab"><table:table-column table:style-name="Khalv"/><table:table-column table:style-name="Khalv"/>${rader.join('')}</table:table>`;
}

function dokument(tittel: string, kropp: string, bunntekst: string): Buffer {
  return odf('odt', { tittel, innhold: `<office:text>${kropp}</office:text>`, autoStiler: ODT_AUTO, stiler: ODT_STILER, ...sideoppsett(bunntekst) });
}

export function møtereferat(): Buffer {
  const kropp = [
    p('Overtittel', 'MØTEREFERAT'),
    p('Tittel', 'Navn på møtet'),
    skjema('Om møtet', [['Dato', ''], ['Tid', ''], ['Sted', ''], ['Referent', ''], ['Til stede', ''], ['Forfall', '']]),
    h('Saker'),
    p('Hjelp', 'Nummerer sakene med løpenummer og år (01/27, 02/27 …). Skriv kort hva som ble bestemt.'),
    tabell('Saker', ['Ksmal', 'Kbred', 'Kbred'], ['Sak', 'Tema', 'Vedtak og konklusjon'], [['01/27', '', ''], ['02/27', '', ''], ['03/27', '', ''], ['04/27', '', '']]),
    h('Oppfølging'),
    tabell('Oppfølging', ['Kbred', 'Kmid', 'Kmid', 'Ksmal'], ['Hva skal gjøres', 'Ansvarlig', 'Frist', 'Sak'], [['', '', '', ''], ['', '', '', ''], ['', '', '', '']]),
    h('Eventuelt'),
    p('Standard', ''),
    h('Neste møte'),
    skjema('Neste møte', [['Dato og tid', ''], ['Sted', '']]),
    p('Signatur', 'Referent'),
  ].join('\n');
  return dokument('Møtereferat', kropp, 'Møtereferat');
}

export const ADVARSEL_LEIE = 'MAL – IKKE JURIDISK RÅDGIVNING';

export function husleiekontrakt(): Buffer {
  const varsel = `<text:p text:style-name="Varsel"><text:span text:style-name="Sterk">${esc(ADVARSEL_LEIE)}.</text:span> ${esc(
    'Dette er et utgangspunkt, ikke en ferdig avtale. Les husleieloven (lovdata.no), tilpass punktene til leieforholdet og få gjerne kontrakten sjekket før dere signerer. Skjold Lab tar ikke ansvar for innholdet.',
  )}</text:p>`;
  const nummerert = (nr: number, tittel: string) => h(`${nr}. ${tittel}`);
  const kropp = [
    varsel,
    p('Overtittel', 'AVTALE OM LEIE AV BOLIG'),
    p('Tittel', 'Husleiekontrakt'),
    nummerert(1, 'Partene'),
    skjema('Utleier', [['Utleier – navn', ''], ['Fødselsdato eller org.nr.', ''], ['Adresse', ''], ['Telefon og e-post', '']]),
    skjema('Leietaker', [['Leietaker – navn', ''], ['Fødselsdato', ''], ['Adresse før innflytting', ''], ['Telefon og e-post', '']]),
    nummerert(2, 'Boligen'),
    skjema('Boligen', [['Adresse', ''], ['Gnr./bnr. (og eventuelt snr.)', ''], ['Type bolig og antall rom', ''], ['Bod, parkering og fellesarealer', '']]),
    p('Standard', 'Boligen leies ut møblert / umøblert (stryk det som ikke passer). En liste over inventar legges ved.'),
    nummerert(3, 'Leietid og oppsigelse'),
    skjema('Leietid', [['Leieforholdet starter', ''], ['Tidsbestemt til (eller «tidsubestemt»)', ''], ['Oppsigelsesfrist', '3 måneder'], ['Oppsigelse regnes fra', 'Utgangen av måneden']]),
    p('Hjelp', 'Tidsbestemte avtaler har lovbestemte minstetider. Sjekk reglene før dere velger.'),
    nummerert(4, 'Leie og betaling'),
    skjema('Leie', [['Månedlig leie', 'kr'], ['Forfaller den', '1. hver måned'], ['Kontonummer', ''], ['KID eller merk betalingen med', ''], ['Inkludert i leien', 'Vann og avløp'], ['Betales i tillegg', 'Strøm, internett']]),
    p('Standard', 'Leien kan reguleres i tråd med endringen i konsumprisindeksen, tidligst ett år etter siste fastsetting, med én måneds skriftlig varsel.'),
    nummerert(5, 'Depositum'),
    skjema('Depositum', [['Depositum', 'kr'], ['Settes inn på', 'Depositumskonto i leietakers navn']]),
    p('Hjelp', 'Depositum kan ikke være høyere enn seks måneders leie. Depositumsgaranti kan være et alternativ.'),
    nummerert(6, 'Bruk av boligen'),
    tabell('Bruk', ['Kbred', 'Kbred'], ['Gjelder', 'Avtalt'], [['Dyrehold', 'Ja / nei'], ['Røyking innendørs', 'Nei'], ['Fremleie', 'Bare etter skriftlig samtykke'], ['Husordensregler', 'Legges ved']]),
    nummerert(7, 'Vedlikehold'),
    p('Standard', 'Leietaker tar vare på boligen og står for vanlig vedlikehold som skifte av lyspærer, sikringer og batterier i røykvarsler. Utleier står for annet vedlikehold. Skader meldes til utleier så snart som mulig.'),
    nummerert(8, 'Overtakelse og tilbakelevering'),
    p('Standard', 'Partene går gjennom boligen sammen ved innflytting og utflytting og fyller ut en protokoll med bilder av tilstanden. Boligen leveres tilbake rengjort og med alle nøkler.'),
    nummerert(9, 'Andre avtaler'),
    p('Standard', ''),
    nummerert(10, 'Underskrifter'),
    p('Standard', 'Kontrakten er laget i to eksemplarer, ett til hver part.'),
    skjema('Sted og dato', [['Sted og dato', ''], ['Sted og dato', '']]),
    `<table:table table:name="Underskrifter" table:style-name="Tab"><table:table-column table:style-name="Khalv"/><table:table-column table:style-name="Khalv"/><table:table-row>${celle('Rute', p('Signatur', 'Utleier'))}${celle('Rute', p('Signatur', 'Leietaker'))}</table:table-row></table:table>`,
  ].join('\n');
  return dokument('Husleiekontrakt (mal)', kropp, `${ADVARSEL_LEIE} · Skjold Kontor`);
}

// ---------------------------------------------------------------- regneark (.ods)

type Celle =
  | null
  | string
  | number
  | { v?: string | number; f?: string; s?: string; t?: 'prosent' | 'dato' };

const ODS_AUTO_FELLES = `
<number:number-style style:name="N-kr"><number:number number:decimal-places="2" number:min-decimal-places="2" number:min-integer-digits="1" number:grouping="true"/><number:text> kr</number:text></number:number-style>
<number:number-style style:name="N-kr0"><number:number number:decimal-places="0" number:min-integer-digits="1" number:grouping="true"/><number:text> kr</number:text></number:number-style>
<number:percentage-style style:name="N-pst"><number:number number:decimal-places="0" number:min-integer-digits="1"/><number:text> %</number:text></number:percentage-style>
<number:date-style style:name="N-dato"><number:day number:style="long"/><number:text>.</number:text><number:month number:style="long"/><number:text>.</number:text><number:year number:style="long"/></number:date-style>
<style:style style:name="ta" style:family="table" style:master-page-name="Standard"><style:table-properties table:display="true"/></style:style>
<style:style style:name="rad" style:family="table-row"><style:table-row-properties style:row-height="0.62cm" style:use-optimal-row-height="false"/></style:style>
<style:style style:name="radhoy" style:family="table-row"><style:table-row-properties style:row-height="1.25cm" style:use-optimal-row-height="false"/></style:style>
<style:style style:name="tittel" style:family="table-cell"><style:table-cell-properties style:vertical-align="bottom"/><style:text-properties style:font-name="Sora" fo:font-size="22pt" fo:font-weight="600" fo:color="${BLEKK}"/></style:style>
<style:style style:name="over" style:family="table-cell"><style:text-properties style:font-name="IBM Plex Mono" fo:font-size="8pt" fo:font-weight="bold" fo:color="${GULL_TEKST}"/></style:style>
<style:style style:name="etikett" style:family="table-cell"><style:text-properties style:font-name="IBM Plex Mono" fo:font-size="8pt" fo:color="${DEMPET}"/></style:style>
<style:style style:name="dempet" style:family="table-cell"><style:text-properties fo:font-size="9pt" fo:font-style="italic" fo:color="${DEMPET}"/></style:style>
<style:style style:name="sterk" style:family="table-cell"><style:text-properties fo:font-weight="bold"/></style:style>
<style:style style:name="hode" style:family="table-cell"><style:table-cell-properties fo:background-color="${BLEKK}" fo:padding="0.08cm"/><style:text-properties style:font-name="IBM Plex Mono" fo:font-size="8pt" fo:font-weight="bold" fo:color="${GULL}"/></style:style>
<style:style style:name="hodeH" style:family="table-cell"><style:table-cell-properties fo:background-color="${BLEKK}" fo:padding="0.08cm"/><style:paragraph-properties fo:text-align="end"/><style:text-properties style:font-name="IBM Plex Mono" fo:font-size="8pt" fo:font-weight="bold" fo:color="${GULL}"/></style:style>
<style:style style:name="seksjon" style:family="table-cell"><style:table-cell-properties fo:border-bottom="0.06pt solid ${GULL}"/><style:text-properties style:font-name="Sora" fo:font-size="11pt" fo:font-weight="600" fo:color="${BLEKK}"/></style:style>
<style:style style:name="inn" style:family="table-cell"><style:table-cell-properties fo:background-color="${BLEK}" fo:border="0.06pt solid ${BLEK_LINJE}"/></style:style>
<style:style style:name="innKr" style:family="table-cell" style:data-style-name="N-kr"><style:table-cell-properties fo:background-color="${BLEK}" fo:border="0.06pt solid ${BLEK_LINJE}"/></style:style>
<style:style style:name="innKr0" style:family="table-cell" style:data-style-name="N-kr0"><style:table-cell-properties fo:background-color="${BLEK}" fo:border="0.06pt solid ${BLEK_LINJE}"/></style:style>
<style:style style:name="innPst" style:family="table-cell" style:data-style-name="N-pst"><style:table-cell-properties fo:background-color="${BLEK}" fo:border="0.06pt solid ${BLEK_LINJE}"/></style:style>
<style:style style:name="innDato" style:family="table-cell" style:data-style-name="N-dato"><style:table-cell-properties fo:background-color="${BLEK}" fo:border="0.06pt solid ${BLEK_LINJE}"/></style:style>
<style:style style:name="kr" style:family="table-cell" style:data-style-name="N-kr"><style:table-cell-properties fo:border-bottom="0.06pt solid ${LINJE}"/></style:style>
<style:style style:name="kr0" style:family="table-cell" style:data-style-name="N-kr0"><style:table-cell-properties fo:border-bottom="0.06pt solid ${LINJE}"/></style:style>
<style:style style:name="dato" style:family="table-cell" style:data-style-name="N-dato"/>
<style:style style:name="pst" style:family="table-cell" style:data-style-name="N-pst"/>
<style:style style:name="sum" style:family="table-cell" style:data-style-name="N-kr0"><style:table-cell-properties fo:border-top="0.06pt solid ${BLEKK}"/><style:text-properties fo:font-weight="bold"/></style:style>
<style:style style:name="sumTekst" style:family="table-cell"><style:table-cell-properties fo:border-top="0.06pt solid ${BLEKK}"/><style:text-properties fo:font-weight="bold"/></style:style>
<style:style style:name="totalt" style:family="table-cell" style:data-style-name="N-kr"><style:table-cell-properties fo:background-color="${GULL}" fo:padding="0.1cm"/><style:text-properties style:font-name="Sora" fo:font-size="12pt" fo:font-weight="600" fo:color="${BLEKK}"/></style:style>
<style:style style:name="totaltTekst" style:family="table-cell"><style:table-cell-properties fo:background-color="${GULL}" fo:padding="0.1cm"/><style:text-properties style:font-name="Sora" fo:font-size="12pt" fo:font-weight="600" fo:color="${BLEKK}"/></style:style>
<style:style style:name="overskudd" style:family="table-cell" style:data-style-name="N-kr0"><style:table-cell-properties fo:background-color="${BLEK}" fo:border-top="0.06pt solid ${GULL}"/><style:text-properties fo:font-weight="bold"/></style:style>
<style:style style:name="overskuddTekst" style:family="table-cell"><style:table-cell-properties fo:background-color="${BLEK}" fo:border-top="0.06pt solid ${GULL}"/><style:text-properties fo:font-weight="bold"/></style:style>`;

const ODS_STILER = `
<style:default-style style:family="table-cell"><style:paragraph-properties style:tab-stop-distance="1.25cm"/><style:text-properties style:font-name="IBM Plex Sans" fo:font-size="10pt" fo:color="${BLEKK}" fo:language="nb" fo:country="NO"/></style:default-style>
<style:style style:name="Default" style:family="table-cell"/>`;

const odsSide = (liggende: boolean, bunntekst: string) => ({
  sideStiler: `<style:page-layout style:name="Side"><style:page-layout-properties fo:page-width="${liggende ? '29.7cm' : '21cm'}" fo:page-height="${liggende ? '21cm' : '29.7cm'}" style:print-orientation="${liggende ? 'landscape' : 'portrait'}" fo:margin="1.5cm" style:scale-to-X="1" style:scale-to-Y="0"/></style:page-layout>`,
  master: `<style:master-page style:name="Standard" style:page-layout-name="Side"><style:header style:display="false"/><style:footer><text:p text:style-name="Default">${esc(bunntekst)}</text:p></style:footer></style:master-page>`,
});

function odsCelle(c: Celle): string {
  if (c === null || c === '') return '<table:table-cell/>';
  const o = typeof c === 'object' ? c : { v: c };
  const stil = o.s ? ` table:style-name="${o.s}"` : '';
  // Uten lagret resultat: motoren regner ut formelen når fila åpnes.
  if (o.f) return `<table:table-cell${stil} table:formula="of:${esc(o.f)}"/>`;
  if (o.v === undefined || o.v === '') return `<table:table-cell${stil}/>`;
  if (o.t === 'prosent') return `<table:table-cell${stil} office:value-type="percentage" office:value="${o.v}"><text:p>${Math.round(Number(o.v) * 100)} %</text:p></table:table-cell>`;
  if (o.t === 'dato') return `<table:table-cell${stil} office:value-type="date" office:date-value="${o.v}"><text:p>${esc(o.v)}</text:p></table:table-cell>`;
  if (typeof o.v === 'number') return `<table:table-cell${stil} office:value-type="float" office:value="${o.v}"><text:p>${o.v}</text:p></table:table-cell>`;
  return `<table:table-cell${stil} office:value-type="string"><text:p>${esc(o.v)}</text:p></table:table-cell>`;
}

interface Ark { navn: string; bredder: number[]; rader: Celle[][]; høye?: number[] }

function regneark(tittel: string, ark: Ark[], o: { liggende?: boolean; bunntekst: string }): Buffer {
  const kolStil = (a: number, i: number) => `k${a}_${i}`;
  const kolonner = ark.flatMap((a, ai) => a.bredder.map((b, i) => `<style:style style:name="${kolStil(ai, i)}" style:family="table-column"><style:table-column-properties style:column-width="${b}cm"/></style:style>`)).join('');
  const tabeller = ark.map((a, ai) => `<table:table table:name="${esc(a.navn)}" table:style-name="ta">${a.bredder.map((_, i) => `<table:table-column table:style-name="${kolStil(ai, i)}"/>`).join('')}${a.rader.map((r, ri) => `<table:table-row table:style-name="${a.høye?.includes(ri) ? 'radhoy' : 'rad'}">${r.map(odsCelle).join('') || '<table:table-cell/>'}</table:table-row>`).join('')}</table:table>`).join('');
  return odf('ods', {
    tittel,
    innhold: `<office:spreadsheet>${tabeller}</office:spreadsheet>`,
    autoStiler: kolonner + ODS_AUTO_FELLES,
    stiler: ODS_STILER,
    ...odsSide(Boolean(o.liggende), o.bunntekst),
  });
}

/** Faktura med varelinjer, MVA per linje (25, 15 eller 12 %), sum og KID. Rad- og kolonnenumrene står i formlene. */
export function faktura(): Buffer {
  const linjer: Celle[][] = [];
  const eksempel: [string, number, number, number][] = [
    ['Arbeid (timer)', 8, 850, 0.25],
    ['Materialer', 1, 1200, 0.25],
    ['Servering', 1, 500, 0.15],
  ];
  // Varelinjene står i rad 14–21 (8 linjer).
  for (let i = 0; i < 8; i++) {
    const r = 14 + i;
    const e = eksempel[i];
    linjer.push([
      { v: e?.[0] ?? '', s: 'inn' },
      { v: e?.[1] ?? '', s: 'inn' },
      { v: e?.[2] ?? '', s: 'innKr' },
      { v: e?.[3] ?? '', s: 'innPst', t: 'prosent' },
      { f: `=IF(OR([.B${r}]="";[.C${r}]="");"";[.B${r}]*[.C${r}])`, s: 'kr' },
      { f: `=IF([.E${r}]="";"";[.E${r}]*[.D${r}])`, s: 'kr' },
    ]);
  }
  const rader: Celle[][] = [
    /* 1 */ [{ v: 'FAKTURA', s: 'over' }, null, null, null, { v: 'Fakturanr.', s: 'etikett' }, { v: 1001, s: 'inn' }],
    /* 2 */ [{ v: 'Ditt firma AS', s: 'tittel' }, null, null, null, { v: 'Fakturadato', s: 'etikett' }, { v: '', s: 'innDato' }],
    /* 3 */ [{ v: 'Gateadresse 1', s: 'inn' }, null, null, null, { v: 'Forfallsdato', s: 'etikett' }, { f: '=IF([.F2]="";"";[.F2]+[.F4])', s: 'dato' }],
    /* 4 */ [{ v: '0150 Oslo', s: 'inn' }, null, null, null, { v: 'Betalingsfrist (dager)', s: 'etikett' }, { v: 14, s: 'inn' }],
    /* 5 */ [{ v: 'Org.nr. 999 999 999 MVA', s: 'inn' }, null, null, null, { v: 'Kundenr.', s: 'etikett' }, { v: '', s: 'inn' }],
    /* 6 */ [{ v: 'post@eksempel.no · 400 00 000', s: 'inn' }, null, null, null, { v: 'Deres ref.', s: 'etikett' }, { v: '', s: 'inn' }],
    /* 7 */ [],
    /* 8 */ [{ v: 'FAKTURA TIL', s: 'over' }],
    /* 9 */ [{ v: 'Kundens navn', s: 'inn' }],
    /* 10 */ [{ v: 'Adresse', s: 'inn' }],
    /* 11 */ [{ v: 'Postnr. og sted', s: 'inn' }],
    /* 12 */ [],
    /* 13 */ [{ v: 'Beskrivelse', s: 'hode' }, { v: 'Antall', s: 'hodeH' }, { v: 'Pris eks. mva', s: 'hodeH' }, { v: 'MVA-sats', s: 'hodeH' }, { v: 'Sum eks. mva', s: 'hodeH' }, { v: 'MVA', s: 'hodeH' }],
    /* 14–21 */ ...linjer,
    /* 22 */ [],
    /* 23 */ [null, null, null, null, { v: 'Sum eks. mva', s: 'etikett' }, { f: '=SUM([.E14:.E21])', s: 'kr' }],
    /* 24 */ [null, null, null, null, { v: 'MVA 25 %', s: 'etikett' }, { f: '=SUMIF([.D14:.D21];0.25;[.F14:.F21])', s: 'kr' }],
    /* 25 */ [null, null, null, null, { v: 'MVA 15 %', s: 'etikett' }, { f: '=SUMIF([.D14:.D21];0.15;[.F14:.F21])', s: 'kr' }],
    /* 26 */ [null, null, null, null, { v: 'MVA 12 %', s: 'etikett' }, { f: '=SUMIF([.D14:.D21];0.12;[.F14:.F21])', s: 'kr' }],
    /* 27 */ [null, null, null, null, { v: 'Å betale', s: 'totaltTekst' }, { f: '=[.F23]+SUM([.F14:.F21])', s: 'totalt' }],
    /* 28 */ [],
    /* 29 */ [{ v: 'BETALING', s: 'over' }],
    /* 30 */ [{ v: 'Kontonummer', s: 'etikett' }, null, { v: 'KID', s: 'etikett' }, null, { v: 'Forfallsdato', s: 'etikett' }, { v: 'Beløp', s: 'etikett' }],
    /* 31 */ [{ v: '1234 56 78903', s: 'inn' }, null, { v: '', s: 'inn' }, null, { f: '=[.F3]', s: 'dato' }, { f: '=[.F27]', s: 'kr' }],
    /* 32 */ [{ v: 'Bruk KID når du betaler. Uten KID: merk betalingen med fakturanummeret.', s: 'dempet' }],
    /* 33 */ [{ v: 'Ved for sen betaling kan det kreves forsinkelsesrente etter forsinkelsesrenteloven.', s: 'dempet' }],
  ];
  return regneark('Faktura', [{ navn: 'Faktura', bredder: [6.2, 1.6, 2.6, 1.8, 2.8, 2.6], rader, høye: [1] }], { bunntekst: 'Faktura' });
}

export const MÅNEDER = ['Jan', 'Feb', 'Mar', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Des'];
const KOL = 'BCDEFGHIJKLM'.split('');

/** Husholdningsbudsjett: kategorier nedover, måneder bortover, sum og snitt per kategori, og hva som er til overs. */
export function husholdningsbudsjett(): Buffer {
  const rader: Celle[][] = [];
  const rad = (r: Celle[]) => rader.push(r) && rader.length; // gir radnummeret (1-basert)
  rad([{ v: 'BUDSJETT FOR HUSHOLDNINGEN', s: 'over' }]);
  rad([{ v: 'Budsjett 2027', s: 'tittel' }]);
  rad([{ v: 'Gule felt fyller du inn. Eksempeltallene kan skrives over. Summene regnes ut av seg selv.', s: 'dempet' }]);
  rad([]);
  const hode: Celle[] = [{ v: 'Kategori', s: 'hode' }, ...MÅNEDER.map((m) => ({ v: m, s: 'hodeH' })), { v: 'Sum år', s: 'hodeH' }, { v: 'Snitt/mnd', s: 'hodeH' }];

  const seksjon = (navn: string, poster: [string, number][]) => {
    rad([{ v: navn, s: 'seksjon' }]);
    rad(hode);
    const fra = rader.length + 1;
    for (const [post, beløp] of poster) {
      const r = rader.length + 1;
      rad([post, ...MÅNEDER.map(() => ({ v: beløp, s: 'innKr0' })), { f: `=SUM([.B${r}:.M${r}])`, s: 'kr0' }, { f: `=[.N${r}]/12`, s: 'kr0' }]);
    }
    const til = rader.length;
    const r = rader.length + 1;
    rad([{ v: `Sum ${navn.toLowerCase()}`, s: 'sumTekst' }, ...KOL.map((k) => ({ f: `=SUM([.${k}${fra}:.${k}${til}])`, s: 'sum' })), { f: `=SUM([.N${fra}:.N${til}])`, s: 'sum' }, { f: `=[.N${r}]/12`, s: 'sum' }]);
    rad([]);
    return r;
  };

  const inn = seksjon('Inntekter', [['Lønn etter skatt', 38000], ['Barnetrygd', 1766], ['Andre inntekter', 0]]);
  const fast = seksjon('Faste utgifter', [
    ['Husleie eller lån', 14500], ['Strøm og nettleie', 1500], ['Kommunale avgifter', 900], ['Forsikringer', 1100],
    ['Mobil og internett', 900], ['Abonnementer', 400], ['Barnehage og SFO', 0], ['Transport', 1200],
  ]);
  const vari = seksjon('Variable utgifter', [['Mat og husholdning', 7000], ['Klær og sko', 1000], ['Fritid og ferie', 1500], ['Helse', 300], ['Gaver og annet', 500]]);
  const spar = seksjon('Sparing', [['Bufferkonto', 2000], ['BSU', 2292], ['Fond', 1000]]);

  const r = rader.length + 1;
  rad([
    { v: 'Til overs', s: 'overskuddTekst' },
    ...KOL.map((k) => ({ f: `=[.${k}${inn}]-[.${k}${fast}]-[.${k}${vari}]-[.${k}${spar}]`, s: 'overskudd' })),
    { f: `=SUM([.B${r}:.M${r}])`, s: 'overskudd' },
    { f: `=[.N${r}]/12`, s: 'overskudd' },
  ]);

  const oversikt: Celle[][] = [
    [{ v: 'OVERSIKT', s: 'over' }],
    [{ v: 'Året samlet', s: 'tittel' }],
    [],
    [{ v: 'Hva', s: 'hode' }, { v: 'Sum år', s: 'hodeH' }, { v: 'Andel av inntekt', s: 'hodeH' }],
    ['Inntekter', { f: `=[$Budsjett.N${inn}]`, s: 'kr0' }, { v: 1, s: 'pst', t: 'prosent' }],
    ['Faste utgifter', { f: `=[$Budsjett.N${fast}]`, s: 'kr0' }, { f: `=IF([.B5]=0;0;[.B6]/[.B5])`, s: 'pst' }],
    ['Variable utgifter', { f: `=[$Budsjett.N${vari}]`, s: 'kr0' }, { f: `=IF([.B5]=0;0;[.B7]/[.B5])`, s: 'pst' }],
    ['Sparing', { f: `=[$Budsjett.N${spar}]`, s: 'kr0' }, { f: `=IF([.B5]=0;0;[.B8]/[.B5])`, s: 'pst' }],
    [{ v: 'Til overs', s: 'overskuddTekst' }, { f: `=[$Budsjett.N${r}]`, s: 'overskudd' }, { f: `=IF([.B5]=0;0;[.B9]/[.B5])`, s: 'pst' }],
  ];
  return regneark('Husholdningsbudsjett', [
    { navn: 'Budsjett', bredder: [5, ...MÅNEDER.map(() => 1.9), 2.3, 2.1], rader, høye: [1] },
    { navn: 'Oversikt', bredder: [5, 3, 3], rader: oversikt, høye: [1] },
  ], { liggende: true, bunntekst: 'Husholdningsbudsjett' });
}

// ---------------------------------------------------------------- bildene i startvinduet (SVG → WebP)

const BG = '#FFFFFF';
const linjer = (x: number, y: number, bredder: number[], farge = '#D9D6CC', høyde = 5, gap = 11) =>
  bredder.map((b, i) => `<rect x="${x}" y="${y + i * gap}" width="${b}" height="${høyde}" rx="2.5" fill="${farge}"/>`).join('');
const side = (innhold: string, b = 300, hh = 424) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${b}" height="${hh}" viewBox="0 0 ${b} ${hh}"><rect width="${b}" height="${hh}" fill="${BG}"/>${innhold}</svg>`;

const SVG_FAKTURA = side(`
<rect x="24" y="28" width="46" height="5" rx="2.5" fill="${GULL}"/>
<rect x="24" y="40" width="120" height="14" rx="3" fill="${BLEKK}"/>
${linjer(24, 64, [90, 70, 80])}
${[0, 1, 2, 3].map((i) => `<rect x="190" y="${30 + i * 14}" width="40" height="5" rx="2.5" fill="#C9C6BC"/><rect x="236" y="${28 + i * 14}" width="40" height="9" rx="2" fill="${BLEK}" stroke="${BLEK_LINJE}"/>`).join('')}
<rect x="24" y="108" width="40" height="5" rx="2.5" fill="${GULL}"/>
${linjer(24, 120, [100, 80, 70])}
<rect x="24" y="166" width="252" height="14" fill="${BLEKK}"/>
${[0, 1, 2].map((i) => `<rect x="30" y="${190 + i * 16}" width="${[96, 70, 60][i]}" height="5" rx="2.5" fill="#BDBAB0"/><rect x="226" y="${190 + i * 16}" width="44" height="5" rx="2.5" fill="#BDBAB0"/>`).join('')}
${[0, 1, 2, 3, 4].map((i) => `<rect x="24" y="${184 + i * 16 + 13}" width="252" height="1" fill="${LINJE}"/>`).join('')}
${[0, 1, 2].map((i) => `<rect x="176" y="${280 + i * 13}" width="46" height="5" rx="2.5" fill="#C9C6BC"/><rect x="232" y="${280 + i * 13}" width="44" height="5" rx="2.5" fill="#BDBAB0"/>`).join('')}
<rect x="170" y="322" width="106" height="20" rx="3" fill="${GULL}"/>
<rect x="24" y="364" width="50" height="5" rx="2.5" fill="${GULL}"/>
<rect x="24" y="376" width="80" height="12" rx="2" fill="${BLEK}" stroke="${BLEK_LINJE}"/>
<rect x="112" y="376" width="96" height="12" rx="2" fill="${BLEK}" stroke="${BLEK_LINJE}"/>`);

const SVG_BUDSJETT = side(`
<rect x="18" y="24" width="70" height="5" rx="2.5" fill="${GULL}"/>
<rect x="18" y="36" width="120" height="14" rx="3" fill="${BLEKK}"/>
${[0, 1, 2, 3].map((s) => {
    const y = 66 + s * 82;
    const n = [3, 5, 4, 3][s]!;
    return `<rect x="18" y="${y}" width="64" height="7" rx="2" fill="${BLEKK}"/><rect x="18" y="${y + 10}" width="264" height="1" fill="${GULL}"/>
<rect x="18" y="${y + 14}" width="264" height="9" fill="${BLEKK}"/>
${Array.from({ length: n }, (_, i) => `<rect x="18" y="${y + 27 + i * 9}" width="44" height="4" rx="2" fill="#BDBAB0"/>${Array.from({ length: 12 }, (_, k) => `<rect x="${68 + k * 15}" y="${y + 26 + i * 9}" width="13" height="6" fill="${BLEK}" stroke="${BLEK_LINJE}" stroke-width="0.6"/>`).join('')}<rect x="252" y="${y + 27 + i * 9}" width="28" height="4" rx="2" fill="#BDBAB0"/>`).join('')}`;
  }).join('')}
<rect x="18" y="396" width="264" height="14" fill="${BLEK}" stroke="${GULL}" stroke-width="0.8"/>
${Array.from({ length: 12 }, (_, k) => `<rect x="${70 + k * 15}" y="${401}" width="10" height="4" rx="2" fill="${GULL}"/>`).join('')}`, 300, 424);

const SVG_MØTE = side(`
<rect x="28" y="30" width="62" height="5" rx="2.5" fill="${GULL}"/>
<rect x="28" y="42" width="150" height="16" rx="3" fill="${BLEKK}"/>
${[0, 1, 2].map((r) => [0, 1].map((k) => `<rect x="${28 + k * 124}" y="${72 + r * 22}" width="120" height="19" fill="${BLEK}" stroke="${BLEK_LINJE}"/><rect x="${33 + k * 124}" y="${76 + r * 22}" width="30" height="3" rx="1.5" fill="#BDBAB0"/>`).join('')).join('')}
<rect x="28" y="150" width="50" height="8" rx="2" fill="${BLEKK}"/><rect x="28" y="161" width="244" height="1" fill="${GULL}"/>
${[0, 1, 2, 3].map((i) => `<rect x="28" y="${172 + i * 16}" width="22" height="5" rx="2.5" fill="${GULL}"/><rect x="60" y="${172 + i * 16}" width="${[90, 70, 100, 60][i]}" height="5" rx="2.5" fill="#BDBAB0"/><rect x="170" y="${172 + i * 16}" width="${[80, 60, 90, 50][i]}" height="5" rx="2.5" fill="#D9D6CC"/><rect x="28" y="${183 + i * 16}" width="244" height="1" fill="${LINJE}"/>`).join('')}
<rect x="28" y="248" width="70" height="8" rx="2" fill="${BLEKK}"/><rect x="28" y="259" width="244" height="1" fill="${GULL}"/>
${[0, 1, 2].map((i) => `<rect x="28" y="${270 + i * 16}" width="${[110, 90, 120][i]}" height="5" rx="2.5" fill="#BDBAB0"/><rect x="150" y="${270 + i * 16}" width="40" height="5" rx="2.5" fill="#D9D6CC"/><rect x="204" y="${270 + i * 16}" width="36" height="5" rx="2.5" fill="#D9D6CC"/><rect x="28" y="${281 + i * 16}" width="244" height="1" fill="${LINJE}"/>`).join('')}
<rect x="28" y="336" width="60" height="8" rx="2" fill="${BLEKK}"/><rect x="28" y="347" width="244" height="1" fill="${GULL}"/>
<rect x="28" y="396" width="100" height="1" fill="${BLEKK}"/>`);

const SVG_LEIE = side(`
<rect x="24" y="22" width="252" height="34" fill="${BLEK}"/><rect x="24" y="22" width="5" height="34" fill="${GULL}"/>
<rect x="36" y="31" width="120" height="5" rx="2.5" fill="${BLEKK}"/>
${linjer(36, 41, [210], '#C9C6BC', 4)}
<rect x="24" y="70" width="90" height="5" rx="2.5" fill="${GULL}"/>
<rect x="24" y="82" width="160" height="16" rx="3" fill="${BLEKK}"/>
${[0, 1, 2, 3, 4].map((s) => {
    const y = 114 + s * 56;
    return `<rect x="24" y="${y}" width="${[60, 70, 90, 80, 64][s]}" height="7" rx="2" fill="${BLEKK}"/><rect x="24" y="${y + 10}" width="252" height="1" fill="${GULL}"/>
${[0, 1].map((r) => [0, 1].map((k) => `<rect x="${24 + k * 127}" y="${y + 15 + r * 18}" width="125" height="16" fill="${BLEK}" stroke="${BLEK_LINJE}"/>`).join('')).join('')}`;
  }).join('')}
<rect x="24" y="398" width="100" height="1" fill="${BLEKK}"/><rect x="176" y="398" width="100" height="1" fill="${BLEKK}"/>`);

export const NORSKE_MALER: NorskMal[] = [
  { id: 'regneark-faktura', slag: 'regneark', navn: 'Faktura', beskrivelse: 'Faktura med MVA, KID og forfallsdato. Summene regnes ut.', ext: 'ods', gruppe: GRUPPE, lag: faktura, svg: SVG_FAKTURA },
  { id: 'regneark-husholdningsbudsjett', slag: 'regneark', navn: 'Husholdningsbudsjett', beskrivelse: 'Alle måneder, kategorier, summer og hva som er til overs', ext: 'ods', gruppe: GRUPPE, lag: husholdningsbudsjett, svg: SVG_BUDSJETT },
  { id: 'dokument-motereferat', slag: 'dokument', navn: 'Møtereferat', beskrivelse: 'Til stede, saker med vedtak, oppfølging og neste møte', ext: 'odt', gruppe: GRUPPE, lag: møtereferat, svg: SVG_MØTE },
  { id: 'dokument-husleiekontrakt', slag: 'dokument', navn: 'Husleiekontrakt (mal)', beskrivelse: 'Mal – ikke juridisk rådgivning. Partene, leie, depositum og oppsigelse.', ext: 'odt', gruppe: GRUPPE, lag: husleiekontrakt, svg: SVG_LEIE },
];

const bilder = new Map<string, Promise<Buffer>>();
/** Bildet av første side (WebP). Lages én gang per oppstart. */
export function norskBilde(m: NorskMal): Promise<Buffer> {
  let b = bilder.get(m.id);
  if (!b) {
    b = sharp(Buffer.from(m.svg)).webp({ quality: 82 }).toBuffer();
    b.catch(() => bilder.delete(m.id));
    bilder.set(m.id, b);
  }
  return b;
}
