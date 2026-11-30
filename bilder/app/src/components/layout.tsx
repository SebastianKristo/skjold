import { createContext, useContext } from 'react';
import { Platform } from 'react-native';

/** Sant når appen bruker systemets fanelinje (NativeTabs på iPhone og iPad). Android og web har vårt eget skall. */
export const nativeTabs = Platform.OS === 'ios';

/** Hvor mye plass innholdet må ha nederst så det ikke havner under fanelinjen. */
export const BottomInset = createContext(0);
export const useBottomInset = () => useContext(BottomInset);

/** Sant når sidemenyen vises (iPad, nettbrett og web): da tar skallet seg av statuslinjen. */
export const SidebarLayout = createContext(false);
export const useSidebarLayout = () => useContext(SidebarLayout);
