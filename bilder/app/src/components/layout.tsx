import { createContext, useContext } from 'react';
import { Platform } from 'react-native';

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
