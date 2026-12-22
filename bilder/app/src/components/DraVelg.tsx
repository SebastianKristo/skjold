import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { Gesture } from 'react-native-gesture-handler';
import { runOnJS, scrollTo, useFrameCallback, useSharedValue, type AnimatedRef, type SharedValue } from 'react-native-reanimated';
import { Haptics, holdFeedback, dragStart } from '../haptikk';
import { lagTikker } from '../aarsfelt';
import { draEndringer, kantFart, modusFor, omradeIds, treffVed, type Modus, type TreffRad } from '../draVelg';
import { select } from '../store';

// «Dra for å velge» i rutenettet (som i Google Foto og Apple Bilder). Se docs/bevegelser.md.
// - Hold inne et bilde (LANGT_TRYKK_MS) og dra: alt fra startbildet til bildet under fingeren velges, i leserekkefølge.
//   Drar du tilbake, går rutene tilbake til slik de var. Startet du på et valgt bilde, velger draget bort.
// - I velg-modus kan du også dra vannrett over rutene uten å holde inne først (som i Apple Bilder).
//   Loddrett rulling virker som før: det vannrette draget gir seg så snart fingeren går mer opp eller ned.
// - Nær øvre eller nedre kant ruller listen av seg selv, raskere jo nærmere kanten. Rullingen går på UI-tråden
//   (useFrameCallback + scrollTo), så den hakker ikke selv om JS-tråden har mye å gjøre.
// - Treffet regnes ut fra layouten (rader, kolonner, rulleposisjon), ikke ved å måle rutene. Bare rutene som
//   faktisk endres, tegnes på nytt (de abonnerer på sitt eget valg i store.ts).

/** Hvor lenge du holder inne før draget starter (ms). Litt kortere enn systemets 500 ms, som i Bilder-appene. */
export const LANGT_TRYKK_MS = 300;
/** Hvor nær kanten (punkter) auto-rullingen starter. */
const SONE = 80;
/** Største fart for auto-rullingen (punkter per sekund). */
const MAKS_FART = 1800;
/** Hvor langt fingeren må gå til siden før det vannrette draget i velg-modus tar over. */
const SIDE_TERSKEL = 12;

export interface DraOppsett {
  /** Radene med bilder og rekkefølgen på bildene (hentes når draget trenger dem). */
  layout: () => { rader: readonly TreffRad[]; rekkefolge: readonly string[]; indeks: ReadonlyMap<string, number> };
  rute: number;
  hoyde: number;
  /** Plass under listen som dekkes av fanelinjen. Auto-rullingen nederst starter over den. */
  bunn: number;
  total: number;
  /** Listen (Animated.FlatList fra reanimated), så den kan rulles fra UI-tråden. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  liste: AnimatedRef<any>;
  /** Rulleposisjonen, oppdatert på UI-tråden av listens onScroll. */
  rulleY: SharedValue<number>;
  /** Velg-modus er på: da virker også vannrett dra uten langt trykk. */
  velgModus: boolean;
}

interface Dra {
  startId: string;
  naaId: string;
  modus: Modus;
  grunnlag: Set<string>;
  omrade: Set<string>;
}

function tikk() {
  if (Platform.OS === 'web') return;
  Haptics.selectionAsync().catch(() => undefined);
}

export function useDraVelg(o: DraOppsett) {
  const siste = useRef(o);
  siste.current = o;
  const dra = useRef<Dra | null>(null);
  const [laast, setLaast] = useState(false);
  const tikker = useRef(lagTikker(35)).current;
  const avMus = useRef<(() => void) | null>(null);
  /** Når siste drag sluttet. Et trykk som kommer rett etter, er slutten på draget og ikke et trykk på ruta. */
  const sluttTid = useRef(0);

  // Delte verdier på UI-tråden.
  const aktiv = useSharedValue(false);
  const fx = useSharedValue(0);
  const fy = useSharedValue(0);
  const autoPaa = useSharedValue(false);
  const autoY = useSharedValue(0);
  const fart = useSharedValue(0);
  const hoyde = useSharedValue(o.hoyde);
  const bunn = useSharedValue(o.bunn);
  const maksY = useSharedValue(Math.max(0, o.total - o.hoyde));
  useEffect(() => {
    hoyde.value = o.hoyde;
    bunn.value = o.bunn;
    maksY.value = Math.max(0, o.total - o.hoyde);
  }, [o.hoyde, o.bunn, o.total, hoyde, bunn, maksY]);

  /** Fingeren er på `x` og `y` i innholdet (rulleposisjon + avstand fra toppen av listen). */
  const flytt = useCallback((x: number, y: number) => {
    const d = dra.current;
    if (!d) return;
    const { layout, rute } = siste.current;
    const { rader, rekkefolge, indeks } = layout();
    const id = treffVed(rader, x, y, rute);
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

  // Bare de delte verdiene tas med til UI-tråden (ikke hele oppsettet med JS-funksjonene).
  const { rulleY, liste } = o;
  const ramme = useFrameCallback((f) => {
    'worklet';
    if (!aktiv.value) return;
    const maal = kantFart(fy.value, hoyde.value, SONE, MAKS_FART, bunn.value + SONE);
    if (!maal) { autoPaa.value = false; fart.value = 0; return; }
    if (!autoPaa.value) { autoPaa.value = true; autoY.value = rulleY.value; fart.value = 0; }
    const dt = Math.min(0.05, (f.timeSincePreviousFrame ?? 16) / 1000);
    // Samme akselerasjon på 60 og 120 Hz. Stopp med én gang fingeren snur.
    if (fart.value * maal < 0) fart.value = 0;
    fart.value += (maal - fart.value) * (1 - Math.exp(-dt / 0.085));
    const ny = Math.max(0, Math.min(maksY.value, autoY.value + fart.value * dt));
    if (ny === autoY.value) return;
    autoY.value = ny;
    scrollTo(liste, 0, ny, false);
    runOnJS(flytt)(fx.value, fy.value + ny);
  }, false);

  const slutt = useCallback(() => {
    aktiv.value = false;
    autoPaa.value = false;
    ramme.setActive(false);
    if (!dra.current) return;
    dra.current = null;
    sluttTid.current = Date.now();
    avMus.current?.();
    avMus.current = null;
    setLaast(false);
  }, [aktiv, autoPaa, ramme]);

  /** Draget starter på `x`, `y` (i innholdet). `hold`: etter langt trykk (gir et dunk). */
  const start = useCallback((x: number, y: number, hold: boolean) => {
    const { layout, rute } = siste.current;
    const id = treffVed(layout().rader, x, y, rute);
    if (!id) { aktiv.value = false; return; }
    const s = select.state();
    const modus = modusFor(s.active, s.ids, id);
    const grunnlag = s.active ? new Set(s.ids) : new Set<string>();
    if (!s.active) select.start(id);
    else if (modus === 'paa') select.endre([id], []);
    else select.endre([], [id]);
    dra.current = { startId: id, naaId: id, modus, grunnlag, omrade: new Set([id]) };
    tikker.nullstill(null);
    if (hold) holdFeedback();
    else if (Platform.OS === 'android') dragStart();
    else tikk();
    setLaast(true);
    ramme.setActive(true);
    // Nettleseren skal ikke dra selve bildet (dra og slipp) eller merke tekst mens du drar.
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const hindre = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
      window.addEventListener('dragstart', hindre, true);
      window.addEventListener('selectstart', hindre, true);
      avMus.current = () => {
        window.removeEventListener('dragstart', hindre, true);
        window.removeEventListener('selectstart', hindre, true);
      };
    }
  }, [aktiv, ramme, tikker]);

  /** Listen ble flyttet av rutenettet selv (anker eller årsfeltet): auto-rullingen fortsetter derfra. */
  const synk = useCallback((y: number) => { autoY.value = y; }, [autoY]);

  /** Var dette trykket egentlig slutten på et drag? */
  const varDra = useCallback(() => Date.now() - sluttTid.current < 350, []);

  useEffect(() => () => { avMus.current?.(); }, []);

  const gest = useMemo(() => {
    const naaY = () => {
      'worklet';
      return autoPaa.value ? autoY.value : rulleY.value;
    };
    // Langt trykk, så dra. Før holdet slår inn, ruller listen som vanlig (draget feiler hvis fingeren flytter seg).
    const hold = Gesture.Pan()
      .activateAfterLongPress(LANGT_TRYKK_MS)
      .maxPointers(1)
      .onStart((e) => {
        'worklet';
        aktiv.value = true;
        autoPaa.value = false;
        fx.value = e.x;
        fy.value = e.y;
        runOnJS(start)(e.x, e.y + rulleY.value, true);
      })
      .onUpdate((e) => {
        'worklet';
        if (!aktiv.value) return;
        fx.value = e.x;
        fy.value = e.y;
        runOnJS(flytt)(e.x, e.y + naaY());
      })
      .onEnd(() => {
        'worklet';
        runOnJS(slutt)();
      });
    // Velg-modus: vannrett dra over rutene uten å holde inne (Apple Bilder). Gir seg ved loddrett bevegelse.
    const side = Gesture.Pan()
      .enabled(o.velgModus && Platform.OS !== 'web')
      .maxPointers(1)
      .activeOffsetX([-SIDE_TERSKEL, SIDE_TERSKEL])
      .failOffsetY([-SIDE_TERSKEL, SIDE_TERSKEL])
      .onStart((e) => {
        'worklet';
        aktiv.value = true;
        autoPaa.value = false;
        // Start på ruta der fingeren ble satt ned, og ta med ruta den er over nå.
        const x0 = e.x - e.translationX, y0 = e.y - e.translationY;
        fx.value = e.x;
        fy.value = e.y;
        runOnJS(start)(x0, y0 + rulleY.value, false);
        runOnJS(flytt)(e.x, e.y + rulleY.value);
      })
      .onUpdate((e) => {
        'worklet';
        if (!aktiv.value) return;
        fx.value = e.x;
        fy.value = e.y;
        runOnJS(flytt)(e.x, e.y + naaY());
      })
      .onEnd(() => {
        'worklet';
        runOnJS(slutt)();
      });
    return Gesture.Race(hold, side);
  }, [o.velgModus, aktiv, autoPaa, autoY, fx, fy, rulleY, start, flytt, slutt]);

  return { gest, laast, synk, varDra };
}
