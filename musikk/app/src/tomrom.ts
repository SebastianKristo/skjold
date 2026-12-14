import { useRef } from 'react';
import { Platform, type GestureResponderEvent } from 'react-native';
import { DRAG, erTomPlass } from './tomromSjekk';

// Trykk på tom plass i en spillerlinje (mellom knappene, ved tiden, ved siden av sangen) åpner spilleren.
// Knapper, lenker, glidere (volum og tidslinje) og menyer gjør bare sitt eget: på web ser vi om klikket startet
// i et slikt element (`closest`), på iPhone, iPad og Android tar knappene trykket før linja får spørsmålet.
// Et drag (spole, endre volum, markere tekst) åpner aldri spilleren, heller ikke når det slippes på tom plass.

type Punkt = { x: number; y: number; tom: boolean };

/**
 * Egenskaper til linja (en View) som gjør tom plass trykkbar: `åpne` kalles ved klikk eller trykk på tom plass, og
 * med Enter eller mellomrom når linja selv har fokus (web). `etikett` er det skjermleseren sier («Åpne spilleren»).
 */
export function useTomromTrykk(åpne: () => void, etikett: string): object {
  const fn = useRef(åpne);
  fn.current = åpne;
  const start = useRef<Punkt | null>(null);

  if (Platform.OS === 'web') {
    type Ev = { target: unknown; currentTarget: unknown; clientX: number; clientY: number; key?: string; button?: number; preventDefault: () => void };
    return {
      // Linja kan få fokus med Tab (tabindex=0), så Enter og mellomrom åpner spilleren.
      focusable: true,
      'aria-label': etikett,
      onPointerDown: (e: Ev) => {
        start.current = e.button === 0 || e.button == null ? { x: e.clientX, y: e.clientY, tom: erTomPlass(e.target, e.currentTarget) } : null;
      },
      onClick: (e: Ev) => {
        const s = start.current;
        start.current = null;
        if (!s || !s.tom || !erTomPlass(e.target, e.currentTarget)) return;
        if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > DRAG) return;
        fn.current();
      },
      onKeyDown: (e: Ev) => {
        // Bare når linja selv har fokus: Enter og mellomrom på en knapp inni den skal trykke på knappen.
        if (e.target !== e.currentTarget) return;
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        fn.current();
      },
    };
  }

  // iPhone, iPad, Mac og Android: knappene og gliderne inni linja svarer først, så linja får bare trykk på tom plass.
  const pkt = (e: GestureResponderEvent) => ({ x: e.nativeEvent.pageX, y: e.nativeEvent.pageY });
  return {
    accessibilityLabel: etikett,
    onStartShouldSetResponder: () => true,
    onResponderGrant: (e: GestureResponderEvent) => {
      start.current = { ...pkt(e), tom: true };
    },
    onResponderRelease: (e: GestureResponderEvent) => {
      const s = start.current;
      start.current = null;
      if (!s) return;
      const p = pkt(e);
      if (Math.hypot(p.x - s.x, p.y - s.y) > DRAG) return;
      fn.current();
    },
    onResponderTerminate: () => {
      start.current = null;
    },
  };
}
