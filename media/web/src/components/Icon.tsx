// Small hand-drawn icon set (24×24, stroke based). Original artwork.
import type { SVGProps } from 'react';

const PATHS = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  film: 'M4 4h16v16H4zM8 4v16M16 4v16M4 8h4M4 12h4M4 16h4M16 8h4M16 12h4M16 16h4',
  tv: 'M3 6h18v12H3zM8 21h8M12 18v3M8 2l4 4 4-4',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.5-4.5',
  download: 'M12 3v12M7 10l5 5 5-5M4 19h16',
  settings:
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  play: 'M7 4.5v15a.8.8 0 0 0 1.2.7l12-7.5a.8.8 0 0 0 0-1.4l-12-7.5A.8.8 0 0 0 7 4.5z',
  pause: 'M7 4h3v16H7zM14 4h3v16h-3z',
  check: 'M4 12.5 9 17.5 20 6.5',
  heart: 'M12 20s-7.5-4.6-9.2-9.3C1.6 7.4 3.8 4 7.2 4c2 0 3.6 1.1 4.8 2.7C13.2 5.1 14.8 4 16.8 4c3.4 0 5.6 3.4 4.4 6.7C19.5 15.4 12 20 12 20z',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  close: 'M6 6l12 12M18 6 6 18',
  back: 'M15 5l-7 7 7 7',
  chevronLeft: 'M15 5l-7 7 7 7',
  chevronRight: 'M9 5l7 7-7 7',
  chevronDown: 'M5 9l7 7 7-7',
  replay10: 'M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4M10 10v5M13 10h2.5v5H13z',
  forward10: 'M20 12a8 8 0 1 1-2.4-5.7M20 4v4h-4M10 10v5M13 10h2.5v5H13z',
  volume: 'M4 9h4l5-4v14l-5-4H4zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12',
  volumeLow: 'M4 9h4l5-4v14l-5-4H4zM16.5 8.5a5 5 0 0 1 0 7',
  mute: 'M4 9h4l5-4v14l-5-4H4zM17 9l5 6M22 9l-5 6',
  fullscreen: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  exitFullscreen: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
  pip: 'M3 5h18v14H3zM12 12h7v5h-7z',
  subtitles: 'M3 5h18v14H3zM7 11h4M13 11h4M7 15h6M15 15h2',
  audio: 'M9 18V6l11-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  quality: 'M4 6h16M4 12h16M4 18h16M8 4v4M16 10v4M11 16v4',
  skip: 'M5 5v14l9-7zM15 5h3v14h-3z',
  next: 'M5 5v14l9-7zM17 5h2v14h-2z',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  refresh: 'M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4',
  wand: 'M4 20 16 8M14 4v2M18 6h2M18 10v2M10 4h-2M15 7l2 2',
  scissors: 'M6 7a2.5 2.5 0 1 0 0-.01M6 17a2.5 2.5 0 1 0 0 .01M8 8l12 10M8 16 20 6',
  folder: 'M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  upload: 'M12 21V9M7 14l5-5 5 5M4 5h16',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  filter: 'M4 5h16l-6 8v6l-4-2v-4z',
  sort: 'M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4',
  library: 'M4 4h4v16H4zM10 4h4v16h-4zM16 5l3.5-1 3 15.5-3.5 1z',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-5M12 8h.01',
  logout: 'M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 16l-4-4 4-4M6 12h11',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  menu: 'M4 7h16M4 12h16M4 17h16',
  arrowLeft: 'M19 12H5M11 6l-6 6 6 6',
  arrowRight: 'M5 12h14M13 6l6 6-6 6',
  activity: 'M3 12h4l3-7 4 14 3-7h4',
  checkCircle: 'M12 21.5a9.5 9.5 0 1 0 0-19 9.5 9.5 0 0 0 0 19zM7.8 12.3l2.9 2.9 5.5-5.6',
  share: 'M12 15V3M7.5 7.5 12 3l4.5 4.5M5 11v8.5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V11',
  sparkles: 'M12 3l1.8 4.6L18.5 9.5l-4.7 1.9L12 16l-1.8-4.6L5.5 9.5l4.7-1.9zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8zM5 15l.6 1.4L7 17l-1.4.6L5 19l-.6-1.4L3 17l1.4-.6z',
  stack: 'M7 3h10M5 6.5h14M3.5 10h17v10.5h-17z',
  grid: 'M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4zM4 16h4v4H4zM10 16h4v4h-4zM16 16h4v4h-4z',
  pencil: 'M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19zM14.5 6.5l3 3',
  chevronUp: 'M5 15l7-7 7 7',
  tag: 'M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9zM7.5 7.5h.01',
  shield: 'M12 3 4.5 6v5.5c0 4.6 3.2 8.2 7.5 9.5 4.3-1.3 7.5-4.9 7.5-9.5V6z',
  moreVertical: 'M12 5h.01M12 12h.01M12 19h.01',
  /** Nål: fest til sidepanelet */
  pin: 'M9 3.5h6l-1 6.5 3.5 3.5h-11L10 10zM12 13.5V21',
  /** Nål med strek: fjern fra sidepanelet */
  pinOff: 'M9 3.5h6l-1 6.5 3.5 3.5h-11L10 10zM12 13.5V21M3.5 3.5l17 17',
  /** Håndtak for å dra (endre rekkefølge) */
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  /** Skann: hjørner rundt en linje */
  scan: 'M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4M4 12h16',
  caretDown: 'M7 10l5 5 5-5z',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  minimize: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
  maximize: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  wrench: 'M14.6 3.6a5 5 0 0 0-5.5 6.9l-5.6 5.6a2.12 2.12 0 0 0 3 3l5.6-5.6a5 5 0 0 0 6.9-5.5l-3.2 3.2-2.9-.6-.6-2.9z',
  cast: 'M3 8V6a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-6M3 12a7 7 0 0 1 7 7M3 16a3 3 0 0 1 3 3M3 19h.01',
  airplay: 'M6 17H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-2M12 14l5 6H7z',
  bookmark: 'M6 3.5h12a.5.5 0 0 1 .5.5v16.5L12 16l-6.5 4.5V4a.5.5 0 0 1 .5-.5z',
  image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.5 9.5h.01',
  list: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01',
  shuffle: 'M3 7h3.5c2 0 3.2 1 4.3 2.7l2.4 4.6c1.1 1.7 2.3 2.7 4.3 2.7H21M18 14l3 3-3 3M3 17h3.5c1.3 0 2.2-.4 3-1.2M13.5 8.2c.8-.8 1.7-1.2 3-1.2H21M18 4l3 3-3 3',
  queueNext: 'M3 6h12M3 12h8M3 18h8M15 11v8l6-4z',
  queueAdd: 'M3 6h14M3 12h14M3 18h8M18 15v6M15 18h6',
  waveform: 'M3 12h2M7 8v8M11 4v16M15 7v10M19 10v4M21 12h0',
  music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  thumbsUp: 'M7 10v10H4V10zM7 10l4-7a2 2 0 0 1 2.6 2.4L12.5 9H19a2 2 0 0 1 2 2.3l-1.3 7A2 2 0 0 1 17.7 20H7',
  thumbsDown: 'M7 14V4H4v10zM7 14l4 7a2 2 0 0 0 2.6-2.4L12.5 15H19a2 2 0 0 0 2-2.3l-1.3-7A2 2 0 0 0 17.7 4H7',
  circle: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  record: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6z',
  trailer: 'M3 5h18v14H3zM10 9v6l5-3z',
  /** Filmrull: spole med fire hull og et filmstykke ut nederst (trailerknappen på detaljsiden). */
  filmReel:
    'M11 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM11 19h9.5M11 9.9a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2zM11 5.2a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM11 13.8a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM6.7 9.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM15.3 9.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  calendar: 'M4 6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v14H4zM4 10h16M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01',
  downloadCloud: 'M7 18a5 5 0 0 1-.9-9.9A6 6 0 0 1 17.7 9 4.5 4.5 0 0 1 18 18M12 11v9M8.5 16.5 12 20l3.5-3.5',
  lock: 'M6 11h12v10H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 7M18 14a6 6 0 0 1 4 7',
  backspace: 'M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-6-7zM12 9l6 6M18 9l-6 6',
  previous: 'M19 5v14l-9-7zM7 5H5v14h2z',
  forward30: 'M20 12a8 8 0 1 1-2.4-5.7M20 4v4h-4M8.6 10h2.7l-1.5 2.1a1.45 1.45 0 1 1-1.4 2.4M13.2 10h2.4v5h-2.4z',
  stop: 'M7.5 6h9A1.5 1.5 0 0 1 18 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 16.5v-9A1.5 1.5 0 0 1 7.5 6z',
  sliders: 'M4 6h8M16 6h4M14 4v4M4 12h2M10 12h10M8 10v4M4 18h10M18 18h2M16 16v4',
} as const;

export type IconName = keyof typeof PATHS;

const FILLED: Partial<Record<IconName, true>> = { play: true, pause: true, skip: true, next: true, previous: true, stop: true, caretDown: true };

/** Icons drawn with dots that need a heavier stroke. */
const HEAVY: Partial<Record<IconName, number>> = { more: 3, dots: 3, moreVertical: 3.2, grip: 3 };

export function Icon({
  name,
  size = 20,
  filled,
  ...rest
}: { name: IconName; size?: number; filled?: boolean } & SVGProps<SVGSVGElement>) {
  const fill = filled ?? FILLED[name] ?? false;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={fill ? 0 : HEAVY[name] ?? 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

/**
 * Skjold Media-ikonet «Vifte»: fem blanke play-trekanter i vifte på dyp lilla. Samme fil som favicon
 * (public/favicon.svg, laget av media/brand/lag-ikoner.mjs).
 */
export function Logo({ size = 28 }: { size?: number }) {
  return <img src={`${import.meta.env.BASE_URL}favicon.svg`} width={size} height={size} alt="" aria-hidden="true" draggable={false} className="logo-mark" />;
}

/** Ikonet + SKJOLD-ordmerket (Sora SemiBold) i toppfeltet. */
export function Wordmark({ size = 22 }: { size?: number }) {
  return (
    <span className="wordmark" role="img" aria-label="Skjold Media">
      <Logo size={size} />
      <span className="wordmark__text" aria-hidden>
        SKJOLD
      </span>
    </span>
  );
}
