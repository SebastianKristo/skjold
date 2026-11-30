#!/usr/bin/env node
// Lager malgalleriet i Skjold Kontor (startvinduet: «Maler») med redigeringsmotoren, og skriver
// drive/server/src/kontor/galleri.ts. Motoren må kjøre (f.eks. docker compose -f kontor/docker-compose.yml up -d).
//
//   node kontor/maler/lag-galleri.mjs [http://127.0.0.1:9980]
//
// Kildene står her i fila: dokumentene som HTML, regnearkene som flat ODS og presentasjonene som flat ODP. Motoren
// gjør dem om til ekte .docx, .xlsx og .pptx (/cool/convert-to, språk nb-NO) og lager et bilde av første side
// (/cool/convert-to/png). Bildet gjøres mindre med sharp (fra drive/server/node_modules). Ikke rediger galleri.ts for hånd.
import { writeFileSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HER = dirname(fileURLToPath(import.meta.url));
const ROT = join(HER, '..', '..');
const MOTOR = process.argv[2] || 'http://127.0.0.1:9980';
const sharp = createRequire(join(ROT, 'drive/server/package.json'))('sharp');

const GULL = '#b3832a';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- dokumentene (HTML → .docx) ----------
const side = (innhold, ekstra = '') => `<!doctype html><html lang="nb"><head><meta charset="utf-8"><style>
body{font-family:Carlito,Calibri,sans-serif;font-size:11pt;color:#1b1b1a}
h1{font-family:Carlito,sans-serif;font-size:26pt;color:${GULL};margin:0 0 4pt}
h2{font-family:Carlito,sans-serif;font-size:14pt;color:#1b1b1a;border-bottom:1pt solid ${GULL};padding-bottom:2pt;margin:14pt 0 6pt}
p{margin:0 0 6pt;line-height:1.35}.dempet{color:#6b6b66}
td,th{font-size:10pt;padding:4pt;vertical-align:top}${ekstra}
</style></head><body>${innhold}</body></html>`;

function kalender(år, måned) {
  const navn = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'][måned];
  const først = (new Date(år, måned, 1).getDay() + 6) % 7;
  const dager = new Date(år, måned + 1, 0).getDate();
  const celler = Array.from({ length: Math.ceil((først + dager) / 7) * 7 }, (_, i) => (i >= først && i < først + dager ? i - først + 1 : ''));
  const rader = [];
  for (let i = 0; i < celler.length; i += 7) rader.push(`<tr>${celler.slice(i, i + 7).map((d) => `<td style="height:62pt;width:14%;border:0.75pt solid #d6d3c9"><b>${d}</b></td>`).join('')}</tr>`);
  return `<h1 style="text-transform:capitalize">${navn} ${år}</h1><p class="dempet">Skriv avtaler, bursdager og frister rett i rutene.</p>
<table style="width:100%;border-collapse:collapse"><tr>${['Man', 'Tir', 'Ons', 'Tor', 'Fre', 'Lør', 'Søn'].map((d) => `<th style="background:${GULL};color:#fff;border:0.75pt solid ${GULL}">${d}</th>`).join('')}</tr>${rader.join('')}</table>`;
}

const DOKUMENTER = [
  { id: 'velkommen', navn: 'Velkommen til Skjold Kontor', beskrivelse: 'En kort omvisning i Dokument', html: side(`
<h1>Velkommen til Skjold Kontor</h1><p class="dempet">Dokument, Regneark og Presentasjon, på din egen server.</p>
<h2>Dette kan du gjøre</h2>
<ul><li><b>Skriv sammen.</b> Del dokumentet fra Del-knappen øverst. Alle som har det åpent, ser hverandres pekere.</li>
<li><b>Alt lagres av seg selv.</b> Hver lagring blir en versjon i Skjold Drive, så du kan gå tilbake.</li>
<li><b>Kommenter og spor endringer</b> under Se gjennom.</li>
<li><b>Åpne Word-filer.</b> .docx, .doc, .odt og .rtf åpnes og lagres i samme format.</li></ul>
<h2>Snarveier</h2>
<table style="border-collapse:collapse"><tr><td><b>⌘/Ctrl + B</b></td><td>Fet</td></tr><tr><td><b>⌘/Ctrl + K</b></td><td>Lenke</td></tr>
<tr><td><b>⌘/Ctrl + Alt + M</b></td><td>Ny kommentar</td></tr><tr><td><b>⌘/Ctrl + P</b></td><td>Skriv ut eller lag PDF</td></tr></table>
<p class="dempet" style="margin-top:14pt">Slett denne teksten og begynn å skrive.</p>`) },
  { id: 'notater', navn: 'Notater', beskrivelse: 'Møtenotat med punkter og oppgaver', html: side(`
<h1>Notater</h1><p class="dempet">Dato: 30.11.2026 · Sted: · Til stede:</p>
<h2>Agenda</h2><ol><li>Status siden sist</li><li>Saker</li><li>Eventuelt</li></ol>
<h2>Notater</h2><p>Skriv her.</p>
<h2>Oppgaver</h2><table style="width:100%;border-collapse:collapse"><tr><th style="text-align:left;border-bottom:1pt solid ${GULL}">Hva</th><th style="text-align:left;border-bottom:1pt solid ${GULL}">Hvem</th><th style="text-align:left;border-bottom:1pt solid ${GULL}">Frist</th></tr>
<tr><td>☐ </td><td></td><td></td></tr><tr><td>☐ </td><td></td><td></td></tr><tr><td>☐ </td><td></td><td></td></tr></table>`) },
  { id: 'kalender', navn: 'Kalender', beskrivelse: 'Månedskalender for utskrift', html: side(kalender(2026, 11)) },
  { id: 'cv', navn: 'CV', beskrivelse: 'Enkel og ryddig CV', html: side(`
<h1>Kari Nordmann</h1><p class="dempet">Rådgiver · kari@eksempel.no · 400 00 000 · Oslo</p>
<h2>Profil</h2><p>To–tre setninger om hvem du er, hva du er god på og hva du ser etter.</p>
<h2>Erfaring</h2><p><b>Rådgiver</b>, Firma AS <span class="dempet">2022–i dag</span></p><ul><li>Det viktigste du fikk til.</li><li>Ansvar og resultater.</li></ul>
<p><b>Konsulent</b>, Annet firma AS <span class="dempet">2018–2022</span></p><ul><li>Prosjekter og verktøy.</li></ul>
<h2>Utdanning</h2><p><b>Master i økonomi</b>, Universitetet <span class="dempet">2016–2018</span></p>
<h2>Språk og ferdigheter</h2><p>Norsk (morsmål), engelsk (flytende). Regneark, presentasjoner, prosjektledelse.</p>`) },
  { id: 'soknad', navn: 'Søknadsbrev', beskrivelse: 'Brev med avsender, mottaker og dato', html: side(`
<p>Kari Nordmann<br>Gateveien 1<br>0150 Oslo<br>kari@eksempel.no</p><p>&nbsp;</p>
<p>Firma AS<br>v/ Ola Nordmann<br>Postboks 1<br>0101 Oslo</p><p style="text-align:right">Oslo, 30. november 2026</p>
<h2 style="border:0">Søknad på stillingen som rådgiver</h2>
<p>Jeg viser til utlysningen på … og søker med dette på stillingen som rådgiver.</p>
<p>Fortell kort hvorfor du søker, hva du kan bidra med, og trekk fram én eller to ting fra erfaringen din som passer stillingen.</p>
<p>Jeg ser fram til å høre fra dere, og stiller gjerne til intervju.</p><p>&nbsp;</p><p>Med vennlig hilsen</p><p>&nbsp;</p><p>Kari Nordmann</p>`) },
];

// ---------- regnearkene (flat ODS → .xlsx) ----------
// En celle er en tekst, et tall, {f: '=SUM(...)'} (formel med OpenFormula-referanser) eller {t, s} med stil.
function fods(ark) {
  const celle = (c) => {
    if (c === null || c === undefined || c === '') return '<table:table-cell/>';
    const o = typeof c === 'object' ? c : { v: c };
    const stil = o.s ? ` table:style-name="${o.s}"` : '';
    // Uten lagret resultat: da regner LibreOffice ut formelen når fila leses, og .xlsx-en får riktige tall.
    if (o.f) return `<table:table-cell${stil} table:formula="of:${esc(o.f)}"/>`;
    if (typeof o.v === 'number') return `<table:table-cell${stil} office:value-type="float" office:value="${o.v}"><text:p>${o.v}</text:p></table:table-cell>`;
    return `<table:table-cell${stil} office:value-type="string"><text:p>${esc(o.v)}</text:p></table:table-cell>`;
  };
  const tabeller = ark.map((a) => `<table:table table:name="${esc(a.navn)}">${a.bredder.map((b, i) => `<table:table-column table:style-name="k${i}_${a.navn.length}"/>`).join('')}${a.rader.map((r) => `<table:table-row>${r.map(celle).join('')}</table:table-row>`).join('')}</table:table>`).join('');
  const kolonner = ark.flatMap((a) => a.bredder.map((b, i) => `<style:style style:name="k${i}_${a.navn.length}" style:family="table-column"><style:table-column-properties style:column-width="${b}cm"/></style:style>`)).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<office:document xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0" xmlns:of="urn:oasis:names:tc:opendocument:xmlns:of:1.2" office:version="1.3" office:mimetype="application/vnd.oasis.opendocument.spreadsheet">
<office:automatic-styles>${kolonner}
<number:number-style style:name="kr"><number:number number:decimal-places="0" number:min-integer-digits="1" number:grouping="true"/><number:text> kr</number:text></number:number-style>
<style:style style:name="tittel" style:family="table-cell"><style:text-properties fo:font-size="18pt" fo:font-weight="bold" fo:color="${GULL}"/></style:style>
<style:style style:name="hode" style:family="table-cell"><style:table-cell-properties fo:background-color="${GULL}"/><style:text-properties fo:font-weight="bold" fo:color="#ffffff"/></style:style>
<style:style style:name="sum" style:family="table-cell" style:data-style-name="kr"><style:table-cell-properties fo:border-top="0.75pt solid #1b1b1a"/><style:text-properties fo:font-weight="bold"/></style:style>
<style:style style:name="sumtekst" style:family="table-cell"><style:table-cell-properties fo:border-top="0.75pt solid #1b1b1a"/><style:text-properties fo:font-weight="bold"/></style:style>
<style:style style:name="kr" style:family="table-cell" style:data-style-name="kr"/>
<style:style style:name="dempet" style:family="table-cell"><style:text-properties fo:color="#6b6b66"/></style:style>
</office:automatic-styles><office:body><office:spreadsheet>${tabeller}</office:spreadsheet></office:body></office:document>`;
}

const kr = (v) => ({ v, s: 'kr' });
const REGNEARK = [
  { id: 'budsjett', navn: 'Budsjett', beskrivelse: 'Inntekter og utgifter per måned', fods: fods([{ navn: 'Budsjett', bredder: [6, 3.5, 3.5, 3.5], rader: [
    [{ v: 'Budsjett 2027', s: 'tittel' }], [{ v: 'Fyll inn de gule tallene. Summene regnes ut av seg selv.', s: 'dempet' }], [],
    [{ v: 'Inntekter', s: 'hode' }, { v: 'Januar', s: 'hode' }, { v: 'Februar', s: 'hode' }, { v: 'Mars', s: 'hode' }],
    ['Lønn', kr(42000), kr(42000), kr(42000)], ['Annet', kr(0), kr(1500), kr(0)],
    [{ v: 'Sum inntekter', s: 'sumtekst' }, { f: '=SUM([.B5:.B6])', s: 'sum' }, { f: '=SUM([.C5:.C6])', s: 'sum' }, { f: '=SUM([.D5:.D6])', s: 'sum' }], [],
    [{ v: 'Utgifter', s: 'hode' }, { v: 'Januar', s: 'hode' }, { v: 'Februar', s: 'hode' }, { v: 'Mars', s: 'hode' }],
    ['Bolig', kr(14500), kr(14500), kr(14500)], ['Mat', kr(6000), kr(6000), kr(6000)], ['Transport', kr(1200), kr(1200), kr(1200)],
    ['Strøm', kr(1400), kr(1600), kr(1300)], ['Sparing', kr(5000), kr(5000), kr(5000)], ['Annet', kr(3000), kr(3000), kr(3000)],
    [{ v: 'Sum utgifter', s: 'sumtekst' }, { f: '=SUM([.B10:.B15])', s: 'sum' }, { f: '=SUM([.C10:.C15])', s: 'sum' }, { f: '=SUM([.D10:.D15])', s: 'sum' }], [],
    [{ v: 'Til overs', s: 'sumtekst' }, { f: '=[.B7]-[.B16]', s: 'sum' }, { f: '=[.C7]-[.C16]', s: 'sum' }, { f: '=[.D7]-[.D16]', s: 'sum' }],
  ] }]) },
  { id: 'timeliste', navn: 'Timeliste', beskrivelse: 'Timer per dag med ukesum', fods: fods([{ navn: 'Timeliste', bredder: [3.5, 3, 3, 3, 6], rader: [
    [{ v: 'Timeliste', s: 'tittel' }], [{ v: 'Navn:', s: 'dempet' }, '', { v: 'Uke:', s: 'dempet' }], [],
    ['Dag', 'Start', 'Slutt', 'Timer', 'Kommentar'].map((v) => ({ v, s: 'hode' })),
    ...['Mandag', 'Tirsdag', 'Onsdag', 'Torsdag', 'Fredag'].map((d, i) => [d, 8, 16, { f: `=[.C${i + 5}]-[.B${i + 5}]` }, '']),
    [{ v: 'Sum', s: 'sumtekst' }, { v: '', s: 'sumtekst' }, { v: '', s: 'sumtekst' }, { f: '=SUM([.D5:.D9])', s: 'sumtekst' }, { v: '', s: 'sumtekst' }],
  ] }]) },
  { id: 'gjoremal', navn: 'Gjøremål', beskrivelse: 'Oppgaveliste med ansvarlig, frist og status', fods: fods([{ navn: 'Gjøremål', bredder: [7, 4, 3, 3.5], rader: [
    [{ v: 'Gjøremål', s: 'tittel' }], [],
    ['Oppgave', 'Ansvarlig', 'Frist', 'Status'].map((v) => ({ v, s: 'hode' })),
    ['Bestille julegaver', 'Kari', '10.12.2026', 'Påbegynt'], ['Rydde boden', 'Ola', '15.12.2026', 'Ikke startet'], ['Sende julekort', 'Kari', '18.12.2026', 'Ferdig'],
  ] }]) },
];

// ---------- presentasjonene (flat ODP → .pptx) ----------
function fodp(lysbilder, mørk) {
  const bg = mørk ? '#0b0b0c' : '#ffffff';
  const tekst = mørk ? '#f2f2ee' : '#1b1b1a';
  const ramme = (x, y, b, h, stil, innhold) => `<draw:frame draw:style-name="${stil}" svg:x="${x}cm" svg:y="${y}cm" svg:width="${b}cm" svg:height="${h}cm"><draw:text-box>${innhold}</draw:text-box></draw:frame>`;
  const sider = lysbilder.map((l, i) => `<draw:page draw:name="Lysbilde ${i + 1}" draw:style-name="bakgrunn" draw:master-page-name="Standard">${
    l.forside
      ? ramme(2.5, 6.2, 28, 3.2, 'gr', `<text:p text:style-name="Pforside">${esc(l.tittel)}</text:p>`) + ramme(2.5, 9.6, 28, 1.6, 'gr', `<text:p text:style-name="Pundertittel">${esc(l.undertittel ?? '')}</text:p>`)
        + `<draw:rect draw:style-name="strek" svg:x="2.5cm" svg:y="5.6cm" svg:width="3cm" svg:height="0.18cm"/>`
      : ramme(2, 1.4, 30, 2.4, 'gr', `<text:p text:style-name="Ptittel">${esc(l.tittel)}</text:p>`)
        + `<draw:rect draw:style-name="strek" svg:x="2cm" svg:y="3.9cm" svg:width="2.4cm" svg:height="0.14cm"/>`
        + ramme(2, 4.8, 30, 12, 'gr', (l.punkter ?? []).map((p) => `<text:p text:style-name="Ppunkt">•  ${esc(p)}</text:p>`).join(''))
  }</draw:page>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<office:document xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:presentation="urn:oasis:names:tc:opendocument:xmlns:presentation:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.3" office:mimetype="application/vnd.oasis.opendocument.presentation">
<office:styles/><office:automatic-styles>
<style:page-layout style:name="PM1"><style:page-layout-properties fo:page-width="33.867cm" fo:page-height="19.05cm" style:print-orientation="landscape"/></style:page-layout>
<style:style style:name="bakgrunn" style:family="drawing-page"><style:drawing-page-properties draw:fill="solid" draw:fill-color="${bg}" presentation:background-visible="true"/></style:style>
<style:style style:name="gr" style:family="graphic"><style:graphic-properties draw:stroke="none" draw:fill="none" draw:textarea-vertical-align="top"/></style:style>
<style:style style:name="strek" style:family="graphic"><style:graphic-properties draw:stroke="none" draw:fill="solid" draw:fill-color="#d9a441"/></style:style>
<style:style style:name="Pforside" style:family="paragraph"><style:text-properties fo:font-family="Carlito" fo:font-size="44pt" fo:font-weight="bold" fo:color="${tekst}"/></style:style>
<style:style style:name="Pundertittel" style:family="paragraph"><style:text-properties fo:font-family="Carlito" fo:font-size="20pt" fo:color="#d9a441"/></style:style>
<style:style style:name="Ptittel" style:family="paragraph"><style:text-properties fo:font-family="Carlito" fo:font-size="32pt" fo:font-weight="bold" fo:color="${tekst}"/></style:style>
<style:style style:name="Ppunkt" style:family="paragraph"><style:paragraph-properties fo:margin-bottom="0.35cm"/><style:text-properties fo:font-family="Carlito" fo:font-size="22pt" fo:color="${tekst}"/></style:style>
</office:automatic-styles>
<office:master-styles><style:master-page style:name="Standard" style:page-layout-name="PM1" draw:style-name="bakgrunn"/></office:master-styles>
<office:body><office:presentation>${sider}</office:presentation></office:body></office:document>`;
}

const PRESENTASJONER = [
  { id: 'mork', navn: 'Mørk', beskrivelse: 'Mørke lysbilder med gull', fodp: fodp([
    { forside: true, tittel: 'Tittel på presentasjonen', undertittel: 'Navn · dato' },
    { tittel: 'Agenda', punkter: ['Bakgrunn', 'Det vi har funnet', 'Forslag', 'Neste steg'] },
    { tittel: 'Neste steg', punkter: ['Hva skal gjøres', 'Hvem gjør det', 'Når det skal være ferdig'] },
  ], true) },
  { id: 'lys', navn: 'Lys', beskrivelse: 'Rolige, lyse lysbilder', fodp: fodp([
    { forside: true, tittel: 'Tittel på presentasjonen', undertittel: 'Undertittel' },
    { tittel: 'Tre ting å huske', punkter: ['Det første', 'Det andre', 'Det tredje'] },
  ], false) },
  { id: 'prosjekt', navn: 'Prosjektstatus', beskrivelse: 'Status, risiko og veien videre', fodp: fodp([
    { forside: true, tittel: 'Prosjektstatus', undertittel: 'Uke 49 · 2026' },
    { tittel: 'Status', punkter: ['Ferdig siden sist', 'Pågår nå', 'Forsinket, og hvorfor'] },
    { tittel: 'Risiko', punkter: ['Risiko og hva vi gjør med den'] },
    { tittel: 'Veien videre', punkter: ['Milepæler', 'Beslutninger vi trenger'] },
  ], true) },
];

// ---------- motoren ----------
async function konverter(navn, data, til) {
  const fd = new FormData();
  fd.append('data', new Blob([data]), navn);
  fd.append('lang', 'nb-NO');
  const r = await fetch(`${MOTOR}/cool/convert-to/${til}`, { method: 'POST', body: fd });
  if (!r.ok) throw new Error(`${navn} → ${til}: ${r.status} ${await r.text()}`);
  return Buffer.from(await r.arrayBuffer());
}

async function forhåndsvisning(navn, fil) {
  const png = await konverter(navn, fil, 'png');
  return (await sharp(png).resize({ width: 320 }).webp({ quality: 78 }).toBuffer()).toString('base64');
}

const ut = [];
const tomme = readFileSync(join(ROT, 'drive/server/src/kontor/maler.ts'), 'utf8');
const tom = (slag) => Buffer.from(new Function(`${tomme.replace(/^export type.*$/m, '').replace(/export const malBytes[\s\S]*$/, '').replace(/export const MALER[^=]*=/, 'return')}`)()[slag].base64, 'base64');

for (const [slag, ext, tomNavn] of [['dokument', 'docx', 'Tomt dokument'], ['regneark', 'xlsx', 'Tomt regneark'], ['presentasjon', 'pptx', 'Tom presentasjon']]) {
  ut.push({ id: `${slag}-tom`, slag, navn: tomNavn, beskrivelse: '', ext, base64: null, bilde: await forhåndsvisning(`tom.${ext}`, tom(slag)) });
}
for (const d of DOKUMENTER) {
  const fil = await konverter(`${d.id}.html`, d.html, 'docx');
  ut.push({ id: `dokument-${d.id}`, slag: 'dokument', navn: d.navn, beskrivelse: d.beskrivelse, ext: 'docx', base64: fil.toString('base64'), bilde: await forhåndsvisning(`${d.id}.docx`, fil) });
}
for (const d of REGNEARK) {
  const fil = await konverter(`${d.id}.fods`, d.fods, 'xlsx');
  ut.push({ id: `regneark-${d.id}`, slag: 'regneark', navn: d.navn, beskrivelse: d.beskrivelse, ext: 'xlsx', base64: fil.toString('base64'), bilde: await forhåndsvisning(`${d.id}.xlsx`, fil) });
}
for (const d of PRESENTASJONER) {
  const fil = await konverter(`${d.id}.fodp`, d.fodp, 'pptx');
  ut.push({ id: `presentasjon-${d.id}`, slag: 'presentasjon', navn: d.navn, beskrivelse: d.beskrivelse, ext: 'pptx', base64: fil.toString('base64'), bilde: await forhåndsvisning(`${d.id}.pptx`, fil) });
}

const linjer = (s) => (s ? s.match(/.{1,120}/g).map((l) => `      '${l}'`).join(' +\n') : '      null');
const fil = join(ROT, 'drive/server/src/kontor/galleri.ts');
writeFileSync(fil, `// Malgalleriet i Skjold Kontor («Maler» i startvinduet). Laget av redigeringsmotoren med
// kontor/maler/lag-galleri.mjs (ikke rediger for hånd). \`base64: null\` er den tomme malen i maler.ts.
// \`bilde\` er første side som WebP (320 punkter bred).

import type { Slag } from './maler.js';

export interface GalleriMal { id: string; slag: Slag; navn: string; beskrivelse: string; ext: string; base64: string | null; bilde: string }

export const GALLERI: GalleriMal[] = [
${ut.map((m) => `  {\n    id: '${m.id}',\n    slag: '${m.slag}',\n    navn: '${m.navn}',\n    beskrivelse: '${m.beskrivelse}',\n    ext: '${m.ext}',\n    base64:\n${linjer(m.base64)},\n    bilde:\n${linjer(m.bilde)},\n  },\n`).join('')}];
`);
console.log(`Skrev ${fil} (${ut.length} maler)`);
