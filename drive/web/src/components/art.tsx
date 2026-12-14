import { shade } from '../format';

// Egne tegninger for Skjold Drive: mapper, tomme tilstander og flisene i appvelgeren. Alt er tegnet her (SVG).

let uid = 0;
const nextId = () => `a${++uid}`;

/** Stor mappe med ark som stikker opp, i mappens farge. Brukes på Hjem og i detaljpanelet. */
export function FolderArt({ color, size = 120 }: { color: string; size?: number }) {
  const id = nextId();
  const back = shade(color, -0.28);
  const front = shade(color, 0.08);
  const frontDark = shade(color, -0.12);
  return (
    <svg width={size} height={size * 0.78} viewBox="0 0 160 124" aria-hidden="true" class="mappe-kunst">
      <defs>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color={front} />
          <stop offset="1" stop-color={frontDark} />
        </linearGradient>
        <linearGradient id={`${id}p`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#ffffff" stop-opacity="0.96" />
          <stop offset="1" stop-color="#e9e7e0" stop-opacity="0.9" />
        </linearGradient>
      </defs>
      {/* bakside med fane */}
      <path d="M10 22a10 10 0 0 1 10-10h34l10 10h76a10 10 0 0 1 10 10v74a10 10 0 0 1-10 10H20a10 10 0 0 1-10-10z" fill={back} />
      {/* ark */}
      <rect x="26" y="20" width="96" height="70" rx="6" fill={`url(#${id}p)`} transform="rotate(-4 74 55)" />
      <rect x="38" y="26" width="96" height="70" rx="6" fill={`url(#${id}p)`} transform="rotate(3 86 61)" />
      <path d="M52 40h50M52 49h62M52 58h40" stroke="#8b8b86" stroke-opacity="0.35" stroke-width="4" stroke-linecap="round" transform="rotate(3 86 61)" />
      {/* forside */}
      <path d="M6 50a10 10 0 0 1 10-10h128a10 10 0 0 1 10 10l-4 56a10 10 0 0 1-10 9.5H20A10 10 0 0 1 10 106z" fill={`url(#${id}f)`} />
      <path d="M8 52a10 10 0 0 1 10-10h124" stroke="#ffffff" stroke-opacity="0.28" stroke-width="2" fill="none" />
    </svg>
  );
}

/** Tom Aktivitet: en kopp med damp på en ryddig bunke ark, og et merke med hake. */
export function CaughtUpArt() {
  return (
    <svg width="220" height="170" viewBox="0 0 220 170" aria-hidden="true" class="illustrasjon">
      <ellipse cx="110" cy="152" rx="82" ry="9" fill="var(--kort2)" />
      <rect x="36" y="112" width="118" height="14" rx="4" fill="var(--kort2)" stroke="var(--linje)" stroke-width="2" />
      <rect x="44" y="124" width="124" height="14" rx="4" fill="var(--kort)" stroke="var(--linje)" stroke-width="2" />
      <rect x="30" y="136" width="130" height="14" rx="4" fill="var(--kort2)" stroke="var(--linje)" stroke-width="2" />
      <path d="M72 62h56l-6 44a8 8 0 0 1-8 7H86a8 8 0 0 1-8-7z" fill="var(--aksent)" />
      <path d="M128 72h6a12 12 0 0 1 0 24h-9" fill="none" stroke="var(--aksent)" stroke-width="7" stroke-linecap="round" />
      <path d="M80 70h40" stroke="#fff" stroke-opacity="0.35" stroke-width="3" stroke-linecap="round" />
      <path d="M88 52c-6-8 6-12 0-22M102 52c-6-8 6-12 0-22M116 52c-6-8 6-12 0-22" fill="none" stroke="var(--dempet)" stroke-width="3" stroke-linecap="round" opacity="0.6" />
      <circle cx="170" cy="48" r="20" fill="var(--gronn)" />
      <path d="M161 48l6 6 12-13" fill="none" stroke="#0b0b0c" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
      <path d="M40 40l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="var(--gull)" />
    </svg>
  );
}

/** Tom Prosjekter: tre ark fra ulike mapper som samles i en ring. */
export function ProjectsArt() {
  return (
    <svg width="240" height="170" viewBox="0 0 240 170" aria-hidden="true" class="illustrasjon">
      <circle cx="120" cy="92" r="58" fill="none" stroke="var(--linje)" stroke-width="3" stroke-dasharray="4 9" stroke-linecap="round" />
      <g transform="rotate(-14 70 86)">
        <rect x="44" y="58" width="52" height="64" rx="8" fill="var(--kort)" stroke="var(--linje)" stroke-width="2" />
        <rect x="52" y="68" width="36" height="22" rx="4" fill="#7a8cff" opacity="0.85" />
        <path d="M52 100h30M52 109h20" stroke="var(--dempet)" stroke-width="3" stroke-linecap="round" opacity="0.6" />
      </g>
      <g transform="rotate(12 170 86)">
        <rect x="144" y="58" width="52" height="64" rx="8" fill="var(--kort)" stroke="var(--linje)" stroke-width="2" />
        <path d="M152 72h36M152 81h36M152 90h24M152 99h32" stroke="var(--dempet)" stroke-width="3" stroke-linecap="round" opacity="0.6" />
        <circle cx="180" cy="110" r="5" fill="#5fb3a1" />
      </g>
      <g>
        <rect x="92" y="36" width="56" height="70" rx="9" fill="var(--kort)" stroke="var(--aksent)" stroke-width="2.5" />
        <path d="M102 50h36l-8 12h-20z" fill="var(--aksent)" opacity="0.9" />
        <path d="M102 74h36M102 84h28M102 94h32" stroke="var(--dempet)" stroke-width="3" stroke-linecap="round" opacity="0.6" />
      </g>
      <path d="M120 116v22M110 128l10 10 10-10" fill="none" stroke="var(--aksent)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
      <rect x="96" y="142" width="48" height="16" rx="8" fill="var(--aksent)" opacity="0.2" />
      <path d="M36 34l3 7 7 3-7 3-3 7-3-7-7-3 7-3zM206 30l2.5 5.5 5.5 2.5-5.5 2.5-2.5 5.5-2.5-5.5-5.5-2.5 5.5-2.5z" fill="var(--gull)" />
    </svg>
  );
}

/** Generell tom tilstand: en åpen skuff med et ark. */
export function EmptyArt({ icon = 'drive' }: { icon?: string }) {
  return (
    <svg width="180" height="130" viewBox="0 0 180 130" aria-hidden="true" class="illustrasjon">
      <ellipse cx="90" cy="118" rx="64" ry="7" fill="var(--kort2)" />
      <rect x="58" y="18" width="64" height="60" rx="7" fill="var(--kort)" stroke="var(--linje)" stroke-width="2" transform="rotate(-6 90 48)" />
      <path d="M68 34h36M68 44h44M68 54h28" stroke="var(--dempet)" stroke-width="3" stroke-linecap="round" opacity="0.5" transform="rotate(-6 90 48)" />
      <path d="M30 64h120l-8 46H38z" fill="var(--kort2)" stroke="var(--linje)" stroke-width="2" />
      <path d="M30 64l16-14h88l16 14" fill="none" stroke="var(--linje)" stroke-width="2" />
      <rect x="74" y="80" width="32" height="8" rx="4" fill={icon === 'trash' ? 'var(--dempet)' : 'var(--aksent)'} opacity="0.7" />
    </svg>
  );
}

const GLYPH: Record<string, string> = {
  musikk: 'M14 32V14l14-3v17M14 32a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM28 28a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
  media: 'M8 11h24v18H8zM17 15.5v9l7.5-4.5z',
  bilder: 'M8 11h24v18H8zM8 26l7-7 6 6 4-4 7 7M25 16h.01',
  skriv: 'M11 29l3-9 12-12 6 6-12 12zM23 11l6 6M11 29l6-3',
  notat: 'M11 8h18v24H11zM15 14h10M15 19h10M15 24h6',
  stack: 'M20 8l12 6-12 6-12-6zM8 20l12 6 12-6M8 26l12 6 12-6',
  cloud: 'M13 29h15a6 6 0 0 0 .6-12A8.5 8.5 0 0 0 12.4 19 5 5 0 0 0 13 29z',
  konto: 'M20 20a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM11 31c1-5 4.5-7.5 9-7.5s8 2.5 9 7.5',
};

/** Flisen til en Skjold-tjeneste i appvelgeren. Drive bruker selve merket. */
const LOGO: Record<string, string> = {
  musikk: '/logo/musikk.png', media: '/logo/media.png', bilder: '/logo/bilder.png', skriv: '/logo/skriv.png',
  notat: '/logo/notat.png', stack: '/logo/stack.png', backup: '/logo/backup.png', cloud: '/logo/cloud.png', kontor: '/logo/kontor.svg',
  glimt: '/logo/glimt.png', lab: '/logo/lab.png', kalender: '/logo/kalender.png',
  // Kopiert fra scripts/appvelger/logo/ av lag-appvelger.mjs (Torden-logoen lages av torden/merke/lag-merke.mjs).
  torden: '/logo/torden.png', huske: '/logo/huske.png', konto: '/logo/konto.png',
};

export function AppTileArt({ id, color, size = 44 }: { id: string; color: string; size?: number }) {
  if (id === 'drive') return <img src="/favicon.svg" width={size} height={size} alt="" style={{ borderRadius: 12 }} />;
  // De ekte logoene til tjenestene (samme som flisene i Skjold Cloud). En ukjent tjeneste tegnes som en enkel flis.
  const logo = LOGO[id];
  if (logo) return <img src={logo} width={size} height={size} alt="" style={{ borderRadius: Math.round(size * 0.27) }} />;
  const g = nextId();
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <defs>
        <linearGradient id={g} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color={color} stop-opacity="0.45" />
          <stop offset="0.6" stop-color="#18181a" />
          <stop offset="1" stop-color="#0b0b0c" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill={`url(#${g})`} />
      <rect x="0.5" y="0.5" width="39" height="39" rx="10.5" fill="none" stroke="#fff" stroke-opacity="0.08" />
      <path d={GLYPH[id] ?? GLYPH.cloud} fill="none" stroke={color} stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  );
}

/** Stort kort for en snarvei til Skriv eller Notat: et ark i appens farge med appens flis og tittelen. */
export function SnarveiArt({ app, color, tittel, utdrag }: { app: string; color: string; tittel: string; utdrag?: string }) {
  return (
    <div class="snarvei-kunst" style={{ '--app': color } as Record<string, string>}>
      <div class="snarvei-ark">
        <b>{tittel}</b>
        {utdrag ? <p>{utdrag}</p> : <span class="snarvei-linjer" aria-hidden="true"><i /><i /><i /></span>}
      </div>
      <span class="snarvei-flis"><AppTileArt id={app} color={color} size={34} /></span>
    </div>
  );
}
