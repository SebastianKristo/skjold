import React from 'react';
import { BARS, MARK_W, MARK_H } from './brand.mjs';

const S = ({ size = 22, children, fill }) => <svg width={size} height={size} viewBox="0 0 24 24" fill={fill || 'none'} stroke={fill ? 'none' : 'currentColor'} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{children}</svg>;

export const Icon = {
  home: p => <S {...p} fill="currentColor"><path d="M3 11.2 12 4l9 7.2V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" /></S>,
  chat: p => <S {...p}><path d="M12 4.5c4.7 0 8.5 3.2 8.5 7.1s-3.8 7.1-8.5 7.1c-.9 0-1.8-.1-2.7-.4L4.5 20l1.3-3.4c-1.4-1.3-2.3-3-2.3-4.9 0-4 3.8-7.2 8.5-7.2z" /></S>,
  cal: p => <S {...p}><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M4 9.5h16" /><path d="M8.5 13.5h.01M12 13.5h.01M15.5 13.5h.01M8.5 16.5h.01M12 16.5h.01" strokeWidth="2.2" /></S>,
  inbox: p => <S {...p}><path d="M4 13.5 6.2 7A2 2 0 0 1 8.1 5.5h7.8A2 2 0 0 1 17.8 7L20 13.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" /><path d="M4 13.5h4.5l1 2h5l1-2H20" /></S>,
  search: ({ size = 24 }) => <S size={size}><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></S>,
  write: () => <S size={24}><path d="M11 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V13" /><path d="M17.5 3.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z" /></S>,
  back: () => <S size={22}><path d="M15 5l-7 7 7 7" /></S>,
  share: () => <S size={20}><path d="M12 3.5v11M8 7.5l4-4 4 4" /><path d="M6 11v7.5a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V11" /></S>,
  doc: ({ size = 22 }) => <S size={size}><path d="M7 3.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-9.5A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z" /><path d="M14 3.5V8h4M8.5 12.5h7M8.5 16h5" /></S>,
  db: ({ size = 22 }) => <S size={size}><rect x="4" y="4.5" width="16" height="15" rx="2" /><path d="M4 9.5h16M4 14.5h16M10 4.5v15" /></S>,
  // Små linjeikoner til sidepanelet, topplinjen og menyene
  panel: ({ size = 18 }) => <S size={size}><rect x="3.5" y="5" width="17" height="14" rx="3" /><path d="M9.5 5v14" /></S>,
  edit: ({ size = 18 }) => <S size={size}><path d="M11 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V13" /><path d="M17.5 3.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z" /></S>,
  star: ({ size = 18, on }) => <S size={size} fill={on ? 'var(--accent)' : undefined}><path d="M12 3.8l2.5 5.1 5.6.8-4 4 .9 5.6-5-2.7-5 2.7.9-5.6-4-4 5.6-.8z" /></S>,
  link: ({ size = 18 }) => <S size={size}><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></S>,
  lock: ({ size = 16 }) => <S size={size}><rect x="5.5" y="10.5" width="13" height="9.5" rx="2" /><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" /></S>,
  trash: ({ size = 18 }) => <S size={size}><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10.5 11v5M13.5 11v5" /></S>,
  gear: ({ size = 18 }) => <S size={size}><circle cx="12" cy="12" r="3" /><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6 18 18M6 18l1.4-1.4M16.6 7.4 18 6" /></S>,
  library: ({ size = 18 }) => <S size={size}><path d="M5 4.5v15M9 4.5v15M13 5.5l4.5 13.5" /></S>,
  graph: ({ size = 18 }) => <S size={size}><circle cx="6" cy="7" r="2" /><circle cx="17.5" cy="6" r="2" /><circle cx="12" cy="17.5" r="2.2" /><path d="M7.8 8l3.2 7.6M16.5 7.8l-3.5 7.8M8 6.8l7.5-.6" /></S>,
  plus: ({ size = 18 }) => <S size={size}><path d="M12 5v14M5 12h14" /></S>,
  users: ({ size = 18 }) => <S size={size}><circle cx="9" cy="9" r="3.2" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 6.2a3 3 0 0 1 0 5.6M17.5 14.2a5 5 0 0 1 3 4.8" /></S>,
  mic: ({ size = 18 }) => <S size={size}><rect x="9" y="3.5" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5" /></S>,
  download: ({ size = 18 }) => <S size={size}><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" /></S>,
  // Linjeikoner til glassmenyen (··· på siden): samme strek og størrelse overalt
  copy: ({ size = 18 }) => <S size={size}><rect x="8.5" y="8.5" width="11" height="11" rx="2.5" /><path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" /></S>,
  dup: ({ size = 18 }) => <S size={size}><rect x="4.5" y="4.5" width="11" height="11" rx="2.5" /><path d="M19.5 9v8.5a2 2 0 0 1-2 2H9" /><path d="M10 7.5v5M7.5 10h5" /></S>,
  move: ({ size = 18 }) => <S size={size}><path d="M4 8.5V7a2 2 0 0 1 2-2h3.5l2 2H18a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-1" /><path d="M3 12.5h9M9.5 10l2.5 2.5L9.5 15" /></S>,
  history: ({ size = 18 }) => <S size={size}><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9" /><path d="M4.5 5v4h4M12 8v4.2l2.8 1.8" /></S>,
  chart: ({ size = 18 }) => <S size={size}><path d="M5 19.5V13M10 19.5V9M15 19.5v-5M20 19.5V5.5M3.5 19.5h17" /></S>,
  sliders: ({ size = 18 }) => <S size={size}><path d="M4.5 7h8M16.5 7h3M4.5 17h3M11.5 17h8" /><circle cx="14.5" cy="7" r="2" /><circle cx="9.5" cy="17" r="2" /></S>,
  sparkle: ({ size = 18 }) => <S size={size}><path d="M12 3.5c.6 4.3 2.2 5.9 6.5 6.5-4.3.6-5.9 2.2-6.5 6.5-.6-4.3-2.2-5.9-6.5-6.5 4.3-.6 5.9-2.2 6.5-6.5z" /><path d="M18 15.5c.3 1.6.9 2.2 2.5 2.5-1.6.3-2.2.9-2.5 2.5-.3-1.6-.9-2.2-2.5-2.5 1.6-.3 2.2-.9 2.5-2.5z" /></S>,
  dots: ({ size = 18 }) => <S size={size}><circle cx="12" cy="12" r="8" /><path d="M8.5 12h.01M12 12h.01M15.5 12h.01" strokeWidth="2.4" /></S>,
  chevron: ({ size = 14 }) => <S size={size}><path d="m9.5 6 6 6-6 6" strokeWidth="2" /></S>,
  chevronLeft: ({ size = 14 }) => <S size={size}><path d="m14.5 6-6 6 6 6" strokeWidth="2" /></S>,
  textSize: ({ size = 18 }) => <S size={size}><path d="M3.5 7h10M8.5 7v12M14 12h6.5M17.25 12v7" /></S>,
  width: ({ size = 18 }) => <S size={size}><path d="M4 12h16M7.5 8.5 4 12l3.5 3.5M16.5 8.5 20 12l-3.5 3.5" /><path d="M4 4.5v2M20 4.5v2M4 17.5v2M20 17.5v2" /></S>,
  lines: ({ size = 18 }) => <S size={size}><path d="M5 7h14M5 12h14M5 17h9" /></S>,
  shield: ({ size = 18 }) => <S size={size}><path d="M12 3.5 19 6v5.5c0 4.3-2.9 7.6-7 9-4.1-1.4-7-4.7-7-9V6z" /><path d="m9 12 2.2 2.2L15.5 10" /></S>,
  book: ({ size = 18 }) => <S size={size}><path d="M5 5.5A2 2 0 0 1 7 3.5h12v14H7a2 2 0 0 0-2 2z" /><path d="M5 19.5a2 2 0 0 0 2 2h12v-4" /></S>,
  template: ({ size = 18 }) => <S size={size}><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M4 9.5h16M10 9.5V20" /></S>,
  upload: ({ size = 18 }) => <S size={size}><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M5 19.5h14" /></S>,
  mail: ({ size = 18 }) => <S size={size}><rect x="3.5" y="5.5" width="17" height="13" rx="2.5" /><path d="m4.5 7.5 7.5 5.5 7.5-5.5" /></S>,
  cloud: ({ size = 18 }) => <S size={size}><path d="M7 18.5a4 4 0 0 1-.6-8 5.5 5.5 0 0 1 10.7 1.2A3.4 3.4 0 0 1 17 18.5z" /><path d="M12 16v-5M9.8 13 12 10.8l2.2 2.2" /></S>,
  toTop: ({ size = 18 }) => <S size={size}><path d="M5 4.5h14M12 20V9M7.5 13.5 12 9l4.5 4.5" /></S>,
  newTab: ({ size = 18 }) => <S size={size}><path d="M19.5 13v4.5a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2H11" /><path d="M14 4.5h5.5V10M19.5 4.5 11 13" /></S>,
  window: ({ size = 18 }) => <S size={size}><rect x="3.5" y="5" width="17" height="14" rx="2.5" /><path d="M3.5 9h17M6.5 7h.01M8.8 7h.01" /></S>,
  // Bredt oppsett: fanelinjen, sidestolpen og databaseverktøyene
  chevronDown: ({ size = 12 }) => <S size={size}><path d="m6 9.5 6 6 6-6" strokeWidth="2" /></S>,
  close: ({ size = 12 }) => <S size={size}><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" strokeWidth="2" /></S>,
  chatPlus: ({ size = 18 }) => <S size={size}><path d="M12 4.5c4.7 0 8.5 3.2 8.5 7.1s-3.8 7.1-8.5 7.1c-.9 0-1.8-.1-2.7-.4L4.5 20l1.3-3.4c-1.4-1.3-2.3-3-2.3-4.9 0-4 3.8-7.2 8.5-7.2z" /><path d="M12 8.6v6M9 11.6h6" /></S>,
  help: ({ size = 18 }) => <S size={size}><circle cx="12" cy="12" r="8.5" /><path d="M9.6 9.6a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.1-2.4 3.6M12 16.8h.01" /></S>,
  filter: ({ size = 16 }) => <S size={size}><path d="M4.5 7h15M7.5 12h9M10.5 17h3" /></S>,
  sort: ({ size = 16 }) => <S size={size}><path d="M8 4.5v15M4.5 8 8 4.5 11.5 8M16 19.5v-15M12.5 16l3.5 3.5 3.5-3.5" /></S>,
  bolt: ({ size = 16 }) => <S size={size}><path d="M13 3 5.5 13.5h6L10.5 21 18.5 10h-6z" /></S>,
  expand: ({ size = 16 }) => <S size={size}><path d="M14 4.5h5.5V10M10 19.5H4.5V14M19.5 4.5 13.5 10.5M4.5 19.5l6-6" /></S>,
  grid: ({ size = 16 }) => <S size={size}><rect x="4.5" y="4.5" width="6" height="6" rx="1.5" /><rect x="13.5" y="4.5" width="6" height="6" rx="1.5" /><rect x="4.5" y="13.5" width="6" height="6" rx="1.5" /><rect x="13.5" y="13.5" width="6" height="6" rx="1.5" /></S>,
  share2: ({ size = 18 }) => <S size={size}><path d="M12 3.5v11M8 7.5l4-4 4 4" /><path d="M6 11v7.5a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V11" /></S>,
  // Nettbrett-oppsettet: piler i toppfeltet og radene i «Handlinger» og profilmenyen
  arrowLeft: ({ size = 20 }) => <S size={size}><path d="M19.5 12h-15M10.5 6l-6 6 6 6" /></S>,
  arrowRight: ({ size = 20 }) => <S size={size}><path d="M4.5 12h15M13.5 6l6 6-6 6" /></S>,
  image: ({ size = 18 }) => <S size={size}><rect x="3.5" y="5" width="17" height="14" rx="2.5" /><circle cx="9" cy="10" r="1.6" /><path d="m4 17 5-4.5 3.5 3 3-2.5 4.5 4" /></S>,
  // Sidevalg på telefon: ☰ (sidelista), smilefjes (ikon) og åpen hengelås
  meny: ({ size = 22 }) => <S size={size}><path d="M4.5 7h15M4.5 12h15M4.5 17h15" /></S>,
  smil: ({ size = 18 }) => <S size={size}><circle cx="12" cy="12" r="8.5" /><path d="M8.6 14.2c.8 1.3 2 2 3.4 2s2.6-.7 3.4-2" /><path d="M9.2 9.8h.01M14.8 9.8h.01" strokeWidth="2.4" /></S>,
  laasOpp: ({ size = 16 }) => <S size={size}><rect x="5.5" y="10.5" width="13" height="9.5" rx="2" /><path d="M8.5 10.5V8a3.5 3.5 0 0 1 6.8-1.2" /></S>,
  commentPlus: ({ size = 18 }) => <S size={size}><path d="M5.5 4.5h13a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H11l-4.5 3v-3h-1a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z" /><path d="M12 8v6M9 11h6" /></S>,
  crumbs: ({ size = 18 }) => <S size={size}><path d="M3.5 7.5a2 2 0 0 1 2-2h3.8l2 2h7.2a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" /></S>,
  offline: ({ size = 18 }) => <S size={size}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5v8M8.5 12.5 12 16l3.5-3.5" /></S>,
  swap: ({ size = 18 }) => <S size={size}><path d="M4.5 8h14M15 4.5 18.5 8 15 11.5M19.5 16h-14M9 12.5 5.5 16 9 19.5" /></S>,
  clipboard: ({ size = 18 }) => <S size={size}><rect x="5.5" y="5" width="13" height="15.5" rx="2.5" /><path d="M9.5 3.5h5v3h-5z" /></S>
};

// Skrivesiden på iPhone: formatkapselen over tastaturet og ✓ (Ferdig) øverst. Egne enkle streker, 24 px.
export const SkrivIkon = {
  angre: ({ size = 24 }) => <S size={size}><path d="M9 14.5 4.5 10 9 5.5" /><path d="M4.5 10h9.5a5.5 5.5 0 0 1 0 11H11" /></S>,
  gjorOm: ({ size = 24 }) => <S size={size}><path d="M15 14.5 19.5 10 15 5.5" /><path d="M19.5 10H10a5.5 5.5 0 0 0 0 11h3" /></S>,
  settInn: ({ size = 24 }) => <S size={size}><rect x="3.5" y="6.5" width="14" height="14" rx="3.5" /><path d="M7 3.5h9.5a4 4 0 0 1 4 4V17" /><path d="M10.5 10v7M7 13.5h7" /></S>,
  kommentar: ({ size = 24 }) => <S size={size}><path d="M5.5 4.5h13a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H11l-4.5 3.5v-3.5h-1a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z" /><path d="M8 9h8M8 12.5h5" /></S>,
  pensel: ({ size = 24 }) => <S size={size}><path d="M19.5 3.5 11 12" /><path d="M13.5 9.5l1 1" /><path d="M10.8 12.2a3 3 0 0 0-4.3 0c-1.5 1.5-.6 3.6-2.5 5.8 2.6.6 5.4.1 6.8-1.5a3 3 0 0 0 0-4.3z" /></S>,
  mer: ({ size = 24 }) => <S size={size}><path d="M6 12h.01M12 12h.01M18 12h.01" strokeWidth="2.6" /></S>,
  hake: ({ size = 22 }) => <S size={size}><path d="M5 12.5l4.5 4.5L19 7.5" strokeWidth="2.4" /></S>,
  tilbake: ({ size = 22 }) => <S size={size}><path d="M15 5l-7 7 7 7" strokeWidth="2" /></S>,
  avsnitt: ({ size = 24 }) => <S size={size}><path d="M11 20V4.5h7M15 4.5V20" /><path d="M11 4.5a4.2 4.2 0 0 0 0 8.4" /></S>,
  // Fet, kursiv og understreket i ett ikon
  tekststil: ({ size = 24 }) => <svg width={size * 1.4} height={size} viewBox="0 0 34 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 5h5a3.3 3.3 0 0 1 0 6.6H3zM3 11.6h6a3.4 3.4 0 0 1 0 6.9H3zM3 5v13.5" strokeWidth="2.2" />
    <path d="M17 5h4.5M14 18.5h4.5M19.2 5l-2.9 13.5" />
    <path d="M24.5 5v7.5a3.5 3.5 0 0 0 7 0V5M24 21h8" /></svg>,
  justering: ({ size = 24, hvor = 'left' }) => <S size={size}>{hvor === 'center'
    ? <path d="M4.5 6h15M7.5 10h9M4.5 14h15M8.5 18h7" /> : hvor === 'right'
    ? <path d="M4.5 6h15M10.5 10h9M4.5 14h15M11.5 18h8" />
    : <path d="M4.5 6h15M4.5 10h9M4.5 14h15M4.5 18h8" />}</S>,
  liste: ({ size = 24 }) => <S size={size}><path d="M5 6.5h.01M5 12h.01M5 17.5h.01" strokeWidth="2.6" /><path d="M9.5 6.5h10M9.5 12h10M9.5 17.5h10" /></S>,
  settInnLinjer: ({ size = 24 }) => <S size={size}><path d="M4.5 6h15M4.5 10.5h15M4.5 15h7" /><path d="M17 13v7M13.5 16.5h7" /></S>,
  // Skrivelinja over tastaturet (iPhone): KI-gnisten, bilde, lydnotat, fet (tekststil), seks prikker og «legg bort tastaturet»
  ki: ({ size = 24 }) => <S size={size}><path d="M10.5 4c.5 4.2 2.3 6 6.5 6.5-4.2.5-6 2.3-6.5 6.5-.5-4.2-2.3-6-6.5-6.5 4.2-.5 6-2.3 6.5-6.5z" /><path d="M18 14.5v5M15.5 17h5" strokeWidth="1.6" /><path d="M18.5 4.5h.01" strokeWidth="2.6" /></S>,
  bilde: ({ size = 24 }) => <S size={size}><rect x="3.5" y="5" width="17" height="14" rx="3.5" /><circle cx="9" cy="10" r="1.6" /><path d="M4 17l5-4.5 3.5 3 2.5-2 5 4" /></S>,
  lydnotat: ({ size = 24 }) => <S size={size}><path d="M13 20.5H7a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2h6.5l4 4V10" /><path d="M8.5 9h4M8.5 12.5h2.5" /><rect x="15" y="12" width="4" height="6" rx="2" /><path d="M13.5 16.5a3.5 3.5 0 0 0 7 0M17 20v1" /></S>,
  fet: ({ size = 24 }) => <S size={size}><path d="M7.5 4.5h5.5a3.6 3.6 0 0 1 0 7.2H7.5zM7.5 11.7h6.5a3.9 3.9 0 0 1 0 7.8H7.5zM7.5 4.5v15" strokeWidth="2.3" /></S>,
  handtak: ({ size = 20 }) => <svg width={size} height={size} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">{[6.5, 13.5].map(x => [4.5, 10, 15.5].map(y => <circle key={x + '-' + y} cx={x} cy={y} r="1.55" />))}</svg>,
  tastaturNed: ({ size = 24 }) => <S size={size}><rect x="3" y="3.5" width="18" height="11.5" rx="2.5" /><path d="M6.5 7.2h.01M9.5 7.2h.01M12.5 7.2h.01M15.5 7.2h.01M17.5 7.2h.01M7 10.5h.01M17 10.5h.01" strokeWidth="2.2" /><path d="M9.5 10.8h5" /><path d="M9 18.5l3 2.5 3-2.5" /></S>,
  mote: ({ size = 20 }) => <S size={size}><path d="M4.5 10v4M8.25 7v10M12 4.5v15M15.75 8v8M19.5 10.5v3" strokeWidth="1.9" /></S>,
};

// Skjold-merket. Strekene følger tekstfargen; den midterste er gull.
export function Mark({ size = 20, color = 'var(--text)', mid = 'var(--gold-mark)' }) {
  return <svg width={size * MARK_W / MARK_H} height={size} viewBox={`0 0 ${MARK_W} ${MARK_H}`} style={{ display: 'block', flex: 'none' }} aria-hidden="true">
    {BARS.map((b, i) => <rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} rx={b.rx} fill={b.mid ? mid : color} />)}</svg>;
}

// Ordmerket «SKJOLD Notat»
export function Wordmark({ size = 15 }) {
  return <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: size * 0.35, fontFamily: 'var(--font)', fontSize: size, lineHeight: 1, whiteSpace: 'nowrap' }}>
    <span style={{ fontWeight: 600, letterSpacing: size * 0.233 }}>SKJOLD</span><span style={{ fontWeight: 300, color: 'var(--gold-text)' }}>Notat</span></span>;
}

// Skjold-merket i en rund brikke (KI bruker GlimtLogo)
export function Logo({ size = 30, r, round }) {
  return <span style={{ width: size, height: size, flex: 'none', borderRadius: round ? '50%' : (r ?? size / 2), background: 'var(--logo-bg)', display: 'grid', placeItems: 'center' }}>
    <Mark size={size * 0.44} color="var(--logo-fg)" /></span>;
}

// Skjold Glimt (KI): ringen i regnbuefarger med gnisten i midten, som merket i glimt/merke/.
// Fargene står fast (ikke CSS-variabler), så glass.js kan tegne det som bilde i glassknappene.
const GLIMT_FARGER = [[240, 112, 60], [226, 69, 106], [122, 90, 214], [63, 143, 214], [79, 179, 122], [240, 112, 60]];
const GLIMT_RING = (() => {
  const n = 40, R = 47, ut = [];
  const pkt = a => [56 + R * Math.sin(a), 56 - R * Math.cos(a)].map(v => v.toFixed(2)).join(' ');
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * 2 * Math.PI, a1 = ((i + 1.15) / n) * 2 * Math.PI;
    const f = (i / n) * (GLIMT_FARGER.length - 1), k = Math.floor(f), t = f - k;
    const c = GLIMT_FARGER[k].map((v, j) => Math.round(v + (GLIMT_FARGER[k + 1][j] - v) * t));
    ut.push({ d: `M${pkt(a0)}A${R} ${R} 0 0 1 ${pkt(a1)}`, c: `rgb(${c.join(',')})` });
  }
  return ut;
})();
export function GlimtTegn({ size = 20 }) {
  return <svg width={size} height={size} viewBox="0 0 112 112" aria-hidden="true" focusable="false">
    {GLIMT_RING.map((s, i) => <path key={i} d={s.d} stroke={s.c} strokeWidth="7" fill="none" />)}
    <path transform="translate(27 27) scale(2.42)" d="M12 1.5c.6 4.9 4.6 8.9 9.5 9.5v2c-4.9.6-8.9 4.6-9.5 9.5h-0c-.6-4.9-4.6-8.9-9.5-9.5v-2C7.4 10.4 11.4 6.4 12 1.5z" fill="#f2683f" />
    <circle cx="100" cy="12" r="7" fill="#f2f2ee" /><circle cx="9" cy="99" r="4.5" fill="#e8794a" fillOpacity=".85" />
  </svg>;
}
// KI-knappen og KI-skjermen: Glimt-merket i en mørk, rund brikke (samme i lyst og mørkt tema)
// lys: lys brikke (knappen «Spør Glimt» nederst på telefon)
export function GlimtLogo({ size = 30, r, round, lys }) {
  return <span style={{ width: size, height: size, flex: 'none', borderRadius: round ? '50%' : (r ?? size / 2), background: lys ? '#f4f3ef' : '#141416', boxShadow: lys ? 'inset 0 0 0 .5px rgba(0,0,0,.08)' : undefined, display: 'grid', placeItems: 'center' }}>
    <GlimtTegn size={Math.round(size * 0.74)} /></span>;
}

// Linjeikoner for sider (fanen «Ikon» i ikonvelgeren), 16 px, strek 1,7
export const LINE_ICONS = {
  side: 'M7 3.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-9.5A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5zM14 3.5V8h4',
  mappe: 'M3.5 7a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z',
  bok: 'M5 4.5h10a3 3 0 0 1 3 3v12H8a3 3 0 0 1-3-3zM5 16.5a3 3 0 0 1 3-3h10',
  stjerne: 'M12 3.8l2.5 5.1 5.6.8-4 4 .9 5.6-5-2.7-5 2.7.9-5.6-4-4 5.6-.8z',
  hjerte: 'M12 19.5s-7.5-4.4-7.5-9.6A4.2 4.2 0 0 1 12 7.6a4.2 4.2 0 0 1 7.5 2.3c0 5.2-7.5 9.6-7.5 9.6z',
  hus: 'M3.5 11.2 12 4l8.5 7.2V19a1 1 0 0 1-1 1H15v-5.5H9V20H4.5a1 1 0 0 1-1-1z',
  kalender: 'M4.5 6.5h15v13h-15zM4.5 10.5h15M8.5 4v4M15.5 4v4',
  sjekk: 'M4.5 12.5l4.5 4.5 10.5-10.5',
  lyn: 'M13 3 5.5 13.5h6L10.5 21 18.5 10h-6z',
  idé: 'M9 17.5h6M10 20.5h4M12 3.5a6 6 0 0 0-3.5 10.9V16h7v-1.6A6 6 0 0 0 12 3.5z',
  mål: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0',
  graf: 'M4.5 19.5h15M7 16V11M11 16V6.5M15 16v-6M19 16V8.5',
  kode: 'M8.5 7 3.5 12l5 5M15.5 7l5 5-5 5M13.5 4.5l-3 15',
  musikk: 'M9 18.5V6l10-2v12.5M9 18.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
  kamera: 'M4 8.5h3l1.5-2.5h7L17 8.5h3v11H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  verktøy: 'M14.5 6.5a4 4 0 0 1 5 5L11 20a2.1 2.1 0 0 1-3-3l8.5-8.5M14.5 6.5l3 3',
  globus: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM3.5 12h17M12 3.5c2.5 2.5 3.5 5.5 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.5-3.5-8.5s1-6 3.5-8.5z',
  lås: 'M6 11h12v9.5H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  flagg: 'M5.5 20.5v-16M5.5 4.5h11l-2 4 2 4h-11',
  sky: 'M7 18.5a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 10.6-1.3A4.2 4.2 0 0 1 17.5 18.5z',
  plante: 'M12 20.5v-9M12 11.5C12 7 8.5 5 5 5c0 4 3 6.5 7 6.5zM12 14c0-4 3-6.5 7-6.5 0 4-3 6.5-7 6.5z',
  pakke: 'M4 7.5 12 3.5l8 4v9l-8 4-8-4zM4 7.5l8 4 8-4M12 11.5v9',
  snakk: 'M12 4.5c4.7 0 8.5 3.2 8.5 7.1s-3.8 7.1-8.5 7.1c-.9 0-1.8-.1-2.7-.4L4.5 20l1.3-3.4c-1.4-1.3-2.3-3-2.3-4.9 0-4 3.8-7.2 8.5-7.2z'
};
export const ICON_COLORS = { grå: '#9b9a97', brun: '#a27763', oransje: '#d9730d', gul: '#cb912f', grønn: '#448361', blå: '#337ea9', lilla: '#9065b0', rosa: '#c14c8a', rød: '#d44c47' };
export function LineIcon({ name, color = 'grå', size = 20 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={ICON_COLORS[color] || color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}><path d={LINE_ICONS[name] || LINE_ICONS.side} /></svg>;
}
