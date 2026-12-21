import { createContext, useContext } from 'react';
import { Platform } from 'react-native';
import { useIsWide } from '../hooks';
import { oppsett } from '../theme';

/**
 * iPad-oppsettet (sidepanel med Festede og Albumer, flytende kapsel, «Bibliotek»-tittel, rutenett med samme marg som tittelen, med
 * datopille og årsskrubber, «⋯»-meny, Samlinger, søk i fullskjerm og visningen i glass) gjelder bare iOS.
 * Brede Android-vinduer har en smal sidemeny under logoen. Vis den på web med EXPO_PUBLIC_FOLD_OPPSETT=1.
 * For skjermbilder kan web bygges med iPad-oppsettet: `EXPO_PUBLIC_IPAD_OPPSETT=1 npm run build:web`.
 */
export const androidOppsett = Platform.OS === 'android' || process.env.EXPO_PUBLIC_FOLD_OPPSETT === '1';
export const ipadOppsettMulig = Platform.OS === 'ios' || process.env.EXPO_PUBLIC_IPAD_OPPSETT === '1';

/** Sant på iPad (iOS med bred skjerm). Kaller alltid `useIsWide`, så hooks kommer i samme rekkefølge overalt. */
export function useIpadOppsett(): boolean {
  const wide = useIsWide();
  return ipadOppsettMulig && wide;
}

/**
 * Venstre- og høyremargen for innholdet: `oppsett.marg` på iPad (samme som tittelen «Bibliotek»), ellers
 * `oppsett.margSmal` (telefon, og sidemenyoppsettet på web og Android).
 */
export function useMarg(): number {
  return useIpadOppsett() ? oppsett.marg : oppsett.margSmal;
}

/**
 * Sant der appen kan bruke systemets fanelinje (NativeTabs): iOS. På iPhone brukes den; på iPad (bred skjerm) har
 * appen sitt eget sidepanel, som Bilder-appen på iPadOS, og da er `useNativeTabs()` usann.
 */
export const nativeTabsMulig = Platform.OS === 'ios';

/** Sant når fanene er systemets egne (iPhone). Settes av fanelayouten. */
export const NativeTabsAktiv = createContext(false);
export const useNativeTabs = () => useContext(NativeTabsAktiv);

/** Hvor mye plass innholdet må ha nederst så det ikke havner under fanelinjen. */
export const BottomInset = createContext(0);
export const useBottomInset = () => useContext(BottomInset);

/** Hvor mye av vindusbredden sidepanelet tar (0 når det er skjult eller på telefon). Sidene regner bredden ut fra det. */
export const SidepanelPlass = createContext(0);
export const useSidepanelPlass = () => useContext(SidepanelPlass);

/** Sant når sidemenyen vises (iPad, nettbrett og web): da tar skallet seg av statuslinjen. */
export const SidebarLayout = createContext(false);
export const useSidebarLayout = () => useContext(SidebarLayout);
export function useFold() {
  const sidebar = useSidebarLayout();
  return androidOppsett && sidebar;
}
