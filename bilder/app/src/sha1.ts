// SHA-1 i biter, så store videoer kan sjekksummeres uten å lese hele filen inn i minnet.
// Serveren lagrer sjekksummen som SHA-1 (assets.checksum), og /api/assets/check bruker den.

export class Sha1 {
  private h = new Uint32Array([0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0]);
  private buf = new Uint8Array(64);
  private bufLen = 0;
  private total = 0;
  private w = new Uint32Array(80);

  update(data: Uint8Array): this {
    let i = 0;
    this.total += data.length;
    if (this.bufLen) {
      const take = Math.min(64 - this.bufLen, data.length);
      this.buf.set(data.subarray(0, take), this.bufLen);
      this.bufLen += take;
      i = take;
      if (this.bufLen === 64) { this.block(this.buf, 0); this.bufLen = 0; }
    }
    for (; i + 64 <= data.length; i += 64) this.block(data, i);
    if (i < data.length) { this.buf.set(data.subarray(i), 0); this.bufLen = data.length - i; }
    return this;
  }

  private block(d: Uint8Array, o: number) {
    const w = this.w;
    for (let t = 0; t < 16; t++) w[t] = (d[o + t * 4] << 24) | (d[o + t * 4 + 1] << 16) | (d[o + t * 4 + 2] << 8) | d[o + t * 4 + 3];
    for (let t = 16; t < 80; t++) { const x = w[t - 3] ^ w[t - 8] ^ w[t - 14] ^ w[t - 16]; w[t] = (x << 1) | (x >>> 31); }
    let [a, b, c, e, f] = [this.h[0], this.h[1], this.h[2], this.h[3], this.h[4]];
    for (let t = 0; t < 80; t++) {
      let k: number, fn: number;
      if (t < 20) { fn = (b & c) | (~b & e); k = 0x5a827999; }
      else if (t < 40) { fn = b ^ c ^ e; k = 0x6ed9eba1; }
      else if (t < 60) { fn = (b & c) | (b & e) | (c & e); k = 0x8f1bbcdc; }
      else { fn = b ^ c ^ e; k = 0xca62c1d6; }
      const tmp = (((a << 5) | (a >>> 27)) + fn + f + k + w[t]) >>> 0;
      f = e; e = c; c = ((b << 30) | (b >>> 2)) >>> 0; b = a; a = tmp;
    }
    this.h[0] = (this.h[0] + a) >>> 0; this.h[1] = (this.h[1] + b) >>> 0; this.h[2] = (this.h[2] + c) >>> 0;
    this.h[3] = (this.h[3] + e) >>> 0; this.h[4] = (this.h[4] + f) >>> 0;
  }

  hex(): string {
    const bits = this.total * 8;
    const pad = new Uint8Array(((this.bufLen < 56 ? 56 : 120) - this.bufLen) + 8);
    pad[0] = 0x80;
    const hi = Math.floor(bits / 2 ** 32), lo = bits >>> 0;
    const n = pad.length;
    pad[n - 8] = hi >>> 24; pad[n - 7] = (hi >>> 16) & 255; pad[n - 6] = (hi >>> 8) & 255; pad[n - 5] = hi & 255;
    pad[n - 4] = lo >>> 24; pad[n - 3] = (lo >>> 16) & 255; pad[n - 2] = (lo >>> 8) & 255; pad[n - 1] = lo & 255;
    const total = this.total;
    this.update(pad);
    this.total = total;
    return Array.from(this.h).map((x) => x.toString(16).padStart(8, '0')).join('');
  }
}

export function sha1Hex(data: Uint8Array): string {
  return new Sha1().update(data).hex();
}

type Lesemodus = typeof import('expo-file-system').FileMode.ReadOnly;
type Leser = Pick<import('expo-file-system').FileHandle, 'readBytes' | 'close'>;

// Android kan gi lesetilgang til originalen uten skrivetilgang. Standardmodusen krever begge.
export async function sha1FraFil(fil: { open(modus: Lesemodus): Leser }, modus: { ReadOnly: Lesemodus }) {
  const handle = fil.open(modus.ReadOnly);
  const h = new Sha1();
  try {
    for (;;) {
      const chunk = await handle.readBytes(1024 * 1024);
      if (!chunk.length) break;
      h.update(chunk);
    }
  } finally {
    handle.close();
  }
  return h.hex();
}
