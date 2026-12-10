import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';

/**
 * Små ODF-filer (.odt og .ods) laget rett i Node, uten redigeringsmotoren. Brukes av de norske malene
 * (norske-maler.ts). En ODF-fil er en zip der `mimetype` ligger først og ukomprimert, så filtypen kan leses av
 * de første bytene. Resten er XML (content.xml, styles.xml, meta.xml og manifest.xml).
 */

export const esc = (s: unknown) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

interface ZipFil { navn: string; data: Buffer; lagre?: boolean }

/** En enkel zip (PKZIP 2.0): «lagre» = ukomprimert, ellers deflate. Fast tidspunkt, så samme innhold gir samme fil. */
export function zip(filer: ZipFil[]): Buffer {
  const deler: Buffer[] = [];
  const sentral: Buffer[] = [];
  let pos = 0;
  // 1. januar 2026 kl. 00:00 i DOS-format.
  const dosTid = 0;
  const dosDato = ((2026 - 1980) << 9) | (1 << 5) | 1;
  for (const f of filer) {
    const navn = Buffer.from(f.navn, 'utf8');
    const crc = crc32(f.data) >>> 0;
    const pakket = f.lagre ? f.data : deflateRawSync(f.data, { level: 9 });
    const metode = f.lagre ? 0 : 8;
    const lokal = Buffer.alloc(30);
    lokal.writeUInt32LE(0x04034b50, 0);
    lokal.writeUInt16LE(20, 4);
    lokal.writeUInt16LE(0x0800, 6); // UTF-8 i filnavn
    lokal.writeUInt16LE(metode, 8);
    lokal.writeUInt16LE(dosTid, 10);
    lokal.writeUInt16LE(dosDato, 12);
    lokal.writeUInt32LE(crc, 14);
    lokal.writeUInt32LE(pakket.length, 18);
    lokal.writeUInt32LE(f.data.length, 22);
    lokal.writeUInt16LE(navn.length, 26);
    lokal.writeUInt16LE(0, 28);
    const s = Buffer.alloc(46);
    s.writeUInt32LE(0x02014b50, 0);
    s.writeUInt16LE(20, 4);
    s.writeUInt16LE(20, 6);
    s.writeUInt16LE(0x0800, 8);
    s.writeUInt16LE(metode, 10);
    s.writeUInt16LE(dosTid, 12);
    s.writeUInt16LE(dosDato, 14);
    s.writeUInt32LE(crc, 16);
    s.writeUInt32LE(pakket.length, 20);
    s.writeUInt32LE(f.data.length, 24);
    s.writeUInt16LE(navn.length, 28);
    s.writeUInt32LE(pos, 42);
    sentral.push(s, navn);
    deler.push(lokal, navn, pakket);
    pos += lokal.length + navn.length + pakket.length;
  }
  const sentralBuf = Buffer.concat(sentral);
  const slutt = Buffer.alloc(22);
  slutt.writeUInt32LE(0x06054b50, 0);
  slutt.writeUInt16LE(filer.length, 8);
  slutt.writeUInt16LE(filer.length, 10);
  slutt.writeUInt32LE(sentralBuf.length, 12);
  slutt.writeUInt32LE(pos, 16);
  return Buffer.concat([...deler, sentralBuf, slutt]);
}

const NS = [
  'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"',
  'xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"',
  'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"',
  'xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"',
  'xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"',
  'xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0"',
  'xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"',
  'xmlns:of="urn:oasis:names:tc:opendocument:xmlns:of:1.2"',
  'xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0"',
  'xmlns:dc="http://purl.org/dc/elements/1.1/"',
].join(' ');

export type OdfSlag = 'odt' | 'ods';
const MIME: Record<OdfSlag, string> = {
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
};

/** Felles skrift og farger (Skjold): Sora i titler, IBM Plex Sans i brødtekst, Skjold-gull som aksent. */
export const FONTER = `<office:font-face-decls>
<style:font-face style:name="Sora" svg:font-family="Sora" style:font-family-generic="swiss"/>
<style:font-face style:name="IBM Plex Sans" svg:font-family="'IBM Plex Sans'" style:font-family-generic="swiss"/>
<style:font-face style:name="IBM Plex Mono" svg:font-family="'IBM Plex Mono'" style:font-family-generic="modern" style:font-pitch="fixed"/>
</office:font-face-decls>`;

/** Pakker en ODF-fil. `stiler` er office:styles og office:automatic-styles for styles.xml (sideoppsett). */
export function odf(slag: OdfSlag, o: { tittel: string; innhold: string; autoStiler: string; stiler: string; sideStiler?: string; master?: string }): Buffer {
  const content = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content ${NS} office:version="1.3">${FONTER}<office:automatic-styles>${o.autoStiler}</office:automatic-styles><office:body>${o.innhold}</office:body></office:document-content>`;
  const styles = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles ${NS} office:version="1.3">${FONTER}<office:styles>${o.stiler}</office:styles><office:automatic-styles>${o.sideStiler ?? ''}</office:automatic-styles><office:master-styles>${o.master ?? ''}</office:master-styles></office:document-styles>`;
  // Uten meta:generator fra LibreOffice regner motoren ut alle formler når fila åpnes.
  const meta = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta ${NS} office:version="1.3"><office:meta><meta:generator>Skjold Kontor</meta:generator><dc:title>${esc(o.tittel)}</dc:title><dc:language>nb-NO</dc:language></office:meta></office:document-meta>`;
  const manifest = `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3">
<manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="${MIME[slag]}"/>
<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
<manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>
<manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>
</manifest:manifest>`;
  return zip([
    { navn: 'mimetype', data: Buffer.from(MIME[slag]), lagre: true },
    { navn: 'META-INF/manifest.xml', data: Buffer.from(manifest) },
    { navn: 'content.xml', data: Buffer.from(content) },
    { navn: 'styles.xml', data: Buffer.from(styles) },
    { navn: 'meta.xml', data: Buffer.from(meta) },
  ]);
}

/** Leser én fil ut av en zip (for testene). Støtter lagret og deflate. */
export function lesZip(buf: Buffer, navn: string): Buffer | null {
  let p = 0;
  while (p + 30 <= buf.length && buf.readUInt32LE(p) === 0x04034b50) {
    const metode = buf.readUInt16LE(p + 8);
    const pakket = buf.readUInt32LE(p + 18);
    const nl = buf.readUInt16LE(p + 26);
    const el = buf.readUInt16LE(p + 28);
    const n = buf.subarray(p + 30, p + 30 + nl).toString('utf8');
    const start = p + 30 + nl + el;
    const data = buf.subarray(start, start + pakket);
    if (n === navn) return metode === 0 ? Buffer.from(data) : inflateRawSync(data);
    p = start + pakket;
  }
  return null;
}

