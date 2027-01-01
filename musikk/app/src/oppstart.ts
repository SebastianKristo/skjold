// Oppstarten: startbildet ligger over appen til siden under har noe å vise, så ingen ser en tom, svart skjerm.
// Siden som åpnes først, melder fra med `meldKlar`. Startbildet melder `meldFerdig` når det er borte.
// Ren logikk uten React Native, testes i test/oppstart.test.ts.

/** Startbildet venter aldri lenger enn dette. Er serveren treg, viser appen heller sin egen lasting. */
export const LENGST_MS = 1100;
export const MERKE_MS = 330;
export const UTTONING_MS = 150;

// På iOS er skjoldet ferdig tegnet fra første bilde. Ta med tiden som allerede gikk.
export function starttider(ios: boolean, brukt: number) {
  return ios
    ? { merke: 0, vent: Math.max(0, 220 - Math.max(0, brukt)), ut: 265 }
    : { merke: MERKE_MS, vent: LENGST_MS, ut: UTTONING_MS };
}

/** Samme avgjørelse på animasjonstråden og i testene. */
export function kanToneUt(tid: number, klar: boolean, ventet: boolean) {
  'worklet';
  return tid >= MERKE_MS && (klar || ventet);
}

export function lagOppstart(naa: () => number = Date.now) {
  const start = naa();
  let klar = false;
  let ferdig = false;
  const lyttere = new Set<() => void>();
  const ventende = new Set<() => void>();
  let ramme: ReturnType<typeof setTimeout> | undefined;
  function meldKlar() {
    if (klar || ferdig) return;
    if (ramme !== undefined) clearTimeout(ramme);
    klar = true;
    lyttere.forEach((fn) => fn());
  }
  return {
    klar: () => klar,
    ferdig: () => ferdig,
    /** Tid siden JavaScript-koden startet. */
    brukt: () => naa() - start,
    abonner(fn: () => void) { lyttere.add(fn); return () => { lyttere.delete(fn); }; },
    meldKlar,
    // Gi en tom førstegangsvisning en kort frist til å få data. Klokka
    // starter først når Hjem med toppfelt og filtre faktisk er montert.
    meldRamme() {
      if (!klar && !ferdig && ramme === undefined) ramme = setTimeout(meldKlar, starttider(true, 0).vent);
    },
    meldFerdig() {
      if (ferdig) return;
      ferdig = true;
      const kjor = [...ventende];
      ventende.clear();
      kjor.forEach((fn) => fn());
    },
    /** Kjør noe som kan vente til startbildet er borte. Gir en funksjon som avbestiller. */
    etter(fn: () => void, senest = 5000) {
      if (ferdig) { fn(); return () => undefined; }
      const en = () => { clearTimeout(ur); if (ventende.delete(en) || ferdig) fn(); };
      const ur = setTimeout(en, senest);
      ventende.add(en);
      return () => { clearTimeout(ur); ventende.delete(en); };
    },
  };
}

export const oppstart = lagOppstart();

/** Sidene som selv melder fra når de har innhold: Hjem og innloggingen. Andre sider vises med en gang. */
export function siderSomMelder(segmenter: readonly string[]): boolean {
  if (!segmenter.length || segmenter[0] === 'login') return true;
  return segmenter[0] === '(main)' && (segmenter.length === 1 || (segmenter.length === 2 && ['(home)', '(home,new,library,podcasts,search)'].includes(segmenter[1]!)));
}

/** Slipp det innebygde startbildet én gang. Vent med bakgrunnsjobbene til uttoningen er over. */
export function visStartbilde(start: ReturnType<typeof lagOppstart>, vent: number, ut: number, skjul: (ms: number) => void) {
  if (start.ferdig()) return;
  let ferdig: ReturnType<typeof setTimeout> | undefined;
  const slipp = () => {
    if (ferdig !== undefined) return;
    clearTimeout(frist);
    avmeld();
    skjul(ut);
    ferdig = setTimeout(() => start.meldFerdig(), ut);
  };
  const avmeld = start.abonner(slipp);
  const frist = setTimeout(slipp, vent);
  if (start.klar()) slipp();
  return () => {
    avmeld();
    clearTimeout(frist);
    // Etter at iOS har begynt å tone ut må også ventende jobber få klarsignal.
  };
}
