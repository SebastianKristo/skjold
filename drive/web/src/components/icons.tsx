import type { Kind } from '../format';

// Egne strekikoner (24×24, strek 1.8). Tegnet for Skjold Drive.
const P: Record<string, string> = {
  drive: 'M4 7.5a2 2 0 0 1 2-2h3.6l1.8 2H18a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z',
  shared: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3.5 19c.6-3 2.8-4.8 5.5-4.8s4.9 1.8 5.5 4.8M16 11a2.6 2.6 0 1 0 0-5.2M17.5 14.4c1.8.5 3 2 3.4 4.4',
  recent: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.5V12l3 2',
  star: 'M12 3.8l2.5 5.1 5.6.8-4 3.9 1 5.6-5.1-2.7-5 2.7 1-5.6-4.1-3.9 5.6-.8z',
  trash: 'M4.5 7h15M9.5 7V5h5v2M6.5 7l1 12.5h9l1-12.5M10 11v5M14 11v5',
  search: 'M10.5 17.5a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM15.5 15.5L20 20',
  grid: 'M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z',
  list: 'M8.5 6.5H20M8.5 12H20M8.5 17.5H20M4 6.5h.01M4 12h.01M4 17.5h.01',
  upload: 'M12 16V4.5M7 9l5-5 5 5M4.5 15.5V19h15v-3.5',
  download: 'M12 4v11.5M7 10.5l5 5 5-5M4.5 15.5V19h15v-3.5',
  plus: 'M12 5v14M5 12h14',
  folderPlus: 'M4 7.5a2 2 0 0 1 2-2h3.6l1.8 2H18a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM12 10.5v5M9.5 13h5',
  more: 'M12 6.5h.01M12 12h.01M12 17.5h.01',
  close: 'M6 6l12 12M18 6L6 18',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  share: 'M17.5 8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM6.5 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM17.5 20.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM8.7 13.2l6.6 3.6M15.3 7.2l-6.6 3.6',
  history: 'M4 12a8 8 0 1 0 2.4-5.7L4 8.5M4 4v4.5h4.5M12 8v4l2.5 2',
  edit: 'M4.5 19.5h4l10-10-4-4-10 10zM13 7l4 4',
  move: 'M4 7.5a2 2 0 0 1 2-2h3.6l1.8 2H18a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM10 13.5h5M13 11l2.5 2.5L13 16',
  copy: 'M8.5 8.5h11v11h-11zM15.5 8.5v-4h-11v11h4',
  restore: 'M4 12a8 8 0 1 0 2.4-5.7L4 8.5M4 4v4.5h4.5',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5.5M12 7.5h.01',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l1.8-1-1.6-3.3-2 .3-1.4-1.3.1-2.1L12.5 3.4 11 4.8 9 4.6 7.2 3.4 4.8 5.7l.6 1.9-1 1.6-2 .6v3.6l2 .6 1 1.6-.6 1.9 2.4 2.3 1.8-1.2 2 .2 1.4 1.4 3.4-1.2-.1-2 1.4-1.4 2 .3L21 13z',
  sun: 'M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4',
  moon: 'M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z',
  logout: 'M14.5 4.5H19v15h-4.5M10 8l-4 4 4 4M6 12h9.5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  chevron: 'M9.5 6l6 6-6 6',
  back: 'M14.5 6l-6 6 6 6',
  menu: 'M4 7h16M4 12h16M4 17h16',
  key: 'M8.5 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM12 12h8.5M17 12v3M19.5 12v2',
  users: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3.5 19c.6-3 2.8-4.8 5.5-4.8s4.9 1.8 5.5 4.8M16 11a2.6 2.6 0 1 0 0-5.2M17.5 14.4c1.8.5 3 2 3.4 4.4',
  cloud: 'M7 18.5h10.5a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.6A3.3 3.3 0 0 0 7 18.5z',
  lock: 'M6.5 10.5h11v9h-11zM9 10.5V8a3 3 0 0 1 6 0v2.5',
  file: 'M6.5 3.5h7l4 4v13h-11zM13.5 3.5v4h4',
  image: 'M4.5 5.5h15v13h-15zM4.5 15l4-4 3.5 3.5 2.5-2.5 5 4.5M15 9.5h.01',
  video: 'M4.5 6.5h11v11h-11zM15.5 10.5l4-2.5v8l-4-2.5',
  audio: 'M9 17.5V6l10-2v11.5M9 17.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 15.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
  pdf: 'M6.5 3.5h7l4 4v13h-11zM13.5 3.5v4h4M9 16.5c2-1 4-3.5 4.5-6.5.3 3 1.5 5 3 5.5',
  text: 'M6.5 3.5h7l4 4v13h-11zM13.5 3.5v4h4M9 12h6M9 15h6M9 18h3.5',
  sheet: 'M5 4.5h14v15H5zM5 9.5h14M5 14.5h14M10 4.5v15',
  slides: 'M4 5h16v11H4zM12 16v3.5M8.5 19.5h7',
  archive: 'M5 4.5h14v15H5zM12 4.5v2M12 8.5v2M12 12.5v2.5',
  dav: 'M4 6.5h16v8H4zM8 18.5h8M12 14.5v4M7.5 10.5h.01',
  storage: 'M4.5 6.5c0-1.4 3.4-2.5 7.5-2.5s7.5 1.1 7.5 2.5v11c0 1.4-3.4 2.5-7.5 2.5S4.5 18.9 4.5 17.5zM4.5 6.5c0 1.4 3.4 2.5 7.5 2.5s7.5-1.1 7.5-2.5M4.5 12c0 1.4 3.4 2.5 7.5 2.5s7.5-1.1 7.5-2.5',
};

export function Icon({ name, size = 20, color, fill }: { name: string; size?: number; color?: string; fill?: boolean }) {
  return (
    <svg class="ikon" width={size} height={size} viewBox="0 0 24 24" fill={fill ? color ?? 'currentColor' : 'none'} stroke={color ?? 'currentColor'}
      stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={P[name] ?? P.file} />
    </svg>
  );
}

const KIND_ICON: Record<Kind, string> = {
  folder: 'drive', image: 'image', video: 'video', audio: 'audio', pdf: 'pdf', text: 'text', document: 'text',
  sheet: 'sheet', slides: 'slides', archive: 'archive', other: 'file',
};
export const kindIcon = (k: Kind) => KIND_ICON[k];

/** Merket: flisen med Skjold-gradienten og arkene (samme som drive/merke/skjold-drive-ikon.svg). */
export function Mark({ size = 28 }: { size?: number }) {
  return <img src="/favicon.svg" width={size} height={size} alt="" style={{ borderRadius: size * 0.22 }} />;
}
