// Tegningene i «Hva er nytt»-arket for web-klientene (Drive-web, Drive og Kontor for Mac og Windows). Egne, enkle motiver
// i Skjold-stil: mørke flater (#141416), hvitt papir og Skjold-gull, på den gule bakgrunnen i arket.
// Expo-appene har de samme tegningene i drive/app/src/core/nyhetstegninger.ts, og Skjold Skriv har sine i
// skriv/apps/web/src/nyheter/tegninger.ts. Tegner du en ny, legg den til i den fila som trenger den.
// Bare enkle former (rect, circle, path) uten <style>, så de også tegnes av react-native-svg.

const M = '#141416', M2 = '#232325', M3 = '#3a3a3c', P = '#f2f2ee', P2 = '#c9c9c4', G = '#F0C46A', G2 = '#D9A441';
const svg = (innhold: string) => `<svg viewBox="0 0 240 200" aria-hidden="true" focusable="false">${innhold}</svg>`;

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

export const TEGNINGER: Record<string, string> = {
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

  // En lås og en kode på seks sifre.
  tofaktor: svg(`
    <rect x="70" y="12" width="100" height="182" rx="22" fill="${M}"/>
    <rect x="76" y="18" width="88" height="170" rx="17" fill="${M2}"/>
    <path d="M108 66V56a12 12 0 0 1 24 0v10" stroke="${G}" stroke-width="6" fill="none"/>
    <rect x="100" y="64" width="40" height="32" rx="8" fill="${G}"/>
    <circle cx="120" cy="78" r="4" fill="${M}"/><rect x="118" y="80" width="4" height="9" rx="2" fill="${M}"/>
    ${[0, 1, 2, 3, 4, 5].map((k) => `<rect x="${84 + k * 12.5}" y="112" width="10" height="16" rx="3" fill="${P}"/><circle cx="${89 + k * 12.5}" cy="120" r="2.2" fill="${M}"/>`).join('')}
    <rect x="86" y="146" width="68" height="16" rx="8" fill="${G2}"/>`),

  // «Logg inn med Skjold»: den hvite knappen med merket, i et nettleservindu.
  'skjold-login': svg(`
    <rect x="22" y="26" width="196" height="148" rx="16" fill="${M}"/>
    <circle cx="38" cy="42" r="4" fill="${M3}"/><circle cx="51" cy="42" r="4" fill="${M3}"/><circle cx="64" cy="42" r="4" fill="${M3}"/>
    <rect x="82" y="37" width="118" height="10" rx="5" fill="${M2}"/>
    <rect x="44" y="70" width="70" height="9" rx="4" fill="${P2}"/>
    <rect x="44" y="96" width="152" height="40" rx="20" fill="${P}"/>
    ${merke(62, 107, 30, M, G2)}
    <rect x="104" y="111" width="74" height="9" rx="4" fill="${M}"/>
    <rect x="44" y="148" width="152" height="10" rx="5" fill="${M3}"/>`),

  // Kontorprogram-oppsett: tittellinje, bånd med faner, siden og statuslinja med zoom.
  kontorprogram: svg(`
    <rect x="14" y="24" width="212" height="156" rx="14" fill="${M}"/>
    <circle cx="28" cy="38" r="4" fill="#e7735f"/><circle cx="40" cy="38" r="4" fill="${G2}"/><circle cx="52" cy="38" r="4" fill="#7fc98f"/>
    <rect x="66" y="34" width="22" height="9" rx="4.5" fill="${G2}"/><rect x="94" y="35" width="50" height="7" rx="3.5" fill="${M3}"/>
    ${[0, 1, 2, 3, 4].map((k) => `<rect x="${24 + k * 34}" y="54" width="26" height="6" rx="3" fill="${k === 0 ? G : M3}"/>`).join('')}
    <rect x="22" y="66" width="196" height="20" rx="6" fill="${M2}"/>
    ${[0, 1, 2, 3, 4, 5, 6].map((k) => `<rect x="${30 + k * 26}" y="71" width="12" height="10" rx="3" fill="${M3}"/>`).join('')}
    <rect x="72" y="94" width="96" height="70" rx="4" fill="${P}"/>
    <rect x="82" y="102" width="42" height="7" rx="3" fill="${M}"/>
    ${linjer(82, 116, [76, 70, 74, 52], 10, 4)}
    <rect x="22" y="168" width="40" height="5" rx="2.5" fill="${M3}"/><rect x="160" y="169" width="44" height="3" rx="1.5" fill="${M3}"/><circle cx="186" cy="170.5" r="4" fill="${P}"/>`),
};
