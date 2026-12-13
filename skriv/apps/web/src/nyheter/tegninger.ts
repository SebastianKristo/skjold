// Tegningene i «Hva er nytt»-arket i Skjold Skriv. Egne, enkle motiver i Skjold-stil: mørke flater (#141416), hvitt
// papir og Skjold-gull, på den gule bakgrunnen i arket. Noen er de samme som i Drive (drive/web/src/nyheter/tegninger.ts).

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

  // De visuelle verktøyene: en sannhetstabell og en OG-port.
  verktoy: svg(`
    <rect x="20" y="34" width="104" height="132" rx="12" fill="${M}"/>
    <rect x="30" y="44" width="84" height="16" rx="4" fill="${M3}"/>
    ${['A', 'B', 'Q'].map((_, k) => `<rect x="${38 + k * 26}" y="49" width="14" height="6" rx="3" fill="${P2}"/>`).join('')}
    ${[[0, 0, 0], [0, 1, 0], [1, 0, 0], [1, 1, 1]].map((r, y) => r.map((v, k) => v
      ? `<rect x="${41 + k * 26}" y="${70 + y * 23}" width="8" height="14" rx="3" fill="${k === 2 ? G : P}"/>`
      : `<circle cx="${45 + k * 26}" cy="${77 + y * 23}" r="6" fill="none" stroke="${k === 2 ? G : P2}" stroke-width="3"/>`).join('')).join('')}
    <path d="M136 84h20M136 116h20M206 100h22" stroke="${M}" stroke-width="5" stroke-linecap="round"/>
    <path d="M154 70h22a30 30 0 0 1 0 60h-22z" fill="${P}" stroke="${M}" stroke-width="5" stroke-linejoin="round"/>
    <circle cx="228" cy="100" r="6" fill="${M}"/>`),

  // Norsk menylinje på Mac: Skjold Skriv, Fil, Rediger, Sett inn …, med «Sett inn» åpen.
  'mac-meny': svg(`
    <rect x="14" y="28" width="212" height="148" rx="14" fill="${M}"/>
    <rect x="14" y="28" width="212" height="22" rx="11" fill="${M2}"/>
    <rect x="26" y="36" width="34" height="7" rx="3.5" fill="${P}"/>
    ${[0, 1, 2].map((k) => `<rect x="${70 + k * 30}" y="36" width="20" height="7" rx="3.5" fill="${P2}"/>`).join('')}
    <rect x="160" y="33" width="38" height="13" rx="6.5" fill="${G2}"/><rect x="166" y="36" width="26" height="7" rx="3.5" fill="${M}"/>
    <rect x="150" y="52" width="70" height="112" rx="10" fill="${P}"/>
    ${[0, 1, 2, 3, 4, 5].map((k) => `<rect x="160" y="${64 + k * 16}" width="${[46, 40, 50, 36, 44, 38][k]}" height="6" rx="3" fill="${k === 1 ? G2 : '#8b8b86'}"/>`).join('')}
    <rect x="28" y="66" width="104" height="96" rx="4" fill="${P}"/>
    <rect x="38" y="76" width="50" height="7" rx="3" fill="${M}"/>
    ${linjer(38, 92, [84, 76, 80, 60, 72], 12, 4)}`),
};
