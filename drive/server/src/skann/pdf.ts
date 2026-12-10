/**
 * En enkel PDF med ett JPEG-bilde per side (uten tekstlag). Brukes når tekstgjenkjenning (Tesseract) ikke finnes
 * på serveren, eller feiler. Bildet legges inn som det er (DCTDecode), så ingenting kodes på nytt.
 * Sidebredden er A4 (595 pt), og høyden følger bildet.
 */
export interface Side { jpeg: Buffer; bredde: number; høyde: number }

export function pdfFraBilder(sider: Side[], tittel = 'Skannet dokument'): Buffer {
  if (!sider.length) throw new Error('Ingen sider');
  const deler: Buffer[] = [];
  const posisjoner: number[] = [];
  let lengde = 0;
  const skriv = (b: Buffer | string) => {
    const buf = typeof b === 'string' ? Buffer.from(b, 'latin1') : b;
    deler.push(buf);
    lengde += buf.length;
  };
  const objekt = (nr: number, ...innhold: (Buffer | string)[]) => {
    posisjoner[nr] = lengde;
    skriv(`${nr} 0 obj\n`);
    for (const x of innhold) skriv(x);
    skriv('\nendobj\n');
  };
  // Objekt 1: katalog, 2: sidetreet, 3: info. Så tre objekter per side: side, bilde, innhold.
  const sideNr = (i: number) => 4 + i * 3;
  skriv('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  objekt(1, '<< /Type /Catalog /Pages 2 0 R >>');
  objekt(2, `<< /Type /Pages /Count ${sider.length} /Kids [${sider.map((_, i) => `${sideNr(i)} 0 R`).join(' ')}] >>`);
  // Tittelen som UTF-16BE med BOM, så æøå blir riktig.
  const t = Buffer.from(`﻿${tittel}`, 'utf16le').swap16().toString('hex').toUpperCase();
  objekt(3, `<< /Title <${t}> /Producer (Skjold Drive) >>`);
  sider.forEach((s, i) => {
    const b = 595;
    const h = Math.round((595 * s.høyde) / s.bredde);
    const n = sideNr(i);
    objekt(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${b} ${h}] /Resources << /XObject << /Im${i} ${n + 1} 0 R >> /ProcSet [/PDF /ImageC] >> /Contents ${n + 2} 0 R >>`);
    objekt(n + 1, `<< /Type /XObject /Subtype /Image /Width ${s.bredde} /Height ${s.høyde} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${s.jpeg.length} >>\nstream\n`, s.jpeg, '\nendstream');
    const innhold = `q ${b} 0 0 ${h} 0 0 cm /Im${i} Do Q`;
    objekt(n + 2, `<< /Length ${innhold.length} >>\nstream\n${innhold}\nendstream`);
  });
  const antall = 4 + sider.length * 3;
  const xref = lengde;
  skriv(`xref\n0 ${antall}\n0000000000 65535 f \n`);
  for (let i = 1; i < antall; i++) skriv(`${String(posisjoner[i]).padStart(10, '0')} 00000 n \n`);
  skriv(`trailer\n<< /Size ${antall} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return Buffer.concat(deler);
}
