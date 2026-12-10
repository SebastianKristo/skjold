import type { StromApner } from '../src/mediefiler.js';

// Falske radiostrømmer med ICY-metadata til testene.

/**
 * Lag en ICY-strøm: lyd i blokker på `metaint` byte, og etter hver blokk metadata med tittelen
 * til lyden som kommer etterpå (tom blokk når tittelen er den samme som sist).
 */
export function icyStrom(metaint: number, deler: { lyd: Buffer; tittel: string }[]): Buffer {
  const lyd = Buffer.concat(deler.map((d) => d.lyd));
  const starter: { pos: number; tittel: string }[] = [];
  let pos = 0;
  for (const d of deler) { starter.push({ pos, tittel: d.tittel }); pos += d.lyd.length; }
  const tittelVed = (p: number) => starter.filter((s) => s.pos <= p).at(-1)!.tittel;
  const ut: Buffer[] = [];
  let sist: string | null = null;
  const meta = (t: string | null) => {
    if (t === null || t === sist) return Buffer.from([0]);
    sist = t;
    const m = Buffer.from(`StreamTitle='${t}';StreamUrl='';`);
    const len = Math.ceil(m.length / 16);
    const b = Buffer.alloc(1 + len * 16);
    b[0] = len;
    m.copy(b, 1);
    return b;
  };
  for (let i = 0; i < lyd.length; i += metaint) {
    const blokk = lyd.subarray(i, i + metaint);
    ut.push(blokk);
    if (blokk.length === metaint) ut.push(meta(i + metaint < lyd.length ? tittelVed(i + metaint) : null));
  }
  return Buffer.concat(ut);
}

export const fakeApner = (body: Buffer, headers: Record<string, string>, biter = 37): StromApner => async () => ({
  status: 200,
  headers,
  url: 'http://radio.example/strom',
  close: () => undefined,
  body: (async function* () {
    for (let i = 0; i < body.length; i += biter) yield body.subarray(i, i + biter);
  })(),
});

