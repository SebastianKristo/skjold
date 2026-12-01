import sharp from 'sharp';

/**
 * Bildeinfo til infopanelet i visningen (som i Skjold Bilder): størrelse, når bildet ble tatt, kamera, eksponering og sted.
 * sharp gir størrelsen og EXIF-blokken. EXIF leses her (TIFF-format), så Drive ikke trenger en egen pakke for det.
 */
export interface Bildeinfo {
  width: number | null;
  height: number | null;
  /** Når bildet ble tatt, slik kameraet skrev det («2026:07:14 18:32:05» → «2026-07-14T18:32:05»). */
  taken: string | null;
  /** Tidssonen kameraet skrev («+02:00»), hvis den finnes. */
  offset: string | null;
  make: string | null;
  model: string | null;
  lens: string | null;
  aperture: number | null;
  /** Lukkertid som tekst: «1/250» eller «2». */
  shutter: string | null;
  focalLength: number | null;
  iso: number | null;
  lat: number | null;
  lon: number | null;
}

const TOM: Bildeinfo = { width: null, height: null, taken: null, offset: null, make: null, model: null, lens: null, aperture: null, shutter: null, focalLength: null, iso: null, lat: null, lon: null };

type Verdi = string | number | number[] | null;

/** Leser én IFD og gir taggene som tall, tekst eller lister (rasjonale tall som desimaltall). */
function lesIfd(b: Buffer, tiff: number, off: number, le: boolean): Map<number, Verdi> {
  const u16 = (o: number) => (le ? b.readUInt16LE(o) : b.readUInt16BE(o));
  const u32 = (o: number) => (le ? b.readUInt32LE(o) : b.readUInt32BE(o));
  const i32 = (o: number) => (le ? b.readInt32LE(o) : b.readInt32BE(o));
  const ut = new Map<number, Verdi>();
  const start = tiff + off;
  if (start + 2 > b.length) return ut;
  const n = u16(start);
  for (let i = 0; i < n && i < 400; i++) {
    const e = start + 2 + i * 12;
    if (e + 12 > b.length) break;
    const tag = u16(e), type = u16(e + 2), count = u32(e + 4);
    const str = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8][type] ?? 0;
    if (!str || count > 10_000) continue;
    const lengde = str * count;
    const data = lengde <= 4 ? e + 8 : tiff + u32(e + 8);
    if (data + lengde > b.length) continue;
    const tall: number[] = [];
    for (let k = 0; k < count; k++) {
      const o = data + k * str;
      if (type === 3) tall.push(u16(o));
      else if (type === 4) tall.push(u32(o));
      else if (type === 9) tall.push(i32(o));
      else if (type === 5) { const d = u32(o + 4); tall.push(d ? u32(o) / d : 0); }
      else if (type === 10) { const d = i32(o + 4); tall.push(d ? i32(o) / d : 0); }
      else if (type === 1 || type === 7) tall.push(b[o]!);
    }
    if (type === 2) ut.set(tag, b.toString('latin1', data, data + lengde).replace(/\0[\s\S]*$/, '').trim() || null);
    else ut.set(tag, count === 1 ? tall[0]! : tall);
  }
  return ut;
}

/** Tolker EXIF-blokken fra sharp (begynner med «Exif\0\0» eller rett på TIFF-hodet). Tåler ødelagte data. */
export function lesExif(raw: Buffer | undefined): Partial<Bildeinfo> {
  if (!raw || raw.length < 14) return {};
  try {
    const tiff = raw.toString('latin1', 0, 4) === 'Exif' ? 6 : 0;
    const bo = raw.toString('latin1', tiff, tiff + 2);
    if (bo !== 'II' && bo !== 'MM') return {};
    const le = bo === 'II';
    const u32 = (o: number) => (le ? raw.readUInt32LE(o) : raw.readUInt32BE(o));
    const ifd0 = lesIfd(raw, tiff, u32(tiff + 4), le);
    const exifOff = ifd0.get(0x8769), gpsOff = ifd0.get(0x8825);
    const ex = typeof exifOff === 'number' ? lesIfd(raw, tiff, exifOff, le) : new Map<number, Verdi>();
    const gps = typeof gpsOff === 'number' ? lesIfd(raw, tiff, gpsOff, le) : new Map<number, Verdi>();
    const s = (v: Verdi | undefined) => (typeof v === 'string' && v ? v : null);
    const n = (v: Verdi | undefined) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : Array.isArray(v) && v[0] ? v[0] : null);
    const dato = s(ex.get(0x9003)) ?? s(ex.get(0x9004)) ?? s(ifd0.get(0x0132));
    const m = dato && /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(dato);
    const tid = n(ex.get(0x829a));
    const grad = (v: Verdi | undefined, ref: Verdi | undefined, neg: string) => {
      if (!Array.isArray(v) || v.length < 3) return null;
      const d = v[0]! + v[1]! / 60 + v[2]! / 3600;
      if (!Number.isFinite(d) || (d === 0 && v.every((x) => x === 0))) return null;
      return Math.round((ref === neg ? -d : d) * 1e6) / 1e6;
    };
    const make = s(ifd0.get(0x010f)), model = s(ifd0.get(0x0110));
    return {
      taken: m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}` : null,
      offset: s(ex.get(0x9011)) ?? s(ex.get(0x9010)),
      make,
      // Mange kameraer gjentar merket i modellnavnet («Canon» + «Canon EOS R6»).
      model: model && make && model.toLowerCase().startsWith(make.toLowerCase()) ? model.slice(make.length).trim() || model : model,
      lens: s(ex.get(0xa434)),
      aperture: n(ex.get(0x829d)),
      shutter: tid ? (tid < 1 ? `1/${Math.round(1 / tid)}` : String(Math.round(tid * 10) / 10)) : null,
      focalLength: n(ex.get(0x920a)),
      iso: n(ex.get(0x8827)),
      lat: grad(gps.get(0x0002), gps.get(0x0001), 'S'),
      lon: grad(gps.get(0x0004), gps.get(0x0003), 'W'),
    };
  } catch {
    return {};
  }
}

/** Bildeinfo for en fil. Ikke-bilder og filer sharp ikke kan lese gir tomme felt. */
export async function bildeinfo(absPath: string, mime: string | null): Promise<Bildeinfo> {
  if (!mime || !mime.startsWith('image/')) return { ...TOM };
  try {
    const m = await sharp(absPath, { failOn: 'none', limitInputPixels: 268_402_689 }).metadata();
    // Orienteringen 5–8 betyr at bildet vises rotert 90°, så bredde og høyde bytter plass.
    const snu = (m.orientation ?? 1) >= 5;
    const w = m.width ?? null, h = m.height ?? null;
    return { ...TOM, ...lesExif(m.exif), width: snu ? h : w, height: snu ? w : h };
  } catch {
    return { ...TOM };
  }
}
