import { inflateRawSync } from 'node:zlib';

/**
 * Reserven for miniatyrer av dokumenter når Skjold Kontor (motoren) ikke svarer: les teksten ut av fila og tegn en
 * enkel «side» (SVG) med de første linjene. Virker for ODF (.odt .ods .odp), OOXML (.docx .xlsx .pptx), RTF og
 * ren tekst (.txt .md .csv). De gamle binære Office-filene (.doc .xls .ppt) har ingen reserve: der vises ikonet.
 */

export type Sideslag = 'tekst' | 'regneark' | 'presentasjon';

export interface Utdrag {
  slag: Sideslag;
  /** Avsnitt i rekkefølge. `tittel` = overskrift (tegnes større og fet). */
  linjer: { tekst: string; tittel?: boolean }[];
  /** Regneark: de første radene og kolonnene. */
  rader?: string[][];
}

const MAKS_LINJER = 60;
const MAKS_RADER = 40;
const MAKS_KOLONNER = 10;

// ---------- zip ----------

/**
 * Leser én fil ut av en zip via den sentrale katalogen (virker også når størrelsene står i en «data descriptor»
 * etter dataene, slik Word og LibreOffice ofte lagrer). Støtter lagret og deflate. Gir null når fila mangler.
 */
export function zipFil(buf: Buffer, navn: string, maks = 20 * 1024 * 1024): Buffer | null {
  // Slutten av den sentrale katalogen ligger de siste 22 (+ kommentar) bytene.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const antall = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < antall && p + 46 <= buf.length; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) return null;
    const metode = buf.readUInt16LE(p + 10);
    const pakket = buf.readUInt32LE(p + 20);
    const full = buf.readUInt32LE(p + 24);
    const nl = buf.readUInt16LE(p + 28);
    const el = buf.readUInt16LE(p + 30);
    const kl = buf.readUInt16LE(p + 32);
    const lokal = buf.readUInt32LE(p + 42);
    const filnavn = buf.subarray(p + 46, p + 46 + nl).toString('utf8');
    if (filnavn === navn) {
      if (full > maks || lokal + 30 > buf.length || buf.readUInt32LE(lokal) !== 0x04034b50) return null;
      const start = lokal + 30 + buf.readUInt16LE(lokal + 26) + buf.readUInt16LE(lokal + 28);
      const data = buf.subarray(start, start + pakket);
      if (metode === 0) return data.length === full ? Buffer.from(data) : null;
      if (metode === 8) return inflateRawSync(data, { maxOutputLength: maks });
      return null;
    }
    p += 46 + nl + el + kl;
  }
  return null;
}

/** Navnene i en zip (for å finne f.eks. det første regnearket). */
export function zipNavn(buf: Buffer): string[] {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return [];
  const ut: string[] = [];
  const antall = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < antall && p + 46 <= buf.length && buf.readUInt32LE(p) === 0x02014b50; n++) {
    const nl = buf.readUInt16LE(p + 28);
    ut.push(buf.subarray(p + 46, p + 46 + nl).toString('utf8'));
    p += 46 + nl + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return ut;
}

// ---------- XML-hjelpere ----------

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export function avXml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
    }
    return ENT[e.toLowerCase()] ?? m;
  });
}

const rydd = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/[ \t]+/g, ' ').trim();

/** ODF-tekst i ett element: mellomrom, tabulator og linjeskift blir tegn, resten av merkene fjernes. */
function odfTekst(xml: string): string {
  return rydd(avXml(
    xml
      .replace(/<text:s\b[^>]*\/>/g, ' ')
      .replace(/<text:tab\b[^>]*\/>/g, ' ')
      .replace(/<text:line-break\b[^>]*\/>/g, ' ')
      .replace(/<text:note\b[\s\S]*?<\/text:note>/g, '')
      .replace(/<[^>]+>/g, ''),
  ));
}

/** Avsnittene (text:h og text:p) i ODF-innhold, i rekkefølge. */
function odfAvsnitt(xml: string): Utdrag['linjer'] {
  const ut: Utdrag['linjer'] = [];
  for (const m of xml.matchAll(/<text:(h|p)\b([^>]*?)(\/>|>([\s\S]*?)<\/text:\1>)/g)) {
    const tekst = m[4] ? odfTekst(m[4]) : '';
    const tittel = m[1] === 'h' || /text:style-name="(Title|Tittel|Heading[^"]*)"/.test(m[2]);
    ut.push({ tekst, tittel });
    if (ut.length >= MAKS_LINJER) break;
  }
  return ut;
}

function odfRader(xml: string): string[][] {
  const tabell = xml.match(/<table:table\b[\s\S]*?<\/table:table>/)?.[0] ?? '';
  const rader: string[][] = [];
  for (const r of tabell.matchAll(/<table:table-row\b([^>]*?)(\/>|>([\s\S]*?)<\/table:table-row>)/g)) {
    const rad: string[] = [];
    for (const c of (r[3] ?? '').matchAll(/<table:(?:covered-)?table-cell\b([^>]*?)(\/>|>([\s\S]*?)<\/table:(?:covered-)?table-cell>)/g)) {
      const gjentatt = Math.min(MAKS_KOLONNER, Number(c[1].match(/table:number-columns-repeated="(\d+)"/)?.[1] ?? 1));
      const tekst = c[3] ? [...c[3].matchAll(/<text:p\b[^>]*>([\s\S]*?)<\/text:p>/g)].map((p) => odfTekst(p[1])).join(' ') : '';
      for (let i = 0; i < gjentatt && rad.length < MAKS_KOLONNER; i++) rad.push(tekst);
      if (rad.length >= MAKS_KOLONNER) break;
    }
    const gjentatt = Math.min(MAKS_RADER, Number(r[1].match(/table:number-rows-repeated="(\d+)"/)?.[1] ?? 1));
    for (let i = 0; i < gjentatt && rader.length < MAKS_RADER; i++) rader.push(rad);
    if (rader.length >= MAKS_RADER) break;
  }
  return trimRader(rader);
}

/** Fjern tomme rader og kolonner på slutten (ODS gjentar tomme celler til kanten av arket). */
function trimRader(rader: string[][]): string[][] {
  while (rader.length && rader[rader.length - 1].every((c) => !c)) rader.pop();
  const bredde = rader.reduce((b, r) => {
    let n = r.length;
    while (n > 0 && !r[n - 1]) n--;
    return Math.max(b, n);
  }, 0);
  return rader.map((r) => Array.from({ length: bredde }, (_, i) => r[i] ?? ''));
}

// Noen eksportører bruker andre navneromsprefikser enn Word og PowerPoint.
function officeXml(xml: string) {
  const prefiks: Record<string, string> = {
    wordprocessingml: 'w', drawingml: 'a', presentationml: 'p',
  };
  const navn = new Map<string, string>();
  for (const m of xml.slice(0, 32768).matchAll(/xmlns:([\w.-]+)=["'][^"']*\/(wordprocessingml|drawingml|presentationml)\/(?:2006\/)?main["']/g)) {
    if (m[1] !== prefiks[m[2]]) navn.set(m[1], prefiks[m[2]]);
  }
  return navn.size ? xml.replace(/(<\/?)([\w.-]+):/g, (tag, start, key) => navn.has(key) ? start + navn.get(key) + ':' : tag) : xml;
}

function docxAvsnitt(xml: string): Utdrag['linjer'] {
  xml = officeXml(xml);
  const ut: Utdrag['linjer'] = [];
  for (const m of xml.matchAll(/<w:p\b[^>]*?(?:\/>|>([\s\S]*?)<\/w:p>)/g)) {
    const indre = m[1] ?? '';
    const tekst = rydd(avXml([...indre.matchAll(/<w:(t|tab|br)\b[^>]*?(?:\/>|>([^<]*)<\/w:t>)/g)].map((t) => (t[1] === 't' ? t[2] ?? '' : ' ')).join('')));
    const tittel = /<w:pStyle w:val="(Title|Tittel|Heading\d*|Overskrift\d*)"/i.test(indre);
    if (!tekst && !ut.length) continue;
    ut.push({ tekst, tittel });
    if (ut.length >= MAKS_LINJER) break;
  }
  return ut;
}

function kolonne(ref: string): number {
  let n = 0;
  for (const ch of ref.replace(/\d+$/, '').toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function xlsxRader(buf: Buffer): string[][] {
  const delt = zipFil(buf, 'xl/sharedStrings.xml')?.toString('utf8') ?? '';
  const strenger = [...delt.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((s) => rydd(avXml([...s[1].matchAll(/<t\b[^>]*>([^<]*)<\/t>/g)].map((t) => t[1]).join(''))));
  const ark = zipNavn(buf).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]))[0];
  const xml = ark ? zipFil(buf, ark)?.toString('utf8') ?? '' : '';
  const rader: string[][] = [];
  for (const r of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const nr = Number(r[1].match(/\br="(\d+)"/)?.[1] ?? rader.length + 1) - 1;
    if (nr >= MAKS_RADER) break;
    const rad: string[] = [];
    for (const c of (r[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = c[1].match(/\br="([A-Z]+\d+)"/)?.[1];
      const i = ref ? kolonne(ref) : rad.length;
      if (i >= MAKS_KOLONNER) continue;
      const t = c[1].match(/\bt="(\w+)"/)?.[1];
      const v = c[2]?.match(/<v>([^<]*)<\/v>/)?.[1] ?? '';
      let tekst = '';
      if (t === 's') tekst = strenger[Number(v)] ?? '';
      else if (t === 'inlineStr') tekst = rydd(avXml([...(c[2] ?? '').matchAll(/<t\b[^>]*>([^<]*)<\/t>/g)].map((x) => x[1]).join('')));
      else if (t === 'b') tekst = v === '1' ? 'SANN' : 'USANN';
      else tekst = rydd(avXml(v));
      rad[i] = tekst;
    }
    while (rader.length < nr) rader.push([]);
    rader[nr] = Array.from({ length: rad.length }, (_, i) => rad[i] ?? '');
  }
  return trimRader(rader);
}

function relasjonsmaal(xml: string, id: string) {
  for (const [tag] of xml.matchAll(/<(?:\w+:)?Relationship\b[^>]*>/g)) {
    if (tag.match(/\bId=["']([^"']+)["']/)?.[1] !== id || /\bTargetMode=["']External["']/i.test(tag)) continue;
    return tag.match(/\bTarget=["']([^"']+)["']/)?.[1];
  }
}

// Lysbildene kan ha blitt flyttet eller slettet. Bruk rekkefølgen i presentasjonen.
function foersteLysbilde(buf: Buffer) {
  const presentasjon = zipFil(buf, 'ppt/presentation.xml')?.toString('utf8') ?? '';
  const id = presentasjon.match(/<(?:\w+:)?sldId\b[^>]*\s\w+:id=["']([^"']+)["']/)?.[1];
  if (id) {
    const rel = zipFil(buf, 'ppt/_rels/presentation.xml.rels')?.toString('utf8') ?? '';
    const sti = relasjonsmaal(rel, id)?.match(/^(?:\/ppt\/)?slides\/(slide\d+\.xml)$/);
    if (sti) return sti[1];
  }
  return zipNavn(buf).map(n => n.match(/^ppt\/slides\/slide(\d+)\.xml$/))
    .filter(m => m !== null).sort((a, b) => Number(a[1]) - Number(b[1]))[0]?.[0].split('/').pop();
}

function pptxLinjer(buf: Buffer): Utdrag['linjer'] {
  const xml = officeXml(zipFil(buf, 'ppt/slides/' + foersteLysbilde(buf))?.toString('utf8') ?? '');
  const ut: Utdrag['linjer'] = [];
  // Ta også med tekst i tabeller og tekstbokser.
  for (const sp of xml.matchAll(/<p:(sp|graphicFrame)\b[^>]*>[\s\S]*?<\/p:\1>/g)) {
    const tittel = /<p:ph\b[^>]*type=["'](title|ctrTitle)["']/.test(sp[0]);
    for (const p of sp[0].matchAll(/<a:p\b[^>]*?(?:\/>|>([\s\S]*?)<\/a:p>)/g)) {
      const tekst = rydd(avXml([...(p[1] ?? '').matchAll(/<a:t\b[^>]*>([^<]*)<\/a:t>/g)].map(t => t[1]).join('')));
      if (tekst) ut.push({ tekst, tittel });
      if (ut.length >= MAKS_LINJER) return ut;
    }
  }
  return ut;
}

/** Bare lokale bilder som faktisk er referert i dokumentet eller første lysbilde. */
export function officeBilde(buf: Buffer, pptx: boolean, innebygd: boolean): { data: Buffer; format?: number } | null {
  const maks = 8 * 1024 * 1024;
  if (innebygd) {
    const navn = zipNavn(buf).find(n => /^docProps\/thumbnail\.(?:png|jpe?g)$/i.test(n));
    const data = navn && zipFil(buf, navn, maks);
    return data ? { data } : null;
  }
  const fil = pptx ? foersteLysbilde(buf) : 'document.xml';
  if (!fil) return null;
  const dir = pptx ? 'ppt/slides' : 'word';
  const xml = zipFil(buf, dir + '/' + fil)?.toString('utf8') ?? '';
  const id = xml.match(/<\w+:blip\b[^>]*\s\w+:embed=["']([^"']+)["']/)?.[1];
  if (!id) return null;
  const rel = zipFil(buf, dir + '/_rels/' + fil + '.rels')?.toString('utf8') ?? '';
  const sti = relasjonsmaal(rel, id)?.match(/^(?:\.\.\/|\/(?:word|ppt)\/)?media\/([^/\\]+\.(?:jpe?g|png|webp))$/i);
  if (!sti || /<\w+:srcRect\b[^>]*\s[ltrb]=/.test(xml)) return null; // Ikke vis bortklipte områder.
  const data = zipFil(buf, (pptx ? 'ppt' : 'word') + '/media/' + sti[1], maks);
  if (!data) return null;
  if (pptx) {
    // Følg formatet på lysbildet når et bilde er strukket over hele flaten.
    const presentasjon = zipFil(buf, 'ppt/presentation.xml')?.toString('utf8') ?? '';
    const side = presentasjon.match(/<\w+:sldSz\b[^>]*>/)?.[0];
    const b = Number(side?.match(/\bcx="(\d+)"/)?.[1]);
    const h = Number(side?.match(/\bcy="(\d+)"/)?.[1]);
    const ramme = xml.match(/<\w+:pic\b[\s\S]*?<\/\w+:pic>/)?.[0] ?? '';
    const pos = ramme.match(/<\w+:off\b[^>]*>/)?.[0] ?? '';
    const str = ramme.match(/<\w+:ext\b[^>]*>/)?.[0] ?? '';
    if (b / h >= 0.5 && b / h <= 3 && pos.includes('x="0"') && pos.includes('y="0"') &&
        str.includes('cx="' + b + '"') && str.includes('cy="' + h + '"')) return { data, format: b / h };
  }
  return { data };
}

function odpLinjer(xml: string): Utdrag['linjer'] {
  const side = xml.match(/<draw:page\b[\s\S]*?<\/draw:page>/)?.[0] ?? '';
  const ut: Utdrag['linjer'] = [];
  for (const ramme of side.matchAll(/<draw:frame\b([^>]*)>([\s\S]*?)<\/draw:frame>/g)) {
    const tittel = /presentation:class="title"/.test(ramme[1]);
    for (const l of odfAvsnitt(ramme[2])) if (l.tekst) ut.push({ tekst: l.tekst, tittel: tittel || l.tittel });
  }
  return ut.slice(0, MAKS_LINJER);
}

/** RTF: hopp over tabeller for fonter, farger og stiler, gjør \par om til linjeskift og \'hh om til tegn. */
export function rtfTekst(rtf: string): string {
  let ut = '';
  let dybde = 0;
  let hoppFra = -1;
  for (let i = 0; i < rtf.length && ut.length < 8000; i++) {
    const c = rtf[i];
    if (c === '{') {
      dybde++;
      if (hoppFra < 0 && /^\{\\(\*|fonttbl|colortbl|stylesheet|info|pict|header|footer|listtable|listoverridetable|generator)/.test(rtf.slice(i, i + 24))) hoppFra = dybde;
    } else if (c === '}') {
      if (dybde === hoppFra) hoppFra = -1;
      dybde--;
    } else if (c === '\\') {
      const m = rtf.slice(i + 1, i + 40).match(/^([a-z]+)(-?\d+)? ?|^'([0-9a-f]{2})|^([\\{}])|^(\r?\n)/i);
      if (!m) continue;
      i += m[0].length;
      if (hoppFra >= 0) continue;
      if (m[1] === 'par' || m[1] === 'line' || m[5]) ut += '\n';
      else if (m[1] === 'tab') ut += ' ';
      else if (m[1] === 'u' && m[2]) {
        ut += String.fromCharCode(Number(m[2]) < 0 ? Number(m[2]) + 65536 : Number(m[2]));
        if (rtf[i + 1] === '?') i++;
      } else if (m[3]) ut += Buffer.from([parseInt(m[3], 16)]).toString('latin1');
      else if (m[4]) ut += m[4];
    } else if (hoppFra < 0 && c !== '\r' && c !== '\n') ut += c;
  }
  return ut;
}

function tekstLinjer(tekst: string, markdown = false): Utdrag['linjer'] {
  return tekst.split(/\r?\n/).slice(0, MAKS_LINJER).map((l) => {
    const tittel = markdown && /^#{1,3}\s/.test(l);
    return { tekst: rydd(markdown ? l.replace(/^#{1,6}\s+/, '').replace(/[*_`]/g, '') : l), tittel };
  });
}

function csvRader(tekst: string): string[][] {
  const linjer = tekst.split(/\r?\n/).filter(Boolean).slice(0, MAKS_RADER);
  const skille = (linjer[0]?.split(';').length ?? 0) > (linjer[0]?.split(',').length ?? 0) ? ';' : linjer[0]?.includes('\t') ? '\t' : ',';
  return trimRader(linjer.map((l) => l.split(skille).slice(0, MAKS_KOLONNER).map((c) => rydd(c.replace(/^"|"$/g, '').replace(/""/g, '"')))));
}

const filtype = (navn: string) => navn.slice(navn.lastIndexOf('.') + 1).toLowerCase();

/** Filtypene reserven kan lese. */
export const TEKSTSIDE_TYPER = new Set(['odt', 'ods', 'odp', 'docx', 'xlsx', 'pptx', 'rtf', 'txt', 'md', 'csv']);

/** Teksten i et dokument, eller null når typen ikke kan leses (eller fila er ødelagt). */
export function lesUtdrag(buf: Buffer, navn: string, mime?: string | null): Utdrag | null {
  let ext = filtype(navn);
  // Andre tekstfiler (.log, .ini, .conf …) tegnes som ren tekst.
  if (!TEKSTSIDE_TYPER.has(ext) && mime?.startsWith('text/')) ext = 'txt';
  try {
    switch (ext) {
      case 'odt': {
        const xml = zipFil(buf, 'content.xml')?.toString('utf8');
        return xml ? { slag: 'tekst', linjer: odfAvsnitt(xml.slice(xml.indexOf('<office:body'))) } : null;
      }
      case 'ods': {
        const xml = zipFil(buf, 'content.xml')?.toString('utf8');
        return xml ? { slag: 'regneark', linjer: [], rader: odfRader(xml.slice(xml.indexOf('<office:body'))) } : null;
      }
      case 'odp': {
        const xml = zipFil(buf, 'content.xml')?.toString('utf8');
        return xml ? { slag: 'presentasjon', linjer: odpLinjer(xml) } : null;
      }
      case 'docx': {
        const xml = zipFil(buf, 'word/document.xml')?.toString('utf8');
        return xml ? { slag: 'tekst', linjer: docxAvsnitt(xml) } : null;
      }
      case 'xlsx':
        return zipNavn(buf).length ? { slag: 'regneark', linjer: [], rader: xlsxRader(buf) } : null;
      case 'pptx':
        return zipNavn(buf).length ? { slag: 'presentasjon', linjer: pptxLinjer(buf) } : null;
      case 'rtf':
        return { slag: 'tekst', linjer: tekstLinjer(rtfTekst(buf.subarray(0, 256 * 1024).toString('latin1'))) };
      case 'csv':
        return { slag: 'regneark', linjer: [], rader: csvRader(buf.subarray(0, 16 * 1024).toString('utf8')) };
      case 'txt':
      case 'md':
        return { slag: 'tekst', linjer: tekstLinjer(buf.subarray(0, 16 * 1024).toString('utf8'), ext === 'md') };
      default:
        return null;
    }
  } catch {
    return null;
  }
}

// ---------- tegning ----------

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const FONT = `'IBM Plex Sans', 'DejaVu Sans', 'Liberation Sans', sans-serif`;

/** Bryt en linje ved ord, ut fra omtrentlig tegnbredde. */
function bryt(tekst: string, tegn: number): string[] {
  if (!tekst) return [''];
  const ut: string[] = [];
  let linje = '';
  for (const ord of tekst.split(' ')) {
    if ((linje + ' ' + ord).trim().length > tegn && linje) {
      ut.push(linje);
      linje = ord;
    } else linje = (linje ? linje + ' ' : '') + ord;
    while (linje.length > tegn) {
      ut.push(linje.slice(0, tegn));
      linje = linje.slice(tegn);
    }
  }
  if (linje) ut.push(linje);
  return ut;
}

/** En A4-side (tekst), et rutenett (regneark) eller et 16:9-lysbilde (presentasjon) som SVG. */
export function tegnSide(u: Utdrag): string {
  if (u.slag === 'regneark') {
    const B = 842;
    const H = 595;
    const rader = (u.rader ?? []).slice(0, 24);
    const kolonner = Math.max(5, Math.min(MAKS_KOLONNER, rader.reduce((n, r) => Math.max(n, r.length), 0)));
    const rh = 22;
    const kb = 30;
    const cw = (B - kb) / kolonner;
    const deler: string[] = [`<rect width="${B}" height="${H}" fill="#ffffff"/>`, `<rect width="${B}" height="${rh}" fill="#f1efe9"/>`, `<rect width="${kb}" height="${H}" fill="#f1efe9"/>`];
    for (let c = 0; c < kolonner; c++) {
      const x = kb + c * cw;
      deler.push(`<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="#dcd8ce" stroke-width="1"/>`);
      deler.push(`<text x="${x + cw / 2}" y="15" font-size="11" fill="#8a867c" text-anchor="middle" font-family="${FONT}">${String.fromCharCode(65 + c)}</text>`);
    }
    for (let r = 0; r * rh < H; r++) {
      const y = rh + r * rh;
      deler.push(`<line x1="0" y1="${y}" x2="${B}" y2="${y}" stroke="#dcd8ce" stroke-width="1"/>`);
      if (y + rh <= H + rh) deler.push(`<text x="${kb / 2}" y="${y + 15}" font-size="10" fill="#8a867c" text-anchor="middle" font-family="${FONT}">${r + 1}</text>`);
    }
    const maksTegn = Math.max(3, Math.floor(cw / 6.4));
    rader.forEach((rad, r) => {
      rad.slice(0, kolonner).forEach((celle, c) => {
        if (!celle) return;
        const tall = /^-?[\d\s.,]+%?$/.test(celle);
        const t = celle.length > maksTegn ? `${celle.slice(0, maksTegn - 1)}…` : celle;
        const x = tall ? kb + (c + 1) * cw - 5 : kb + c * cw + 5;
        deler.push(`<text x="${x}" y="${rh + r * rh + 15}" font-size="11.5" fill="#26262a" ${tall ? 'text-anchor="end" ' : ''}${r === 0 ? 'font-weight="700" ' : ''}font-family="${FONT}">${esc(t)}</text>`);
      });
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${B}" height="${H}" viewBox="0 0 ${B} ${H}">${deler.join('')}</svg>`;
  }
  if (u.slag === 'presentasjon') {
    const B = 1280;
    const H = 720;
    const deler: string[] = [`<rect width="${B}" height="${H}" fill="#ffffff"/>`];
    let y = 150;
    const titler = u.linjer.filter((l) => l.tittel);
    const resten = u.linjer.filter((l) => !l.tittel);
    for (const l of (titler.length ? titler : resten.slice(0, 1)).slice(0, 2)) {
      for (const linje of bryt(l.tekst, 30).slice(0, 2)) {
        deler.push(`<text x="96" y="${y}" font-size="64" font-weight="700" fill="#1d1d21" font-family="${FONT}">${esc(linje)}</text>`);
        y += 80;
      }
    }
    y += 30;
    for (const l of (titler.length ? resten : resten.slice(1)).slice(0, 8)) {
      for (const linje of bryt(l.tekst, 52).slice(0, 2)) {
        if (y > H - 60) break;
        deler.push(`<text x="120" y="${y}" font-size="36" fill="#3a3a40" font-family="${FONT}">${esc(linje)}</text>`);
        y += 52;
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${B}" height="${H}" viewBox="0 0 ${B} ${H}">${deler.join('')}</svg>`;
  }
  // Tekst: A4 (595 × 842 pt) med marger, overskrifter større.
  const B = 595;
  const H = 842;
  const deler: string[] = [`<rect width="${B}" height="${H}" fill="#ffffff"/>`];
  let y = 72;
  for (const l of u.linjer) {
    const str = l.tittel ? 24 : 13;
    const linjeH = l.tittel ? 32 : 19;
    const brutt = bryt(l.tekst, Math.floor((B - 144) / (str * 0.53)));
    for (const linje of brutt) {
      if (y > H - 60) break;
      if (linje) deler.push(`<text x="72" y="${y}" font-size="${str}"${l.tittel ? ' font-weight="700"' : ''} fill="${l.tittel ? '#141417' : '#2a2a2e'}" font-family="${FONT}">${esc(linje)}</text>`);
      y += linjeH;
    }
    y += l.tittel ? 8 : 5;
    if (y > H - 60) break;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${B}" height="${H}" viewBox="0 0 ${B} ${H}">${deler.join('')}</svg>`;
}
