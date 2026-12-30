import { createContext, useContext, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { colors, lyseFarger } from './theme';

export const Tema = createContext(colors);

// Én lytter for hele appen. Bytte av tema skal ikke starte navigasjonen på nytt.
export function Systemtema({ children }: { children: ReactNode }) {
  const lys = useColorScheme() === 'light';
  return <Tema.Provider value={lys ? lyseFarger : colors}>{children}</Tema.Provider>;
}

export function useFarger() {
  return useContext(Tema);
}

// StyleSheet.create kjøres én gang per tema. Begge beholder de samme målene.
export function lagStil<T>(lag: (farger: typeof colors) => T) {
  const mørk = lag(colors);
  let lys: T | undefined;
  function forTema(tema: typeof colors) {
    return tema === lyseFarger ? (lys ??= lag(lyseFarger)) : mørk;
  }
  function useStil() {
    return forTema(useFarger());
  }
  useStil.forTema = forTema;
  return useStil;
}
