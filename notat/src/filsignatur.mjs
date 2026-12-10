// Signerte fil-adresser (se server/filer.js). <img src> kan ikke sende innloggingen, så appen legger en signatur per fil
// på adressen: /api/files/<id>?u=<bruker>&exp=<utløp>&sig=<signatur>. Signaturen lages med filnøkkelen fra serveren.
// HMAC-SHA256 er skrevet ut her fordi fileUrl må svare med en gang (Web Crypto er asynkron). Rene funksjoner, testet med node.

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);

export function sha256(bytes) {
  const n = bytes.length, len = ((n + 9 + 63) >> 6) << 6, m = new Uint8Array(len);
  m.set(bytes); m[n] = 0x80;
  const dv = new DataView(m.buffer);
  dv.setUint32(len - 8, Math.floor(n / 0x20000000)); dv.setUint32(len - 4, (n << 3) >>> 0);
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]), w = new Uint32Array(64);
  const r = (x, k) => (x >>> k) | (x << (32 - k));
  for (let o = 0; o < len; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15], b = w[i - 2];
      w[i] = (w[i - 16] + (r(a, 7) ^ r(a, 18) ^ (a >>> 3)) + w[i - 7] + (r(b, 17) ^ r(b, 19) ^ (b >>> 10))) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  const out = new Uint8Array(32), ov = new DataView(out.buffer);
  h.forEach((x, i) => ov.setUint32(i * 4, x));
  return out;
}

const utf8 = s => new TextEncoder().encode(String(s));
export function hmac(key, msg) {
  let k = key.length > 64 ? sha256(key) : key;
  const ki = new Uint8Array(64 + msg.length), ko = new Uint8Array(96);
  for (let i = 0; i < 64; i++) { const b = k[i] || 0; ki[i] = b ^ 0x36; ko[i] = b ^ 0x5c; }
  ki.set(msg, 64); ko.set(sha256(ki), 64);
  return sha256(ko);
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export function b64url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0), left = bytes.length - i;
    s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (left > 1 ? B64[(n >> 6) & 63] : '') + (left > 2 ? B64[n & 63] : '');
  }
  return s;
}
// Signaturen for én fil: HMAC-SHA256(filnøkkel, id), base64url, 22 tegn. Nøkkelen brukes som tekst (UTF-8), som i
// fileSig i server/filer.js.
export const fileSig = (key, id) => b64url(hmac(utf8(key), utf8(id))).slice(0, 22);

// Lager den signerte adressen for en lagret /api/files/<id>-adresse. Andre adresser kommer tilbake uendret.
// Signaturene huskes, så samme fil får samme adresse (nettleserens hurtiglager).
const memo = new Map();
export function signFileUrl(u, fk) {
  const m = String(u || '').match(/^\/api\/files\/([\w-]+)$/);
  if (!m || !fk?.key) return null;
  const k = fk.key + '|' + m[1];
  let sig = memo.get(k);
  if (!sig) { if (memo.size > 3000) memo.clear(); sig = fileSig(fk.key, m[1]); memo.set(k, sig); }
  return `${u}?u=${encodeURIComponent(fk.u)}&exp=${encodeURIComponent(fk.exp)}&sig=${sig}`;
}
