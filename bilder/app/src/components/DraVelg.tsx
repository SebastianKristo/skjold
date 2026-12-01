import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, View, type GestureResponderEvent } from 'react-native';
import * as Haptics from 'expo-haptics';
import { lagTikker } from '../aarsfelt';
import { draEndringer, kantFart, modusFor, omradeIds, treffVed, type Modus, type TreffRad } from '../draVelg';
import { select } from '../store';

// «Dra for å velge» i rutenettet (som i Apple Bilder og Google Photos).
// Langt trykk på et bilde starter draget (bildet velges, eller avvelges hvis det var valgt i velg-modus).
// Uten å slippe drar du over andre bilder: alt fra startbildet til bildet under fingeren følger med.
// Rutenettet ruller av seg selv når fingeren er nær øvre eller nedre kant.
// Treffet regnes ut fra layouten (rader, kolonner, rulleposisjon), ikke ved å måle rutene. Rutenettet tegnes
// bare på nytt når området endres, ikke for hver bevegelse.

/** Hvor nær kanten (punkter) auto-rullingen starter. */
const SONE = 72;
/** Største fart for auto-rullingen (punkter per sekund). */
const MAKS_FART = 1500;

export interface DraOppsett {
  /** Radene med bilder og rekkefølgen på bildene (hentes når draget trenger dem). */
  layout: () => { rader: readonly TreffRad[]; rekkefolge: readonly string[]; indeks: ReadonlyMap<string, number> };
  rute: number;
  hoyde: number;
  /** Plass under listen som dekkes av fanelinjen. Auto-rullingen nederst starter over den. */
  bunn: number;
  total: number;
  /** Rulleposisjonen nå. */
  rulleY: () => number;
  /** Rull listen til y (uten animasjon). */
  rull: (y: number) => void;
}

interface Dra {
  startId: string;
  naaId: string;
  modus: Modus;
  grunnlag: Set<string>;
  omrade: Set<string>;
  /** Øvre venstre hjørne av listen på skjermen. */
  ox: number;
  oy: number;
  /** Fingeren, i forhold til listen. Null til første bevegelse. */
  fx: number | null;
  fy: number;
}

function tikk() {
  if (Platform.OS === 'web') return;
  Haptics.selectionAsync().catch(() => undefined);
}

export function useDraVelg(o: DraOppsett) {
  const siste = useRef(o);
  siste.current = o;
  const dra = useRef<Dra | null>(null);
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [laast, setLaast] = useState(false);
  const tikker = useRef(lagTikker(35)).current;
  const raf = useRef<number | null>(null);
  const sistTid = useRef<number | null>(null);
  /** Rulleposisjonen mens listen ruller av seg selv (rullehendelsene kommer etter). */
  const autoY = useRef(0);
  const avMus = useRef<(() => void) | null>(null);

  const oppdater = useCallback(() => {
    const d = dra.current;
    if (!d || d.fx === null) return;
    const { layout, rute, rulleY } = siste.current;
    const y = (raf.current !== null ? autoY.current : rulleY()) + d.fy;
    const { rader, rekkefolge, indeks } = layout();
    const id = treffVed(rader, d.fx, y, rute);
    if (!id || id === d.naaId) return;
    const nytt = omradeIds(rekkefolge, indeks, d.startId, id);
    if (!nytt.length) return;
    d.naaId = id;
    const e = draEndringer(d.omrade, nytt, d.grunnlag, select.state().ids, d.modus);
    d.omrade = new Set(nytt);
    if (!e.paa.length && !e.av.length) return;
    select.endre(e.paa, e.av);
    if (tikker.tikk(Date.now())) tikk();
  }, [tikker]);

  const stoppRull = () => {
    if (raf.current !== null) cancelAnimationFrame(raf.current);
    raf.current = null;
    sistTid.current = null;
  };

  const steg = useCallback((t: number) => {
    const d = dra.current;
    const { hoyde, bunn, total, rull } = siste.current;
    const v = d ? kantFart(d.fy, hoyde, SONE, MAKS_FART, bunn + SONE) : 0;
    if (!d || !v) { raf.current = null; sistTid.current = null; return; }
    const dt = sistTid.current === null ? 1 / 60 : Math.min(0.05, (t - sistTid.current) / 1000);
    sistTid.current = t;
    const ny = Math.max(0, Math.min(Math.max(0, total - hoyde), autoY.current + v * dt));
    if (ny !== autoY.current) {
      autoY.current = ny;
      rull(ny);
      oppdater();
    }
    raf.current = requestAnimationFrame(steg);
  }, [oppdater]);

  const slutt = useCallback(() => {
    if (!dra.current) return;
    dra.current = null;
    stoppRull();
    avMus.current?.();
    avMus.current = null;
    setLaast(false);
  }, []);

  /** Langt trykk på et bilde: velg det og gjør klar til å dra. */
  const start = useCallback((id: string) => {
    const s = select.state();
    const modus = modusFor(s.active, s.ids, id);
    const grunnlag = s.active ? new Set(s.ids) : new Set<string>();
    if (!s.active) select.start(id);
    else if (modus === 'paa') select.endre([id], []);
    else select.endre([], [id]);
    dra.current = { startId: id, naaId: id, modus, grunnlag, omrade: new Set([id]), ox: 0, oy: 0, fx: null, fy: 0 };
    tikker.nullstill(null);
    tikk();
    setLaast(true);
    ref.current?.measure((_x, _y, _w, _h, px, py) => {
      if (dra.current) { dra.current.ox = px ?? 0; dra.current.oy = py ?? 0; }
    });
    // Med mus: slipper du knappen uten å dra, er draget over (listen får ikke vite det ellers).
    // Nettleseren skal heller ikke dra selve bildet (dra og slipp) eller merke tekst mens du drar. Det ville
    // avbrutt draget (react-native-web avbryter ved «dragstart»), så hendelsen stoppes før den når dokumentet.
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const opp = () => slutt();
      const hindre = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
      window.addEventListener('mouseup', opp);
      window.addEventListener('dragstart', hindre, true);
      window.addEventListener('selectstart', hindre, true);
      avMus.current = () => {
        window.removeEventListener('mouseup', opp);
        window.removeEventListener('dragstart', hindre, true);
        window.removeEventListener('selectstart', hindre, true);
      };
    }
  }, [slutt, tikker]);

  const flytt = useCallback((e: GestureResponderEvent) => {
    const d = dra.current;
    if (!d) return;
    d.fx = e.nativeEvent.pageX - d.ox;
    d.fy = e.nativeEvent.pageY - d.oy;
    oppdater();
    const { hoyde, bunn } = siste.current;
    if (raf.current === null && kantFart(d.fy, hoyde, SONE, MAKS_FART, bunn + SONE)) {
      autoY.current = siste.current.rulleY();
      raf.current = requestAnimationFrame(steg);
    }
  }, [oppdater, steg]);

  /** Listen ble flyttet av rutenettet selv (anker eller årsfeltet): auto-rullingen fortsetter derfra. */
  const synk = useCallback((y: number) => { autoY.current = y; }, []);

  useEffect(() => () => { stoppRull(); avMus.current?.(); }, []);

  // Håndtererne på flaten rundt listen. Mens draget er i gang, tar flaten over berøringen fra bildet
  // (ved første bevegelse) og slipper den ikke til rullingen før fingeren slippes.
  const handlers = {
    onMoveShouldSetResponderCapture: (e: GestureResponderEvent) => !!dra.current && (e.nativeEvent.touches?.length ?? 1) <= 1,
    onResponderGrant: flytt,
    onResponderMove: flytt,
    onResponderRelease: slutt,
    onResponderTerminate: slutt,
    onResponderTerminationRequest: () => !dra.current,
    // Slipper du uten å dra, var det bildet som hadde berøringen. Da får vi bare vite det her.
    onTouchEnd: slutt,
    onTouchCancel: slutt,
  };

  return { ref, handlers, laast, start, synk };
}
