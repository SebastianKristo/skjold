import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { open } from 'node:fs/promises';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

/**
 * Krypteringen i låste mapper. Ren node:crypto, ingen andre avhengigheter.
 *
 * Nøklene:
 * - Mappenøkkelen (32 tilfeldige byte) låser alt i én låst mappe. Den lagres aldri i klartekst: den pakkes med
 *   AES-256-GCM, én gang med en nøkkel avledet av passordet (scrypt) og én gang med gjenopprettingsnøkkelen (HKDF).
 * - Hver fil har sin egen filnøkkel (32 tilfeldige byte), pakket med mappenøkkelen (`files.laas_nokkel`).
 *
 * Filformatet på disken (segmentert AES-256-GCM, samme oppbygning som «STREAM» i Tink/age):
 *   «SKJLAAS1» (8) | salt (16) | nonce-prefiks (7) | segment 0 | segment 1 | …
 * Hvert segment er høyst 64 KiB klartekst + 16 byte tag. Segmentnøkkelen er HKDF-SHA256(filnøkkel, salt), og noncen er
 * prefiks (7) + segmentnummer (4, big-endian) + 1 hvis det er siste segment (1). Da oppdages bytting, fjerning og
 * avkapping av segmenter, og en fil kan leses fra et vilkårlig sted (Range) uten å dekryptere alt før.
 */
export const MAGI = Buffer.from('SKJLAAS1');
export const SEG = 64 * 1024;
const TAG = 16;
export const HODE = MAGI.length + 16 + 7;
const INFO = Buffer.from('skjold-drive laast fil v1');

export interface KdfParam {
  N: number;
  r: number;
  p: number;
}

// scrypt med N = 2^17 bruker 128 MiB minne. Én avledning om gangen, så mange forsøk samtidig ikke fyller minnet.
let kø: Promise<unknown> = Promise.resolve();
export function avledPassord(passord: string, salt: Buffer, k: KdfParam): Promise<Buffer> {
  const neste = kø.catch(() => undefined).then(
    () =>
      new Promise<Buffer>((res, rej) =>
        scryptCb(passord.normalize('NFC'), salt, 32, { N: k.N, r: k.r, p: k.p, maxmem: 160 * k.N * k.r }, (e, b) => (e ? rej(e) : res(b))),
      ),
  );
  kø = neste;
  return neste;
}

export const avledGjenoppretting = (nokkel: Buffer, salt: Buffer): Buffer => Buffer.from(hkdfSync('sha256', nokkel, salt, 'skjold-drive laast gjenoppretting v1', 32));

/** Pakk en nøkkel: iv (12) | kryptert | tag (16), base64. `aad` binder den til stedet den hører til. */
export function pakk(nokkel: Buffer, innhold: Buffer, aad: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', nokkel, iv);
  c.setAAD(Buffer.from(aad));
  const ut = Buffer.concat([c.update(innhold), c.final()]);
  return Buffer.concat([iv, ut, c.getAuthTag()]).toString('base64');
}

/** Pakk opp. Gir null ved feil nøkkel eller endret innhold. */
export function pakkOpp(nokkel: Buffer, pakket: string, aad: string): Buffer | null {
  try {
    const b = Buffer.from(pakket, 'base64');
    if (b.length < 12 + TAG) return null;
    const d = createDecipheriv('aes-256-gcm', nokkel, b.subarray(0, 12));
    d.setAAD(Buffer.from(aad));
    d.setAuthTag(b.subarray(b.length - TAG));
    return Buffer.concat([d.update(b.subarray(12, b.length - TAG)), d.final()]);
  } catch {
    return null;
  }
}

export const like = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);

// ---------- gjenopprettingsnøkkelen ----------
const B32 = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** 30 byte tilfeldig som 48 tegn i grupper på fire: «ABCD-EFGH-…». Lett å skrive av, ingen 0/O og 1/I. */
export function nyGjenopprettingsnokkel(): { tekst: string; nokkel: Buffer } {
  const b = randomBytes(30);
  let bits = 0;
  let v = 0;
  let s = '';
  for (const x of b) {
    v = (v << 8) | x;
    bits += 8;
    while (bits >= 5) {
      s += B32[(v >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return { tekst: s.match(/.{4}/g)!.join('-'), nokkel: b };
}

/** Les en gjenopprettingsnøkkel tilbake (store/små bokstaver, mellomrom og bindestreker er likegyldige). */
export function lesGjenopprettingsnokkel(t: string): Buffer | null {
  const s = String(t ?? '').toUpperCase().replace(/[\s-]/g, '');
  if (s.length !== 48) return null;
  let bits = 0;
  let v = 0;
  const ut: number[] = [];
  for (const ch of s) {
    const i = B32.indexOf(ch);
    if (i < 0) return null;
    v = ((v << 5) | i) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      ut.push((v >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return ut.length === 30 ? Buffer.from(ut) : null;
}

// ---------- filer ----------
const segNokkel = (fk: Buffer, salt: Buffer) => Buffer.from(hkdfSync('sha256', fk, salt, INFO, 32));
const nonce = (prefiks: Buffer, i: number, siste: boolean) => {
  const n = Buffer.alloc(12);
  prefiks.copy(n, 0);
  n.writeUInt32BE(i, 7);
  n[11] = siste ? 1 : 0;
  return n;
};

function krypterSeg(k: Buffer, prefiks: Buffer, i: number, siste: boolean, data: Buffer) {
  const c = createCipheriv('aes-256-gcm', k, nonce(prefiks, i, siste));
  return Buffer.concat([c.update(data), c.final(), c.getAuthTag()]);
}

function dekrypterSeg(k: Buffer, prefiks: Buffer, i: number, siste: boolean, data: Buffer) {
  if (data.length < TAG) throw new Error('Den krypterte filen er ødelagt');
  const d = createDecipheriv('aes-256-gcm', k, nonce(prefiks, i, siste));
  d.setAuthTag(data.subarray(data.length - TAG));
  try {
    return Buffer.concat([d.update(data.subarray(0, data.length - TAG)), d.final()]);
  } catch {
    throw new Error('Den krypterte filen er ødelagt eller har feil nøkkel');
  }
}

/** Strøm som krypterer. */
export function krypterStrom(fk: Buffer): Transform {
  const salt = randomBytes(16);
  const prefiks = randomBytes(7);
  const k = segNokkel(fk, salt);
  let venter: Buffer = Buffer.alloc(0);
  let i = 0;
  let startet = false;
  const hode = (t: Transform) => {
    if (!startet) t.push(Buffer.concat([MAGI, salt, prefiks]));
    startet = true;
  };
  return new Transform({
    transform(chunk: Buffer, _e, cb) {
      hode(this);
      venter = venter.length ? Buffer.concat([venter, chunk]) : chunk;
      // Et segment sendes først når vi vet at det ikke er det siste (det kommer mer etter det).
      while (venter.length > SEG) {
        this.push(krypterSeg(k, prefiks, i++, false, venter.subarray(0, SEG)));
        venter = venter.subarray(SEG);
      }
      cb();
    },
    flush(cb) {
      hode(this);
      this.push(krypterSeg(k, prefiks, i, true, venter));
      cb();
    },
  });
}

/** Strøm som dekrypterer en hel fil. Kaster hvis noe er endret eller kappet av. */
export function dekrypterStrom(fk: Buffer): Transform {
  let hode: Buffer | null = null;
  let k: Buffer;
  let prefiks: Buffer;
  let venter: Buffer = Buffer.alloc(0);
  let i = 0;
  const lesHode = () => {
    if (hode || venter.length < HODE) return;
    hode = venter.subarray(0, HODE);
    if (!hode.subarray(0, MAGI.length).equals(MAGI)) throw new Error('Filen er ikke kryptert av Skjold Drive');
    k = segNokkel(fk, hode.subarray(8, 24));
    prefiks = hode.subarray(24, 31);
    venter = venter.subarray(HODE);
  };
  return new Transform({
    transform(chunk: Buffer, _e, cb) {
      try {
        venter = venter.length ? Buffer.concat([venter, chunk]) : chunk;
        lesHode();
        if (hode) {
          while (venter.length > SEG + TAG) {
            this.push(dekrypterSeg(k, prefiks, i++, false, venter.subarray(0, SEG + TAG)));
            venter = venter.subarray(SEG + TAG);
          }
        }
        cb();
      } catch (e) {
        cb(e as Error);
      }
    },
    flush(cb) {
      try {
        lesHode();
        if (!hode) throw new Error('Den krypterte filen er for kort');
        this.push(dekrypterSeg(k, prefiks, i, true, venter));
        cb();
      } catch (e) {
        cb(e as Error);
      }
    },
  });
}

/** Klartekststørrelsen og antall segmenter, regnet ut fra størrelsen på disken. */
export function klarStorrelse(diskStorrelse: number): { storrelse: number; segmenter: number } {
  const c = Math.max(0, diskStorrelse - HODE);
  const segmenter = Math.max(1, Math.ceil(c / (SEG + TAG)));
  return { storrelse: Math.max(0, c - segmenter * TAG), segmenter };
}

/** Les byte start..slutt (med begge) av klarteksten, uten å dekryptere segmentene før. */
export async function lesDel(abs: string, fk: Buffer, start: number, slutt: number): Promise<Readable> {
  const fh = await open(abs, 'r');
  try {
    const st = await fh.stat();
    const { segmenter } = klarStorrelse(st.size);
    const hode = Buffer.alloc(HODE);
    await fh.read(hode, 0, HODE, 0);
    if (!hode.subarray(0, MAGI.length).equals(MAGI)) throw new Error('Filen er ikke kryptert av Skjold Drive');
    const k = segNokkel(fk, hode.subarray(8, 24));
    const prefiks = Buffer.from(hode.subarray(24, 31));
    const første = Math.floor(start / SEG);
    const siste = Math.floor(slutt / SEG);
    await fh.close();
    async function* gen() {
      const h = await open(abs, 'r');
      try {
        for (let i = første; i <= siste && i < segmenter; i++) {
          const buf = Buffer.alloc(SEG + TAG);
          const { bytesRead } = await h.read(buf, 0, SEG + TAG, HODE + i * (SEG + TAG));
          const klar = dekrypterSeg(k, prefiks, i, i === segmenter - 1, buf.subarray(0, bytesRead));
          const fra = i === første ? start - i * SEG : 0;
          const til = i === siste ? slutt - i * SEG + 1 : klar.length;
          yield klar.subarray(fra, til);
        }
      } finally {
        await h.close();
      }
    }
    return Readable.from(gen());
  } catch (e) {
    await fh.close().catch(() => undefined);
    throw e;
  }
}

/** Krypter fila `fra` til `til` (en ny fil). */
export async function krypterFil(fra: string, til: string, fk: Buffer) {
  await pipeline(createReadStream(fra), krypterStrom(fk), createWriteStream(til));
}

/** Dekrypter fila `fra` til `til` (en ny fil). */
export async function dekrypterFil(fra: string, til: string, fk: Buffer) {
  await pipeline(createReadStream(fra), dekrypterStrom(fk), createWriteStream(til));
}

/** Er fila på disken kryptert av oss (starter med «SKJLAAS1»)? */
export async function erKryptert(abs: string): Promise<boolean> {
  const fh = await open(abs, 'r').catch(() => null);
  if (!fh) return false;
  try {
    const b = Buffer.alloc(MAGI.length);
    const { bytesRead } = await fh.read(b, 0, b.length, 0);
    return bytesRead === b.length && b.equals(MAGI);
  } finally {
    await fh.close();
  }
}
