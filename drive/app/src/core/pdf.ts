// En liten PDF-skriver for skannede dokumenter: hvert JPEG-bilde blir én side (A4, bildet tilpasset).
// JPEG kan legges rett inn i PDF (DCTDecode), så vi trenger verken innebygd kode eller et bibliotek.

/** Bredde og høyde fra JPEG-hodet (SOF-markøren). */
export function jpegSize(b: Uint8Array): { width: number; height: number; components: number } {
  if (b[0] !== 0xff || b[1] !== 0xd8) throw new Error('Ikke et JPEG-bilde.');
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i += 1; continue; }
    const m = b[i + 1];
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
    const len = (b[i + 2] << 8) | b[i + 3];
    // SOF0–SOF15, unntatt DHT (C4), JPG (C8) og DAC (CC).
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      return { height: (b[i + 5] << 8) | b[i + 6], width: (b[i + 7] << 8) | b[i + 8], components: b[i + 9] };
    }
    i += 2 + len;
  }
  throw new Error('Fant ikke størrelsen på bildet.');
}

const A4 = { w: 595.28, h: 841.89 };

const enc = (s: string) => { const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 255; return out; };

/** Lag en PDF med én side per JPEG. Sidene er A4 (liggende hvis bildet er bredere enn høyt), med 18 pt marg. */
export function jpegsToPdf(pages: Uint8Array[]): Uint8Array {
  if (!pages.length) throw new Error('Ingen sider å lagre.');
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let pos = 0;
  const push = (x: Uint8Array | string) => { const u = typeof x === 'string' ? enc(x) : x; parts.push(u); pos += u.length; };
  const obj = (n: number) => { offsets[n] = pos; };

  const n = pages.length;
  // 1: katalog, 2: sider, så per side: side, bilde, innhold.
  const pageId = (i: number) => 3 + i * 3;
  push('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
  obj(1); push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  obj(2); push(`2 0 obj\n<< /Type /Pages /Count ${n} /Kids [${pages.map((_, i) => `${pageId(i)} 0 R`).join(' ')}] >>\nendobj\n`);
  pages.forEach((jpg, i) => {
    const { width, height, components } = jpegSize(jpg);
    const land = width > height;
    const pw = land ? A4.h : A4.w;
    const ph = land ? A4.w : A4.h;
    const m = 18;
    const scale = Math.min((pw - 2 * m) / width, (ph - 2 * m) / height);
    const dw = width * scale;
    const dh = height * scale;
    const x = (pw - dw) / 2;
    const y = (ph - dh) / 2;
    const p = pageId(i);
    const f = (v: number) => v.toFixed(2);
    obj(p); push(`${p} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(pw)} ${f(ph)}] /Resources << /XObject << /Im${i} ${p + 1} 0 R >> >> /Contents ${p + 2} 0 R >>\nendobj\n`);
    const cs = components === 1 ? '/DeviceGray' : components === 4 ? '/DeviceCMYK' : '/DeviceRGB';
    obj(p + 1); push(`${p + 1} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace ${cs} /BitsPerComponent 8 /Filter /DCTDecode${components === 4 ? ' /Decode [1 0 1 0 1 0 1 0]' : ''} /Length ${jpg.length} >>\nstream\n`);
    push(jpg);
    push('\nendstream\nendobj\n');
    const content = `q ${f(dw)} 0 0 ${f(dh)} ${f(x)} ${f(y)} cm /Im${i} Do Q`;
    obj(p + 2); push(`${p + 2} 0 obj\n<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`);
  });
  const count = 3 + n * 3;
  const xref = pos;
  let table = `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (let k = 1; k < count; k++) table += `${String(offsets[k]).padStart(10, '0')} 00000 n \n`;
  push(table);
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(pos);
  let o = 0;
  for (const u of parts) { out.set(u, o); o += u.length; }
  return out;
}
