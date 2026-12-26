// Oppstarten: startbildet ligger over appen til siden under har noe å vise, så ingen ser en tom, svart skjerm.
// Siden som åpnes først, melder fra med `meldKlar`. Startbildet melder `meldFerdig` når det er borte.
// Ren logikk uten React Native, testes i test/oppstart.test.ts.

/** Startbildet venter aldri lenger enn dette. Er serveren treg, viser appen heller sin egen lasting. */
export const LENGST_MS = 2500;

export function lagOppstart(naa: () => number = Date.now) {
  const start = naa();
  let klar = false;
  let ferdig = false;
  const lyttere = new Set<() => void>();
  const ventende = new Set<() => void>();
  return {
    klar: () => klar,
    ferdig: () => ferdig,
    /** Tid siden JavaScript-koden startet. */
    brukt: () => naa() - start,
    abonner(fn: () => void) { lyttere.add(fn); return () => { lyttere.delete(fn); }; },
    meldKlar() {
      if (klar) return;
      klar = true;
      lyttere.forEach((fn) => fn());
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
  return segmenter[0] === '(main)' && (segmenter.length === 1 || (segmenter.length === 2 && segmenter[1] === '(home)'));
}
