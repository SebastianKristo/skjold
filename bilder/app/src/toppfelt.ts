import { createContext, useContext, useEffect, useId, useState, useSyncExternalStore, type ReactNode } from 'react';
import { router, useGlobalSearchParams, useIsFocused, usePathname } from 'expo-router';
import type { IconName } from './components/Icon';
import { besok, forrige, kanFrem, kanTilbake, neste, sideNokkel, TOM_HISTORIKK } from './toppfeltLogikk';

// Toppfeltet på iPad (oppsettet fra Filer-appen i iPadOS 26): skallet tegner frem/tilbake, tittelen, fanene og
// knappene øverst. Siden som vises, forteller skallet hva som skal stå der med `useToppfelt`.
// Samme fil i Skjold Drive og Skjold Bilder.

/** En knapp i ikonkapselen til høyre (f.eks. «Ny mappe» og «Visning»). */
export type ToppIkon = { icon: IconName; label: string; onPress: () => void; aktiv?: boolean };

export interface Toppvalg {
  /** Den fete tittelen ved siden av frem/tilbake. */
  tittel?: string;
  /** Liten tekst under tittelen (f.eks. «Delt med meg» eller antallet). */
  undertittel?: string;
  /** «Velg»-kapselen. `aktiv`: velg-modus er på, og knappen heter «Ferdig». */
  velg?: { onPress: () => void; aktiv?: boolean };
  /** Ekstra ikoner i kapselen til høyre. Skallet legger sitt eget først («Ny» i Drive, «Legg til» i Bilder). */
  ikoner?: ToppIkon[];
  /** Sidens egne knapper (vanlige ikonknapper), lagt i en glasskapsel før søkeknappen. */
  ekstra?: ReactNode;
  /** Knapper som alt er glass (runde glassknapper, profilbildet): står som de er, før søkeknappen. */
  fri?: ReactNode;
}

/** Sant når skallet tegner toppfeltet (iPad i bred visning). Da tegner ikke sidene sin egen topptekst. */
export const ToppfeltAktiv = createContext(false);
export const useToppfeltAktiv = () => useContext(ToppfeltAktiv);

let eier: string | null = null;
let valg: Toppvalg = {};
const ls = new Set<() => void>();
const emit = () => ls.forEach((l) => l());
const abonner = (l: () => void) => { ls.add(l); return () => { ls.delete(l); }; };
const hent = () => valg;

/** Det siden som vises nå, vil ha i toppfeltet (leses av skallet). */
export function useToppvalg(): Toppvalg {
  return useSyncExternalStore(abonner, hent, hent);
}

/**
 * Siden sier hva som skal stå i toppfeltet. Gjelder bare mens siden er i fokus, og bare når skallet tegner toppfeltet
 * (ellers gjør den ingenting). Kalles den både av en forelder og et barn, vinner forelderen (effektene kjører sist der).
 */
export function useToppfelt(v: Toppvalg | null) {
  const aktiv = useToppfeltAktiv();
  const fokus = useIsFocused();
  const id = useId();
  // Hver gang siden tegnes: tittelen eller knappene kan ha endret seg.
  useEffect(() => {
    if (!aktiv || !fokus || !v) return;
    eier = id;
    valg = v;
    emit();
  });
  // Siden mister fokus eller forsvinner: tøm feltet, så sist om ingen andre har tatt det.
  useEffect(() => {
    if (fokus) return;
    if (eier === id) { eier = null; valg = {}; emit(); }
  }, [fokus, id]);
  useEffect(() => () => {
    if (eier === id) { eier = null; valg = {}; emit(); }
  }, [id]);
}

/**
 * Frem og tilbake i toppfeltet. Skallet husker sidene du har vært på (toppfeltLogikk.ts).
 * Tilbake bruker navigasjonsstakken når den kan, så sidene glir som før; frem åpner siden du kom tilbake fra.
 */
export function useFremTilbake() {
  const sti = usePathname();
  const params = useGlobalSearchParams() as Record<string, unknown>;
  const side = sideNokkel(sti, params);
  const [h, setH] = useState(TOM_HISTORIKK);
  useEffect(() => { setH((x) => besok(x, side)); }, [side]);
  return {
    kanTilbake: kanTilbake(h) || router.canGoBack(),
    kanFrem: kanFrem(h),
    tilbake: () => {
      if (router.canGoBack()) { router.back(); return; }
      const f = forrige(h);
      if (f) router.navigate(f as never);
    },
    frem: () => {
      const n = neste(h);
      if (n) router.push(n as never);
    },
  };
}
