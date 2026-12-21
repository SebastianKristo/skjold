import Svg, { Path } from 'react-native-svg';
import { colors } from '../theme';

// Egne strek-ikoner (24×24) i Skjold-stil: runde ender, 1,8 strek.
const P = {
  // Rutenettknappen for Skjold-tjenestene (appvelgeren).
  apps: 'M6 6h.01M12 6h.01M18 6h.01M6 12h.01M12 12h.01M18 12h.01M6 18h.01M12 18h.01M18 18h.01',
  photos: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  compass: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.5 8.5l-2 5-5 2 2-5z',
  map: 'M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5zM9 4v13.5M15 6.5V20',
  album: 'M5 7h14a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zM7 4h10M4 17l4.5-4.5 3 3 2.5-2.5 6 6',
  library: 'M5 4v16M10 4v16M15 4.5l5 15',
  heart: 'M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z',
  archive: 'M3.5 4.5h17v4h-17zM5 8.5v11h14v-11M10 12.5h4',
  trash: 'M4 7h16M9.5 7V4.5h5V7M6 7l1 13h10l1-13M10 11v5.5M14 11v5.5',
  share: 'M12 3v12M7.5 7.5 12 3l4.5 4.5M5 12v8h14v-8',
  download: 'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14',
  upload: 'M12 15V4M7.5 8.5 12 4l4.5 4.5M5 20h14',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5.5M12 7.5h.01',
  close: 'M6 6l12 12M18 6 6 18',
  back: 'm15 5-7 7 7 7',
  forward: 'm9 5 7 7-7 7',
  chevronRight: 'm9.5 6 6 6-6 6',
  chevronUp: 'm6 14.5 6-6 6 6',
  chevronDown: 'm6 9.5 6 6 6-6',
  chevronLeft: 'm14.5 6-6 6 6 6',
  bell: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0',
  sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  search: 'M10.5 17.5a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4.5-4.5',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c.8-3.8 3.8-6 7.5-6s6.7 2.2 7.5 6',
  people: 'M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 19.5c.7-3.3 3.3-5.3 6.5-5.3s5.8 2 6.5 5.3M16 4.8a3.4 3.4 0 0 1 0 6.4M17.5 14.4c2 .6 3.4 2.4 4 5.1',
  pin: 'M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11zM12 12.3a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6z',
  tag: 'M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3-8.7 8.7zM8 8h.01',
  // Levende bilde: kjerne, ring og en ytre ring av 12 korte streker (samme tegning som LiveIcon.tsx).
  live: 'M13.6 12a1.6 1.6 0 1 1-3.2 0 1.6 1.6 0 0 1 3.2 0zM17.6 12a5.6 5.6 0 1 1-11.2 0 5.6 5.6 0 0 1 11.2 0zM11.40 2.42A9.6 9.6 0 0 1 12.60 2.42M16.27 3.40A9.6 9.6 0 0 1 17.31 4.00M20.00 6.69A9.6 9.6 0 0 1 20.60 7.73M21.58 11.40A9.6 9.6 0 0 1 21.58 12.60M20.60 16.27A9.6 9.6 0 0 1 20.00 17.31M17.31 20.00A9.6 9.6 0 0 1 16.27 20.60M12.60 21.58A9.6 9.6 0 0 1 11.40 21.58M7.73 20.60A9.6 9.6 0 0 1 6.69 20.00M4.00 17.31A9.6 9.6 0 0 1 3.40 16.27M2.42 12.60A9.6 9.6 0 0 1 2.42 11.40M3.40 7.73A9.6 9.6 0 0 1 4.00 6.69M6.69 4.00A9.6 9.6 0 0 1 7.73 3.40',
  video: 'M4 6h11a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM16 10.5l5-3v9l-5-3',
  play: 'M8 5.5v13l10.5-6.5z',
  pause: 'M8 5v14M16 5v14',
  settings: 'M9.96 5.1L10.31 2.86L13.69 2.86L14.04 5.1L15.44 5.67L17.27 4.34L19.66 6.73L18.33 8.56L18.9 9.96L21.14 10.31L21.14 13.69L18.9 14.04L18.33 15.44L19.66 17.27L17.27 19.66L15.44 18.33L14.04 18.9L13.69 21.14L10.31 21.14L9.96 18.9L8.56 18.33L6.73 19.66L4.34 17.27L5.67 15.44L5.1 14.04L2.86 13.69L2.86 10.31L5.1 9.96L5.67 8.56L4.34 6.73L6.73 4.34L8.56 5.67zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  cloud: 'M7 18.5h10.5a4 4 0 0 0 .6-8 6 6 0 0 0-11.6 1.5A3.3 3.3 0 0 0 7 18.5z',
  backup: 'M7 17.5H6.5a4 4 0 0 1-.5-8 6 6 0 0 1 11.6 1.5 3.3 3.3 0 0 1-.6 6.5M12 21v-8M9 15.5l3-3 3 3',
  server: 'M5 4h14a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM5 14h14a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1zM7.5 7h.01M7.5 17h.01',
  activity: 'M3 12h4l2.5-6.5 5 13L17 12h4',
  import: 'M12 3v11M7.5 9.5 12 14l4.5-4.5M4 14v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  more: 'M5.5 12h.01M12 12h.01M18.5 12h.01',
  logout: 'M14.5 4H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h8.5M10 12h10M16.5 8.5 20 12l-3.5 3.5',
  sidebar: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9 4v16',
  zoomIn: 'M10.5 17.5a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4.5-4.5M10.5 7.5v6M7.5 10.5h6',
  zoomOut: 'M10.5 17.5a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4.5-4.5M7.5 10.5h6',
  calendar: 'M5 5.5h14a1 1 0 0 1 1 1V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6.5a1 1 0 0 1 1-1zM4 10h16M8.5 3.5v4M15.5 3.5v4',
  image: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM4 16l4.5-4.5 3.5 3.5 2.5-2.5L20 18M15.5 9.5h.01',
  undo: 'M9 5 3 11l6 6M3 11h10q8 0 8 8',
  restore: 'M4 12a8 8 0 1 0 2.3-5.6M4 4.5V9h4.5',
  merge: 'M6 4v4a6 6 0 0 0 6 6 6 6 0 0 1 6 6M18 4v4a6 6 0 0 1-6 6M12 14v6',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeOff: 'M4 4l16 16M10 6c.6-.1 1.3-.2 2-.2 6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.7 3.4M6.5 7.6C3.9 9.4 2.5 12 2.5 12S6 18.5 12 18.5c1.6 0 3-.4 4.2-1M9.9 9.9a3 3 0 0 0 4.2 4.2',
  wifi: 'M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.5 16a5 5 0 0 1 7 0M12 19.5h.01',
  battery: 'M4 7.5h14a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1zM21 10.5v3M10.5 9.5 8.5 12h4l-2 2.5',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2M14 18h2v2M18 18h2v2',
  refresh: 'M20 12a8 8 0 1 1-2.3-5.7M20 4v4.5h-4.5',
  star: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  // Åpen lås (bøylen løftet til høyre) og nøkkel med hull og to tagger: låste mapper.
  unlock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 6.8-1.2',
  key: 'M8 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM11.5 12H21M17.5 12v3M20.5 12v2.2M7.2 12h.01',
  // Skjold med nøkkelhull: «Låst mappe» i opplåsingsarket.
  keyhole: 'M12 3 19.5 6v5.5c0 4.6-3.2 8.2-7.5 9.5-4.3-1.3-7.5-4.9-7.5-9.5V6zM12 13.2a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8zM12 13.2v3.3',
  mail: 'M4 6h16v12H4zM4.5 6.5 12 13l7.5-6.5',
  sparkle: 'M12 3c.6 4.4 2.6 6.4 7 7-4.4.6-6.4 2.6-7 7-.6-4.4-2.6-6.4-7-7 4.4-.6 6.4-2.6 7-7zM19 16c.2 1.5.9 2.2 2.4 2.4-1.5.2-2.2.9-2.4 2.4-.2-1.5-.9-2.2-2.4-2.4 1.5-.2 2.2-.9 2.4-2.4z',
  locate: 'M12 19a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM12 2v3M12 19v3M2 12h3M19 12h3M12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.4 2.5 3.6 5.5 3.6 9s-1.2 6.5-3.6 9c-2.4-2.5-3.6-5.5-3.6-9S9.6 5.5 12 3z',
  select: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12.3l2.7 2.7L16 9.5',
  camera: 'M4 8h3l1.5-2.5h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  lens: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  tekstSkann: 'M8 3H5Q3 3 3 5V8M16 3h3q2 0 2 2v3M3 16v3q0 2 2 2h3M16 21h3q2 0 2-2v-3M7 9h10M7 12h10M7 15h6',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4',
  folder: 'M3.5 6.5a1 1 0 0 1 1-1h5l2 2.5h8a1 1 0 0 1 1 1v9.5a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z',
  // Avlukket mappe: mappe med en lås foran.
  vault: 'M3.5 6.5a1 1 0 0 1 1-1h5l2 2.5h8a1 1 0 0 1 1 1v9.5a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1zM9.5 13.5h5v4h-5zM10.5 13.5v-1a1.5 1.5 0 0 1 3 0v1',
  grid: 'M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z',
  list: 'M4 5.5h4v4H4zM4 14.5h4v4H4zM11 7.5h9M11 16.5h9',
  rutenettValg: 'M3 6h18M5.5 12h13M9 18h6',
  sort: 'M7 4v16M3.5 16.5 7 20l3.5-3.5M17 20V4M13.5 7.5 17 4l3.5 3.5',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.5 2',
  screenshot: 'M8 2.5h8a1.5 1.5 0 0 1 1.5 1.5v16a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 20V4A1.5 1.5 0 0 1 8 2.5zM9.5 7.5V6h1.5M14.5 7.5V6H13M9.5 15v1.5h1.5M14.5 15v1.5H13',
  // Filtrene over rutenettet (bibliotekFilterLogikk.ts).
  // Selfie: telefonen sett forfra med frontkameraet og et lite hode.
  selfie: 'M8 2.5h8a1.5 1.5 0 0 1 1.5 1.5v16a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 20V4A1.5 1.5 0 0 1 8 2.5zM12 5h.01M12 12.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM9 17.5c.5-1.7 1.6-2.6 3-2.6s2.5.9 3 2.6',
  // RAW: et bilde med et lite filmhjørne og tre streker for de rå dataene.
  raw: 'M5 3.5h9.5L19 8v12a.5.5 0 0 1-.5.5h-13A.5.5 0 0 1 5 20V4a.5.5 0 0 1 .5-.5zM14.5 3.5V8H19M8.5 12.5v5M12 11v6.5M15.5 13.5v4',
  // Panorama: en bred ramme som buer litt, med fjell.
  panorama: 'M2.5 7c6.3-1.6 12.7-1.6 19 0v10c-6.3-1.6-12.7-1.6-19 0zM5 15l4-4 3 3 2-2 5 3.5',
  // Uten sted: nålen med en strek over.
  pinOff: 'M8.3 5.2A6.5 6.5 0 0 1 18.5 10c0 1.7-.6 3.3-1.5 4.8M14.8 17.6C13.3 19.6 12 21 12 21s-6.5-5.6-6.5-11c0-.9.2-1.8.5-2.6M3.5 3.5l17 17',
  pauseCircle: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM10 9v6M14 9v6',
  phone: 'M8 2.5h8a1.5 1.5 0 0 1 1.5 1.5v16a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 20V4A1.5 1.5 0 0 1 8 2.5zM11 18.5h2',
  // Visningen og redigeringen (egne tegninger).
  copy: 'M9 8.5h10a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1zM16 8.5V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10.5a1 1 0 0 0 1 1h3',
  // Stabel: to avrundede firkanter, den bakerste forskjøvet opp og til høyre (samme tegning som StabelIkon).
  stack: 'M6.5 8.5h7a2.5 2.5 0 0 1 2.5 2.5v7a2.5 2.5 0 0 1-2.5 2.5h-7A2.5 2.5 0 0 1 4 18v-7a2.5 2.5 0 0 1 2.5-2.5zM8.5 8.5V6.5A2.5 2.5 0 0 1 11 4h6.5A2.5 2.5 0 0 1 20 6.5V13a2.5 2.5 0 0 1-2.5 2.5H16',
  duplicate: 'M8 8h11a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM4 16V4.5a.5.5 0 0 1 .5-.5H16M13.5 11.5v6M10.5 14.5h6',
  slideshow: 'M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM10.5 8.5v5l4-2.5zM8 20.5h8',
  addTo: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM12 8v8M8 12h8',
  personOff: 'M11 11.5a3.8 3.8 0 1 0 0-7.6 3.8 3.8 0 0 0 0 7.6zM3.5 20c.8-3.6 3.7-5.8 7.5-5.8 1 0 2 .2 2.8.5M16 15.5l4.5 4.5M20.5 15.5 16 20',
  rotate: 'M5 13h10a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1zM9 9.5V8a4 4 0 0 1 4-4h2.5M13 2l2.5 2-2.5 2',
  flip: 'M12 3v18M9.5 6 4 17.5h5.5zM14.5 6 20 17.5h-5.5z',
  crop: 'M6.5 3v13.5a1 1 0 0 0 1 1H21M3 6.5h13.5a1 1 0 0 1 1 1V21',
  wand: 'M4 20 15 9M13.5 7.5l3 3M17 3v3M15.5 4.5h3M20 9v2M19 10h2M9.5 3.5v2M8.5 4.5h2',
  styles: 'M9 13.5a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM15 13.5a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 20.5a5 5 0 1 0 0-10 5 5 0 0 0 0 10z',
  tools: 'M5 4.5h14M5 9.5h14M5 14.5h9M5 19.5h6M18 14v6M15 17h6',
  aspect: 'M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM6.5 9.5V8.5h2M17.5 14.5v1h-2',
  // Skyvene i «Juster».
  exposure: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.6 18.4 18.4 5.6M7 9.5h4M9 7.5v4M13.5 15h4',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4',
  contrast: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 3v18M12 7.5h4.5M12 12h6M12 16.5h4.5',
  highlights: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM6 6.5h12M4.2 10h15.6M3.4 13.5h7',
  shadows: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM13.5 13.5h7M12.5 17h7.3M12 20.4h3.5',
  saturation: 'M12 3.5s-6 6.4-6 10.6a6 6 0 0 0 12 0C18 9.9 12 3.5 12 3.5zM12 20.1V9',
  warmth: 'M10 13.5V5a2 2 0 0 1 4 0v8.5a4 4 0 1 1-4 0zM12 16.5V10M17.5 6h2.5M17.5 9.5h2',
  sharp: 'M12 3 21 19H3zM12 9.5v5M12 17h.01',
  vignette: 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM12 16a5 4 0 1 0 0-8 5 4 0 0 0 0 8z',
} as const;

const FILLED: Partial<Record<keyof typeof P, true>> = {};

export type IconName = keyof typeof P;

export function Icon({ name, size = 22, color = colors.text, strokeWidth = 1.8, fill }: { name: IconName; size?: number; color?: string; strokeWidth?: number; fill?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityIgnoresInvertColors>
      <Path d={P[name]} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" fill={fill ?? (FILLED[name] ? color : 'none')} />
    </Svg>
  );
}
