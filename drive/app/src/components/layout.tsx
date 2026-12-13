import { createContext, useContext } from 'react';
import { Platform } from 'react-native';

/**
 * iPad-oppsettet (sidepanel til venstre som kan skjules, innhold kant til kant og flytende glasskapsel nederst
 * når panelet er skjult) gjelder bare iOS. Web og Android beholder sidestolpen på brede skjermer.
 */
export const ipadOppsettMulig = Platform.OS === 'ios';

/**
 * Sant der appen kan bruke systemets fanelinje (NativeTabs): iOS. På iPhone og i smalt vindu på iPad (Split View)
 * brukes den; på iPad i bred visning har appen sitt eget sidepanel, som Skjold Bilder, og da er `useNativeTabs()` usann.
 */
export const nativeTabsMulig = Platform.OS === 'ios';

/** Sant når fanene er systemets egne (iPhone, smal iPad). Settes av fanelayouten. */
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
