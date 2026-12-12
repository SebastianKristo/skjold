import { useEffect, useRef } from 'react';
import { router, useGlobalSearchParams, usePathname, type Href } from 'expo-router';
import { sideEtterBytte, type Side } from './bevarSideLogikk';

/**
 * Holder på siden du står på når appen bytter mellom smalt og bredt oppsett: iPhone Duo brettes ut eller sammen,
 * delt skjerm på iPad, eller vinduet dras større på Mac. Da byttes fanelinja ut med sidepanelet (eller omvendt), og
 * navigasjonen bygges på nytt. Uten dette ville appen startet på forsiden igjen.
 */
export function useBevarSide(wide: boolean) {
  const sti = usePathname();
  const params = useGlobalSearchParams();
  const stiNå = useRef(sti);
  stiNå.current = sti;
  const sist = useRef<Side | null>(null);
  const forrige = useRef(wide);
  const nøkkel = JSON.stringify(params);
  useEffect(() => {
    if (forrige.current === wide) {
      sist.current = sideEtterBytte(sti, params);
      return;
    }
    forrige.current = wide;
    const mål = sist.current;
    if (!mål) return;
    // Vent til den nye navigasjonen er på plass. Står appen fortsatt på samme side (for eksempel et bilde som er
    // åpnet over fanene), skjer ingenting; ellers går den dit du var.
    setTimeout(() => {
      if (stiNå.current === mål.pathname) return;
      try { router.navigate(mål as unknown as Href); } catch { /* siden finnes ikke i dette oppsettet: bli på forsiden */ }
    }, 120);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wide, sti, nøkkel]);
}
