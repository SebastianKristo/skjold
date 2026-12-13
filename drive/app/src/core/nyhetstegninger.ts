// Tegningene i «Hva er nytt»-arket i Expo-appene (Skjold Drive og Skjold Kontor, se components/NyheterArk.tsx).
// Ren TypeScript (SVG-tekst), så den deles med Kontor-appen på samme måte som resten av src/core. Tegnes med SvgXml.
// Egne, enkle motiver i Skjold-stil: mørke flater (#141416), hvitt papir og Skjold-gull, på den gule bakgrunnen i arket.
// Web-klientene har de samme tegningene i drive/web/src/nyheter/tegninger.ts. Bare enkle former (rect, circle, path).

const M = '#141416', M2 = '#232325', M3 = '#3a3a3c', P = '#f2f2ee', P2 = '#c9c9c4', G = '#F0C46A', G2 = '#D9A441';
const svg = (innhold: string) => `<svg viewBox="0 0 240 200">${innhold}</svg>`;

/** Skjold-merket (fem stolper) med øvre venstre hjørne i x,y og bredde b. */
export function merke(x: number, y: number, b: number, farge = P, midt = G2): string {
  const s = b / 169.12;
  const stolpe = (sx: number, h: number, f: string) =>
    `<rect x="${(x + sx * s).toFixed(1)}" y="${y.toFixed(1)}" width="${(22.06 * s).toFixed(1)}" height="${(h * s).toFixed(1)}" rx="${(11.03 * s).toFixed(1)}" fill="${f}"/>`;
  return stolpe(0, 58.82, farge) + stolpe(36.76, 88.24, farge) + stolpe(73.53, 117.65, midt) + stolpe(110.29, 88.24, farge) + stolpe(147.06, 58.82, farge);
}

/** Linjer med tekst (grå streker) fra x,y med avstand a. */
const linjer = (x: number, y: number, bredder: number[], a = 11, h = 5, f = P2) =>
  bredder.map((b, k) => `<rect x="${x}" y="${y + k * a}" width="${b}" height="${h}" rx="${h / 2}" fill="${f}"/>`).join('');

export const NYHETSTEGNINGER: Record<string, string> = {
  // En mappe med hengelås og en nøkkel ved siden av: låste mapper med eget passord.
  'laast-mappe': svg(`
    <path d="M30 56a12 12 0 0 1 12-12h40l12 12h104a12 12 0 0 1 12 12v86a12 12 0 0 1-12 12H42a12 12 0 0 1-12-12z" fill="${M}"/>
    <rect x="44" y="40" width="112" height="78" rx="8" fill="${P}" transform="rotate(-5 100 79)"/>
    ${linjer(58, 54, [60, 48, 66], 11, 5, P2)}
    <path d="M24 84a12 12 0 0 1 12-12h168a12 12 0 0 1 12 12l-4 70a12 12 0 0 1-12 11H40a12 12 0 0 1-12-11z" fill="${M2}"/>
    <path d="M104 114v-12a16 16 0 0 1 32 0v12" stroke="${G}" stroke-width="9" stroke-linecap="round" fill="none"/>
    <rect x="92" y="112" width="56" height="44" rx="10" fill="${G}"/>
    <circle cx="120" cy="130" r="6" fill="${M}"/><rect x="117" y="132" width="6" height="13" rx="3" fill="${M}"/>
    <circle cx="196" cy="40" r="14" fill="none" stroke="${M}" stroke-width="7"/>
    <path d="M186 50l-26 26M168 68l8 8M176 60l6 6" stroke="${M}" stroke-width="7" stroke-linecap="round"/>`),

  // Et ark som glir opp på telefonen, med fartslinjer og kurven det bremser ned etter.
  bevegelse: svg(`
    <path d="M40 160V104M26 148v-30M54 150v-22" stroke="${M}" stroke-width="5" stroke-linecap="round" opacity=".45"/>
    <rect x="70" y="12" width="100" height="182" rx="22" fill="${M}"/>
    <rect x="76" y="18" width="88" height="170" rx="17" fill="${M2}"/>
    ${linjer(86, 32, [52, 40, 46], 10, 5, M3)}
    <rect x="80" y="76" width="80" height="108" rx="15" fill="${P}"/>
    <rect x="110" y="82" width="20" height="4" rx="2" fill="${P2}"/>
    <rect x="90" y="96" width="44" height="8" rx="3" fill="${M}"/>
    ${linjer(90, 112, [60, 52, 58])}
    <rect x="90" y="160" width="60" height="14" rx="7" fill="${G2}"/>
    <path d="M186 172C196 120 202 86 220 62" stroke="${M}" stroke-width="5" stroke-linecap="round" fill="none"/>
    <circle cx="220" cy="62" r="8" fill="${P}" stroke="${M}" stroke-width="4"/>`),

  // iPad på tvers: sidepanel og toppfelt i glass, mapper i rutenett.
  ipad: svg(`
    <rect x="16" y="30" width="208" height="144" rx="18" fill="${M}"/>
    <rect x="23" y="37" width="194" height="130" rx="12" fill="${M2}"/>
    <rect x="29" y="43" width="58" height="118" rx="10" fill="${M3}"/>
    <rect x="35" y="52" width="30" height="5" rx="2.5" fill="${P2}"/>
    <rect x="35" y="66" width="46" height="12" rx="6" fill="${G2}"/>
    ${linjer(35, 86, [40, 34, 42, 30], 12, 5, P2)}
    <rect x="98" y="45" width="112" height="16" rx="8" fill="${M3}"/>
    <circle cx="108" cy="53" r="3" fill="${P2}"/><rect x="138" y="50" width="40" height="6" rx="3" fill="${P2}"/>
    ${[0, 1, 2].map((c) => [0, 1].map((r) => `
      <rect x="${100 + c * 38}" y="${74 + r * 44}" width="30" height="24" rx="5" fill="${G2}"/>
      <rect x="${100 + c * 38}" y="${70 + r * 44}" width="13" height="7" rx="3" fill="${G2}"/>
      <rect x="${102 + c * 38}" y="${102 + r * 44}" width="24" height="4" rx="2" fill="${P2}"/>`).join('')).join('')}`),

  // Et dokument i en konvolutt, og en gjest uten konto.
  'del-epost': svg(`
    <rect x="76" y="22" width="88" height="96" rx="9" fill="${P}"/>
    <rect x="88" y="36" width="44" height="8" rx="3" fill="${M}"/>
    ${linjer(88, 52, [64, 56, 62, 40])}
    <path d="M46 78h148v78a12 12 0 0 1-12 12H58a12 12 0 0 1-12-12z" fill="${M}"/>
    <path d="M48 82l72 50 72-50" stroke="${G}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round" fill="none"/>
    <circle cx="190" cy="152" r="26" fill="${P}" stroke="${M}" stroke-width="5"/>
    <circle cx="190" cy="145" r="8" fill="${M}"/>
    <path d="M176 166a14 12 0 0 1 28 0z" fill="${M}"/>`),

  // Appikonet i lys, mørk og tonet utgave.
  ikoner: svg(`
    <rect x="14" y="66" width="64" height="64" rx="16" fill="${P}"/>
    ${merke(28, 86, 36, M, G2)}
    <rect x="88" y="66" width="64" height="64" rx="16" fill="${M}"/>
    ${merke(102, 86, 36, P, G2)}
    <rect x="162" y="66" width="64" height="64" rx="16" fill="#2a1d06"/>
    ${merke(176, 86, 36, G, G)}
    ${linjer(30, 146, [32])}${linjer(104, 146, [32])}${linjer(178, 146, [32])}`),




  // Liquid Glass på iPhone: dokumentet med flytende glasskapsler øverst og nederst.
  'iphone-glass': svg(`
    <rect x="70" y="8" width="100" height="186" rx="24" fill="${M}"/>
    <rect x="76" y="14" width="88" height="174" rx="19" fill="${M2}"/>
    <rect x="84" y="44" width="72" height="104" rx="4" fill="${P}"/>
    <rect x="92" y="52" width="36" height="6" rx="3" fill="${M}"/>
    ${linjer(92, 64, [56, 50, 54, 40, 52, 46, 30], 10, 4)}
    <circle cx="90" cy="30" r="9" fill="${G}"/>
    <path d="M86 30.5l3 3 5-6" stroke="${M}" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="104" y="21" width="54" height="18" rx="9" fill="${P}" opacity=".28"/>
    <rect x="104" y="21" width="54" height="18" rx="9" fill="none" stroke="${P}" stroke-opacity=".55" stroke-width="1.2"/>
    ${[114, 126, 138, 150].map((x) => `<circle cx="${x}" cy="30" r="2.6" fill="${P}"/>`).join('')}
    <rect x="82" y="158" width="76" height="20" rx="10" fill="${P}" opacity=".28"/>
    <rect x="82" y="158" width="76" height="20" rx="10" fill="none" stroke="${P}" stroke-opacity=".55" stroke-width="1.2"/>
    ${[94, 108, 122, 136, 148].map((x, k) => `<rect x="${x - 4}" y="165" width="8" height="6" rx="2" fill="${k === 2 ? G : P}"/>`).join('')}`),
};
