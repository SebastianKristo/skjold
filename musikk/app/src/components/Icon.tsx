import { useFarger } from '../tema';
import { Platform } from 'react-native';
import Svg, { Path, Circle, Rect } from 'react-native-svg';

// Egne strek-ikoner (24×24), samme stil som i designet.

const STROKE: Record<string, string> = {
  cast: 'M3 8V5h18v14h-7M3 12a8 8 0 0 1 8 8M3 16a4 4 0 0 1 4 4M3 20h.01',
  sliders: 'M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M13 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  home: 'M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z',
  flag: 'M5 21V4M5 4h12l-2.5 4 2.5 4H5',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  cloud: 'M7 18h10a4 4 0 0 0 .6-8A6 6 0 0 0 6 9.5 4.3 4.3 0 0 0 7 18z',
  rain: 'M7 14h10a4 4 0 0 0 .6-8A6 6 0 0 0 6 5.5 4.3 4.3 0 0 0 7 14zM8 18l-1 3M12 18l-1 3M16 18l-1 3',
  snow: 'M7 14h10a4 4 0 0 0 .6-8A6 6 0 0 0 6 5.5 4.3 4.3 0 0 0 7 14zM8 18.5h.01M12 20.5h.01M16 18.5h.01',
  mapPin: 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  // «Hvilken sang er dette?» (lydbølger)
  waves: 'M2 10v4M6 6v12M10 3v18M14 8v8M18 5v14M22 10v4',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  speaker: 'M7 3h10a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM12 18a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM12 7.5h.01',
  phone: 'M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2',
  devices: 'M3 5h12v10H3zM6 19h6M9 15v4M18 8h3v11h-3z',
  // DLNA-spiller: en skjerm med signal (TV-er, forsterkere og høyttalere som tar imot over nettet).
  dlna: 'M3 6h18v11H3zM9 21h6M12 17v4M8.5 11.5a5 5 0 0 1 7 0M10.5 13.6a2 2 0 0 1 3 0',
  radio: 'M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM7.8 16.2a6 6 0 0 1 0-8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 19.1a10 10 0 0 1 0-14.2M19.1 4.9a10 10 0 0 1 0 14.2',
  power: "M12 2v10M6.5 5a9 9 0 1 0 11 0",
  moon: 'M20 14.5A8 8 0 1 1 9.5 4 6.5 6.5 0 0 0 20 14.5z',
  playNext: 'M4 6h10M4 12h10M4 18h7M17 9v12M17 9l4 4',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3M8 21h8',
  back15: 'M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5',
  fwd30: 'M20 12a8 8 0 1 1-2.4-5.7M20 4v4.5h-4.5',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-3.5-3.5',
  library: 'M4 4v16M9 4v16M14 4l6 15',
  book: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5M8 7h8M8 11h5',
  headphones: 'M4 15v-3a8 8 0 0 1 16 0v3M4 15h3v6H5a1 1 0 0 1-1-1zM20 15h-3v6h2a1 1 0 0 0 1-1z',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  refresh: 'M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5',
  back: 'm15 6-6 6 6 6',
  chevronDown: 'm6 9 6 6 6-6',
  chevronUp: 'm6 15 6-6 6 6',
  thumbUp: 'M7 10v11M7 10l4-7.5c1.4 0 2.5 1.3 2.2 2.7L12.6 9H19a2 2 0 0 1 2 2.3l-1.2 7.2A3 3 0 0 1 16.9 21H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z',
  thumbDown: 'M17 14V3M17 14l-4 7.5c-1.4 0-2.5-1.3-2.2-2.7l.6-3.8H5a2 2 0 0 1-2-2.3l1.2-7.2A3 3 0 0 1 7.1 3H20a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1z',
  chevronRight: 'm9 6 6 6-6 6',
  close: 'M6 6l12 12M18 6 6 18',
  bluetooth: 'M5 6l12 11-6 5V2l6 5L5 18',
  jack: 'M10 3h4v8h-4zM8 11h8v6H8zM12 17v5M10 7h4',
  usb: 'M12 21V3m-3 3 3-3 3 3M5 10v3l7 4 7-4V9M3.5 9h3v2h-3zM17.5 7h3v3h-3z',
  minus: 'M5 12h14',
  plus: 'M12 5v14M5 12h14',
  shuffle: 'M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5',
  repeat: 'm17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3',
  queue: 'M4 6h12M4 12h12M4 18h8M18 14v6l4-3z',
  history: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2',
  server: 'M5 4h14a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM5 13h14a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2zM7 7.5h.01M7 16.5h.01',
  sidebar: 'M6 4h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM9 4v16',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12h2M3 12h2M12 3v2M12 19v2M17 7l1.4-1.4M5.6 18.4 7 17M17 17l1.4 1.4M5.6 5.6 7 7',
  airplay: 'M5 17H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-1M12 15l5 6H7z',
  check: 'm5 12 5 5 9-10',
  sparkle: 'M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z',
  logout: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H3',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  bars: 'M5 10v4M9 6v12M13 9v6M17 4v16M21 10v4',
  fill: 'M18 18 6 6M6 15V6h9',
  sort: 'M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4',
  volume: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11',
  mute: 'M4 9v6h4l5 4V5L8 9zM16 9l6 6M22 9l-6 6',
  expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  list: 'M4 6h16M4 12h16M4 18h16',
  pin: 'M14 3l7 7-2 2-1.5-.5L13 16v3l-1 1-8-8 1-1h3l4.5-4.5L12 5zM8 16l-5 5',
  tilbakePil: 'M20 12H4m7-7-7 7 7 7',
  share: 'M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7',
  lyrics: 'M5 8h4v4c0 2.5-1.5 4-4 4.5M14 8h4v4c0 2.5-1.5 4-4 4.5',
  plusCircle: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 8v8M8 12h8',
  bell: 'M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9zM10 20a2.2 2.2 0 0 0 4 0',
  disc: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4z',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
};

const FILL: Record<string, string> = {
  play: 'M7 4v16l13-8z',
  pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  next: 'M4 4.5v15l12-7.5zM17.5 4.5H20v15h-2.5z',
  prev: 'M20 4.5v15L8 12zM4 4.5h2.5v15H4z',
  star: 'm12 2.5 2.9 6 6.6.8-4.9 4.5 1.3 6.5L12 17l-5.9 3.3 1.3-6.5L2.5 9.3l6.6-.8z',
};

export type IconName = keyof typeof STROKE | keyof typeof FILL | 'more' | 'radio' | 'starOutline';

export function Icon({ name, size = 22, color: valgtFarge, strokeWidth = 2 }: { name: IconName; size?: number; color?: string; strokeWidth?: number }) {
  const colors = useFarger();
  const color = valgtFarge === undefined ? colors.text : valgtFarge;
  if (name === 'share' && Platform.OS === 'android') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
        <Path d="M18 5L5 12l13 7" stroke={color} strokeWidth={strokeWidth} fill="none" />
        <Circle cx={18} cy={5} r={2.8} />
        <Circle cx={5} cy={12} r={2.8} />
        <Circle cx={18} cy={19} r={2.8} />
      </Svg>
    );
  }
  if (name === 'more') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Circle cx={5} cy={12} r={1.8} fill={color} />
        <Circle cx={12} cy={12} r={1.8} fill={color} />
        <Circle cx={19} cy={12} r={1.8} fill={color} />
      </Svg>
    );
  }
  if (name === 'radio') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round">
        <Circle cx={12} cy={12} r={2} />
        <Path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2" />
      </Svg>
    );
  }
  if (name === 'starOutline') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinejoin="round">
        <Path d={FILL.star} />
      </Svg>
    );
  }
  if (name in FILL) {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path d={FILL[name]} fill={color} />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d={name === 'pinFilled' ? STROKE.pin : STROKE[name] ?? ''} fill={name === 'pinFilled' ? color : 'none'} />
    </Svg>
  );
}

export function Grid({ size = 20, color: valgtFarge }: { size?: number; color?: string }) {
  const colors = useFarger();
  const color = valgtFarge === undefined ? colors.text : valgtFarge;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2}>
      <Rect x={4} y={4} width={6} height={6} rx={1} />
      <Rect x={14} y={4} width={6} height={6} rx={1} />
      <Rect x={4} y={14} width={6} height={6} rx={1} />
      <Rect x={14} y={14} width={6} height={6} rx={1} />
    </Svg>
  );
}
