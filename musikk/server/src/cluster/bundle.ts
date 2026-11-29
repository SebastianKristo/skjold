import { gunzipSync, gzipSync } from 'node:zlib';

/**
 * En «pakke» med alt som skal være likt på alle stedene: databasen (brukere, 2FA, passkeys, spillelister,
 * PodMe, Yubal-kø, innstillinger …), filer fra datamappa (avatarer, YouTube-informasjonskapsler) og
 * en kopi av Navidrome-tilstanden (spillelister og favoritter).
 *
 * Format (gzip): [4 byte lengde på hodet][hodet som JSON][filene etter hverandre].
 */
export interface BundleHeader {
  v: 1;
  /** Lederen som laget pakken, og epoken den ledet i. */
  leader: string;
  epoch: number;
  /** Databasens endringsteller da pakken ble laget. */
  version: string;
  createdAt: number;
  /** Navn og lengde på hver fil, i samme rekkefølge som innholdet. */
  files: { name: string; size: number }[];
  /** Spillelister og favoritter fra Navidrome hos lederen. */
  navidrome?: unknown;
  /** Alle sangene i Navidrome hos lederen (for å oversette id-er), se NdCatalog. */
  catalog?: unknown;
}

export function packBundle(header: Omit<BundleHeader, 'files' | 'v'>, files: { name: string; data: Buffer }[]): Buffer {
  const h: BundleHeader = { v: 1, ...header, files: files.map((f) => ({ name: f.name, size: f.data.length })) };
  const head = Buffer.from(JSON.stringify(h));
  const len = Buffer.alloc(4);
  len.writeUInt32BE(head.length);
  return gzipSync(Buffer.concat([len, head, ...files.map((f) => f.data)]), { level: 4 });
}

export function unpackBundle(gz: Buffer): { header: BundleHeader; files: Map<string, Buffer> } {
  const raw = gunzipSync(gz);
  const n = raw.readUInt32BE(0);
  const header = JSON.parse(raw.subarray(4, 4 + n).toString()) as BundleHeader;
  if (header.v !== 1) throw new Error(`Ukjent pakkeformat ${header.v}`);
  const files = new Map<string, Buffer>();
  let at = 4 + n;
  for (const f of header.files) {
    if (f.name.includes('..') || f.name.startsWith('/')) throw new Error(`Ugyldig filnavn i pakken: ${f.name}`);
    files.set(f.name, raw.subarray(at, at + f.size));
    at += f.size;
  }
  if (at !== raw.length) throw new Error('Pakken er ufullstendig');
  return { header, files };
}
