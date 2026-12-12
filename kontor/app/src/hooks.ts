import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { api } from './api';

/** Tegn på nytt når innloggingen eller innholdet endres. */
export const useApi = () => useSyncExternalStore((l) => api.subscribe(l), () => `${api.version}:${api.loggedIn}:${api.ready}:${api.utløpt}`);

/** Hent data, og hent på nytt når noe endres (ny fil, opplasting) eller når du ber om det. */
export function useHent<T>(hent: () => Promise<T>, deps: unknown[] = []) {
  const v = useApi();
  const [data, setData] = useState<T | null>(null);
  const [feil, setFeil] = useState('');
  const [laster, setLaster] = useState(true);
  const kjør = useCallback(async () => {
    setLaster(true);
    try {
      setData(await hent());
      setFeil('');
    } catch (e) {
      setFeil((e as Error).message || 'Noe gikk galt');
    } finally {
      setLaster(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { if (api.loggedIn) void kjør(); }, [kjør, v]);
  return { data, feil, laster, last: kjør };
}

/** «I dag 14:05», «I går», «28. nov.» */
export function når(ms: number | null | undefined, nå = Date.now()): string {
  if (!ms) return '';
  const d = new Date(ms);
  const idag = new Date(nå);
  idag.setHours(0, 0, 0, 0);
  const kl = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (ms >= idag.getTime()) return `I dag ${kl}`;
  if (ms >= idag.getTime() - 86_400_000) return `I går ${kl}`;
  const mnd = ['jan.', 'feb.', 'mars', 'april', 'mai', 'juni', 'juli', 'aug.', 'sep.', 'okt.', 'nov.', 'des.'][d.getMonth()];
  return d.getFullYear() === idag.getFullYear() ? `${d.getDate()}. ${mnd}` : `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`;
}

/**
 * Utløpt økt: i det brede oppsettet (iPad) blir du værende og får et banner (BredSkall). På telefonen logges du ut.
 * Brukes av fanelinja, både vår egen (Skall) og systemets (NativeTabs).
 */
export function useUtløptØkt(bred: boolean) {
  useApi();
  api.beholdVedUtløp = bred;
  useEffect(() => { if (!bred && api.utløpt) void api.logout(); }, [bred, api.utløpt]);
}
