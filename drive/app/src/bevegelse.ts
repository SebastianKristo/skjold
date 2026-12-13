import { useEffect, useState } from 'react';
import { AccessibilityInfo, Easing, LayoutAnimation, Platform, type LayoutAnimationConfig } from 'react-native';

// Felles bevegelse for Skjold-appene: varigheter, kurver og fjærer (se docs/bevegelse.md).
// Samme fil i Skjold Drive og Skjold Bilder, så de to appene beveger seg likt.
// Animer bare transform og opasitet med native driver (Animated) eller på UI-tråden (Reanimated).

/** Varighetene (ms). Ut er omtrent 70 % av inn. */
export const VARIGHET = {
  /** Trykk, farge, små tilstander. */
  kort: 120,
  /** Menyer, popover, faner, seksjoner inn. */
  middels: 220,
  /** Menyer og faner ut. */
  middelsUt: 160,
  /** Ark, sider, sidepanelet inn. */
  lang: 340,
  /** Ark og sidepanelet ut. */
  langUt: 240,
  /** Innhold som toner inn når det er lastet. */
  toning: 150,
} as const;

/** Det som kommer inn, bremser ned: cubic-bezier(.2,.8,.2,1). */
export const KURVE_INN = Easing.bezier(0.2, 0.8, 0.2, 1);
/** Det som går ut, skyter fart: cubic-bezier(.4,0,1,1). */
export const KURVE_UT = Easing.bezier(0.4, 0, 1, 1);

/** Fjær for ting som slippes eller fjærer tilbake (dempingsforhold ≈ 0,93, nesten uten etterslag). */
export const FJAER = { stiffness: 420, damping: 38, mass: 1 } as const;
/** Mykere fjær for ting som flyr et stykke (dempingsforhold ≈ 0,87, ≈ 300 ms). */
export const FJAER_MYK = { stiffness: 300, damping: 30, mass: 1 } as const;

/** Trykk: små knapper og rader krymper til 0,97, store kort til 0,985. */
export const TRYKK = { liten: 0.97, stor: 0.985 } as const;

/** Lister: nye elementer kommer 7 pt nedenfra, 25 ms etter hverandre, høyst de 8 første. */
export const LISTE = { fra: 7, stagger: 25, maks: 8 } as const;

/** Ark og menyer starter litt mindre (0,96) og vokser til 1 fra ankerpunktet. */
export const SKALA_FRA = 0.96;

/** Native driver der den finnes (ikke på web). */
export const NATIVE = Platform.OS !== 'web';

// «Reduser bevegelse»: hentes én gang og følges. Da byttes flytt og skala med kort toning.
let redusert = false;
const lyttere = new Set<(v: boolean) => void>();
try {
  void AccessibilityInfo.isReduceMotionEnabled().then((v) => { redusert = v; lyttere.forEach((l) => l(v)); }).catch(() => undefined);
  AccessibilityInfo.addEventListener('reduceMotionChanged', (v: boolean) => { redusert = v; lyttere.forEach((l) => l(v)); });
} catch {
  // Ikke tilgjengelig (tester, eldre web): full bevegelse.
}

/** Sant når brukeren har slått på «Reduser bevegelse». */
export const reduserBevegelse = () => redusert;

/** Som over, men tegner på nytt når innstillingen endres. */
export function useReduserBevegelse(): boolean {
  const [v, setV] = useState(redusert);
  useEffect(() => {
    lyttere.add(setV);
    setV(redusert);
    return () => { lyttere.delete(setV); };
  }, []);
  return v;
}

/** Kurvene til LayoutAnimation (easeOut og easeIn i UIKit), så det vi flytter selv, følger oppsettet nøyaktig. */
export const OPPSETT_INN = Easing.bezier(0, 0, 0.58, 1);
export const OPPSETT_UT = Easing.bezier(0.42, 0, 1, 1);

const LAYOUT: Record<'inn' | 'ut' | 'fold', LayoutAnimationConfig> = {
  // Sidepanelet kommer: innholdet ved siden av glir unna (panelet glir selv, se PanelSpor i FilerOppsett.tsx).
  // Ingen toning her: en forelder med opasitet under 1 gjør Liquid Glass flatt.
  inn: { duration: VARIGHET.lang, update: { type: LayoutAnimation.Types.easeOut } },
  // Sidepanelet går: innholdet glir tilbake, litt raskere.
  ut: { duration: VARIGHET.langUt, update: { type: LayoutAnimation.Types.easeIn } },
  // Seksjoner som folder seg: radene under glir, de nye toner inn, de som går, toner ut.
  fold: {
    duration: VARIGHET.middels,
    create: { type: LayoutAnimation.Types.easeOut, property: LayoutAnimation.Properties.opacity },
    update: { type: LayoutAnimation.Types.easeInEaseOut },
    delete: { type: LayoutAnimation.Types.easeIn, property: LayoutAnimation.Properties.opacity, duration: VARIGHET.middelsUt },
  },
};

/**
 * Animer neste endring i oppsettet (høyde, bredde, plass) på den native siden. Brukes når noe legges til eller
 * fjernes i oppsettet (sidepanelet, seksjoner), så resten glir på plass i stedet for å hoppe.
 * Med «Reduser bevegelse» bare en kort toning. Gjør ingenting på web.
 */
export function animerOppsett(hva: 'inn' | 'ut' | 'fold' = 'fold') {
  if (Platform.OS === 'web') return;
  try {
    if (redusert) {
      const toning = { type: LayoutAnimation.Types.linear, property: LayoutAnimation.Properties.opacity };
      LayoutAnimation.configureNext(hva === 'fold' ? { duration: VARIGHET.toning, create: toning, update: { type: LayoutAnimation.Types.linear }, delete: toning } : { duration: VARIGHET.toning, update: { type: LayoutAnimation.Types.linear } });
    } else {
      LayoutAnimation.configureNext(LAYOUT[hva]);
    }
  } catch {
    // LayoutAnimation mangler: endringen skjer uten animasjon.
  }
}
