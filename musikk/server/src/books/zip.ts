/**
 * Liten ZIP-leser for EPUB og CBZ. Leser bare innholdsfortegnelsen (sentralkatalogen) og de filene vi ber om,
 * så store tegneseriefiler ikke må lastes inn i minnet. Støtter «lagret» (0) og «deflate» (8), som er det EPUB og
 * CBZ bruker. ZIP64 og kryptering støttes ikke.
 */
import { open, type FileHandle } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';

export interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  size: number;
  /** Hvor den lokale filoverskriften starter. */
  offset: number;
}

/** Største fil vi pakker ut i minnet (et omslag, en OPF eller en side i en tegneserie). */
const MAX_ENTRY = 64 * 1024 * 1024;

export class ZipFile {
  private constructor(private fh: FileHandle, readonly entries: ZipEntry[]) {}

  static async open(path: string): Promise<ZipFile> {
    const fh = await open(path, 'r');
    try {
      const entries = await readCentralDirectory(fh);
      return new ZipFile(fh, entries);
    } catch (err) {
      await fh.close();
      throw err;
    }
  }

  find(name: string): ZipEntry | undefined {
    const n = name.replace(/^\/+/, '');
    return this.entries.find((e) => e.name === n) ?? this.entries.find((e) => e.name.toLowerCase() === n.toLowerCase());
  }

  async read(entry: ZipEntry): Promise<Buffer> {
    if (entry.size > MAX_ENTRY || entry.compressedSize > MAX_ENTRY) throw new Error(`For stor fil i arkivet: ${entry.name}`);
    const head = Buffer.alloc(30);
    await this.fh.read(head, 0, 30, entry.offset);
    if (head.readUInt32LE(0) !== 0x04034b50) throw new Error('Ødelagt ZIP-fil (lokal overskrift)');
    const start = entry.offset + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
    const data = Buffer.alloc(entry.compressedSize);
    await this.fh.read(data, 0, entry.compressedSize, start);
    if (entry.method === 0) return data;
    if (entry.method === 8) return inflateRawSync(data, { maxOutputLength: MAX_ENTRY });
    throw new Error(`Ukjent komprimering (${entry.method}) i ${entry.name}`);
  }

  async readText(name: string): Promise<string | null> {
    const e = this.find(name);
    return e ? (await this.read(e)).toString('utf8') : null;
  }

  close() {
    return this.fh.close();
  }
}

async function readCentralDirectory(fh: FileHandle): Promise<ZipEntry[]> {
  const { size } = await fh.stat();
  // Slutten av katalogen ligger de siste 22 bytene, pluss en eventuell kommentar (opptil 64 kB).
  const tail = Math.min(size, 22 + 0xffff);
  const buf = Buffer.alloc(tail);
  await fh.read(buf, 0, tail, size - tail);
  let eocd = -1;
  for (let i = tail - 22; i >= 0; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Ikke en ZIP-fil');
  const count = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (cdOffset === 0xffffffff || cdOffset + cdSize > size) throw new Error('ZIP64 eller ødelagt ZIP-fil støttes ikke');
  const cd = Buffer.alloc(cdSize);
  await fh.read(cd, 0, cdSize, cdOffset);
  const out: ZipEntry[] = [];
  let p = 0;
  for (let i = 0; i < count && p + 46 <= cd.length; i++) {
    if (cd.readUInt32LE(p) !== 0x02014b50) break;
    const nameLen = cd.readUInt16LE(p + 28);
    const extraLen = cd.readUInt16LE(p + 30);
    const commentLen = cd.readUInt16LE(p + 32);
    const flags = cd.readUInt16LE(p + 8);
    const raw = cd.subarray(p + 46, p + 46 + nameLen);
    out.push({
      name: (flags & 0x800 ? raw.toString('utf8') : raw.toString('latin1')).replace(/\\/g, '/'),
      method: cd.readUInt16LE(p + 10),
      compressedSize: cd.readUInt32LE(p + 20),
      size: cd.readUInt32LE(p + 24),
      offset: cd.readUInt32LE(p + 42),
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}
