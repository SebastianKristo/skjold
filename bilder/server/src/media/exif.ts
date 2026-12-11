import { stat } from 'node:fs/promises';
import { ExifDateTime, ExifTool, type Tags } from 'exiftool-vendored';

/** Én felles exiftool-prosess for hele serveren. */
let tool: ExifTool | null = null;
export function exiftool(): ExifTool {
  // EXIFTOOL_PATH: bruk exiftool fra systemet (Docker-imaget), ellers den som følger med exiftool-vendored.
  if (!tool) tool = new ExifTool({ taskTimeoutMillis: 60_000, maxProcs: 2, ...(process.env.EXIFTOOL_PATH ? { exiftoolPath: process.env.EXIFTOOL_PATH } : {}) });
  return tool;
}
export async function closeExiftool() {
  if (tool) await tool.end();
  tool = null;
}

export interface Metadata {
  taken_at: Date | null;
  /** Lokal tid der bildet ble tatt, «YYYY-MM-DD HH:MM:SS». */
  local_taken_at: string | null;
  timezone: string | null;
  lat: number | null;
  lon: number | null;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
  camera_make: string | null;
  camera_model: string | null;
  lens: string | null;
  iso: number | null;
  aperture: number | null;
  shutter: string | null;
  focal_length: number | null;
  orientation: number | null;
  description: string | null;
  live_photo_cid: string | null;
  mime_type: string | null;
  /** Serie-ID (Apple BurstUUID): bildene i et serieopptak har samme. Brukes av stablene. */
  burst_id: string | null;
}

const num = (v: unknown): number | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
};
const str = (v: unknown): string | null => (v === undefined || v === null || v === '' ? null : String(v).trim() || null);
const pad = (n: number, l = 2) => String(n).padStart(l, '0');

function shutterText(v: unknown): string | null {
  if (typeof v === 'string') return v;
  if (typeof v === 'number' && v > 0) return v >= 1 ? `${v}` : `1/${Math.round(1 / v)}`;
  return null;
}

/** Tolker taggene fra exiftool til feltene vi lagrer. Egen funksjon så den kan testes uten filer. */
export function parseTags(t: Tags, fileMtime?: Date): Metadata {
  const anyT = t as Record<string, any>;
  const candidates = [t.SubSecDateTimeOriginal, t.DateTimeOriginal, t.SubSecCreateDate, t.CreateDate, anyT.CreationDate, anyT.MediaCreateDate, t.DateTimeCreated];
  let taken_at: Date | null = null;
  let local: string | null = null;
  let timezone: string | null = null;
  for (const c of candidates) {
    if (c instanceof ExifDateTime) {
      local = `${pad(c.year, 4)}-${pad(c.month)}-${pad(c.day)} ${pad(c.hour)}:${pad(c.minute)}:${pad(c.second)}`;
      if (c.hasZone && c.zone) {
        taken_at = c.toDate();
        timezone = c.zone;
        // Lokal tid i den sonen bildet ble tatt.
        const dt = c.toDateTime();
        local = dt.toFormat('yyyy-MM-dd HH:mm:ss');
      } else {
        // Uten tidssone: regn lokal tid som UTC (som de fleste bildetjenester).
        taken_at = new Date(`${local.replace(' ', 'T')}Z`);
      }
      if (!Number.isFinite(taken_at.getTime()) || c.year < 1900) {
        taken_at = null;
        local = null;
        continue;
      }
      break;
    }
  }
  if (!taken_at && fileMtime) {
    taken_at = fileMtime;
    local = fileMtime.toISOString().slice(0, 19).replace('T', ' ');
  }
  if (!timezone && typeof anyT.tz === 'string') timezone = anyT.tz;

  let lat = num(t.GPSLatitude);
  let lon = num(t.GPSLongitude);
  if (lat !== null && lat > 0 && String(t.GPSLatitudeRef ?? '').toUpperCase().startsWith('S')) lat = -lat;
  if (lon !== null && lon > 0 && String(t.GPSLongitudeRef ?? '').toUpperCase().startsWith('W')) lon = -lon;
  if (lat === null || lon === null || (lat === 0 && lon === 0) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    lat = null;
    lon = null;
  }

  const orientation = num(t.Orientation);
  let width = num(t.ImageWidth) ?? num(anyT.ExifImageWidth);
  let height = num(t.ImageHeight) ?? num(anyT.ExifImageHeight);
  // Orientering 5–8 betyr at bildet står på høykant: bytt bredde og høyde.
  if (orientation && orientation >= 5 && width && height) [width, height] = [height, width];
  const rotation = num(anyT.Rotation);
  if ((rotation === 90 || rotation === 270) && width && height) [width, height] = [height, width];

  const duration = num(t.Duration);
  return {
    taken_at,
    local_taken_at: local,
    timezone,
    lat,
    lon,
    width: width ? Math.round(width) : null,
    height: height ? Math.round(height) : null,
    duration_ms: duration !== null ? Math.round(duration * 1000) : null,
    camera_make: str(t.Make),
    camera_model: str(t.Model),
    lens: str(t.LensModel ?? anyT.Lens ?? anyT.LensID),
    iso: num(t.ISO) !== null ? Math.round(num(t.ISO)!) : null,
    aperture: num(t.FNumber ?? t.ApertureValue),
    shutter: shutterText(t.ExposureTime ?? t.ShutterSpeedValue),
    focal_length: num(t.FocalLength),
    orientation: orientation !== null ? Math.round(orientation) : null,
    description: str(t.ImageDescription ?? t.Description ?? anyT['Caption-Abstract']),
    live_photo_cid: str(anyT.ContentIdentifier ?? anyT.MediaGroupUUID),
    mime_type: str(t.MIMEType),
    burst_id: str(anyT.BurstUUID ?? anyT.BurstID),
  };
}

export async function readMetadata(path: string): Promise<Metadata> {
  const [tags, st] = await Promise.all([exiftool().read(path), stat(path)]);
  return parseTags(tags, st.mtime);
}
