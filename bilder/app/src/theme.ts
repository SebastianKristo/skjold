import { Platform } from 'react-native';

// Nettleseren husker temaet på denne enheten. Native bruker fortsatt mørk palett.
export const lystWeb = (() => {
  try { return Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage.getItem('bilder.tema') === 'lys'; }
  catch { return false; }
})();
export const colors = {
  bg: Platform.OS === 'web' || Platform.OS === 'ios' && !Platform.isPad ? '#131314' : '#1d1d1e',
  bgDeep: '#070708',
  card: '#272728',
  card2: '#303032',
  card3: '#39393b',
  line: '#38383a',
  lineStrong: '#48484b',
  text: '#f2f2ee',
  dim: '#8b8b86',
  faint: '#5f5f5b',
  gold: '#f0c46a',
  goldDeep: '#d9a441',
  goldSoft: 'rgba(240,196,106,0.14)',
  // Aksentfargen til Skjold Bilder (valgt fane, hovedknapper, «Bilder» i ordmerket).
  accent: '#e0705a',
  accentLight: '#ffb4a5',
  tabLabel: '#bbb9b6',
  accentDeep: '#c95c47',
  accentSoft: 'rgba(224,112,90,0.15)',
  // Vifta i merket: hele Skjold-familien.
  fan: ['#7a8cff', '#5fb3a1', '#f0c46a', '#e0705a', '#b04a9a'],
  // Lysere toner fra vifta for små symboler på mørk bakgrunn.
  mint: '#91dfcb',
  mintDeep: '#398779',
  blue: '#b1c3fa',
  violet: '#bfb2f1',
  sand: '#e8c587',
  silver: '#b5bfcc',
  indigo: '#252a3d',
  teal: '#18312f',
  slate: '#1e232d',
  plum: '#37314b',
  bronze: '#463825',
  pine: '#283b3b',
  ok: '#7fc98f',
  danger: '#e7735f',
  overlay: 'rgba(7,7,8,0.72)',
  ...(lystWeb ? {
    teal: '#c9e9e3', slate: '#e3e6ef', indigo: '#e1e5ff',
    bg: '#fffbfa', card: '#f1e4e0', card2: '#e9d9d5', card3: '#e1d0cc',
    line: '#d9c3bd', lineStrong: '#ad9690', text: '#2a1e1d', dim: '#685552', faint: '#756461',
    accent: '#a44028', accentLight: '#9a3923', silver: '#685552', mint: '#176859', blue: '#225192',
    gold: '#845400', violet: '#574195', ok: '#136754', danger: '#a42924',
  } : {}),
};

export const fonts = {
  light: 'Sora_300Light',
  regular: 'Sora_400Regular',
  medium: 'Sora_500Medium',
  semibold: 'Sora_600SemiBold',
  bold: 'Sora_700Bold',
  extrabold: 'Sora_800ExtraBold',
  mono: 'IBMPlexMono_400Regular',
  monoMedium: 'IBMPlexMono_500Medium',
};

export const radius = { sm: 6, md: 10, lg: 14, xl: 20, pill: 999 };

/**
 * Avstander på et 8-punkts rutenett (med 4 som halvt steg). Bruk disse i stedet for løse tall,
 * så ting står på linje på tvers av skjermene.
 */
export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 };

/**
 * Felles mål for oppsettet på iPad og brede skjermer.
 * - `marg`: venstre- og høyremarg for innholdet (tittel, minner, månedsoverskrift, ukerad og rutenett) på iPad.
 * - `margSmal`: margen på telefon og i sidemenyoppsettet på web og Android.
 * - `toppKnapp`: høyden på alle knapper i toppfeltet (runde knapper, profilbildet og glasskapselen).
 * - `stripeKnapp`: høyden på søkefeltet og knappene i toppstripa på web og Android (brede skjermer).
 */
export const oppsett = {
  marg: space.lg,
  margSmal: space.md,
  toppKnapp: 44,
  stripeKnapp: 40,
};

/**
 * Sidepanelet (iPad) og sidemenyen (web og Android). Overskrifter, ikoner og tekst står på de samme linjene:
 * panelet har `kant` inn til radene, radene har `innrykk` inn til ikonkolonnen, ikonkolonnen er `ikon` bred,
 * og teksten starter `ikonTekst` etter den. Seksjonsoverskriftene har samme innrykk som radene.
 */
export const sidepanelMal = {
  bredde: 300,
  kant: space.sm,
  innrykk: space.md,
  ikon: space.lg,
  ikonTekst: space.md,
  radStor: 48,
  radLiten: 40,
  knapp: 40,
};

/**
 * Fra denne bredden får appen sidemeny i stedet for fanelinje (iPad, nettbrett og web).
 * Android: 600 dp (Material 3 «medium»), så brettbare telefoner som er brettet ut (ca. 670–700 dp) får sidemenyen.
 */
export const WIDE = Platform.OS === 'android' || process.env.EXPO_PUBLIC_FOLD_OPPSETT === '1' ? 600 : 700;

// Mørke flater og kontrastpar for Bilder på Android.
export const uttrykk = {
  lerret: '#0d0c0e', panel: '#2a2629', rad: '#393437', tekst: '#fff7f4', dempet: '#d1c4c1',
  korall: '#ffb59e', paKorall: '#421b0e', tonet: '#58362e', lys: '#ffcebe',
  aktiv: '#a3e9cf', aktivBak: '#233f39', ko: '#c1daff', koBak: '#283750', feil: '#ffb4a6', feilBak: '#502d2b',
};
