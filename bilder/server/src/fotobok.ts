import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import sharp from 'sharp';

/**
 * Fotobok som PDF, laget på serveren med pdf-lib (ren JavaScript, ingen andre programmer).
 *
 * Malene:
 * - `enkel`: to bilder per side på A4 (ett på kvadrat), hele bildet, med dato og sted under.
 * - `kollasj`: rutenett, 2 × 3 på A4 og 2 × 2 på kvadrat, bildene beskåret så de fyller rutene.
 * - `ett-per-side`: ett stort bilde per side med tekst under.
 * Alle har forside (tittel, undertittel og et omslagsbilde) og en bakside. Format: A4 (210 × 297 mm) eller kvadrat
 * (210 × 210 mm). Bildene er forhåndsvisningene (ikke originalene), gjort om til JPEG.
 *
 * Skriftene er PDF-standardskriftene (Helvetica og Courier), så fila blir liten og ingen skrift må bygges inn.
 * Tegn de ikke har (f.eks. emoji), blir borte.
 */
export type Mal = 'enkel' | 'kollasj' | 'ett-per-side';
export type Format = 'a4' | 'kvadrat';
export const MALER: Mal[] = ['enkel', 'kollasj', 'ett-per-side'];
export const FORMATER: Format[] = ['a4', 'kvadrat'];
/** Flere bilder enn dette i én bok tas ikke med (minne og tid på serveren). */
export const MAKS_BILDER = 300;

export interface FotobokBilde {
  /** Filen som skal med (forhåndsvisningen). */
  path: string;
  width: number | null;
  height: number | null;
  /** «2024-07-14T12:00:00» */
  taken_at: string | null;
  sted: string | null;
}

export interface FotobokValg {
  tittel: string;
  undertittel?: string;
  mal: Mal;
  format: Format;
}

const MM = 72 / 25.4;
const STORRELSE: Record<Format, [number, number]> = { a4: [210 * MM, 297 * MM], kvadrat: [210 * MM, 210 * MM] };
const MARG = 14 * MM;
const SVART = rgb(0x0b / 255, 0x0b / 255, 0x0c / 255);
const GULL = rgb(0xd9 / 255, 0xa4 / 255, 0x41 / 255);
const DEMPET = rgb(0.42, 0.42, 0.4);
const LYS = rgb(0.95, 0.95, 0.93);

const MANEDER = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];

/** «14. juli 2024 · Oslo» */
export function bildetekst(b: Pick<FotobokBilde, 'taken_at' | 'sted'>): string {
  const m = b.taken_at?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const dato = m ? `${Number(m[3])}. ${MANEDER[Number(m[2]) - 1]} ${m[1]}` : '';
  return [dato, b.sted?.trim() || null].filter(Boolean).join(' · ');
}

/** «Juli 2024», «Juli – august 2024» eller «Desember 2023 – januar 2024». */
export function tidsrom(fra: string | null | undefined, til: string | null | undefined): string {
  const del = (s: string | null | undefined) => {
    const m = s?.match(/^(\d{4})-(\d{2})/);
    return m ? { y: m[1], mnd: MANEDER[Number(m[2]) - 1] } : null;
  };
  const a = del(fra);
  const b = del(til);
  const stor = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  if (!a && !b) return '';
  if (!a || !b) return stor(`${(a ?? b)!.mnd} ${(a ?? b)!.y}`);
  if (a.y === b.y && a.mnd === b.mnd) return stor(`${a.mnd} ${a.y}`);
  if (a.y === b.y) return stor(`${a.mnd} – ${b.mnd} ${a.y}`);
  return stor(`${a.mnd} ${a.y} – ${b.mnd} ${b.y}`);
}

/** Bare tegn skriften har (WinAnsi for standardskriftene). */
function trygg(font: PDFFont, s: string): string {
  const har = new Set(font.getCharacterSet());
  return [...s].filter((c) => har.has(c.codePointAt(0)!)).join('');
}

/** Kort ned teksten med «…» til den får plass. */
function tilpass(font: PDFFont, s: string, size: number, maks: number): string {
  let t = trygg(font, s);
  if (font.widthOfTextAtSize(t, size) <= maks) return t;
  while (t.length > 1 && font.widthOfTextAtSize(`${t}…`, size) > maks) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

/** Del teksten i linjer som får plass (høyst `linjer`). */
function bryt(font: PDFFont, s: string, size: number, maks: number, linjer: number): string[] {
  const ord = trygg(font, s).split(/\s+/).filter(Boolean);
  const ut: string[] = [];
  let linje = '';
  for (const o of ord) {
    const prøv = linje ? `${linje} ${o}` : o;
    if (font.widthOfTextAtSize(prøv, size) <= maks || !linje) linje = prøv;
    else {
      ut.push(linje);
      linje = o;
    }
  }
  if (linje) ut.push(linje);
  if (ut.length > linjer) {
    const rest = ut.slice(linjer - 1).join(' ');
    return [...ut.slice(0, linjer - 1), tilpass(font, rest, size, maks)];
  }
  return ut;
}

interface Rute { x: number; y: number; w: number; h: number }

/** Plasser bildet inni ruta uten å beskjære (contain). */
function inni(bw: number, bh: number, r: Rute): Rute {
  const s = Math.min(r.w / bw, r.h / bh);
  const w = bw * s;
  const h = bh * s;
  return { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h };
}

/** JPEG for PDF-en: `fyll` beskjærer til rutas form (kollasj og forside), ellers hele bildet. */
async function jpeg(path: string, maksPx: number, fyll?: { w: number; h: number }): Promise<Buffer> {
  const s = sharp(path).rotate();
  if (fyll) {
    const k = maksPx / Math.max(fyll.w, fyll.h);
    s.resize({ width: Math.max(1, Math.round(fyll.w * k)), height: Math.max(1, Math.round(fyll.h * k)), fit: 'cover', position: 'attention' });
  } else {
    s.resize({ width: maksPx, height: maksPx, fit: 'inside', withoutEnlargement: true });
  }
  return s.flatten({ background: '#ffffff' }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
}

/** Lag PDF-en. Bilder som ikke kan leses, hoppes over. */
export async function lagFotobok(bilder: FotobokBilde[], valg: FotobokValg): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const [W, H] = STORRELSE[valg.format];
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fet = await doc.embedFont(StandardFonts.HelveticaBold);
  const mono = await doc.embedFont(StandardFonts.Courier);
  const tittel = valg.tittel.trim() || 'Fotobok';
  doc.setTitle(trygg(font, tittel));
  doc.setCreator('Skjold Bilder');
  doc.setProducer('Skjold Bilder');
  doc.setLanguage('nb-NO');

  const bilde = async (b: FotobokBilde, maksPx: number, fyll?: { w: number; h: number }): Promise<PDFImage | null> => {
    try {
      return await doc.embedJpg(await jpeg(b.path, maksPx, fyll));
    } catch {
      return null;
    }
  };

  // ---------- forside ----------
  const forside = doc.addPage([W, H]);
  forside.drawRectangle({ x: 0, y: 0, width: W, height: H, color: SVART });
  const omslagH = valg.format === 'a4' ? H * 0.62 : H * 0.58;
  if (bilder[0]) {
    const img = await bilde(bilder[0], 1800, { w: W, h: omslagH });
    if (img) forside.drawImage(img, { x: 0, y: H - omslagH, width: W, height: omslagH });
  }
  let y = H - omslagH - 26 * MM;
  for (const linje of bryt(fet, tittel, 30, W - 2 * MARG, 2)) {
    forside.drawText(linje, { x: MARG, y, size: 30, font: fet, color: LYS });
    y -= 36;
  }
  if (valg.undertittel?.trim()) forside.drawText(tilpass(font, valg.undertittel.trim(), 13, W - 2 * MARG), { x: MARG, y: y - 2, size: 13, font, color: rgb(0.72, 0.72, 0.68) });
  merke(forside, mono, MARG, MARG);

  // ---------- innmaten ----------
  const sider: PDFPage[] = [];
  const nySide = () => {
    const p = doc.addPage([W, H]);
    sider.push(p);
    return p;
  };
  const tekstUnder = (p: PDFPage, b: FotobokBilde, r: Rute) => {
    const t = bildetekst(b);
    if (t) p.drawText(tilpass(font, t, 9, r.w), { x: r.x, y: r.y - 13, size: 9, font, color: DEMPET });
  };

  if (valg.mal === 'kollasj') {
    const [kol, rad] = valg.format === 'a4' ? [2, 3] : [2, 2];
    const gap = 3 * MM;
    const topp = H - MARG;
    const bunn = MARG + 8 * MM;
    const rw = (W - 2 * MARG - (kol - 1) * gap) / kol;
    const rh = (topp - bunn - (rad - 1) * gap) / rad;
    for (let i = 0; i < bilder.length; i += kol * rad) {
      const p = nySide();
      const del = bilder.slice(i, i + kol * rad);
      for (let k = 0; k < del.length; k++) {
        const c = k % kol;
        const r = Math.floor(k / kol);
        const img = await bilde(del[k], 1100, { w: rw, h: rh });
        if (img) p.drawImage(img, { x: MARG + c * (rw + gap), y: topp - (r + 1) * rh - r * gap, width: rw, height: rh });
      }
      const t = tidsrom(del[0]?.taken_at, del[del.length - 1]?.taken_at);
      if (t) p.drawText(trygg(font, t), { x: MARG, y: MARG, size: 9, font, color: DEMPET });
    }
  } else {
    const perSide = valg.mal === 'enkel' && valg.format === 'a4' ? 2 : 1;
    const plassTekst = 18;
    const topp = H - MARG;
    const bunn = MARG + 10 * MM;
    const gap = 8 * MM;
    const rh = (topp - bunn - (perSide - 1) * gap - perSide * plassTekst) / perSide;
    const maksPx = valg.mal === 'ett-per-side' ? 2000 : 1500;
    for (let i = 0; i < bilder.length; i += perSide) {
      const p = nySide();
      for (let k = 0; k < perSide && bilder[i + k]; k++) {
        const b = bilder[i + k];
        const img = await bilde(b, maksPx);
        const rute = { x: MARG, y: topp - (k + 1) * rh - k * (gap + plassTekst), w: W - 2 * MARG, h: rh };
        if (!img) continue;
        const r = inni(img.width, img.height, rute);
        p.drawImage(img, { x: r.x, y: r.y, width: r.w, height: r.h });
        tekstUnder(p, b, r);
      }
    }
  }
  sider.forEach((p, i) => {
    const n = String(i + 1);
    p.drawText(n, { x: W - MARG - mono.widthOfTextAtSize(n, 8), y: MARG, size: 8, font: mono, color: DEMPET });
  });

  // ---------- bakside ----------
  const bak = doc.addPage([W, H]);
  bak.drawRectangle({ x: 0, y: 0, width: W, height: H, color: SVART });
  merke(bak, mono, (W - mono.widthOfTextAtSize(MERKE, 10)) / 2, H / 2);
  const antall = `${bilder.length} ${bilder.length === 1 ? 'bilde' : 'bilder'}`;
  bak.drawText(antall, { x: (W - font.widthOfTextAtSize(antall, 9)) / 2, y: H / 2 - 22, size: 9, font, color: rgb(0.6, 0.6, 0.56) });

  return doc.save();
}

/** Ordmerket «SKJOLD BILDER» med Bilder i gull. */
const MERKE = 'S K J O L D  B I L D E R';
function merke(p: PDFPage, mono: PDFFont, x: number, y: number) {
  const a = 'S K J O L D  ';
  p.drawText(a, { x, y, size: 10, font: mono, color: LYS });
  p.drawText('B I L D E R', { x: x + mono.widthOfTextAtSize(a, 10), y, size: 10, font: mono, color: GULL });
}
