// Samme brytpunkter og radfordeling som i web-m3. Høydene brukes også når
// listen anslår posisjonen til måneder som ennå ikke er hentet.
export const webMarg = (w: number) => w <= 700 ? 13 : w <= 959 ? 20 : w <= 1240 ? 22 : 28;
export const minneHoyde = (w: number) => w <= 700 ? 164 : w <= 959 ? 175 : Math.max(184, Math.min(270, w * .155));
export const webKolonner = (bredde: number, niva: number) =>
  Math.max(2, Math.round((bredde - 70) / [224,180,145,116,94,76][niva]));

export function webRader<T extends { width?: number | null; height?: number | null }>(
  bilder: T[], kolonner: number, bredde: number, gap: number, flyt: boolean,
) {
  const antall = Math.ceil(bilder.length / kolonner);
  const rader = [];
  let start = 0;
  for (let i = 0; i < antall; i++) {
    const n = flyt ? Math.ceil((bilder.length - start) / (antall - i)) : kolonner;
    const rad = bilder.slice(start, start + n);
    const forhold = rad.map(a => flyt && a.width && a.height ? Math.max(.55, Math.min(2, a.width / a.height)) : 1);
    const sum = flyt ? forhold.reduce((a,b) => a+b, 0) : kolonner;
    const plass = bredde - gap * (n - 1);
    const h = flyt ? Math.max(120, Math.round((bredde + 4) / (kolonner * 1.14))) : plass / kolonner;
    const bredder = forhold.map(f => flyt && n === 1 ? Math.min(plass, h * 1.7) : plass * f / sum);
    rader.push({ bilder: rad, bredder, h, start: i === 0, slutt: i === antall - 1 });
    start += n;
  }
  return rader;
}
