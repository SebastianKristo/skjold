// De ti logoene fra designet (runde 4: Vinyl × Glimt) som ren SVG-markup i en 100×100-boks.
// Brukes både av appen (react-native-svg SvgXml) og av scripts/make-icons.ts som lager app-ikonene.
// Ingen <use>, så alle SVG-motorer tegner dem likt.

const SP = 'M50 6C54 36 64 46 94 50 64 54 54 64 50 94 46 64 36 54 6 50 36 46 46 36 50 6z';
const ARM = 'M50 50 37.75 37.75C44.5 31 48 21 50 6 52 21 55.5 31 62.25 37.75z';
const REC =
  '<circle cx="50" cy="50" r="46" fill="#221B2E"/><g fill="none" stroke="#3E3350" stroke-width="1.6"><circle cx="50" cy="50" r="40"/><circle cx="50" cy="50" r="34"/><circle cx="50" cy="50" r="28"/></g>' +
  '<path d="M20 32A34 34 0 0 1 36 18" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="3" stroke-linecap="round"/>';
const PLAY = (fill: string) => `<path d="M45.5 42.5v15l12.5-7.5z" fill="${fill}" stroke="${fill}" stroke-width="2.5" stroke-linejoin="round"/>`;
const star = (fill: string, x: number, y: number, s: number, extra = '') =>
  `<path d="${SP}" fill="${fill}" ${extra} transform="translate(${x} ${y}) scale(${s}) translate(-50 -50)"/>`;

export interface LogoDef {
  id: string;
  name: string;
  group: string;
  svg: string; // innmaten, viewBox 0 0 100 100
}

/** Skjold-play: Skjold Lab-skjoldet med en play-knapp (standard fra nov. 2026). */
export const MUSIC_LAYERS = ["<path d=\"M50 7 87 18.5V47C87 71.5 71 86 50 93.5 29 86 13 71.5 13 47V18.5z\" fill=\"#ff5148\"/>", "<path d=\"M50 7 87 18.5V47C87 71.5 71 86 50 93.5z\" fill=\"#ff7363\"/><path d=\"M29 36Q50 23 71 36M34 47Q50 37 66 47\" stroke=\"#15131b\" stroke-width=\"6.5\" fill=\"none\" stroke-linecap=\"round\"/>", "<path d=\"M44 55V72L59 63.5Z\" stroke=\"white\" stroke-width=\"4\" stroke-linejoin=\"round\" fill=\"white\"/>"] as const;

export const LOGOS: LogoDef[] = [
  {
    id: 'skjold-play', name: 'Skjoldpuls', group: 'Standard',
    svg: MUSIC_LAYERS.join(""),
  },
  { id: 'vinyl', name: 'Vinyl ren', group: 'Vinyl', svg: `${REC}<circle cx="50" cy="50" r="18" fill="#FF6B5A"/>${PLAY('#fff')}` },
  {
    id: 'vinyl-regnbue', name: 'Vinyl regnbue', group: 'Vinyl',
    svg: `${REC}<path d="M50 50V32A18 18 0 0 1 68 50z" fill="#FFC247"/><path d="M50 50H68A18 18 0 0 1 50 68z" fill="#FF6B5A"/><path d="M50 50V68A18 18 0 0 1 32 50z" fill="#E8457C"/><path d="M50 50H32A18 18 0 0 1 50 32z" fill="#9B5CF6"/>${PLAY('#fff')}`,
  },
  { id: 'glimtplate', name: 'Glimtplate', group: 'Vinyl × Glimt', svg: `${REC}${star('#FFC247', 50, 50, 0.46)}<circle cx="50" cy="50" r="3" fill="#221B2E"/>` },
  {
    id: 'stjerne-plate', name: 'Stjerne på plate', group: 'Vinyl × Glimt',
    svg: `<circle cx="44" cy="56" r="40" fill="#221B2E"/><g fill="none" stroke="#3E3350" stroke-width="1.6"><circle cx="44" cy="56" r="33"/><circle cx="44" cy="56" r="26"/></g><circle cx="44" cy="56" r="14" fill="#FF6B5A"/><circle cx="44" cy="56" r="3" fill="#221B2E"/>${star('#FFC247', 72, 27, 0.5, 'stroke="#07060A" stroke-width="5"')}`,
  },
  {
    id: 'glimt-fasett', name: 'Glimt fasett', group: 'Glimt',
    svg: ['#FFC247', '#FF6B5A', '#E8457C', '#9B5CF6'].map((c, i) => `<path d="${ARM}" fill="${c}" transform="rotate(${i * 90} 50 50)"/>`).join('') +
      '<path d="M46 43v14l11-7z" fill="#07060A" stroke="#07060A" stroke-width="2.5" stroke-linejoin="round"/>',
  },
  {
    id: 'glimt-ring', name: 'Glimt i ring', group: 'Glimt',
    svg: '<g fill="none" stroke-width="5" transform="rotate(-90 50 50)">' +
      ['#FFC247', '#FF6B5A', '#E8457C', '#9B5CF6'].map((c, i) => `<circle cx="50" cy="50" r="44" stroke="${c}" stroke-dasharray="69.1 207.3" stroke-dashoffset="${-69.1 * i}"/>`).join('') +
      `</g>${star('#FFC247', 50, 50, 0.72)}<path d="M46.5 44v12l9.5-6z" fill="#07060A" stroke="#07060A" stroke-width="2" stroke-linejoin="round"/>`,
  },
  {
    id: 'lysglimt', name: 'Lysglimt', group: 'Vinyl × Glimt',
    svg: `${REC}<circle cx="50" cy="50" r="15" fill="#9B5CF6"/><path d="M46.5 44v12l9.5-6z" fill="#fff" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>${star('#fff', 29, 29, 0.3)}`,
  },
  {
    id: 'plateomslag', name: 'Plateomslag', group: 'Vinyl × Glimt',
    svg: '<circle cx="62" cy="50" r="34" fill="#221B2E"/><g fill="none" stroke="#3E3350" stroke-width="1.6"><circle cx="62" cy="50" r="28"/><circle cx="62" cy="50" r="22"/></g><circle cx="62" cy="50" r="11" fill="#FFC247"/><rect x="8" y="14" width="58" height="72" rx="9" fill="#FF6B5A"/>' +
      star('#fff', 37, 50, 0.44),
  },
  { id: 'glimtplate-mono', name: 'Glimtplate mono', group: 'Vinyl × Glimt', svg: `${REC}${star('#F6F3FA', 50, 50, 0.5)}<circle cx="50" cy="50" r="3" fill="#221B2E"/>` },
  {
    id: 'stjerneskudd', name: 'Stjerneskudd', group: 'Glimt',
    svg: `${star('#FFC247', 44, 56, 0.8)}${star('#FF6B5A', 80, 20, 0.3)}${star('#9B5CF6', 86, 44, 0.16)}<path d="M40 49v14l11-7z" fill="#07060A" stroke="#07060A" stroke-width="2.5" stroke-linejoin="round"/>`,
  },
];

export const DEFAULT_LOGO = 'skjold-play';

export function logoSvg(id: string, opts: { background?: string; padding?: number } = {}): string {
  const def = LOGOS.find((l) => l.id === id) ?? LOGOS.find((l) => l.id === DEFAULT_LOGO)!;
  const pad = opts.padding ?? 0;
  const box = 100 + pad * 2;
  const bg = opts.background ? `<rect x="${-pad}" y="${-pad}" width="${box}" height="${box}" fill="${opts.background}"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${box} ${box}">${bg}${def.svg}</svg>`;
}

/** Navnet ikonet har i den native appen (PascalCase), f.eks. «vinyl-regnbue» → «VinylRegnbue». */
export function nativeIconName(id: string): string {
  return id.split('-').map((p) => p[0].toUpperCase() + p.slice(1)).join('');
}

const [shield, detail, play] = MUSIC_LAYERS;
const [shade, waves] = detail.split('<path d="M29');
export const MUSIC_START = [
  shield + shade,
  play,
  '<path d="M34' + waves.split('M34')[1],
  '<path d="M29' + waves.replace('M34 47Q50 37 66 47',''),
] as const;
