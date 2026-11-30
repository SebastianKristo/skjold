/**
 * Levende bilder med videoen inne i bildefilen (Google Motion Photos og Samsung Motion Photos).
 *
 * - **Google** (Pixel, også eldre `MVIMG_*.jpg` og `*.MP.jpg`): JPEG eller HEIC med en MP4 bakerst. XMP sier
 *   `Camera:MotionPhoto="1"` (nyere) eller `GCamera:MicroVideo="1"` (eldre). Hvor videoen begynner står som
 *   `GCamera:MicroVideoOffset` (antall byte fra slutten), eller i `Container:Directory` der elementet med
 *   `Item:Semantic="MotionPhoto"` har `Item:Length`.
 * - **Samsung**: MP4 rett etter markøren `MotionPhoto_Data` i «Samsung trailer» bakerst i filen (nyere modeller har i
 *   tillegg XMP `Camera:MotionPhoto`). Etter videoen kommer ofte mer av traileren, så lengden finnes ved å gå
 *   gjennom MP4-boksene.
 * - **Reserve**: sier XMP-en eller filnavnet at det er et levende bilde, men forskyvningen stemmer ikke, letes det
 *   bakfra etter `ftyp`-boksen.
 *
 * Alt er rene funksjoner på en Buffer, så det kan testes uten exiftool.
 */

export type MotionKind = 'google' | 'samsung' | 'scan';
export interface EmbeddedVideo {
  /** Hvor MP4-en begynner i filen. */
  offset: number;
  /** Lengden i byte. */
  length: number;
  kind: MotionKind;
}

const SAMSUNG_MARKER = Buffer.from('MotionPhoto_Data');
/** ftyp-merker for bilder (HEIC/AVIF). En slik ftyp er bildet selv, ikke videoen. */
const IMAGE_BRANDS = new Set(['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'mif1', 'msf1', 'avif', 'avis', 'jpeg', 'miaf']);
const MAX_SCAN = 512 * 1024 * 1024;

/** Filtyper som kan ha en innebygd video. */
export const MOTION_EXT = /\.(jpe?g|heic|heif)$/i;

/** Filnavn Google brukte for levende bilder: `MVIMG_20190101_120000.jpg` og `PXL_20240101_120000000.MP.jpg`. */
export function motionName(name: string): boolean {
  return /^MVIMG_/i.test(name) || /\.MP(~\d+)?\.(jpe?g|heic)$/i.test(name);
}

/** Leser XMP-pakken (det første `<x:xmpmeta …>…</x:xmpmeta>`) som tekst. */
export function readXmp(buf: Buffer): string | null {
  const start = buf.indexOf('<x:xmpmeta');
  if (start < 0) return null;
  const end = buf.indexOf('</x:xmpmeta>', start);
  if (end < 0) return null;
  return buf.subarray(start, end + 12).toString('utf8');
}

/** Verdien av en XMP-egenskap, enten som attributt (`a:b="1"`) eller som element (`<a:b>1</a:b>`). */
function xmpValue(xmp: string, name: string): string | null {
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = xmp.match(new RegExp(`${esc}\\s*=\\s*["']([^"']*)["']`)) ?? xmp.match(new RegExp(`<${esc}>([^<]*)</${esc}>`));
  return m ? m[1].trim() : null;
}

export interface MotionXmp {
  /** XMP sier at dette er et levende bilde. */
  flagged: boolean;
  /** Byte fra slutten av filen der videoen begynner (MicroVideoOffset), om den er oppgitt. */
  microVideoOffset: number | null;
  /** Elementene i Container:Directory, i rekkefølge. */
  items: { semantic: string; mime: string; length: number; padding: number }[];
  /** Hvor i videoen stillbildet er tatt (mikrosekunder), om det er oppgitt. */
  presentationUs: number | null;
}

export function parseMotionXmp(xmp: string): MotionXmp {
  const one = (n: string) => xmpValue(xmp, n);
  const flag = (n: string) => one(n) === '1' || one(n)?.toLowerCase() === 'true';
  const items: MotionXmp['items'] = [];
  // Hvert element: <Container:Item Item:Mime=".." Item:Semantic=".." Item:Length=".." Item:Padding=".."/>
  // (eller med prefiksene som underelementer). Vi leser hver <rdf:li> i Container:Directory.
  const dir = xmp.match(/<Container:Directory>([\s\S]*?)<\/Container:Directory>/);
  if (dir) {
    for (const li of dir[1].match(/<rdf:li\b[\s\S]*?<\/rdf:li>|<rdf:li\b[^>]*\/>/g) ?? []) {
      const v = (n: string) => xmpValue(li, n);
      items.push({
        semantic: v('Item:Semantic') ?? '',
        mime: v('Item:Mime') ?? '',
        length: Number(v('Item:Length') ?? 0) || 0,
        padding: Number(v('Item:Padding') ?? 0) || 0,
      });
    }
  }
  const off = Number(one('GCamera:MicroVideoOffset'));
  const pts = Number(one('Camera:MotionPhotoPresentationTimestampUs') ?? one('GCamera:MicroVideoPresentationTimestampUs'));
  return {
    flagged: flag('Camera:MotionPhoto') || flag('GCamera:MicroVideo') || flag('GCamera:MotionPhoto'),
    microVideoOffset: Number.isFinite(off) && off > 0 ? off : null,
    items,
    presentationUs: Number.isFinite(pts) && pts >= 0 ? pts : null,
  };
}

const isBoxType = (b: Buffer, at: number) => {
  for (let i = 0; i < 4; i++) {
    const c = b[at + i];
    // Bokstaver, tall, mellomrom og © (0xa9) er lov i boksnavn.
    if (!((c >= 0x61 && c <= 0x7a) || (c >= 0x41 && c <= 0x5a) || (c >= 0x30 && c <= 0x39) || c === 0x20 || c === 0xa9)) return false;
  }
  return true;
};

/**
 * Går gjennom MP4-boksene på toppnivå fra `start`. Gir hvor MP4-en slutter, eller null hvis det ikke er en
 * gyldig video (første boks må være `ftyp` med et videomerke, og `moov` og `mdat` må være hele).
 */
export function mp4End(buf: Buffer, start: number, limit = buf.length): number | null {
  if (start < 0 || start + 16 > limit) return null;
  if (buf.toString('latin1', start + 4, start + 8) !== 'ftyp') return null;
  const brand = buf.toString('latin1', start + 8, start + 12).toLowerCase();
  if (IMAGE_BRANDS.has(brand)) return null;
  let pos = start;
  let moov = false;
  let mdat = false;
  while (pos + 8 <= limit) {
    let size = buf.readUInt32BE(pos);
    if (!isBoxType(buf, pos + 4)) break;
    const type = buf.toString('latin1', pos + 4, pos + 8);
    if (size === 1) {
      if (pos + 16 > limit) break;
      const big = buf.readBigUInt64BE(pos + 8);
      if (big > BigInt(limit)) break;
      size = Number(big);
    } else if (size === 0) size = limit - pos;
    if (size < 8 || pos + size > limit) break;
    if (type === 'moov') moov = true;
    if (type === 'mdat') mdat = true;
    pos += size;
  }
  // Både moov (oppsettet) og mdat (selve bildene) må være hele; ellers er videoen kuttet.
  return moov && mdat ? pos : null;
}

/**
 * Finner en innebygd video i et bilde. `name` (filnavnet) brukes bare som et hint for reserven.
 * Gir null for vanlige bilder.
 */
export function findEmbeddedVideo(buf: Buffer, name = ''): EmbeddedVideo | null {
  if (buf.length > MAX_SCAN) return null;
  const xmpText = readXmp(buf);
  const xmp = xmpText ? parseMotionXmp(xmpText) : null;
  const size = buf.length;
  const tries: number[] = [];

  // 1. Samsung: MP4 rett etter markøren. Navnet står også i oversikten bakerst i traileren (SEFT), så alle
  //    forekomstene prøves bakfra.
  const marker = buf.lastIndexOf(SAMSUNG_MARKER);
  for (let m = marker; m > 0; m = buf.lastIndexOf(SAMSUNG_MARKER, m - 1)) {
    const start = m + SAMSUNG_MARKER.length;
    const end = mp4End(buf, start);
    if (end) return { offset: start, length: end - start, kind: 'samsung' };
  }

  // 2. Google: forskyvningen fra XMP.
  if (xmp) {
    if (xmp.microVideoOffset) tries.push(size - xmp.microVideoOffset);
    const vi = xmp.items.findIndex((i) => i.semantic === 'MotionPhoto' || /^video\//i.test(i.mime));
    if (vi > 0) {
      const after = xmp.items.slice(vi);
      const len = after.reduce((s, i) => s + i.length, 0);
      const pad = after.slice(0, -1).reduce((s, i) => s + i.padding, 0);
      tries.push(size - len - pad, size - xmp.items[vi].length, size - len);
    }
    for (const start of tries) {
      if (start <= 0 || start >= size) continue;
      const end = mp4End(buf, start);
      if (end) return { offset: start, length: end - start, kind: 'google' };
    }
  }

  // 3. Reserve: noe tyder på et levende bilde, men forskyvningen stemte ikke. Let etter ftyp bakfra.
  const hinted = Boolean(xmp?.flagged || tries.length || marker > 0 || motionName(name));
  if (!hinted) return null;
  let at = buf.lastIndexOf('ftyp');
  while (at > 4) {
    const start = at - 4;
    const end = mp4End(buf, start);
    // Videoen skal ligge bakerst (eventuelt fulgt av Samsung-traileren).
    if (end && (end === size || size - end < 64 * 1024)) return { offset: start, length: end - start, kind: 'scan' };
    at = buf.lastIndexOf('ftyp', at - 1);
  }
  return null;
}
