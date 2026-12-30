// SHA-256 i ren JavaScript. Brukes til ID-er som skal bli like på alle enheter, ikke til hemmeligheter.
const K: number[] = []
const H0: number[] = []
{
  const rot = (x: number, n: number) => {
    const r = Math.pow(x, 1 / n)
    return ((r - Math.floor(r)) * 4294967296) | 0
  }
  for (let n = 2; K.length < 64; n++) {
    let prim = true
    for (let i = 2; i * i <= n; i++) if (n % i === 0) { prim = false; break }
    if (!prim) continue
    if (H0.length < 8) H0.push(rot(n, 2))
    K.push(rot(n, 3))
  }
}
function utf8(s: string) {
  const ut: number[] = []
  for (const tegn of s) {
    const c = tegn.codePointAt(0)!
    if (c < 0x80) ut.push(c)
    else if (c < 0x800) ut.push(0xc0 | (c >> 6), 0x80 | (c & 63))
    else if (c < 0x10000) ut.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63))
    else ut.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63))
  }
  return ut
}
export function sha256(tekst: string) {
  const b = utf8(tekst), bits = b.length * 8
  b.push(0x80)
  while (b.length % 64 !== 56) b.push(0)
  for (let i = 7; i >= 0; i--) b.push(Math.floor(bits / 2 ** (i * 8)) & 255)
  const h = [...H0], w = new Array<number>(64)
  const r = (x: number, n: number) => (x >>> n) | (x << (32 - n))
  for (let p = 0; p < b.length; p += 64) {
    for (let i = 0; i < 16; i++) w[i] = (b[p + i * 4] << 24) | (b[p + i * 4 + 1] << 16) | (b[p + i * 4 + 2] << 8) | b[p + i * 4 + 3]
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15], y = w[i - 2]
      w[i] = (w[i - 16] + (r(x, 7) ^ r(x, 18) ^ (x >>> 3)) + w[i - 7] + (r(y, 17) ^ r(y, 19) ^ (y >>> 10))) | 0
    }
    let [a, bb, c, d, e, f, g, hh] = h
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0
      const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & bb) ^ (a & c) ^ (bb & c))) | 0
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0
    }
    const n = [a, bb, c, d, e, f, g, hh]
    for (let i = 0; i < 8; i++) h[i] = (h[i] + n[i]) | 0
  }
  return h.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('')
}
/** ID-en til neste forekomst av en oppgave som gjentas. Lik på alle enheter (KONTRAKT6). */
export const nesteId = (id: string) => sha256('huske6:' + id).slice(0, 32)
/** Fast ny ID for en gammel ID som ikke følger kontrakten. */
export const gammelId = (slag: string, id: string) => 'g' + sha256('huske5:' + slag + ':' + id).slice(0, 31)
