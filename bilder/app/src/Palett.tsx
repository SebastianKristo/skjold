import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { Color } from 'expo-router';
import { getJson, setJson } from './storage';
import { colors } from './theme';
import { systemAksent } from './palettLogikk';

export const harSystemfarger = Platform.OS === 'android' && Number(Platform.Version) >= 31;
const nokkel = 'bilder.systemfarger';
const Palett = createContext({ farger: colors, aktiv: false, velg: (_paa: boolean) => {} });
export const usePalett = () => useContext(Palett);
export const useFarger = () => usePalett().farger;

function lesPalett() {
  if (!harSystemfarger) return colors;
  try {
    const p = Color.android.dynamic;
    const aksent = systemAksent(p.primary, p.primaryContainer, p.onPrimaryContainer);
    return aksent ? { ...colors, ...aksent } : colors;
  } catch { return colors; }
}

export function PalettVert({ children }: { children: ReactNode }) {
  const [aktiv, settAktiv] = useState<boolean | null>(null);
  const [farger, settFarger] = useState(colors);
  useEffect(() => {
    if (harSystemfarger) void getJson(nokkel, false).then(v => settAktiv(gammel => gammel ?? (v === true)));
  }, []);
  useEffect(() => {
    if (!aktiv) return;
    settFarger(lesPalett());
    const lytt = AppState.addEventListener('change', tilstand => {
      if (tilstand === 'active') settFarger(lesPalett());
    });
    return () => lytt.remove();
  }, [aktiv]);
  const velg = useCallback((paa: boolean) => {
    settAktiv(paa);
    void setJson(nokkel, paa);
  }, []);
  const verdi = useMemo(() => ({ farger: aktiv ? farger : colors, aktiv: !!aktiv, velg }), [aktiv, farger, velg]);
  return <Palett.Provider value={verdi}>{children}</Palett.Provider>;
}
